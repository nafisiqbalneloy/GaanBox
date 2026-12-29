'use strict';

// Runs the whole API against a stand-in for Turso's HTTP API (backed by node:sqlite), so the
// remote driver is exercised without an account or a network.
const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const { DatabaseSync } = require('node:sqlite');
const { createServer } = require('../server/index');
const { Store } = require('../server/store');

function fakeTurso(db) {
  const cell = v => v === null ? { type: 'null' }
    : typeof v === 'number' ? { type: 'integer', value: String(v) } : { type: 'text', value: v };
  return http.createServer((req, res) => {
    let body = '';
    req.on('data', c => { body += c; });
    req.on('end', () => {
      if (req.url !== '/v2/pipeline' || req.headers.authorization !== 'Bearer secret') return res.writeHead(401).end();
      const { stmt } = JSON.parse(body).requests[0];
      let result;
      try {
        const args = stmt.args.map(a => a.type === 'null' ? null : a.type === 'integer' ? Number(a.value) : a.value);
        const prepared = db.prepare(stmt.sql);
        const cols = prepared.columns().map(c => ({ name: c.name }));
        const rows = cols.length ? prepared.all(...args) : [];
        const changes = cols.length ? 0 : Number(prepared.run(...args).changes);
        result = { type: 'ok', response: { type: 'execute', result: { cols,
          rows: rows.map(r => cols.map(c => cell(r[c.name]))), affected_row_count: changes } } };
      } catch (err) {
        result = { type: 'error', error: { message: err.message } };
      }
      res.end(JSON.stringify({ results: [result] }));
    });
  });
}

const listen = s => new Promise(r => s.listen(0, '127.0.0.1', () => r(`http://127.0.0.1:${s.address().port}`)));

test('accounts, songs, likes, comments and deletion work on a Turso database', async () => {
  const raw = new DatabaseSync(':memory:');
  const turso = fakeTurso(raw);
  const store = new Store(null, { turso: { url: await listen(turso), token: 'secret' } });
  await store.ready;
  const app = createServer({ store });
  const base = await listen(app);
  let cookie = '';
  const call = async (path, method = 'GET', body) => {
    const res = await fetch(base + path, { method, body: body && JSON.stringify(body),
      headers: { 'Content-Type': 'application/json', 'X-Client-Id': 'c1', Cookie: cookie } });
    cookie = res.headers.get('set-cookie')?.split(';')[0] || cookie;
    return { status: res.status, data: await res.json() };
  };
  try {
    assert.equal((await call('/api/auth/signup', 'POST', { username: 'neloy', password: 'password123' })).status, 201);
    assert.equal((await call('/api/auth/signup', 'POST', { username: 'NELOY', password: 'password123' })).status, 409);
    const { data: { song } } = await call('/api/songs', 'POST',
      { name: 'গান', artist: 'A', link: 'https://youtu.be/dQw4w9WgXcQ', story: 'S' });
    assert.equal(song.profile, 'neloy');
    assert.equal((await call(`/api/songs/${song.id}/like`, 'POST')).data.likes, 1);
    assert.equal((await call(`/api/songs/${song.id}/comments`, 'POST', { body: 'nice' })).status, 201);
    const mine = (await call('/api/songs?user=Neloy')).data;
    assert.deepEqual([mine.total, mine.hearts, mine.items[0].likedByMe], [1, 1, true]);
    assert.equal((await call('/api/songs?user=nobody')).data.total, 0);
    assert.equal((await call(`/api/songs/${song.id}`, 'DELETE')).status, 200);
    for (const table of ['songs', 'likes', 'comments']) {
      assert.equal(raw.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get().n, 0, table);
    }
  } finally {
    for (const s of [app, turso]) { s.close(); s.closeAllConnections(); }
  }
});
