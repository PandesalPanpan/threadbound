import { useEffect } from 'react';
import { api } from '../api/client.js';
import { useFight, usePlay } from '../screens/playContext.js';
import { Button, Figure } from '../screens/ui.jsx';
import './duels.css';

/** The Duel plays in chat, so go and watch it from the first step. */
function useAccept() {
  const { shell, navigate } = usePlay();
  return (challenge) => { navigate('home'); return shell.acceptDuel(challenge); };
}

/** Asks a player for a Duel, or shows where that stands. */
export function AskForDuel({ player, Tap = Button, ...look }) {
  const { shell } = usePlay();
  const accept = useAccept();
  const { received = [], sent = [] } = shell.dashboard?.duels || {};
  const theirs = received.find((challenge) => challenge.player.id === player.id);
  if (theirs) return <Tap {...look} primary tone="primary" disabled={shell.busy} onClick={() => accept(theirs)} testId={`duel-accept-${player.id}`}>Accept Duel</Tap>;
  const mine = sent.find((challenge) => challenge.player.id === player.id);
  if (mine) return <Tap {...look} disabled={shell.busy} onClick={() => shell.quick.cancelDuel(mine)} testId={`duel-cancel-${player.id}`}>Asked. Take back</Tap>;
  return <Tap {...look} primary tone="primary" disabled={shell.busy} onClick={() => shell.quick.askDuel(player)} testId={`duel-ask-${player.id}`}>Duel</Tap>;
}

const SHOWN_MS = 12_000;

/** Someone took your challenge while you were elsewhere. It says so, and leaves the result to the fight. */
function Fought({ duel }) {
  const { navigate } = usePlay();
  const fight = useFight(duel.duelId);
  const seen = () => api(`/api/duel-challenges/${encodeURIComponent(duel.id)}/seen`, { method: 'POST' }).catch(() => {});
  const { shell } = usePlay();
  const done = () => { void seen(); shell.forgetDuel(duel.id); };
  useEffect(() => {
    const timer = window.setTimeout(() => { if (!document.hidden) done(); }, SHOWN_MS);
    return () => window.clearTimeout(timer);
  }, [duel.id]);
  return <section className="duel-call" role="status" data-testid="duel-fought">
    <Figure entity={duel.player} size={52} base={false} />
    <p><strong>{duel.player.name}</strong> took your Duel</p>
    {fight ? <Button tone="primary" onClick={() => { done(); navigate({ view: 'fight', id: duel.duelId }); }} testId="duel-watch">Watch</Button> : <Button onClick={done}>OK</Button>}
  </section>;
}

/** Challenges that wait for you, one at a time, on every screen where you are free to answer. */
export function DuelCalls({ fallback = null }) {
  const { shell, route } = usePlay();
  const accept = useAccept();
  const { received = [], fought = [] } = shell.dashboard?.duels || {};
  if (['fight', 'dungeon', 'auto-hunt'].includes(route.view) || shell.hunting) return null;
  if (fought[0]) return <Fought key={fought[0].id} duel={fought[0]} />;
  const [challenge] = received;
  if (!challenge) return fallback;
  return <section className="duel-call" role="status" data-testid="duel-call">
    <Figure entity={challenge.player} size={52} base={false} />
    <p><strong>{challenge.player.name}</strong> wants a Duel<small>Level {challenge.player.level}{received.length > 1 ? `, and ${received.length - 1} more` : ''}</small></p>
    <Button disabled={shell.busy} onClick={() => shell.quick.declineDuel(challenge)} testId="duel-decline">Not now</Button>
    <Button tone="primary" disabled={shell.busy} onClick={() => accept(challenge)} testId="duel-accept">Duel</Button>
  </section>;
}
