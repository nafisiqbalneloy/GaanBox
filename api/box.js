'use strict';

const boxes = require('../lib/boxes');
const oldBox = require('../lib/old-box');
const { query } = require('../lib/db');
const { route, Refuse, readBody, throttle } = require('../lib/http');

const HOUR = 60 * 60 * 1000;

module.exports = route({
  // Makes a box and opens it in this browser. With `old`, the first box moves in under its new name.
  async POST({ req, res }) {
    const { name: raw, password, old } = await readBody(req);
    const name = boxes.checkName(raw);
    if (!throttle(req, old ? 'move' : 'box', old ? 10 : 100, HOUR)) throw new Refuse(429, 'That’s enough for now. Try again in an hour.');

    if (old === true) {
      const before = await oldBox.read();
      if (!await boxes.fits(before.key, password)) throw new Refuse(401, 'That key doesn’t fit the old box.');
      const box = await boxes.create(name, before.key);
      if (before.songs.length) {
        await query(`INSERT INTO songs (id, box, title, artist, link, story, color, created_at, heard, kept)
          SELECT s.id, $1::bigint, s.title, s.artist, s.link, s.story, s.color, s."createdAt", s.heard, s.kept
          FROM json_to_recordset($2::json) AS s(id uuid, title text, artist text, link text, story text, color text, "createdAt" bigint, heard boolean, kept boolean)`,
        [box.id, JSON.stringify(before.songs)]);
      }
      await oldBox.moved(before, name);
      boxes.remember(req, res, box);
      return { name };
    }

    const [{ n }] = await query('SELECT COUNT(*) AS n FROM boxes WHERE created_at > $1', [Date.now() - 24 * HOUR]);
    if (Number(n) >= 2000) throw new Refuse(503, 'A lot of boxes were made today. Try again tomorrow.');
    const box = await boxes.create(name, await boxes.newKey(password));
    boxes.remember(req, res, box);
    return { name };
  },

  // Deletes the box and every song in it.
  async DELETE({ req, res, query: q }) {
    const box = await boxes.owned(req, q.get('box'));
    await query('DELETE FROM boxes WHERE id = $1', [box.id]);
    boxes.remember(req, res, box, false);
    return { ok: true };
  },
});
