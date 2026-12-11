// Shared queue for phone requests. This is optional: without the Supabase
// settings, the app runs fully on this computer and the QR code stays hidden.
//
// One table of requests per karaoke session, with Row Level Security:
//   - anyone with the anon key can add a request and read the queue,
//   - only the host key of that session can change or delete requests.
// See supabase/schema.sql.

import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { QueuedSong } from '../hooks/useQueue';
import type { VideoResult } from './youtube';
import { randomToken, readSession, saveSession, type HostSession } from './session';

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const SUPABASE_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

export const syncConfigured = Boolean(SUPABASE_URL && SUPABASE_KEY);

export interface RequestRow {
  id: string;
  session_id: string;
  video_id: string;
  title: string;
  channel_title: string;
  thumbnail: string;
  duration_sec: number;
  requested_by: string;
  position: number;
  status: string;
  created_at: string;
}

let browserClient: SupabaseClient | null = null;

function anonClient() {
  if (!syncConfigured) throw new Error('Shared queue is not configured.');
  if (!browserClient) {
    browserClient = createClient(SUPABASE_URL!, SUPABASE_KEY!, {
      auth: { persistSession: false, autoRefreshToken: false }
    });
  }
  return browserClient;
}

// The host sends its key with every write. The database checks it.
function hostClient(hostKey: string) {
  if (!syncConfigured) throw new Error('Shared queue is not configured.');
  return createClient(SUPABASE_URL!, SUPABASE_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { 'x-host-key': hostKey } }
  });
}

export function rowToSong(row: RequestRow): QueuedSong {
  return {
    id: `${row.video_id}-${row.created_at}`,
    videoId: row.video_id,
    title: row.title || 'Untitled',
    channelTitle: row.channel_title || '',
    thumbnail: row.thumbnail || '',
    durationSec: Number(row.duration_sec) || 0,
    requestedBy: row.requested_by || undefined
  };
}

export async function createSession(): Promise<HostSession> {
  const client = anonClient();
  const session: HostSession = { id: randomToken(12), hostKey: randomToken(24) };
  const { error } = await client.from('sessions').insert({ id: session.id, host_key: session.hostKey });
  if (error) throw new Error(error.message);
  return session;
}

let sessionPromise: Promise<HostSession> | null = null;

/**
 * Returns the stored session when it is still open, or a new one.
 * The result is cached, so a double mount makes only one session.
 * When the service cannot be asked, the stored session is kept, so the
 * QR code of the party does not change for no reason.
 */
export function ensureSession(): Promise<HostSession> {
  if (!sessionPromise) {
    sessionPromise = (async () => {
      const stored = readSession();
      if (stored) {
        const open = await isSessionOpen(stored.id).catch(() => true);
        if (open) return stored;
      }
      const fresh = await createSession();
      saveSession(fresh);
      return fresh;
    })().catch((err) => {
      sessionPromise = null;
      throw err;
    });
  }
  return sessionPromise;
}

export function forgetSessionCache() {
  sessionPromise = null;
}

export async function isSessionOpen(sessionId: string): Promise<boolean> {
  const client = anonClient();
  const { data, error } = await client
    .from('session_status')
    .select('open')
    .eq('id', sessionId)
    .maybeSingle();
  if (error) throw new Error(error.message);
  return Boolean(data?.open);
}

export async function closeSession(session: HostSession) {
  const client = hostClient(session.hostKey);
  const { error } = await client.from('sessions').update({ open: false }).eq('id', session.id);
  if (error) throw new Error(error.message);
}

export async function fetchRequests(sessionId: string): Promise<RequestRow[]> {
  const client = anonClient();
  const { data, error } = await client
    .from('requests')
    .select('*')
    .eq('session_id', sessionId)
    .order('position', { ascending: true })
    .order('created_at', { ascending: true });
  if (error) throw new Error(error.message);
  return (data ?? []) as RequestRow[];
}

// The host pushes its queue to the service, so every phone shows the same order.
export async function mirrorQueue(session: HostSession, songs: QueuedSong[]) {
  const client = hostClient(session.hostKey);
  const rows = songs.map((song, index) => ({
    session_id: session.id,
    video_id: song.videoId,
    title: song.title,
    channel_title: song.channelTitle,
    thumbnail: song.thumbnail,
    duration_sec: song.durationSec,
    requested_by: song.requestedBy ?? '',
    position: index + 1,
    status: 'queued'
  }));

  if (rows.length > 0) {
    const { error } = await client.from('requests').upsert(rows, { onConflict: 'session_id,video_id' });
    if (error) throw new Error(error.message);
  }

  const keep = songs.map((song) => song.videoId);
  let removal = client.from('requests').delete().eq('session_id', session.id);
  if (keep.length > 0) removal = removal.not('video_id', 'in', `(${keep.join(',')})`);
  const { error: deleteError } = await removal;
  if (deleteError) throw new Error(deleteError.message);
}

export function subscribeToRequests(
  sessionId: string,
  onChange: (row: RequestRow | null) => void,
  onStatus?: (status: string) => void
) {
  const client = anonClient();
  const channel = client
    .channel(`requests-${sessionId}`)
    .on(
      'postgres_changes',
      { event: 'INSERT', schema: 'public', table: 'requests', filter: `session_id=eq.${sessionId}` },
      (payload) => onChange(payload.new as RequestRow)
    )
    .on(
      'postgres_changes',
      { event: 'DELETE', schema: 'public', table: 'requests', filter: `session_id=eq.${sessionId}` },
      () => onChange(null)
    )
    .subscribe((status) => onStatus?.(status));

  return () => {
    void client.removeChannel(channel);
  };
}

export type SendResult = 'ok' | 'duplicate' | 'closed';

// A phone adds one song. The unique key stops the same song twice.
export async function sendRequest(
  sessionId: string,
  video: VideoResult,
  singer: string
): Promise<SendResult> {
  const client = anonClient();
  const { error } = await client.from('requests').insert({
    session_id: sessionId,
    video_id: video.videoId,
    title: video.title,
    channel_title: video.channelTitle,
    thumbnail: video.thumbnail,
    duration_sec: video.durationSec,
    requested_by: singer.trim().slice(0, 40),
    position: 1000000,
    status: 'requested'
  });
  if (!error) return 'ok';
  if (error.code === '23505') return 'duplicate';
  if (error.code === '42501' || /row-level security|policy/i.test(error.message)) return 'closed';
  throw new Error(error.message);
}
