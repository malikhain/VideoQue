import { useEffect, useState } from 'react';
import { useQueue } from '../hooks/useQueue';
import { useYouTubeEnded } from '../hooks/useYouTubeEnded';
import Logo from '../components/Logo';
import { NextIcon } from '../components/icons';
import { formatDuration } from '../lib/youtube';

export default function PlayerWindow() {
  const { current, upNext, next } = useQueue();
  const [failed, setFailed] = useState(false);
  const iframeRef = useYouTubeEnded(current?.videoId ?? null, next, () => setFailed(true));

  useEffect(() => {
    setFailed(false);
  }, [current?.videoId]);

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
    <div className="flex min-h-screen flex-col bg-black text-ice">
      <div className="flex items-center gap-3 border-b border-line/60 px-3 py-2">
        <Logo size={28} />
        <span className="min-w-0 flex-1 truncate text-sm">
          {current ? current.title : 'Nothing playing'}
          {current ? (
            <span className="ml-2 text-xs text-haze">{formatDuration(current.durationSec)}</span>
          ) : null}
        </span>
        <span className="hidden text-xs text-haze sm:inline">{upNext.length} up next</span>
        <button onClick={next} disabled={!current} className="btn-gold min-h-[36px] px-3 text-xs">
          <NextIcon className="h-3.5 w-3.5" />
          Next song
        </button>
      </div>
      <div className="relative flex-1">
        {current ? (
          <>
            <iframe
              key={current.videoId}
              ref={iframeRef}
              src={`https://www.youtube.com/embed/${current.videoId}?autoplay=1&rel=0&enablejsapi=1&playsinline=1`}
              title={current.title ? `VideoQue player: ${current.title}` : 'VideoQue player'}
              allow="autoplay; encrypted-media; fullscreen; picture-in-picture"
              allowFullScreen
              className="absolute inset-0 h-full w-full"
            />
            {failed ? (
              <div className="absolute inset-0 grid place-items-center bg-ink px-6 text-center">
                <div className="max-w-sm">
                  <p className="font-display text-xl font-semibold">This song cannot play here</p>
                  <p className="mt-2 text-sm text-haze">
                    YouTube blocks this video for other websites. Open it on YouTube, or play the next
                    song.
                  </p>
                  <div className="mt-4 flex flex-wrap justify-center gap-2">
                    <a
                      href={`https://www.youtube.com/watch?v=${current.videoId}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="btn-ghost"
                    >
                      Open on YouTube
                    </a>
                    <button onClick={next} className="btn-gold">
                      Next song
                    </button>
                  </div>
                </div>
              </div>
            ) : null}
          </>
        ) : (
          <p className="absolute inset-0 grid place-items-center px-6 text-center text-sm text-haze">
            Add a song in the queue window.
          </p>
        )}
      </div>
    </div>
  );
}
