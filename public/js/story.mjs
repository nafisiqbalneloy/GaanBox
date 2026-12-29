// The picture an owner puts on their Instagram story: 1080 × 1920, drawn here so nothing is uploaded.
import { day } from './record.mjs';

const W = 1080;
const H = 1920;
const INK = '#113d36';
const PAPER = '#e9eddc';
const LABEL = '#b93123';
const CREAM = '#f3ead0';
const wood = (size, stretch = 'normal') => `normal 800 ${stretch} ${size}px Anek, sans-serif`;
const serif = size => `${size}px Tiro, serif`;

const picture = src => new Promise((yes, no) => { const img = new Image(); img.onload = () => yes(img); img.onerror = no; img.src = src; });

/** Sets one line to a given width, narrowing long lines before shrinking them. Returns its size. */
function fit(c, text, width, most, stretches = ['expanded', 'normal', 'condensed']) {
  let size = 0;
  for (const stretch of stretches) {
    c.font = wood(100, stretch);
    size = Math.min(most, width / c.measureText(text).width * 100);
    c.font = wood(size, stretch);
    if (size > width * .105) break;
  }
  return size;
}

export async function drawStory({ who, address }) {
  const words = `গানবাক্স ${who} ${address} Give me a song and the story behind it 45 RPM`;
  const [vinyl] = await Promise.all([
    picture('/img/vinyl.webp'),
    ...['expanded', 'normal', 'condensed'].map(s => document.fonts.load(wood(40, s), words)),
    document.fonts.load(serif(40), words),
  ]);
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const c = canvas.getContext('2d');
  c.fillStyle = '#e2a62e';
  c.fillRect(0, 0, W, H);

  // Instagram covers roughly the top 250 px with its own buttons, so the words start below that.
  const left = 80;
  const wide = W - left * 2;
  c.fillStyle = INK;
  let y = 290;
  for (const [text, stretches] of [['Give me a song', ['expanded']], ['and the story behind it', ['condensed']]]) {
    const size = fit(c, text, wide, 200, stretches);
    y += size * .74;
    c.fillText(text, left, y);
    y += size * .33;
  }
  c.font = serif(44);
  c.fillText('I won’t know who it came from.', left, y + 40);

  // A ticket with the address on it: the Link sticker goes over it, and it still reads without one.
  const top = y + 100;
  const tall = 144;
  c.fillStyle = PAPER;
  c.fillRect(left, top, wide, tall);
  c.fillStyle = '#e2a62e';
  for (let at = top + 12; at < top + tall; at += 24) {
    for (const x of [left, left + wide]) { c.beginPath(); c.arc(x, at, 8, 0, Math.PI * 2); c.fill(); }
  }
  c.fillStyle = INK;
  c.textAlign = 'center';
  const size = fit(c, address, wide - 90, 62, ['normal', 'condensed']);
  c.fillText(address, W / 2, top + tall / 2 + size * .3);

  // The record, a little too big for the picture.
  const r = 590;
  const cx = W / 2;
  const cy = top + tall + 70 + r;
  c.save();
  c.shadowColor = 'rgb(70 40 0 / .45)';
  c.shadowBlur = 60;
  c.shadowOffsetY = 26;
  c.fillStyle = '#141312';
  c.beginPath(); c.arc(cx, cy, r * .985, 0, Math.PI * 2); c.fill();
  c.restore();
  c.drawImage(vinyl, cx - r, cy - r, r * 2, r * 2);
  if (c.createConicGradient) { // lamp light, as on the site
    const light = c.createConicGradient((18 - 90) * Math.PI / 180, cx, cy);
    for (const [at, a] of [[0, 0], [.04, 0], [.08, .1], [.115, .34], [.15, .08], [.2, 0]]) light.addColorStop(at, `rgb(255 244 220 / ${a})`);
    for (const [at, a] of [[.52, 0], [.56, .05], [.61, .22], [.66, .05], [.71, 0], [1, 0]]) light.addColorStop(at, `rgb(214 232 255 / ${a})`);
    c.save();
    c.globalCompositeOperation = 'screen';
    c.fillStyle = light;
    c.beginPath(); c.arc(cx, cy, r * .975, 0, Math.PI * 2); c.arc(cx, cy, r * .49, 0, Math.PI * 2, true); c.fill();
    c.restore();
  }
  const l = r * .49;
  const put = (text, x, at) => c.fillText(text, x, at);
  c.fillStyle = LABEL;
  c.beginPath(); c.arc(cx, cy, l, 0, Math.PI * 2); c.fill();
  c.strokeStyle = 'rgb(243 234 208 / .55)';
  c.lineWidth = 3;
  c.beginPath(); c.arc(cx, cy, l * .94, 0, Math.PI * 2); c.stroke();
  c.fillStyle = CREAM;
  c.font = wood(l * .23, 'expanded');
  put('গানবাক্স', cx, cy - l * .5);
  c.font = serif(l * .1);
  put('45 RPM', cx - l * .56, cy + l * .03);
  const [d, m, year] = day(Date.now()).split(' ');
  put(`${d} ${m}`, cx + l * .56, cy - l * .02);
  put(year, cx + l * .56, cy + l * .1);
  fit(c, who, l * 1.4, l * .27, ['normal', 'condensed']);
  put(who, cx, cy + l * .46);
  c.font = serif(l * .115);
  put('collects songs', cx, cy + l * .64);
  c.fillStyle = '#0c0b0a';
  c.beginPath(); c.arc(cx, cy, l * .068, 0, Math.PI * 2); c.fill();
  return canvas;
}
