'use strict';

// The key to the box. The owner chooses it on the first visit; only a salted hash is stored.

const crypto = require('node:crypto');
const { promisify } = require('node:util');
const box = require('./box');
const { Refuse } = require('./refuse');

const scrypt = promisify(crypto.scrypt);
const COOKIE = 'gb_key';
const SESSION_MS = 60 * 24 * 60 * 60 * 1000;

let known = null; // a key never changes once set, so one read per server instance is enough
const current = async () => (known ||= (await box.read()).key);

const same = (a, b) => {
  const [x, y] = [a, b].map(v => crypto.createHash('sha256').update(String(v)).digest());
  return crypto.timingSafeEqual(x, y);
};

async function set(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const key = { salt, hash: (await scrypt(password, salt, 32)).toString('hex'), secret: crypto.randomBytes(32).toString('hex') };
  await box.update(b => {
    if (b.key) throw new Refuse(409, 'This box already has a key.');
    b.key = key;
  });
  known = key;
}

async function fits(password) {
  const key = await current();
  return !!key && same((await scrypt(password, key.salt, 32)).toString('hex'), key.hash);
}

const sign = (key, expires) => crypto.createHmac('sha256', key.secret).update(`session:${expires}`).digest('base64url');

async function remember(req, res, on) {
  const expires = Date.now() + SESSION_MS;
  const value = on ? `${expires}.${sign(await current(), expires)}` : '';
  const secure = req.headers['x-forwarded-proto'] === 'https' ? '; Secure' : '';
  res.setHeader('Set-Cookie', `${COOKIE}=${value}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${on ? SESSION_MS / 1000 : 0}${secure}`);
}

async function requireOwner(req) {
  const cookie = String(req.headers.cookie || '').split(';').map(c => c.trim()).find(c => c.startsWith(`${COOKIE}=`));
  const [expires, sig] = (cookie || '').slice(COOKIE.length + 1).split('.');
  if (sig && Number(expires) > Date.now()) {
    const key = await current();
    if (key && same(sig, sign(key, expires))) return;
  }
  throw new Refuse(401, 'Open the box with your key first.');
}

module.exports = { isSet: async () => !!(await current()), set, fits, remember, requireOwner, forget() { known = null; } };
