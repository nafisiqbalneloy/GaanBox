// Pure playlist logic for "My collection". Playlists are plain objects
// ({ id, name, songIds, createdAt }) and every function returns new data
// instead of mutating its input, so it can be unit-tested without a DOM.

export const MAX_PLAYLISTS = 20;
export const MAX_PLAYLIST_NAME = 40;

/** Cleans a name typed by the user: collapses whitespace and limits the length. */
export function cleanPlaylistName(value) {
  return String(value || '').replace(/\s+/g, ' ').trim().slice(0, MAX_PLAYLIST_NAME).trim();
}

/** Accepts playlists from storage; drops anything malformed and de-duplicates song ids. */
export function normalizePlaylist(raw, index = 0) {
  if (!raw || typeof raw !== 'object') return null;
  const name = cleanPlaylistName(raw.name);
  if (!name) return null;
  const songIds = Array.isArray(raw.songIds)
    ? [...new Set(raw.songIds.filter(id => typeof id === 'string' && id))]
    : [];
  return {
    id: String(raw.id || `pl-${Date.now()}-${index}-${Math.random().toString(36).slice(2, 8)}`),
    name,
    songIds,
    createdAt: Number(raw.createdAt) || Date.now(),
  };
}

export function normalizePlaylists(list) {
  if (!Array.isArray(list)) return [];
  const seen = new Set();
  return list
    .map(normalizePlaylist)
    .filter(p => p && !seen.has(p.id) && seen.add(p.id))
    .slice(0, MAX_PLAYLISTS);
}

/**
 * Adds a playlist. Returns { playlists, playlist } or { error } when the name is
 * empty or already used (case-insensitive) or the limit is reached.
 */
export function createPlaylist(playlists, name) {
  const clean = cleanPlaylistName(name);
  if (!clean) return { error: 'Please give the playlist a name.' };
  if (playlists.length >= MAX_PLAYLISTS) return { error: `You can have up to ${MAX_PLAYLISTS} playlists.` };
  if (playlists.some(p => p.name.toLowerCase() === clean.toLowerCase())) {
    return { error: 'You already have a playlist with that name.' };
  }
  const playlist = normalizePlaylist({ name: clean }, playlists.length);
  return { playlists: [...playlists, playlist], playlist };
}

export function deletePlaylist(playlists, id) {
  return playlists.filter(p => p.id !== id);
}

/** Adds the song when it is missing from the playlist and removes it otherwise. */
export function toggleSongInPlaylist(playlists, playlistId, songId) {
  return playlists.map(p => {
    if (p.id !== playlistId) return p;
    const songIds = p.songIds.includes(songId)
      ? p.songIds.filter(id => id !== songId)
      : [...p.songIds, songId];
    return { ...p, songIds };
  });
}

/** Removes a deleted song from every playlist. */
export function removeSongFromPlaylists(playlists, songId) {
  return playlists.map(p => (p.songIds.includes(songId)
    ? { ...p, songIds: p.songIds.filter(id => id !== songId) }
    : p));
}

/** Keeps only the songs that belong to the playlist; `null` / unknown id means "all songs". */
export function songsInPlaylist(songs, playlists, playlistId) {
  const playlist = playlists.find(p => p.id === playlistId);
  if (!playlist) return songs;
  const ids = new Set(playlist.songIds);
  return songs.filter(s => ids.has(s.id));
}
