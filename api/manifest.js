'use strict';

const boxes = require('../lib/boxes');

// What a phone reads when the site is put on its Home Screen. From a box, the icon opens that box.
module.exports = (req, res) => {
  const name = boxes.cleanName(new URL(req.url, 'http://localhost').searchParams.get('name'));
  const start = /^[a-z0-9-]{3,24}$/.test(name) && name !== 'example' ? `/${name}/box` : '/';
  res.setHeader('Content-Type', 'application/manifest+json; charset=utf-8');
  res.setHeader('Cache-Control', 'public, max-age=0, s-maxage=3600');
  res.end(JSON.stringify({
    id: start,
    start_url: start,
    scope: '/',
    name: 'গানবাক্স',
    short_name: 'গানবাক্স',
    display: 'standalone',
    background_color: '#113d36',
    theme_color: '#113d36',
    icons: [
      { src: '/img/app-192.png', sizes: '192x192', type: 'image/png' },
      { src: '/img/app-512.png', sizes: '512x512', type: 'image/png' },
      { src: '/img/app-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  }));
};
