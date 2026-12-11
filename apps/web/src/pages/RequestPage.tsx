import { useCallback, useEffect, useRef, useState } from 'react';
import Logo from '../components/Logo';
import { CheckIcon, MicIcon, MusicIcon, PlusIcon, SearchIcon, WifiOffIcon } from '../components/icons';
import { findPlayableVideos } from '../lib/embedCheck';
import { formatDuration, searchVideos, type VideoResult } from '../lib/youtube';
import {
  fetchRequests,
  isSessionOpen,
  rowToSong,
  sendRequest,
  subscribeToRequests,
  syncConfigured,
  type RequestRow
} from '../lib/sync';

type SessionState = 'checking' | 'open' | 'closed' | 'unavailable';

export default function RequestPage({ sessionId }: { sessionId: string }) {
  const [name, setName] = useState(() => localStorage.getItem('videoke.singer') ?? '');
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<VideoResult[]>([]);
  const [searching, setSearching] = useState(false);
  const [addingId, setAddingId] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ kind: 'ok' | 'bad'; text: string } | null>(null);
  const [queue, setQueue] = useState<RequestRow[]>([]);
  const [sessionState, setSessionState] = useState<SessionState>(syncConfigured ? 'checking' : 'unavailable');
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    if (!syncConfigured) return;
    let alive = true;
    isSessionOpen(sessionId)
      .then((open) => {
        if (alive) setSessionState(open ? 'open' : 'closed');
      })
      .catch(() => {
        if (alive) setSessionState('unavailable');
      });
    return () => {
      alive = false;
    };
  }, [sessionId]);

  const refreshQueue = useCallback(async () => {
    try {
      const rows = await fetchRequests(sessionId);
      if (mountedRef.current) setQueue(rows);
    } catch {
      // Keep the last good list; the host page still works.
    }
  }, [sessionId]);

  useEffect(() => {
    if (sessionState !== 'open') return;
    void refreshQueue();
    // The backup timer covers a dropped realtime connection.
    const timer = window.setInterval(refreshQueue, 15000);
    const stop = subscribeToRequests(
      sessionId,
      () => {
        void refreshQueue();
      },
      (status) => {
        if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') void refreshQueue();
      }
    );
    return () => {
      window.clearInterval(timer);
      stop();
    };
  }, [sessionId, sessionState, refreshQueue]);

  useEffect(() => {
    if (notice?.kind !== 'ok') return;
    const timer = window.setTimeout(() => setNotice(null), 3500);
    return () => window.clearTimeout(timer);
  }, [notice]);

  const saveName = (value: string) => {
    setName(value);
    localStorage.setItem('videoke.singer', value);
  };

  const runSearch = async () => {
    if (!query.trim() || searching) return;
    setSearching(true);
    setNotice(null);
    try {
      const found = await searchVideos(query.trim());
      const { playable } = await findPlayableVideos(found.map((video) => video.videoId));
      const good = found.filter((video) => playable.has(video.videoId));
      setResults(good);
      if (good.length === 0) {
        setNotice({
          kind: 'bad',
          text: 'YouTube blocks these songs from playing inside the app. Try another version.'
        });
      }
    } catch (err) {
      setNotice({
        kind: 'bad',
        text: err instanceof Error ? err.message : 'Search failed. Please try again.'
      });
    } finally {
      setSearching(false);
    }
  };

  const addSong = async (video: VideoResult) => {
    if (addingId) return;
    setAddingId(video.videoId);
    setNotice(null);
    try {
      const result = await sendRequest(sessionId, video, name);
      if (result === 'ok') {
        setResults((prev) => prev.filter((item) => item.videoId !== video.videoId));
        setNotice({ kind: 'ok', text: 'Your song has been added to the queue.' });
        void refreshQueue();
      } else if (result === 'duplicate') {
        setNotice({ kind: 'bad', text: 'That song is already in the queue.' });
      } else {
        setSessionState('closed');
        setNotice({
          kind: 'bad',
          text: 'This karaoke session is no longer active. Please scan the latest QR code.'
        });
      }
    } catch {
      setNotice({ kind: 'bad', text: 'Unable to add your song. Please try again.' });
    } finally {
      setAddingId(null);
    }
  };

  const queueSongs = queue.map(rowToSong);
  const currentSong = queueSongs[0];
  const waiting = queueSongs.slice(1);

  return (
    <div className="min-h-screen pb-12">
      <header className="border-b border-line/70 bg-ink/80 backdrop-blur">
        <div className="mx-auto flex max-w-xl items-center gap-3 px-4 py-3">
          <Logo size={40} />
          <div>
            <p className="font-display text-lg font-semibold leading-tight">VideoQue</p>
            <p className="text-[10px] uppercase tracking-[0.22em] text-haze">Song request</p>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-xl px-4 py-5">
        {sessionState !== 'open' ? (
          <section className="panel panel-cyan mt-6 p-6 text-center">
            {sessionState === 'checking' ? (
              <p className="text-sm text-haze">Checking the session...</p>
            ) : (
              <>
                <span className="mx-auto grid h-12 w-12 place-items-center rounded-full border border-bad/40 bg-bad/10 text-bad">
                  <WifiOffIcon className="h-6 w-6" />
                </span>
                <h1 className="mt-3 font-display text-xl font-semibold">This session is not open</h1>
                <p className="mt-2 text-sm text-haze">
                  {sessionState === 'closed'
                    ? 'This karaoke session is no longer active. Please scan the latest QR code.'
                    : 'The song request service is not set up. Ask the host for the QR code.'}
                </p>
              </>
            )}
          </section>
        ) : (
          <>
            <h1 className="font-display text-2xl font-semibold">Add a song</h1>
            <p className="mt-1 text-sm text-haze">
              Pick a karaoke song. It goes to the host's queue.
            </p>

            <div className="panel panel-cyan mt-4 p-4">
              <label htmlFor="singer" className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.16em] text-haze">
                <MicIcon className="h-3.5 w-3.5 text-magenta" />
                Your name (optional)
              </label>
              <input
                id="singer"
                value={name}
                onChange={(event) => saveName(event.target.value)}
                placeholder="Who is singing?"
                maxLength={40}
                autoComplete="given-name"
                className="field mt-2"
              />

              <label htmlFor="guest-search" className="mt-4 block text-xs font-semibold uppercase tracking-[0.16em] text-haze">
                Find a song
              </label>
              <div className="mt-2 flex flex-col gap-2 sm:flex-row">
                <input
                  id="guest-search"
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
                  <SearchIcon className="h-4 w-4" />
                  {searching ? 'Checking...' : 'Search'}
                </button>
              </div>

              {searching ? (
                <p className="mt-3 animate-pulse text-sm text-haze">Checking which songs can play...</p>
              ) : null}

              {notice ? (
                <p
                  role="status"
                  className={`mt-3 flex items-start gap-2 rounded-lg border px-3 py-2 text-sm ${
                    notice.kind === 'ok'
                      ? 'border-ok/40 bg-ok/10 text-ok'
                      : 'border-bad/40 bg-bad/10 text-bad'
                  }`}
                >
                  {notice.kind === 'ok' ? (
                    <CheckIcon className="mt-0.5 h-4 w-4 shrink-0" />
                  ) : (
                    <WifiOffIcon className="mt-0.5 h-4 w-4 shrink-0" />
                  )}
                  {notice.text}
                </p>
              ) : null}

              {results.length > 0 ? (
                <ul className="mt-3 space-y-2">
                  {results.map((video) => (
                    <li key={video.videoId} className="rounded-xl border border-line/80 bg-raised/50 p-2">
                      <div className="flex items-start gap-3">
                        <img
                          src={video.thumbnail}
                          alt=""
                          loading="lazy"
                          className="h-16 w-24 shrink-0 rounded-lg object-cover"
                        />
                        <div className="min-w-0 flex-1">
                          <p className="line-clamp-2 text-sm font-medium leading-snug">{video.title}</p>
                          <p className="mt-0.5 truncate text-[11px] text-haze">
                            {video.channelTitle} · {formatDuration(video.durationSec)}
                          </p>
                        </div>
                      </div>
                      <button
                        onClick={() => addSong(video)}
                        disabled={addingId === video.videoId}
                        className="btn-outline-cyan mt-2 w-full"
                        aria-label={`Add ${video.title} to the queue`}
                      >
                        <PlusIcon className="h-4 w-4" />
                        {addingId === video.videoId ? 'Adding...' : 'Add to queue'}
                      </button>
                    </li>
                  ))}
                </ul>
              ) : null}
            </div>

            <section className="panel panel-blue mt-4 p-4">
              <h2 className="panel-heading flex items-center gap-2">
                <MusicIcon className="h-4 w-4 text-gold" />
                Up next
              </h2>

              {currentSong ? (
                <div className="mt-3 rounded-xl border border-gold/30 bg-gold/5 p-2">
                  <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-gold">Now playing</p>
                  <p className="mt-1 line-clamp-2 text-sm font-medium">{currentSong.title}</p>
                </div>
              ) : null}

              {waiting.length === 0 && !currentSong ? (
                <p className="mt-3 text-sm text-haze">No songs waiting yet. Add the first one.</p>
              ) : (
                <ol className="mt-2 space-y-1.5">
                  {waiting.map((song, index) => (
                    <li key={song.id} className="flex items-center gap-2 rounded-lg bg-raised/40 px-2 py-1.5">
                      <span className="w-5 shrink-0 text-center font-display text-xs font-semibold text-gold">
                        {index + 1}
                      </span>
                      <img src={song.thumbnail} alt="" loading="lazy" className="h-9 w-14 shrink-0 rounded object-cover" />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-xs font-medium">{song.title}</p>
                        {song.requestedBy ? (
                          <p className="truncate text-[10px] text-haze">{song.requestedBy}</p>
                        ) : null}
                      </div>
                    </li>
                  ))}
                </ol>
              )}
            </section>

            <p className="mt-4 text-center text-[11px] leading-relaxed text-haze">
              The host controls playback and the order. Keep this page open to see the queue.
            </p>
          </>
        )}
      </main>
    </div>
  );
}
