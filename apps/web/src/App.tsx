import PartyPage from './pages/PartyPage';
import PlayerWindow from './pages/PlayerWindow';

export default function App() {
  const isPlayerWindow = new URLSearchParams(window.location.search).has('player');

  return (
    <div className="min-h-screen bg-gradient-to-b from-slate-950 via-slate-900 to-slate-950 text-slate-100">
      {isPlayerWindow ? <PlayerWindow /> : <PartyPage />}
    </div>
  );
}
