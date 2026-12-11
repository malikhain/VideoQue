# VideoQue

A simple karaoke queue for a party. Search a YouTube karaoke song, add it to the queue, and play it on a TV or projector.

Your party. Your songs. Your turn.

No login, no rooms, no database needed. The queue is saved in `localStorage`, so it stays after a page reload. Phone requests are optional.

![VideoQue host page](screenshots/desktop-1440.png)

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

The first song in the queue plays in the player. The list under it is **Up next**.

- Drag a song, or use the up and down arrows, to change the order.
- Press **Next song** when a song is done. The next song also starts by itself when a video ends.
- **Fullscreen** fills the screen. **Pop out** moves the player to a second window, so you can drag it to the projector.
- Keep one window with sound. Do not play the popout and the main page at the same time.

Some karaoke videos play on YouTube but not inside other websites. YouTube blocks them, even when its own search says they can be embedded. The app checks each result and keeps the songs that play here. The blocked ones are listed under **Plays on YouTube only**, with a link. If a blocked song reaches the player, the player says so and offers **Next song**.

## Phone requests (QR code)

Friends scan a QR code and add songs from their phone. The shared queue uses **Firebase Firestore**, so it works on the live site with no other service.

### Setup, once

1. In the Firebase console of project `videoque-3217e`, open **Firestore Database** and make a database. Choose a region near you.
2. Put the four web app values in `apps/web/.env`:

```bash
VITE_FIREBASE_API_KEY=...
VITE_FIREBASE_AUTH_DOMAIN=videoque-3217e.firebaseapp.com
VITE_FIREBASE_PROJECT_ID=videoque-3217e
VITE_FIREBASE_APP_ID=...
```

3. Send the rules and the site:

```bash
firebase deploy --only firestore:rules,hosting --project videoque-3217e
```

When the four values are empty, the app runs only on this computer and shows no QR button.

### At the party

Press **Scan to add songs** in the header. The QR code opens the phone page. Friends type a name if they want, search, and press **Add to queue**. The song shows up in your queue in about a second, without a reload.

**New session** in the QR window closes the old code and makes a new one. Phones on the old code see "This karaoke session is no longer active".

### What guests can and cannot do

Guests can search and add songs. They cannot skip, remove, reorder or control playback, and they only see the queue of the session in their QR code. A song can be added only once per session.

Anyone who has the QR link can add songs to that session, so share the code only with your guests. The session id is a long random string, and the rules in `firestore.rules` check every write.

## YouTube API key

Copy `apps/web/.env.example` to `apps/web/.env`, then set your key:

```bash
VITE_YOUTUBE_API_KEY=YOUR_KEY
```

The key is public in the built page. In Google Cloud, limit it to the YouTube Data API and add the sites that may use it as allowed referrers. One key allows about 90 to 100 searches a day. The local copy and the live site use the same daily limit.

## Design

Neon Karaoke Lounge: dark screen, cyan for actions, gold for playback and queue numbers, magenta for phone requests. Space Grotesk for headings, Plus Jakarta Sans for text. The logo is in `apps/web/public/logo.webp`.

Screenshots are in `screenshots/`.

## Deploy

The app is a static build, so Firebase Hosting serves it. `firebase.json` sends every address to the built page in `apps/web/dist`.

```bash
cd apps/web && npm run build
cd ../..
firebase deploy --only firestore:rules,hosting --project videoque-3217e
```

The phone page is the same site with `?add=<session>`, so it works on any static host.

## Old files

The app does not use `functions/`, `firestore.indexes.json` or `start-local.sh`. You can delete them. `firestore.rules` is used by the phone requests.
