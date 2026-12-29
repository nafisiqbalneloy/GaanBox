'use strict';

const boxes = require('../lib/boxes');
const { route, readBody } = require('../lib/http');

module.exports = route({
  // Opens a box in this browser.
  async POST({ req, res, query }) {
    const { password } = await readBody(req);
    const box = await boxes.need(query.get('box'));
    await boxes.unlock(req, box, password);
    boxes.remember(req, res, box);
    return { name: box.name };
  },
  // Locks it again.
  async DELETE({ req, res, query }) {
    boxes.remember(req, res, await boxes.owned(req, query.get('box')), false);
    return { ok: true };
  },
});
