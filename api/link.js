'use strict';

const { route, throttle } = require('../lib/http');
const { cleanLink } = require('../lib/song');

const SOURCES = [
  [/^((www|m|music)\.)?youtube\.com$|^youtu\.be$/, 'https://www.youtube.com/oembed?format=json&url='],
  [/^open\.spotify\.com$/, 'https://open.spotify.com/oembed?url='],
];

// "(Official Video)", "[4K Remaster]" and the like say nothing about the song.
const NOISE = /\s*[([][^()[\]]*\b(official|video|audio|lyrics?|lyrical|remaster(ed)?|hd|4k|visuali[sz]er)\b[^()[\]]*[)\]]/gi;
const tidy = title => {
  const text = String(title || '').replace(/\s+/g, ' ').trim();
  return (text.replace(NOISE, '').trim() || text).slice(0, 120);
};

// Title of a pasted YouTube or Spotify link, so nobody has to type it twice. Only those two hosts are contacted.
module.exports = route({
  async GET({ req, query }) {
    const link = cleanLink((query.get('url') || '').slice(0, 500));
    const source = link && SOURCES.find(([host]) => host.test(new URL(link).hostname));
    if (!source || !throttle(req, 'link', 600, 60 * 60 * 1000)) return { title: '' };
    try {
      const reply = await fetch(source[1] + encodeURIComponent(link), { signal: AbortSignal.timeout(4000) });
      const { title } = reply.ok ? await reply.json() : {};
      return { title: tidy(title) };
    } catch (_) {
      return { title: '' }; // a convenience only
    }
  },
});

module.exports.tidy = tidy;
