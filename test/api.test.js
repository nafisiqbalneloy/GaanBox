'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const box = require('../lib/box');
const key = require('../lib/key');
const { forget } = require('../lib/http');
const { cleanLink } = require('../lib/song');
const { createServer } = require('../dev/server');

const song = (over = {}) => ({ title: 'আমি বাংলায় গান গাই', artist: 'প্রতুল মুখোপাধ্যায়', link: '', story: 'বাবা গাইতেন।', color: 'neel', ...over });
const listen = s => new Promise(r => s.listen(0, '127.0.0.1', () => r(`http://127.0.0.1:${s.address().port}`)));

async function withBox(fn) {
  box.use(box.localFile());
  key.forget();
  forget();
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
const unlock = call => call('POST', '/api/key', { password: 'khul-ja-simsim' });
const claim = call => call('POST', '/api/key', { password: 'khul-ja-simsim', first: true });

async function wholeStory(call, jar) {
  await claim(call);
  jar.cookie = '';
  assert.equal((await call('POST', '/api/songs', song())).status, 200);
  assert.equal((await call('POST', '/api/songs', song({ title: 'দ্বিতীয়', color: 'nonsense' }))).status, 200);
  for (const [method, path] of [['GET', '/api/songs'], ['PATCH', '/api/songs?id=x'], ['DELETE', '/api/songs?id=x']]) {
    assert.equal((await call(method, path, method === 'PATCH' ? { heard: true } : undefined)).status, 401, method);
  }
  assert.equal((await call('POST', '/api/key', { password: 'wrong' })).status, 401);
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

test('two people dropping songs at the same moment both get in', () => withBox(async call => {
  await Promise.all(Array.from({ length: 6 }, (_, i) => call('POST', '/api/songs', song({ title: `Song ${i}` }))));
  assert.equal((await box.read()).songs.length, 6);
}));

test('drops stop before the free plan runs out, the owner can go on', () => withBox(async call => {
  await box.update(b => { b.writes = box.MONTHLY_DROPS; });
  assert.equal((await call('POST', '/api/songs', song())).status, 503);
  assert.equal((await claim(call)).status, 200);
  await box.update(b => { b.month = '2020-01'; });
  await box.update(b => { b.month = '2020-01'; });
  assert.equal((await call('POST', '/api/songs', song())).status, 200, 'a new month starts afresh');
}));

test('the first key wins and is stored only as a hash', () => withBox(async call => {
  assert.equal((await call('GET', '/api/key')).data.set, false);
  assert.equal((await call('POST', '/api/key', { password: 'short', first: true })).status, 400);
  assert.equal((await claim(call)).status, 200);
  assert.equal((await call('GET', '/api/key')).data.set, true);
  assert.equal((await call('POST', '/api/key', { password: 'someone-else', first: true })).status, 409);
  assert.equal((await call('POST', '/api/key', { password: 'someone-else' })).status, 401);
  assert.doesNotMatch(JSON.stringify(await box.read()), /khul-ja-simsim/);
}));

test('says what is missing, ignores bots, refuses junk', () => withBox(async (call, base) => {
  for (const bad of [{ title: ' ' }, { story: '' }, { link: 'javascript:alert(1)' }, { story: 'ক'.repeat(2001) }]) {
    const res = await call('POST', '/api/songs', song(bad));
    assert.equal(res.status, 400, JSON.stringify(bad).slice(0, 40));
    assert.ok(res.data.error);
  }
  assert.equal((await fetch(`${base}/api/songs`, { method: 'POST', body: '{oops' })).status, 400);
  assert.equal((await fetch(`${base}/api/songs`, { method: 'POST', body: 'x'.repeat(30000) })).status, 413);
  await call('POST', '/api/songs', song({ website: 'http://spam.example' }));
  await claim(call);
  assert.equal((await call('GET', '/api/songs')).data.songs.length, 0);
}));

test('guessing the key and flooding the box are limited', () => withBox(async call => {
  await claim(call);
  for (let i = 0; i < 9; i++) assert.equal((await call('POST', '/api/key', { password: 'x' })).status, 401);
  assert.equal((await unlock(call)).status, 429);
  for (let i = 0; i < 30; i++) assert.equal((await call('POST', '/api/songs', song())).status, 200);
  assert.equal((await call('POST', '/api/songs', song())).status, 429);
}));

test('nothing that identifies the sender is stored', () => withBox(async call => {
  await call('POST', '/api/songs', song({ name: 'Rahim', ip: '1.2.3.4' }));
  const [saved] = (await box.read()).songs;
  assert.deepEqual(Object.keys(saved).sort(), ['artist', 'color', 'createdAt', 'heard', 'id', 'kept', 'link', 'story', 'title']);
}));

test('a change made by another server instance is not overwritten', async () => {
  const file = box.localFile();
  let meddled = false;
  box.use({ read: () => file.read(), async write(text, tag) {
    if (!meddled) {
      meddled = true;
      await file.write(JSON.stringify({ songs: [{ id: 'theirs' }] }), tag);
    }
    return file.write(text, tag);
  } });
  await box.update(b => { b.songs.push({ id: 'ours' }); });
  assert.deepEqual((await box.read()).songs.map(s => s.id), ['theirs', 'ours']);
  assert.equal(box.strong('W/"abc"'), '"abc"');
});

test('links', async () => {
  const { tidy } = require('../api/link');
  assert.equal(tidy('Rick Astley - Never Gonna Give You Up (Official Video) (4K Remaster)'), 'Rick Astley - Never Gonna Give You Up');
  assert.equal(tidy('(Official Video)'), '(Official Video)');
  assert.equal(tidy('Ami Banglay (Live at Dhaka)'), 'Ami Banglay (Live at Dhaka)');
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
