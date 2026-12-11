import { useEffect, useRef, useState } from 'react';
import { useYouTubeEnded } from '../hooks/useYouTubeEnded';
import Logo from './Logo';
import { ExpandIcon, PlayIcon, PopOutIcon } from './icons';

interface HostPlayerProps {
  videoId: string | null;
  videoTitle?: string;
  loading: boolean;
  onPopOut?: () => void;
  onEnded?: () => void;
  onFindSong?: () => void;
}

export default function HostPlayer({
  videoId,
  videoTitle,
  loading,
  onPopOut,
  onEnded,
  onFindSong
}: HostPlayerProps) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const [failed, setFailed] = useState(false);
  const iframeRef = useYouTubeEnded(
    videoId,
    () => onEnded?.(),
    () => setFailed(true)
  );
  const [isFullscreen, setIsFullscreen] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [videoId]);

  useEffect(() => {
    const onChange = () => {
      const doc = document as Document & { webkitFullscreenElement?: Element | null };
      setIsFullscreen(
        doc.fullscreenElement === wrapRef.current || doc.webkitFullscreenElement === wrapRef.current
      );
    };
    document.addEventListener('fullscreenchange', onChange);
    document.addEventListener('webkitfullscreenchange', onChange);
    return () => {
      document.removeEventListener('fullscreenchange', onChange);
      document.removeEventListener('webkitfullscreenchange', onChange);
    };
  }, []);

  const toggleFullscreen = async () => {
    const el = wrapRef.current;
    if (!el) return;
    if (document.fullscreenElement || (document as any).webkitFullscreenElement) {
      if (document.exitFullscreen) await document.exitFullscreen();
      else if ((document as any).webkitExitFullscreen) await (document as any).webkitExitFullscreen();
    } else if (el.requestFullscreen) {
      await el.requestFullscreen();
    } else if ((el as any).webkitRequestFullscreen) {
      await (el as any).webkitRequestFullscreen();
    }
  };

  return (
    <section className="panel panel-blue overflow-hidden">
      <div
        ref={wrapRef}
        className="relative aspect-video w-full bg-black"
        aria-label={videoTitle ? `Now playing: ${videoTitle}` : 'Karaoke player'}
      >
        {videoId ? (
          <>
            <iframe
              key={videoId}
              ref={iframeRef}
              src={`https://www.youtube.com/embed/${videoId}?autoplay=1&rel=0&enablejsapi=1&playsinline=1`}
              title={videoTitle ? `VideoQue player: ${videoTitle}` : 'VideoQue player'}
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
                      href={`https://www.youtube.com/watch?v=${videoId}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="btn-ghost"
                    >
                      Open on YouTube
                    </a>
                    {onEnded ? (
                      <button onClick={onEnded} className="btn-gold">
                        Next song
                      </button>
                    ) : null}
                  </div>
                </div>
              </div>
            ) : null}
          </>
        ) : (
          <div className="absolute inset-0 grid place-items-center bg-[radial-gradient(circle_at_50%_20%,rgba(0,85,255,0.22),transparent_65%)] px-6 text-center">
            <div className="flex max-w-sm flex-col items-center">
              <Logo size={120} />
              <p className="mt-3 font-display text-2xl font-semibold">Ready to sing?</p>
              <p className="mt-1 text-sm text-haze">
                Search for your favorite karaoke song to get started.
              </p>
              {loading ? (
                <span className="btn-ghost mt-4 opacity-70">Loading your queue...</span>
              ) : (
                <button onClick={onFindSong} className="btn-primary mt-4">
                  <PlayIcon className="h-4 w-4" />
                  Find a song
                </button>
              )}
            </div>
          </div>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-2 border-t border-line/70 bg-panel px-3 py-2.5">
        <button
          onClick={toggleFullscreen}
          disabled={!videoId}
          className="btn-ghost min-h-[40px] px-3 text-xs"
        >
          <ExpandIcon className="h-4 w-4" />
          {isFullscreen ? 'Exit fullscreen' : 'Fullscreen'}
        </button>
        {onPopOut ? (
          <button onClick={onPopOut} className="btn-ghost min-h-[40px] px-3 text-xs">
            <PopOutIcon className="h-4 w-4" />
            Pop out
          </button>
        ) : null}
        {videoId ? (
          <>
            <span className="hidden text-[11px] text-haze sm:inline">
              Press play in the video if it does not start.
            </span>
            <a
              href={`https://www.youtube.com/watch?v=${videoId}`}
              target="_blank"
              rel="noopener noreferrer"
              className="btn-quiet ml-auto"
            >
              Open on YouTube
            </a>
          </>
        ) : null}
      </div>
    </section>
  );
}
