'use strict';

// Two interchangeable SQL drivers with the same async interface:
//   local  - built-in node:sqlite (a file, or memory in tests)
//   turso  - a hosted Turso database over its HTTP API (no npm packages needed)
// all(sql, args) -> rows, get(sql, args) -> row | null, run(sql, args) -> { changes }

function localDriver(db) {
  return {
    async all(sql, args = []) { return db.prepare(sql).all(...args); },
    async get(sql, args = []) { return db.prepare(sql).get(...args) || null; },
    async run(sql, args = []) { return { changes: Number(db.prepare(sql).run(...args).changes) }; },
    close() { db.close(); },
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
    close() {},
  };
}

module.exports = { localDriver, tursoDriver };
