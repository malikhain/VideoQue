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

Friends scan a QR code and add songs from their phone. This is optional and off until you set it up. When it is off, the app shows no QR button and runs fully on this computer.

The shared queue uses **Supabase Realtime**.

### Setup, once

1. Make a free project at https://supabase.com.
2. Open **SQL Editor**, paste all of `supabase/schema.sql`, and run it. This makes the two tables, the rules and the realtime feed.
3. Open **Project Settings → API keys** and copy the project URL and the **anon public** key.
4. Put them in `apps/web/.env`:

```bash
VITE_SUPABASE_URL=https://YOUR-PROJECT.supabase.co
VITE_SUPABASE_ANON_KEY=YOUR-ANON-KEY
```

5. Run `npm run build` again, or restart `npm run dev`.

Do not put the `service_role` key in the app. The anon key is public by design, and the rules in `schema.sql` protect the data.

### At the party

Press **Scan to add songs** in the header. The QR code opens the phone page. Friends type a name if they want, search, and press **Add to queue**. The song shows up in your queue in about a second, without a reload.

**New session** in the QR window closes the old code and makes a new one. Phones on the old code see "This karaoke session is no longer active".

### What guests can and cannot do

Guests can search and add songs. They cannot skip, remove, reorder or control playback, and they only see the queue of the session in their QR code. A song can be added only once per session. The database allows at most 30 requests per session per minute.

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
firebase deploy --only hosting --project videoque-3217e
```

The phone page is the same site with `?add=<session>`, so it works on any static host.

## Old files

The app does not use `functions/`, `firestore.rules`, `firestore.indexes.json` or `start-local.sh`. You can delete them.
