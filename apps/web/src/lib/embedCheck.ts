// YouTube search says a video can be embedded, but some videos still refuse to
// play here. This loads each video in a hidden player and sorts the ones that
// really play from the ones that YouTube blocks for other sites.

const ERROR_CODES = [2, 5, 100, 101, 150];
const TIMEOUT_MS = 8000;

export interface PlayableResult {
  playable: Set<string>;
  blocked: Set<string>;
}

/**
 * Sorts the ids into videos that load in an embed and videos that do not.
 */
export function findPlayableVideos(videoIds: string[]): Promise<PlayableResult> {
  return new Promise((resolve) => {
    if (videoIds.length === 0) {
      resolve({ playable: new Set(), blocked: new Set() });
      return;
    }

    const playable = new Set<string>();
    const failed = new Set<string>();
    const frames = new Map<Window, string>();

    const box = document.createElement('div');
    box.style.cssText =
      'position:fixed;left:-9999px;top:0;width:1px;height:1px;overflow:hidden;opacity:0;pointer-events:none';
    document.body.appendChild(box);

    const askPlayer = (win: Window) => {
      win.postMessage(JSON.stringify({ event: 'listening', id: 'probe', channel: 'widget' }), '*');
      win.postMessage(JSON.stringify({ event: 'command', func: 'getDuration', args: [] }), '*');
    };

    const onMessage = (event: MessageEvent) => {
      const videoId = event.source ? frames.get(event.source as Window) : undefined;
      if (!videoId) return;
      let data: unknown = event.data;
      if (typeof data === 'string') {
        try {
          data = JSON.parse(data);
        } catch {
          return;
        }
      }
      const message = (Array.isArray(data) ? data[0] : data) as { event?: string; info?: unknown };
      if (!message) return;
      if (message.event === 'onError') {
        if (ERROR_CODES.includes(Number(message.info))) failed.add(videoId);
      } else if (message.event === 'onReady') {
        playable.add(videoId);
      }
    };

    window.addEventListener('message', onMessage);

    videoIds.forEach((videoId) => {
      const frame = document.createElement('iframe');
      frame.src = `https://www.youtube.com/embed/${videoId}?enablejsapi=1&autoplay=0&mute=1&controls=0&rel=0&playsinline=1&origin=${encodeURIComponent(window.location.origin)}`;
      frame.allow = 'autoplay';
      frame.style.cssText = 'width:1px;height:1px;border:0';
      box.appendChild(frame);
      const win = frame.contentWindow;
      if (!win) return;
      frames.set(win, videoId);
      askPlayer(win);
      frame.addEventListener('load', () => askPlayer(win));
    });

    // Ask again for a while, because the player answers only when it is ready.
    const timer = window.setInterval(() => {
      frames.forEach((_id, win) => askPlayer(win));
    }, 1000);

    window.setTimeout(() => {
      window.clearInterval(timer);
      window.removeEventListener('message', onMessage);
      box.remove();
      const good = new Set<string>();
      const bad = new Set<string>();
      videoIds.forEach((id) => {
        if (failed.has(id)) bad.add(id);
        else if (playable.has(id)) good.add(id);
        else bad.add(id);
      });
      resolve({ playable: good, blocked: bad });
    }, TIMEOUT_MS);
  });
}
