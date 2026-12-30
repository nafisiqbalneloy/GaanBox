// The page for whoever looks after the site: every box and how full it is, never what is inside.
import { make, day, ask } from './record.mjs';

const $ = id => document.getElementById(id);
const LIMIT = 1024 ** 3; // what Neon's free plan stores per project
let setup = new URLSearchParams(location.hash.slice(1)).get('setup');
let data = null;
let by = 'madeAt';

let hush;
function toast(text) {
  $('toast').textContent = text;
  $('toast').classList.add('on');
  clearTimeout(hush);
  hush = setTimeout(() => $('toast').classList.remove('on'), 3200);
}
const many = (n, one) => `${n.toLocaleString('en')} ${one}${n === 1 ? '' : one.endsWith('box') ? 'es' : 's'}`;
const when = t => {
  const ago = Math.round((new Date().setHours(0, 0, 0, 0) - new Date(t).setHours(0, 0, 0, 0)) / 864e5);
  return ago === 0 ? 'today' : ago === 1 ? 'yesterday' : day(t);
};

function draw() {
  $('sum').textContent = `${many(data.boxes, 'box')}, ${many(data.songs, 'song')}. This week: ${many(data.newBoxes, 'new box')}, ${many(data.newSongs, 'new song')}.`;
  const mb = data.bytes / 1024 ** 2;
  $('space').textContent = `The database holds ${mb.toFixed(mb < 10 ? 1 : 0)} MB, ${Math.max(.1, data.bytes / LIMIT * 100).toFixed(1)}% of the free 1 GB.`;
  const word = $('find').value.trim().toLowerCase().replace(/[\s_]+/g, '-');
  const rows = data.list.filter(b => b.name.includes(word)).sort((a, b) => (b[by] || 0) - (a[by] || 0) || b.madeAt - a.madeAt);
  $('list').replaceChildren(...rows.map(row));
  $('none').hidden = rows.length > 0;
  $('none').textContent = data.boxes ? 'No box has that name.' : 'No boxes yet.';
}

function row(box) {
  const tr = make('tr');
  const cell = (text, say, cls = '') => { const td = make('td', cls, text); if (say) td.dataset.say = say; tr.append(td); return td; };
  const link = make('a', '', box.name);
  link.href = `/${box.name}`;
  cell('').append(link);
  cell(when(box.madeAt), 'Made');
  cell(String(box.songs), 'Songs', 'num');
  cell(box.lastSongAt ? when(box.lastSongAt) : 'none yet', 'Last song');
  const toss = make('button', 'text-btn', 'Delete');
  toss.setAttribute('aria-label', `Delete ${box.name}`);
  let sure = 0;
  toss.addEventListener('click', async () => {
    if (!sure) {
      toss.textContent = box.songs ? `Sure? ${many(box.songs, 'song')} too` : 'Sure?';
      toss.removeAttribute('aria-label');
      sure = setTimeout(() => { sure = 0; toss.textContent = 'Delete'; toss.setAttribute('aria-label', `Delete ${box.name}`); }, 4000);
      return;
    }
    clearTimeout(sure);
    toss.disabled = true;
    try {
      await ask('DELETE', `/api/admin?box=${box.name}`);
      toast(`${box.name} is deleted.`);
      await open();
    } catch (err) { toast(err.message); toss.disabled = false; sure = 0; toss.textContent = 'Delete'; }
  });
  cell('').append(toss);
  return tr;
}

async function open() {
  try {
    data = await ask('GET', '/api/admin');
  } catch (err) {
    $('room').hidden = true;
    $('lock').hidden = false;
    if (err.status !== 401) $('key-note').textContent = err.message;
    if (setup) {
      $('key-label').textContent = 'New key';
      $('key').autocomplete = 'new-password';
      $('key-go').textContent = 'Set it';
      if (!$('key-note').textContent) $('key-note').textContent = 'Choose your admin key, 8 characters or more. Only you will know it.';
    }
    $('key').focus();
    return;
  }
  $('lock').hidden = true;
  $('room').hidden = false;
  draw();
}

$('key-form').addEventListener('submit', async e => {
  e.preventDefault();
  $('key-note').textContent = '';
  $('key-go').disabled = true;
  try {
    await ask('POST', '/api/admin', { password: $('key').value, ...(setup ? { setup } : {}) });
    $('key').value = '';
    if (setup) return location.replace('/admin'); // the link is used up
    await open();
  } catch (err) {
    $('key-note').textContent = err.message;
    if (setup && err.status === 403) { // the link is spent: go on as an ordinary visit
      setup = null;
      history.replaceState(null, '', '/admin');
      $('key-label').textContent = 'Admin key';
      $('key').autocomplete = 'current-password';
      $('key').value = '';
      $('key-go').textContent = 'Open';
      $('key').focus();
    }
  }
  $('key-go').disabled = false;
});
$('tabs').addEventListener('click', e => {
  if (!e.target.dataset.by) return;
  by = e.target.dataset.by;
  for (const b of $('tabs').children) b.setAttribute('aria-pressed', String(b === e.target));
  draw();
});
$('find').addEventListener('input', draw);
$('close').addEventListener('click', async () => {
  try { await ask('DELETE', '/api/admin'); location.replace('/admin'); } catch (err) { toast(err.message); }
});
open();
