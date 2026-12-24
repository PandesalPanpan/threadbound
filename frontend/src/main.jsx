import { lazy, StrictMode, Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import { CodexApp } from './CodexApp.jsx';
import { GameShellApp } from './GameShellApp.jsx';
import './styles.css';

const ArenaCombatPrototypeApp = lazy(() => import('./ArenaCombatPrototypeApp.jsx').then((module) => ({ default: module.ArenaCombatPrototypeApp })));

const codexMode = ['/codex', '/codex-react'].includes(window.location.pathname) || new URLSearchParams(window.location.search).get('view') === 'codex';
// The server only serves this path outside production, so there is no query-string way in.
const arenaMode = window.location.pathname === '/arena-combat';

createRoot(document.getElementById('root')).render(<StrictMode>{codexMode ? <CodexApp /> : arenaMode ? <Suspense fallback={<main className="game-shell-loading" role="status">Loading the Arena Lab…</main>}><ArenaCombatPrototypeApp /></Suspense> : <GameShellApp />}</StrictMode>);
