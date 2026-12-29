# গানবাক্স

Ask people for a song and get the story behind it. Anyone can make a box, send its link around, and people drop in songs without giving a name. Only the box's owner can open it.

![The page people see: a record whose label prints the song as it is typed](docs/visitor.png)

| Address | What is there |
| --- | --- |
| `/` | Make a box: a name for its link and a key to open it |
| `/<name>` | Where people drop songs. The record's label prints the song as they type; on sending, it slides into its sleeve and falls into the box |
| `/<name>/box` | The owner's side: flip through the sleeves, pick a record (or let the box pick one blind), and it goes onto the turntable while its story opens beside it. It follows the YouTube player |

![The owner's side: a crate of sleeves, a turntable and the story](docs/owner.png)

## How it is built

| Part | What |
| --- | --- |
| Pages | Plain HTML, CSS and JavaScript modules, no framework |
| API | Vercel Functions in `api/` |
| Database | Postgres ([Neon](https://neon.com), connected through Vercel's Storage tab); [PGlite](https://pglite.dev) while developing and in the tests |
| Type | Anek Bangla and Tiro Bangla, self-hosted (SIL Open Font License) |

A song is stored as title, artist, link, story, label colour and time. Nothing about the sender is saved. Keys are stored only as salted hashes, so a lost key cannot be recovered. Each box signs its own sessions, and wrong keys are limited to 10 per address every 15 minutes.

## Run it

```sh
npm install
npm run dev     # http://localhost:3000, needs Node 22 or newer
npm test
```

## Deploy on Vercel

1. Import this repository in Vercel. `vercel.json` has the build settings.
2. In the project's Storage tab, create a Neon database and connect it. That sets `DATABASE_URL`; the tables are made on first use.
3. Redeploy.
