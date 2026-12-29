// The pictures an owner puts on their Instagram story: 1080 × 1920, drawn here so nothing is uploaded.
import { day } from './record.mjs';

const W = 1080;
const H = 1920;
const INK = '#113d36';
const PAPER = '#e9eddc';
const MUSTARD = '#e2a62e';
const STRETCHES = ['expanded', 'normal', 'condensed'];
const INKS = { // the label colours in base.css
  lal: ['#b93123', '#f3ead0'], shobuj: ['#1a5a4d', '#eef0dc'], neel: ['#26468a', '#eceef0'], jaam: ['#70224a', '#f4e6e4'], holud: ['#e6b03c', '#2a2410'],
};
const wood = (size, stretch = 'normal') => `normal 800 ${stretch} ${size}px Anek, sans-serif`;
const serif = size => `${size}px Tiro, serif`;

const LEFT = 80;
const WIDE = W - LEFT * 2;
const TICKET = 168; // height, whole punch holes

const picture = src => new Promise((yes, no) => { const img = new Image(); img.onload = () => yes(img); img.onerror = no; img.src = src; });

/** Sets one line to a given width, narrowing long lines before shrinking them. Returns its size. */
function fit(c, text, width, most, stretches = STRETCHES) {
  let size = 0;
  for (const stretch of stretches) {
    c.font = wood(100, stretch);
    size = Math.min(most, width / c.measureText(text).width * 100);
    c.font = wood(size, stretch);
    if (size > width * .105) break;
  }
  return size;
}

/** A blank picture with the fonts and the record ready to use. */
async function start(ground, words) {
  const [vinyl] = await Promise.all([
    picture('/img/vinyl.webp'),
    ...STRETCHES.map(s => document.fonts.load(wood(40, s), `গানবাক্স 45 RPM ${words}`)),
    document.fonts.load(serif(40), `গানবাক্স 45 RPM ${words}`),
  ]);
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const c = canvas.getContext('2d');
  c.fillStyle = ground;
  c.fillRect(0, 0, W, H);
  return { canvas, c, vinyl };
}

/** A ticket with the address on it: the Link sticker goes over it, and it still reads without one. */
function ticket(c, address, top, paper, ground) {
  const tall = TICKET;
  c.fillStyle = paper;
  c.fillRect(LEFT, top, WIDE, tall);
  c.fillStyle = ground;
  for (let at = top + 12; at < top + tall; at += 24) {
    for (const x of [LEFT, LEFT + WIDE]) { c.beginPath(); c.arc(x, at, 8, 0, Math.PI * 2); c.fill(); }
  }
  c.fillStyle = INK;
  c.textAlign = 'center';
  c.font = serif(38);
  c.fillText('Leave me a song here', W / 2, top + 60);
  const size = fit(c, address, WIDE - 90, 60, ['normal', 'condensed']);
  c.fillText(address, W / 2, top + 106 + size * .3);
  return top + tall;
}

function record(c, vinyl, { cy, r, color, when, title, line }) {
  const cx = W / 2;
  const [paint, ink] = INKS[color] || INKS.lal;
  c.save();
  c.shadowColor = 'rgb(20 12 0 / .45)';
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
  c.fillStyle = paint;
  c.beginPath(); c.arc(cx, cy, l, 0, Math.PI * 2); c.fill();
  c.strokeStyle = ink;
  c.globalAlpha = .55;
  c.lineWidth = 3;
  c.beginPath(); c.arc(cx, cy, l * .94, 0, Math.PI * 2); c.stroke();
  c.globalAlpha = 1;
  c.fillStyle = ink;
  c.textAlign = 'center';
  c.font = wood(l * .23, 'expanded');
  put('গানবাক্স', cx, cy - l * .5);
  c.font = serif(l * .1);
  put('45 RPM', cx - l * .56, cy + l * .03);
  const [d, m, year] = day(when).split(' ');
  put(`${d} ${m}`, cx + l * .56, cy - l * .02);
  put(year, cx + l * .56, cy + l * .1);
  fit(c, title, l * 1.4, l * .27, ['normal', 'condensed']);
  put(title, cx, cy + l * .46);
  c.font = serif(l * .115);
  put(line, cx, cy + l * .64);
  c.fillStyle = '#0c0b0a';
  c.beginPath(); c.arc(cx, cy, l * .068, 0, Math.PI * 2); c.fill();
}

/** Asks people for a song: goes on the story with the link to the box. */
export async function drawInvite({ who, address }) {
  const { canvas, c, vinyl } = await start(MUSTARD, `${who} ${address} Give me a song and the story behind it. Leave me a song here I won’t know who it came from.`);
  // Instagram covers roughly the top 250 px with its own buttons, so the words start below that.
  c.fillStyle = INK;
  let y = 290;
  for (const [text, stretches] of [['Give me a song', ['expanded']], ['and the story behind it', ['condensed']]]) {
    const size = fit(c, text, WIDE, 200, stretches);
    y += size * .74;
    c.fillText(text, LEFT, y);
    y += size * .33;
  }
  c.font = serif(44);
  c.fillText('I won’t know who it came from.', LEFT, y + 40);
  const end = ticket(c, address, y + 100, PAPER, MUSTARD);
  const r = 590; // a little too big for the picture
  record(c, vinyl, { cy: end + 70 + r, r, color: 'lal', when: Date.now(), title: who, line: 'collects songs' });
  return canvas;
}

/** Breaks text into lines of a width in the current font, keeping the sender's own line breaks. */
function wrap(c, text, width) {
  const lines = [];
  for (const part of text.split('\n')) {
    let line = '';
    for (const word of part.split(' ')) {
      if (line && c.measureText(`${line} ${word}`).width > width) { lines.push(line); line = ''; }
      line = line ? `${line} ${word}` : word;
      while (c.measureText(line).width > width) { // one endless word
        let n = Array.from(line);
        while (n.length > 1 && c.measureText(n.join('')).width > width) n = n.slice(0, -1);
        if (n.join('') === line) break;
        lines.push(n.join(''));
        line = line.slice(n.join('').length);
      }
    }
    lines.push(line);
  }
  return lines;
}

/** One song somebody left, with its story, on the paper it came in on. */
export async function drawSong({ song, address }) {
  const { title, artist, story } = song;
  const { canvas, c, vinyl } = await start(INK, `${address} ${title} ${artist} ${story}… Someone left this in my box. Leave me a song here`);
  const x = LEFT + 66;
  const width = WIDE - 66 - 54;
  const floor = 1550;           // the ticket ends here; Instagram's reply bar starts not far below
  const most = floor - TICKET - 36 - 496; // the tallest the paper may get

  let size = 104;
  let name;
  do { size -= 4; c.font = wood(size, 'condensed'); name = wrap(c, title, width); } while (size > 48 && name.length > (size > 72 ? 1 : 2));
  if (name.length > 3) { name = name.slice(0, 3); name[2] = `${name[2].replace(/.{2}$/u, '')}…`; }
  const head = 56 + name.length * size * 1.08 + (artist ? 62 : 0) + 34;

  let text = 50;
  let lines;
  let step;
  do { text -= 2; step = Math.round(text * 1.52); c.font = serif(text); lines = wrap(c, story, width); } while (text > 30 && head + lines.length * step + 60 > most);
  const room = Math.floor((most - head - 60) / step);
  if (lines.length > room) { // too long even in small type
    lines = lines.slice(0, room);
    while (!lines[lines.length - 1]) lines.pop();
    let last = lines[lines.length - 1];
    while (c.measureText(`${last}…`).width > width) last = last.slice(0, -1);
    lines[lines.length - 1] = `${last.replace(/[\s,.;:]+$/, '')}…`;
  }
  while (head + lines.length * step + 60 < 440) lines.push(''); // short notes keep some empty lines, and cover the record
  const tall = Math.ceil((head + lines.length * step + 60) / 36) * 36; // whole punch holes
  const top = Math.min(floor - TICKET - 36 - tall, 860);

  record(c, vinyl, { cy: top - 70, r: 500, color: song.color, when: song.createdAt, title: '', line: '' });

  c.save();
  c.shadowColor = 'rgb(0 0 0 / .4)';
  c.shadowBlur = 40;
  c.fillStyle = PAPER;
  c.beginPath();
  c.moveTo(LEFT + WIDE, top);
  c.lineTo(LEFT + WIDE, top + tall);
  c.lineTo(LEFT, top + tall);
  for (let at = top + tall - 18; at > top; at -= 36) c.arc(LEFT, at, 11, Math.PI / 2, -Math.PI / 2, true);
  c.lineTo(LEFT, top);
  c.fill();
  c.restore();

  c.textAlign = 'left';
  c.fillStyle = INK;
  let y = top + 56;
  c.font = wood(size, 'condensed');
  for (const line of name) { c.fillText(line, x, y + size * .78); y += size * 1.08; }
  if (artist) { c.font = serif(40); let by = artist; while (c.measureText(by).width > width) by = `${by.replace(/…$/, '').slice(0, -1)}…`; c.fillText(by, x, y + 34); y += 62; }
  y += 34;
  c.font = serif(text);
  for (const line of lines) {
    c.fillText(line, x, y + step * .68);
    y += step;
    c.fillStyle = '#a9bfb0';
    c.fillRect(x, Math.round(y), width, 2);
    c.fillStyle = INK;
  }
  const end = ticket(c, address, top + tall + 36, MUSTARD, INK);
  c.fillStyle = PAPER;
  c.font = serif(42);
  c.fillText('Someone left this in my box.', W / 2, end + 74);
  return canvas;
}
