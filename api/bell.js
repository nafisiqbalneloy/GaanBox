'use strict';

const bell = require('../lib/bell');
const boxes = require('../lib/boxes');
const { route, readBody } = require('../lib/http');

// Notifications for the owner of a box, one browser at a time.
module.exports = route({
  // The key a browser needs before it can listen.
  async GET({ req, query }) {
    await boxes.owned(req, query.get('box'));
    return { key: (await bell.keys()).public };
  },
  async POST({ req, query }) {
    const box = await boxes.owned(req, query.get('box'));
    await bell.add(box, await readBody(req));
    return { ok: true };
  },
  async DELETE({ req, query }) {
    const box = await boxes.owned(req, query.get('box'));
    await bell.remove(box, (await readBody(req)).endpoint);
    return { ok: true };
  },
});
