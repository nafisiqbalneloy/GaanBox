# Deployment guide

GaanBox has no npm dependencies, so all it needs is Node 22 or newer.

## Settings

| Variable | Default | What it does |
| --- | --- | --- |
| `PORT` | `3000` | Port the server listens on |
| `DATA_FILE` | `data/gaanbox.db` | SQLite database file |
| `SESSION_SECRET` | random per start | Signs login cookies. Set a long random value in production, otherwise everyone is logged out on each restart |
| `PUBLIC_URL` | from the request | Public address used in social-share tags, e.g. `https://gaanbox.example.com` |
| `TURSO_DATABASE_URL`, `TURSO_AUTH_TOKEN` | unset | Use a hosted Turso database instead of the local file (set both) |
| `TRUST_PROXY` | off | Set to `1` only behind a reverse proxy, so rate limits apply per visitor (see below) |

## Free hosting: Render + Turso

Render's free web service loses local files whenever it restarts or sleeps, so the data lives in a free [Turso](https://turso.tech) database instead.

1. In Turso, create a database and copy its URL (`libsql://…`) and an access token.
2. In Render choose **New > Blueprint** and pick this repository (it reads `render.yaml`).
3. When asked, paste `TURSO_DATABASE_URL` and `TURSO_AUTH_TOKEN`.

A free service sleeps after 15 minutes without visitors, so the first visit after that takes about a minute.

## Run directly

```sh
SESSION_SECRET="$(openssl rand -hex 32)" PORT=8080 node server/index.js
```

## Run with Docker

```sh
docker build -t gaanbox .
docker run -d -p 3000:3000 -v gaanbox-data:/data \
  -e SESSION_SECRET="$(openssl rand -hex 32)" gaanbox
```

The `gaanbox-data` volume keeps songs and accounts across container restarts.

## Behind HTTPS

Put the app behind a reverse proxy such as Caddy or nginx that terminates HTTPS and forwards to the port above, and set `PUBLIC_URL` to the public address.

Also set `TRUST_PROXY=1`. Without it every visitor appears to come from the proxy's address and shares one rate limit. The proxy must append the client address to `X-Forwarded-For` (Caddy does by default; in nginx use `proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;`). Do not set it when the app is reachable directly, because clients could then forge the header. With several proxies in a chain, only the address seen by the nearest one is used.

## Backups

Copy the SQLite file (`DATA_FILE`) while the app is stopped, or use `sqlite3 gaanbox.db ".backup backup.db"`.
