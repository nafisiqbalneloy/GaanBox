// The record itself: building it, printing its label, and turning it like something with weight.

export const calm = matchMedia('(prefers-reduced-motion: reduce)');
export const day = t => new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }).format(t);

export function make(tag, className = '', text = '') {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
}

export function makeRecord({ small = false } = {}) {
  const node = make('div', `record${small ? ' small' : ''}`);
  const turn = make('div', 'record-turn');
  const label = make('div', 'label');
  const text = make('div', 'label-text');
  text.append(make('strong', 'label-title'), make('span', 'label-artist'));
  label.append(make('b', 'label-mark', 'গানবাক্স'), make('span', 'label-side label-speed', '45 RPM'),
    make('span', 'label-side label-date'), text, make('i', 'label-hole'));
  turn.append(label);
  node.append(turn, make('div', 'record-sheen'));
  return node;
}

/** Prints a song on the label, shrinking a long title until it fits on two lines. */
export function print(record, { title, artist, color, createdAt }) {
  record.dataset.color = color;
  const label = record.querySelector('.label');
  const name = label.querySelector('.label-title');
  label.classList.toggle('blank', !title);
  name.textContent = title || 'Your song';
  label.querySelector('.label-artist').textContent = artist || '';
  label.querySelector('.label-date').textContent = day(createdAt);
  const box = label.querySelector('.label-text');
  for (let size = 13; size >= 5; size -= 1) {
    name.style.setProperty('--fit', `${size}cqw`);
    const lines = name.offsetHeight / (parseFloat(getComputedStyle(name).fontSize) * 1.12);
    if (lines < 2.2 && box.scrollHeight <= box.clientHeight + 1 && (lines < 1.2 || size <= 10)) break;
  }
}

export function makeSleeve({ title, artist, color }) {
  const node = make('div', 'sleeve');
  node.dataset.color = color;
  node.append(make('span', 'sleeve-title', title), make('span', 'sleeve-artist', artist), make('span', 'sleeve-mark', 'গানবাক্স'));
  return node;
}

/** Turns a record. It takes time to get up to speed, coasts when let go, and can be moved by hand. */
export function turntable(record, { onHand } = {}) {
  const node = record.querySelector('.record-turn');
  let angle = 0;
  let speed = 0;       // degrees per second
  let wanted = 0;
  let upright = null;  // angle to settle at, so the label can be read
  let held = false;
  let last = 0;
  let frame = 0;

  const draw = () => { node.style.transform = `rotate(${angle}deg)`; };

  function step(now) {
    const dt = Math.min((now - last) / 1000, .05);
    last = now;
    frame = 0;
    if (!held) {
      if (upright !== null) {
        speed += (16 * (upright - angle) - 8 * speed) * dt; // critically damped spring
        angle += speed * dt;
        if (Math.abs(upright - angle) < .05 && Math.abs(speed) < .5) { angle = 0; speed = 0; upright = null; wanted = 0; return draw(); }
      } else {
        speed += (wanted - speed) * Math.min(1, dt * (wanted ? 1.6 : 2.4));
        angle += speed * dt;
        if (!wanted && Math.abs(speed) < .4) { speed = 0; return draw(); }
      }
      draw();
    }
    wake();
  }
  function wake() {
    if (!frame) frame = requestAnimationFrame(step);
  }
  function start() { if (!frame) last = performance.now(); wake(); }

  record.addEventListener('pointerdown', e => {
    if (calm.matches || e.button) return;
    const r = record.getBoundingClientRect();
    const at = p => Math.atan2(p.clientY - r.top - r.height / 2, p.clientX - r.left - r.width / 2) * 180 / Math.PI;
    let from = at(e);
    let t = e.timeStamp;
    let moved = 0;
    const move = p => {
      const now = at(p);
      const by = ((now - from + 540) % 360) - 180;
      if (!held) { held = true; upright = null; }
      from = now;
      moved += Math.abs(by);
      angle += by;
      speed = speed * .6 + .4 * Math.max(-900, Math.min(900, by / Math.max(.008, (p.timeStamp - t) / 1000)));
      t = p.timeStamp;
      draw();
    };
    const drop = () => {
      record.removeEventListener('pointermove', move);
      held = false;
      if (moved > 4) { start(); onHand?.(); }
    };
    record.setPointerCapture(e.pointerId);
    record.addEventListener('pointermove', move);
    record.addEventListener('pointerup', drop, { once: true });
    record.addEventListener('pointercancel', drop, { once: true });
  });

  return {
    spin(rpm = 20) { if (calm.matches) return; upright = null; wanted = rpm * 6; start(); },
    coast() { upright = null; wanted = 0; start(); },
    /** Comes to rest with the label upright. */
    rest() {
      if (calm.matches || (!speed && !(angle % 360))) { angle = 0; draw(); return; }
      if (upright === null) upright = Math.round((angle + speed * .5) / 360) * 360;
      start();
    },
    reset(to = 0) { angle = to; speed = 0; wanted = 0; upright = null; draw(); },
  };
}

/** Sets each headline line to the full measure, the way a poster printer would: long names go narrower, not just smaller. */
export function fillLines(within) {
  const measure = within.clientWidth;
  for (const line of within.querySelectorAll('.line')) {
    const tight = line.classList.contains('tight');
    for (const stretch of tight ? [75] : [125, 100, 75]) {
      line.style.fontStretch = `${stretch}%`;
      line.style.fontSize = '100px';
      const size = measure / line.offsetWidth * 100;
      line.style.fontSize = `${Math.min(size / measure * 100, 17) * .998}cqi`;
      if (size / measure > .105) break;
    }
  }
}

/** Boxes opened or made in this browser, so their owner finds the way back. */
export const mine = {
  all() { try { return JSON.parse(localStorage.getItem('boxes')) || []; } catch (_) { return []; } },
  add(name) { try { localStorage.setItem('boxes', JSON.stringify([...new Set([name, ...mine.all()])].slice(0, 5))); } catch (_) { /* no storage */ } },
  drop(name) { try { localStorage.setItem('boxes', JSON.stringify(mine.all().filter(n => n !== name))); } catch (_) { /* no storage */ } },
};

export const wait = ms => new Promise(r => setTimeout(r, calm.matches ? 0 : ms));

/** Animate and keep the end state; resolves when done. */
export function go(node, frames, duration, easing = 'cubic-bezier(.3,.7,.2,1)', delay = 0) {
  return node.animate(frames, { duration: calm.matches ? 1 : duration, easing, delay: calm.matches ? 0 : delay, fill: 'both' }).finished;
}
export const clear = (...nodes) => nodes.forEach(n => n.getAnimations().forEach(a => a.cancel()));

export async function ask(method, path, body) {
  let res;
  try {
    res = await fetch(path, { method, headers: body ? { 'Content-Type': 'application/json' } : {}, body: body && JSON.stringify(body) });
  } catch (_) { throw new Error("You seem to be offline. Try again in a moment."); }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(data.error || 'Something went wrong. Try again.'), { status: res.status });
  return data;
}
