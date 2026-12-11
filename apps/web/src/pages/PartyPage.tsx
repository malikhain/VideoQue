import { useEffect, useRef, useState } from 'react';
import HostPlayer from '../components/HostPlayer';
import { useQueue } from '../hooks/useQueue';
import { findPlayableVideos } from '../lib/embedCheck';
import { formatDuration, searchVideos, type VideoResult } from '../lib/youtube';

const POPOUT_KEY = 'videoke.popout';
const POPOUT_MAX_AGE_MS = 15000;

// The popup player writes the current time every 2 seconds while it is open.
function isPopupPlayerAlive() {
  const raw = localStorage.getItem(POPOUT_KEY);
  if (!raw) return false;
  const time = Number(raw);
  return Number.isFinite(time) && Date.now() - time < POPOUT_MAX_AGE_MS;
}

export default function PartyPage() {
  const { current, upNext, add, remove, moveTo, next, clear } = useQueue();
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const draggingRef = useRef<string | null>(null);
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<VideoResult[]>([]);
  const [searching, setSearching] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const playerWindowRef = useRef<Window | null>(null);
  // The popup window keeps this flag fresh, so a reload of this page does not start a second player.
  const [isPoppedOut, setIsPoppedOut] = useState(isPopupPlayerAlive);

  // Bring the video back to this page when the popup window closes.
  useEffect(() => {
    if (!isPoppedOut) return;
    const timer = setInterval(() => {
      const win = playerWindowRef.current;
      if (win?.closed) playerWindowRef.current = null;
      const popupClosed = win?.closed || !isPopupPlayerAlive();
      if (popupClosed) {
        localStorage.removeItem(POPOUT_KEY);
        setIsPoppedOut(false);
      }
    }, 1000);
    return () => clearInterval(timer);
  }, [isPoppedOut]);

  const runSearch = async () => {
    if (!query.trim()) return;
    setSearching(true);
    setError('');
    setMessage('');
    try {
      const found = await searchVideos(query.trim());
      // Keep only the songs that really play in the app.
      const playable = await findPlayableVideos(found.map((video) => video.videoId));
      const good = found.filter((video) => playable.has(video.videoId));
      setResults(good);
      if (found.length === 0) setError('No songs found.');
      else if (good.length === 0) setError('No song that can play here. Try another search.');
    } catch (err: any) {
      setError(err?.message ?? 'Search failed.');
    } finally {
      setSearching(false);
    }
  };

  const openPlayer = () => {
    if (playerWindowRef.current && !playerWindowRef.current.closed) {
      playerWindowRef.current.focus();
      return;
    }
    const win = window.open('/?player=1', 'videoke-player', 'width=1280,height=720');
    playerWindowRef.current = win;
    setIsPoppedOut(Boolean(win));
  };

  const bringPlayerBack = () => {
    playerWindowRef.current?.close();
    playerWindowRef.current = null;
    localStorage.removeItem(POPOUT_KEY);
    // Also ask the popup to close itself, in case this page was reloaded after it opened.
    localStorage.setItem('videoke.popout.end', String(Date.now()));
    setIsPoppedOut(false);
  };

  const addSong = (video: VideoResult) => {
    const added = add(video);
    setError('');
    // Take the song out of the results, so the same song is not picked twice.
    setResults((prev) => prev.filter((item) => item.videoId !== video.videoId));
    setMessage(added ? `Added "${video.title}".` : 'That song is already in the queue.');
  };

  return (
    <main className="mx-auto flex min-h-screen max-w-5xl flex-col gap-6 px-4 py-8">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs uppercase tracking-[0.4em] text-brand-200">VideoQue</p>
          <h1 className="font-display text-3xl font-semibold">Party Queue</h1>
        </div>
        <p className="text-sm text-slate-400">
          {upNext.length} {upNext.length === 1 ? 'song' : 'songs'} up next
        </p>
      </header>

      {isPoppedOut ? (
        <section className="grid aspect-video w-full place-items-center rounded-2xl border border-slate-800 bg-black">
          <div className="text-center">
            <p className="text-sm text-slate-300">The video is playing in the popup window.</p>
            <button
              onClick={bringPlayerBack}
              className="mt-3 rounded-full border border-slate-700 px-4 py-2 text-xs font-semibold"
            >
              Bring video back to this page
            </button>
          </div>
        </section>
      ) : (
        <HostPlayer videoId={current?.videoId ?? null} onPopOut={openPlayer} onEnded={next} />
      )}

      <section className="flex flex-wrap items-center gap-4 rounded-2xl p-4 gradient-card">
        {current ? (
          <>
            <img src={current.thumbnail} alt="" className="h-16 w-28 rounded-lg object-cover" />
            <div className="min-w-0 flex-1">
              <p className="text-xs uppercase tracking-[0.3em] text-slate-400">Now playing</p>
              <p className="truncate font-medium">{current.title}</p>
            </div>
            <span className="text-sm text-slate-300">{formatDuration(current.durationSec)}</span>
            <button
              onClick={next}
              className="rounded-full border border-rose-500/40 px-4 py-2 text-sm font-semibold text-rose-200"
            >
              Next song
            </button>
          </>
        ) : (
          <p className="text-sm text-slate-400">Add a song to start the party.</p>
        )}
      </section>

      <section className="rounded-2xl p-5 gradient-card">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-xl font-semibold">Up next</h2>
          {upNext.length > 0 ? (
            <button onClick={clear} className="text-xs text-slate-400 underline">
              Clear queue
            </button>
          ) : null}
        </div>
        {upNext.length > 0 ? (
          <p className="mt-2 text-xs text-slate-400">Drag a song up or down to change the order.</p>
        ) : null}
        <div className="mt-2 flex flex-col gap-2">
          {upNext.length === 0 ? (
            <p className="text-sm text-slate-400">No songs waiting.</p>
          ) : (
            upNext.map((song, index) => (
              <div
                key={song.id}
                draggable
                onDragStart={(event) => {
                  draggingRef.current = song.id;
                  setDraggingId(song.id);
                  event.dataTransfer.effectAllowed = 'move';
                  event.dataTransfer.setData('text/plain', song.id);
                }}
                onDragEnd={() => {
                  draggingRef.current = null;
                  setDraggingId(null);
                }}
                onDragOver={(event) => {
                  event.preventDefault();
                  const dragging = draggingRef.current;
                  if (dragging && dragging !== song.id) moveTo(dragging, index + 1);
                }}
                className={`flex cursor-grab items-center gap-3 rounded-xl border bg-slate-900/60 px-3 py-2 active:cursor-grabbing ${
                  draggingId === song.id ? 'border-brand-400/70 opacity-60' : 'border-slate-800'
                }`}
              >
                <span className="text-slate-500" aria-hidden>
                  ⠿
                </span>
                <span className="text-sm font-semibold text-slate-400">#{index + 1}</span>
                <p className="min-w-0 flex-1 truncate text-sm">{song.title}</p>
                <span className="text-xs text-slate-400">{formatDuration(song.durationSec)}</span>
                <button
                  onClick={() => remove(song.id)}
                  className="rounded-full border border-rose-500/40 px-3 py-1 text-xs font-semibold text-rose-200"
                >
                  Remove
                </button>
              </div>
            ))
          )}
        </div>
      </section>

      <section className="rounded-2xl p-5 gradient-card">
        <h2 className="font-display text-xl font-semibold">Add a song</h2>
        <div className="mt-3 flex flex-col gap-2 sm:flex-row">
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') runSearch();
            }}
            placeholder="Song title or artist"
            className="w-full rounded-full border border-slate-700 bg-slate-950/60 px-4 py-2 text-sm"
          />
          <button
            onClick={runSearch}
            disabled={searching}
            className="rounded-full bg-brand-500 px-6 py-2 text-sm font-semibold text-white disabled:opacity-50"
          >
            {searching ? 'Checking songs...' : 'Search'}
          </button>
        </div>

        {error ? <p className="mt-3 text-sm text-rose-300">{error}</p> : null}
        {message ? <p className="mt-3 text-sm text-brand-200">{message}</p> : null}

        <div className="mt-4 flex flex-col gap-2">
          {results.map((video) => (
            <div
              key={video.videoId}
              className="flex items-center gap-3 rounded-xl border border-slate-800 bg-slate-900/60 p-2"
            >
              <img src={video.thumbnail} alt="" className="h-14 w-24 rounded-md object-cover" />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium">{video.title}</p>
                <p className="truncate text-xs text-slate-400">
                  {video.channelTitle} · {formatDuration(video.durationSec)}
                </p>
              </div>
              <button
                onClick={() => addSong(video)}
                className="rounded-full bg-brand-500 px-4 py-1 text-xs font-semibold text-white"
              >
                Add
              </button>
            </div>
          ))}
        </div>
      </section>
    </main>
  );
}
