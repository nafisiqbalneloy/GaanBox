'use strict';

// Tells the owner's phone that a song has landed, through the push service their browser uses.

const { query } = require('./db');
const { Refuse } = require('./refuse');

const DAY = 24 * 60 * 60 * 1000;
const QUIET_MS = 10 * 60 * 1000; // songs often come in a burst: the phone makes a sound for the first one only
const PER_BOX = 10;              // phones and computers that can listen to one box
const SUBJECT = `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL || 'gaanbaksho.vercel.app'}`; // who the push services can turn to

// The browser hands us an address to post to. Only the real push services are ever called.
const SERVICES = /^(fcm\.googleapis\.com|jmt17\.google\.com|updates\.push\.services\.mozilla\.com|([a-z0-9-]+\.)+push\.apple\.com|([a-z0-9-]+\.)+notify\.windows\.com)$/;

// An ES module, which Vercel's server refuses to require(). Loaded when needed, so nothing else depends on it.
const library = async () => { const m = await import('web-push'); return m.default || m; };

let post = (url, init) => fetch(url, init);

/** The site's own pair of keys, made the first time anybody asks. */
async function keys() {
  const read = async () => (await query('SELECT public, private FROM push_key WHERE id = 1'))[0];
  const have = await read();
  if (have) return have;
  const made = (await library()).generateVAPIDKeys();
  await query('INSERT INTO push_key (id, public, private) VALUES (1, $1, $2) ON CONFLICT (id) DO NOTHING', [made.publicKey, made.privateKey]);
  return read();
}

function readAddress(given) {
  const { endpoint, keys: k } = given && typeof given === 'object' ? given : {};
  let url = null;
  try { url = new URL(endpoint); } catch (_) { /* said below */ }
  const fine = url && url.protocol === 'https:' && !url.port && !url.username && SERVICES.test(url.hostname) && url.href.length <= 1000
    && /^[\w-]{87}=?$/.test(k?.p256dh) && /^[\w-]{22}={0,2}$/.test(k?.auth);
  if (!fine) throw new Refuse(400, 'This browser can’t get notifications from here.');
  return { endpoint: url.href, p256dh: k.p256dh, auth: k.auth };
}

async function add(box, given) {
  const { endpoint, p256dh, auth } = readAddress(given);
  await query(`INSERT INTO bells (box, endpoint, p256dh, auth, created_at) VALUES ($1, $2, $3, $4, $5)
    ON CONFLICT (box, endpoint) DO UPDATE SET p256dh = EXCLUDED.p256dh, auth = EXCLUDED.auth, created_at = EXCLUDED.created_at`,
  [box.id, endpoint, p256dh, auth, Date.now()]);
  await query(`DELETE FROM bells WHERE box = $1 AND endpoint NOT IN
    (SELECT endpoint FROM bells WHERE box = $1 ORDER BY created_at DESC LIMIT ${PER_BOX})`, [box.id]);
}

const remove = (box, endpoint) => query('DELETE FROM bells WHERE box = $1 AND endpoint = $2', [box.id, String(endpoint)]);

/** Rings every phone that listens to the box. Never throws: the song is already safe. */
async function ring(box) {
  try {
    const now = Date.now();
    const bells = await query('SELECT endpoint, p256dh, auth FROM bells WHERE box = $1', [box.id]);
    if (!bells.length) return;
    const loud = new Set((await query('UPDATE bells SET rang_at = $2 WHERE box = $1 AND rang_at < $3 RETURNING endpoint', [box.id, now, now - QUIET_MS])).map(b => b.endpoint));
    const [{ n }] = await query('SELECT COUNT(*) AS n FROM songs WHERE box = $1 AND NOT heard', [box.id]);
    const { public: publicKey, private: privateKey } = await keys();
    const webpush = await library();
    // No title and no story: anyone can read a locked screen.
    const body = Number(n) > 1 ? `Someone dropped a song. ${n} are waiting to be played.` : 'Someone dropped a song in your box.';
    await Promise.all(bells.map(async ({ endpoint, p256dh, auth }) => {
      try {
        const letter = webpush.generateRequestDetails({ endpoint, keys: { p256dh, auth } }, JSON.stringify({ box: box.name, body, quiet: !loud.has(endpoint) }), {
          vapidDetails: { subject: SUBJECT, publicKey, privateKey },
          TTL: 3 * DAY / 1000,
          topic: `box-${box.id}`, // a phone that was off gets the last one, not all of them
        });
        const res = await post(letter.endpoint, { method: 'POST', headers: letter.headers, body: letter.body, redirect: 'manual', signal: AbortSignal.timeout(8000) });
        if (res.status === 404 || res.status === 410) await remove(box, endpoint); // turned off on the phone
        else if (!res.ok) console.error(`Push refused with ${res.status} by ${new URL(endpoint).hostname}`);
      } catch (err) { console.error('Push failed', err.message); }
    }));
  } catch (err) { console.error(err); }
}

module.exports = { keys, add, remove, ring, use(next) { post = next; } };
