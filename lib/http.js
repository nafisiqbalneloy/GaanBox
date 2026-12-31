'use strict';

const { Refuse } = require('./refuse');

const MAX_BODY = 20 * 1024;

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
      if (!handler) throw new Refuse(405, 'That does not work here.');
      const url = new URL(req.url, 'http://localhost');
      send(res, 200, await handler({ req, res, query: url.searchParams }));
    } catch (err) {
      if (err instanceof Refuse) return send(res, err.status, { error: err.message });
      console.error(err);
      send(res, err.status || 500, {
        error: err.status === 503 ? 'The box is not set up yet.' : 'Something broke on the server. Try again in a bit.',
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
      if (size > MAX_BODY) throw new Refuse(413, 'That is too long.');
      raw = Buffer.concat(chunks).toString();
    }
    const body = typeof raw === 'string' ? JSON.parse(raw) : raw;
    if (body && typeof body === 'object' && !Array.isArray(body)) return body;
  } catch (err) {
    if (err instanceof Refuse) throw err;
  }
  throw new Refuse(400, 'That could not be read.');
}

/** Counts requests per address in this instance's memory; nothing about the address is written down.
 *  The daily limits in box.js and songs.js are what hold across instances. */
const counts = new Map();
function throttle(req, kind, limit, windowMs) {
  const now = Date.now();
  if (counts.size > 5000) for (const [k, c] of counts) if (c.until < now) counts.delete(k);
  const key = `${kind} ${req.headers['x-real-ip'] || req.socket?.remoteAddress || ''}`;
  let count = counts.get(key);
  if (!count || count.until < now) counts.set(key, count = { n: 0, until: now + windowMs });
  count.n += 1;
  return count.n <= limit;
}

module.exports = { route, Refuse, readBody, throttle, forget: () => counts.clear() };
