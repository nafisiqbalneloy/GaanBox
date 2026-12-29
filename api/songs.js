'use strict';

const crypto = require('node:crypto');
const { open } = require('../lib/db');
const { route, Refuse, readBody, requireOwner, throttle } = require('../lib/http');
const { readSong } = require('../lib/song');

const HOUR = 60 * 60 * 1000;

const shape = r => ({
  id: r.id, title: r.title, artist: r.artist, link: r.link, story: r.story, color: r.color,
  createdAt: Number(r.created_at), heard: !!r.heard, kept: !!r.kept,
});

module.exports = route({
  // Anyone: drop a song in. Nothing about the sender is stored with it.
  async POST({ req }) {
    const body = await readBody(req);
    if (body.website) return { ok: true }; // a field people cannot see; only bots fill it in
    const { value, error } = readSong(body);
    if (error) throw new Refuse(400, error);
    if (!await throttle(req, 'song', 40, HOUR)) throw new Refuse(429, 'এক ঘণ্টায় অনেকগুলো দিয়ে ফেলেছ। একটু জিরিয়ে আবার দাও।');
    const db = await open();
    await db.run('INSERT INTO songs (id, title, artist, link, story, color, created_at) VALUES (?,?,?,?,?,?,?)',
      [crypto.randomUUID(), value.title, value.artist, value.link, value.story, value.color, Date.now()]);
    return { ok: true };
  },

  // Everything below is for the owner of the box.
  async GET({ req }) {
    requireOwner(req);
    const rows = await (await open()).all('SELECT * FROM songs ORDER BY created_at DESC, rowid DESC LIMIT 1000');
    return { songs: rows.map(shape) };
  },

  async PATCH({ req, query }) {
    requireOwner(req);
    const body = await readBody(req);
    const fields = ['heard', 'kept'].filter(f => typeof body[f] === 'boolean');
    if (!fields.length) throw new Refuse(400, 'কী বদলাতে হবে বোঝা গেল না।');
    const { changes } = await (await open()).run(`UPDATE songs SET ${fields.map(f => `${f} = ?`).join(', ')} WHERE id = ?`,
      [...fields.map(f => Number(body[f])), query.get('id') || '']);
    if (!changes) throw new Refuse(404, 'গানটা আর বাক্সে নেই।');
    return { ok: true };
  },

  async DELETE({ req, query }) {
    requireOwner(req);
    const { changes } = await (await open()).run('DELETE FROM songs WHERE id = ?', [query.get('id') || '']);
    if (!changes) throw new Refuse(404, 'গানটা আর বাক্সে নেই।');
    return { ok: true };
  },
});
