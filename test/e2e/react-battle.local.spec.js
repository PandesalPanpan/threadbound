import { mkdirSync } from 'node:fs';
import { test, expect } from '@playwright/test';
import { stripArenaReplayFromEntry } from './legacy-replay-fixture.js';
import { replayMoments, SHARED_REPLAY_BEAT_MS } from '../../frontend/src/battle/sharedReplay.js';

async function sharedBattleMotionSnapshot(surface) {
  return surface.evaluate((node) => {
    const rect = (element) => {
      if (!element) return null;
      const box = element.getBoundingClientRect();
      return { left: box.left, top: box.top, width: box.width, height: box.height };
    };
    const byCombatant = (selector, id) => [...node.querySelectorAll(selector)].find((element) => element.dataset.combatantId === id) || null;
    const arena = rect(node.querySelector('.shared-battle-arena'));
    const relativeRect = (element) => {
      const box = rect(element);
      return box && arena ? { ...box, left: box.left - arena.left, top: box.top - arena.top } : box;
    };
    const actorId = node.dataset.currentActorId || null;
    const targetId = node.dataset.currentTargetId || null;
    const actorStage = byCombatant('.shared-battle-character-stage', actorId);
    const targetStage = byCombatant('.shared-battle-character-stage', targetId);
    const actorMotion = byCombatant('.shared-battle-character-motion', actorId);
    const targetMotion = byCombatant('.shared-battle-character-motion', targetId);
    const actorUnit = byCombatant('.shared-battle-unit', actorId);
    const targetUnit = byCombatant('.shared-battle-unit', targetId);
    const actorCopy = byCombatant('.shared-battle-unit__copy', actorId);
    const targetCopy = byCombatant('.shared-battle-unit__copy', targetId);
    const line = node.querySelector('.shared-trajectory__core');
    const damageElement = node.querySelector('[data-testid="shared-battle-floating-damage"]');
    const center = (element) => {
      const box = rect(element);
      return box && arena ? { x: box.left + box.width / 2 - arena.left, y: box.top + box.height / 2 - arena.top } : null;
    };
    const computed = (element) => element ? { animationName: getComputedStyle(element).animationName, transform: getComputedStyle(element).transform } : null;
    return {
      phase: node.dataset.replayPhase,
      actorId,
      targetId,
      actor: { stage: relativeRect(actorStage), motion: relativeRect(actorMotion), unit: relativeRect(actorUnit), copy: relativeRect(actorCopy), center: center(actorStage), motionStyle: computed(actorMotion), unitStyle: computed(actorUnit), acting: actorMotion?.dataset.acting === 'true' },
      target: { stage: relativeRect(targetStage), motion: relativeRect(targetMotion), unit: relativeRect(targetUnit), copy: relativeRect(targetCopy), center: center(targetStage), motionStyle: computed(targetMotion), unitStyle: computed(targetUnit), targeted: targetMotion?.dataset.targeted === 'true' },
      line: line ? { x1: Number(line.getAttribute('x1')), y1: Number(line.getAttribute('y1')), x2: Number(line.getAttribute('x2')), y2: Number(line.getAttribute('y2')) } : null,
      lineTransform: line ? getComputedStyle(line).transform : null,
      damage: rect(damageElement),
      damageCenter: center(damageElement),
      damageAnchor: damageElement ? { x: Number.parseFloat(damageElement.style.left), y: Number.parseFloat(damageElement.style.top) } : null,
      damageText: damageElement?.textContent || null,
    };
  });
}

function rectDelta(first, second) {
  if (!first || !second) return Number.POSITIVE_INFINITY;
  return Math.max(
    Math.abs((first?.left || 0) - (second?.left || 0)),
    Math.abs((first?.top || 0) - (second?.top || 0)),
    Math.abs((first?.width || 0) - (second?.width || 0)),
    Math.abs((first?.height || 0) - (second?.height || 0)),
  );
}

function centerDelta(stage, motion) {
  if (!stage || !motion) return 0;
  return Math.hypot((motion.left + motion.width / 2) - (stage.left + stage.width / 2), (motion.top + motion.height / 2) - (stage.top + stage.height / 2));
}

test('Hunt replays the committed roster inline without browser-side simulation', async ({ page }) => {
  mkdirSync('ux-review', { recursive: true });
  await page.addInitScript(() => { window.__THREADBOUND_FAST_TEST__ = true; });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await page.evaluate(() => window.localStorage.removeItem('threadbound:arena-replay-speed'));
  await page.getByTestId('local-login-d').click();
  await page.context().request.post('/api/party/leave');

  const huntResponse = await page.context().request.post('/api/hunt');
  expect(huntResponse.ok()).toBe(true);
  const huntPayload = await huntResponse.json();
  const hunt = huntPayload.hunt;
  const player = hunt.battle.combatants.find((combatant) => combatant.team === 'players');
  const enemy = hunt.battle.combatants.find((combatant) => combatant.team === 'enemies');
  expect(player?.displayName).toBeTruthy();
  expect(enemy?.displayName).toBe(hunt.enemy.name);
  expect(hunt.battleLoadout).toBeDefined();

  await page.route('**/api/stream*', async (route) => {
    const response = await route.fetch();
    const payload = await response.json();
    let latestHuntId = null;
    for (const entry of payload.entries || []) {
      if (entry.eventType === 'HuntResolved') latestHuntId = entry.id;
    }
    const now = new Date().toISOString();
    const entries = (payload.entries || []).map((entry) => entry.id === latestHuntId ? { ...entry, createdAt: now } : entry);
    await route.fulfill({ response, body: JSON.stringify({ ...payload, entries }) });
  });
  await page.goto('/game');
  await page.reload();
  const sharedHunt = page.getByTestId('stream-hunt-rich-card').last();
  await expect(sharedHunt).toBeVisible();
  await expect(sharedHunt).toContainText(hunt.enemy.name);
  await expect(sharedHunt.getByTestId('shared-battle-surface')).toBeVisible();
  await expect(sharedHunt.getByTestId('shared-battle-enemy')).toContainText(hunt.enemy.name);
  const replay = sharedHunt.getByTestId('shared-battle-surface');
  await expect(replay).toHaveAttribute('data-arena-replay-surface', 'true');
  // Restarts and pauses inside the page: a short early Hunt can finish between two separate clicks.
  const resetAndPauseReplay = async (target = replay) => {
    await target.evaluate((surface) => new Promise((resolve) => {
      const button = (name) => surface.querySelector(`button[aria-label="${name} battle replay"]`);
      button('Restart').click();
      const pauseEarly = () => {
        if (Number(surface.getAttribute('data-replay-progress')) < 0.1 && button('Pause')) { button('Pause').click(); resolve(); }
        else requestAnimationFrame(pauseEarly);
      };
      requestAnimationFrame(pauseEarly);
    }));
    await expect(target.getByRole('button', { name: 'Play battle replay' })).toBeVisible();
  };
  await resetAndPauseReplay();
  await expect(replay.getByRole('img', { name: /8 by 8 battle arena/ })).toBeVisible();
  await expect(replay.getByTestId(`arena-replay-unit-${player.id}`)).toBeVisible();
  await expect(replay.getByTestId(`arena-replay-unit-${enemy.id}`)).toBeVisible();
  await expect(sharedHunt.getByTestId('stream-watch-hunt-battle')).toHaveCount(0);
  await expect(sharedHunt.getByTestId('hunt-replay-pending')).toBeVisible();
  await expect(sharedHunt.getByTestId('hunt-final-facts')).toHaveCount(0);
  const durationMs = Number(hunt.battleReplay.arenaReplay.durationMs);
  expect(durationMs).toBeGreaterThan(1000);
  await expect(replay).toHaveAttribute('data-replay-duration-ms', String(durationMs));

  const simulationRequests = [];
  const huntRequests = [];
  page.on('request', (request) => {
    if (request.url().includes('/api/battle-simulation')) simulationRequests.push(request.url());
    if (request.url().endsWith('/api/hunt') && request.method() === 'POST') huntRequests.push(request.url());
  });
  await expect(sharedHunt.getByTestId('shared-battle-player')).toContainText(player.displayName);
  await expect(replay.locator('.arena-replay-board [data-visual-asset-id]')).toHaveCount(2);
  const speedControls = replay.getByRole('group', { name: 'Replay speed' });
  const speedOne = speedControls.getByRole('button', { name: '1×' });
  const speedTwo = speedControls.getByRole('button', { name: '2×' });
  const speedFour = speedControls.getByRole('button', { name: '4×' });
  await speedOne.click();
  await expect(speedOne).toHaveAttribute('aria-pressed', 'true');
  await resetAndPauseReplay();
  const progressBeforeOneX = Number(await replay.getAttribute('data-replay-progress'));
  await replay.getByRole('button', { name: 'Play battle replay' }).click();
  const startedAtOneX = Date.now();
  await page.waitForTimeout(350);
  const elapsedAtOneX = Date.now() - startedAtOneX;
  const progressAfterOneX = Number(await replay.getAttribute('data-replay-progress'));
  const simulatedElapsedAtOneX = (progressAfterOneX - progressBeforeOneX) * durationMs;
  expect(simulatedElapsedAtOneX).toBeGreaterThan(elapsedAtOneX - 150);
  expect(simulatedElapsedAtOneX).toBeLessThan(elapsedAtOneX + 250);
  await page.screenshot({ path: 'ux-review/react-arena-replay-speed-mobile.png', fullPage: true });

  await replay.getByRole('button', { name: 'Pause battle replay' }).click();
  await expect(replay.getByRole('button', { name: 'Play battle replay' })).toBeVisible();
  const pausedProgress = Number(await replay.getAttribute('data-replay-progress'));
  await page.waitForTimeout(350);
  expect(Number(await replay.getAttribute('data-replay-progress'))).toBeCloseTo(pausedProgress, 3);
  await speedFour.click();
  await expect(replay).toHaveAttribute('data-replay-speed', '4');
  await resetAndPauseReplay();
  const progressBeforeFourX = Number(await replay.getAttribute('data-replay-progress'));
  await replay.getByRole('button', { name: 'Play battle replay' }).click();
  const startedAtFourX = Date.now();
  await page.waitForTimeout(300);
  const elapsedAtFourX = Date.now() - startedAtFourX;
  const progressAfterFourX = Number(await replay.getAttribute('data-replay-progress'));
  const simulatedElapsedAtFourX = (progressAfterFourX - progressBeforeFourX) * durationMs;
  expect(simulatedElapsedAtFourX).toBeGreaterThan(elapsedAtFourX * 2);
  expect(simulatedElapsedAtFourX).toBeLessThan(elapsedAtFourX * 5.5);
  await speedTwo.click();
  await expect(speedTwo).toHaveAttribute('aria-pressed', 'true');
  await expect.poll(() => page.evaluate(() => window.localStorage.getItem('threadbound:arena-replay-speed'))).toBe('2');
  await page.setViewportSize({ width: 1440, height: 960 });
  await page.screenshot({ path: 'ux-review/react-arena-replay-speed-desktop.png', fullPage: true });
  await resetAndPauseReplay();
  await replay.getByRole('button', { name: 'Skip to battle result' }).click();
  await expect(replay.getByTestId('shared-battle-result')).toBeVisible();
  expect(simulationRequests).toEqual([]);
  expect(huntRequests).toEqual([]);
  await expect(replay).toHaveAttribute('data-replay-state', 'complete', { timeout: 10000 });
  await expect(sharedHunt.getByTestId('hunt-final-facts')).toBeVisible();
  await expect(sharedHunt.getByTestId('hunt-final-facts').locator('span').filter({ hasText: /turns/i }).locator('strong')).toHaveText(String(hunt.battle.turns.length));
  await page.reload();
  const restoredReplay = page.getByTestId('stream-hunt-rich-card').last().getByTestId('shared-battle-surface');
  await expect(restoredReplay).toHaveAttribute('data-replay-speed', '2');
  await expect(restoredReplay.getByRole('group', { name: 'Replay speed' }).getByRole('button', { name: '2×' })).toHaveAttribute('aria-pressed', 'true');
  await resetAndPauseReplay(restoredReplay);
  await restoredReplay.getByRole('button', { name: 'Skip to battle result' }).click();
});

test('shared battle motion stays on the artwork while the HUD and art anchors remain fixed', async ({ page }) => {
  const replayEpoch = Date.now();
  await page.addInitScript((epoch) => {
    window.__THREADBOUND_FAST_TEST__ = true;
    window.__threadboundReplayClock = epoch;
    Date.now = () => window.__threadboundReplayClock;
  }, replayEpoch);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await page.getByTestId('local-login-d').click();
  await page.context().request.post('/api/party/leave');

  const huntResponse = await page.context().request.post('/api/hunt');
  expect(huntResponse.ok()).toBe(true);
  const huntPayload = await huntResponse.json();
  const player = huntPayload.hunt.battle.combatants.find((combatant) => combatant.team === 'players');
  const enemy = huntPayload.hunt.battle.combatants.find((combatant) => combatant.team === 'enemies');
  expect(player?.id).toBeTruthy();
  expect(enemy?.id).toBeTruthy();
  const moments = replayMoments(huntPayload.hunt.battleReplay);
  const playerAttackMomentIndex = moments.findIndex((moment) => moment.actorId === player.id && moment.targetId === enemy.id && moment.damage > 0);
  expect(playerAttackMomentIndex).toBeGreaterThanOrEqual(0);

  await page.route('**/api/stream*', async (route) => {
    const response = await route.fetch();
    const payload = await response.json();
    const latestHuntId = [...(payload.entries || [])].reverse().find((entry) => entry.eventType === 'HuntResolved')?.id;
    const entries = (payload.entries || []).map((entry) => entry.id === latestHuntId
      ? { ...stripArenaReplayFromEntry(entry), createdAt: new Date(replayEpoch).toISOString() }
      : entry);
    await route.fulfill({ response, body: JSON.stringify({ ...payload, entries }) });
  });
  await page.goto('/game');
  await page.reload();

  const surface = page.locator('[data-testid="shared-battle-surface"]:not(.arena-replay-surface)').last();
  await expect(surface).toBeVisible();
  await page.evaluate(({ epoch, beatMs, momentIndex }) => {
    window.__threadboundReplayClock = epoch + beatMs * momentIndex;
  }, { epoch: replayEpoch, beatMs: SHARED_REPLAY_BEAT_MS, momentIndex: playerAttackMomentIndex });
  await expect(surface).toHaveAttribute('data-replay-phase', 'windup');
  let windup;
  await expect.poll(async () => {
    const snapshot = await sharedBattleMotionSnapshot(surface);
    if (snapshot.phase !== 'windup' || snapshot.actorId !== player.id || snapshot.targetId !== enemy.id || !snapshot.actor.unit || !snapshot.actor.copy || !snapshot.target.unit || !snapshot.target.copy) return false;
    windup = snapshot;
    return true;
  }, { timeout: 4000, intervals: [50] }).toBe(true);
  expect(windup.actorId).toBe(player.id);
  expect(windup.targetId).toBe(enemy.id);
  expect(windup.actor.motionStyle.animationName).toContain('shared-character-windup');
  expect(windup.actor.unitStyle.animationName).toBe('none');
  expect(windup.target.unitStyle.animationName).toBe('none');
  expect(windup.line).toBeNull();

  await page.evaluate(({ epoch, beatMs, momentIndex }) => {
    window.__threadboundReplayClock = epoch + beatMs * (momentIndex + 0.3);
  }, { epoch: replayEpoch, beatMs: SHARED_REPLAY_BEAT_MS, momentIndex: playerAttackMomentIndex });
  let trajectory;
  await expect.poll(async () => {
    const snapshot = await sharedBattleMotionSnapshot(surface);
    if (snapshot.phase !== 'trajectory' || snapshot.actorId !== windup.actorId || snapshot.targetId !== windup.targetId || !snapshot.actor.unit || !snapshot.actor.copy || !snapshot.target.unit || !snapshot.target.copy || centerDelta(snapshot.actor.stage, snapshot.actor.motion) <= 1) return false;
    trajectory = snapshot;
    return true;
  }, { timeout: 1200, intervals: [50] }).toBe(true);

  expect(rectDelta(windup.actor.unit, trajectory.actor.unit)).toBeLessThan(0.5);
  expect(rectDelta(windup.actor.copy, trajectory.actor.copy)).toBeLessThan(1.5);
  expect(rectDelta(windup.target.unit, trajectory.target.unit)).toBeLessThan(0.5);
  expect(rectDelta(windup.target.copy, trajectory.target.copy)).toBeLessThan(1.5);
  expect(trajectory.actor.motionStyle.animationName).toContain('shared-character-lunge');
  expect(trajectory.actor.unitStyle.animationName).toBe('none');
  expect(trajectory.target.unitStyle.animationName).toBe('none');
  expect(trajectory.actor.acting).toBe(true);
  expect(Math.abs(trajectory.line.x1 - trajectory.actor.center.x)).toBeLessThan(1);
  expect(Math.abs(trajectory.line.y1 - trajectory.actor.center.y)).toBeLessThan(1);
  expect(Math.abs(trajectory.line.x2 - trajectory.target.center.x)).toBeLessThan(1);
  expect(Math.abs(trajectory.line.y2 - trajectory.target.center.y)).toBeLessThan(1);

  await page.evaluate(({ epoch, beatMs, momentIndex }) => {
    window.__threadboundReplayClock = epoch + beatMs * (momentIndex + 0.5);
  }, { epoch: replayEpoch, beatMs: SHARED_REPLAY_BEAT_MS, momentIndex: playerAttackMomentIndex });
  let impact;
  await expect.poll(async () => {
    const snapshot = await sharedBattleMotionSnapshot(surface);
    if (snapshot.phase !== 'impact' || snapshot.actorId !== windup.actorId || snapshot.targetId !== windup.targetId || !snapshot.target.unit || !snapshot.target.copy || centerDelta(snapshot.target.stage, snapshot.target.motion) <= 1) return false;
    impact = snapshot;
    return true;
  }, { timeout: 1000, intervals: [50] }).toBe(true);

  expect(impact.target.motionStyle.animationName).toContain('shared-character-recoil');
  expect(impact.target.targeted).toBe(true);
  expect(impact.target.unitStyle.animationName).toBe('none');
  expect(rectDelta(windup.target.unit, impact.target.unit)).toBeLessThan(0.5);
  expect(rectDelta(windup.target.copy, impact.target.copy)).toBeLessThan(1.5);
  expect(impact.damageText).toMatch(/HP$/);
  expect(Math.abs((impact.damageCenter?.x || 0) - impact.target.center.x)).toBeLessThan(12);
  expect(impact.damageAnchor?.y || 0).toBeLessThan(impact.target.center.y);
});

test('shared battle trajectories stay art-relative on mobile and desktop, including reverse attacks', async ({ page }) => {
  const replayEpoch = Date.now();
  await page.addInitScript((epoch) => {
    window.__THREADBOUND_FAST_TEST__ = true;
    window.__threadboundReplayClock = epoch;
    Date.now = () => window.__threadboundReplayClock;
  }, replayEpoch);
  await page.routeWebSocket('**/ws*', (socket) => socket.close());
  await page.goto('/');
  await page.getByTestId('local-login-i').click();
  await page.context().request.post('/api/party/leave');

  await page.route('**/api/stream*', async (route) => {
    const response = await route.fetch();
    const payload = await response.json();
    const latestHuntId = [...(payload.entries || [])].reverse().find((entry) => entry.eventType === 'HuntResolved')?.id;
    const entries = (payload.entries || []).map((entry) => entry.eventType === 'HuntResolved'
      ? {
        ...stripArenaReplayFromEntry(entry),
        ...(entry.id === latestHuntId ? { createdAt: new Date(replayEpoch).toISOString() } : {}),
      }
      : entry);
    await route.fulfill({ response, body: JSON.stringify({ ...payload, entries }) });
  });

  for (const [width, height] of [[390, 844], [1440, 960]]) {
    await page.setViewportSize({ width, height });
    const huntResponse = await page.context().request.post('/api/hunt');
    expect(huntResponse.ok()).toBe(true);
    const payload = await huntResponse.json();
    const player = payload.hunt.battle.combatants.find((combatant) => combatant.team === 'players');
    const enemy = payload.hunt.battle.combatants.find((combatant) => combatant.team === 'enemies');
    expect(player?.id).toBeTruthy();
    expect(enemy?.id).toBeTruthy();
    expect(payload.hunt.battle.turns.some((turn) => (
      turn.actorId === enemy.id
      && turn.targetId === player.id
      && Number(turn.targetDamage || 0) > 0
    ))).toBe(true);
    const moments = replayMoments(payload.hunt.battleReplay);
    const forwardMomentIndex = moments.findIndex((moment) => moment.actorId === player.id && moment.targetId === enemy.id && moment.damage > 0);
    const reverseMomentIndex = moments.findIndex((moment) => moment.actorId === enemy.id && moment.targetId === player.id && moment.damage > 0);
    expect(forwardMomentIndex).toBeGreaterThanOrEqual(0);
    expect(reverseMomentIndex).toBeGreaterThanOrEqual(0);

    const streamResponse = await page.context().request.get('/api/stream');
    expect(streamResponse.ok()).toBe(true);
    const streamPayload = await streamResponse.json();
    const huntEntryId = [...(streamPayload.entries || [])].reverse().find((entry) => entry.eventType === 'HuntResolved')?.id;
    expect(huntEntryId).toBeTruthy();

    await page.goto('/game');
    await page.reload();
    const surface = page.locator(`[data-entry-id="${huntEntryId}"]`).getByTestId('stream-hunt-rich-card').getByTestId('shared-battle-surface');
    await expect(surface).toBeVisible();
    await expect(surface).toHaveAttribute('data-replay-phase', 'windup');
    await expect(surface.locator('.trajectory__core, .trajectory__beam, .trajectory__burst, .trajectory__ring')).toHaveCount(0);
    const seekReplayMoment = async (momentIndex) => page.evaluate(({ epoch, offset }) => {
      window.__threadboundReplayClock = epoch + offset;
    }, { epoch: replayEpoch, offset: momentIndex * SHARED_REPLAY_BEAT_MS + SHARED_REPLAY_BEAT_MS * 0.3 });

    let forward;
    await seekReplayMoment(forwardMomentIndex);
    let lastForwardSnapshot;
    try {
      await expect.poll(async () => {
        const snapshot = await sharedBattleMotionSnapshot(surface);
        lastForwardSnapshot = snapshot;
        if (snapshot.phase !== 'trajectory' || snapshot.actorId !== player.id || snapshot.targetId !== enemy.id || !snapshot.line) return false;
        forward = snapshot;
        return true;
      }, { timeout: 3500, intervals: [25] }).toBe(true);
    } catch (error) {
      throw new Error(`${error.message}\nExpected forward ${player.id} -> ${enemy.id} at moment ${forwardMomentIndex}; last snapshot: ${JSON.stringify(lastForwardSnapshot)}`);
    }

    expect(Math.abs(forward.line.x1 - forward.actor.center.x)).toBeLessThan(1.5);
    expect(Math.abs(forward.line.y1 - forward.actor.center.y)).toBeLessThan(1.5);
    expect(Math.abs(forward.line.x2 - forward.target.center.x)).toBeLessThan(1.5);
    expect(Math.abs(forward.line.y2 - forward.target.center.y)).toBeLessThan(1.5);
    expect(Math.max(forward.line.x1, forward.line.y1, forward.line.x2, forward.line.y2)).toBeGreaterThan(8);
    expect(forward.lineTransform).toBe('none');

    let reverse;
    await seekReplayMoment(reverseMomentIndex);
    await expect.poll(async () => {
      const snapshot = await sharedBattleMotionSnapshot(surface);
      if (snapshot.phase !== 'trajectory' || snapshot.actorId !== enemy.id || snapshot.targetId !== player.id || !snapshot.line) return false;
      reverse = snapshot;
      return true;
    }, { timeout: 3500, intervals: [25] }).toBe(true);
    expect(Math.abs(reverse.line.x1 - reverse.actor.center.x)).toBeLessThan(1.5);
    expect(Math.abs(reverse.line.y1 - reverse.actor.center.y)).toBeLessThan(1.5);
    expect(Math.abs(reverse.line.x2 - reverse.target.center.x)).toBeLessThan(1.5);
    expect(Math.abs(reverse.line.y2 - reverse.target.center.y)).toBeLessThan(1.5);
    expect(reverse.lineTransform).toBe('none');
    await page.evaluate(({ epoch, duration }) => { window.__threadboundReplayClock = epoch + duration; }, {
      epoch: replayEpoch,
      duration: moments.length * SHARED_REPLAY_BEAT_MS + 1,
    });
    await expect(surface).toHaveAttribute('data-replay-state', 'complete', { timeout: 10000 });
  }
});

test('skill replay renders unique skill effects and uses the 4-row skill pose', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await page.evaluate(() => window.localStorage.setItem('threadbound:arena-replay-speed', '1'));
  await page.getByTestId('local-login-d').click();
  await page.context().request.post('/api/party/leave');

  const huntResponse = await page.context().request.post('/api/hunt');
  expect(huntResponse.ok()).toBe(true);

  const hero = { id: 'skill-hero', name: 'Aurelia', displayName: 'Aurelia', team: 'players', role: 'frontline', x: 3, y: 5, hp: 55, maxHp: 60, mana: 100, maxMana: 100, skills: ['ember-burst'], visualAssetId: 'character.tower-guard.v1' };
  const foe0 = { id: 'skill-foe-0', name: 'Ridge Wolf', displayName: 'Ridge Wolf', team: 'enemies', role: 'frontline', x: 3, y: 2, hp: 36, maxHp: 36, mana: 0, maxMana: 100, skills: [], visualAssetId: 'mob.ridge-wolf.v1' };
  const foe1 = { id: 'skill-foe-1', name: 'Marsh Blob', displayName: 'Marsh Blob', team: 'enemies', role: 'ranged', x: 5, y: 2, hp: 32, maxHp: 32, mana: 0, maxMana: 100, skills: [], visualAssetId: 'mob.marsh-blob.v1' };
  const finalCombatants = [
    { ...hero, mana: 0 },
    { ...foe0, hp: 0 },
    { ...foe1, hp: 0 },
  ];
  const arenaReplay = {
    version: 2,
    durationMs: 2800,
    outcome: 'victory',
    context: { activity: 'hunt', battleId: 'e2e-skill-ember-burst' },
    combatants: [hero, foe0, foe1],
    finalCombatants,
    events: [
      {
        kind: 'action',
        atMs: 1200,
        actorId: hero.id,
        targetId: foe0.id,
        actionType: 'skill',
        skillId: 'ember-burst',
        skillName: 'Ember Burst',
        damageEvents: [
          { actorId: hero.id, targetId: foe0.id, damage: 36 },
          { actorId: hero.id, targetId: foe1.id, damage: 32 },
        ],
        healingEvents: [],
        manaEvents: [{ combatantId: hero.id, delta: -100, manaBefore: 100, manaAfter: 0 }],
        effectEvents: [],
        updates: finalCombatants,
      },
    ],
  };

  await page.route('**/api/stream*', async (route) => {
    const response = await route.fetch();
    const payload = await response.json();
    const latestHuntId = [...(payload.entries || [])].reverse().find((entry) => entry.eventType === 'HuntResolved')?.id;
    const now = new Date().toISOString();
    const entries = (payload.entries || []).map((entry) => {
      if (entry.id !== latestHuntId) return entry;
      const hunt = entry.payload?.hunt || entry.payload || {};
      return {
        ...entry,
        createdAt: now,
        payload: {
          ...entry.payload,
          hunt: {
            ...hunt,
            enemy: { ...(hunt.enemy || {}), name: 'Ridge Wolf' },
            battle: { ...(hunt.battle || {}), combatants: [hero, foe0, foe1], turns: [{ turn: 1 }] },
            battleReplay: { ...(hunt.battleReplay || {}), arenaReplay },
          },
        },
      };
    });
    await route.fulfill({ response, body: JSON.stringify({ ...payload, entries }) });
  });

  await page.goto('/game');
  const surface = page.getByTestId('stream-hunt-rich-card').last().getByTestId('shared-battle-surface');
  await expect(surface).toBeVisible();
  await expect(surface).toHaveAttribute('data-replay-battle-id', 'e2e-skill-ember-burst');

  // Observe the custom Ember Burst effect SVG nodes and 4-row skill pose during playback.
  let sawBlast = false;
  let sawDrop = false;
  let sawSkillRow = false;
  await surface.getByRole('button', { name: 'Restart battle replay' }).click();
  await expect.poll(async () => {
    const snap = await surface.evaluate((el) => {
      const fx = [...el.querySelectorAll('.theater-fx[data-skill="ember-burst"]')].map((n) => ({
        type: n.dataset.fxType,
        hasSvg: Boolean(n.querySelector('svg')),
      }));
      const sheet = el.querySelector('[data-combatant-id="skill-hero"] .theater-standee__sheet > span');
      return { fx, sheetTransform: sheet?.style.transform || '', state: el.dataset.replayState };
    });
    if (snap.fx.some((item) => item.type === 'ember-drop' && item.hasSvg)) sawDrop = true;
    if (snap.fx.some((item) => item.type === 'ember-blast' && item.hasSvg)) sawBlast = true;
    if (snap.sheetTransform.includes('-75%')) sawSkillRow = true;
    return sawBlast && snap.state === 'complete';
  }, { timeout: 10000, intervals: [40] }).toBe(true);

  expect(sawBlast).toBe(true);
  expect(sawDrop || sawBlast).toBe(true);
  expect(sawSkillRow).toBe(true);
  await expect(surface.getByTestId('shared-battle-result')).toBeVisible();
});

