'use strict';

const { route, Refuse, readBody, throttle } = require('../lib/http');
const key = require('../lib/key');

module.exports = route({
  // Has this box been given a key yet?
  async GET() {
    return { set: await key.isSet() };
  },

  // Opens the box. The first time, the password given becomes the key.
  async POST({ req, res }) {
    const { password, first } = await readBody(req);
    if (!throttle(req, 'key', 10, 15 * 60 * 1000)) throw new Refuse(429, 'Too many tries. Wait fifteen minutes.');
    if (typeof password !== 'string' || password.length > 200) throw new Refuse(400, 'Type your key.');
    if (first === true) {
      if (password.length < 8) throw new Refuse(400, 'Make it at least 8 characters.');
      await key.set(password);
    } else if (!await key.fits(password)) throw new Refuse(401, "That key doesn’t fit.");
    await key.remember(req, res, true);
    return { ok: true };
  },

  // Locks it again in this browser.
  async DELETE({ req, res }) {
    await key.remember(req, res, false);
    return { ok: true };
  },
});
