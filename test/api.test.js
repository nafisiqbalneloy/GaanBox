'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { PGlite } = require('@electric-sql/pglite');
const db = require('../lib/db');
const boxes = require('../lib/boxes');
const admin = require('../lib/admin');
const bell = require('../lib/bell');
const crypto = require('node:crypto');
const oldBox = require('../lib/old-box');
const { cleanLink } = require('../lib/song');
const { forget } = require('../lib/http');
const { createServer } = require('../dev/server');

const KEY = 'khul-ja-simsim';
const song = (over = {}) => ({ title: 'আমি বাংলায় গান গাই', artist: 'Pratul', link: '', story: 'My father sang it.', color: 'neel', ...over });

async function withSite(fn) {
  const pg = new PGlite();
  db.use(async (text, params) => (await pg.query(text, params)).rows);
  oldBox.use(null);
  forget();
  const server = createServer();
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  /** One browser: keeps its cookies. */
  const browser = () => {
    const jar = {};
    const call = async (method, path, body) => {
      const res = await fetch(base + path, { method, redirect: 'manual', body: body && JSON.stringify(body),
        headers: { Cookie: Object.entries(jar).map(c => c.join('=')).join('; ') } });
      const set = res.headers.get('set-cookie');
      if (set) { const [name, value] = set.split(';')[0].split(/=(.*)/); jar[name] = value; }
      const text = await res.text();
      return { status: res.status, set, location: res.headers.get('location'), text, data: text.startsWith('{') ? JSON.parse(text) : null };
    };
    call.jar = jar;
    return call;
  };
  try { await fn(browser); } finally { server.close(); server.closeAllConnections(); await pg.close(); }
}
const makeBox = (call, name, password = KEY) => call('POST', '/api/box', { name, password });
const titles = async (call, name) => (await call('GET', `/api/songs?box=${name}`)).data.songs.map(s => s.title);

test('make a box, get songs, listen, keep and throw away', () => withSite(async browser => {
  const neloy = browser();
  const friend = browser();
  const made = await makeBox(neloy, ' Neloy ');
  assert.deepEqual([made.status, made.data.name], [200, 'neloy']);
  assert.match(made.set, /HttpOnly; SameSite=Lax/);

  assert.equal((await friend('POST', '/api/songs?box=neloy', song())).status, 200);
  assert.equal((await friend('POST', '/api/songs?box=NELOY', song({ title: 'Second', color: 'nonsense' }))).status, 200);
  assert.equal((await friend('POST', '/api/songs?box=nobody-here', song())).status, 404);
  for (const [method, body] of [['GET'], ['PATCH', { heard: true }], ['DELETE']]) {
    assert.equal((await friend(method, '/api/songs?box=neloy&id=x', body)).status, 401, method);
  }

  let { songs } = (await neloy('GET', '/api/songs?box=neloy')).data;
  assert.deepEqual(songs.map(s => [s.title, s.color, s.heard, s.kept]).sort(), [['Second', 'lal', false, false], ['আমি বাংলায় গান গাই', 'neel', false, false]]);
  assert.equal(typeof songs[0].createdAt, 'number');
  assert.equal((await neloy('PATCH', `/api/songs?box=neloy&id=${songs[0].id}`, { heard: true })).status, 200);
  assert.equal((await neloy('PATCH', `/api/songs?box=neloy&id=${songs[0].id}`, { kept: true })).status, 200);
  assert.equal((await neloy('DELETE', `/api/songs?box=neloy&id=${songs[1].id}`)).status, 200);
  assert.equal((await neloy('DELETE', `/api/songs?box=neloy&id=${songs[1].id}`)).status, 404);
  assert.equal((await neloy('DELETE', '/api/songs?box=neloy&id=not-an-id')).status, 404);
  ({ songs } = (await neloy('GET', '/api/songs?box=neloy')).data);
  assert.deepEqual(songs.map(s => [s.heard, s.kept]), [[true, true]]);
}));

test('one owner cannot reach into another box', () => withSite(async browser => {
  const a = browser();
  const b = browser();
  await makeBox(a, 'aaa');
  await makeBox(b, 'bbb', 'another-key');
  await a('POST', '/api/songs?box=aaa', song({ title: 'For A' }));
  const [{ id }] = (await a('GET', '/api/songs?box=aaa')).data.songs;

  assert.equal((await b('GET', '/api/songs?box=aaa')).status, 401);
  assert.equal((await b('DELETE', `/api/songs?box=bbb&id=${id}`)).status, 404, 'through their own box');
  assert.equal((await b('PATCH', `/api/songs?box=bbb&id=${id}`, { kept: true })).status, 404);
  b.jar.gb_aaa = b.jar.gb_bbb;
  assert.equal((await b('GET', '/api/songs?box=aaa')).status, 401, 'with a cookie copied to another name');
  assert.equal((await b('DELETE', '/api/box?box=aaa')).status, 401);
  assert.equal((await b('POST', '/api/key?box=aaa', { password: 'another-key' })).status, 401);
  assert.deepEqual(await titles(a, 'aaa'), ['For A']);
}));

test('names: taken, reserved and malformed', () => withSite(async browser => {
  const call = browser();
  assert.equal((await makeBox(call, 'neloy')).status, 200);
  assert.equal((await makeBox(browser(), 'NELOY', 'someone-else')).status, 409);
  for (const bad of ['api', 'baksho', 'example']) assert.equal((await makeBox(call, bad)).status, 409, bad);
  for (const bad of ['ab', '', '-abc', 'a'.repeat(25), 'নেলয়', '<b>', null]) assert.equal((await makeBox(call, bad)).status, 400, String(bad));
  assert.equal((await makeBox(browser(), 'short-key', 'short')).status, 400);
}));

test('locking, opening, and too many wrong keys', () => withSite(async browser => {
  const call = browser();
  await makeBox(call, 'neloy');
  assert.equal((await call('DELETE', '/api/key?box=neloy')).status, 200);
  assert.equal((await call('GET', '/api/songs?box=neloy')).status, 401);
  assert.equal((await call('POST', '/api/key?box=neloy', { password: KEY })).status, 200);
  assert.equal((await call('GET', '/api/songs?box=neloy')).status, 200);
  call.jar.gb_neloy = call.jar.gb_neloy.replace(/^\d/, '9');
  assert.equal((await call('GET', '/api/songs?box=neloy')).status, 401, 'a changed expiry breaks the signature');
  for (let i = 0; i < 9; i++) assert.equal((await call('POST', '/api/key?box=neloy', { password: 'nope' })).status, 401);
  assert.equal((await call('POST', '/api/key?box=neloy', { password: KEY })).status, 429);
  assert.equal((await call('POST', '/api/key?box=nobody', { password: KEY })).status, 404);
}));

test('deleting a box takes its songs, and frees the name for a fresh start', () => withSite(async browser => {
  const first = browser();
  await makeBox(first, 'neloy');
  await first('POST', '/api/songs?box=neloy', song());
  const cookie = first.jar.gb_neloy;
  assert.equal((await first('DELETE', '/api/box?box=neloy')).status, 200);
  assert.equal((await db.query('SELECT COUNT(*)::int AS n FROM songs'))[0].n, 0);
  const second = browser();
  await makeBox(second, 'neloy', 'a-new-owner');
  assert.deepEqual(await titles(second, 'neloy'), []);
  first.jar.gb_neloy = cookie;
  assert.equal((await first('GET', '/api/songs?box=neloy')).status, 401, 'the old owner is locked out');
}));

test('the first box moves in once, with its songs and its key', () => withSite(async browser => {
  const key = await boxes.newKey(KEY);
  let file = { key, songs: [{ id: crypto.randomUUID(), ...song({ story: 'It’s “quoted”\nand long' }), createdAt: 1798560000000, heard: true, kept: false }] };
  oldBox.use({ read: async () => structuredClone(file), write: async next => { file = next; } });
  const call = browser();
  const move = (password, name = 'neloy') => call('POST', '/api/box', { name, password, old: true });
  assert.equal((await move('wrong-key')).status, 401);
  assert.equal((await move(KEY)).status, 200);
  const { songs } = (await call('GET', '/api/songs?box=neloy')).data;
  assert.deepEqual(songs, file.songs);
  assert.equal((await move(KEY, 'again')).status, 409);
  assert.equal((await browser()('POST', '/api/key?box=neloy', { password: KEY })).status, 200);
}));

test('pages', () => withSite(async browser => {
  const call = browser();
  await makeBox(call, 'neloy-khan');
  const page = await call('GET', '/neloy-khan');
  assert.equal(page.status, 200);
  assert.match(page.text, /<meta property="og:title" content="Neloy Khan collects songs/);
  assert.doesNotMatch(page.text, /__[A-Z]+__/);
  assert.equal((await call('GET', '/neloy-khan/box')).status, 200);
  assert.deepEqual([(await call('GET', '/Neloy-Khan')).status, (await call('GET', '/Neloy-Khan')).location], [308, '/neloy-khan']);
  assert.equal((await call('GET', '/nobody')).status, 404);
  assert.match((await call('GET', '/example')).text, /data-box="example"/);
  assert.equal((await call('GET', '/')).status, 200);
}));

test('says what is missing, ignores bots, refuses junk, limits floods', () => withSite(async browser => {
  const call = browser();
  await makeBox(call, 'neloy');
  for (const bad of [{ title: ' ' }, { story: '' }, { link: 'javascript:alert(1)' }, { story: 'ক'.repeat(2001) }]) {
    const res = await call('POST', '/api/songs?box=neloy', song(bad));
    assert.equal(res.status, 400);
    assert.ok(res.data.error);
  }
  assert.equal((await call('POST', '/api/songs?box=neloy', song({ story: 'x'.repeat(30000) }))).status, 413);
  await call('POST', '/api/songs?box=neloy', song({ website: 'http://spam.example' }));
  assert.deepEqual(await titles(call, 'neloy'), []);
  for (let i = 0; i < 60; i++) assert.equal((await call('POST', '/api/songs?box=neloy', song())).status, 200);
  assert.equal((await call('POST', '/api/songs?box=neloy', song())).status, 429);
  await makeBox(call, 'mitu');
  assert.equal((await call('POST', '/api/songs?box=mitu', song())).status, 200); // other boxes stay open
}));

test('a whole class on one Wi-Fi can make boxes in the same hour', () => withSite(async browser => {
  for (let i = 0; i < 40; i++) {
    const res = await browser()('POST', '/api/box', { name: `student${i}`, password: KEY });
    assert.equal(res.status, 200);
  }
}));

test('nothing that identifies the sender is stored, and keys only as hashes', () => withSite(async browser => {
  const call = browser();
  await makeBox(call, 'neloy');
  await call('POST', '/api/songs?box=neloy', song({ name: 'Rahim', ip: '1.2.3.4' }));
  await call('POST', '/api/key?box=neloy', { password: KEY });
  const [row] = await db.query('SELECT * FROM songs');
  assert.deepEqual(Object.keys(row).sort(), ['artist', 'box', 'color', 'created_at', 'heard', 'id', 'kept', 'link', 'story', 'title']);
  const rest = JSON.stringify([await db.query('SELECT name, salt, hash, secret FROM boxes'), await db.query('SELECT key FROM tries')]);
  assert.doesNotMatch(rest, /khul-ja-simsim|127\.0\.0\.1/);
}));

test('links', async () => {
  const { tidy } = require('../api/link');
  assert.equal(tidy('Rick Astley - Never Gonna Give You Up (Official Video) (4K Remaster)'), 'Rick Astley - Never Gonna Give You Up');
  assert.equal(tidy('(Official Video)'), '(Official Video)');
  assert.equal(tidy('Ami Banglay (Live at Dhaka)'), 'Ami Banglay (Live at Dhaka)');
  assert.equal(cleanLink('youtu.be/dQw4w9WgXcQ'), 'https://youtu.be/dQw4w9WgXcQ');
  assert.equal(cleanLink(''), '');
  assert.equal(cleanLink('data:text/html,x'), null);
  const { embedFor } = await import('../public/js/links.mjs');
  assert.deepEqual(embedFor('https://www.youtube.com/watch?v=dQw4w9WgXcQ&list=abc'), { kind: 'youtube', id: 'dQw4w9WgXcQ' });
  assert.deepEqual(embedFor('https://youtube.com/shorts/dQw4w9WgXcQ?si=1'), { kind: 'youtube', id: 'dQw4w9WgXcQ' });
  assert.deepEqual(embedFor('https://open.spotify.com/intl-de/track/4uLU6hMCjMI75M1A2tKUQC?si=1'), { kind: 'spotify', id: 'track/4uLU6hMCjMI75M1A2tKUQC' });
  assert.equal(embedFor('https://example.com/song.mp3'), null);
});

test('the admin sets a key once, sees counts but no stories, and can delete a box', () => withSite(async browser => {
  const code = 'one-time-code';
  admin.use({ hash: crypto.createHash('sha256').update(code).digest('hex'), until: Date.now() + 60_000 });
  const [me, other, neloy] = [browser(), browser(), browser()];
  const ADMIN = 'shob-baksho-dekhi';
  await makeBox(neloy, 'neloy');
  await makeBox(neloy, 'empty');
  await other('POST', '/api/songs?box=neloy', song({ title: 'Hidden title', story: 'Hidden story' }));

  assert.match((await me('GET', '/admin')).text, /js\/admin\.mjs/);
  assert.equal((await makeBox(other, 'admin')).status, 409);
  assert.equal((await me('GET', '/api/admin')).status, 401);
  assert.equal((await me('POST', '/api/admin', { password: ADMIN })).status, 403);
  assert.equal((await me('POST', '/api/admin', { password: ADMIN, setup: 'guess' })).status, 403);
  assert.equal((await me('POST', '/api/admin', { password: '7-chars', setup: code })).status, 400);
  assert.equal((await me('POST', '/api/admin', { password: ADMIN, setup: code })).status, 200);
  assert.equal((await other('POST', '/api/admin', { password: 'somebody-else-1', setup: code })).status, 403);
  assert.equal((await other('POST', '/api/admin', { password: 'somebody-else-1' })).status, 401);
  assert.equal((await neloy('GET', '/api/admin')).status, 401);
  assert.equal((await neloy('DELETE', '/api/admin?box=neloy')).status, 401);

  const seen = await me('GET', '/api/admin');
  assert.deepEqual([seen.data.boxes, seen.data.songs, seen.data.active], [2, 1, 1]);
  assert.deepEqual(seen.data.list.map(b => [b.name, b.songs, b.lastSongAt > 0]).sort(), [['empty', 0, false], ['neloy', 1, true]]);
  assert.ok(seen.data.bytes > 0);
  assert.doesNotMatch(seen.text, /Hidden|hash|salt|secret/);

  assert.equal((await me('GET', '/api/songs?box=neloy')).status, 401); // the admin key opens no box
  assert.equal((await me('DELETE', '/api/admin?box=nobody-here')).status, 404);
  assert.equal((await me('DELETE', '/api/admin?box=neloy')).status, 200);
  assert.deepEqual((await me('GET', '/api/admin')).data.list.map(b => b.name), ['empty']);

  assert.equal((await me('DELETE', '/api/admin')).status, 200);
  assert.equal((await me('GET', '/api/admin')).status, 401);
  assert.equal((await me('POST', '/api/admin', { password: ADMIN })).status, 200);
  assert.equal((await me('GET', '/api/admin')).status, 200);
}));

test('the admin sees how many boxes and songs came each day, by their own midnight', () => withSite(async browser => {
  const code = 'one-time-code';
  admin.use({ hash: crypto.createHash('sha256').update(code).digest('hex'), until: Date.now() + 60_000 });
  const me = browser();
  await me('POST', '/api/admin', { password: 'shob-baksho-dekhi', setup: code });
  assert.deepEqual((await me('GET', '/api/admin')).data.days, []);

  for (const name of ['first', 'second', 'quiet']) await makeBox(me, name);
  for (const name of ['first', 'first', 'second']) await me('POST', `/api/songs?box=${name}`, song());
  const late = Date.UTC(2026, 0, 10, 20); // 2 in the morning of the 11th in Dhaka
  const tenth = Date.UTC(2026, 0, 10) / 864e5;
  await db.query("UPDATE boxes SET created_at = $1 WHERE name <> 'quiet'", [late]);
  await db.query("UPDATE songs SET created_at = $1 WHERE box = (SELECT id FROM boxes WHERE name = 'second')", [late]);

  const { data } = await me('GET', '/api/admin');
  assert.deepEqual(data.days, [{ day: tenth, boxes: 2, songs: 1 }, { day: data.today, boxes: 1, songs: 2 }]);
  assert.equal(data.active, 1); // 'second' last got a song long ago, 'quiet' never did
  assert.equal((await me('GET', '/api/admin?offset=360')).data.days[0].day, tenth + 1);
  assert.equal((await me('GET', '/api/admin?offset=nonsense')).data.days[0].day, tenth);
}));

/** A browser that asked to be told, and can read what is sent to it. */
function listener(host = 'fcm.googleapis.com') {
  const ecdh = crypto.createECDH('prime256v1');
  const p256dh = ecdh.generateKeys().toString('base64url');
  const auth = crypto.randomBytes(16).toString('base64url');
  const endpoint = `https://${host}/send/${crypto.randomUUID()}`;
  return { address: { endpoint, keys: { p256dh, auth } }, endpoint,
    read: body => JSON.parse(require('http_ece').decrypt(body, { version: 'aes128gcm', privateKey: ecdh, dh: p256dh, authSecret: auth })) };
}
/** Collects what would go to the push services. */
function catchPosts(status = () => 201) {
  const sent = [];
  bell.use(async (url, init) => { sent.push({ url, ...init }); return new Response(null, { status: status(url) }); });
  sent.wait = async n => {
    for (let i = 0; i < 100 && sent.length < n; i++) await new Promise(r => setTimeout(r, 20));
    await new Promise(r => setTimeout(r, 60)); // and nothing more
    assert.equal(sent.length, n);
  };
  return sent;
}

test('a song rings the owner’s phone, without saying what it is', () => withSite(async browser => {
  const sent = catchPosts();
  const [neloy, friend] = [browser(), browser()];
  await makeBox(neloy, 'neloy');
  const phone = listener();
  const { key } = (await neloy('GET', '/api/bell?box=neloy')).data;
  assert.equal(Buffer.from(key, 'base64url').length, 65);
  assert.equal((await neloy('GET', '/api/bell?box=neloy')).data.key, key, 'the key stays the same');
  for (let i = 0; i < 2; i++) assert.equal((await neloy('POST', '/api/bell?box=neloy', phone.address)).status, 200);

  assert.equal((await friend('POST', '/api/songs?box=neloy', song({ title: 'Secret title', story: 'Secret story' }))).status, 200);
  await sent.wait(1);
  assert.equal(sent[0].url, phone.endpoint);
  assert.deepEqual(phone.read(sent[0].body), { box: 'neloy', body: 'Someone dropped a song in your box.', quiet: false });

  // Signed with the site's own key, for this push service only.
  const [, token, k] = sent[0].headers.Authorization.match(/^vapid t=(.+), k=(.+)$/);
  assert.equal(k, key);
  const [head, claims, signature] = token.split('.');
  const raw = Buffer.from(key, 'base64url');
  const jwk = { kty: 'EC', crv: 'P-256', x: raw.subarray(1, 33).toString('base64url'), y: raw.subarray(33).toString('base64url') };
  assert.ok(crypto.verify('sha256', Buffer.from(`${head}.${claims}`), { key: crypto.createPublicKey({ key: jwk, format: 'jwk' }), dsaEncoding: 'ieee-p1363' }, Buffer.from(signature, 'base64url')));
  assert.equal(JSON.parse(Buffer.from(claims, 'base64url')).aud, 'https://fcm.googleapis.com');

  // A second one soon after makes no sound; after a while it does again.
  await friend('POST', '/api/songs?box=neloy', song());
  await sent.wait(2);
  assert.deepEqual(phone.read(sent[1].body), { box: 'neloy', body: 'Someone dropped a song. 2 are waiting to be played.', quiet: true });
  await db.query('UPDATE bells SET rang_at = rang_at - 600001');
  await friend('POST', '/api/songs?box=neloy', song());
  await sent.wait(3);
  assert.equal(phone.read(sent[2].body).quiet, false);

  assert.equal((await neloy('DELETE', '/api/bell?box=neloy', { endpoint: phone.endpoint })).status, 200);
  await friend('POST', '/api/songs?box=neloy', song());
  await sent.wait(3);
}));

test('only the owner can listen, and only through a real push service', () => withSite(async browser => {
  const sent = catchPosts();
  const [neloy, mitu] = [browser(), browser()];
  await makeBox(neloy, 'neloy');
  await makeBox(mitu, 'mitu');
  for (const [method, body] of [['GET'], ['POST', listener().address], ['DELETE', { endpoint: 'x' }]]) {
    assert.equal((await mitu(method, '/api/bell?box=neloy', body)).status, 401, method);
  }
  const good = listener().address;
  for (const endpoint of ['http://fcm.googleapis.com/a', 'https://localhost/a', 'https://169.254.169.254/', 'https://fcm.googleapis.com.evil.example/a', 'https://evil.example/push.apple.com',
    'https://fcm.googleapis.com:8443/a', 'https://evilpush.apple.com/a', 'nonsense', null]) {
    assert.equal((await neloy('POST', '/api/bell?box=neloy', { ...good, endpoint })).status, 400, String(endpoint));
  }
  assert.equal((await neloy('POST', '/api/bell?box=neloy', { endpoint: good.endpoint })).status, 400, 'without keys');
  for (const host of ['web.push.apple.com', 'updates.push.services.mozilla.com', 'wns2-sg2p.notify.windows.com']) {
    assert.equal((await neloy('POST', '/api/bell?box=neloy', listener(host).address)).status, 200, host);
  }
  await mitu('POST', '/api/songs?box=mitu', song());
  await sent.wait(0);
  await mitu('POST', '/api/songs?box=neloy', song());
  await sent.wait(3);
}));

test('dead addresses are forgotten, a failing service loses no song, and a deleted box is silent', () => withSite(async browser => {
  const neloy = browser();
  await makeBox(neloy, 'neloy');
  const [gone, flaky] = [listener(), listener()];
  const sent = catchPosts(url => { if (url === gone.endpoint) return 410; throw new Error('no answer'); });
  for (const p of [gone, flaky]) await neloy('POST', '/api/bell?box=neloy', p.address);
  assert.equal((await neloy('POST', '/api/songs?box=neloy', song())).status, 200);
  await sent.wait(2);
  assert.deepEqual((await db.query('SELECT endpoint FROM bells')).map(b => b.endpoint), [flaky.endpoint]);
  for (let i = 0; i < 12; i++) await neloy('POST', '/api/bell?box=neloy', listener().address);
  assert.equal((await db.query('SELECT COUNT(*)::int AS n FROM bells'))[0].n, 10);
  await neloy('DELETE', '/api/box?box=neloy');
  assert.equal((await db.query('SELECT COUNT(*)::int AS n FROM bells'))[0].n, 0);
}));

test('on a Home Screen, the icon opens the box it was added from', () => withSite(async browser => {
  const start = async q => (await browser()('GET', `/api/manifest${q}`)).data.start_url;
  assert.equal(await start('?name=neloy-khan'), '/neloy-khan/box');
  for (const q of ['', '?name=example', '?name=//evil.example', '?name=%3Cb%3E']) assert.equal(await start(q), '/', q);
}));
