// The host session is kept in localStorage, so the same QR code and queue
// service keeps working after a page refresh.

export interface HostSession {
  id: string;
  hostKey: string;
}

const SESSION_KEY = 'videoke.session';

export function randomToken(length = 14) {
  const bytes = new Uint8Array(length);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (byte) => (byte % 36).toString(36)).join('');
}

export function readSession(): HostSession | null {
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as HostSession;
    if (!parsed?.id || !parsed?.hostKey) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function saveSession(session: HostSession) {
  localStorage.setItem(SESSION_KEY, JSON.stringify(session));
}

export function clearSession() {
  localStorage.removeItem(SESSION_KEY);
}

export function requestUrl(sessionId: string) {
  return `${window.location.origin}/?add=${sessionId}`;
}

// The guest page is the same app, opened with ?add=<session>.
export function sessionFromLocation() {
  const params = new URLSearchParams(window.location.search);
  const value = params.get('add') ?? params.get('session');
  if (!value) return null;
  const trimmed = value.trim();
  return /^[a-z0-9]{6,32}$/i.test(trimmed) ? trimmed : null;
}
