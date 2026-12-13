import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createFeed } from '../src/feed.js';

// A fetchPage whose replies are released by hand, to control the order they arrive in.
function manualFetch() {
  const calls = [];
  const fetchPage = page => new Promise((resolve, reject) => calls.push({ page, resolve, reject }));
  return { calls, fetchPage };
}

const reply = (ids, total = ids.length) => ({ items: ids.map(id => ({ id })), total });
const ids = feed => feed.items.map(item => item.id);

test('loads pages one after another', async () => {
  const feed = createFeed(async page => reply([`p${page}`], 2));
  assert.equal(await feed.loadNext(), true);
  assert.equal(await feed.loadNext(), true);
  assert.deepEqual(ids(feed), ['p1', 'p2']);
  assert.equal(feed.total, 2);
});

test('a slow reply from before a reset is ignored, even when it arrives last', async () => {
  const { calls, fetchPage } = manualFetch();
  const feed = createFeed(fetchPage);
  const old = feed.loadNext();
  feed.reset();
  const fresh = feed.loadNext();
  assert.equal(calls.length, 2, 'the new search must not wait for the old one');

  calls[1].resolve(reply(['new']));
  assert.equal(await fresh, true);
  calls[0].resolve(reply(['old'], 9));
  assert.equal(await old, false);
  assert.deepEqual(ids(feed), ['new']);
  assert.equal(feed.total, 1);
});

test('an outdated reply does not unlock a request that is still running', async () => {
  const { calls, fetchPage } = manualFetch();
  const feed = createFeed(fetchPage);
  const old = feed.loadNext();
  feed.reset();
  const fresh = feed.loadNext();
  calls[0].reject(new Error('old request failed'));
  assert.equal(await old, false, 'outdated errors are swallowed');
  assert.equal(await feed.loadNext(), false, 'still loading');
  assert.equal(calls.length, 2);
  calls[1].resolve(reply(['new']));
  assert.equal(await fresh, true);
});

test('retrying after a failure asks for the same page again', async () => {
  const asked = [];
  let fail = false;
  const feed = createFeed(async page => {
    asked.push(page);
    if (fail) throw new Error('offline');
    return reply([`p${page}`], 3);
  });
  await feed.loadNext();
  fail = true;
  await assert.rejects(feed.loadNext(), /offline/);
  assert.deepEqual(ids(feed), ['p1']);
  fail = false;
  await feed.loadNext();
  assert.deepEqual(asked, [1, 2, 2]);
  assert.deepEqual(ids(feed), ['p1', 'p2']);
});

test('remove drops a song and lowers the total', async () => {
  const feed = createFeed(async () => reply(['a', 'b'], 5));
  await feed.loadNext();
  assert.equal(feed.remove('a'), true);
  assert.deepEqual(ids(feed), ['b']);
  assert.equal(feed.total, 4);
});
