import { useEffect, useState } from 'react';
import { formatDuration } from '../../shell/countdown.js';
import { PanelButton, RichCard } from '../common/RichCard.jsx';

/** Shown when a wounded player cannot fight: what they can do now, and when they are ready. */
export function RecoveryPanel({ dashboard, data, onCommand, busy = false }) {
  const character = dashboard?.character || {};
  const recovery = character.healthRecovery || {};
  const [elapsed, setElapsed] = useState(0);
  // Every dashboard refresh restarts the local count from the server's numbers.
  useEffect(() => {
    const started = Date.now();
    setElapsed(0);
    const timer = window.setInterval(() => setElapsed((Date.now() - started) / 1000), 1000);
    return () => window.clearInterval(timer);
  }, [recovery]);
  const health = Number(character.currentHealth || 0);
  const maxHealth = Number(character.maxHealth || 0);
  const ready = health > 0;
  const full = Math.max(0, Number(recovery.fullHealthInSeconds || 0) - elapsed);
  const command = data?.command === 'adventure' ? 'adventure' : 'hunt';
  const label = command === 'adventure' ? 'Adventure' : 'Hunt';
  const potions = (character.potions || []).filter((potion) => potion.unlocked !== false).reduce((total, potion) => total + Number(potion.quantity || 0), 0);
  const nextSeconds = Math.max(0, Number(recovery.nextHealthInSeconds || 0) - elapsed);
  return <RichCard kind="recovery" className="recovery-card" kicker="RECOVERY" title={ready ? `Ready to ${label}` : `Too wounded to ${label}`} testId="recovery-card">
    <div className="recovery-card__status"><strong data-testid="recovery-health">{health}/{maxHealth} HP</strong>
      {ready ? null : <span data-testid="recovery-ready-in">Can {label} in {formatDuration(nextSeconds)}</span>}
      {health < maxHealth ? <span>Full HP in {formatDuration(full)}</span> : null}</div>
    <div className="shell-card-actions">
      {health >= maxHealth ? null : potions > 0
        ? <PanelButton primary={!ready} disabled={busy} onClick={() => onCommand('heal')} testId="recovery-heal">Heal · {potions} potion{potions === 1 ? '' : 's'}</PanelButton>
        : <PanelButton primary={!ready} disabled={busy} onClick={() => onCommand('shop')} testId="recovery-shop">Buy potions</PanelButton>}
      <PanelButton primary={ready} disabled={busy || !ready} onClick={() => onCommand(command)} testId="recovery-continue">{label}</PanelButton>
    </div>
  </RichCard>;
}
