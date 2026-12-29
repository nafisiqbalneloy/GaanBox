import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isValidUrl, getEmbedUrl, filterAndSort, normalizeSong, parseTags, canDeleteComment, commentsLabel } from '../src/helpers.js';

test('isValidUrl accepts only http(s) URLs', () => {
  assert.equal(isValidUrl('https://example.com/a'), true);
  assert.equal(isValidUrl('http://example.com'), true);
  assert.equal(isValidUrl('javascript:alert(1)'), false);
  assert.equal(isValidUrl('ftp://example.com'), false);
  assert.equal(isValidUrl('not a url'), false);
  assert.equal(isValidUrl(''), false);
});

test('getEmbedUrl handles YouTube link shapes', () => {
  const id = 'dQw4w9WgXcQ';
  const want = `https://www.youtube.com/embed/${id}`;
  assert.equal(getEmbedUrl(`https://www.youtube.com/watch?v=${id}&t=10`), want);
  assert.equal(getEmbedUrl(`https://m.youtube.com/watch?v=${id}`), want);
  assert.equal(getEmbedUrl(`https://music.youtube.com/watch?v=${id}`), want);
  assert.equal(getEmbedUrl(`https://youtu.be/${id}`), want);
  assert.equal(getEmbedUrl(`https://www.youtube.com/live/${id}?feature=share`), want);
  assert.equal(getEmbedUrl(`https://www.youtube.com/shorts/${id}`), want);
  assert.equal(getEmbedUrl(`https://www.youtube.com/embed/${id}`), want);
  assert.equal(getEmbedUrl('https://youtu.be/short'), null);
  assert.equal(getEmbedUrl('https://www.youtube.com/watch?v=bad'), null);
});

test('getEmbedUrl handles Spotify and rejects other hosts', () => {
  assert.equal(
    getEmbedUrl('https://open.spotify.com/track/4uLU6hMCjMI75M1A2tKUQC?si=abc'),
    'https://open.spotify.com/embed/track/4uLU6hMCjMI75M1A2tKUQC'
  );
  assert.equal(
    getEmbedUrl('https://open.spotify.com/intl-de/track/4uLU6hMCjMI75M1A2tKUQC?si=abc'),
    'https://open.spotify.com/embed/track/4uLU6hMCjMI75M1A2tKUQC'
  );
  assert.equal(
    getEmbedUrl('https://open.spotify.com/intl-pt-br/album/1DFixLWuPkv3KT3TnV35m3'),
    'https://open.spotify.com/embed/album/1DFixLWuPkv3KT3TnV35m3'
  );
  assert.equal(getEmbedUrl('https://open.spotify.com/artist/abc'), null);
  assert.equal(getEmbedUrl('https://open.spotify.com/intl-de/artist/abc'), null);
  assert.equal(getEmbedUrl('https://example.com/watch?v=dQw4w9WgXcQ'), null);
  assert.equal(getEmbedUrl('nonsense'), null);
});

const songs = [
  { name: 'Zebra', artist: 'Alpha', story: 'rainy day', mood: 'Calm', favorite: false, createdAt: 1 },
  { name: 'apple', artist: 'Charlie', story: 'road trip', mood: '', favorite: true, createdAt: 3 },
  { name: 'Mango', artist: 'bravo', story: 'first dance', favorite: true, createdAt: 2 },
];
const names = list => list.map(s => s.name);

test('filterAndSort sorts by each key and defaults to newest', () => {
  assert.deepEqual(names(filterAndSort(songs)), ['apple', 'Mango', 'Zebra']);
  assert.deepEqual(names(filterAndSort(songs, { sort: 'oldest' })), ['Zebra', 'Mango', 'apple']);
  assert.deepEqual(names(filterAndSort(songs, { sort: 'name' })), ['apple', 'Mango', 'Zebra']);
  assert.deepEqual(names(filterAndSort(songs, { sort: 'artist' })), ['Zebra', 'Mango', 'apple']);
  assert.deepEqual(names(filterAndSort(songs, { sort: 'bogus' })), ['apple', 'Mango', 'Zebra']);
});

test('filterAndSort searches name, artist, story and mood; supports favourites', () => {
  assert.deepEqual(names(filterAndSort(songs, { query: '  RAINY ' })), ['Zebra']);
  assert.deepEqual(names(filterAndSort(songs, { query: 'bravo' })), ['Mango']);
  assert.deepEqual(names(filterAndSort(songs, { query: 'calm' })), ['Zebra']);
  assert.deepEqual(names(filterAndSort(songs, { favoritesOnly: true })), ['apple', 'Mango']);
  assert.deepEqual(filterAndSort(songs, { query: 'nothing matches' }), []);
});

test('normalizeSong trims, clamps and fills defaults', () => {
  const s = normalizeSong({ name: ' Song ', artist: ' Me ', link: 'https://x.com/a', story: ' hi ', favorite: 1 });
  assert.equal(s.name, 'Song');
  assert.equal(s.artist, 'Me');
  assert.equal(s.story, 'hi');
  assert.equal(s.favorite, true);
  assert.equal(s.mood, '');
  assert.ok(s.id && typeof s.createdAt === 'number');

  const long = normalizeSong({ name: 'n'.repeat(200), artist: 'a', link: 'https://x.com', story: 's'.repeat(900) });
  assert.equal(long.name.length, 100);
  assert.equal(long.story.length, 600);

  const kept = normalizeSong({ id: 'abc', name: 'n', artist: 'a', link: 'https://x.com', story: 's', createdAt: 42 });
  assert.equal(kept.id, 'abc');
  assert.equal(kept.createdAt, 42);
});

test('normalizeSong rejects invalid input', () => {
  assert.equal(normalizeSong(null), null);
  assert.equal(normalizeSong('str'), null);
  assert.equal(normalizeSong({ name: 'n', artist: 'a', link: 'javascript:1', story: 's' }), null);
  assert.equal(normalizeSong({ name: '', artist: 'a', link: 'https://x.com', story: 's' }), null);
  assert.equal(normalizeSong({ name: 'n', artist: 'a', link: 'https://x.com', story: '  ' }), null);
});

test('parseTags cleans, dedupes and limits tags', () => {
  assert.deepEqual(parseTags(' #Rock, rock ,, 90s , #road trip'), ['rock', '90s', 'road trip']);
  assert.deepEqual(parseTags('a,b,c,d,e,f'), ['a', 'b', 'c', 'd', 'e']);
  assert.deepEqual(parseTags('x'.repeat(40)), ['x'.repeat(24)]);
  assert.deepEqual(parseTags(['Pop', 5, null, {}]), ['pop']);
  assert.deepEqual(parseTags(undefined), []);
});

test('tags survive normalising and can be searched', () => {
  const base = { artist: 'a', link: 'https://x.com', story: 's' };
  const list = [
    normalizeSong({ ...base, name: 'one', tags: ['Rock'], createdAt: 2 }),
    normalizeSong({ ...base, name: 'two rock', createdAt: 1 }),
  ];
  assert.deepEqual(list[0].tags, ['rock']);
  assert.deepEqual(list[1].tags, []);
  assert.deepEqual(names(filterAndSort(list, { query: 'rock' })), ['one', 'two rock']);
  assert.deepEqual(names(filterAndSort(list, { query: '#Rock' })), ['one']);
});

test('canDeleteComment allows the writer or the account that owns the song', () => {
  assert.equal(canDeleteComment({ ownedByMe: true }, {}), true);
  assert.equal(canDeleteComment({ ownedByMe: false }, { ownedByMe: true }), true);
  assert.equal(canDeleteComment({ ownedByMe: false }, {}), false);
});

test('commentsLabel shows a count only once it is known', () => {
  assert.equal(commentsLabel(null), '💬 Comments');
  assert.equal(commentsLabel(0), '💬 Comments (0)');
  assert.equal(commentsLabel(3), '💬 Comments (3)');
});

test('cover images come from YouTube links only', async () => {
  const { getCoverUrl } = await import('../src/helpers.js');
  assert.equal(getCoverUrl('https://youtu.be/dQw4w9WgXcQ'), 'https://i.ytimg.com/vi/dQw4w9WgXcQ/mqdefault.jpg');
  assert.equal(getCoverUrl('https://open.spotify.com/track/abc123'), null);
  assert.equal(getCoverUrl('not a link'), null);
});
