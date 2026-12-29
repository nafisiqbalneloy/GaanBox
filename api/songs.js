'use strict';

const crypto = require('node:crypto');
const box = require('../lib/box');
const { route, Refuse, readBody, throttle } = require('../lib/http');
const { requireOwner } = require('../lib/key');
const { readSong } = require('../lib/song');

const HOUR = 60 * 60 * 1000;
const PER_DAY = 200;
const ROOM = 3000;

const GONE = 'That song is no longer in the box.';

module.exports = route({
  // Anyone: drop a song in. Nothing about the sender is stored with it.
  async POST({ req }) {
    const body = await readBody(req);
    if (body.website) return { ok: true }; // a field people cannot see; only bots fill it in
    const { value, error } = readSong(body);
    if (error) throw new Refuse(400, error);
    if (!throttle(req, 'song', 30, HOUR)) throw new Refuse(429, "That’s a lot of songs for one hour. Take a break and come back.");
    const now = Date.now();
    await box.update(b => {
      if (b.songs.length >= ROOM || b.songs.filter(s => s.createdAt > now - 24 * HOUR).length >= PER_DAY) {
        throw new Refuse(503, 'The box is full for today. Try again tomorrow.');
      }
      b.songs.unshift({ id: crypto.randomUUID(), ...value, createdAt: now, heard: false, kept: false });
    }, { drop: true });
    return { ok: true };
  },

  // Everything below is for the owner of the box.
  async GET({ req }) {
    await requireOwner(req);
    return { songs: (await box.read()).songs };
  },

  async PATCH({ req, query }) {
    await requireOwner(req);
    const body = await readBody(req);
    const changes = Object.fromEntries(['heard', 'kept'].filter(f => typeof body[f] === 'boolean').map(f => [f, body[f]]));
    if (!Object.keys(changes).length) throw new Refuse(400, 'Nothing to change.');
    await box.update(b => {
      const song = b.songs.find(s => s.id === query.get('id'));
      if (!song) throw new Refuse(404, GONE);
      Object.assign(song, changes);
    });
    return { ok: true };
  },

  async DELETE({ req, query }) {
    await requireOwner(req);
    await box.update(b => {
      const at = b.songs.findIndex(s => s.id === query.get('id'));
      if (at < 0) throw new Refuse(404, GONE);
      b.songs.splice(at, 1);
    });
    return { ok: true };
  },
});
