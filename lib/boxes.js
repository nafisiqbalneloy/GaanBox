'use strict';

// Boxes: their names, their keys, and who may open them.

const crypto = require('node:crypto');
const { promisify } = require('node:util');
const { query } = require('./db');
const { Refuse } = require('./refuse');

const scrypt = promisify(crypto.scrypt);
const SESSION_MS = 60 * 24 * 60 * 60 * 1000;
const TRIES = 10;
const TRIES_MS = 15 * 60 * 1000;

const NAME = /^[a-z0-9][a-z0-9-]{1,22}[a-z0-9]$/;
const TAKEN = new Set(['api', 'js', 'css', 'fonts', 'img', 'box', 'baksho', 'index', 'admin', 'about', 'help', 'login', 'new', 'www',
  'static', 'assets', 'public', 'favicon', 'robots', 'sitemap', 'gaanbaksho', 'gaanbox', 'vercel', 'everyone', 'support', 'example', '404']);

const cleanName = v => String(typeof v === 'string' ? v : '').trim().toLowerCase().replace(/[\s_]+/g, '-');
/** "neloy-khan" is shown as "Neloy Khan". */
const shown = name => name.split('-').filter(Boolean).map(w => w[0].toUpperCase() + w.slice(1)).join(' ');

const same = (a, b) => {
  const [x, y] = [a, b].map(v => crypto.createHash('sha256').update(String(v)).digest());
  return crypto.timingSafeEqual(x, y);
};
const hash = async (password, salt) => (await scrypt(password, salt, 32)).toString('hex');
const mac = (box, text) => crypto.createHmac('sha256', box.secret).update(text).digest('base64url');

async function find(name) {
  const clean = cleanName(name);
  const [box] = NAME.test(clean) ? await query('SELECT id, name, salt, hash, secret FROM boxes WHERE name = $1', [clean]) : [];
  return box || null;
}

async function need(name) {
  const box = await find(name);
  if (!box) throw new Refuse(404, 'There’s no box by that name.');
  return box;
}

function checkName(raw) {
  const name = cleanName(raw);
  if (!NAME.test(name)) throw new Refuse(400, 'Use 3 to 24 letters a–z, numbers or dashes for the name.');
  if (TAKEN.has(name)) throw new Refuse(409, 'That name is taken. Try another.');
  return name;
}

async function newKey(password) {
  if (typeof password !== 'string' || password.length < 8) throw new Refuse(400, 'Make the key at least 8 characters.');
  if (password.length > 200) throw new Refuse(400, 'That key is too long.');
  const salt = crypto.randomBytes(16).toString('hex');
  return { salt, hash: await hash(password, salt), secret: crypto.randomBytes(32).toString('hex') };
}

async function create(name, key) {
  const [box] = await query(`INSERT INTO boxes (name, salt, hash, secret, created_at) VALUES ($1, $2, $3, $4, $5)
    ON CONFLICT (name) DO NOTHING RETURNING id, name, salt, hash, secret`, [name, key.salt, key.hash, key.secret, Date.now()]);
  if (!box) throw new Refuse(409, 'That name is taken. Try another.');
  return box;
}

const fits = async (key, password) => typeof password === 'string' && password.length <= 200 && same(await hash(password, key.salt), key.hash);

/** Checks a key, counting tries in the database so every server instance sees the same number. */
async function unlock(req, box, password) {
  const now = Date.now();
  const slot = Math.floor(now / TRIES_MS);
  const who = mac(box, `try:${slot}:${req.headers['x-real-ip'] || req.socket?.remoteAddress || ''}`);
  await query('DELETE FROM tries WHERE expires < $1', [now]);
  const [{ n }] = await query(`INSERT INTO tries (key, n, expires) VALUES ($1, 1, $2)
    ON CONFLICT (key) DO UPDATE SET n = tries.n + 1 RETURNING n`, [who, (slot + 1) * TRIES_MS]);
  if (Number(n) > TRIES) throw new Refuse(429, 'Too many tries. Wait fifteen minutes.');
  if (!await fits(box, password)) throw new Refuse(401, 'That key doesn’t fit.');
}

/* ---------- staying signed in: one cookie per box, signed with that box's own secret ---------- */

function remember(req, res, box, on = true) {
  const lasts = box.session || SESSION_MS;
  const expires = Date.now() + lasts;
  const value = on ? `${expires}.${mac(box, `session:${expires}`)}` : '';
  const secure = req.headers['x-forwarded-proto'] === 'https' ? '; Secure' : '';
  res.setHeader('Set-Cookie', `gb_${box.name}=${value}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${on ? lasts / 1000 : 0}${secure}`);
}

/** Whether this browser holds a valid cookie for the box. */
function signed(req, box) {
  const start = `gb_${box.name}=`;
  const cookie = String(req.headers.cookie || '').split(';').map(c => c.trim()).find(c => c.startsWith(start));
  const [expires, sig] = (cookie || '').slice(start.length).split('.');
  return !!sig && Number(expires) > Date.now() && same(sig, mac(box, `session:${expires}`));
}

async function owned(req, name) {
  const box = await need(name);
  if (!signed(req, box)) throw new Refuse(401, 'Open the box with its key first.');
  return box;
}

module.exports = { find, need, checkName, newKey, create, fits, unlock, remember, signed, owned, shown, cleanName };
