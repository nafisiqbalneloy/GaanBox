'use strict';

const { route, Refuse, readBody, isPassword, setSession, throttle } = require('../lib/http');

// The key to the box: POST opens it, DELETE locks it again.
module.exports = route({
  async POST({ req, res }) {
    const { password } = await readBody(req);
    if (!await throttle(req, 'chabi', 10, 15 * 60 * 1000)) throw new Refuse(429, 'অনেকবার ভুল হলো। পনেরো মিনিট পরে আবার চেষ্টা করো।');
    if (typeof password !== 'string' || !isPassword(password)) throw new Refuse(401, 'চাবিটা মিলছে না।');
    setSession(req, res, true);
    return { ok: true };
  },
  async DELETE({ req, res }) {
    setSession(req, res, false);
    return { ok: true };
  },
});
