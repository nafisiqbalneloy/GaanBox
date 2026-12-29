'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const { DatabaseSync } = require('node:sqlite');
const db = require('../lib/db');
const { cleanLink } = require('../lib/song');
const { createServer } = require('../dev/server');

process.env.BOX_PASSWORD = 'khul-ja-simsim';
const song = (over = {}) => ({ title: 'আমি বাংলায় গান গাই', artist: 'প্রতুল মুখোপাধ্যায়', link: '', story: 'বাবা গাইতেন।', color: 'neel', ...over });
const listen = s => new Promise(r => s.listen(0, '127.0.0.1', () => r(`http://127.0.0.1:${s.address().port}`)));

async function withBox(fn) {
  db.reset();
  const server = createServer();
  const base = await listen(server);
  const jar = { cookie: '' };
  const call = async (method, path, body) => {
    const res = await fetch(base + path, { method, headers: { Cookie: jar.cookie }, body: body && JSON.stringify(body) });
    const set = res.headers.get('set-cookie');
    if (set) jar.cookie = set.split(';')[0];
    return { status: res.status, set, data: await res.json().catch(() => null) };
  };
  try { await fn(call, base, jar); } finally { server.close(); server.closeAllConnections(); }
}
const unlock = call => call('POST', '/api/chabi', { password: 'khul-ja-simsim' });

async function wholeStory(call, jar) {
  assert.equal((await call('POST', '/api/songs', song())).status, 200);
  assert.equal((await call('POST', '/api/songs', song({ title: 'দ্বিতীয়', color: 'nonsense' }))).status, 200);
  for (const [method, path] of [['GET', '/api/songs'], ['PATCH', '/api/songs?id=x'], ['DELETE', '/api/songs?id=x']]) {
    assert.equal((await call(method, path, method === 'PATCH' ? { heard: true } : undefined)).status, 401, method);
  }
  assert.equal((await call('POST', '/api/chabi', { password: 'wrong' })).status, 401);
  const opened = await unlock(call);
  assert.equal(opened.status, 200);
  assert.match(opened.set, /HttpOnly; SameSite=Lax/);

  let { songs } = (await call('GET', '/api/songs')).data;
  assert.deepEqual(songs.map(s => s.title), ['দ্বিতীয়', 'আমি বাংলায় গান গাই']);
  assert.equal(songs[0].color, 'lal');
  assert.deepEqual([songs[0].heard, songs[0].kept], [false, false]);
  assert.equal((await call('PATCH', `/api/songs?id=${songs[0].id}`, { heard: true, kept: true })).status, 200);
  assert.equal((await call('DELETE', `/api/songs?id=${songs[1].id}`)).status, 200);
  assert.equal((await call('DELETE', `/api/songs?id=${songs[1].id}`)).status, 404);
  ({ songs } = (await call('GET', '/api/songs')).data);
  assert.deepEqual(songs.map(s => [s.heard, s.kept]), [[true, true]]);

  jar.cookie = jar.cookie.replace(/=(\d)/, '=9');
  assert.equal((await call('GET', '/api/songs')).status, 401, 'a changed expiry breaks the signature');
}

test('drop songs in, open the box, listen, keep and throw away', () => withBox((call, _, jar) => wholeStory(call, jar)));

test('the same on a Turso database', async () => {
  const raw = new DatabaseSync(':memory:');
  const cell = v => (v === null ? { type: 'null' } : typeof v === 'number' ? { type: 'integer', value: String(v) } : { type: 'text', value: v });
  const turso = http.createServer(async (req, res) => {
    let body = '';
    for await (const c of req) body += c;
    if (req.headers.authorization !== 'Bearer t') { res.statusCode = 401; return res.end(); }
    const { stmt } = JSON.parse(body).requests[0];
    const st = raw.prepare(stmt.sql);
    const args = stmt.args.map(a => (a.type === 'integer' ? Number(a.value) : a.value ?? null));
    const cols = st.columns().map(c => ({ name: c.name }));
    const rows = cols.length ? st.all(...args) : [];
    const changes = cols.length ? 0 : Number(st.run(...args).changes);
    res.end(JSON.stringify({ results: [{ type: 'ok', response: { type: 'execute', result: {
      cols, rows: rows.map(r => cols.map(c => cell(r[c.name]))), affected_row_count: changes } } }] }));
  });
  process.env.TURSO_DATABASE_URL = await listen(turso);
  process.env.TURSO_AUTH_TOKEN = 't';
  try { await withBox((call, _, jar) => wholeStory(call, jar)); } finally {
    delete process.env.TURSO_DATABASE_URL;
    delete process.env.TURSO_AUTH_TOKEN;
    turso.close(); turso.closeAllConnections();
  }
});

test('says what is missing, ignores bots, refuses junk', () => withBox(async (call, base) => {
  for (const bad of [{ title: ' ' }, { story: '' }, { link: 'javascript:alert(1)' }, { story: 'ক'.repeat(2001) }]) {
    const res = await call('POST', '/api/songs', song(bad));
    assert.equal(res.status, 400, JSON.stringify(bad).slice(0, 40));
    assert.ok(res.data.error);
  }
  assert.equal((await fetch(`${base}/api/songs`, { method: 'POST', body: '{oops' })).status, 400);
  assert.equal((await fetch(`${base}/api/songs`, { method: 'POST', body: 'x'.repeat(30000) })).status, 413);
  await call('POST', '/api/songs', song({ website: 'http://spam.example' }));
  await unlock(call);
  assert.equal((await call('GET', '/api/songs')).data.songs.length, 0);
}));

test('guessing the key and flooding the box are limited', () => withBox(async call => {
  for (let i = 0; i < 10; i++) assert.equal((await call('POST', '/api/chabi', { password: 'x' })).status, 401);
  assert.equal((await unlock(call)).status, 429);
  for (let i = 0; i < 40; i++) assert.equal((await call('POST', '/api/songs', song())).status, 200);
  assert.equal((await call('POST', '/api/songs', song())).status, 429);
}));

test('nothing that identifies the sender is stored', () => withBox(async call => {
  await call('POST', '/api/songs', song({ name: 'Rahim', ip: '1.2.3.4' }));
  const store = await db.open();
  const [row] = await store.all('SELECT * FROM songs');
  assert.deepEqual(Object.keys(row).sort(), ['artist', 'color', 'created_at', 'heard', 'id', 'kept', 'link', 'story', 'title']);
  for (const { key } of await store.all('SELECT key FROM throttle')) assert.doesNotMatch(key, /127\.0\.0\.1/);
}));

test('links', async () => {
  assert.equal(cleanLink('youtu.be/dQw4w9WgXcQ'), 'https://youtu.be/dQw4w9WgXcQ');
  assert.equal(cleanLink(''), '');
  assert.equal(cleanLink('data:text/html,x'), null);
  assert.equal(cleanLink('গান'), null);
  const { embedFor } = await import('../public/js/links.mjs');
  assert.deepEqual(embedFor('https://www.youtube.com/watch?v=dQw4w9WgXcQ&list=abc'), { kind: 'youtube', id: 'dQw4w9WgXcQ' });
  assert.deepEqual(embedFor('https://music.youtube.com/watch?v=dQw4w9WgXcQ'), { kind: 'youtube', id: 'dQw4w9WgXcQ' });
  assert.deepEqual(embedFor('https://youtube.com/shorts/dQw4w9WgXcQ?si=1'), { kind: 'youtube', id: 'dQw4w9WgXcQ' });
  assert.deepEqual(embedFor('https://open.spotify.com/intl-de/track/4uLU6hMCjMI75M1A2tKUQC?si=1'), { kind: 'spotify', id: 'track/4uLU6hMCjMI75M1A2tKUQC' });
  assert.equal(embedFor('https://example.com/song.mp3'), null);
  assert.equal(embedFor(''), null);
});
