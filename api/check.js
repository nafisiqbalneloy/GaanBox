'use strict';
// Preview only: rings a made-up phone, with the database and the push service replaced, on the real server.
const crypto = require('node:crypto');
module.exports = async (req, res) => {
  const out = {};
  try {
    require('./songs'); out.songs = 'loads';
    const wp = await import('web-push'); const m = wp.default || wp;
    const k = m.generateVAPIDKeys();
    const e = crypto.createECDH('prime256v1');
    const bell = require('../lib/bell');
    require('../lib/db').use(async t => /FROM bells/.test(t) ? [{ endpoint: 'https://fcm.googleapis.com/x', p256dh: e.generateKeys().toString('base64url'), auth: crypto.randomBytes(16).toString('base64url') }]
      : /push_key/.test(t) ? [{ public: k.publicKey, private: k.privateKey }] : /COUNT/.test(t) ? [{ n: 1 }] : []);
    bell.use(async (url, i) => { out.sent = { url, bytes: i.body.length, signed: /^vapid t=/.test(i.headers.Authorization) }; return new Response(null, { status: 201 }); });
    out.later = await new Promise(async done => { (await import('@vercel/functions')).waitUntil(bell.ring({ id: 1, name: 'x' }).then(() => done('ran'))); });
  } catch (err) { out.error = String(err.stack); }
  res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify(out));
};
