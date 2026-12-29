'use strict';

const crypto = require('node:crypto');
const { open } = require('./db');

const MAX_BODY = 20 * 1024;
const COOKIE = 'gb_chabi';
const SESSION_MS = 60 * 24 * 60 * 60 * 1000;

class Refuse extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

function send(res, status, body) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(body));
}

/** Wraps { GET, POST, ... } handlers. What they return is sent as JSON; Refuse becomes an error reply. */
function route(methods) {
  return async (req, res) => {
    try {
      const handler = Object.hasOwn(methods, req.method) && methods[req.method];
      if (!handler) throw new Refuse(405, 'এভাবে হবে না।');
      const url = new URL(req.url, 'http://localhost');
      send(res, 200, await handler({ req, res, query: url.searchParams }));
    } catch (err) {
      if (err instanceof Refuse) return send(res, err.status, { error: err.message });
      console.error(err);
      send(res, err.status || 500, {
        error: err.status === 503 ? 'বাক্সটা এখনো বসানো শেষ হয়নি।' : 'সার্ভারে গোলমাল হয়েছে। একটু পরে আবার চেষ্টা করো।',
      });
    }
  };
}

async function readBody(req) {
  let raw;
  try {
    // Vercel has already read the stream and offers req.body; the local server has not.
    if (req.body !== undefined) raw = req.body;
    else {
      const chunks = [];
      let size = 0;
      for await (const chunk of req) {
        size += chunk.length;
        if (size <= MAX_BODY) chunks.push(chunk);
      }
      if (size > MAX_BODY) throw new Refuse(413, 'লেখাটা বেশি বড় হয়ে গেছে।');
      raw = Buffer.concat(chunks).toString();
    }
    const body = typeof raw === 'string' ? JSON.parse(raw) : raw;
    if (body && typeof body === 'object' && !Array.isArray(body)) return body;
  } catch (err) {
    if (err instanceof Refuse) throw err;
  }
  throw new Refuse(400, 'লেখাটা পড়া গেল না।');
}

/* ---------- the owner's key ---------- */

const secretFor = new Map();
function secret() {
  const password = process.env.BOX_PASSWORD || '';
  if (password.length < 8) throw Object.assign(new Error('BOX_PASSWORD is missing or shorter than 8 characters'), { status: 503 });
  // Derived from the password, so changing the password signs every browser out.
  if (!secretFor.has(password)) secretFor.set(password, crypto.scryptSync(password, 'gaanbaksho', 32));
  return secretFor.get(password);
}

const mac = text => crypto.createHmac('sha256', secret()).update(text).digest('base64url');
const same = (a, b) => {
  const [x, y] = [a, b].map(v => crypto.createHash('sha256').update(String(v)).digest());
  return crypto.timingSafeEqual(x, y);
};

const isPassword = given => same(given, (secret(), process.env.BOX_PASSWORD));

function setSession(req, res, on) {
  const expires = Date.now() + SESSION_MS;
  const value = on ? `${expires}.${mac(`session:${expires}`)}` : '';
  const secure = req.headers['x-forwarded-proto'] === 'https' ? '; Secure' : '';
  res.setHeader('Set-Cookie', `${COOKIE}=${value}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${on ? SESSION_MS / 1000 : 0}${secure}`);
}

function requireOwner(req) {
  const cookie = String(req.headers.cookie || '').split(';').map(c => c.trim()).find(c => c.startsWith(`${COOKIE}=`));
  const [expires, sig] = (cookie || '').slice(COOKIE.length + 1).split('.');
  if (!sig || !(Number(expires) > Date.now()) || !same(sig, mac(`session:${expires}`))) {
    throw new Refuse(401, 'আগে চাবি দিয়ে বাক্সটা খোলো।');
  }
}

/* ---------- rate limiting ---------- */

/** Counts requests per address in a shared table, since serverless instances share no memory.
 *  Only a keyed hash of the address is kept, and only until the window ends. */
async function throttle(req, kind, limit, windowMs) {
  const db = await open();
  const ip = String(req.headers['x-real-ip'] || req.socket?.remoteAddress || '');
  const slot = Math.floor(Date.now() / windowMs);
  await db.run('DELETE FROM throttle WHERE expires < ?', [Date.now()]);
  const { n } = await db.get(`INSERT INTO throttle (key, n, expires) VALUES (?, 1, ?)
    ON CONFLICT(key) DO UPDATE SET n = n + 1 RETURNING n`, [mac(`${kind}:${slot}:${ip}`), (slot + 1) * windowMs]);
  return Number(n) <= limit;
}

module.exports = { route, Refuse, readBody, isPassword, setSession, requireOwner, throttle };
