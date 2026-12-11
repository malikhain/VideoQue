import { useEffect } from 'react';
import { useQueue } from '../hooks/useQueue';
import { useYouTubeEnded } from '../hooks/useYouTubeEnded';
import { formatDuration } from '../lib/youtube';

export default function PlayerWindow() {
  const { current, upNext, next } = useQueue();
  const iframeRef = useYouTubeEnded(current?.videoId ?? null, next);

  // Tell the queue page that the video plays here, not there.
  // The time is refreshed often, so an old value is ignored.
  useEffect(() => {
    const sayAlive = () => localStorage.setItem('videoke.popout', String(Date.now()));
    const sayBye = () => localStorage.removeItem('videoke.popout');
    sayAlive();
    const timer = window.setInterval(sayAlive, 2000);
    window.addEventListener('beforeunload', sayBye);
    const onStorage = (event: StorageEvent) => {
      if (event.key === 'videoke.popout.end') window.close();
    };
    window.addEventListener('storage', onStorage);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('beforeunload', sayBye);
      window.removeEventListener('storage', onStorage);
      sayBye();
    };
  }, []);

  return (
    <div className="flex min-h-screen flex-col bg-black text-slate-100">
      <div className="flex items-center gap-3 px-4 py-2 text-sm">
        <span className="min-w-0 flex-1 truncate">
          {current ? current.title : 'Nothing playing'}
          {current ? <span className="ml-2 text-slate-400">{formatDuration(current.durationSec)}</span> : null}
        </span>
        <span className="text-xs text-slate-400">{upNext.length} up next</span>
        <button
          onClick={next}
          disabled={!current}
          className="rounded-full border border-rose-500/40 px-4 py-1 text-xs font-semibold text-rose-200 disabled:opacity-40"
        >
          Next song
        </button>
      </div>
      <div className="relative flex-1">
        {current ? (
          <iframe
            key={current.videoId}
            ref={iframeRef}
            src={`https://www.youtube.com/embed/${current.videoId}?autoplay=1&rel=0&enablejsapi=1`}
            title="VideoQue player"
            allow="autoplay; encrypted-media; fullscreen; picture-in-picture"
            allowFullScreen
            className="absolute inset-0 h-full w-full"
          />
        ) : (
          <p className="absolute inset-0 grid place-items-center text-sm text-slate-400">
            Add a song in the queue window.
          </p>
        )}
      </div>
    </div>
  );
}
