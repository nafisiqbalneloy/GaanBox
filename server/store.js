'use strict';

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { DatabaseSync } = require('node:sqlite');

const sha256 = s => crypto.createHash('sha256').update(String(s)).digest('hex');
const REPORT_LIMIT = 3; // songs reported by this many different people are hidden
const MAX_PAGE = 1_000_000;

const SCHEMA = `
  CREATE TABLE IF NOT EXISTS songs (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    artist TEXT NOT NULL,
    link TEXT NOT NULL,
    story TEXT NOT NULL,
    mood TEXT NOT NULL DEFAULT '',
    author TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    token_hash TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS likes (
    song_id TEXT NOT NULL REFERENCES songs(id) ON DELETE CASCADE,
    client_hash TEXT NOT NULL,
    PRIMARY KEY (song_id, client_hash)
  );
  CREATE TABLE IF NOT EXISTS reports (
    song_id TEXT NOT NULL REFERENCES songs(id) ON DELETE CASCADE,
    client_hash TEXT NOT NULL,
    PRIMARY KEY (song_id, client_hash)
  );
  CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    username TEXT NOT NULL,
    password_hash TEXT NOT NULL,
    created_at INTEGER NOT NULL
  );
  CREATE UNIQUE INDEX IF NOT EXISTS users_username_idx ON users(username COLLATE NOCASE);
  CREATE INDEX IF NOT EXISTS songs_created_idx ON songs(created_at);
  CREATE TABLE IF NOT EXISTS comments (
    id TEXT PRIMARY KEY,
    song_id TEXT NOT NULL REFERENCES songs(id) ON DELETE CASCADE,
    author TEXT NOT NULL,
    body TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
    client_hash TEXT NOT NULL DEFAULT ''
  );
  CREATE INDEX IF NOT EXISTS comments_song_idx ON comments(song_id, created_at);
`;

// Visible = reported by fewer than REPORT_LIMIT different people.
const VISIBLE = `(SELECT COUNT(*) FROM reports r WHERE r.song_id = s.id) < ${REPORT_LIMIT}`;
const LIKES = '(SELECT COUNT(*) FROM likes l WHERE l.song_id = s.id)';

class Store {
  // file = null keeps everything in memory (used in tests).
  // legacyJson = path of an old songs.json to import once, when the database is empty.
  constructor(file = null, { legacyJson = null } = {}) {
    if (file && file !== ':memory:') fs.mkdirSync(path.dirname(file), { recursive: true });
    this.file = file;
    this.db = new DatabaseSync(file || ':memory:');
    this.db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');
    this.db.exec(SCHEMA);
    this._migrate();
    this.imported = 0;
    if (legacyJson) this.imported = this._importLegacy(legacyJson);
  }

  // Songs shared while signed in remember their owner (user_id); older rows stay token-only.
  _migrate() {
    const cols = this.db.prepare('PRAGMA table_info(songs)').all().map(c => c.name);
    if (!cols.includes('user_id')) this.db.exec('ALTER TABLE songs ADD COLUMN user_id TEXT REFERENCES users(id) ON DELETE SET NULL');
    this.db.exec('CREATE INDEX IF NOT EXISTS songs_user_idx ON songs(user_id)');
    // Tags are stored as one comma-separated string (tags never contain commas).
    if (!cols.includes('tags')) this.db.exec("ALTER TABLE songs ADD COLUMN tags TEXT NOT NULL DEFAULT ''");
  }

  _importLegacy(jsonFile) {
    if (!fs.existsSync(jsonFile)) return 0;
    if (this.db.prepare('SELECT COUNT(*) AS n FROM songs').get().n > 0) return 0;
    let songs;
    try {
      songs = JSON.parse(fs.readFileSync(jsonFile, 'utf8'));
    } catch (err) {
      throw new Error(`Could not read ${jsonFile}: ${err.message}`);
    }
    if (!Array.isArray(songs)) return 0;
    const insSong = this.db.prepare(`INSERT OR IGNORE INTO songs
      (id, name, artist, link, story, mood, author, created_at, token_hash) VALUES (?,?,?,?,?,?,?,?,?)`);
    const insLike = this.db.prepare('INSERT OR IGNORE INTO likes (song_id, client_hash) VALUES (?, ?)');
    const insReport = this.db.prepare('INSERT OR IGNORE INTO reports (song_id, client_hash) VALUES (?, ?)');
    let count = 0;
    this._tx(() => {
      for (const s of songs) {
        if (!s || !s.id || !s.name) continue;
        insSong.run(String(s.id), String(s.name), String(s.artist || ''), String(s.link || ''),
          String(s.story || ''), String(s.mood || ''), String(s.author || 'Anonymous'),
          Number(s.createdAt) || Date.now(), String(s.tokenHash || ''));
        for (const h of s.likes || []) insLike.run(String(s.id), String(h));
        for (const h of s.reports || []) insReport.run(String(s.id), String(h));
        count++;
      }
    });
    return count;
  }

  _tx(fn) {
    this.db.exec('BEGIN');
    try {
      const result = fn();
      this.db.exec('COMMIT');
      return result;
    } catch (err) {
      this.db.exec('ROLLBACK');
      throw err;
    }
  }

  _public(row, clientId, userId = '') {
    const likedByMe = clientId
      ? !!this.db.prepare('SELECT 1 FROM likes WHERE song_id = ? AND client_hash = ?').get(row.id, sha256(clientId))
      : false;
    return {
      id: row.id, name: row.name, artist: row.artist, link: row.link, story: row.story,
      mood: row.mood, tags: row.tags ? row.tags.split(',') : [], author: row.author, createdAt: row.created_at,
      likes: row.likes, likedByMe, ownedByMe: !!userId && row.user_id === userId,
    };
  }

  async create(fields, userId = null) {
    const editToken = crypto.randomBytes(16).toString('hex');
    const id = crypto.randomUUID();
    const createdAt = Date.now();
    const tags = fields.tags || [];
    this.db.prepare(`INSERT INTO songs (id, name, artist, link, story, mood, tags, author, created_at, token_hash, user_id)
      VALUES (?,?,?,?,?,?,?,?,?,?,?)`).run(id, fields.name, fields.artist, fields.link, fields.story,
      fields.mood || '', tags.join(','), fields.author, createdAt, sha256(editToken), userId);
    return {
      song: this._public({ id, ...fields, mood: fields.mood || '', tags: tags.join(','), created_at: createdAt, likes: 0, user_id: userId }, '', userId || ''),
      editToken,
    };
  }

  list({ q = '', sort = 'newest', page = 1, pageSize = 20, clientId = '', userId = '' } = {}) {
    const query = q.trim().toLowerCase();
    // Whole numbers only, with an upper bound: SQLite rejects fractional or huge LIMIT/OFFSET values.
    const size = Math.min(Math.max(Math.floor(Number(pageSize)) || 20, 1), 50);
    const current = Math.min(Math.max(Math.floor(Number(page)) || 1, 1), MAX_PAGE);

    const where = [VISIBLE];
    const params = [];
    if (query.startsWith('#')) {
      // "#rock" searches tags only (commas are the tag separator, so they cannot be part of a query).
      const tag = query.slice(1).replace(/,/g, '');
      if (tag) {
        where.push('instr(lower(s.tags), ?) > 0');
        params.push(tag);
      }
    } else if (query) {
      where.push('(' + ['name', 'artist', 'story', 'author', 'mood', 'tags']
        .map(f => `instr(lower(s.${f}), ?) > 0`).join(' OR ') + ')');
      params.push(...Array(6).fill(query));
    }
    const clause = where.join(' AND ');
    const order = sort === 'popular'
      ? `${LIKES} DESC, s.created_at DESC`
      : 's.created_at DESC';

    const total = this.db.prepare(`SELECT COUNT(*) AS n FROM songs s WHERE ${clause}`).get(...params).n;
    const rows = this.db.prepare(`SELECT s.*, ${LIKES} AS likes FROM songs s WHERE ${clause}
      ORDER BY ${order} LIMIT ? OFFSET ?`).all(...params, size, (current - 1) * size);
    return { items: rows.map(r => this._public(r, clientId, userId)), total, page: current, pageSize: size };
  }

  // One visible song per UTC day, the same for everyone. Ordering by id keeps the pick stable all day.
  songOfTheDay(date = new Date(), clientId = '', userId = '') {
    const rows = this.db.prepare(`SELECT s.*, ${LIKES} AS likes FROM songs s WHERE ${VISIBLE} ORDER BY s.id`).all();
    if (!rows.length) return null;
    const day = Math.floor(date.getTime() / 86_400_000);
    return this._public(rows[day % rows.length], clientId, userId);
  }

  _visibleRow(id) {
    return this.db.prepare(`SELECT s.*, ${LIKES} AS likes FROM songs s WHERE s.id = ? AND ${VISIBLE}`).get(id) || null;
  }

  get(id) {
    return this._visibleRow(id);
  }

  // Allowed with the song's edit token, or when signed in as the account that shared it.
  async remove(id, editToken, userId = '') {
    const row = this.db.prepare('SELECT token_hash, user_id FROM songs WHERE id = ?').get(id);
    if (!row) return 'not_found';
    const byOwner = !!userId && row.user_id === userId;
    if (!byOwner && (!editToken || sha256(editToken) !== row.token_hash)) return 'forbidden';
    this.db.prepare('DELETE FROM songs WHERE id = ?').run(id);
    return 'ok';
  }

  async toggleLike(id, clientId, userId = '') {
    if (!this._visibleRow(id)) return null;
    const h = sha256(clientId);
    const removed = this.db.prepare('DELETE FROM likes WHERE song_id = ? AND client_hash = ?').run(id, h);
    if (!removed.changes) this.db.prepare('INSERT INTO likes (song_id, client_hash) VALUES (?, ?)').run(id, h);
    return this._public(this._visibleRow(id), clientId, userId);
  }

  async report(id, clientId) {
    if (!this._visibleRow(id)) return false;
    this.db.prepare('INSERT OR IGNORE INTO reports (song_id, client_hash) VALUES (?, ?)').run(id, sha256(clientId));
    return true;
  }

  // Comments on visible songs, oldest first. A comment is "mine" when it was written from this
  // browser (client id) or by this account.
  _publicComment(row, clientId, userId) {
    const mine = (!!userId && row.user_id === userId) || (!!clientId && row.client_hash === sha256(clientId));
    return { id: row.id, songId: row.song_id, author: row.author, body: row.body, createdAt: row.created_at, ownedByMe: mine };
  }

  listComments(songId, { clientId = '', userId = '' } = {}) {
    if (!this._visibleRow(songId)) return null;
    const rows = this.db.prepare('SELECT * FROM comments WHERE song_id = ? ORDER BY created_at, rowid').all(songId);
    return { items: rows.map(r => this._publicComment(r, clientId, userId)), total: rows.length };
  }

  addComment(songId, { author, body }, clientId = '', userId = null) {
    if (!this._visibleRow(songId)) return null;
    const row = { id: crypto.randomUUID(), song_id: songId, author, body, created_at: Date.now(),
      user_id: userId, client_hash: clientId ? sha256(clientId) : '' };
    this.db.prepare(`INSERT INTO comments (id, song_id, author, body, created_at, user_id, client_hash)
      VALUES (?,?,?,?,?,?,?)`).run(row.id, row.song_id, row.author, row.body, row.created_at, row.user_id, row.client_hash);
    return this._publicComment(row, clientId, userId || '');
  }

  // Allowed for the comment's writer (same browser or account) or the owner of the song.
  removeComment(songId, commentId, clientId = '', userId = '') {
    const row = this.db.prepare(`SELECT c.*, s.user_id AS song_user_id, s.token_hash AS song_token
      FROM comments c JOIN songs s ON s.id = c.song_id WHERE c.id = ? AND c.song_id = ?`).get(commentId, songId);
    if (!row) return 'not_found';
    const writer = (!!userId && row.user_id === userId) || (!!clientId && row.client_hash === sha256(clientId));
    const songOwner = !!userId && row.song_user_id === userId;
    if (!writer && !songOwner) return 'forbidden';
    this.db.prepare('DELETE FROM comments WHERE id = ?').run(commentId);
    return 'ok';
  }

  // Returns the new user, or null when the username is taken (case-insensitive).
  createUser(username, passwordHash) {
    const user = { id: crypto.randomUUID(), username, createdAt: Date.now() };
    try {
      this.db.prepare('INSERT INTO users (id, username, password_hash, created_at) VALUES (?,?,?,?)')
        .run(user.id, username, passwordHash, user.createdAt);
    } catch (err) {
      if (/UNIQUE/i.test(err.message)) return null;
      throw err;
    }
    return user;
  }

  findUserByName(username) {
    return this.db.prepare('SELECT * FROM users WHERE username = ? COLLATE NOCASE').get(username) || null;
  }

  findUserById(id) {
    const r = this.db.prepare('SELECT id, username, created_at FROM users WHERE id = ?').get(id);
    return r ? { id: r.id, username: r.username, createdAt: r.created_at } : null;
  }

  close() {
    this.db.close();
  }
}

module.exports = { Store, REPORT_LIMIT };
