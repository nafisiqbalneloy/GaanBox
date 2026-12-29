'use strict';

// One small async interface over two databases:
//   Turso (on Vercel)  through its HTTP API, so there is nothing to install
//   node:sqlite        a local file while developing, memory in tests
// all(sql, args) -> rows, get(sql, args) -> row | null, run(sql, args) -> { changes }

const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS songs (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    artist TEXT NOT NULL,
    link TEXT NOT NULL,
    story TEXT NOT NULL,
    color TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    heard INTEGER NOT NULL DEFAULT 0,
    kept INTEGER NOT NULL DEFAULT 0
  )`,
  'CREATE INDEX IF NOT EXISTS songs_created_idx ON songs(created_at)',
  // Request counters for rate limiting. Never linked to a song; rows are deleted when they expire.
  'CREATE TABLE IF NOT EXISTS throttle (key TEXT PRIMARY KEY, n INTEGER NOT NULL, expires INTEGER NOT NULL)',
];

function localDriver(file) {
  const { DatabaseSync } = require('node:sqlite'); // not loaded on Vercel
  if (file !== ':memory:') require('node:fs').mkdirSync(require('node:path').dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  return {
    async all(sql, args = []) { return db.prepare(sql).all(...args); },
    async get(sql, args = []) { return db.prepare(sql).get(...args) || null; },
    async run(sql, args = []) { return { changes: Number(db.prepare(sql).run(...args).changes) }; },
  };
}

const encode = v => {
  if (v === null || v === undefined) return { type: 'null' };
  if (typeof v === 'number') {
    return Number.isInteger(v) ? { type: 'integer', value: String(v) } : { type: 'float', value: v };
  }
  return { type: 'text', value: String(v) };
};

const decode = cell => {
  if (!cell || cell.type === 'null') return null;
  return cell.type === 'integer' || cell.type === 'float' ? Number(cell.value) : cell.value;
};

function tursoDriver({ url, token, timeoutMs = 10_000 }) {
  // Turso shows libsql:// URLs; the HTTP API lives on https:// of the same host.
  const endpoint = `${url.replace(/^libsql:/, 'https:').replace(/\/+$/, '')}/v2/pipeline`;

  async function execute(sql, args = []) {
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ requests: [{ type: 'execute', stmt: { sql, args: args.map(encode) } }, { type: 'close' }] }),
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!res.ok) throw new Error(`Database request failed (${res.status})`);
    const first = (await res.json()).results?.[0];
    if (first?.type !== 'ok') throw new Error(`Database error: ${first?.error?.message || 'unknown'}`);
    const { cols, rows, affected_row_count: changes } = first.response.result;
    return {
      changes: Number(changes) || 0,
      rows: rows.map(row => Object.fromEntries(cols.map((c, i) => [c.name, decode(row[i])]))),
    };
  }

  return {
    async all(sql, args) { return (await execute(sql, args)).rows; },
    async get(sql, args) { return (await execute(sql, args)).rows[0] || null; },
    async run(sql, args) { return { changes: (await execute(sql, args)).changes }; },
  };
}

let opening = null;

/** The database, opened and set up once per server instance. */
function open(env = process.env) {
  if (!opening) {
    opening = (async () => {
      const { TURSO_DATABASE_URL: url, TURSO_AUTH_TOKEN: token } = env;
      if (!(url && token) && env.VERCEL) {
        throw Object.assign(new Error('TURSO_DATABASE_URL and TURSO_AUTH_TOKEN are not set'), { status: 503 });
      }
      const db = url && token ? tursoDriver({ url, token }) : localDriver(env.DATA_FILE || ':memory:');
      for (const ddl of SCHEMA) await db.run(ddl);
      return db;
    })();
    opening.catch(() => { opening = null; }); // try again on the next request
  }
  return opening;
}

module.exports = { open, reset() { opening = null; } };
