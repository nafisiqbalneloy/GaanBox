import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  MAX_PLAYLISTS, MAX_PLAYLIST_NAME, cleanPlaylistName, normalizePlaylist, normalizePlaylists,
  createPlaylist, deletePlaylist, toggleSongInPlaylist, removeSongFromPlaylists, songsInPlaylist,
} from '../src/playlists.js';

const pl = (id, name, songIds = []) => ({ id, name, songIds, createdAt: 1 });

test('cleanPlaylistName trims, collapses spaces and limits length', () => {
  assert.equal(cleanPlaylistName('  Road   trip \n mix '), 'Road trip mix');
  assert.equal(cleanPlaylistName(null), '');
  assert.equal(cleanPlaylistName('x'.repeat(100)).length, MAX_PLAYLIST_NAME);
});

test('normalizePlaylist rejects bad data and de-duplicates song ids', () => {
  assert.equal(normalizePlaylist(null), null);
  assert.equal(normalizePlaylist({ name: '   ' }), null);
  const p = normalizePlaylist({ id: 'a', name: 'Chill', songIds: ['1', '1', '', 5, '2'], createdAt: 7 });
  assert.deepEqual(p, { id: 'a', name: 'Chill', songIds: ['1', '2'], createdAt: 7 });
  assert.deepEqual(normalizePlaylist({ name: 'No ids' }).songIds, []);
  assert.ok(normalizePlaylist({ name: 'Gets an id' }).id);
});

test('normalizePlaylists tolerates non-arrays, repeated ids and the size limit', () => {
  assert.deepEqual(normalizePlaylists('nope'), []);
  assert.equal(normalizePlaylists([pl('a', 'One'), pl('a', 'Two'), null]).length, 1);
  const many = Array.from({ length: MAX_PLAYLISTS + 5 }, (_, i) => pl(`id${i}`, `List ${i}`));
  assert.equal(normalizePlaylists(many).length, MAX_PLAYLISTS);
});

test('createPlaylist validates the name, rejects duplicates and the limit', () => {
  assert.match(createPlaylist([], '   ').error, /name/);
  const first = createPlaylist([], ' Rainy day ');
  assert.equal(first.playlist.name, 'Rainy day');
  assert.equal(first.playlists.length, 1);
  assert.match(createPlaylist(first.playlists, 'rainy DAY').error, /already/);
  const full = Array.from({ length: MAX_PLAYLISTS }, (_, i) => pl(`id${i}`, `List ${i}`));
  assert.match(createPlaylist(full, 'One more').error, /up to/);
});

test('toggleSongInPlaylist adds then removes without mutating the input', () => {
  const start = [pl('a', 'A'), pl('b', 'B')];
  const added = toggleSongInPlaylist(start, 'a', 's1');
  assert.deepEqual(added[0].songIds, ['s1']);
  assert.deepEqual(added[1].songIds, []);
  assert.deepEqual(start[0].songIds, []);
  assert.deepEqual(toggleSongInPlaylist(added, 'a', 's1')[0].songIds, []);
});

test('removeSongFromPlaylists and deletePlaylist', () => {
  const lists = [pl('a', 'A', ['s1', 's2']), pl('b', 'B', ['s2'])];
  const out = removeSongFromPlaylists(lists, 's2');
  assert.deepEqual(out.map(p => p.songIds), [['s1'], []]);
  assert.deepEqual(deletePlaylist(lists, 'a').map(p => p.id), ['b']);
});

test('songsInPlaylist filters by membership and falls back to all songs', () => {
  const songs = [{ id: 's1' }, { id: 's2' }, { id: 's3' }];
  const lists = [pl('a', 'A', ['s3', 's1', 'gone'])];
  assert.deepEqual(songsInPlaylist(songs, lists, 'a').map(s => s.id), ['s1', 's3']);
  assert.equal(songsInPlaylist(songs, lists, ''), songs);
  assert.equal(songsInPlaylist(songs, lists, 'missing'), songs);
});
