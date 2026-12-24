import { resolvePassiveRecovery } from './HealingPolicy.js';

/** A far-future timestamp: no time has passed, so nothing recovers during a run. */
export const RECOVERY_PAUSED_AT = '9999-12-31T00:00:00.000Z';

/** Teammates heal by the same rule as the Hero. `recoveredAt` keeps partial progress. */
export function recoverTeammate({ hp, maxHp, updatedAt, now }) {
  const { currentHealth, recoveredAt } = resolvePassiveRecovery({ storedHealth: hp, maxHealth: maxHp, healthUpdatedAt: updatedAt, now: new Date(now).getTime() });
  return { hp: currentHealth, recoveredAt };
}
