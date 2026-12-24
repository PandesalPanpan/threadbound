export const HEALING_RULES = Object.freeze({
  healthPotionHeal: 8,
  // 1% of max HP every 6 seconds: empty to full in 10 minutes at any max HP.
  passiveRecoveryPercent: 1,
  passiveRecoveryPercentSeconds: 6,
});

const FULL_RECOVERY_MS = (100 / HEALING_RULES.passiveRecoveryPercent) * HEALING_RULES.passiveRecoveryPercentSeconds * 1000;

function wholeNumber(value, fallback = 0) {
  const number = Number(value);
  return Number.isFinite(number) ? Math.floor(number) : fallback;
}

/**
 * Canonical routine Heal policy.
 *
 * Heal is intentionally simple: outside an active dungeon, a wounded player may
 * consume one health potion for a fixed bounded amount. Legacy tactical Mend is
 * a separate compatibility mechanic and must not leak into this policy.
 */
export function resolveHealAction({
  activeRun = null,
  currentHealth,
  maxHealth,
  healthPotions,
  potionQuantity = null,
  potionId = 'minor-health-potion',
  potionName = 'Minor Health Potion',
  potionHeal = HEALING_RULES.healthPotionHeal,
} = {}) {
  if (activeRun) {
    const error = new Error('Heal is only available outside an active dungeon.');
    error.code = 'heal_during_dungeon';
    throw error;
  }

  const current = Math.max(0, wholeNumber(currentHealth));
  const maximum = Math.max(1, wholeNumber(maxHealth, 1));
  const potions = Math.max(0, wholeNumber(potionQuantity == null ? healthPotions : potionQuantity));

  if (current >= maximum) {
    const error = new Error('You are already at full health.');
    error.code = 'health_already_full';
    throw error;
  }
  if (potions <= 0) {
    const error = new Error('You have no Health Potions available. Heal naturally over time or buy another potion.');
    error.code = 'no_health_potions';
    throw error;
  }

  const nextHealth = Math.min(maximum, current + Math.max(1, wholeNumber(potionHeal, HEALING_RULES.healthPotionHeal)));
  return Object.freeze({
    method: 'health_potion',
    potionId,
    potionName,
    potionHeal: Math.max(1, wholeNumber(potionHeal, HEALING_RULES.healthPotionHeal)),
    consumeHealthPotions: 1,
    healed: nextHealth - current,
    currentHealth: nextHealth,
    maxHealth: maximum,
    healthPotions: potions - 1,
  });
}

/**
 * A simple Dungeon may consume a real persisted potion only while it is paused
 * between encounters. The aggregate still owns the run transition; this policy
 * owns the bounded healing calculation and validation vocabulary.
 */
export function resolveDungeonPotionAction({
  activeRun = null,
  currentHealth,
  maxHealth,
  healthPotions,
  potionQuantity = null,
  potionId = 'minor-health-potion',
  potionName = 'Minor Health Potion',
  potionHeal = HEALING_RULES.healthPotionHeal,
} = {}) {
  if (!activeRun || activeRun.phase !== 'between_encounter' || activeRun.simpleCombat !== true) {
    const error = new Error('A health potion can only be used between Dungeon encounters.');
    error.code = 'potion_not_between_encounters';
    throw error;
  }

  const current = Math.max(0, wholeNumber(currentHealth));
  const maximum = Math.max(1, wholeNumber(maxHealth, 1));
  const potions = Math.max(0, wholeNumber(potionQuantity == null ? healthPotions : potionQuantity));
  if (current >= maximum) {
    const error = new Error('You are already at full Dungeon HP.');
    error.code = 'health_already_full';
    throw error;
  }
  if (potions <= 0) {
    const error = new Error('You have no Health Potions left.');
    error.code = 'no_health_potions';
    throw error;
  }

  const boundedHeal = Math.max(1, wholeNumber(potionHeal, HEALING_RULES.healthPotionHeal));
  const nextHealth = Math.min(maximum, current + boundedHeal);
  return Object.freeze({
    method: 'dungeon_health_potion',
    potionId,
    potionName,
    potionHeal: boundedHeal,
    consumeHealthPotions: 1,
    healed: nextHealth - current,
    currentHealth: nextHealth,
    maxHealth: maximum,
    healthPotions: potions - 1,
  });
}

function timestampMs(value) {
  if (value instanceof Date) return value.getTime();
  if (typeof value === 'number') return value;
  const text = String(value || '');
  return new Date(text.includes('T') ? text : `${text.replace(' ', 'T')}Z`).getTime();
}

/**
 * Lazy out-of-combat recovery. HP is stored as whole numbers with the moment
 * they were last true, so every writer must store `recoveredAt` next to
 * `currentHealth`: it is when the latest whole HP arrived, which keeps progress
 * toward the next HP instead of dropping it or paying it twice. Reading never
 * changes stored state, so polling cannot affect the result.
 */
export function resolvePassiveRecovery({ storedHealth, maxHealth, healthUpdatedAt, now = Date.now() } = {}) {
  const maximum = Math.max(1, wholeNumber(maxHealth, 1));
  const stored = Math.max(0, Math.min(maximum, wholeNumber(storedHealth)));
  const nowMs = timestampMs(now);
  const updatedMs = timestampMs(healthUpdatedAt);
  if (stored >= maximum || !Number.isFinite(updatedMs)) {
    return Object.freeze({ currentHealth: stored, recoveredAt: new Date(nowMs).toISOString() });
  }
  const elapsedMs = Math.min(FULL_RECOVERY_MS, Math.max(0, nowMs - updatedMs));
  const recovered = Math.floor((elapsedMs * maximum) / FULL_RECOVERY_MS);
  if (stored + recovered >= maximum) {
    return Object.freeze({ currentHealth: maximum, recoveredAt: new Date(nowMs).toISOString() });
  }
  return Object.freeze({
    currentHealth: stored + recovered,
    recoveredAt: new Date(updatedMs + Math.ceil((recovered * FULL_RECOVERY_MS) / maximum)).toISOString(),
  });
}

/** Time until the next whole HP and until full, for presentation. */
export function passiveRecoveryProjection({ currentHealth, maxHealth, healthUpdatedAt, now = Date.now() } = {}) {
  const current = Math.max(0, wholeNumber(currentHealth));
  const maximum = Math.max(1, wholeNumber(maxHealth, 1));
  if (current >= maximum) return Object.freeze({ nextHealthInSeconds: 0, fullHealthInSeconds: 0 });

  const msPerHealth = FULL_RECOVERY_MS / maximum;
  const updatedMs = timestampMs(healthUpdatedAt);
  const elapsedMs = Number.isFinite(updatedMs) ? Math.max(0, timestampMs(now) - updatedMs) : 0;
  const untilNextMs = msPerHealth - (elapsedMs % msPerHealth);

  return Object.freeze({
    nextHealthInSeconds: Math.max(1, Math.ceil(untilNextMs / 1000)),
    fullHealthInSeconds: Math.max(1, Math.ceil((untilNextMs + (maximum - current - 1) * msPerHealth) / 1000)),
  });
}
