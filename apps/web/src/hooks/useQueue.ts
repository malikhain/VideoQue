import { useEffect, useState } from 'react';
import type { VideoResult } from '../lib/youtube';

export interface QueuedSong extends VideoResult {
  id: string;
  requestedBy?: string;
}

const STORAGE_KEY = 'videoke.queue';

function loadQueue(): QueuedSong[] {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((song) => song && typeof song.videoId === 'string');
  } catch {
    return [];
  }
}

export function useQueue() {
  const [songs, setSongs] = useState<QueuedSong[]>(loadQueue);

  useEffect(() => {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(songs));
  }, [songs]);

  // Keep a second window (the popout player) in step with this one.
  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if (event.key === STORAGE_KEY) setSongs(loadQueue());
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  const add = (video: VideoResult, requestedBy?: string) => {
    if (songs.some((song) => song.videoId === video.videoId)) return false;
    setSongs((prev) => {
      if (prev.some((song) => song.videoId === video.videoId)) return prev;
      return [
        ...prev,
        { ...video, id: `${video.videoId}-${Date.now()}`, requestedBy: requestedBy || undefined }
      ];
    });
    return true;
  };

  const remove = (id: string) => setSongs((prev) => prev.filter((song) => song.id !== id));

  // Move a song to a new place in the queue (index 0 is the song playing now).
  const moveTo = (id: string, toIndex: number) =>
    setSongs((prev) => {
      const from = prev.findIndex((song) => song.id === id);
      if (from < 1 || toIndex < 1 || toIndex >= prev.length || from === toIndex) return prev;
      const next = [...prev];
      const [song] = next.splice(from, 1);
      next.splice(toIndex, 0, song);
      return next;
    });

  // Move a song one place up or down. Used by the arrow buttons.
  const moveBy = (id: string, step: -1 | 1) =>
    setSongs((prev) => {
      const from = prev.findIndex((song) => song.id === id);
      const to = from + step;
      if (from < 1 || to < 1 || to >= prev.length) return prev;
      const next = [...prev];
      const [song] = next.splice(from, 1);
      next.splice(to, 0, song);
      return next;
    });

  const next = () => setSongs((prev) => prev.slice(1));
  const clear = () => setSongs([]);

  return {
    songs,
    current: songs[0] ?? null,
    upNext: songs.slice(1),
    add,
    remove,
    moveTo,
    moveBy,
    next,
    clear
  };
}
