'use strict';

// The whole box is one private JSON file: { key, songs, month, writes }.
//   On Vercel: a file in Vercel Blob. Locally: data/box.json. In tests: memory.
// Every change is written only if nobody else has written since it was read; otherwise it is redone.

const crypto = require('node:crypto');
const { Refuse } = require('./refuse');

const EMPTY = { key: null, songs: [], month: '', writes: 0 };

/* Vercel's free plan includes 2,000 Blob writes a month, and going over locks the store for 30 days.
 * People can use this many; the rest is kept for the owner. */
const MONTHLY_DROPS = 1500;
const MONTHLY_WRITES = 1900;

class Conflict extends Error {}

function blobFile(env) {
  const { get, put, BlobPreconditionFailedError } = require('@vercel/blob');
  const pathname = `${env.VERCEL_ENV || 'production'}/box.json`; // previews never touch the real box
  return {
    async read() {
      const found = await get(pathname, { access: 'private', useCache: false });
      if (!found) return { text: null, tag: null };
      return { text: await new Response(found.stream).text(), tag: found.blob.etag };
    },
    async write(text, tag) {
      try {
        await put(pathname, text, { access: 'private', contentType: 'application/json', addRandomSuffix: false,
          ...(tag ? { allowOverwrite: true, ifMatch: tag } : {}) });
      } catch (err) {
        if (err instanceof BlobPreconditionFailedError || /already exists/i.test(err.message)) throw new Conflict();
        throw err;
      }
    },
  };
}

function localFile(file) {
  const fs = require('node:fs');
  let memory = null;
  const load = () => (file ? (fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : null) : memory);
  const tagOf = text => text && crypto.createHash('sha1').update(text).digest('hex');
  return {
    async read() { const text = load(); return { text, tag: tagOf(text) }; },
    async write(text, tag) {
      if (tagOf(load()) !== tag) throw new Conflict();
      if (!file) { memory = text; return; }
      fs.mkdirSync(require('node:path').dirname(file), { recursive: true });
      fs.writeFileSync(file, text);
    },
  };
}

let store = null;
function open(env = process.env) {
  if (!store) {
    const blob = env.BLOB_STORE_ID || env.BLOB_READ_WRITE_TOKEN;
    if (!blob && env.VERCEL) throw Object.assign(new Error('No Blob store is connected to this project'), { status: 503 });
    store = blob ? blobFile(env) : localFile(env.BOX_FILE);
  }
  return store;
}

async function load() {
  const { text, tag } = await open().read();
  return { box: { ...structuredClone(EMPTY), ...(text ? JSON.parse(text) : {}) }, tag };
}

const read = async () => (await load()).box;

/** Changes the box: `change(box)` edits it in place and may return a value or throw to leave it as it was. */
async function update(change, { drop = false } = {}) {
  for (let attempt = 0; attempt < 8; attempt += 1) {
    const { box, tag } = await load();
    const month = new Date().toISOString().slice(0, 7);
    if (box.month !== month) Object.assign(box, { month, writes: 0 });
    if (box.writes >= (drop ? MONTHLY_DROPS : MONTHLY_WRITES)) {
      throw new Refuse(503, 'The box has had all it can take this month. Try again next month.');
    }
    const result = change(box);
    box.writes += 1;
    try {
      await open().write(JSON.stringify(box), tag);
      return result;
    } catch (err) {
      if (!(err instanceof Conflict)) throw err;
      await new Promise(r => setTimeout(r, 40 + Math.random() * 160 * (attempt + 1)));
    }
  }
  throw new Refuse(503, 'A lot of people are at the box right now. Try again in a moment.');
}

module.exports = { read, update, MONTHLY_DROPS, use(next) { store = next; }, localFile };
