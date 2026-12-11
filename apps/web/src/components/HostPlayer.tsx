import { useEffect, useRef, useState } from 'react';
import { useYouTubeEnded } from '../hooks/useYouTubeEnded';

interface HostPlayerProps {
  videoId: string | null;
  onPopOut?: () => void;
  onEnded?: () => void;
}

export default function HostPlayer({ videoId, onPopOut, onEnded }: HostPlayerProps) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const iframeRef = useYouTubeEnded(videoId, () => onEnded?.());
  const [isFullscreen, setIsFullscreen] = useState(false);

  useEffect(() => {
    const onChange = () => {
      const doc = document as Document & { webkitFullscreenElement?: Element | null };
      setIsFullscreen(doc.fullscreenElement === wrapRef.current || doc.webkitFullscreenElement === wrapRef.current);
    };
    document.addEventListener('fullscreenchange', onChange);
    (document as any).addEventListener('webkitfullscreenchange', onChange);
    return () => {
      document.removeEventListener('fullscreenchange', onChange);
      (document as any).removeEventListener('webkitfullscreenchange', onChange);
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
    <div>
      <div
        ref={wrapRef}
        className="relative aspect-video w-full overflow-hidden rounded-2xl border border-slate-800 bg-black"
      >
        {videoId ? (
          <iframe
            key={videoId}
            ref={iframeRef}
            src={`https://www.youtube.com/embed/${videoId}?autoplay=1&rel=0&enablejsapi=1`}
            title="VideoQue player"
            allow="autoplay; encrypted-media; fullscreen; picture-in-picture"
            allowFullScreen
            className="absolute inset-0 h-full w-full"
          />
        ) : (
          <p className="absolute inset-0 grid place-items-center text-sm text-slate-400">
            Nothing playing. Add a song below.
          </p>
        )}
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <button
          onClick={toggleFullscreen}
          disabled={!videoId}
          className="rounded-full border border-slate-700 px-4 py-2 text-sm font-semibold disabled:opacity-40"
        >
          {isFullscreen ? 'Exit fullscreen' : 'Fullscreen'}
        </button>
        {onPopOut ? (
          <button
            onClick={onPopOut}
            className="rounded-full border border-brand-400/60 px-4 py-2 text-sm font-semibold text-brand-200"
          >
            Pop out player
          </button>
        ) : null}
        {videoId ? (
          <>
            <span className="text-xs text-slate-400">Press play in the video if it does not start.</span>
            <a
              href={`https://www.youtube.com/watch?v=${videoId}`}
              target="_blank"
              rel="noopener noreferrer"
              className="text-xs text-brand-200 underline"
            >
              Open on YouTube
            </a>
          </>
        ) : null}
      </div>
    </div>
  );
}
