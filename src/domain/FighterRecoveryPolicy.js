/**
 * Out-of-combat recovery for hired teammates: 1% of max HP every 6 seconds.
 * Everything that needs a teammate's current HP goes through `recoveredHp`, so
 * this file is the only place to change when the shared healing policy lands.
 */
export const FIGHTER_RECOVERY = Object.freeze({ percentPerStep: 1, stepSeconds: 6 });

/** A far-future timestamp: no time has passed, so nothing recovers during a run. */
export const RECOVERY_PAUSED_AT = '9999-12-31T00:00:00.000Z';

export function recoveredHp({ hp, maxHp, updatedAt, now }) {
  const maximum = Math.max(1, Math.floor(Number(maxHp) || 1));
  const current = Math.max(0, Math.min(maximum, Math.floor(Number(hp) || 0)));
  const elapsedMs = new Date(now).getTime() - new Date(updatedAt).getTime();
  if (!Number.isFinite(elapsedMs) || elapsedMs <= 0) return current;
  const steps = Math.floor(elapsedMs / (FIGHTER_RECOVERY.stepSeconds * 1000));
  return Math.min(maximum, current + Math.floor((maximum * steps * FIGHTER_RECOVERY.percentPerStep) / 100));
}
