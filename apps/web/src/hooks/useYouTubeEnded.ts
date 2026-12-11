import { useEffect, useRef } from 'react';

/**
 * Calls onEnded when the video in the iframe finishes, and onError when the
 * video cannot play here (for example when YouTube blocks it for other sites).
 * The iframe must have `enablejsapi=1` in its src.
 * This uses YouTube's message channel, so the player library is not needed.
 */
export function useYouTubeEnded(
  videoId: string | null,
  onEnded: () => void,
  onError?: (code: number) => void
) {
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const onEndedRef = useRef(onEnded);
  onEndedRef.current = onEnded;
  const onErrorRef = useRef(onError);
  onErrorRef.current = onError;

  useEffect(() => {
    if (!videoId) return;
    let ended = false;

    const sayListening = () => {
      const frame = iframeRef.current;
      if (!frame?.contentWindow) return;
      const target = frame.contentWindow;
      target.postMessage(JSON.stringify({ event: 'listening', id: 'videoke', channel: 'widget' }), '*');
      // The player only reports its state after it gets a command. This one changes nothing.
      target.postMessage(JSON.stringify({ event: 'command', func: 'getDuration', args: [] }), '*');
    };

    const onMessage = (event: MessageEvent) => {
      if (event.source !== iframeRef.current?.contentWindow) return;
      let data: unknown = event.data;
      if (typeof data === 'string') {
        try {
          data = JSON.parse(data);
        } catch {
          return;
        }
      }
      // YouTube sends one message or a list of messages.
      const payload = (Array.isArray(data) ? data[0] : data) as {
        event?: string;
        info?: number | string | { playerState?: number };
      };
      if (!payload) return;
      if (payload.event === 'onError') {
        onErrorRef.current?.(Number(payload.info));
        return;
      }
      const info = payload.info;
      // Player state 0 means the video ended.
      const state =
        payload.event === 'onStateChange'
          ? Number(info)
          : payload.event === 'infoDelivery' && info && typeof info === 'object'
            ? Number(info.playerState)
            : -1;
      if (state === 0 && !ended) {
        ended = true;
        onEndedRef.current();
      }
    };

    window.addEventListener('message', onMessage);
    sayListening();
    // The iframe can take a moment to load, so ask it again for a while.
    const timer = window.setInterval(sayListening, 2000);
    return () => {
      window.removeEventListener('message', onMessage);
      window.clearInterval(timer);
    };
  }, [videoId]);

  return iframeRef;
}
