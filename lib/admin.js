'use strict';

// The one person who looks after the site. Sees which boxes exist and how full they are, never what is in them.

const crypto = require('node:crypto');
const boxes = require('./boxes');
const { query } = require('./db');
const { Refuse } = require('./refuse');

// The admin picks their own key through a link that works once. Only the link's fingerprint is kept here.
let setup = { hash: 'f5aaeb44157d0a8aa954b0a39c9950eb0a95cc43b2d053b960eae4b286961044', until: Date.parse('2027-01-07T00:00:00Z') };

const asBox = row => row && { ...row, name: 'admin', session: 7 * 24 * 60 * 60 * 1000 }; // nobody can call a box "admin"

async function find() {
  return asBox((await query('SELECT salt, hash, secret FROM admin WHERE id = 1'))[0]) || null;
}

/** Sets the admin key, the first time only. */
async function begin(code, password) {
  const given = crypto.createHash('sha256').update(String(code)).digest();
  if (Date.now() > setup.until || !crypto.timingSafeEqual(given, Buffer.from(setup.hash, 'hex'))) throw new Refuse(403, 'This setup link doesn’t work any more.');
  if (typeof password === 'string' && password.length < 12) throw new Refuse(400, 'Make the admin key at least 12 characters.');
  const key = await boxes.newKey(password);
  const [row] = await query(`INSERT INTO admin (id, salt, hash, secret, created_at) VALUES (1, $1, $2, $3, $4)
    ON CONFLICT (id) DO NOTHING RETURNING salt, hash, secret`, [key.salt, key.hash, key.secret, Date.now()]);
  if (!row) throw new Refuse(403, 'The admin key is already set. Open with it instead.');
  return asBox(row);
}

async function need(req) {
  const admin = await find();
  if (!admin || !boxes.signed(req, admin)) throw new Refuse(401, 'Open with the admin key first.');
  return admin;
}

module.exports = { find, begin, need, use(next) { setup = next; } };
