import test from 'node:test';
import assert from 'node:assert/strict';
import { ActivityStreamService, MAX_CHAT_LENGTH } from '../src/application/ActivityStreamService.js';
import { SQLiteActivityStreamRepository } from '../src/infrastructure/SQLiteActivityStreamRepository.js';
import { SQLiteGameRepository } from '../src/infrastructure/SQLiteGameRepository.js';

function setup({ retention = 2000 } = {}) {
  let playerSequence = 0;
  let streamSequence = 0;
  const gameRepository = new SQLiteGameRepository({ filename: ':memory:', idFactory: () => `player-${++playerSequence}` });
  const streamRepository = new SQLiteActivityStreamRepository({
    database: gameRepository.db,
    idFactory: () => `stream-${++streamSequence}`,
    retention,
  });
  const service = new ActivityStreamService({ streamRepository, gameRepository });
  const a = gameRepository.getOrCreatePlayer({ threadedUserId: 'local:a', displayName: 'Local Weaver A' });
  const b = gameRepository.getOrCreatePlayer({ threadedUserId: 'local:b', displayName: 'Local Weaver B' });
  return { gameRepository, streamRepository, service, a, b };
}

test('player chat is persisted, trimmed, ordered, and attributed', () => {
  const { service, a, b } = setup();
  const first = service.postChat({ playerId: a.id, body: '  hello from A  ' });
  const second = service.postChat({ playerId: b.id, body: 'hello back' });

  assert.equal(first.kind, 'chat');
  assert.equal(first.actorName, 'Local Weaver A');
  assert.equal(first.body, 'hello from A');
  assert.deepEqual(service.recent().map((entry) => entry.id), [first.id, second.id]);
});

test('chat rejects empty and oversized messages', () => {
  const { service, a } = setup();
  assert.throws(() => service.postChat({ playerId: a.id, body: '   ' }), (error) => error.code === 'invalid_chat_message');
  assert.throws(() => service.postChat({ playerId: a.id, body: 'x'.repeat(MAX_CHAT_LENGTH + 1) }), (error) => error.code === 'invalid_chat_message');
});

test('one player cannot flood every phone with messages, and nobody else is held up', () => {
  const { service, a, b } = setup();
  let at = 1_000_000;
  service.now = () => at;
  const say = (player) => service.postChat({ playerId: player.id, body: 'hi' });
  for (let count = 0; count < 10; count += 1) say(a);
  assert.throws(() => say(a), (error) => error.code === 'chatting_too_fast');
  assert.equal(say(b).body, 'hi');
  at += 1000;
  say(a);
  assert.throws(() => say(a), (error) => error.code === 'chatting_too_fast');
  assert.equal(service.recent().length, 12);
});

test('status, inventory, and shop views are immutable public snapshots', () => {
  const { service, a } = setup();
  const status = service.recordStatusView({
    playerId: a.id,
    dashboard: {
      character: {
        id: a.id,
        displayName: a.displayName,
        level: 3,
        experience: 125,
        currentHealth: 28,
        maxHealth: 40,
        gold: 17,
        healthPotions: 2,
        stats: { attack: 9, defense: 4, speed: 10, critChancePercent: 5 },
        equipment: {
          weapon: { id: 'sword-1', name: 'Thread Sword', slot: 'weapon', rarity: 'rare', attackBonus: 3, visualAssetId: 'item.test' },
          armor: { id: 'armor-1', name: 'Steel Armor', slot: 'armor', rarity: 'uncommon', defenseBonus: 4, maxHpBonus: 12, visualAssetId: 'item.armor.test' },
        },
      },
      activeFightBuffs: [{ code: 'spiced-thread', name: 'Spiced Thread', description: 'A small edge.', remainingFights: 1 }],
    },
  });
  const shop = service.recordShopView({
    playerId: a.id,
    shop: {
      vendor: { id: 'shopkeeper', name: 'Shopkeeper', tagline: 'Keep the essentials close.' },
      currency: { balance: 17 },
      available: true,
      offers: [{ sku: 'armor-1', kind: 'equipment', name: 'Steel Armor', description: 'A sturdy cuirass.', cost: 30, quantity: 1, affordable: true, available: true, item: { slot: 'armor', rarity: 'uncommon', defenseBonus: 4, maxHpBonus: 12, visualAssetId: 'item.armor.test' } }],
    },
  });
  const inventory = service.recordInventoryView({
    playerId: a.id,
    dashboard: {
      character: { displayName: a.displayName, gold: 17, currentHealth: 28, maxHealth: 52, equipment: { armor: { id: 'armor-1', name: 'Steel Armor', slot: 'armor', defenseBonus: 4, maxHpBonus: 12 } } },
      inventory: [{ id: 'armor-1', name: 'Steel Armor', slot: 'armor', defenseBonus: 4, maxHpBonus: 12, visualAssetId: 'item.armor.test' }],
    },
  });

  assert.equal(status.eventType, 'StatusViewed');
  assert.equal(status.metadata.publicSnapshot, true);
  assert.equal(status.metadata.character.stats.attack, 9);
  assert.equal(status.metadata.equipment.armor.defenseBonus, 4);
  assert.equal(status.metadata.equipment.armor.maxHpBonus, 12);
  assert.equal(status.metadata.activeBuffs[0].remainingFights, 1);
  assert.equal(shop.eventType, 'ShopViewed');
  assert.equal(shop.metadata.publicSnapshot, true);
  assert.equal(shop.metadata.offers[0].sku, 'armor-1');
  assert.equal(shop.metadata.offers[0].item.defenseBonus, 4);
  assert.equal(shop.metadata.offers[0].item.maxHpBonus, 12);
  assert.equal(Object.prototype.hasOwnProperty.call(shop.metadata.offers[0], 'itemTemplate'), false);
  assert.equal(inventory.metadata.inventory[0].defenseBonus, 4);
  assert.equal(inventory.metadata.inventory[0].maxHpBonus, 12);
  assert.equal(service.recent().length, 3);
});

test('Hunt receipt projects canonical rewards, loot, level-up, and optional quest results in one entry', () => {
  const { service, a } = setup();
  const receipt = service.recordDomainEvent({
    type: 'HuntResolved',
    playerId: a.id,
    enemyId: 'thread-wolf',
    enemyName: 'Thread Wolf',
    enemyVisualAssetId: 'mob.ridge-wolf.v1',
    victory: true,
    damageTaken: 8,
    remainingHp: 35,
    maxHp: 43,
    gold: 12,
    experienceGained: 20,
    leveledUp: true,
    level: 2,
    maxHealthIncrease: 3,
    itemName: 'Wolfguard Helm',
    itemSlot: 'helmet',
    itemRarity: 'rare',
    itemStats: { attackBonus: 0, defenseBonus: 3, maxHpBonus: 8, speedBonus: 0, critChanceBonus: 0 },
    healthPotionsFound: 1,
    questProgress: [
      { questId: 'wolf-watch', questName: 'Wolf Watch', current: 3, required: 8, completed: false },
      { questId: 'first-hunt', questName: 'First Hunt', current: 1, required: 1, completed: true },
    ],
  });

  assert.equal(receipt.body, 'Victory — Local Weaver A defeated Thread Wolf. −8 HP · 35/43 HP. +12 Gold · +20 XP. Level up — 2. Max HP +3. Loot — Rare Wolfguard Helm · +3 Defense · +8 Max HP. +1 Health Potion. Quest — Wolf Watch 3/8. Quest complete — First Hunt.');
  assert.doesNotMatch(receipt.body, /Dust|Relic|Temper/);
  assert.equal(receipt.metadata.gold, 12);
  assert.equal(receipt.metadata.enemyVisualAssetId, 'mob.ridge-wolf.v1');
  assert.equal(receipt.metadata.questProgress.length, 2);
  assert.equal(service.recent().length, 1);
});

test('failed Hunt receipt reports HP and no rewards without inventing progress', () => {
  const { service, a } = setup();
  const receipt = service.recordDomainEvent({
    type: 'HuntResolved',
    playerId: a.id,
    enemyId: 'thread-wolf',
    enemyName: 'Thread Wolf',
    victory: false,
    damageTaken: 4,
    remainingHp: 0,
    maxHp: 40,
    gold: 0,
    experienceGained: 0,
    questProgress: [],
  });

  assert.equal(receipt.body, 'Defeat — Local Weaver A fell to Thread Wolf. −4 HP · 0/40 HP. No rewards.');
  assert.doesNotMatch(receipt.body, /\+0 Gold|\+0 XP/);
});

test('NPC interaction becomes one concise shared stream receipt', () => {
  const { service, a } = setup();
  const receipt = service.recordDomainEvent({
    type: 'NpcInteracted',
    playerId: a.id,
    townId: 'area-1-town',
    townName: 'Area 1 Town',
    areaNumber: 1,
    npcId: 'area-1-shopkeeper',
    npcName: 'Shopkeeper',
    role: 'Shop',
    service: 'shop',
    dialogue: 'Need supplies? I keep the essentials close and the prices clear.',
  });

  assert.equal(receipt.kind, 'system');
  assert.equal(receipt.actorName, 'Shopkeeper');
  assert.equal(receipt.actorPlayerId, a.id);
  assert.equal(receipt.body, 'Local Weaver A spoke with Shopkeeper in Area 1 Town. “Need supplies? I keep the essentials close and the prices clear.”');
  assert.equal(receipt.metadata.npcId, 'area-1-shopkeeper');
  assert.equal(service.recent().length, 1);
});

test('Quest claim receipt includes its rewards and level-derived Max HP growth', () => {
  const { service, a } = setup();
  const receipt = service.recordDomainEvent({
    type: 'QuestClaimed',
    playerId: a.id,
    questId: 'orchard-scouting',
    questTitle: 'Orchard Scouting',
    goldAwarded: 25,
    experienceAwarded: 40,
    levelsGained: 2,
    progression: { level: 4 },
    maxHealthIncrease: 6,
    maxHealth: 49,
    currentHealth: 37,
  });

  assert.equal(receipt.body, 'Local Weaver A completed Quest: Orchard Scouting · +25 Gold · +40 XP · LEVEL UP → 4 · Max HP +6.');
  assert.equal(receipt.metadata.maxHealthIncrease, 6);
  assert.equal(service.recent().length, 1);
});

test('equipment receipt names the stats provided by the equipped slot', () => {
  const { service, gameRepository, a } = setup();
  gameRepository.getItem = (itemId) => itemId === 'armor-1' ? {
    id: 'armor-1',
    name: 'Steel Armor',
    slot: 'armor',
    attackBonus: 0,
    defenseBonus: 4,
    maxHpBonus: 12,
    speedBonus: 0,
    critChanceBonus: 0,
  } : null;

  const receipt = service.recordDomainEvent({ type: 'ItemEquipped', playerId: a.id, itemId: 'armor-1', slot: 'armor' });

  assert.equal(receipt.body, 'Local Weaver A equipped Steel Armor · +4 Defense · +12 Max HP.');
});

test('Adventure loot receipt reports Armor bonuses instead of displaying Attack-only loot', () => {
  const { service, a } = setup();
  const receipt = service.recordDomainEvent({
    type: 'AdventureResolved',
    playerId: a.id,
    areaName: 'Emberglass Orchard',
    enemyName: 'Emberwing Hornet',
    victory: true,
    damageTaken: 6,
    remainingHp: 37,
    maxHp: 40,
    gold: 24,
    experienceGained: 55,
    itemName: 'Sturdy Steel Armor',
    itemSlot: 'armor',
    itemRarity: 'uncommon',
    itemStats: { attackBonus: 0, defenseBonus: 4, maxHpBonus: 12, speedBonus: 0, critChanceBonus: 0 },
  });

  assert.equal(receipt.body, 'Local Weaver A Adventured in Emberglass Orchard and defeated Emberwing Hornet. −6 HP · 37/40 HP · +55 XP · +24 Gold · Found Sturdy Steel Armor (Uncommon) · +4 Defense · +12 Max HP.');
});

test('Dungeon intermission potion receipt makes the shared heal token state visible without continuing', () => {
  const { service, a } = setup();
  const receipt = service.recordDomainEvent({
    type: 'DungeonPotionUsed',
    playerId: a.id,
    runId: 'run-a',
    dungeonId: 'brightbell-trial',
    potionName: 'Minor Health Potion',
    healed: 8,
    actorHp: 28,
    actorMaxHp: 43,
    healthPotions: 0,
    intermissionWindowId: 'run-a:intermission:1',
    intermissionPotionClaimedByPlayerId: a.id,
  });

  assert.equal(receipt.body, 'INTERMISSION HEAL · Local Weaver A used Minor Health Potion · +8 HP · 28/43 HP · Intermission heal used.');
  assert.equal(receipt.metadata.intermissionPotionClaimedByPlayerId, a.id);
  assert.doesNotMatch(receipt.body, /next room|begins now/i);
});

test('one explicit combat command becomes one useful system result message', () => {
  const { service, a } = setup();
  const started = service.recordDomainEvent({
    type: 'DungeonStarted',
    playerId: a.id,
    runId: 'run-a',
    dungeonId: 'frayed-hollow',
    enemyId: 'frayed-wisp',
    enemyName: 'Frayed Wisp',
    enemyVisualAssetId: 'mob.ridge-wolf.v1',
    enemyHp: 12,
    enemyMaxHp: 12,
    actorHp: 40,
    actorMaxHp: 40,
  });
  const lowLevel = service.recordDomainEvent({ type: 'EnemyDamaged', playerId: a.id, runId: 'run-a', enemyId: 'frayed-wisp', damage: 6 });
  const resolved = service.recordDomainEvent({
    type: 'CombatActionResolved',
    action: 'attack',
    playerId: a.id,
    runId: 'run-a',
    dungeonId: 'frayed-hollow',
    enemyId: 'frayed-wisp',
    enemyName: 'Frayed Wisp',
    enemyHp: 6,
    enemyMaxHp: 12,
    actorHp: 38,
    actorMaxHp: 40,
    damage: 6,
    retaliation: 2,
    targetPlayerId: a.id,
    phase: 'combat',
  });

  assert.equal(started.kind, 'system');
  assert.match(started.body, /Frayed Wisp 12\/12 HP/);
  assert.match(started.body, /40\/40 HP/);
  assert.match(started.body, /Choose your first action/);
  assert.equal(started.metadata.enemyVisualAssetId, 'mob.ridge-wolf.v1');
  assert.equal(lowLevel, null);
  assert.match(resolved.body, /attacked Frayed Wisp for 6 damage/);
  assert.match(resolved.body, /took 2/);
  assert.match(resolved.body, /38\/40/);
  assert.match(resolved.body, /Frayed Wisp 6\/12/);
  assert.equal(service.recent().length, 2);
});

test('resolved turns can surface telegraphs without a second public event', () => {
  const { service, a } = setup();
  const telegraph = service.recordDomainEvent({ type: 'EnemyIntentTelegraphed', runId: 'run-a', enemyId: 'frayed-wisp', intent: { name: 'Fraying Blow', damage: 4 } });
  const resolved = service.recordDomainEvent({
    type: 'CombatActionResolved',
    action: 'attack',
    playerId: a.id,
    runId: 'run-a',
    enemyId: 'frayed-wisp',
    enemyName: 'Frayed Wisp',
    enemyHp: 3,
    enemyMaxHp: 12,
    actorHp: 34,
    actorMaxHp: 40,
    damage: 3,
    retaliation: 2,
    targetPlayerId: a.id,
    enemyIntent: { name: 'Fraying Blow', damage: 4 },
    phase: 'combat',
  });

  assert.equal(telegraph, null);
  assert.match(resolved.body, /Fraying Blow incoming \(4\)/);
  assert.equal(service.recent().length, 1);
});

test('Phase II Threadmark names the marked ally in the same resolved turn', () => {
  const { service, a, b } = setup();
  const phase = service.recordDomainEvent({ type: 'BossPhaseChanged', runId: 'run-a', enemyId: 'first-needle', battlePhase: 2, phaseName: 'Unraveling' });
  const telegraph = service.recordDomainEvent({ type: 'EnemyIntentTelegraphed', runId: 'run-a', enemyId: 'first-needle', intent: { id: 'threadmark-lunge', targetPlayerId: b.id, damage: 11 } });
  const resolved = service.recordDomainEvent({
    type: 'CombatActionResolved',
    action: 'attack',
    playerId: a.id,
    runId: 'run-a',
    enemyId: 'first-needle',
    enemyName: 'The First Needle',
    enemyHp: 18,
    enemyMaxHp: 40,
    actorHp: 35,
    actorMaxHp: 40,
    actorFocus: 2,
    actorMaxFocus: 4,
    damage: 5,
    retaliation: 4,
    targetPlayerId: a.id,
    bossBattlePhase: 2,
    bossPhaseName: 'Unraveling',
    bossPhaseChanged: { fromBattlePhase: 1, battlePhase: 2, phaseName: 'Unraveling' },
    enemyIntent: { id: 'threadmark-lunge', name: 'Threadmark Lunge · marked ally', targetPlayerId: b.id, damage: 11 },
    phase: 'boss',
  });

  assert.equal(phase, null);
  assert.equal(telegraph, null);
  assert.match(resolved.body, /PHASE 2: Unraveling/);
  assert.match(resolved.body, /THREADMARK: Local Weaver B is marked for 11 damage/);
  assert.match(resolved.body, /Guard to protect them/);
  assert.equal(service.recent().length, 1);
});

test('a protection Guard explains who was saved and how much damage was prevented', () => {
  const { service, a, b } = setup();
  const protectedEvent = service.recordDomainEvent({ type: 'PlayerProtected', playerId: a.id, targetPlayerId: b.id, runId: 'run-a', damage: 6, rawDamage: 11, prevented: 5 });
  const resolved = service.recordDomainEvent({
    type: 'CombatActionResolved',
    action: 'guard',
    playerId: a.id,
    runId: 'run-a',
    enemyId: 'first-needle',
    enemyName: 'The First Needle',
    enemyHp: 18,
    enemyMaxHp: 40,
    actorHp: 29,
    actorMaxHp: 40,
    actorFocus: 3,
    actorMaxFocus: 4,
    retaliation: 6,
    prevented: 5,
    targetPlayerId: a.id,
    protectedPlayerId: b.id,
    protectionRawDamage: 11,
    bossBattlePhase: 2,
    bossPhaseName: 'Unraveling',
    phase: 'boss',
  });

  assert.equal(protectedEvent, null);
  assert.match(resolved.body, /Local Weaver A protected Local Weaver B from Threadmark/);
  assert.match(resolved.body, /prevented 5 damage/);
  assert.match(resolved.body, /took 6/);
  assert.equal(service.recent().length, 1);
});

test('duplicate participant completion notifications are ignored while the aggregate completion is kept', () => {
  const { service, a, b } = setup();
  const aggregate = service.recordDomainEvent({ type: 'DungeonCompleted', runId: 'run-a', dungeonId: 'frayed-hollow', participantIds: [a.id, b.id] });
  const perPlayer = service.recordDomainEvent({ type: 'DungeonCompleted', playerId: a.id, runId: 'run-a', dungeonId: 'frayed-hollow', participantIds: [a.id, b.id] });

  assert.match(aggregate.body, /Local Weaver A, Local Weaver B cleared Frayed Hollow/);
  assert.equal(perPlayer, null);
  assert.equal(service.recent().length, 1);
});

test('adding a stream entry never reads the whole chat', () => {
  const { gameRepository, streamRepository, a } = setup();
  const { db } = gameRepository;
  const prepare = db.prepare.bind(db);
  const statements = new Set();
  db.prepare = (sql) => { statements.add(sql); return prepare(sql); };
  streamRepository.append({ kind: 'chat', actorPlayerId: a.id, actorName: 'A', body: 'hello' });

  const plans = [...statements].flatMap((sql) => prepare(`EXPLAIN QUERY PLAN ${sql}`).all().map((step) => step.detail));
  assert.ok(plans.length > 0);
  assert.deepEqual(plans.filter((detail) => detail.startsWith('SCAN activity_stream_entries')), []);
});

test('stream repository retains only the configured newest entries', () => {
  const { service, a } = setup({ retention: 3 });
  for (let index = 0; index < 5; index += 1) service.postChat({ playerId: a.id, body: `message ${index}` });
  assert.deepEqual(service.recent().map((entry) => entry.body), ['message 2', 'message 3', 'message 4']);
});
