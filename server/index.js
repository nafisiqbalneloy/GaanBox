'use strict';

const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { Store } = require('./store');
const { validateSong, validateComment } = require('./validate');
const auth = require('./auth');
const { sendStatic } = require('./static');
const crypto = require('node:crypto');

const ROOT = path.join(__dirname, '..');
const STATIC = {
  '/': 'index.html', '/index.html': 'index.html', '/style.css': 'style.css',
  '/theme-init.js': 'theme-init.js', '/sw.js': 'sw.js', '/manifest.webmanifest': 'manifest.webmanifest',
  '/icons/icon.svg': 'icons/icon.svg', '/icons/icon-192.png': 'icons/icon-192.png',
  '/icons/icon-512.png': 'icons/icon-512.png', '/icons/og-image.png': 'icons/og-image.png',
  '/robots.txt': 'robots.txt', '/icons/maskable-512.png': 'icons/maskable-512.png',
};
// Front-end ES modules live in src/ (flat folder, .js only, no path tricks).
const MODULE_PATH = /^\/src\/[a-z-]+\.js$/i;
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8', '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.txt': 'text/plain; charset=utf-8',
};
const HOST_RE = /^[a-z0-9.-]+(:\d{1,5})?$/i;
const MAX_BODY = 10 * 1024;

function createRateLimiter(limit, windowMs) {
  const hits = new Map();
  return key => {
    const now = Date.now();
    const recent = (hits.get(key) || []).filter(t => now - t < windowMs);
    if (recent.length >= limit) { hits.set(key, recent); return false; }
    recent.push(now);
    hits.set(key, recent);
    if (hits.size > 5000) for (const [k, v] of hits) if (!v.some(t => now - t < windowMs)) hits.delete(k);
    return true;
  };
}

// Address used for rate limiting. X-Forwarded-For can be forged by clients, so it is read only when
// a trusted reverse proxy is declared, and then only the last entry (the one that proxy appended).
function clientIp(req, trustProxy) {
  const forwarded = trustProxy ? String(req.headers['x-forwarded-for'] || '').split(',').pop().trim() : '';
  return forwarded || req.socket.remoteAddress || 'unknown';
}

function readJson(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    let tooLarge = false;
    const chunks = [];
    req.on('data', chunk => {
      size += chunk.length;
      if (size > MAX_BODY) { tooLarge = true; chunks.length = 0; return; } // keep draining, reply on 'end'
      if (!tooLarge) chunks.push(chunk);
    });
    req.on('end', () => {
      if (tooLarge) return reject(Object.assign(new Error('Body too large'), { status: 413 }));
      try { resolve(JSON.parse(Buffer.concat(chunks).toString() || 'null')); }
      catch (_) { reject(Object.assign(new Error('Invalid JSON'), { status: 400 })); }
    });
    req.on('error', reject);
  });
}

function send(res, status, body) {
  const payload = JSON.stringify(body);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(payload),
    'Cache-Control': 'no-store',
  });
  res.end(payload);
}

// Absolute origin for social tags: PUBLIC_URL if configured, else the (validated) Host header.
function originOf(req) {
  const configured = (process.env.PUBLIC_URL || process.env.RENDER_EXTERNAL_URL || '').replace(/\/+$/, '');
  if (/^https?:\/\/[a-z0-9.:-]+$/i.test(configured)) return configured;
  const host = String(req.headers.host || '');
  const scheme = req.headers['x-forwarded-proto'] === 'https' ? 'https' : 'http';
  return `${scheme}://${HOST_RE.test(host) ? host : 'localhost'}`;
}

function createServer({ store = new Store(), rateLimit = true, sessionSecret = process.env.SESSION_SECRET,
  trustProxy = process.env.TRUST_PROXY === '1' } = {}) {
  if (!sessionSecret) {
    sessionSecret = crypto.randomBytes(32).toString('hex');
    if (require.main === module) console.warn('SESSION_SECRET not set: sessions will reset on every restart');
  }
  const limitAuth = createRateLimiter(rateLimit ? 10 : Infinity, 60_000);
  const limitPosts = createRateLimiter(rateLimit ? 10 : Infinity, 60_000);
  const limitActions = createRateLimiter(rateLimit ? 60 : Infinity, 60_000);

  const securityHeaders = {
    'X-Content-Type-Options': 'nosniff',
    // YouTube refuses to play embeds without a referrer; only the origin is sent to other sites.
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    'Content-Security-Policy': [
      "default-src 'self'", "frame-src https://www.youtube.com https://open.spotify.com",
      "img-src 'self' data: https://i.ytimg.com", "style-src 'self'", "script-src 'self'", "connect-src 'self'",
    ].join('; '),
  };

  const secure = req => req.headers['x-forwarded-proto'] === 'https';
  const sendWithCookie = (res, status, body, cookie) => {
    res.setHeader('Set-Cookie', cookie);
    send(res, status, body);
  };
  const currentUser = async req => {
    const s = auth.readSession(sessionSecret, auth.parseCookies(req.headers.cookie)[auth.COOKIE]);
    return s ? store.findUserById(s.userId) : null;
  };

  async function handleAuth(req, res, action, ip) {
    if (action === 'me' && req.method === 'GET') {
      const user = await currentUser(req);
      return user ? send(res, 200, { user }) : send(res, 401, { error: 'Not signed in' });
    }
    if (action === 'logout' && req.method === 'POST') return sendWithCookie(res, 200, { ok: true }, auth.clearCookie());
    if ((action !== 'signup' && action !== 'login') || req.method !== 'POST') return send(res, 404, { error: 'Not found' });
    if (!limitAuth(ip)) return send(res, 429, { error: 'Too many attempts, try again in a minute' });
    const { value, error } = auth.validateCredentials(await readJson(req));
    if (action === 'signup') {
      if (error) return send(res, 400, { error });
      const user = await store.createUser(value.username, auth.hashPassword(value.password));
      if (!user) return send(res, 409, { error: 'That username is taken' });
      return sendWithCookie(res, 201, { user }, auth.sessionCookie(auth.createSession(sessionSecret, user.id), { secure: secure(req) }));
    }
    const row = !error && await store.findUserByName(value.username);
    // Always run scrypt so unknown users and wrong passwords look the same (message and timing).
    const ok = auth.verifyPassword(value ? value.password : '', row ? row.password_hash : auth.hashPassword('x')) && !!row;
    if (!ok) return send(res, 401, { error: 'Wrong username or password' });
    return sendWithCookie(res, 200, { user: await store.findUserById(row.id) },
      auth.sessionCookie(auth.createSession(sessionSecret, row.id), { secure: secure(req) }));
  }

  async function handleApi(req, res, url) {
    const ip = clientIp(req, trustProxy);
    const clientId = String(req.headers['x-client-id'] || '').slice(0, 64);
    const parts = url.pathname.split('/').filter(Boolean); // ['api','songs',id,action]

    if (parts[1] === 'health' && req.method === 'GET') return send(res, 200, { ok: true });
    if (parts[1] === 'auth') return handleAuth(req, res, parts[2], ip);
    if (parts[1] !== 'songs') return send(res, 404, { error: 'Not found' });

    const id = parts[2];
    const action = parts[3];

    // GET /api/songs/of-the-day
    if (id === 'of-the-day' && !action && req.method === 'GET') {
      const song = await store.songOfTheDay(new Date(), clientId, (await currentUser(req) || {}).id);
      return song ? send(res, 200, song) : send(res, 404, { error: 'No songs yet' });
    }

    // GET /api/songs
    if (!id && req.method === 'GET') {
      const q = url.searchParams;
      return send(res, 200, await store.list({
        q: (q.get('q') || '').slice(0, 100), sort: q.get('sort') || 'newest',
        page: q.get('page'), pageSize: q.get('pageSize'), clientId, userId: (await currentUser(req) || {}).id,
        user: (q.get('user') || '').slice(0, 24),
      }));
    }

    // POST /api/songs
    if (!id && req.method === 'POST') {
      if (!limitPosts(ip)) return send(res, 429, { error: 'Too many songs shared, try again in a minute' });
      const { value, error } = validateSong(await readJson(req));
      if (error) return send(res, 400, { error });
      // Signed-in users post under their username and own the song through their account.
      const user = await currentUser(req);
      if (user) value.author = user.username;
      return send(res, 201, await store.create(value, user ? user.id : null));
    }

    if (!id) return send(res, 405, { error: 'Method not allowed' });

    // DELETE /api/songs/:id
    if (!action && req.method === 'DELETE') {
      if (!limitActions(ip)) return send(res, 429, { error: 'Slow down a little' });
      const result = await store.remove(id, String(req.headers['x-edit-token'] || ''), (await currentUser(req) || {}).id);
      if (result === 'not_found') return send(res, 404, { error: 'Song not found' });
      if (result === 'forbidden') return send(res, 403, { error: 'You can only delete songs you shared' });
      return send(res, 200, { ok: true });
    }

    // GET|POST /api/songs/:id/comments, DELETE /api/songs/:id/comments/:commentId
    if (action === 'comments') {
      const commentId = parts[4];
      const user = await currentUser(req) || {};
      if (!commentId && req.method === 'GET') {
        const result = await store.listComments(id, { clientId, userId: user.id });
        return result ? send(res, 200, result) : send(res, 404, { error: 'Song not found' });
      }
      if (!commentId && req.method === 'POST') {
        if (!clientId) return send(res, 400, { error: 'X-Client-Id header required' });
        if (!limitPosts(ip)) return send(res, 429, { error: 'Too many comments, try again in a minute' });
        const { value, error } = validateComment(await readJson(req));
        if (error) return send(res, 400, { error });
        if (user.username) value.author = user.username;
        const comment = await store.addComment(id, value, clientId, user.id || null);
        return comment ? send(res, 201, comment) : send(res, 404, { error: 'Song not found' });
      }
      if (commentId && parts.length === 5 && req.method === 'DELETE') {
        if (!limitActions(ip)) return send(res, 429, { error: 'Slow down a little' });
        const result = await store.removeComment(id, commentId, clientId, user.id);
        if (result === 'not_found') return send(res, 404, { error: 'Comment not found' });
        if (result === 'forbidden') return send(res, 403, { error: 'You can only delete your own comments' });
        return send(res, 200, { ok: true });
      }
      return send(res, 405, { error: 'Method not allowed' });
    }

    // POST /api/songs/:id/like | /report
    if ((action === 'like' || action === 'report') && req.method === 'POST') {
      if (!clientId) return send(res, 400, { error: 'X-Client-Id header required' });
      if (!limitActions(ip)) return send(res, 429, { error: 'Slow down a little' });
      if (action === 'like') {
        const song = await store.toggleLike(id, clientId, (await currentUser(req) || {}).id);
        return song ? send(res, 200, song) : send(res, 404, { error: 'Song not found' });
      }
      return (await store.report(id, clientId))
        ? send(res, 200, { ok: true }) : send(res, 404, { error: 'Song not found' });
    }

    return send(res, 405, { error: 'Method not allowed' });
  }

  return http.createServer(async (req, res) => {
    for (const [k, v] of Object.entries(securityHeaders)) res.setHeader(k, v);
    try {
      let url;
      try { url = new URL(req.url, 'http://localhost'); }
      catch (_) { return send(res, 400, { error: 'Bad request' }); }
      if (url.pathname.startsWith('/api/')) return await handleApi(req, res, url);

      const file = STATIC[url.pathname] || (MODULE_PATH.test(url.pathname) ? url.pathname.slice(1) : null);
      const notFound = async () => {
        const page = req.method === 'GET' ? await fs.promises.readFile(path.join(ROOT, '404.html')).catch(() => null) : null;
        res.writeHead(404, { 'Content-Type': page ? TYPES['.html'] : 'text/plain; charset=utf-8' });
        res.end(page || 'Not found');
      };
      if (!file || req.method !== 'GET') return await notFound();
      let body = await fs.promises.readFile(path.join(ROOT, file)).catch(() => null);
      if (!body) return await notFound();
      if (file === 'index.html' || file === 'robots.txt') body = body.toString().replaceAll('__ORIGIN__', originOf(req));
      await sendStatic(req, res, body, TYPES[path.extname(file)] || 'application/octet-stream');
    } catch (err) {
      const status = err.status || 500;
      if (status === 500) console.error(err);
      if (!res.headersSent) send(res, status, { error: status === 500 ? 'Server error' : err.message });
    }
  });
}

if (require.main === module) {
  const port = Number(process.env.PORT) || 3000;
  let dataFile = process.env.DATA_FILE || path.join(ROOT, 'data', 'gaanbox.db');
  let legacyJson = path.join(path.dirname(dataFile), 'songs.json');
  if (dataFile.endsWith('.json')) { // old-style DATA_FILE: import it into a SQLite file beside it
    legacyJson = dataFile;
    dataFile = dataFile.replace(/\.json$/, '.db');
  }
  const { TURSO_DATABASE_URL: url, TURSO_AUTH_TOKEN: token } = process.env;
  const turso = url && token ? { url, token } : null;
  const store = new Store(dataFile, { legacyJson, turso });
  if (store.imported) console.log(`Imported ${store.imported} songs from ${legacyJson} into ${dataFile}`);
  store.ready.then(() => {
    createServer({ store }).listen(port, () => {
      console.log(`GaanBox running at http://localhost:${port} (database: ${turso ? 'Turso' : dataFile})`);
    });
  }).catch(err => {
    console.error(`Could not open the database: ${err.message}`);
    process.exit(1);
  });
}

module.exports = { createServer };
