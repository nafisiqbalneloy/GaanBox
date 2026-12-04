'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');
const { createServer } = require('../server/index');
const { Store } = require('../server/store');
const { acceptsGzip, matchesEtag } = require('../server/static');

// http.get (unlike fetch) leaves the body compressed, so we can inspect what was sent.
async function withServer(fn) {
  const server = createServer({ store: new Store() });
  await new Promise(r => server.listen(0, r));
  const get = (url, headers = {}) => new Promise((resolve, reject) => {
    http.get({ port: server.address().port, path: url, headers }, res => {
      const chunks = [];
      res.on('data', c => chunks.push(c));
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks) }));
    }).on('error', reject);
  });
  try { await fn(get); } finally { server.close(); server.closeAllConnections?.(); }
}

const onDisk = file => fs.readFileSync(path.join(__dirname, '..', file));

test('Accept-Encoding and If-None-Match parsing', () => {
  assert.ok(acceptsGzip('gzip, deflate, br'));
  assert.ok(acceptsGzip('br, GZIP;q=0.5'));
  assert.equal(acceptsGzip('gzip;q=0'), false);
  assert.equal(acceptsGzip('br'), false);
  assert.equal(acceptsGzip(undefined), false);
  assert.ok(matchesEtag('"x", W/"abc"', 'W/"abc"'));
  assert.ok(matchesEtag('"abc"', 'W/"abc"'));
  assert.equal(matchesEtag('"other"', 'W/"abc"'), false);
});

test('text files are gzipped only when the client accepts it', async () => {
  await withServer(async get => {
    const zipped = await get('/style.css', { 'Accept-Encoding': 'gzip' });
    assert.equal(zipped.headers['content-encoding'], 'gzip');
    assert.equal(zipped.headers.vary, 'Accept-Encoding');
    assert.equal(Number(zipped.headers['content-length']), zipped.body.length);
    assert.deepEqual(zlib.gunzipSync(zipped.body), onDisk('style.css'));

    const plain = await get('/style.css');
    assert.equal(plain.headers['content-encoding'], undefined);
    assert.deepEqual(plain.body, onDisk('style.css'));

    const png = await get('/icons/icon-512.png', { 'Accept-Encoding': 'gzip' });
    assert.equal(png.headers['content-encoding'], undefined);
  });
});

test('unchanged files revalidate with an empty 304', async () => {
  await withServer(async get => {
    for (const url of ['/', '/src/main.js', '/sw.js', '/icons/icon-192.png']) {
      const first = await get(url);
      assert.equal(first.status, 200);
      assert.equal(first.headers['cache-control'], 'no-cache');
      const again = await get(url, { 'If-None-Match': first.headers.etag });
      assert.equal(again.status, 304, url);
      assert.equal(again.body.length, 0);
      assert.ok(again.headers['content-security-policy']);
    }
    assert.equal((await get('/style.css', { 'If-None-Match': '"stale"' })).status, 200);
  });
});

test('index.html ETag follows the origin written into it', async () => {
  await withServer(async get => {
    const a = await get('/', { Host: 'one.example' });
    const b = await get('/', { Host: 'two.example', 'If-None-Match': a.headers.etag });
    assert.equal(b.status, 200);
    assert.notEqual(a.headers.etag, b.headers.etag);
  });
});
