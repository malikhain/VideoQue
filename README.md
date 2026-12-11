# VideoQue

VideoQue: a simple karaoke queue for a party. Search a YouTube karaoke song, add it to the queue, and play it.

Everything runs in the browser on one computer:
- The queue is saved in `localStorage`, so it survives a page reload.
- YouTube search uses the YouTube Data API key in `apps/web/.env`.
- No login, no rooms, no database.

## Run it

```bash
cd apps/web
npm install
npm run dev
```

Open http://localhost:5173.

The first song in the queue plays in the player. Press **Next song** when a song is done. Use **Fullscreen** to show the video on a TV.

## YouTube API key

`apps/web/.env` needs:

```bash
VITE_YOUTUBE_API_KEY=YOUR_KEY
```

The old `functions/`, `firebase.json` and `firestore.rules` are not used by this app anymore.
