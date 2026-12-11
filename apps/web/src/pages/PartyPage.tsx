import { useEffect, useMemo, useRef, useState } from 'react';
import HostPlayer from '../components/HostPlayer';
import Logo from '../components/Logo';
import QrDialog from '../components/QrDialog';
import {
  CheckIcon,
  DownIcon,
  MusicIcon,
  NextIcon,
  PlusIcon,
  QrIcon,
  SearchIcon,
  TrashIcon,
  UpIcon,
  WifiOffIcon
} from '../components/icons';
import { useHostSync } from '../hooks/useHostSync';
import { useQueue, type QueuedSong } from '../hooks/useQueue';
import { findPlayableVideos } from '../lib/embedCheck';
import { requestUrl } from '../lib/session';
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
  const { songs, current, upNext, add, remove, moveTo, moveBy, next, clear } = useQueue();
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<VideoResult[]>([]);
  const [blocked, setBlocked] = useState<VideoResult[]>([]);
  const [searching, setSearching] = useState(false);
  const [error, setError] = useState('');
  const [toast, setToast] = useState<{ text: string; kind: 'ok' | 'bad' } | null>(null);
  const [qrOpen, setQrOpen] = useState(false);
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const draggingRef = useRef<string | null>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const playerWindowRef = useRef<Window | null>(null);
  // The popup window keeps this flag fresh, so a reload of this page does not start a second player.
  const [isPoppedOut, setIsPoppedOut] = useState(isPopupPlayerAlive);
  const [ready, setReady] = useState(false);

  useEffect(() => setReady(true), []);

  const showToast = (text: string, kind: 'ok' | 'bad' = 'ok') => setToast({ text, kind });

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 3200);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const onRequest = (song: QueuedSong) => {
    const added = add(song, song.requestedBy);
    if (added) {
      showToast(song.requestedBy ? `${song.requestedBy} added "${song.title}"` : `Added "${song.title}"`);
    }
  };

  const sync = useHostSync(songs, onRequest);
  const shareUrl = sync.session ? requestUrl(sync.session.id) : '';
  const canShare = Boolean(sync.session) && sync.state !== 'error';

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
    if (!query.trim() || searching) return;
    setSearching(true);
    setError('');
    try {
      const found = await searchVideos(query.trim());
      // Sort the songs that really play in the app from the ones YouTube blocks.
      const { playable, blocked: blockedIds } = await findPlayableVideos(
        found.map((video) => video.videoId)
      );
      const good = found.filter((video) => playable.has(video.videoId));
      const bad = found.filter((video) => blockedIds.has(video.videoId));
      setResults(good);
      setBlocked(bad);
      if (found.length === 0) setError('No songs found.');
      else if (good.length === 0) {
        setError('YouTube blocks these songs from playing inside other apps. Open one on YouTube, or try another version.');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Search failed.');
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
    setBlocked((prev) => prev.filter((item) => item.videoId !== video.videoId));
    showToast(added ? `Added "${video.title}"` : 'That song is already in the queue.', added ? 'ok' : 'bad');
  };

  const focusSearch = () => {
    searchRef.current?.focus();
    searchRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  };

  const queueCount = useMemo(() => `${upNext.length} ${upNext.length === 1 ? 'song' : 'songs'}`, [upNext.length]);

  return (
    <div className="min-h-screen pb-10">
      <header className="sticky top-0 z-30 border-b border-line/70 bg-ink/85 backdrop-blur">
        <div className="mx-auto flex max-w-[1600px] items-center gap-3 px-4 py-2.5 sm:px-6">
          <Logo size={44} />
          <div className="min-w-0">
            <p className="font-display text-lg font-semibold leading-tight tracking-tight">VideoQue</p>
            <p className="hidden text-[10px] uppercase tracking-[0.22em] text-haze sm:block">
              Your party. Your songs. Your turn.
            </p>
          </div>

          <div className="ml-auto flex items-center gap-2">
            {sync.state === 'live' ? (
              <span className="hidden items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.14em] text-ok md:flex">
                <span className="h-1.5 w-1.5 rounded-full bg-ok" aria-hidden />
                Phone requests on
              </span>
            ) : null}
            {sync.state === 'error' ? (
              <span className="hidden items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.14em] text-bad md:flex">
                <WifiOffIcon className="h-3.5 w-3.5" />
                Phone requests offline
              </span>
            ) : null}
            {canShare ? (
              <button onClick={() => setQrOpen(true)} className="btn-ghost min-h-[40px] px-3 text-xs">
                <QrIcon className="h-4 w-4 text-magenta" />
                Scan to add songs
              </button>
            ) : null}
          </div>
        </div>
      </header>

      <main className="mx-auto grid max-w-[1600px] gap-4 px-4 py-4 sm:px-6 lg:grid-cols-[minmax(0,7fr)_minmax(340px,3fr)] lg:items-start xl:gap-6">
        {/* Left: the player and the song that is playing */}
        <div className="flex min-w-0 flex-col gap-4">
          {isPoppedOut ? (
            <section className="panel panel-blue grid aspect-video w-full place-items-center bg-black/70 px-6 text-center">
              <div>
                <Logo size={96} className="mx-auto opacity-90" />
                <p className="mt-3 text-sm text-haze">The video is playing in the popout window.</p>
                <button onClick={bringPlayerBack} className="btn-ghost mt-3">
                  Bring video back
                </button>
              </div>
            </section>
          ) : (
            <HostPlayer
              videoId={current?.videoId ?? null}
              videoTitle={current?.title}
              loading={!ready}
              onPopOut={openPlayer}
              onEnded={next}
              onFindSong={focusSearch}
            />
          )}

          <section className="panel panel-cyan p-4 sm:p-5" aria-live="polite">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
              {current ? (
                <>
                  <img
                    src={current.thumbnail}
                    alt=""
                    className="h-20 w-32 shrink-0 rounded-xl border border-line object-cover sm:h-24 sm:w-40"
                  />
                  <div className="min-w-0 flex-1">
                    <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-gold">
                      Now playing
                    </p>
                    <h2 className="mt-1 line-clamp-2 font-display text-xl font-semibold leading-snug sm:text-2xl">
                      {current.title}
                    </h2>
                    <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-haze">
                      {current.channelTitle ? <span className="truncate">{current.channelTitle}</span> : null}
                      {current.channelTitle ? <span aria-hidden>·</span> : null}
                      <span>{formatDuration(current.durationSec)}</span>
                      {current.requestedBy ? (
                        <span className="rounded-full border border-magenta/40 px-2 py-0.5 text-[11px] text-magenta">
                          {current.requestedBy}
                        </span>
                      ) : null}
                    </p>
                  </div>
                  <div className="flex shrink-0 gap-2">
                    <button onClick={next} disabled={upNext.length === 0} className="btn-gold">
                      <NextIcon className="h-4 w-4" />
                      Next song
                    </button>
                  </div>
                </>
              ) : (
                <div className="flex items-center gap-3">
                  <span className="grid h-11 w-11 place-items-center rounded-full border border-line bg-raised text-magenta">
                    <MusicIcon className="h-5 w-5" />
                  </span>
                  <div>
                    <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-haze">
                      Now playing
                    </p>
                    <p className="mt-1 text-sm text-ice">Nothing yet. Add a song to start the party.</p>
                  </div>
                </div>
              )}
            </div>
          </section>
        </div>

        {/* Right: search and queue */}
        <aside className="flex min-w-0 flex-col gap-4">
          <section className="panel panel-cyan p-4">
            <h2 className="panel-heading flex items-center gap-2">
              <SearchIcon className="h-4 w-4 text-cyan" />
              Find a song
            </h2>
            <div className="mt-3 flex flex-col gap-2 sm:flex-row">
              <label className="sr-only" htmlFor="song-search">
                Search song title or artist
              </label>
              <input
                id="song-search"
                ref={searchRef}
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') void runSearch();
                }}
                placeholder="Search song title or artist"
                autoComplete="off"
                className="field flex-1"
              />
              <button onClick={runSearch} disabled={searching || !query.trim()} className="btn-primary sm:px-6">
                {searching ? 'Checking...' : 'Search'}
              </button>
            </div>

            {error ? (
              <p className="mt-3 rounded-lg border border-bad/40 bg-bad/10 px-3 py-2 text-sm text-bad" role="alert">
                {error}
              </p>
            ) : null}

            {searching ? (
              <p className="mt-3 animate-pulse text-sm text-haze">Checking which songs can play here...</p>
            ) : null}

            {results.length > 0 ? (
              <ul className="scroll-area mt-3 max-h-[38vh] space-y-2 overflow-y-auto pr-1 lg:max-h-[30vh]">
                {results.map((video) => (
                  <li
                    key={video.videoId}
                    className="flex items-center gap-3 rounded-xl border border-line/80 bg-raised/50 p-2"
                  >
                    <img
                      src={video.thumbnail}
                      alt=""
                      loading="lazy"
                      className="h-14 w-24 shrink-0 rounded-lg object-cover"
                    />
                    <div className="min-w-0 flex-1">
                      <p className="line-clamp-2 text-sm font-medium leading-snug">{video.title}</p>
                      <p className="mt-0.5 truncate text-[11px] text-haze">
                        {video.channelTitle} · {formatDuration(video.durationSec)}
                      </p>
                    </div>
                    <button
                      onClick={() => addSong(video)}
                      className="btn-outline-cyan min-h-[36px] shrink-0 px-3 text-xs"
                      aria-label={`Add ${video.title} to the queue`}
                    >
                      <PlusIcon className="h-4 w-4" />
                      Add
                    </button>
                  </li>
                ))}
              </ul>
            ) : null}

            {blocked.length > 0 ? (
              <div className="mt-3 rounded-xl border border-line/70 bg-ink/40 p-3">
                <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-haze">
                  Plays on YouTube only
                </p>
                <ul className="mt-2 space-y-1.5">
                  {blocked.slice(0, 4).map((video) => (
                    <li key={video.videoId} className="flex items-center gap-2">
                      <img
                        src={video.thumbnail}
                        alt=""
                        loading="lazy"
                        className="h-8 w-12 shrink-0 rounded object-cover opacity-80"
                      />
                      <p className="min-w-0 flex-1 truncate text-xs text-haze">{video.title}</p>
                      <a
                        href={`https://www.youtube.com/watch?v=${video.videoId}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="shrink-0 text-[11px] font-semibold text-cyan underline"
                      >
                        Open
                      </a>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}

            {!searching && results.length === 0 && query && !error ? (
              <p className="mt-3 text-sm text-haze">No results yet. Press Search.</p>
            ) : null}
          </section>

          <section className="panel panel-blue flex min-h-0 flex-col p-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="panel-heading flex items-center gap-2">
                <MusicIcon className="h-4 w-4 text-gold" />
                Up next
                <span className="rounded-full border border-line bg-raised px-2 py-0.5 text-[11px] tracking-normal text-ice">
                  {upNext.length}
                </span>
              </h2>
              {upNext.length > 0 ? (
                <button onClick={clear} className="btn-quiet">
                  Clear queue
                </button>
              ) : null}
            </div>

            {upNext.length === 0 ? (
              <div className="mt-4 rounded-xl border border-dashed border-line/80 py-6 text-center">
                <p className="text-sm font-medium text-ice">No songs waiting</p>
                <p className="mx-auto mt-1 max-w-[16rem] text-xs text-haze">
                  {canShare
                    ? 'Search for a song or let your friends scan the QR code.'
                    : 'Search for a song to add it here.'}
                </p>
              </div>
            ) : (
              <ol className="scroll-area mt-3 max-h-[42vh] space-y-2 overflow-y-auto pr-1 lg:max-h-[calc(100vh-27rem)]">
                {upNext.map((song, index) => (
                  <li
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
                    className={`animate-rise flex items-center gap-2 rounded-xl border bg-raised/50 p-2 transition-colors ${
                      draggingId === song.id ? 'border-cyan/70 opacity-60' : 'border-line/80 hover:border-line'
                    }`}
                  >
                    <span className="w-5 shrink-0 cursor-grab text-center font-display text-sm font-semibold text-gold active:cursor-grabbing">
                      {index + 1}
                    </span>
                    <img src={song.thumbnail} alt="" loading="lazy" className="h-10 w-14 shrink-0 rounded-md object-cover" />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium">{song.title}</p>
                      <p className="mt-0.5 flex items-center gap-1.5 truncate text-[11px] text-haze">
                        <span>{formatDuration(song.durationSec)}</span>
                        {song.requestedBy ? (
                          <span className="truncate text-magenta">· {song.requestedBy}</span>
                        ) : null}
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-0.5">
                      <button
                        onClick={() => moveBy(song.id, -1)}
                        className="grid h-8 w-7 place-items-center rounded-lg text-haze hover:bg-line/40 hover:text-ice"
                        aria-label={`Move ${song.title} up`}
                      >
                        <UpIcon className="h-4 w-4" />
                      </button>
                      <button
                        onClick={() => moveBy(song.id, 1)}
                        disabled={index === upNext.length - 1}
                        className="grid h-8 w-7 place-items-center rounded-lg text-haze hover:bg-line/40 hover:text-ice disabled:opacity-30"
                        aria-label={`Move ${song.title} down`}
                      >
                        <DownIcon className="h-4 w-4" />
                      </button>
                      <button
                        onClick={() => remove(song.id)}
                        className="grid h-8 w-7 place-items-center rounded-lg text-haze hover:bg-bad/15 hover:text-bad"
                        aria-label={`Remove ${song.title}`}
                      >
                        <TrashIcon className="h-4 w-4" />
                      </button>
                    </div>
                  </li>
                ))}
              </ol>
            )}

            {!canShare ? (
              <div className="mt-3 flex items-start gap-3 rounded-xl border border-line bg-transparent p-3">
                <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg border border-line text-haze">
                  <QrIcon className="h-4 w-4" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold text-haze">Phone requests are off</p>
                  <p className="mt-0.5 text-[11px] leading-relaxed text-haze/80">
                    Add your Supabase URL and anon key to the app settings to show the QR code.
                    The steps are in the README.
                  </p>
                </div>
              </div>
            ) : null}

            {canShare ? (
              <button
                onClick={() => setQrOpen(true)}
                className="mt-3 flex items-center gap-3 rounded-xl border border-magenta/45 bg-transparent p-3 text-left transition-colors hover:border-magenta/70"
              >
                <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-magenta/15 text-magenta">
                  <QrIcon className="h-5 w-5" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-semibold">Friends can add songs</span>
                  <span className="block text-[11px] text-haze">Show the QR code · {queueCount} up next</span>
                </span>
                <span className="text-xs font-semibold text-magenta">Show</span>
              </button>
            ) : null}
          </section>
        </aside>
      </main>

      {qrOpen && shareUrl ? (
        <QrDialog
          url={shareUrl}
          busy={sync.state === 'connecting'}
          onClose={() => setQrOpen(false)}
          onNewSession={() => {
            void sync.resetSession();
            setQrOpen(false);
            showToast('New session started. Show the new QR code.');
          }}
        />
      ) : null}

      {toast ? (
        <div
          role="status"
          className={`fixed inset-x-3 bottom-4 z-50 mx-auto flex max-w-md items-center gap-2 rounded-xl border px-4 py-3 text-sm shadow-glow ${
            toast.kind === 'ok'
              ? 'border-cyan/40 bg-raised text-ice'
              : 'border-bad/40 bg-raised text-bad'
          }`}
        >
          {toast.kind === 'ok' ? (
            <CheckIcon className="h-4 w-4 shrink-0 text-cyan" />
          ) : (
            <WifiOffIcon className="h-4 w-4 shrink-0" />
          )}
          <span className="min-w-0 flex-1">{toast.text}</span>
        </div>
      ) : null}
    </div>
  );
}
