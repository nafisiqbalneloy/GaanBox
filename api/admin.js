'use strict';

const admin = require('../lib/admin');
const boxes = require('../lib/boxes');
const { query } = require('../lib/db');
const { route, Refuse, readBody, throttle } = require('../lib/http');

const DAY = 24 * 60 * 60 * 1000;
const MOST = 2000;

module.exports = route({
  // Every box with its counts, and how many came each day. Song titles and stories are left out on purpose.
  // ?offset= is the reader's minutes ahead of UTC, so that a day starts at their midnight.
  async GET({ req, query: q }) {
    await admin.need(req);
    const offset = Math.max(-840, Math.min(840, Math.trunc(Number(q.get('offset'))) || 0)) * 60 * 1000;
    const today = Math.floor((Date.now() + offset) / DAY); // days are counted from 1 January 1970
    const [all] = await query(`SELECT (SELECT COUNT(*) FROM boxes) AS boxes, (SELECT COUNT(*) FROM songs) AS songs,
      (SELECT COUNT(DISTINCT box) FROM songs WHERE created_at >= $1) AS active,
      pg_database_size(current_database()) AS bytes`, [(today - 6) * DAY - offset]);
    const days = await query(`SELECT day, SUM(box) AS boxes, SUM(song) AS songs FROM (
        SELECT (created_at + $1::bigint) / ${DAY} AS day, 1 AS box, 0 AS song FROM boxes
        UNION ALL SELECT (created_at + $1::bigint) / ${DAY}, 0, 1 FROM songs
      ) AS made GROUP BY day ORDER BY day`, [offset]);
    const rows = await query(`SELECT b.name, b.created_at, COUNT(s.id) AS songs, MAX(s.created_at) AS last_song
      FROM boxes b LEFT JOIN songs s ON s.box = b.id GROUP BY b.id ORDER BY b.created_at DESC LIMIT ${MOST}`);
    return {
      boxes: Number(all.boxes), songs: Number(all.songs), active: Number(all.active), bytes: Number(all.bytes), today,
      days: days.map(d => ({ day: Number(d.day), boxes: Number(d.boxes), songs: Number(d.songs) })),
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
