import { getEmbedUrl, el, parseTags, coverArt } from './helpers.js';
import { showToast } from './toast.js';
import { initComments } from './comments.js';
import { createFeed } from './feed.js';

/* Community feed: talks to the GaanBox server (see server/index.js). */
/** `onSavedToMine()` is called after a community song is copied into My collection. */
export function initCommunity({ onSavedToMine, getUser = () => null } = {}) {
  const TOKENS_KEY = 'gaanbox_tokens';   // id -> edit token, for songs I shared
  const CLIENT_KEY = 'gaanbox_client';   // anonymous id used for likes/reports
  const AUTHOR_KEY = 'gaanbox_author';
  const PAGE_SIZE = 10;

  const $ = id => document.getElementById(id);
  const store = {
    get(key, fallback) { try { const v = JSON.parse(localStorage.getItem(key)); return v ?? fallback; } catch (_) { return fallback; } },
    set(key, value) { try { localStorage.setItem(key, JSON.stringify(value)); } catch (_) { /* storage blocked */ } },
  };

  let clientId = store.get(CLIENT_KEY, null);
  if (!clientId) {
    clientId = (crypto.randomUUID ? crypto.randomUUID() : String(Math.random()).slice(2) + Date.now());
    store.set(CLIENT_KEY, clientId);
  }

  // Set while looking at one account's shared songs (address: #u/<username>).
  const profileFromHash = () => (location.hash.match(/^#u\/([a-z0-9_]{3,24})$/i) || [])[1] || '';
  let profile = profileFromHash();

  const feed = createFeed(async page => {
    const params = new URLSearchParams({
      q: $('c-search').value, sort: $('c-sort').value, page: String(page), pageSize: String(PAGE_SIZE), user: profile,
    });
    const data = await api(`/api/songs?${params}`);
    hearts = data.hearts || 0;
    return data;
  });
  const expanded = new Set();
  let hearts = 0;

  async function api(path, options = {}) {
    const res = await fetch(path, {
      ...options,
      headers: { 'Content-Type': 'application/json', 'X-Client-Id': clientId, ...(options.headers || {}) },
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
    return data;
  }

  let sotd = null;

  const comments = initComments({
    api, getUser,
    getName: () => store.get(AUTHOR_KEY, ''),
    setName: name => store.set(AUTHOR_KEY, name),
  });

  /* ---------- tabs ---------- */

  function showTab(name) {
    const community = name === 'community';
    $('tab-mine').hidden = community;
    $('tab-community').hidden = !community;
    $('tab-btn-mine').classList.toggle('active', !community);
    $('tab-btn-community').classList.toggle('active', community);
    $('tab-btn-mine').setAttribute('aria-selected', String(!community));
    $('tab-btn-community').setAttribute('aria-selected', String(community));
    $('tab-btn-mine').tabIndex = community ? -1 : 0;       // only the active tab is in the tab order
    $('tab-btn-community').tabIndex = community ? 0 : -1;
    if (community) reload();
  }

  /* ---------- feed ---------- */

  async function reload() {
    feed.reset();
    renderProfile();
    sotd = null;
    $('c-sotd').hidden = true;
    $('c-more').hidden = true;
    comments.reset();
    if (!profile) loadSongOfTheDay();
    await loadPage();
  }

  function renderProfile() {
    $('c-profile').hidden = !profile;
    $('c-hint').hidden = Boolean(profile);
    if (!profile) return;
    $('c-profile-name').textContent = `@${profile}`;
    $('c-profile-avatar').textContent = profile[0].toUpperCase();
    $('c-profile-stats').textContent = '';
  }

  function openProfile(name) {
    location.hash = name ? `u/${name}` : '';
  }

  function renderSongOfTheDay() {
    if (!sotd) return;
    $('c-sotd-body').replaceChildren(card(sotd));
    $('c-sotd').hidden = false;
  }

  // One song picked per day by the server. Hidden quietly when there is none or the server is unreachable.
  async function loadSongOfTheDay() {
    try {
      sotd = await api('/api/songs/of-the-day');
      renderSongOfTheDay();
    } catch (_) {
      sotd = null;
      $('c-sotd').hidden = true;
    }
  }

  function showSkeletons(count = 3) {
    const list = $('c-list');
    list.setAttribute('aria-busy', 'true');
    list.replaceChildren(...Array.from({ length: count }, () => el('div', { class: 'song skeleton', 'aria-hidden': 'true' },
      el('div', { class: 'sk-line sk-title' }), el('div', { class: 'sk-line sk-sub' }),
      el('div', { class: 'sk-line' }), el('div', { class: 'sk-line sk-short' }))));
  }

  async function loadPage() {
    $('c-status').textContent = 'Loading…';
    if (!feed.items.length) showSkeletons();
    try {
      if (!await feed.loadNext()) return; // a newer request owns the screen
      render();
    } catch (err) {
      if (feed.items.length) { // "Load more" failed: keep what is on screen so it can be retried
        render();
        showToast(`Could not load more songs: ${err.message}`);
      } else {
        $('c-list').replaceChildren(el('p', {
          class: 'empty',
          text: location.protocol === 'file:'
            ? 'The community needs the GaanBox server. Run "npm start" and open http://localhost:3000.'
            : `Could not load the community: ${err.message}`,
        }));
        $('c-status').textContent = '';
        $('c-more').hidden = true;
      }
      $('c-list').removeAttribute('aria-busy');
    }
  }

  function render() {
    const list = $('c-list');
    list.replaceChildren();
    list.removeAttribute('aria-busy');
    renderSongOfTheDay();
    if (profile) $('c-profile-stats').textContent = `${feed.total} song${feed.total === 1 ? '' : 's'} · ♥ ${hearts}`;
    $('c-status').textContent = feed.total ? `${feed.total} shared song${feed.total === 1 ? '' : 's'}` : '';
    if (!feed.items.length) {
      list.appendChild(el('p', { class: 'empty', text: profile ? 'No shared songs here yet.' : 'Nothing here yet. Be the first to share a song 🎧' }));
    }
    feed.items.forEach(song => list.appendChild(card(song)));
    $('c-more').hidden = feed.items.length >= feed.total;
  }

  function card(song) {
    const tokens = store.get(TOKENS_KEY, {});
    const mine = Boolean(tokens[song.id]) || Boolean(song.ownedByMe);
    const embed = getEmbedUrl(song.link);
    const open = expanded.has(song.id);

    const likeBtn = el('button', {
      class: 'icon' + (song.likedByMe ? ' active' : ''), type: 'button',
      'aria-label': song.likedByMe ? 'Unlike' : 'Like', title: 'Like',
      text: `${song.likedByMe ? '♥' : '♡'} ${song.likes}`,
      onclick: () => like(song),
    });

    const meta = el('div', { class: 'meta' });
    if (song.mood) meta.appendChild(el('span', { class: 'badge', text: song.mood }));
    (song.tags || []).forEach(tag => meta.appendChild(el('button', {
      class: 'badge tag', type: 'button', text: `#${tag}`, title: `Show shared songs tagged ${tag}`,
      onclick: () => { $('c-search').value = `#${tag}`; reload(); },
    })));
    meta.appendChild(song.profile
      ? el('button', { class: 'link-btn author', type: 'button', text: `@${song.profile}`, onclick: () => openProfile(song.profile) })
      : el('span', { text: `shared by ${song.author}` }));
    meta.appendChild(el('span', { class: 'date', text: new Date(song.createdAt).toLocaleDateString() }));

    const actions = el('div', { class: 'actions' },
      el('a', { href: song.link, target: '_blank', rel: 'noopener noreferrer', text: 'Listen 🎧' }),
      embed ? el('button', {
        class: 'link-btn', type: 'button', text: open ? 'Hide player' : '▶ Play here',
        onclick: () => { open ? expanded.delete(song.id) : expanded.add(song.id); render(); },
      }) : null,
      el('button', { class: 'link-btn', type: 'button', text: '＋ Save to mine', onclick: () => saveToMine(song) }),
      mine
        ? el('button', { class: 'link-btn danger', type: 'button', text: 'Remove my share', onclick: () => unshare(song) })
        : el('button', { class: 'link-btn', type: 'button', text: 'Report', onclick: () => report(song) })
    );

    const node = el('div', { class: 'song' },
      el('div', { class: 'song-top' }, coverArt(song), el('div', { class: 'song-main' },
        el('div', { class: 'song-head' }, el('h3', { text: `${song.name} — ${song.artist}` }), likeBtn), meta)),
      el('p', { class: 'story', text: song.story }), actions);

    if (embed && open) {
      node.appendChild(el('iframe', {
        class: 'player', src: embed, loading: 'lazy', title: `${song.name} player`,
        allow: 'autoplay; encrypted-media; clipboard-write; picture-in-picture', allowfullscreen: '',
      }));
    }
    node.appendChild(comments.section(song));
    return node;
  }

  /* ---------- actions ---------- */

  async function like(song) {
    try {
      const updated = await api(`/api/songs/${song.id}/like`, { method: 'POST' });
      [song, sotd, ...feed.items].forEach(s => { if (s && s.id === updated.id) Object.assign(s, updated); });
      render();
    } catch (err) { showToast(err.message); }
  }

  async function report(song) {
    if (!confirm('Report this song as inappropriate?')) return;
    try {
      await api(`/api/songs/${song.id}/report`, { method: 'POST' });
      showToast('Thanks, we will take a look.');
    } catch (err) { showToast(err.message); }
  }

  async function unshare(song) {
    const tokens = store.get(TOKENS_KEY, {});
    if (!confirm('Remove this song from the community? It stays in your collection.')) return;
    try {
      await api(`/api/songs/${song.id}`, { method: 'DELETE', headers: tokens[song.id] ? { 'X-Edit-Token': tokens[song.id] } : {} });
      delete tokens[song.id];
      store.set(TOKENS_KEY, tokens);
      if (sotd && sotd.id === song.id) { sotd = null; $('c-sotd').hidden = true; }
      if (feed.items.some(s => s.id === song.id)) feed.remove(song.id);
      render();
      showToast('Removed from the community.');
    } catch (err) { showToast(err.message); }
  }

  function saveToMine(song) {
    const mine = store.get('songs', []);
    if (mine.some(s => s.link === song.link && s.name === song.name)) {
      showToast('Already in your collection.');
      return;
    }
    mine.push({
      id: `${Date.now()}`, name: song.name, artist: song.artist, link: song.link,
      story: song.story, mood: song.mood, tags: parseTags(song.tags), favorite: false, createdAt: Date.now(),
    });
    store.set('songs', mine);
    showToast('Saved to your collection 💙');
    if (onSavedToMine) onSavedToMine();
  }

  // Called by the "Share" button in My collection
  async function shareToCommunity(song) {
    let author = store.get(AUTHOR_KEY, '');
    if (!author && !getUser()) {
      author = (prompt('What name should we show with your song? (leave empty for Anonymous)') || '').trim();
      if (author) store.set(AUTHOR_KEY, author);
    }
    try {
      const { song: shared, editToken } = await api('/api/songs', {
        method: 'POST',
        body: JSON.stringify({ name: song.name, artist: song.artist, link: song.link, story: song.story, mood: song.mood, tags: song.tags || [], author }),
      });
      const tokens = store.get(TOKENS_KEY, {});
      tokens[shared.id] = editToken;
      store.set(TOKENS_KEY, tokens);
      showToast('Shared with the community 🌍');
    } catch (err) {
      showToast(location.protocol === 'file:' ? 'Run "npm start" to share songs.' : err.message);
    }
  }

  /* ---------- wiring ---------- */

  $('tab-btn-mine').addEventListener('click', () => showTab('mine'));
  $('tab-btn-community').addEventListener('click', () => showTab('community'));
  // Arrow keys, Home and End move between tabs, as the ARIA tabs pattern expects.
  document.querySelector('.tabs').addEventListener('keydown', event => {
    const keys = { ArrowRight: 'community', ArrowLeft: 'mine', Home: 'mine', End: 'community' };
    const target = keys[event.key];
    if (!target) return;
    event.preventDefault();
    showTab(target);
    $(`tab-btn-${target}`).focus();
  });
  $('c-profile-back').addEventListener('click', () => openProfile(''));
  $('c-profile-share').addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(location.href); showToast('Profile link copied 🔗'); }
    catch (_) { showToast('Copy the address from your browser bar.'); }
  });
  window.addEventListener('hashchange', () => {
    const next = profileFromHash();
    if (next === profile && location.hash) return;
    if (!next && location.hash) return; // some other anchor, such as the skip link
    profile = next;
    $('c-search').value = '';
    if ($('tab-community').hidden) showTab('community'); else reload();
  });
  if (profile) queueMicrotask(() => showTab('community'));
  $('c-sort').addEventListener('change', reload);
  $('c-more').addEventListener('click', loadPage);
  let timer;
  $('c-search').addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(reload, 300); });

  return { shareToCommunity, reload: () => { if (!$('tab-community').hidden) reload(); } };
}
