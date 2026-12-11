import PartyPage from './pages/PartyPage';
import PlayerWindow from './pages/PlayerWindow';
import RequestPage from './pages/RequestPage';
import { sessionFromLocation } from './lib/session';

export default function App() {
  const params = new URLSearchParams(window.location.search);
  const isPlayerWindow = params.has('player');
  const guestSession = sessionFromLocation();

  if (isPlayerWindow) return <PlayerWindow />;
  if (guestSession) return <RequestPage sessionId={guestSession} />;
  return <PartyPage />;
}
