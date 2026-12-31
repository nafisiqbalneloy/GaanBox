// The top of the admin page: how much there is, and how it grew day by day.
import { make, go, clear } from './record.mjs';

const $ = id => document.getElementById(id);
const DAY = 864e5;
const NOUN = { boxes: ['box', 'boxes'], songs: ['song', 'songs'] };
const count = n => n.toLocaleString('en');
const many = (n, what) => `${count(n)} ${NOUN[what][n === 1 ? 0 : 1]}`;
// Day numbers are already in the reader's own time, so they are printed as they are.
const print = (d, options) => new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', ...options }).format(d * DAY);
const short = d => print(d, { day: 'numeric', month: 'short' });
const full = d => print(d, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });

const sumOf = (data, what, from, to) => data.days.reduce((n, d) => n + (d.day >= from && d.day <= to ? d[what] : 0), 0);

/** The three numbers. A week is today and the six days before it, here and on the server. */
export function drawTally(data) {
  const { today } = data;
  const grown = what => {
    const now = sumOf(data, what, today - 6, today);
    const before = sumOf(data, what, today - 13, today - 7);
    const by = now - before;
    return [`${count(now)} new in 7 days`, by ? `${by > 0 ? 'Up' : 'Down'} ${count(Math.abs(by))} from the week before` : 'Same as the week before'];
  };
  const entry = (name, value, lines) => {
    const node = make('div');
    const dd = make('dd');
    dd.append(make('b', '', count(value)), ...lines.map(l => make('span', '', l)));
    node.append(make('dt', '', name), dd);
    return node;
  };
  $('tally').replaceChildren(
    entry('Boxes', data.boxes, grown('boxes')),
    entry('Songs', data.songs, grown('songs')),
    entry('Active boxes', data.active, ['Got a song in the last 7 days', data.boxes ? `${Math.round(data.active / data.boxes * 100)}% of all boxes` : 'No boxes yet']),
  );
}

let data = null;
let what = 'boxes';
let span = null; // days shown; 0 is all of them
let points = [];
let at = -1;     // the point being read; -1 is the latest
let place = null;

/** One point per day, or per 7 or 30 days once there are too many to tell apart. The last one always ends today. */
function gather() {
  const { today, days } = data;
  const first = days.length ? days[0].day : today;
  const length = span || Math.max(7, today - first + 1);
  const step = length <= 62 ? 1 : length <= 434 ? 7 : 30;
  const n = Math.ceil(length / step);
  const start = today - n * step + 1;
  const made = Array(n).fill(0);
  let total = 0;
  for (const d of days) {
    if (d.day < start) total += d[what];
    else if (d.day <= today) made[Math.floor((d.day - start) / step)] += d[what];
  }
  return made.map((fresh, i) => ({ from: start + i * step, to: start + (i + 1) * step - 1, fresh, total: total += fresh }));
}

/** The smallest round number that holds n, and halves into a whole one. */
function ceiling(n) {
  for (let ten = 1; ; ten *= 10) for (const m of [2, 4, 6, 10]) if (m * ten >= n) return m * ten;
}

function svg(tag, attrs = {}, text = '') {
  const node = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
  if (text) node.textContent = text;
  return node;
}

function read() {
  const i = at < 0 ? points.length - 1 : at;
  const p = points[i];
  const name = p.from !== p.to ? `${short(p.from)} to ${full(p.to)}` : p.to === data.today ? 'Today' : full(p.to);
  $('reading').replaceChildren(make('b', '', many(p.total, what)), make('span', '', `${name}, ${count(p.fresh)} new`));
  place?.(i, at >= 0);
}

function plot(entering) {
  const W = $('chart').clientWidth;
  if (!W) return;
  const TOP = 14, LINE = 210, GAP = 44, BARS = 64, FOOT = 30;
  const left = 0, right = W - 14;
  const top = ceiling(points.at(-1).total);
  const most = Math.max(...points.map(p => p.fresh));
  const gutter = 12 + 9 * Math.max(count(top).length, count(most).length);
  const x0 = left + gutter;
  const slot = (right - x0) / points.length;
  const x = i => x0 + slot * (i + .5);
  const y = v => TOP + LINE * (1 - v / top);
  const base = TOP + LINE + GAP + BARS;
  const bar = v => BARS * v / most;
  const root = svg('svg', { width: W, height: base + FOOT, viewBox: `0 0 ${W} ${base + FOOT}`, 'aria-hidden': 'true' });

  for (const v of [0, top / 2, top]) {
    root.append(svg('line', { class: 'grid', x1: x0, x2: right, y1: y(v), y2: y(v) }), svg('text', { class: 'tick', x: x0 - 10, y: y(v) + 5, 'text-anchor': 'end' }, count(v)));
  }
  const each = { 1: 'day', 7: '7 days', 30: '30 days' }[points[0].to - points[0].from + 1];
  root.append(svg('text', { class: 'tick', x: x0, y: base - BARS - 11 }, `New each ${each}`),
    svg('line', { class: 'grid', x1: x0, x2: right, y1: base, y2: base }));
  if (most) root.append(svg('text', { class: 'tick', x: x0 - 10, y: base - bar(most) + 5, 'text-anchor': 'end' }, count(most)));

  const w = Math.min(24, Math.max(1, slot - 2));
  const bars = points.map((p, i) => {
    if (!p.fresh) return null;
    const h = Math.max(2, bar(p.fresh)), r = Math.min(4, w / 2, h);
    const node = svg('path', { class: 'bar', d: `M${x(i) - w / 2} ${base}v${r - h}q0 ${-r} ${r} ${-r}h${w - 2 * r}q${r} 0 ${r} ${r}v${h - r}z` });
    root.append(node);
    return node;
  });

  // Dates along the foot: today, then back in even strides as far as there is room.
  const stride = Math.max(1, Math.ceil(76 / slot));
  for (let i = points.length - 1; i >= 0; i -= stride) {
    const last = i === points.length - 1;
    const middle = x(i) - 26 >= x0 - gutter && x(i) + 26 <= W;
    root.append(svg('text', { class: 'tick', x: middle ? x(i) : last ? W : 0, y: base + 22, 'text-anchor': middle ? 'middle' : last ? 'end' : 'start' }, last ? 'Today' : short(points[i].to)));
  }

  const needle = svg('line', { class: 'needle', y1: TOP, y2: base });
  const line = svg('path', { class: 'line', pathLength: 1, d: points.map((p, i) => `${i ? 'L' : 'M'}${x(i)} ${y(p.total)}`).join('') });
  // The point being read is a record.
  const disc = svg('g', { class: 'disc' });
  disc.append(svg('circle', { r: 10 }), svg('circle', { r: 4.5 }), svg('circle', { r: 1.2 }));
  root.append(needle, line, disc);

  place = (i, reading) => {
    disc.setAttribute('transform', `translate(${x(i)} ${y(points[i].total)})`);
    needle.setAttribute('x1', x(i));
    needle.setAttribute('x2', x(i));
    needle.toggleAttribute('hidden', !reading);
    bars.forEach((b, n) => b?.classList.toggle('faint', reading && n !== i));
  };
  $('chart').onpointermove = $('chart').onpointerdown = e => {
    const seen = Math.floor((e.clientX - $('chart').getBoundingClientRect().left - x0) / slot);
    at = Math.max(0, Math.min(points.length - 1, seen));
    read();
  };
  $('chart').replaceChildren(root);
  if (entering && points.length > 1) {
    line.setAttribute('stroke-dasharray', '1 1');
    go(line, [{ strokeDashoffset: 1 }, { strokeDashoffset: 0 }], 800).then(() => { line.removeAttribute('stroke-dasharray'); clear(line); }, () => {});
    go(disc, [{ opacity: 0 }, { opacity: 1 }], 250, 'ease-out', 600);
  }
}

function show(entering) {
  points = gather();
  at = -1;
  $('growth').dataset.what = what;
  for (const b of $('what').children) b.setAttribute('aria-pressed', String(b.dataset.what === what));
  for (const b of $('spans').children) b.setAttribute('aria-pressed', String(Number(b.dataset.span) === span));
  const gained = points.reduce((n, p) => n + p.fresh, 0);
  $('chart').setAttribute('aria-label', `${many(points.at(-1).total, what)} now, ${count(gained)} of them new since ${full(points[0].from)}. Left and right arrows read each point.`);
  plot(entering);
  read();

  const cells = (tag, ...texts) => { const tr = make('tr'); texts.forEach((t, i) => tr.append(make(tag, i ? 'num' : '', t))); return tr; };
  $('figures-head').replaceChildren(cells('th', 'Date', 'New', 'Total'));
  const busy = points.filter(p => p.fresh).reverse();
  $('figures').replaceChildren(...busy.map(p => cells('td', p.from === p.to ? full(p.to) : `${short(p.from)} to ${full(p.to)}`, count(p.fresh), count(p.total))));
  if (!busy.length) $('figures').append(cells('td', 'Nothing new in this time', '0', count(points.at(-1).total)));
}

export function drawGrowth(next) {
  const entering = !data;
  data = next;
  if (span === null) {
    const age = data.days.length ? data.today - data.days[0].day + 1 : 1;
    span = age <= 7 ? 7 : age <= 30 ? 0 : 30;
  }
  show(entering);
}

$('what').addEventListener('click', e => { if (e.target.dataset.what) { what = e.target.dataset.what; show(true); } });
$('spans').addEventListener('click', e => { if (e.target.dataset.span) { span = Number(e.target.dataset.span); show(true); } });
$('chart').addEventListener('pointerleave', e => { if (e.pointerType === 'mouse') { at = -1; read(); } });
$('chart').addEventListener('blur', () => { at = -1; if (data) read(); });
$('chart').addEventListener('keydown', e => {
  const to = { ArrowLeft: (at < 0 ? points.length - 1 : at) - 1, ArrowRight: (at < 0 ? points.length - 1 : at) + 1, Home: 0, End: points.length - 1 }[e.key];
  if (to === undefined) return;
  e.preventDefault();
  at = Math.max(0, Math.min(points.length - 1, to));
  read();
});
let width = 0;
new ResizeObserver(() => {
  const now = $('chart').clientWidth;
  if (!data || !now || now === width) return;
  width = now;
  plot(false);
  read();
}).observe($('chart'));
