import { el, canDeleteComment, commentsLabel } from './helpers.js';
import { showToast } from './toast.js';

/* Comments under community songs. State lives here, keyed by song id, so open threads and
 * half-written comments survive feed re-renders. Updates replace only the comment sections,
 * never the whole card, so a playing embed is not restarted. */
export function initComments({ api, getUser, getName, setName }) {
  const threads = new Map(); // song id -> { open, items, error, loading, sending, draft }

  function thread(id) {
    if (!threads.has(id)) threads.set(id, { open: false, items: null, error: '', loading: false, sending: false, draft: '' });
    return threads.get(id);
  }

  // The same song can be on screen twice (feed and Song of the day), so update every copy.
  function refresh(song) {
    document.querySelectorAll('.comments').forEach(node => {
      if (node.dataset.song !== song.id) return;
      const focused = node.contains(document.activeElement) ? document.activeElement.dataset.field : null;
      const next = section(song);
      node.replaceWith(next);
      if (focused) next.querySelector(`[data-field="${focused}"]`)?.focus();
    });
  }

  async function load(song) {
    const t = thread(song.id);
    if (t.loading) return;
    t.loading = true;
    t.error = '';
    try {
      t.items = (await api(`/api/songs/${song.id}/comments`)).items;
    } catch (err) {
      t.error = err.message;
    }
    t.loading = false;
    refresh(song);
  }

  function toggle(song) {
    const t = thread(song.id);
    t.open = !t.open;
    if (t.open) t.error = '';
    refresh(song);
  }

  async function add(song) {
    const t = thread(song.id);
    const body = t.draft.trim();
    if (!body || t.sending) return;
    t.sending = true;
    refresh(song);
    try {
      const comment = await api(`/api/songs/${song.id}/comments`, {
        method: 'POST', body: JSON.stringify({ body, author: getName() }),
      });
      t.items = [...(t.items || []), comment];
      t.draft = '';
    } catch (err) { showToast(err.message); }
    t.sending = false;
    refresh(song);
  }

  async function remove(song, comment) {
    if (!confirm('Delete this comment?')) return;
    try {
      await api(`/api/songs/${song.id}/comments/${comment.id}`, { method: 'DELETE' });
      const t = thread(song.id);
      t.items = (t.items || []).filter(c => c.id !== comment.id);
      refresh(song);
    } catch (err) { showToast(err.message); }
  }

  function item(song, comment) {
    return el('li', { class: 'comment' },
      el('div', { class: 'comment-head' },
        el('strong', { text: comment.author }),
        el('span', { text: new Date(comment.createdAt).toLocaleDateString() }),
        canDeleteComment(comment, song)
          ? el('button', { class: 'link-btn danger', type: 'button', text: 'Delete', onclick: () => remove(song, comment) })
          : null),
      el('p', { class: 'comment-body', text: comment.body }));
  }

  function form(song) {
    const t = thread(song.id);
    const box = el('textarea', {
      'aria-label': `Comment on ${song.name}`, placeholder: 'Add a comment…', maxlength: '300', rows: '2',
      required: '', 'data-field': 'body', oninput: e => { t.draft = e.target.value; },
    });
    box.value = t.draft;
    let name = null;
    if (!getUser()) {
      name = el('input', {
        type: 'text', 'aria-label': 'Your name (optional)', placeholder: 'Your name (optional)', maxlength: '40',
        'data-field': 'author', oninput: e => setName(e.target.value.trim()),
      });
      name.value = getName();
    }
    const button = el('button', { class: 'small', type: 'submit', text: t.sending ? 'Posting…' : 'Post comment' });
    button.disabled = t.sending;
    return el('form', { class: 'comment-form', onsubmit: e => { e.preventDefault(); add(song); } }, name, box, button);
  }

  /** The comment section for one card: a toggle, plus the thread when open. */
  function section(song) {
    const t = thread(song.id);
    const node = el('div', { class: 'comments', 'data-song': song.id });
    node.appendChild(el('button', {
      class: 'link-btn', type: 'button', 'aria-expanded': String(t.open), 'data-field': 'toggle',
      text: commentsLabel(t.items && t.items.length), onclick: () => toggle(song),
    }));
    if (!t.open) return node;

    if (t.error) {
      node.appendChild(el('p', { class: 'hint', role: 'alert', text: `Could not load comments: ${t.error}` }));
      node.appendChild(el('button', { class: 'link-btn', type: 'button', text: 'Try again', onclick: () => load(song) }));
      return node;
    }
    if (!t.items) {
      node.appendChild(el('p', { class: 'hint', text: 'Loading comments…' }));
      load(song);
      return node;
    }
    node.appendChild(t.items.length
      ? el('ul', { class: 'comment-list' }, ...t.items.map(c => item(song, c)))
      : el('p', { class: 'hint', text: 'No comments yet. Say what this song means to you.' }));
    node.appendChild(form(song));
    return node;
  }

  /** Forget fetched comments (feed reload, sign in/out). Open threads and drafts are kept. */
  function reset() {
    threads.forEach(t => { t.items = null; t.error = ''; });
  }

  return { section, reset };
}
