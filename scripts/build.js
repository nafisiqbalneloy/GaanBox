'use strict';
// Copies public/ to dist/ and fills in the site's address, which link previews need in full.
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const host = process.env.VERCEL_PROJECT_PRODUCTION_URL || process.env.VERCEL_URL;
const origin = host ? `https://${host}` : 'http://localhost:3000';

fs.rmSync(path.join(root, 'dist'), { recursive: true, force: true });
fs.cpSync(path.join(root, 'public'), path.join(root, 'dist'), { recursive: true });
for (const file of fs.readdirSync(path.join(root, 'dist')).filter(f => f.endsWith('.html'))) {
  const full = path.join(root, 'dist', file);
  fs.writeFileSync(full, fs.readFileSync(full, 'utf8').replaceAll('__ORIGIN__', origin));
}
console.log(`dist/ ready for ${origin}`);
