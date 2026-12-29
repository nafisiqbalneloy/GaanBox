'use strict';

const COLORS = ['lal', 'shobuj', 'neel', 'jaam', 'holud'];
const LIMITS = { title: 120, artist: 120, link: 500, story: 2000 };

const oneLine = v => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim() : '');

/** People paste links without https:// all the time; accept those too. '' when empty, null when unusable. */
function cleanLink(value) {
  const text = oneLine(value);
  if (!text) return '';
  try {
    const url = new URL(/^[a-z][a-z0-9+.-]*:/i.test(text) ? text : `https://${text}`);
    return /^https?:$/.test(url.protocol) && url.hostname.includes('.') ? url.href : null;
  } catch (_) { return null; }
}

/** Returns { value } or { error, field }. */
function readSong(body) {
  const value = {
    title: oneLine(body.title),
    artist: oneLine(body.artist),
    link: cleanLink(body.link),
    story: typeof body.story === 'string' ? body.story.replace(/\r\n?/g, '\n').replace(/\n{3,}/g, '\n\n').trim() : '',
    color: COLORS.includes(body.color) ? body.color : COLORS[0],
  };
  if (!value.title) return { field: 'title', error: "What’s the song called?" };
  if (value.link === null) return { field: 'link', error: "That link doesn’t look right. Copy it again, or leave it empty." };
  if (!value.story) return { field: 'story', error: 'The story is the whole point. Two lines will do.' };
  for (const [field, max] of Object.entries(LIMITS)) {
    if (value[field].length > max) return { field, error: 'That one is a little too long.' };
  }
  return { value };
}

module.exports = { readSong, cleanLink, COLORS, LIMITS };
