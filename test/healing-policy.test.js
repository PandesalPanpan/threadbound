import test from 'node:test';
import assert from 'node:assert/strict';
import { HEALING_RULES, passiveRecoveryProjection, resolveHealAction, resolvePassiveRecovery } from '../src/domain/HealingPolicy.js';
import { HuntService } from '../src/application/HuntService.js';
import { SQLiteGameRepository } from '../src/infrastructure/SQLiteGameRepository.js';

function setup() {
  const repository = new SQLiteGameRepository({ filename: ':memory:', idFactory: () => 'player-1' });
  const player = repository.getOrCreatePlayer({ threadedUserId: 'threaded-1', displayName: 'Test Adventurer' });
  const events = [];
  const service = new HuntService({
    repository,
    eventBus: { publish: (event) => events.push(event) },
    huntCooldownSeconds: 0,
  });
  return { repository, player, service, events };
}

function captureError(action) {
  try {
    action();
  } catch (error) {
    return error;
  }
  assert.fail('Expected action to throw.');
}

test('routine Heal consumes one potion and heals by the canonical bounded amount', () => {
  const { repository, player, service, events } = setup();
  repository.setPlayerHealth(player.id, 25);

  const recovery = service.heal(player.id);

  assert.equal(HEALING_RULES.healthPotionHeal, 8);
  assert.deepEqual(recovery, {
    healed: 8,
    currentHealth: 33,
    maxHealth: 40,
    consumableId: 'minor-health-potion',
    quantity: 0,
    healthPotions: 0,
  });
  assert.equal(repository.getPlayer(player.id).currentHealth, 33);
  assert.equal(events.at(-1).type, 'HealthPotionUsed');
  assert.equal(events.at(-1).healMethod, 'health_potion');
});

test('Heal is rejected at full health and when no potion is available', () => {
  const fullHealthError = captureError(() => resolveHealAction({ currentHealth: 40, maxHealth: 40, healthPotions: 1 }));
  assert.equal(fullHealthError.code, 'health_already_full');
  assert.match(fullHealthError.message, /full health/i);

  const noPotionError = captureError(() => resolveHealAction({ currentHealth: 20, maxHealth: 40, healthPotions: 0 }));
  assert.equal(noPotionError.code, 'no_health_potions');
  assert.match(noPotionError.message, /heal naturally/i);
});

test('routine Heal remains outside active dungeons while legacy potion route keeps its error code', () => {
  const activeRun = { id: 'legacy-run' };
  assert.throws(
    () => resolveHealAction({ activeRun, currentHealth: 20, maxHealth: 40, healthPotions: 1 }),
    (error) => error.code === 'heal_during_dungeon' && /Heal is only available/i.test(error.message),
  );

  const { repository, player, service } = setup();
  repository.getActiveRun = () => activeRun;
  assert.throws(
    () => service.useHealthPotion(player.id),
    (error) => error.code === 'potion_during_dungeon' && /Heal is only available/i.test(error.message),
  );
});

test('passive out-of-combat recovery projects 1% of Max HP every 6 seconds', () => {
  const now = Date.parse('2026-09-12T12:05:05.000Z');
  const projection = passiveRecoveryProjection({
    currentHealth: 37,
    maxHealth: 40,
    healthUpdatedAt: '2026-09-12T12:05:00.000Z',
    now,
  });

  assert.equal(HEALING_RULES.passiveRecoveryPercent, 1);
  assert.equal(HEALING_RULES.passiveRecoveryPercentSeconds, 6);
  // 40 Max HP heals one HP every 15 seconds.
  assert.deepEqual(projection, { nextHealthInSeconds: 10, fullHealthInSeconds: 40 });
});

test('passive recovery takes ten minutes from empty at any Max HP', () => {
  const start = Date.parse('2026-09-12T12:00:00.000Z');
  const at = (maxHealth, seconds) => resolvePassiveRecovery({ storedHealth: 0, maxHealth, healthUpdatedAt: new Date(start).toISOString(), now: start + seconds * 1000 }).currentHealth;
  for (const maxHealth of [1, 7, 40, 43, 100, 333, 1000]) {
    assert.equal(at(maxHealth, 0), 0);
    for (const percent of [1, 25, 50, 99]) assert.equal(at(maxHealth, percent * 6), Math.floor((maxHealth * percent) / 100), `${percent}% of ${maxHealth}`);
    assert.ok(at(maxHealth, 599) < maxHealth);
    assert.equal(at(maxHealth, 600), maxHealth);
    assert.equal(at(maxHealth, 86_400), maxHealth);
  }
});

test('saving recovered HP at any polling rate neither loses nor double counts progress', () => {
  const start = Date.parse('2026-09-12T12:00:00.000Z');
  for (const maxHealth of [7, 40, 43, 333]) {
    for (const stepMs of [250, 1000, 7100]) {
      let state = { currentHealth: 0, recoveredAt: new Date(start).toISOString() };
      for (let elapsed = stepMs; elapsed <= 540_000; elapsed += stepMs) {
        state = resolvePassiveRecovery({ storedHealth: state.currentHealth, maxHealth, healthUpdatedAt: state.recoveredAt, now: start + elapsed });
        const direct = resolvePassiveRecovery({ storedHealth: 0, maxHealth, healthUpdatedAt: new Date(start).toISOString(), now: start + elapsed });
        // Millisecond rounding may delay a whole HP by one poll, never add one.
        assert.ok(direct.currentHealth - state.currentHealth >= 0 && direct.currentHealth - state.currentHealth <= 1, `${maxHealth} HP, ${stepMs} ms`);
      }
      const last = resolvePassiveRecovery({ storedHealth: state.currentHealth, maxHealth, healthUpdatedAt: state.recoveredAt, now: start + 600_400 });
      assert.equal(last.currentHealth, maxHealth);
    }
  }
});

test('passive recovery survives missing, future, and SQLite-format timestamps', () => {
  const now = Date.parse('2026-09-12T12:01:00.000Z');
  assert.equal(resolvePassiveRecovery({ storedHealth: 5, maxHealth: 40, healthUpdatedAt: null, now }).currentHealth, 5);
  assert.equal(resolvePassiveRecovery({ storedHealth: 5, maxHealth: 40, healthUpdatedAt: '2026-09-12T13:00:00.000Z', now }).currentHealth, 5);
  assert.equal(resolvePassiveRecovery({ storedHealth: 5, maxHealth: 40, healthUpdatedAt: '2026-09-12 12:00:00', now }).currentHealth, 9);
});

test('passive recovery reports zero timers at full health', () => {
  assert.deepEqual(
    passiveRecoveryProjection({ currentHealth: 40, maxHealth: 40, healthUpdatedAt: '2026-09-12T12:00:00.000Z' }),
    { nextHealthInSeconds: 0, fullHealthInSeconds: 0 },
  );
});
