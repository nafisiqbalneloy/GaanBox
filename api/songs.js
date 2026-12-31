'use strict';

const crypto = require('node:crypto');
const bell = require('../lib/bell');
const boxes = require('../lib/boxes');
const { query } = require('../lib/db');
const { route, Refuse, readBody, throttle } = require('../lib/http');
const { readSong } = require('../lib/song');

const HOUR = 60 * 60 * 1000;
const PER_DAY = 200;
const ROOM = 3000;
const GONE = 'That song is no longer in the box.';
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;

/** Lets work go on after the answer is sent, so the sender never waits for it. */
async function later(work) {
  try { (await import('@vercel/functions')).waitUntil(work); } catch (err) { console.error(err); }
}

function songId(q) {
  const id = q.get('id') || '';
  if (!UUID.test(id)) throw new Refuse(404, GONE);
  return id;
}

module.exports = route({
  // Anyone: drop a song into a box. Nothing about the sender is stored with it.
  async POST({ req, query: q }) {
    const body = await readBody(req);
    if (body.website) return { ok: true }; // a field people cannot see; only bots fill it in
    const { value, error } = readSong(body);
    if (error) throw new Refuse(400, error);
    const now = Date.now();
    const name = boxes.cleanName(q.get('box'));
    // A campus or a phone network can put hundreds of people behind one address, so the tight limit is per box.
    if (!throttle(req, 'song', 400, HOUR) || !throttle(req, `song ${name}`, 60, HOUR)) {
      throw new Refuse(429, 'That’s a lot of songs for one hour. Take a break and come back.');
    }
    const added = await query(`INSERT INTO songs (id, box, title, artist, link, story, color, created_at)
      SELECT $1::uuid, b.id, $2::text, $3::text, $4::text, $5::text, $6::text, $7::bigint FROM boxes b
      WHERE b.name = $8
        AND (SELECT COUNT(*) FROM songs s WHERE s.box = b.id) < ${ROOM}
        AND (SELECT COUNT(*) FROM songs s WHERE s.box = b.id AND s.created_at > $9::bigint) < ${PER_DAY}
      RETURNING box`,
    [crypto.randomUUID(), value.title, value.artist, value.link, value.story, value.color, now, name, now - 24 * HOUR]);
    if (!added.length) {
      await boxes.need(name);
      throw new Refuse(503, 'The box is full for today. Try again tomorrow.');
    }
    await later(bell.ring({ id: added[0].box, name }));
    return { ok: true };
  },

  // Everything below is for the owner of the box.
  async GET({ req, query: q }) {
    const box = await boxes.owned(req, q.get('box'));
    const rows = await query('SELECT * FROM songs WHERE box = $1 ORDER BY created_at DESC, id', [box.id]);
    return { songs: rows.map(r => ({ id: r.id, title: r.title, artist: r.artist, link: r.link, story: r.story, color: r.color,
      createdAt: Number(r.created_at), heard: r.heard, kept: r.kept })) };
  },

  async PATCH({ req, query: q }) {
    const box = await boxes.owned(req, q.get('box'));
    const id = songId(q);
    const { heard, kept } = await readBody(req);
    if (typeof heard !== 'boolean' && typeof kept !== 'boolean') throw new Refuse(400, 'Nothing to change.');
    const changed = await query(`UPDATE songs SET heard = COALESCE($1::boolean, heard), kept = COALESCE($2::boolean, kept)
      WHERE id = $3 AND box = $4 RETURNING id`, [typeof heard === 'boolean' ? heard : null, typeof kept === 'boolean' ? kept : null, id, box.id]);
    if (!changed.length) throw new Refuse(404, GONE);
    return { ok: true };
  },

  async DELETE({ req, query: q }) {
    const box = await boxes.owned(req, q.get('box'));
    const gone = await query('DELETE FROM songs WHERE id = $1 AND box = $2 RETURNING id', [songId(q), box.id]);
    if (!gone.length) throw new Refuse(404, GONE);
    return { ok: true };
  },
});
