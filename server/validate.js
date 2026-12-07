'use strict';

const MOODS = ['😊 Happy', '😢 Sad', '🔥 Energetic', '🌙 Calm', '💘 Romantic', '🧠 Nostalgic'];
const LIMITS = { name: 100, artist: 100, story: 600, author: 40 };
const COMMENT_LIMITS = { body: 300, author: 40 };
const MAX_TAGS = 5;
const MAX_TAG_LENGTH = 24;

// Mirrors parseTags in src/helpers.js: accepts "a, #b" or an array; lowercase, unique, at most 5.
// Commas never survive inside a tag, so the store can keep tags as a comma-separated string.
function parseTags(value) {
  const list = (Array.isArray(value) ? value.filter(t => typeof t === 'string').join(',') : String(value || '')).split(',');
  const tags = list
    .map(t => t.trim().replace(/^#+/, '').trim().toLowerCase().replace(/\s+/g, ' ').slice(0, MAX_TAG_LENGTH).trim())
    .filter(Boolean);
  return [...new Set(tags)].slice(0, MAX_TAGS);
}

function isHttpUrl(value) {
  try {
    const u = new URL(value);
    return u.protocol === 'http:' || u.protocol === 'https:';
  } catch (_) {
    return false;
  }
}

const clean = v => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim() : '');

// Returns { value } or { error }.
function validateSong(body) {
  if (!body || typeof body !== 'object') return { error: 'Invalid JSON body' };

  const story = typeof body.story === 'string' ? body.story.trim() : '';
  const value = {
    name: clean(body.name),
    artist: clean(body.artist),
    link: typeof body.link === 'string' ? body.link.trim() : '',
    story,
    mood: MOODS.includes(body.mood) ? body.mood : '',
    tags: parseTags(body.tags),
    author: clean(body.author) || 'Anonymous',
  };

  if (!value.name || !value.artist || !value.story || !value.link) {
    return { error: 'name, artist, link and story are required' };
  }
  for (const [field, max] of Object.entries(LIMITS)) {
    if (value[field].length > max) return { error: `${field} must be at most ${max} characters` };
  }
  if (!isHttpUrl(value.link) || value.link.length > 500) {
    return { error: 'link must be a valid http(s) URL' };
  }
  return { value };
}

// Returns { value } or { error } for a comment body like { body, author }.
function validateComment(body) {
  if (!body || typeof body !== 'object') return { error: 'Invalid JSON body' };
  const value = { body: clean(body.body), author: clean(body.author) || 'Anonymous' };
  if (!value.body) return { error: 'body is required' };
  for (const [field, max] of Object.entries(COMMENT_LIMITS)) {
    if (value[field].length > max) return { error: `${field} must be at most ${max} characters` };
  }
  return { value };
}

module.exports = { validateSong, validateComment, COMMENT_LIMITS, parseTags, isHttpUrl, MOODS, LIMITS, MAX_TAGS, MAX_TAG_LENGTH };
