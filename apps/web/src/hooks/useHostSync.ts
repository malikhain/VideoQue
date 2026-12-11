import { useEffect, useRef, useState } from 'react';
import { readSession, saveSession, type HostSession } from '../lib/session';
import {
  closeSession,
  createSession,
  ensureSession,
  fetchRequests,
  forgetSessionCache,
  mirrorQueue,
  rowToSong,
  subscribeToRequests,
  syncConfigured
} from '../lib/sync';
import type { QueuedSong } from './useQueue';

export type SyncState = 'off' | 'connecting' | 'live' | 'error';

/**
 * Opens the shared queue session for the host.
 * When the service is not set up, this does nothing and the app stays local.
 */
export function useHostSync(songs: QueuedSong[], onRequest: (song: QueuedSong) => void) {
  const [session, setSession] = useState<HostSession | null>(null);
  const [state, setState] = useState<SyncState>(syncConfigured ? 'connecting' : 'off');
  const [error, setError] = useState('');
  // The queue is not pushed to the phones until the waiting requests are read,
  // so a page load does not delete them.
  const [hydrated, setHydrated] = useState(!syncConfigured);
  const songsRef = useRef(songs);
  songsRef.current = songs;
  const requestRef = useRef(onRequest);
  requestRef.current = onRequest;

  useEffect(() => {
    if (!syncConfigured) return;
    let cancelled = false;

    const start = async () => {
      try {
        const current = await ensureSession();
        if (cancelled) return;
        setSession(current);

        // Pick up requests that arrived while this page was closed.
        try {
          const rows = await fetchRequests(current.id);
          rows.forEach((row) => {
            if (!songsRef.current.some((song) => song.videoId === row.video_id)) {
              requestRef.current(rowToSong(row));
            }
          });
        } catch {
          // Not fatal: the live channel still delivers new requests.
        }
        if (cancelled) return;
        setHydrated(true);
        setState('live');
      } catch (err) {
        if (cancelled) return;
        setState('error');
        setError(err instanceof Error ? err.message : 'Shared queue is not available.');
      }
    };

    void start();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!session) return;
    const stop = subscribeToRequests(
      session.id,
      (row) => {
        if (!row) return;
        const song = rowToSong(row);
        // The host may have added this song itself; do not add it twice.
        if (songsRef.current.some((item) => item.videoId === song.videoId)) return;
        requestRef.current(song);
      },
      (status) => {
        if (status === 'SUBSCRIBED') setState('live');
        else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') setState('error');
      }
    );
    return stop;
  }, [session]);

  // Push the host queue to the phones, so their list matches the screen.
  useEffect(() => {
    if (!session || !hydrated) return;
    const timer = window.setTimeout(() => {
      mirrorQueue(session, songs)
        .then(() => setState((prev) => (prev === 'error' ? prev : 'live')))
        .catch((err) => {
          setState('error');
          setError(err instanceof Error ? err.message : 'Shared queue is not available.');
        });
    }, 700);
    return () => window.clearTimeout(timer);
  }, [session, songs, hydrated]);

  // Close the old QR code and open a new session for the next party.
  const resetSession = async () => {
    setState('connecting');
    setError('');
    try {
      const old = session ?? readSession();
      if (old) await closeSession(old).catch(() => undefined);
      forgetSessionCache();
      const fresh = await createSession();
      saveSession(fresh);
      setSession(fresh);
      setState('live');
    } catch (err) {
      setState('error');
      setError(err instanceof Error ? err.message : 'Could not open a new session.');
    }
  };

  return { configured: syncConfigured, session, state, error, resetSession };
}
