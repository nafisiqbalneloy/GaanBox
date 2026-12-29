import { isValidUrl, getEmbedUrl, filterAndSort, normalizeSong, parseTags, coverArt, el } from './helpers.js';
import { showToast } from './toast.js';
import {
  normalizePlaylists, createPlaylist, deletePlaylist, toggleSongInPlaylist,
  removeSongFromPlaylists, songsInPlaylist,
} from './playlists.js';

const STORAGE_KEY = 'songs';
const PLAYLISTS_KEY = 'playlists';

function loadSongs() {
  try {
    const parsed = JSON.parse(localStorage.getItem(STORAGE_KEY));
    if (!Array.isArray(parsed)) return [];
    return parsed.map(normalizeSong).filter(Boolean);
  } catch (_) {
    return [];
  }
}

function saveSongs(songs) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(songs));
  } catch (_) {
    showToast('Could not save: browser storage is full or blocked.');
  }
}

function loadPlaylists() {
  try {
    return normalizePlaylists(JSON.parse(localStorage.getItem(PLAYLISTS_KEY)));
  } catch (_) {
    return [];
  }
}

function savePlaylists(playlists) {
  try {
    localStorage.setItem(PLAYLISTS_KEY, JSON.stringify(playlists));
  } catch (_) {
    showToast('Could not save: browser storage is full or blocked.');
  }
}

/* ---------- UI ---------- */

/** Wires up the "My collection" tab. `onShare(song)` is called by the Share button. */
export function initCollection({ onShare }) {
  let songs = [];
  let playlists = [];
  let editingId = null;
  let favoritesOnly = false;
  const expanded = new Set();

  const $ = id => document.getElementById(id);
  const els = {
    form: $('song-form'), title: $('form-title'), name: $('song-name'), artist: $('song-artist'),
    link: $('song-link'), mood: $('song-mood'), tags: $('song-tags'), story: $('song-story'), count: $('char-count'),
    error: $('form-error'), submit: $('submit-btn'), cancel: $('cancel-edit'),
    search: $('search'), sort: $('sort'), favBtn: $('fav-filter'),
    plFilter: $('playlist-filter'), plNew: $('playlist-new'), plDelete: $('playlist-delete'),
    total: $('count'), list: $('song-list'), exportBtn: $('export-btn'), importFile: $('import-file'),
  };

  function render() {
    renderPlaylistFilter();
    const visible = filterAndSort(songsInPlaylist(songs, playlists, els.plFilter.value), {
      query: els.search.value, sort: els.sort.value, favoritesOnly,
    });
    els.list.replaceChildren();

    els.total.textContent = songs.length
      ? `Showing ${visible.length} of ${songs.length} song${songs.length === 1 ? '' : 's'}`
      : '';

    if (!visible.length) {
      els.list.appendChild(el('p', {
        class: 'empty',
        text: songs.length ? 'No songs match your search.' : 'No songs yet. Add the first one above 🎧',
      }));
      return;
    }

    visible.forEach(song => els.list.appendChild(renderSong(song)));
  }

  function renderPlaylistFilter() {
    const current = playlists.some(p => p.id === els.plFilter.value) ? els.plFilter.value : '';
    els.plFilter.replaceChildren(
      el('option', { value: '', text: 'All songs' }),
      ...playlists.map(p => el('option', { value: p.id, text: `${p.name} (${p.songIds.length})` }))
    );
    els.plFilter.value = current;
    els.plFilter.hidden = !playlists.length;
    els.plDelete.hidden = !current;
  }

  function renderPlaylistPicker(song) {
    if (!playlists.length) return null;
    const picker = el('select', { class: 'playlist-pick', 'aria-label': `Add or remove "${song.name}" in a playlist` },
      el('option', { value: '', text: '📋 Playlists…' }),
      ...playlists.map(p => el('option', {
        value: p.id, text: `${p.songIds.includes(song.id) ? '✓ ' : '+ '}${p.name}`,
      }))
    );
    picker.addEventListener('change', () => {
      const id = picker.value;
      if (!id) return;
      const pl = playlists.find(p => p.id === id);
      const had = pl.songIds.includes(song.id);
      playlists = toggleSongInPlaylist(playlists, id, song.id);
      savePlaylists(playlists);
      render();
      showToast(had ? `Removed from ${pl.name}.` : `Added to ${pl.name} 📋`);
    });
    return picker;
  }

  function newPlaylist() {
    const name = prompt('Name your playlist:');
    if (name === null) return;
    const result = createPlaylist(playlists, name);
    if (result.error) { showToast(result.error); return; }
    playlists = result.playlists;
    savePlaylists(playlists);
    els.plFilter.value = result.playlist.id;
    render();
    showToast(`Playlist "${result.playlist.name}" created. Add songs with the 📋 menu.`);
  }

  function removePlaylist() {
    const pl = playlists.find(p => p.id === els.plFilter.value);
    if (!pl || !confirm(`Delete playlist "${pl.name}"? Its songs stay in your collection.`)) return;
    playlists = deletePlaylist(playlists, pl.id);
    savePlaylists(playlists);
    els.plFilter.value = '';
    render();
    showToast('Playlist deleted.');
  }

  function renderSong(song) {
    const embed = getEmbedUrl(song.link);
    const isOpen = expanded.has(song.id);

    const head = el('div', { class: 'song-head' },
      el('h3', { text: `${song.name} — ${song.artist}` }),
      el('button', {
        class: 'icon' + (song.favorite ? ' active' : ''),
        type: 'button', 'aria-label': song.favorite ? 'Remove from favorites' : 'Add to favorites',
        title: 'Favorite', text: song.favorite ? '♥' : '♡',
        onclick: () => toggleFavorite(song.id),
      })
    );

    const meta = el('div', { class: 'meta' });
    if (song.mood) meta.appendChild(el('span', { class: 'badge', text: song.mood }));
    song.tags.forEach(tag => meta.appendChild(el('button', {
      class: 'badge tag', type: 'button', text: `#${tag}`, title: `Show songs tagged ${tag}`,
      onclick: () => { els.search.value = `#${tag}`; render(); },
    })));
    meta.appendChild(el('span', { class: 'date', text: new Date(song.createdAt).toLocaleDateString() }));

    const actions = el('div', { class: 'actions' },
      el('a', { href: song.link, target: '_blank', rel: 'noopener noreferrer', text: 'Listen 🎧' }),
      embed ? el('button', {
        class: 'link-btn', type: 'button', text: isOpen ? 'Hide player' : '▶ Play here',
        onclick: () => { isOpen ? expanded.delete(song.id) : expanded.add(song.id); render(); },
      }) : null,
      renderPlaylistPicker(song),
      el('button', {
        class: 'link-btn', type: 'button', text: '🌍 Share',
        onclick: () => onShare(song),
      }),
      el('button', { class: 'link-btn', type: 'button', text: 'Edit', onclick: () => startEdit(song.id) }),
      el('button', { class: 'link-btn danger', type: 'button', text: 'Delete', onclick: () => removeSong(song.id) })
    );

    const card = el('div', { class: 'song' }, el('div', { class: 'song-top' }, coverArt(song), el('div', { class: 'song-main' }, head, meta)), el('p', { class: 'story', text: song.story }), actions);

    if (embed && isOpen) {
      card.appendChild(el('iframe', {
        class: 'player', src: embed, loading: 'lazy', title: `${song.name} player`,
        allow: 'autoplay; encrypted-media; clipboard-write; picture-in-picture', allowfullscreen: '',
      }));
    }
    return card;
  }

  /* ----- actions ----- */

  function toggleFavorite(id) {
    const s = songs.find(x => x.id === id);
    if (!s) return;
    s.favorite = !s.favorite;
    saveSongs(songs);
    render();
  }

  function removeSong(id) {
    const s = songs.find(x => x.id === id);
    if (!s || !confirm(`Delete "${s.name}"?`)) return;
    songs = songs.filter(x => x.id !== id);
    playlists = removeSongFromPlaylists(playlists, id);
    savePlaylists(playlists);
    expanded.delete(id);
    if (editingId === id) resetForm();
    saveSongs(songs);
    render();
    showToast('Song deleted.');
  }

  function startEdit(id) {
    const s = songs.find(x => x.id === id);
    if (!s) return;
    editingId = id;
    els.name.value = s.name; els.artist.value = s.artist; els.link.value = s.link;
    els.mood.value = s.mood; els.tags.value = s.tags.join(', '); els.story.value = s.story;
    els.title.textContent = 'Edit song';
    els.submit.textContent = 'Save changes';
    els.cancel.hidden = false;
    updateCount();
    els.form.scrollIntoView({ behavior: 'smooth', block: 'start' });
    els.name.focus();
  }

  function resetForm() {
    editingId = null;
    els.form.reset();
    els.title.textContent = 'Add a song';
    els.submit.textContent = 'Add Song';
    els.cancel.hidden = true;
    els.error.textContent = '';
    updateCount();
  }

  function updateCount() {
    els.count.textContent = els.story.value.length;
  }

  function handleSubmit(e) {
    e.preventDefault();
    const data = {
      name: els.name.value.trim(), artist: els.artist.value.trim(),
      link: els.link.value.trim(), story: els.story.value.trim(), mood: els.mood.value,
      tags: parseTags(els.tags.value),
    };

    if (!data.name || !data.artist || !data.link || !data.story) {
      els.error.textContent = 'Please fill in all the fields.';
      return;
    }
    if (!isValidUrl(data.link)) {
      els.error.textContent = 'Please enter a valid link starting with http:// or https://';
      els.link.focus();
      return;
    }
    els.error.textContent = '';

    if (editingId) {
      const s = songs.find(x => x.id === editingId);
      Object.assign(s, data);
      showToast('Song updated ✏️');
    } else {
      songs.push(normalizeSong({ ...data, id: `${Date.now()}`, createdAt: Date.now() }));
      showToast('Thank you hooman! 💙');
    }
    saveSongs(songs);
    resetForm();
    render();
  }

  function exportSongs() {
    const blob = new Blob([JSON.stringify(songs, null, 2)], { type: 'application/json' });
    const a = el('a', { href: URL.createObjectURL(blob), download: 'gaanbox-songs.json' });
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  function importSongs(file) {
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(reader.result);
        if (!Array.isArray(parsed)) throw new Error('not a list');
        const incoming = parsed.map(normalizeSong).filter(Boolean);
        const seen = new Set(songs.map(s => s.id));
        const fresh = incoming.filter(s => !seen.has(s.id));
        songs = songs.concat(fresh);
        saveSongs(songs);
        render();
        showToast(`Imported ${fresh.length} song${fresh.length === 1 ? '' : 's'}.`);
      } catch (_) {
        showToast('That file is not a valid GaanBox export.');
      }
    };
    reader.readAsText(file);
  }

  /* ----- wiring ----- */

  els.form.addEventListener('submit', handleSubmit);
  els.cancel.addEventListener('click', resetForm);
  els.story.addEventListener('input', updateCount);
  els.search.addEventListener('input', render);
  els.sort.addEventListener('change', render);
  els.favBtn.addEventListener('click', () => {
    favoritesOnly = !favoritesOnly;
    els.favBtn.setAttribute('aria-pressed', String(favoritesOnly));
    els.favBtn.classList.toggle('active', favoritesOnly);
    render();
  });
  els.plFilter.addEventListener('change', render);
  els.plNew.addEventListener('click', newPlaylist);
  els.plDelete.addEventListener('click', removePlaylist);
  els.exportBtn.addEventListener('click', exportSongs);
  els.importFile.addEventListener('change', e => {
    if (e.target.files[0]) importSongs(e.target.files[0]);
    e.target.value = '';
  });

  songs = loadSongs();
  playlists = loadPlaylists();
  saveSongs(songs); // migrate songs from the first version to the new format
  render();

  return { refresh() { songs = loadSongs(); playlists = loadPlaylists(); render(); } };
}
