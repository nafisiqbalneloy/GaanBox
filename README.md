# 🎶 GaanBox

A small web app where people share their favourite songs **along with the story behind them**. Add a song, an artist, a YouTube or Spotify link and a few lines about why it matters, then browse, search and play your collection.

![HTML](https://img.shields.io/badge/HTML5-E34F26?logo=html5&logoColor=white)
![CSS](https://img.shields.io/badge/CSS3-1572B6?logo=css3&logoColor=white)
![JavaScript](https://img.shields.io/badge/JavaScript-F7DF1E?logo=javascript&logoColor=black)

## 📸 Screenshots

| Community feed with the Song of the day (light theme) | Mobile layout (dark theme) |
|---|---|
| <img src="docs/screenshots/community-light.png" alt="Community tab in the light theme: a Song of the day card above the search box and the list of shared songs" width="520"> | <img src="docs/screenshots/mobile-dark.png" alt="GaanBox on a phone in the dark theme, showing the tabs and the Add a song form" width="220"> |

<img src="docs/screenshots/collection-dark.png" alt="My collection in the dark theme: search, sort, favorites and playlist controls above two songs with their tags and stories" width="760">

The songs shown are made-up sample data.

## ✨ Features
- **Add songs** with name, artist, link, optional mood and tags, and the story behind them
- **Play in the page**: YouTube and Spotify links get an embedded player
- **Edit and delete** any entry
- **Playlists**: group songs from your collection into named playlists (up to 20), add or remove a song with the 📋 menu on its card, and filter the list by playlist
- **Covers and profiles**: YouTube songs show their thumbnail, and every account has a shareable profile page (`#u/username`)
- **Favourites**: mark songs with ♥ and filter to show only those
- **Search** across songs, artists, stories, moods and tags (type `#tag`, or click a tag, to filter by tag), and **sort** by newest, oldest, song or artist
- **Export / import** your collection as a JSON file (backup or move to another browser)
- Input validation, character counter, empty states and toast messages
- **Community**: share a song from your collection (with its tags) with everyone using the server, browse a shared feed, ♥ like, search, sort by newest or most loved, save a song to your own collection, report inappropriate songs, and remove your own shares
- **Comments**: open any community song to read and add comments, and delete your own (an account can also delete comments on its songs)
- **Accounts (optional)**: sign up / log in from the header. Songs you share while signed in are posted under your username and linked to your account, so you can remove them from any browser or device
- Your personal collection is saved in the browser with `localStorage`, so it survives refreshes. Songs saved by the first version are migrated automatically.
- Safe rendering: user text is never injected as HTML, and links must be `http(s)`
- **Light / dark theme**: follows your system setting, with a toggle in the header that remembers your choice
- Sticky tabs and shimmering skeleton cards while the community feed loads (animation respects `prefers-reduced-motion`)
- Responsive layout, no build step and no dependencies

## 🚀 Run it

**Personal collection only:** open `index.html` in a browser. Everything is stored in your browser.

**With the Community tab:** run the small Node.js server (Node 22.5+, **no dependencies to install**; storage uses the built-in `node:sqlite`):

```bash
npm start
# then visit http://localhost:3000
```

Options (environment variables): `PORT` (default `3000`), `TRUST_PROXY` (set to `1` only behind a reverse proxy), `SESSION_SECRET` (signs login cookies; set it to a long random string in production, otherwise sessions reset on each restart) and `DATA_FILE` (default `data/gaanbox.db`, a SQLite database). If a `songs.json` from an older version sits next to the database it is imported automatically on first start and left in place as a backup.

## 🧪 Tests

```bash
npm test
```

Covers validation, sharing/deleting, likes, search and pagination, reporting, rate limiting, oversized or invalid requests, and saving to disk. `test/helpers.test.js` unit-tests the front-end pure logic (URL validation, YouTube/Spotify embed URLs, search/sort/filter, song normalisation) by importing the ES modules from `src/` directly.

## 🔌 API

| Method & path | Purpose |
|---|---|
| `GET /api/songs?q=&sort=newest\|popular&page=&pageSize=&user=` | List shared songs (`q=#rock` searches tags only; send `X-Client-Id` to get `likedByMe`) |
| `POST /api/songs` | Share a song (optional `tags`: up to 5, 24 characters each, lowercased). Returns the song and a private `editToken` |
| `DELETE /api/songs/:id` | Remove a song, requires the `X-Edit-Token` header |
| `POST /api/songs/:id/like` | Toggle your like (requires `X-Client-Id`) |
| `POST /api/songs/:id/report` | Report a song. Hidden after 3 different reports |
| `POST /api/auth/signup` | Create an account (`{username, password}`), signs you in via an HttpOnly cookie |
| `POST /api/auth/login` | Sign in |
| `POST /api/auth/logout` | Sign out |
| `GET /api/auth/me` | Current user, or 401 |
| `GET /api/songs/of-the-day` | One visible shared song per UTC day, the same for everyone (404 when nothing is shared yet) |
| `GET /api/songs/:id/comments` | Comments on a song, oldest first (`ownedByMe` is true for your own comments) |
| `POST /api/songs/:id/comments` | Add a comment (`{body, author?}`, body up to 300 characters, requires `X-Client-Id`; signed-in users comment under their username) |
| `DELETE /api/songs/:id/comments/:commentId` | Remove a comment. Allowed for its writer (same `X-Client-Id` or account) and for the song's owner |
| `GET /api/health` | Health check |

How it stays safe: all input is validated and length-limited, only `http(s)` links are accepted, request bodies are capped at 10 KB, posting and liking are rate limited per IP, edit tokens and like/report identities are stored only as SHA-256 hashes, data is stored in SQLite (WAL mode, foreign keys, transactional import), only the page, stylesheet and the `src/*.js` modules are served, and a Content Security Policy is sent with every page.

Accounts are optional. Without one you own a shared song through a token kept in your browser (if you clear your browser data you can no longer remove it). Songs shared while signed in are linked to your account and can be removed by you from anywhere; the API then reports `ownedByMe` for your songs.

## ⚡ Performance
The server gzips text files (HTML, CSS, JavaScript, SVG, manifest) of 1 KB or more when the browser accepts it, and sends an `ETag` with every static file. Browsers revalidate on each visit and get an empty `304 Not Modified` for unchanged files.

## 📲 Install & offline
GaanBox is a PWA: use your browser's “Install app” / “Add to Home screen”. A service worker caches the app shell, so the page and **My collection** (stored in your browser) keep working offline. The Community tab needs a connection. API requests are never cached.

## 🔎 SEO & sharing
Pages ship Open Graph / Twitter card tags with a 1200x630 preview image (`icons/og-image.png`), a canonical link and `robots.txt` (the API is disallowed). Social tags need absolute URLs, so the server fills them in from the `PUBLIC_URL` environment variable (e.g. `PUBLIC_URL=https://gaanbox.example`), falling back to the request's `Host`. Unknown pages return a branded `404.html` with a real 404 status.

## 🗂️ Structure

```
├── index.html        # Page layout: tabs, form, toolbar, community feed
├── style.css         # Styling (design tokens, dark + light themes)
├── manifest.webmanifest # PWA manifest (installable app)
├── 404.html             # branded not-found page
├── robots.txt           # crawler rules
├── sw.js             # Service worker: offline app shell, never caches /api
├── icons/            # App icons (SVG + PNG, incl. maskable)
├── theme-init.js     # Applies the saved theme before first paint (no flash)
├── src/              # Front end as native ES modules (no build step)
│   ├── main.js       # Entry point: wires the modules together
│   ├── helpers.js    # Pure helpers (URL check, embeds, search/sort, normalize) + DOM builder
│   ├── collection.js # My collection: storage, rendering, import/export
│   ├── community.js  # Community tab: talks to the API
│   ├── feed.js       # Community paging state; ignores outdated replies
│   ├── account.js    # Sign up / log in dialog and header account bar
│   ├── comments.js   # Comment threads under community songs
│   ├── playlists.js  # Playlists in My collection (stored in the browser)
│   ├── theme.js      # Light/dark theme toggle
│   └── toast.js      # Toast messages
├── server/
│   ├── index.js      # HTTP server, routing, rate limiting, static files
│   ├── auth.js       # scrypt password hashing + signed session cookies
│   ├── static.js     # Static file responses: gzip, ETag / 304
│   ├── store.js      # SQLite storage (node:sqlite) + legacy JSON import
│   └── validate.js   # Input validation
├── test/                 # Node test runner: API, helpers, playlists, static files, accessibility, offline shell, doc links, feed paging
├── docs/                 # Deployment guide and README screenshots
└── package.json
```

## 🚀 Deploy and contribute
- Deployment guide (environment variables, Docker, HTTPS, backups): [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md)
- Want to help? See [CONTRIBUTING.md](CONTRIBUTING.md). Security issues: [SECURITY.md](SECURITY.md)
- CI runs the tests on every push and pull request

## 🔭 Ideas for next steps
- Deploy it (for example on Render or Railway) so the Community tab is public
