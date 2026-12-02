# Security policy

## Reporting a vulnerability

Please do not open a public issue for security problems. Use GitHub's private vulnerability reporting (the "Report a vulnerability" button under the Security tab) or message the maintainer, @nafisiqbalneloy. You will get a reply within a few days.

## What is already in place

- Passwords are hashed with scrypt and per-user salts.
- Login cookies are signed (HMAC) and set `HttpOnly` and `SameSite=Lax`.
- Rate limits on sign-up/login, sharing songs, and likes/reports/deletes.
- Request bodies are capped at 10 KB, field lengths are limited and pagination values are clamped.
- A strict Content-Security-Policy, `nosniff` and no-referrer headers.
- All database access uses prepared statements.

## Known limitations

- Likes and reports are counted per `X-Client-Id`, which the browser chooses. Someone who sends different ids can inflate likes, or hide a song with three reports, within the rate limit.
- Rate limits are kept in memory, so they reset on restart and are not shared between instances.
- Logging out clears the cookie, but a copied session token stays valid until it expires (7 days).

## For deployers

Set a long random `SESSION_SECRET` in production (see `docs/DEPLOYMENT.md`) serve the app over HTTPS, and set `TRUST_PROXY=1` if it runs behind a reverse proxy.
