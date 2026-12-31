import { makeRecord, makeSleeve, print, turntable, make, go, wait, ask, day, calm, mine } from './record.mjs';
import { embedFor } from './links.mjs';
import { drawInvite, drawSong } from './story.mjs';
import { setBell } from './bell.mjs';
import { songs as samples } from './example.mjs';

const { box } = document.body.dataset;
const example = box === 'example'; // a look inside for people without a box: nothing is loaded or saved
const address = `${location.host}/${box}`;
const $ = id => document.getElementById(id);
const crate = $('crate');
const files = $('files');

let songs = [];
let show = 'all';
let at = 0;             // which record in the current list is at the front
let playing = null;     // { song, record, deck }
let busy = false;

// The record on the turntable stays under "unheard" until another one is played.
const list = () => songs.filter(s => (show === 'new' ? !s.heard || s === playing?.song : show === 'kept' ? s.kept : true));
const sheets = new Map(); // song id -> its sleeve in the crate

function toast(text) {
  $('toast').textContent = text;
  $('toast').classList.add('on');
  clearTimeout(toast.t);
  toast.t = setTimeout(() => $('toast').classList.remove('on'), 3200);
}

const bell = example ? null : setBell({ box, toast });

/** Runs a request; a lapsed session sends the owner back to the lock. */
async function tell(...args) {
  if (example) return null;
  try { return await ask(...args); } catch (err) {
    if (err.status === 401) location.reload(); else toast(err.message);
    throw err;
  }
}

/* ---------- lock ---------- */

async function open() {
  if (example) {
    songs = samples;
    document.title = 'An example গানবাক্স';
    $('share').hidden = $('insta').hidden = $('tell').hidden = $('close').hidden = $('end').hidden = true;
    $('own').hidden = false;
    $('room').hidden = false;
    return draw();
  }
  try {
    ({ songs } = await ask('GET', `/api/songs?box=${box}`));
    mine.add(box);
    $('lock').hidden = true;
    $('room').hidden = false;
    draw();
    bell.ready();
    if (new URLSearchParams(location.search).has('story')) { // sent here from inside Instagram
      history.replaceState(null, '', location.pathname);
      $('insta').click();
    }
  } catch (err) {
    if (err.status !== 401) $('key-note').textContent = err.message;
    $('lock').hidden = false;
    $('key').focus();
  }
}

$('key-form').addEventListener('submit', async e => {
  e.preventDefault();
  $('key-note').textContent = '';
  try {
    await ask('POST', `/api/key?box=${box}`, { password: $('key').value });
    $('key').value = '';
    await open();
  } catch (err) {
    $('key-note').textContent = err.message;
    $('key').select();
    go($('key-form'), [0, -10, 9, -6, 3, 0].map(x => ({ transform: `translateX(${x}px)` })), 340, 'ease-out');
  }
});
$('close').addEventListener('click', async () => {
  await bell?.forget().catch(() => {}); // a locked box tells nobody
  await tell('DELETE', `/api/key?box=${box}`);
  location.reload();
});

/** Songs that land while the box is open slip in without moving the one in front. */
navigator.serviceWorker?.addEventListener('message', async e => {
  if (e.data?.landed !== box || $('room').hidden) return;
  const { songs: now } = await tell('GET', `/api/songs?box=${box}`);
  const fresh = now.filter(s => !songs.some(have => have.id === s.id));
  if (!fresh.length) return;
  const front = list()[at];
  songs = [...fresh, ...songs];
  at = Math.max(0, list().indexOf(front));
  draw();
});
navigator.serviceWorker?.startMessages();

/* ---------- share ---------- */

const link = `${location.origin}/${box}`;
let picture = null; // the story picture as a file, once drawn
const phone = matchMedia('(pointer: coarse)');
const canSend = () => { try { return phone.matches && !!picture && navigator.canShare({ files: [picture] }); } catch (_) { return false; } };

// Instagram and Facebook open links in a browser of their own. On Android it can neither share a picture nor save one.
const inside = /Instagram/.test(navigator.userAgent) ? 'Instagram' : /FBAN|FBAV|FB_IAB/.test(navigator.userAgent) ? 'Facebook' : '';
const android = /Android/.test(navigator.userAgent);

/** Copies the link and says whether it really happened. */
async function copy() {
  try { await navigator.clipboard.writeText(link); return true; } catch (_) { /* try the old way */ }
  const field = make('textarea');
  field.value = link;
  field.readOnly = true;
  ($('sharing').open ? $('sharing') : document.body).append(field); // the page is inert while the sheet is open
  field.select();
  let done = false;
  try { done = document.execCommand('copy'); } catch (_) { /* said below */ }
  field.remove();
  return done;
}

let withLink = true; // the box's picture needs the link pasted on it; a song's doesn't
async function sharePicture(drawing, name, linked) {
  picture = null;
  withLink = linked;
  $('step-link').hidden = $('step-name').hidden = !linked;
  $('picture').removeAttribute('src');
  $('sharing-note').textContent = '';
  $('step-picture').textContent = 'Drawing the picture…';
  $('send-picture').disabled = true;
  delete $('send-picture').dataset.warned;
  $('send-picture').hidden = false;
  $('go-chrome').hidden = $('step-key').hidden = true;
  $('sharing').showModal();
  try {
    const canvas = await drawing;
    const blob = await new Promise(done => canvas.toBlob(done, 'image/jpeg', .92));
    picture = new File([blob], `${name}.jpg`, { type: 'image/jpeg' });
    $('picture').src = canvas.toDataURL('image/jpeg', .92);
    const sends = canSend();
    $('send-picture').textContent = !sends ? 'Save picture' : linked ? 'Copy link and share' : 'Share picture';
    $('step-picture').textContent = sends ? 'Tap the button, then choose Instagram and Story.'
      : phone.matches ? 'Save the picture, then add it to your story.'
      : 'Easiest from your phone: open your box there and share. Or save the picture and move it over.';
    if (!sends && inside) moveOut(linked);
    $('send-picture').disabled = false;
  } catch (_) { $('sharing-note').textContent = 'The picture didn’t load. Close this and try again.'; }
}
/** The picture can't leave the app's own browser, so the page has to. */
function moveOut(linked) {
  const other = android ? 'Chrome' : 'Safari';
  $('step-picture').textContent = `${inside}’s own browser can’t share pictures. Open this page in ${other}${android ? '' : ': tap the three dots at the top'}.`;
  $('step-key').textContent = linked ? 'Type your key there. This picture comes up again, ready to share.' : 'Type your key there, play the song and tap Share again.';
  $('step-key').hidden = false;
  $('step-link').hidden = $('step-name').hidden = true;
  $('send-picture').hidden = true;
  $('go-chrome').hidden = !android;
  if (linked) history.replaceState(null, '', '?story=1'); // goes along when the page is opened from the app's menu
  $('go-chrome').href = `intent://${location.host}/${box}/box${linked ? '?story=1' : ''}#Intent;scheme=https;package=com.android.chrome;end`;
}
$('go-chrome').addEventListener('click', () => setTimeout(() => { // some versions of the app ignore the link
  if (!document.hidden) $('sharing-note').textContent = 'Didn’t open? Tap the three dots at the top right, then “Open in Chrome” or “Open in external browser”.';
}, 1500));
$('share').addEventListener('click', async () => {
  if (!await copy()) return toast(link);
  $('share-word').textContent = 'Copied';
  setTimeout(() => { $('share-word').textContent = 'Copy link'; }, 2200);
  if (!bell?.offer('Link copied')) toast('Link copied. Send it to someone.');
});
$('insta').addEventListener('click', () => sharePicture(drawInvite({ who: document.body.dataset.who, address }), `gaanbaksho-${box}`, true));
$('tell').addEventListener('click', () => sharePicture(drawSong({ song: playing.song }), 'gaanbaksho-song', false));
/** The link comes first and is seen to be copied, so nobody has to come back for it. */
async function copyFirst(button) {
  button.disabled = true;
  const copied = await copy();
  $('sharing-note').textContent = copied ? 'Link copied, ready to paste.' : `Couldn’t copy the link. Hold it here to copy: ${address}`;
  if (copied) {
    button.textContent = 'Link copied';
    await new Promise(done => setTimeout(done, 800));
    button.textContent = 'Copy link and share';
  }
  button.disabled = false;
  return copied;
}
$('send-picture').addEventListener('click', async () => {
  const button = $('send-picture');
  if (!canSend()) {
    const a = make('a');
    a.href = $('picture').src;
    a.download = picture.name;
    a.click();
    $('sharing-note').textContent = 'Picture saved.';
    return;
  }
  const copied = withLink && await copyFirst(button);
  if (withLink && !copied && button.dataset.warned !== 'yes') { // let them copy by hand before leaving
    button.dataset.warned = 'yes';
    button.textContent = 'Share picture';
    return;
  }
  try { await navigator.share({ files: [picture] }); } catch (err) {
    if (err.name === 'NotAllowedError') { $('sharing-note').textContent = `${copied ? 'Link copied. ' : ''}Tap once more to open the share menu.`; button.textContent = 'Share picture'; }
    else if (err.name !== 'AbortError') $('sharing-note').textContent = 'The share menu didn’t open. Hold the picture to save it, or open this page in Chrome or Safari.';
  }
});
$('sharing').addEventListener('close', () => history.replaceState(null, '', location.pathname));
$('sharing-close').addEventListener('click', () => $('sharing').close());
$('sharing').addEventListener('click', e => { if (e.target === $('sharing')) $('sharing').close(); });

/* ---------- crate ---------- */

function sheet(song) {
  if (sheets.has(song.id)) return sheets.get(song.id);
  const node = make('button', 'file');
  node.type = 'button';
  const record = makeRecord({ small: true });
  node.append(make('span', 'back'), record, makeSleeve(song));
  node.setAttribute('aria-label', [song.title, song.artist].filter(Boolean).join(', '));
  node.addEventListener('click', () => {
    if (dragged) return;
    const i = list().indexOf(song);
    if (i === at) play(song); else turnTo(i);
  });
  files.append(node);
  print(record, song);
  sheets.set(song.id, node);
  return node;
}

function draw() {
  const shown = list();
  at = Math.max(0, Math.min(at, shown.length - 1));
  const near = new Set();
  shown.forEach((song, i) => {
    const d = i - at;
    if (d < -2 || d > 7) return;
    near.add(song.id);
    const fresh = !sheets.has(song.id);
    const node = sheet(song);
    if (fresh) node.style.transform = d < 0 ? 'translateY(30%) rotateX(-84deg)' : 'translateY(-46%) scale(.72)';
    if (fresh) node.getBoundingClientRect(); // so it moves in from there
    // Behind: further back, smaller, darker. In front: tipped toward you and out of the way.
    node.style.transform = d < 0 ? 'translateY(30%) rotateX(-84deg)' : `translateY(${-13.1 * d + .55 * d * d}%) scale(${1 - .035 * d})`;
    node.style.filter = d > 0 ? `brightness(${1 - .075 * d})` : '';
    node.style.opacity = d < 0 || d > 6 ? 0 : 1;
    node.style.zIndex = 100 - d;
    node.style.pointerEvents = d < 0 || d > 6 ? 'none' : '';
    node.tabIndex = d === 0 ? 0 : -1;
    node.classList.toggle('out', playing?.song === song);
    const tag = node.querySelector('.unheard');
    if (song.heard) tag?.remove(); else if (!tag) node.append(make('span', 'unheard', 'New'));
  });
  for (const [id, node] of sheets) if (!near.has(id)) { node.remove(); sheets.delete(id); }

  const unheard = songs.filter(s => !s.heard).length;
  $('count').textContent = songs.length ? `${songs.length} song${songs.length === 1 ? '' : 's'}, ${unheard ? `${unheard} not played yet` : 'all played'}` : '';
  if (example) $('count').textContent = 'An example box. The songs are real, the stories are made up.';
  $('nothing').hidden = shown.length > 0;
  $('nothing').textContent = !songs.length ? 'Nothing in here yet. Copy your link, send it around, and songs will start to land.'
    : show === 'new' ? "You’ve played them all." : "You haven’t kept any yet.";
  if (!songs.length) $('nothing').append(make('b', '', address));
  $('dig-tools').hidden = !shown.length;
  $('prev').disabled = at === 0;
  $('next').disabled = at >= shown.length - 1;
  $('blind').hidden = shown.length < 2;
  $('pick').textContent = playing && shown[at] === playing.song ? 'Playing now' : 'Play this one';
}

function turnTo(i) {
  at = i;
  draw();
}

let dragged = false;
$('prev').addEventListener('click', () => turnTo(at - 1));
$('next').addEventListener('click', () => turnTo(at + 1));
$('pick').addEventListener('click', () => play(list()[at]));
crate.addEventListener('keydown', e => {
  const by = { ArrowDown: -1, ArrowLeft: -1, ArrowUp: 1, ArrowRight: 1 }[e.key];
  if (!by) return;
  e.preventDefault();
  turnTo(at + by);
  sheets.get(list()[at]?.id)?.focus();
});
// Pull down to tip the front record forward, push up to bring it back.
crate.addEventListener('pointerdown', e => {
  dragged = false;
  let from = e.clientY;
  const move = p => {
    const by = Math.trunc((p.clientY - from) / 42);
    if (!by) return;
    dragged = true;
    from = p.clientY;
    turnTo(at + by);
  };
  const end = () => { removeEventListener('pointermove', move); };
  addEventListener('pointermove', move);
  addEventListener('pointerup', end, { once: true });
  addEventListener('pointercancel', end, { once: true });
});
let rolled = 0;
crate.addEventListener('wheel', e => {
  const next = at + Math.sign(e.deltaY);
  if (next < 0 || next >= list().length) return; // at either end the page scrolls as usual
  e.preventDefault();
  rolled = Math.sign(rolled) === Math.sign(e.deltaY) ? rolled + e.deltaY : e.deltaY;
  if (Math.abs(rolled) >= 50) { rolled = 0; turnTo(next); }
}, { passive: false });

$('tabs').addEventListener('click', e => {
  const button = e.target.closest('button');
  if (!button) return;
  show = button.dataset.show;
  at = 0;
  for (const b of $('tabs').children) b.setAttribute('aria-pressed', String(b === button));
  draw();
});

/** Riffles through the box without looking and plays whatever comes up, unheard ones first. */
$('blind').addEventListener('click', async () => {
  if (busy) return;
  const shown = list();
  const rest = shown.filter(s => s !== playing?.song);
  const unheard = rest.filter(s => !s.heard);
  const from = unheard.length ? unheard : rest;
  const song = from[Math.floor(Math.random() * from.length)];
  if (!calm.matches) {
    crate.classList.add('riffle');
    for (let i = 0; i < 9; i += 1) { turnTo((at + 1 + Math.floor(Math.random() * 3)) % shown.length); await wait(85 + i * 9); }
    crate.classList.remove('riffle');
  }
  turnTo(shown.indexOf(song));
  await wait(480);
  play(song);
});

/* ---------- turntable ---------- */

const REST = -3;
const FIRST = 33;  // the needle at the outer groove
const LAST = 47;   // and at the run-out
function arm(angle, tracking = false) {
  $('arm-turn').classList.toggle('tracking', tracking);
  $('arm-turn').style.transform = `rotate(${angle}deg)`;
}

async function fly(record, from, to, ms) {
  const [a, b] = [from, to].map(n => n.getBoundingClientRect());
  record.classList.add('flying');
  record.style.visibility = '';
  Object.assign(record.style, { left: `${b.left}px`, top: `${b.top}px`, width: `${b.width}px` });
  document.body.append(record);
  const start = `translate(${a.left + a.width / 2 - b.left - b.width / 2}px, ${a.top + a.height / 2 - b.top - b.height / 2}px) scale(${a.width / b.width})`;
  // Straight up out of the sleeve first, then across.
  const lift = `translateY(${-a.height * .75}px) ${start}`;
  await go(record, [{ transform: start, easing: 'cubic-bezier(.4,0,.5,1)' }, { transform: lift, offset: .42, easing: 'cubic-bezier(.4,0,.2,1)' }, { transform: 'none' }], ms, 'linear');
  record.getAnimations().forEach(x => x.cancel());
  record.classList.remove('flying');
  record.removeAttribute('style');
}

async function play(song) {
  if (busy || !song || playing?.song === song) return;
  busy = true;
  try {
    const old = playing;
    if (old) {
      $('player').replaceChildren();
      old.deck.rest();
      arm(REST);
      await wait(620);
      await go(old.record, [{ transform: 'none', opacity: 1 }, { transform: 'translateY(-18%) scale(.96)', opacity: 0 }], 240, 'ease-in');
      old.record.remove();
    }
    const source = sheets.get(song.id)?.querySelector('.record') || $('files');
    const record = makeRecord();
    const deck = turntable(record, { onHand: () => { if (playing?.on) deck.spin(20); else deck.coast(); } });
    playing = { song, record, deck, on: false };
    at = Math.max(0, list().indexOf(song)); // the one it replaces may just have left the list
    const small = matchMedia('(max-width: 760px)').matches;
    if (small) { $('listen').scrollIntoView({ behavior: 'instant', block: 'start' }); }
    record.style.visibility = 'hidden';
    $('seat').append(record);
    print(record, song);
    draw();
    await fly(record, source, $('seat'), small ? 700 : 950);
    $('seat').append(record);
    unfold(song);
    deck.spin(20);
    arm(FIRST);
    await wait(900);
    playing.on = true;
    $('stop').disabled = false;
    button();
    load(song);
    if (!song.heard) {
      song.heard = true;
      tell('PATCH', `/api/songs?box=${box}&id=${song.id}`, { heard: true }).catch(() => { song.heard = false; });
    }
  } finally {
    busy = false;
    draw();
  }
}

function unfold(song) {
  $('hint').hidden = true;
  $('letter').hidden = false;
  $('l-title').textContent = song.title;
  $('l-artist').textContent = song.artist;
  $('l-story').textContent = song.story;
  $('l-when').textContent = `Dropped in on ${day(song.createdAt).replaceAll(' ', '\u00a0')}`;
  const query = encodeURIComponent(`${song.title} ${song.artist}`.trim());
  $('l-link').href = song.link || `https://www.youtube.com/results?search_query=${query}`;
  $('l-link').textContent = song.link ? 'Open the link' : 'Find it on YouTube';
  $('keep').textContent = song.kept ? 'Let it go' : 'Keep this one';
  $('stamp').hidden = !song.kept;
  $('toss').textContent = 'Throw away';
  delete $('toss').dataset.sure;
}

function button() {
  $('stop').classList.toggle('on', playing.on);
  $('stop').setAttribute('aria-label', playing.on ? 'Pause' : 'Play');
}

let frame = null; // the YouTube player, when there is one
const command = func => frame?.contentWindow?.postMessage(JSON.stringify({ event: 'command', func, args: [] }), 'https://www.youtube.com');

function load(song) {
  frame = null;
  const embed = embedFor(song.link);
  if (!embed) return $('player').replaceChildren();
  const node = document.createElement('iframe');
  node.title = `${song.title}, player`;
  node.allow = 'autoplay; encrypted-media; picture-in-picture; fullscreen';
  if (embed.kind === 'youtube') {
    const options = new URLSearchParams({ autoplay: 1, playsinline: 1, rel: 0, enablejsapi: 1, origin: location.origin });
    node.src = `https://www.youtube.com/embed/${embed.id}?${options}`;
    node.addEventListener('load', () => node.contentWindow.postMessage(JSON.stringify({ event: 'listening', id: 1, channel: 'widget' }), 'https://www.youtube.com'));
    frame = node;
  } else {
    node.src = `https://open.spotify.com/embed/${embed.id}`;
    node.className = 'spotify';
  }
  $('player').replaceChildren(node);
}

/** Some labels let their videos play on YouTube only. The record goes on turning; the song is one tap away. */
function onlyThere(song) {
  frame = null;
  const slip = make('div', 'only');
  const link = make('a', 'ticket');
  link.href = song.link;
  link.target = '_blank';
  link.rel = 'noopener';
  link.append(make('span', '', 'Play it on YouTube'));
  slip.append(make('p', '', 'The label only lets this one play on YouTube.'), link);
  $('player').replaceChildren(slip);
}

function setOn(on) {
  if (!playing || playing.on === on) return;
  playing.on = on;
  if (on) playing.deck.spin(20); else playing.deck.coast();
  button();
}

// The record follows the real player: it stops when the song is paused, and the needle moves in as it plays.
addEventListener('message', e => {
  if (!frame || !playing || e.source !== frame.contentWindow || e.origin !== 'https://www.youtube.com') return;
  let event, info;
  try { ({ event, info } = JSON.parse(e.data)); } catch (_) { return; }
  if (event === 'onError') return onlyThere(playing.song);
  if (!info || typeof info !== 'object') return;
  if (info.duration) playing.length = info.duration;
  if (info.playerState === 1) setOn(true);
  if (info.playerState === 2) setOn(false);
  if (info.playerState === 0) { setOn(false); arm(REST); return; }
  if (playing.on && playing.length && info.currentTime >= 0) arm(FIRST + (LAST - FIRST) * Math.min(1, info.currentTime / playing.length), true);
});

$('stop').addEventListener('click', () => {
  const on = !playing.on;
  command(on ? 'playVideo' : 'pauseVideo');
  setOn(on);
  if (on) arm(FIRST);
});

$('keep').addEventListener('click', async () => {
  const { song } = playing;
  await tell('PATCH', `/api/songs?box=${box}&id=${song.id}`, { kept: !song.kept });
  song.kept = !song.kept;
  if (playing?.song === song) {
    unfold(song);
    if (song.kept) { // the stamp comes down and the paper gives a little
      go($('stamp'), [{ transform: 'rotate(-4deg) scale(1.9)', opacity: 0 }, { transform: 'rotate(-9deg) scale(1)', opacity: 1 }], 170, 'cubic-bezier(.6,0,1,.7)');
      go($('letter'), [0, 3, 0].map(y => ({ transform: `translateY(${y}px)` })), 160, 'ease-out', 160);
    }
  }
  draw();
});

$('toss').addEventListener('click', async e => {
  if (!e.target.dataset.sure) {
    e.target.dataset.sure = '1';
    e.target.textContent = "Sure? There’s no getting it back";
    return;
  }
  const { song, record } = playing;
  if (busy) return;
  await tell('DELETE', `/api/songs?box=${box}&id=${song.id}`);
  songs = songs.filter(s => s !== song);
  playing.deck.coast();
  playing = null;
  frame = null;
  $('player').replaceChildren();
  $('stop').disabled = true;
  $('stop').classList.remove('on');
  $('letter').hidden = true;
  $('hint').hidden = false;
  arm(REST);
  draw();
  toast('Thrown away.');
  await go(record, [{ transform: 'none', opacity: 1 }, { transform: 'translateY(60%) rotate(25deg)', opacity: 0 }], 420, 'ease-in');
  record.remove();
});

$('remove').addEventListener('click', async e => {
  if (!e.target.dataset.sure) {
    e.target.dataset.sure = '1';
    e.target.textContent = `Sure? The box and all ${songs.length} songs go for good`;
    return;
  }
  await bell?.forget().catch(() => {});
  await tell('DELETE', `/api/box?box=${box}`);
  mine.drop(box);
  location.href = '/';
});

document.fonts.ready.then(open);
