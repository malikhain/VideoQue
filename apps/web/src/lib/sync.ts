// Shared queue for phone requests, on Firebase Firestore.
//
// Data lives in one document per karaoke session, with one document per song:
//   sessions/{sessionId}                    -> { open: true }
//   sessions/{sessionId}/requests/{videoId} -> { videoId, title, ... position }
//
// The guest page and the host page both listen to the requests collection,
// so a song added on a phone shows up on the host screen in about a second.
// See firestore.rules for the write rules.

import { initializeApp, getApps, type FirebaseApp } from 'firebase/app';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  getFirestore,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  writeBatch,
  type Firestore
} from 'firebase/firestore';
import type { QueuedSong } from '../hooks/useQueue';
import type { VideoResult } from './youtube';
import { randomToken, readSession, saveSession, type HostSession } from './session';

const API_KEY = import.meta.env.VITE_FIREBASE_API_KEY as string | undefined;
const PROJECT_ID = import.meta.env.VITE_FIREBASE_PROJECT_ID as string | undefined;
const APP_ID = import.meta.env.VITE_FIREBASE_APP_ID as string | undefined;
const AUTH_DOMAIN = import.meta.env.VITE_FIREBASE_AUTH_DOMAIN as string | undefined;

export const syncConfigured = Boolean(API_KEY && PROJECT_ID && APP_ID);

export interface RequestRow {
  videoId: string;
  title: string;
  channelTitle: string;
  thumbnail: string;
  durationSec: number;
  requestedBy: string;
  position: number;
  status: string;
}

let app: FirebaseApp | null = null;
let store: Firestore | null = null;

function db() {
  if (!syncConfigured) throw new Error('Shared queue is not configured.');
  if (!store) {
    app = getApps()[0] ?? initializeApp({
      apiKey: API_KEY,
      projectId: PROJECT_ID,
      appId: APP_ID,
      authDomain: AUTH_DOMAIN
    });
    store = getFirestore(app);
  }
  return store;
}

const requestsPath = (sessionId: string) => collection(db(), 'sessions', sessionId, 'requests');
const requestsQuery = (sessionId: string) => query(requestsPath(sessionId), orderBy('position'));

export function rowToSong(row: RequestRow): QueuedSong {
  return {
    id: row.videoId,
    videoId: row.videoId,
    title: row.title || 'Untitled',
    channelTitle: row.channelTitle || '',
    thumbnail: row.thumbnail || '',
    durationSec: Number(row.durationSec) || 0,
    requestedBy: row.requestedBy || undefined
  };
}

export async function createSession(): Promise<HostSession> {
  const session: HostSession = { id: randomToken(12) };
  await setDoc(doc(db(), 'sessions', session.id), { open: true, createdAt: serverTimestamp() });
  return session;
}

export async function isSessionOpen(sessionId: string): Promise<boolean> {
  const snap = await getDoc(doc(db(), 'sessions', sessionId));
  return snap.exists() && snap.data()?.open === true;
}

export async function closeSession(session: HostSession) {
  await setDoc(doc(db(), 'sessions', session.id), { open: false }, { merge: true });
}

export async function fetchRequests(sessionId: string): Promise<RequestRow[]> {
  const snap = await getDocs(requestsQuery(sessionId));
  return snap.docs.map((item) => item.data() as RequestRow);
}

// The host pushes its queue, so every phone shows the same order.
export async function mirrorQueue(session: HostSession, songs: QueuedSong[]) {
  const batch = writeBatch(db());
  const keep = new Set(songs.map((song) => song.videoId));

  songs.forEach((song, index) => {
    batch.set(doc(requestsPath(session.id), song.videoId), {
      videoId: song.videoId,
      title: song.title,
      channelTitle: song.channelTitle,
      thumbnail: song.thumbnail,
      durationSec: song.durationSec,
      requestedBy: song.requestedBy ?? '',
      position: index + 1,
      status: 'queued',
      updatedAt: serverTimestamp()
    });
  });

  // Songs that left the host queue leave the phones too. A song that a phone
  // just added is left alone, so a fast delete cannot swallow it.
  const existing = await fetchRequests(session.id);
  existing.forEach((row) => {
    if (!keep.has(row.videoId) && row.status !== 'requested') {
      batch.delete(doc(requestsPath(session.id), row.videoId));
    }
  });

  await batch.commit();
}

export function subscribeToRequests(
  sessionId: string,
  onChange: (rows: RequestRow[]) => void,
  onStatus?: (status: 'live' | 'error') => void
) {
  return onSnapshot(
    requestsQuery(sessionId),
    (snap) => {
      onChange(snap.docs.map((item) => item.data() as RequestRow));
      onStatus?.('live');
    },
    () => onStatus?.('error')
  );
}

export type SendResult = 'ok' | 'duplicate' | 'closed';

// A phone adds one song. The document id is the video id, so one song
// can be in a session only once.
export async function sendRequest(
  sessionId: string,
  video: VideoResult,
  singer: string
): Promise<SendResult> {
  const ref = doc(requestsPath(sessionId), video.videoId);
  const existing = await getDoc(ref);
  if (existing.exists()) return 'duplicate';

  try {
    await setDoc(ref, {
      videoId: video.videoId,
      title: video.title,
      channelTitle: video.channelTitle,
      thumbnail: video.thumbnail,
      durationSec: video.durationSec,
      requestedBy: singer.trim().slice(0, 40),
      position: 1000000,
      status: 'requested',
      updatedAt: serverTimestamp()
    });
    return 'ok';
  } catch (err) {
    if (err instanceof Error && /permission|insufficient/i.test(err.message)) return 'closed';
    throw err;
  }
}

let sessionPromise: Promise<HostSession> | null = null;

/**
 * Returns the stored session when it is still open, or a new one.
 * The result is cached, so a double mount makes only one session.
 * When the service cannot be asked, the stored session is kept.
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
