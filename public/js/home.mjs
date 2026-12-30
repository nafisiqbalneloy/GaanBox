import { makeRecord, print, turntable, ask, fillLines, mine, make } from './record.mjs';

const $ = id => document.getElementById(id);
const record = makeRecord();
$('pack').append(record);

// The maker's name runs round the rim of the label, where the pressing plant's used to be.
const NS = 'http://www.w3.org/2000/svg';
const draw = (tag, attributes, inside) => {
  const node = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attributes)) node.setAttribute(k, v);
  if (inside) node.append(inside);
  return node;
};
const rim = draw('svg', { viewBox: '0 0 200 200', class: 'label-rim' });
rim.append(
  draw('path', { id: 'rim', d: 'M 12.5 100 A 87.5 87.5 0 0 0 187.5 100', fill: 'none' }),
  draw('text', { 'text-anchor': 'middle' }, draw('textPath', { href: '#rim', startOffset: '50%' }, 'Made by neelfish')),
);
record.querySelector('.label').append(rim);

const deck = turntable(record);
const clean = v => v.trim().toLowerCase().replace(/[\s_]+/g, '-').replace(/[^a-z0-9-]/g, '');
const shown = name => name.split('-').filter(Boolean).map(w => w[0].toUpperCase() + w.slice(1)).join(' ');

// make: a new box. open: one that exists. old: the very first box, moving to a name of its own.
let mode = new URLSearchParams(location.search).has('old') ? 'old' : 'make';
const WORDS = {
  make: { send: 'Make my box', other: 'I already have a box', key: '8 characters or more', note: 'The key opens your box. It can’t be recovered, so keep it somewhere.' },
  open: { send: 'Open it', other: 'Make a new one', key: 'the one you chose', note: '' },
  old: { send: 'Move my box', other: 'Make a new one', key: 'the key you already chose', note: 'Everyone can have a box now, so yours needs a name. The songs and the key stay the same.' },
};

function say(text = '', bad = false) {
  $('note').textContent = text;
  $('note').classList.toggle('bad', bad);
}

function update() {
  const name = clean($('name').value);
  print(record, { title: name ? `${shown(name)}’s songs` : 'Your songs', artist: 'and their stories', color: 'lal', createdAt: Date.now() });
  $('address').replaceChildren(document.createTextNode('Your link: '), make('b', '', `${location.host}/${name || '…'}`));
}

function turnTo(next) {
  mode = next;
  $('send').textContent = WORDS[mode].send;
  $('other').textContent = WORDS[mode].other;
  $('key').placeholder = WORDS[mode].key;
  $('key').autocomplete = mode === 'make' ? 'new-password' : 'current-password';
  $('address').hidden = mode === 'open';
  say(WORDS[mode].note);
}

$('other').addEventListener('click', () => { turnTo(mode === 'make' ? 'open' : 'make'); $('name').focus(); });
$('name').addEventListener('input', () => { update(); if ($('note').classList.contains('bad')) say(WORDS[mode].note); });
$('name').addEventListener('focus', () => deck.rest());
$('name').addEventListener('blur', () => { deck.spin(); });

$('form').addEventListener('submit', async event => {
  event.preventDefault();
  const name = clean($('name').value);
  const password = $('key').value;
  if (name.length < 3) { $('name').focus(); return say('Give it a name of at least 3 letters or numbers, in English letters.', true); }
  if (!password) { $('key').focus(); return say('Type your key.', true); }
  $('send').disabled = true;
  try {
    const made = mode === 'open' ? await ask('POST', `/api/key?box=${name}`, { password })
      : await ask('POST', '/api/box', { name, password, old: mode === 'old' });
    mine.add(made.name);
    location.href = `/${made.name}/box`;
  } catch (err) {
    $('send').disabled = false;
    say(err.message, true);
  }
});

const look = make('a', 'ticket');
look.append(make('span', '', 'Look inside a box'));
look.href = '/example';
$('foot').append(look);
for (const name of mine.all()) {
  const link = make('a', '', `Open ${shown(name)}’s box`);
  link.href = `/${name}/box`;
  $('foot').append(link);
}

turnTo(mode);
update();
fillLines($('head'));
document.fonts.ready.then(() => { update(); fillLines($('head')); });
deck.spin();
