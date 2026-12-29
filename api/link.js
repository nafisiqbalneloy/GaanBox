'use strict';

const { route, throttle } = require('../lib/http');
const { cleanLink } = require('../lib/song');

const SOURCES = [
  [/^((www|m|music)\.)?youtube\.com$|^youtu\.be$/, 'https://www.youtube.com/oembed?format=json&url='],
  [/^open\.spotify\.com$/, 'https://open.spotify.com/oembed?url='],
];

// Title of a pasted YouTube or Spotify link, so nobody has to type it twice. Only those two hosts are contacted.
module.exports = route({
  async GET({ req, query }) {
    const link = cleanLink((query.get('url') || '').slice(0, 500));
    const source = link && SOURCES.find(([host]) => host.test(new URL(link).hostname));
    if (!source || !await throttle(req, 'link', 60, 60 * 60 * 1000)) return { title: '' };
    try {
      const reply = await fetch(source[1] + encodeURIComponent(link), { signal: AbortSignal.timeout(4000) });
      const { title } = reply.ok ? await reply.json() : {};
      return { title: String(title || '').replace(/\s+/g, ' ').trim().slice(0, 120) };
    } catch (_) {
      return { title: '' }; // a convenience only
    }
  },
});
