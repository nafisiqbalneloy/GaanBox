'use strict';
// Local stand-in for Vercel: serves public/ and runs the functions in api/. Not used in production.
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.mjs': 'text/javascript', '.woff2': 'font/woff2',
  '.webp': 'image/webp', '.png': 'image/png', '.svg': 'image/svg+xml' };
const config = require('../vercel.json');
const headers = config.headers[0].headers;

function createServer() {
  return http.createServer((req, res) => {
    for (const { key, value } of headers) res.setHeader(key, value);
    const { pathname } = new URL(req.url, 'http://localhost');
    if (pathname === '/baksho') { res.writeHead(307, { Location: '/?old=1' }); return res.end(); }
    const api = pathname.match(/^\/api\/([a-z]+)$/);
    if (api && fs.existsSync(path.join(root, 'api', `${api[1]}.js`))) return require(`../api/${api[1]}.js`)(req, res);

    let file = path.normalize(path.join(root, 'public', pathname === '/' ? 'index.html' : pathname));
    if (!path.extname(file)) file += '.html';
    const box = !fs.existsSync(file) && pathname.match(/^\/([\w-]{3,40})(\/box)?$/);
    if (box) {
      req.url = `/api/page?name=${box[1]}${box[2] ? '&side=owner' : ''}`;
      return require('../api/page.js')(req, res);
    }
    const found = file.startsWith(path.join(root, 'public') + path.sep) && fs.existsSync(file);
    if (!found) { file = path.join(root, 'public', '404.html'); res.statusCode = 404; }
    res.setHeader('Content-Type', TYPES[path.extname(file)] || 'application/octet-stream');
    let body = fs.readFileSync(file);
    if (file.endsWith('.html')) body = body.toString().replaceAll('__ORIGIN__', `http://${req.headers.host}`);
    res.end(body);
  });
}

if (require.main === module) {
  const { PGlite } = require('@electric-sql/pglite');
  fs.mkdirSync(path.join(root, 'data'), { recursive: true });
  const pg = new PGlite(path.join(root, 'data', 'pg'));
  require('../lib/db').use(async (text, params) => (await pg.query(text, params)).rows);
  const port = Number(process.env.PORT) || 3000;
  createServer().listen(port, () => console.log(`http://localhost:${port}`));
}

module.exports = { createServer };
