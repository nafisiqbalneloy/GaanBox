import { makeRecord, makeSleeve, print, turntable, go, clear, wait, ask, fillLines } from './record.mjs';
import { embedFor } from './links.mjs';

const { box, who } = document.body.dataset;
const $ = id => document.getElementById(id);
const form = $('form');
const field = form.elements;
const pack = $('pack');
const inside = document.querySelector('.box-inside');
const front = document.querySelector('.box-front');

const record = makeRecord();
pack.append(record);
const deck = turntable(record);
let given = 0;

const typed = () => ({ title: field.title.value.trim(), artist: field.artist.value.trim(), color: field.color.value, createdAt: Date.now() });
const reprint = () => print(record, typed());

function say(text = '', bad = false) {
  $('note').textContent = text;
  $('note').classList.toggle('bad', bad);
}

/* The record turns by itself, and holds still while its label is being written. */
form.addEventListener('focusin', e => (['title', 'artist', 'color'].includes(e.target.name) ? deck.rest() : deck.spin()));
form.addEventListener('focusout', e => { if (!form.contains(e.relatedTarget)) deck.spin(); });
form.addEventListener('input', () => { reprint(); if ($('note').classList.contains('bad')) say(); });

let asked = '';
field.link.addEventListener('input', async () => {
  const link = field.link.value.trim();
  if (link === asked || field.title.value.trim()) return;
  asked = link;
  if (!embedFor(/^https?:/i.test(link) ? link : `https://${link}`)) return;
  const { title } = await ask('GET', `/api/link?url=${encodeURIComponent(link)}`).catch(() => ({}));
  if (!title || field.title.value.trim() || field.link.value.trim() !== link) return;
  field.title.value = title;
  reprint();
  say('Took the name from your link. Fix it if it came out wrong.');
});

function missing() {
  if (!field.title.value.trim()) return ['title', "What’s the song called?"];
  if (!field.story.value.trim()) return ['story', 'The story is the whole point. Two lines will do.'];
  return null;
}

form.addEventListener('submit', async event => {
  event.preventDefault();
  const gap = missing();
  if (gap) { field[gap[0]].focus(); return say(gap[1], true); }
  const button = $('send');
  button.disabled = true;
  say();
  try {
    await ask('POST', `/api/songs?box=${box}`, Object.fromEntries(new FormData(form)));
  } catch (err) {
    button.disabled = false;
    return say(err.message, true);
  }
  button.disabled = false;
  given += 1;
  const song = typed();
  $('done-text').textContent = given === 1
    ? `“${song.title}” is in ${who}’s box now, story and all. If you have another, leave that too.`
    : `That makes ${given} from you, counting “${song.title}”. Keep going if you like.`;
  $('page').classList.add('away', 'dropping');
  $('head').hidden = true;
  form.hidden = true;
  scrollTo({ top: 0, behavior: 'instant' });
  await dropIn(song);
  $('done').hidden = false;
  $('page').classList.remove('dropping');
  $('done-title').focus({ preventScroll: true });
});

/** Record into its sleeve, sleeve into the box. */
async function dropIn(song) {
  deck.rest();
  await wait(650);
  const sleeve = makeSleeve(song);
  pack.append(sleeve);
  sleeve.style.visibility = inside.style.visibility = front.style.visibility = 'visible';
  const rise = [{ transform: 'translateY(130%)' }, { transform: 'none' }];
  const slid = go(sleeve, [{ transform: `translateX(${innerWidth}px)` }, { transform: 'none' }], 800);
  go(inside, [{ transform: `translateY(${front.offsetHeight * 1.4}px)` }, { transform: 'none' }], 600, undefined, 500);
  const up = go(front, rise, 600, undefined, 500);
  await Promise.all([slid, up]);
  await wait(200);

  // Where the box's mouth is, seen from the middle of the pack.
  const p = pack.getBoundingClientRect();
  const mouth = front.getBoundingClientRect().top - (p.top + p.height / 2);
  const s = .62;
  const half = p.height * s * .515;
  const over = `translateY(${mouth - half - p.height * .05}px) scale(${s})`;
  await go(pack, [{ transform: 'none' }, { transform: over }], 520, 'cubic-bezier(.5,0,.2,1)');
  await wait(90);
  await go(pack, [{ transform: over }, { transform: `translateY(${mouth + half + 6}px) scale(${s})` }], 430, 'cubic-bezier(.6,0,.95,.6)');
  pack.style.visibility = 'hidden';
  sleeve.style.visibility = 'hidden';
  const thud = [0, 9, -3, 0].map(y => ({ transform: `translateY(${y}px)` }));
  go(inside, thud, 260, 'ease-out');
  await go(front, thud, 260, 'ease-out');
}

$('again').addEventListener('click', async () => {
  form.reset();
  asked = '';
  say();
  $('done').hidden = true;
  $('head').hidden = false;
  form.hidden = false;
  $('page').classList.remove('away');
  go(inside, [{ transform: 'none' }, { transform: `translateY(${front.offsetHeight * 1.4}px)` }], 380, 'ease-in');
  await go(front, [{ transform: 'none' }, { transform: 'translateY(130%)' }], 380, 'ease-in');
  inside.style.visibility = front.style.visibility = 'hidden';
  pack.querySelector('.sleeve')?.remove();
  clear(pack, inside, front);
  pack.style.visibility = '';
  fillLines($('head'));
  reprint();
  // A fresh record rolls in from the left, turning as far as it travels.
  const r = pack.getBoundingClientRect();
  const far = r.right + 40;
  const turns = far / (Math.PI * r.width) * 360;
  deck.reset();
  const turn = record.querySelector('.record-turn');
  go(turn, [{ transform: `rotate(${-turns}deg)` }, { transform: 'none' }], 1100, 'cubic-bezier(.2,.6,.3,1)').then(() => clear(turn));
  await go(pack, [{ transform: `translateX(${-far}px)` }, { transform: 'none' }], 1100, 'cubic-bezier(.2,.6,.3,1)');
  clear(pack);
  if (matchMedia('(hover: hover)').matches) field.title.focus({ preventScroll: true }); else deck.spin();
});

reprint();
fillLines($('head'));
document.fonts.ready.then(() => { reprint(); fillLines($('head')); });
deck.spin();
