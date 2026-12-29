# গানবাক্স

An anonymous box for songs. You share the link; people drop in a song and the story behind it, as many as they like, without a name or an account. Only you can open the box.

![The page people see: a record whose label prints the song as it is typed](docs/visitor.png)

**For the person giving a song (`/`)**: the record's label prints the title and singer as they type. On sending, the record slides into its sleeve and drops into the box. Pasting a YouTube or Spotify link fills in the title.

**For the owner (`/baksho`)**: flip through the sleeves, pick one (or let the box pick one blind), and the record goes onto the turntable while its story opens beside it. The record stops when the player is paused, and the needle moves inward as the song plays. Keep the ones you love, throw out the ones you don't.

![The owner's side: a crate of sleeves, a turntable and the story](docs/owner.png)

## How it is built

| Part | What |
| --- | --- |
| Pages | Plain HTML, CSS and JavaScript modules, no framework and no npm packages |
| API | Vercel Functions in `api/` |
| Database | [Turso](https://turso.tech) (hosted SQLite) over its HTTP API; a local SQLite file while developing |
| Type | Anek Bangla and Tiro Bangla, self-hosted (SIL Open Font License) |

A song is stored as title, artist, link, story, label colour and time. Nothing about the sender is saved with it. To limit floods, a keyed hash of the address is counted in a separate table for up to an hour.

## Run it

```sh
npm run dev     # http://localhost:3000, needs Node 22.5 or newer
npm test
```

The local key is `gaanbaksho` unless `BOX_PASSWORD` is set.

## Deploy on Vercel

1. Import this repository in Vercel. `vercel.json` has the build settings.
2. Set these environment variables:

| Variable | Value |
| --- | --- |
| `TURSO_DATABASE_URL` | the database's `libsql://…` address |
| `TURSO_AUTH_TOKEN` | a token for that database |
| `BOX_PASSWORD` | the key to your box, at least 8 characters; make it long |

3. Deploy (or redeploy, if the variables were added later). The tables are created on first use.
