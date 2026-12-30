'use strict';

const admin = require('../lib/admin');
const boxes = require('../lib/boxes');
const { query } = require('../lib/db');
const { route, Refuse, readBody, throttle } = require('../lib/http');

const DAY = 24 * 60 * 60 * 1000;
const MOST = 2000;

module.exports = route({
  // Every box with its counts. Song titles and stories are left out on purpose.
  async GET({ req }) {
    await admin.need(req);
    const week = Date.now() - 7 * DAY;
    const [all] = await query(`SELECT (SELECT COUNT(*) FROM boxes) AS boxes, (SELECT COUNT(*) FROM songs) AS songs,
      (SELECT COUNT(*) FROM boxes WHERE created_at > $1) AS new_boxes, (SELECT COUNT(*) FROM songs WHERE created_at > $1) AS new_songs,
      pg_database_size(current_database()) AS bytes`, [week]);
    const rows = await query(`SELECT b.name, b.created_at, COUNT(s.id) AS songs, MAX(s.created_at) AS last_song
      FROM boxes b LEFT JOIN songs s ON s.box = b.id GROUP BY b.id ORDER BY b.created_at DESC LIMIT ${MOST}`);
    return {
      boxes: Number(all.boxes), songs: Number(all.songs), newBoxes: Number(all.new_boxes), newSongs: Number(all.new_songs), bytes: Number(all.bytes),
      list: rows.map(r => ({ name: r.name, madeAt: Number(r.created_at), songs: Number(r.songs), lastSongAt: r.last_song === null ? null : Number(r.last_song) })),
    };
  },

  // Opens the page with the admin key, or sets that key with the one-time setup link.
  async POST({ req, res }) {
    const { password, setup } = await readBody(req);
    if (setup !== undefined) {
      if (!throttle(req, 'setup', 10, DAY / 24)) throw new Refuse(429, 'Too many tries. Wait an hour.');
      boxes.remember(req, res, await admin.begin(setup, password));
      return { ok: true };
    }
    const me = await admin.find();
    if (!me) throw new Refuse(403, 'There’s no admin key yet. Use the setup link first.');
    await boxes.unlock(req, me, password);
    boxes.remember(req, res, me);
    return { ok: true };
  },

  // With ?box= deletes that box and its songs; without, locks the page in this browser.
  async DELETE({ req, res, query: q }) {
    const me = await admin.need(req);
    if (!q.has('box')) {
      boxes.remember(req, res, me, false);
      return { ok: true };
    }
    const box = await boxes.need(q.get('box'));
    await query('DELETE FROM boxes WHERE id = $1', [box.id]);
    return { ok: true };
  },
});
