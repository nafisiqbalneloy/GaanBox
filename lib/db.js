'use strict';

// Postgres. query(text, params) -> rows. Neon on Vercel; the local server and the tests plug in PGlite.

const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS boxes (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    name TEXT NOT NULL UNIQUE,
    salt TEXT NOT NULL,
    hash TEXT NOT NULL,
    secret TEXT NOT NULL,
    created_at BIGINT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS songs (
    id UUID PRIMARY KEY,
    box BIGINT NOT NULL REFERENCES boxes(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    artist TEXT NOT NULL,
    link TEXT NOT NULL,
    story TEXT NOT NULL,
    color TEXT NOT NULL,
    created_at BIGINT NOT NULL,
    heard BOOLEAN NOT NULL DEFAULT FALSE,
    kept BOOLEAN NOT NULL DEFAULT FALSE
  )`,
  'CREATE INDEX IF NOT EXISTS songs_box_idx ON songs(box, created_at DESC)',
  // The site's one admin.
  'CREATE TABLE IF NOT EXISTS admin (id INTEGER PRIMARY KEY CHECK (id = 1), salt TEXT NOT NULL, hash TEXT NOT NULL, secret TEXT NOT NULL, created_at BIGINT NOT NULL)',
  // The browsers to tell when a song lands, by the address their push service gave them.
  `CREATE TABLE IF NOT EXISTS bells (
    box BIGINT NOT NULL REFERENCES boxes(id) ON DELETE CASCADE,
    endpoint TEXT NOT NULL,
    p256dh TEXT NOT NULL,
    auth TEXT NOT NULL,
    created_at BIGINT NOT NULL,
    rang_at BIGINT NOT NULL DEFAULT 0,
    PRIMARY KEY (box, endpoint)
  )`,
  'CREATE TABLE IF NOT EXISTS push_key (id INTEGER PRIMARY KEY CHECK (id = 1), public TEXT NOT NULL, private TEXT NOT NULL)',
  // Wrong keys per box and address. The address is only kept as a keyed hash, for fifteen minutes.
  'CREATE TABLE IF NOT EXISTS tries (key TEXT PRIMARY KEY, n INTEGER NOT NULL, expires BIGINT NOT NULL)',
];

let run = null;
function connect(env = process.env) {
  if (!run) {
    if (!env.DATABASE_URL) throw Object.assign(new Error('DATABASE_URL is not set'), { status: 503 });
    const sql = require('@neondatabase/serverless').neon(env.DATABASE_URL);
    run = (text, params) => sql.query(text, params);
  }
  return run;
}

async function query(text, params = []) {
  try {
    return await connect()(text, params);
  } catch (err) {
    if (err.code !== '42P01') throw err; // the tables do not exist yet: make them, once, and go on
    for (const ddl of SCHEMA) await run(ddl, []).catch(e => { if (!/already exists|duplicate key/i.test(e.message)) throw e; });
    return run(text, params);
  }
}

module.exports = { query, use(next) { run = next; } };
