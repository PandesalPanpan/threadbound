import assert from 'node:assert/strict';
import test from 'node:test';
import { AUTO_HUNT_RULES } from '../src/domain/AutoHuntPolicy.js';
import { resolveAutomaticHunt } from '../src/domain/HuntEncounter.js';
import { rarityTier } from '../src/domain/ItemRarityPolicy.js';
import { RARE_MONSTER_RULES, isRareHuntRoll, rareLootWeights, rareMonster } from '../src/domain/RareMonsterPolicy.js';
import { advanceGoals } from '../src/domain/DailyGoalPolicy.js';
import { AREA_CONTENT, huntEncountersForArea } from '../src/content/AreaContentCatalog.js';
import { BestiaryProjector } from '../src/application/BestiaryProjector.js';
import { CodexService } from '../src/application/CodexService.js';
import { GameService } from '../src/application/GameService.js';
import { projectHuntReceipt } from '../src/application/HuntReceiptReadModel.js';
import { HuntService } from '../src/application/HuntService.js';
import { SQLiteBestiaryRepository } from '../src/infrastructure/SQLiteBestiaryRepository.js';
import { SQLiteCodexRepository } from '../src/infrastructure/SQLiteCodexRepository.js';
import { SQLiteHuntStreakRepository } from '../src/infrastructure/SQLiteHuntStreakRepository.js';
import { gameFixture } from './team-fixture.js';

const [SLIME] = huntEncountersForArea(1);
/** The first monster of three, golden or not. Later rolls stay in the middle: no lucky potion. */
const ROLL = Object.freeze({ golden: 0.33, ordinary: 0.1 });

function setup(roll) {
  const game = gameFixture({});
  const events = [];
  const rolls = [roll];
  const service = new HuntService({ repository: game.repository, eventBus: { publish: (event) => events.push(event), subscribe() {} }, rng: () => rolls.shift() ?? 0.5, now: game.now, huntCooldownSeconds: 0 });
  return { ...game, events, service, resolved: () => events.find((event) => event.type === 'HuntResolved') };
}

test('about one Hunt in twelve is golden, for every monster of every Area alike', () => {
  for (const { huntEncounters: { length } } of AREA_CONTENT) {
    const golden = Array(length).fill(0);
    const rolls = 12_000;
    for (let index = 0; index < rolls; index += 1) {
      const roll = (index + 0.5) / rolls;
      if (isRareHuntRoll(roll, length)) golden[Math.floor(roll * length)] += 1;
    }
    for (const count of golden) assert.ok(Math.abs(count - (rolls * RARE_MONSTER_RULES.chance) / length) <= 2, `${count}`);
  }
  assert.equal(isRareHuntRoll(0, 3), false);
  assert.equal(isRareHuntRoll(Number.NaN, 3), false);
});

test('a golden monster is a little tougher, pays more, and keeps its id', () => {
  const golden = rareMonster(SLIME);
  assert.equal(golden.name, 'Golden Bouncebud Slime');
  assert.equal(golden.id, SLIME.id);
  assert.ok(golden.hp > SLIME.hp && golden.hp <= SLIME.hp * 1.5);
  assert.deepEqual([golden.attack, golden.gold, golden.experience, golden.dropChance], [SLIME.attack, SLIME.gold * 3, SLIME.experience * 2, 1]);
});

test('its loot table is the Area\'s own, one rarity up', () => {
  assert.deepEqual(rareLootWeights({ common: 0.6, uncommon: 0.3, rare: 0.1 }), { common: 0, uncommon: 0.6, rare: 0.3, epic: 0.1, legendary: 0, mythic: 0 });
  assert.equal(rareLootWeights({ legendary: 0.25, mythic: 0.75 }).mythic, 1);
});

test('one golden monster leads a group, and the others are ordinary', () => {
  const fighter = (id) => ({ id, name: id, hp: 200, maxHp: 200, attack: 30, defense: 5, speed: 10, critChance: 0 });
  const { battle, enemy } = resolveAutomaticHunt({ player: fighter('hero'), currentHealth: 200, teammates: [fighter('one'), fighter('two')], encounter: SLIME, rare: true });
  const foes = battle.replay.combatants.filter((unit) => unit.team === 'enemies');
  assert.deepEqual(foes.map((unit) => [unit.name, unit.tags.includes('rare')]), [['Golden Bouncebud Slime', true], ['Bouncebud Slime 1', false], ['Bouncebud Slime 2', false]]);
  assert.ok(foes[0].maxHp > foes[1].maxHp);
  assert.equal(enemy.name, 'Golden Bouncebud Slime');
});

test('a golden Hunt pays, always drops an item one step up, and counts for the streak, goals and Codex', () => {
  const golden = setup(ROLL.golden); const ordinary = setup(ROLL.ordinary);
  const won = golden.service.hunt(golden.playerId); const usual = ordinary.service.hunt(ordinary.playerId);
  assert.deepEqual([won.rare, usual.rare, won.victory, usual.victory], [true, false, true, true]);
  assert.deepEqual([won.gold, won.experience], [usual.gold * 3, usual.experience * 2]);
  assert.equal(golden.repository.getPlayer(golden.playerId).threadDust - ordinary.repository.getPlayer(ordinary.playerId).threadDust, usual.gold * 2);
  assert.equal(usual.item, null, 'a roll of 0.5 finds nothing on an ordinary Hunt');
  assert.ok(rarityTier(won.item.rarity) >= 2, 'Area 1 finds Common gear, so a golden monster gives at least Uncommon');
  assert.equal(won.streak.current, 1);

  const event = golden.resolved();
  assert.deepEqual([event.rare, event.enemyId, event.enemyName], [true, SLIME.id, 'Golden Bouncebud Slime']);
  assert.equal('rare' in ordinary.resolved(), false);
  assert.match(projectHuntReceipt(event, { actorName: 'Ada' }).text, /^Victory — Ada defeated Golden Bouncebud Slime\./);

  const goals = advanceGoals([{ kind: 'monsters', target: 2, keys: [] }], event);
  assert.deepEqual(goals[0].keys, [SLIME.id]);
  assert.equal(advanceGoals(goals, ordinary.resolved()), null, 'golden or not, it is one kind of monster');

  const { repository, playerId } = golden;
  const projector = new BestiaryProjector(new SQLiteBestiaryRepository({ database: repository.db }));
  projector.handle(event);
  projector.handle({ ...ordinary.resolved(), playerId });
  const codex = new CodexService({ gameRepository: repository, codexRepository: new SQLiteCodexRepository({ database: repository.db }) }).browse(playerId, { category: 'enemies' });
  const page = codex.entries.find((entry) => entry.id === SLIME.id);
  assert.deepEqual([page.defeated, page.rareDefeated, codex.progress.enemies.found], [2, 1, 1]);
});

test('losing to one is an ordinary loss', () => {
  const lose = (roll) => {
    const f = setup(roll);
    f.repository.db.prepare('UPDATE players SET current_health = 1, thread_dust = 100 WHERE id = ?').run(f.playerId);
    new SQLiteHuntStreakRepository({ database: f.repository.db }).saveInTransaction(f.playerId, 3);
    const { victory, gold, experience, item, streak, deathPenalty } = f.service.hunt(f.playerId);
    return { victory, gold, experience, item, streak, lost: deathPenalty.goldLost };
  };
  const golden = lose(ROLL.golden);
  assert.equal(golden.victory, false);
  assert.deepEqual(golden, lose(ROLL.ordinary));
});

test('Auto-Hunt never meets one, and nothing hints at one before the Hunt', () => {
  const f = setup(ROLL.golden);
  const dashboard = JSON.stringify(new GameService({ repository: f.repository, eventBus: { publish() {}, subscribe() {} } }).dashboard(f.playerId));
  assert.doesNotMatch(dashboard, /golden|"rare(Hunt|Monster)?":/i);
  const fight = f.service.hunt(f.playerId, { rewardShare: AUTO_HUNT_RULES.rewardShare });
  assert.equal(fight.rare, false);
  assert.equal(fight.enemy.name, SLIME.name);
});

test('a golden monster is not another enemy for titles that count different ones', () => {
  const game = gameFixture();
  const bestiary = new SQLiteBestiaryRepository({ database: game.repository.db });
  new BestiaryProjector(bestiary).handle({ type: 'HuntResolved', victory: true, playerId: game.playerId, enemyId: 'thread-wolf', rare: true });
  assert.equal(bestiary.forPlayer(game.playerId).size, 2);
  assert.equal(bestiary.kindsBeaten(game.playerId), 1);
  game.close();
});
