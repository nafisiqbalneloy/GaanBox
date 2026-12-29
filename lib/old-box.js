'use strict';

// Before everyone could have a box there was a single one, kept as a file in Vercel Blob.
// This lets its owner bring it along, once, with the key they already chose.

const { Refuse } = require('./refuse');

function blob(env = process.env) {
  if (!env.BLOB_STORE_ID && !env.BLOB_READ_WRITE_TOKEN) return null;
  const { get, put } = require('@vercel/blob');
  const pathname = `${env.VERCEL_ENV || 'production'}/box.json`;
  return {
    async read() {
      const found = await get(pathname, { access: 'private', useCache: false });
      return found && JSON.parse(await new Response(found.stream).text());
    },
    write: box => put(pathname, JSON.stringify(box), { access: 'private', contentType: 'application/json', addRandomSuffix: false, allowOverwrite: true }),
  };
}

let store;
const open = () => (store === undefined ? blob() : store);

async function read() {
  const box = await open()?.read();
  if (!box?.key) throw new Refuse(404, 'There’s no old box to move.');
  if (box.movedTo) throw new Refuse(409, `That box already moved to /${box.movedTo}.`);
  return box;
}

module.exports = { read, moved: (box, name) => open().write({ ...box, movedTo: name }), use(next) { store = next; } };
