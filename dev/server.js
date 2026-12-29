'use strict';
// Local stand-in for Vercel: serves public/ and runs the functions in api/. Not used in production.
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.mjs': 'text/javascript', '.woff2': 'font/woff2',
  '.webp': 'image/webp', '.png': 'image/png', '.svg': 'image/svg+xml' };
const headers = require('../vercel.json').headers[0].headers;

function createServer() {
  return http.createServer((req, res) => {
    for (const { key, value } of headers) res.setHeader(key, value);
    const { pathname } = new URL(req.url, 'http://localhost');
    const api = pathname.match(/^\/api\/([a-z]+)$/);
    if (api && fs.existsSync(path.join(root, 'api', `${api[1]}.js`))) return require(`../api/${api[1]}.js`)(req, res);

    let file = path.normalize(path.join(root, 'public', pathname === '/' ? 'index.html' : pathname));
    if (!path.extname(file)) file += '.html';
    const found = file.startsWith(path.join(root, 'public') + path.sep) && fs.existsSync(file);
    if (!found) { file = path.join(root, 'public', '404.html'); res.statusCode = 404; }
    res.setHeader('Content-Type', TYPES[path.extname(file)] || 'application/octet-stream');
    let body = fs.readFileSync(file);
    if (file.endsWith('.html')) body = body.toString().replaceAll('__ORIGIN__', `http://${req.headers.host}`);
    res.end(body);
  });
}

if (require.main === module) {
  process.env.DATA_FILE ||= path.join(root, 'data', 'gaanbaksho.db');
  if (!process.env.BOX_PASSWORD) {
    process.env.BOX_PASSWORD = 'gaanbaksho';
    console.log('BOX_PASSWORD not set, using "gaanbaksho" for this local run');
  }
  const port = Number(process.env.PORT) || 3000;
  createServer().listen(port, () => console.log(`http://localhost:${port}`));
}

module.exports = { createServer };
