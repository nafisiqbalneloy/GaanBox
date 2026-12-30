'use strict';

// /<name> and /<name>/box. Rendered on the server so a shared link previews with the right name,
// and a name nobody has gives a real 404.

const fs = require('node:fs');
const path = require('node:path');
const boxes = require('../lib/boxes');

const files = Object.fromEntries(['visitor', 'owner', 'nobody', 'admin'].map(f => [f, fs.readFileSync(path.join(__dirname, '..', 'pages', `${f}.html`), 'utf8')]));

function originOf(req) {
  if (process.env.VERCEL_ENV === 'production') return `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`;
  const host = String(req.headers.host || '');
  return `${process.env.VERCEL ? 'https' : 'http'}://${/^[a-z0-9.:-]+$/i.test(host) ? host : 'localhost'}`;
}

module.exports = async (req, res) => {
  const query = new URL(req.url, 'http://localhost').searchParams;
  const asked = query.get('name') || '';
  const owner = query.get('side') === 'owner';
  const send = (status, page, name, cache) => {
    res.statusCode = status;
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Cache-Control', cache);
    // Names are a-z, 0-9 and dashes only, so they are safe to put in the page as they are.
    res.end(files[page].replaceAll('__ORIGIN__', originOf(req)).replaceAll('__NAME__', name).replaceAll('__WHO__', boxes.shown(name)));
  };
  if (asked.toLowerCase() === 'example') return send(200, 'owner', 'example', 'public, max-age=0, s-maxage=3600'); // needs no database
  if (asked.toLowerCase() === 'admin') return send(200, 'admin', '', 'no-store');
  try {
    const box = await boxes.find(asked);
    if (!box) return send(404, 'nobody', '', 'no-store');
    if (box.name !== asked) {
      res.statusCode = 308;
      res.setHeader('Location', `/${box.name}${owner ? '/box' : ''}`);
      return res.end();
    }
    return send(200, owner ? 'owner' : 'visitor', box.name, 'no-store');
  } catch (err) {
    console.error(err);
    res.statusCode = 500;
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    return res.end('Something broke on the server. Try again in a bit.');
  }
};
