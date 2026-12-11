# VideoQue

A simple karaoke queue for a party. Search a YouTube karaoke song, add it to the queue, and play it on a TV or projector.

No login, no rooms, no database. The queue is saved in `localStorage`, so it stays after a page reload.

## Use the live site

Open **https://videoque-3217e.web.app**

Nothing to install. The queue belongs to that browser: another browser or another address starts with an empty queue.

## Run it on this Mac (one click)

Double-click `VideoQue.app`, or open `VideoQue.command`.

It finds a free port between 5599 and 5602, builds the app when the code changed, serves it on this Mac, and opens the browser. Keep the Terminal window open while the party runs. Close it to stop the app.

To make the clickable app again after you move the folder, run `./make-app.sh`.

## Develop

```bash
cd apps/web
npm install
npm run dev
```

Open http://localhost:5173.

## How to play

The first song in the queue plays in the player. Drag a song up or down to change the order. Press **Next song** when a song is done, and the next song plays by itself when a video ends. Use **Pop out** to move the player to a second window, then drag that window to the projector and press Fullscreen. Use only one window with sound.

## YouTube API key

Copy `apps/web/.env.example` to `apps/web/.env`, then set your key:

```bash
VITE_YOUTUBE_API_KEY=YOUR_KEY
```

The key is public in the built page. In Google Cloud, limit it to the YouTube Data API and add the sites that may use it as allowed referrers. One key allows about 90 to 100 searches a day. The local copy and the live site use the same daily limit.

## Deploy

The app is a static build, so Firebase Hosting serves it. `firebase.json` sends every address to the built page in `apps/web/dist`.

```bash
cd apps/web && npm run build
cd ../..
firebase deploy --only hosting --project videoque-3217e
```

## Old files

The app does not use `functions/`, `firestore.rules`, `firestore.indexes.json` or `start-local.sh`. You can delete them.
