# গানবাক্স

An anonymous box for songs. You share the link; people drop in a song and the story behind it, as many as they like, without a name or an account. Only you can open the box.

![The page people see: a record whose label prints the song as it is typed](docs/visitor.png)

**For the person giving a song (`/`)**: the record's label prints the title and singer as they type. On sending, the record slides into its sleeve and drops into the box. Pasting a YouTube or Spotify link fills in the title.

**For the owner (`/baksho`)**: flip through the sleeves, pick one (or let the box pick one blind), and the record goes onto the turntable while its story opens beside it. The record stops when the player is paused, and the needle moves inward as the song plays. Keep the ones you love, throw out the ones you don't.

![The owner's side: a crate of sleeves, a turntable and the story](docs/owner.png)

## How it is built

| Part | What |
| --- | --- |
| Pages | Plain HTML, CSS and JavaScript modules, no framework |
| API | Vercel Functions in `api/` |
| Storage | One private JSON file in Vercel Blob, read and written only by the API; a local file while developing |
| Type | Anek Bangla and Tiro Bangla, self-hosted (SIL Open Font License) |

Changes to the box are conditional writes: if two people drop a song at once, the second write is redone on top of the first. Vercel's free plan includes 2,000 Blob writes a month and locks the store for 30 days beyond that, so the API stops taking songs at 1,500 and leaves the rest to the owner.

A song is stored as title, artist, link, story, label colour and time. Nothing about the sender is saved.

## Run it

```sh
npm install
npm run dev     # http://localhost:3000, needs Node 22 or newer
npm test
```

## Deploy on Vercel

1. Import this repository in Vercel. `vercel.json` has the build settings.
2. In the project's Storage tab, create a **Blob** store with **private** access and connect it. There are no other settings.
3. Open `/baksho` and choose a key **before sharing the link**: whoever sets the first key owns the box. Only a salted hash of it is stored, so it cannot be recovered. To start over with a new key, set `"key"` to `null` in `production/box.json`.
