import { randomUUID } from 'node:crypto';
import { itemRewardProfileForArea } from '../content/AreaContentCatalog.js';
import { raidBoss, raidBossForVisit } from '../content/RaidBossCatalog.js';
import { activityBlocked, activityBlockedMessage } from '../domain/ActivityLockPolicy.js';
import { ItemGenerator } from '../domain/ItemGenerator.js';
import { resolveRaidAttack } from '../domain/RaidBattle.js';
import { RAID_CHESTS, RAID_RULES, attacksLeftToday, nextDayAfter, nextRaidAt, raidAttackPay, raidChestContents, raidChestTier, raidIsOver, raidItemWeights, raidLeavesAt, raidMaxHp } from '../domain/RaidPolicy.js';
import { rosterDay } from '../domain/TeammateRosterPolicy.js';
import { SQLiteActivityStreamRepository } from '../infrastructure/SQLiteActivityStreamRepository.js';
import { SQLiteAreaRepository } from '../infrastructure/SQLiteAreaRepository.js';
import { SQLiteDailyGoalRepository } from '../infrastructure/SQLiteDailyGoalRepository.js';
import { SQLitePlayerProgressionRepository } from '../infrastructure/SQLitePlayerProgressionRepository.js';
import { SQLiteRaidRepository } from '../infrastructure/SQLiteRaidRepository.js';
import { GameCommandRunner } from './GameCommandRunner.js';
import { TeamReader } from './TeamReader.js';

const POTION = 'minor-health-potion';
const DAY_MS = 86_400_000;
/** The first boss measures itself against a few of the teams that are around. Later ones use what was really dealt. */
const TEAMS_MEASURED = 4;
const refuse = (code, message) => Object.assign(new Error(message), { code });
const people = (count) => `${count} ${count === 1 ? 'player' : 'players'}`;

/**
 * The boss every player fights together. One attack is one command: the fight, its
 * damage, its pay and the last blow are saved together or not at all. `send`
 * reaches everyone connected and is called once per attack or change of boss.
 */
export class RaidService {
  constructor({ repository, describe, send = () => {}, itemGenerator = new ItemGenerator(), idFactory = randomUUID, now = () => new Date() }) {
    this.repository = repository;
    this.describe = describe;
    this.send = send;
    this.itemGenerator = itemGenerator;
    this.idFactory = idFactory;
    this.now = now;
    this.goals = new SQLiteDailyGoalRepository({ database: repository.db });
    this.raids = new SQLiteRaidRepository({ database: repository.db });
    this.areas = new SQLiteAreaRepository({ database: repository.db });
    this.stream = new SQLiteActivityStreamRepository({ database: repository.db });
    this.progression = new SQLitePlayerProgressionRepository({ database: repository.db });
    this.teamReader = new TeamReader({ repository, progressionRepository: this.progression });
    this.commands = new GameCommandRunner({ repository });
  }

  /** Travels with every dashboard, in one small indexed read. */
  summary(playerId) {
    const found = this.raids.summary(playerId);
    if (!found) return null;
    return { ...inPublic(found.raid), attacksLeft: attacksLeftToday(found.helper, rosterDay(this.now())), helped: Boolean(found.helper), chests: found.chests };
  }

  /** Lets the old boss go and the next one in, when it is time. Asking again changes nothing. */
  turn() {
    const now = this.now().toISOString();
    const due = (raid) => !raid || (raid.endedAt ? nextRaidAt(raid) <= now : raidIsOver(raid, now));
    if (!due(this.raids.latest())) return;
    const news = this.repository.withTransaction(() => {
      const entries = [];
      let raid = this.raids.latest();
      if (raid && !raid.endedAt) {
        this.raids.end(raid.id, raid.leavesAt);
        const { helpers } = this.raids.turnout(raid.id);
        entries.push(this.#tell('RaidBossLeft', `${raidBoss(raid.bossId).name} left with ${raid.hp} of ${raid.maxHp} HP. A chest waits for ${people(helpers)}.`));
        raid = this.raids.latest();
      }
      if (raid && nextRaidAt(raid) > now) return entries;
      const next = this.#arrive(raid, now);
      return [...entries, this.#tell('RaidBossArrived', `${raidBoss(next.bossId).name} is here with ${next.maxHp} HP. Bring it down together!`)];
    });
    for (const entry of news) this.send({ type: 'stream_entry', entry });
    this.send({ type: 'raid', raid: inPublic(this.raids.latest()) });
  }

  view(playerId) {
    const raid = this.raids.latest();
    const now = this.now();
    const helper = this.raids.helper(raid.id, playerId);
    const areaNumber = this.#areaNumber(playerId);
    const lock = this.#busyWith(playerId);
    return {
      ...inPublic(raid),
      leavesAt: raid.endedAt ? null : raid.leavesAt,
      nextBossAt: raid.endedAt ? nextRaidAt(raid) : null,
      helpers: {
        count: this.raids.turnout(raid.id).helpers,
        top: this.raids.topHelpers(raid.id, RAID_RULES.topHelpers).map((entry) => ({ id: entry.playerId, ...this.describe(entry.playerId), damage: entry.damage })),
      },
      you: {
        damage: helper?.damage || 0,
        attacksLeft: attacksLeftToday(helper, rosterDay(now)),
        attacksPerDay: RAID_RULES.attacksPerDay,
        moreAt: nextDayAfter(now),
        tier: helper ? raidChestTier(helper, raid.typicalHit).tier : null,
      },
      rewards: RAID_CHESTS.map((chest) => ({ ...raidChestContents(chest, areaNumber), attacks: Math.max(1, chest.attacks) })),
      chests: this.raids.waitingChests(playerId).map((chest) => ({
        raidId: chest.raidId, boss: raidBoss(chest.bossId).name, ...raidChestContents(raidChestTier(chest, chest.typicalHit), chest.areaNumber),
      })),
      blocked: activityBlocked(lock, 'raid') ? activityBlockedMessage(lock, 'raid') : null,
      serverTime: now.toISOString(),
    };
  }

  attack(playerId, raidId, idempotencyKey) {
    this.turn();
    let done = null;
    const outcome = this.commands.run({ playerId, idempotencyKey, action: 'raid-attack', payload: { raidId: Number(raidId) } }, () => {
      done = this.#attack(playerId, Number(raidId), String(idempotencyKey).trim());
      return { receipt: done.receipt };
    });
    if (done) {
      const { damage } = this.raids.helper(done.raid.id, playerId);
      this.send({ type: 'raid', raid: inPublic(done.raid), hit: { id: playerId, ...this.describe(playerId), damage, dealt: done.start.damage, helpers: this.raids.turnout(done.raid.id).helpers } });
    }
    // The same tap again changes nothing and is shown the same fight.
    const start = done?.start || this.raids.lastAttack(playerId, String(idempotencyKey).trim());
    return { ...outcome, view: () => ({ attack: start && this.#shown(start, done?.battle), raid: this.view(playerId) }) };
  }

  /** Opens a chest from a boss that is gone. A second tap is told what was inside and pays nothing. */
  open(playerId, raidId) {
    const opened = this.repository.withTransaction(() => {
      const chest = this.raids.chest(playerId, Number(raidId));
      if (!chest) throw refuse('raid_chest_not_ready', 'That chest is not ready yet.');
      if (chest.openedAt) return { contents: chest.contents, first: false };
      const { tier, name, gold, potions } = raidChestContents(raidChestTier(chest, chest.typicalHit), chest.areaNumber);
      const profile = itemRewardProfileForArea(chest.areaNumber);
      const item = this.repository.addItem(playerId, this.itemGenerator.generateReward({ source: 'raid', ...profile, rarityWeights: raidItemWeights(profile.rarityWeights, tier) }));
      const contents = { raidId: chest.raidId, tier, name, gold, potions, item: { id: item.id, name: item.name, rarity: item.rarity, slot: item.slot, visualAssetId: item.visualAssetId || null } };
      if (!this.raids.openChest(playerId, chest.raidId, this.now().toISOString(), contents)) throw refuse('raid_chest_not_ready', 'That chest is not ready yet.');
      this.repository.addThreadDust(playerId, gold);
      this.repository.addConsumable(playerId, POTION, potions);
      return { contents, first: true };
    });
    // Tells the Codex and the achievements. The chat stays quiet: the player sees the chest open.
    const events = opened.first ? [{ type: 'ItemGenerated', playerId, itemId: opened.contents.item.id, source: 'raid', silentStream: true }] : [];
    return { repeated: !opened.first, entry: null, events, playerIds: [playerId], view: () => ({ chest: opened.contents, raid: this.view(playerId) }) };
  }

  #attack(playerId, raidId, commandKey) {
    const at = this.now();
    const now = at.toISOString();
    const day = rosterDay(at);
    const raid = this.raids.latest();
    const boss = raidBoss(raid.bossId);
    if (raid.id !== raidId || raid.endedAt) throw refuse('raid_over', raid.endedAt ? `${boss.name} is already down. The next boss comes tomorrow.` : `That boss is gone. ${boss.name} is here now.`);
    const lock = this.#busyWith(playerId);
    if (activityBlocked(lock, 'raid')) throw refuse('activity_locked', activityBlockedMessage(lock, 'raid'));
    if (attacksLeftToday(this.raids.helper(raid.id, playerId), day) <= 0) throw refuse('raid_no_attacks_left', `You used your ${RAID_RULES.attacksPerDay} attacks today. You get new ones tomorrow.`);

    const areaNumber = this.#areaNumber(playerId);
    const fight = { attackId: `raid:${raid.id}:${this.idFactory()}`, bossId: raid.bossId, hp: raid.hp, maxHp: raid.maxHp, fighters: this.teamReader.team(playerId, at) };
    const { damage, hp, battle } = resolveRaidAttack({ ...fight, boss });
    const pay = raidAttackPay({ damage, typicalHit: raid.typicalHit, areaNumber });

    this.raids.hit(raid.id, playerId, { damage, day, areaNumber, leavesAt: raidLeavesAt(at) });
    if (hp === 0) this.raids.end(raid.id, now);
    this.repository.addThreadDust(playerId, pay.gold);
    const growth = this.progression.grantExperienceInTransaction(playerId, pay.experience);
    for (const teammate of fight.fighters.slice(1)) this.teamReader.teamRepository.addExperience(teammate.id, pay.experience);

    const start = { ...fight, damage, ...pay, level: growth.leveledUp ? growth.progression.level : null };
    this.raids.rememberAttack(playerId, commandKey, start);
    return { start, battle, raid: this.raids.latest(), receipt: hp === 0 ? this.#fell(raid, playerId, boss) : null };
  }

  #fell(raid, playerId, boss) {
    const { helpers } = this.raids.turnout(raid.id);
    const [best] = this.raids.topHelpers(raid.id, 1);
    const name = (id) => this.describe(id).name;
    const body = helpers === 1 ? `${name(playerId)} brought down ${boss.name} alone!`
      : `${boss.name} fell to ${people(helpers)}! ${name(playerId)} landed the last blow${best.playerId === playerId ? ' and' : `, ${name(best.playerId)}`} dealt the most. A chest waits for everyone who helped.`;
    return { eventType: 'RaidBossFell', body };
  }

  /** The battle is a pure function of how it started, so only the start is kept. */
  #shown({ attackId, bossId, hp, maxHp, fighters, damage, gold, experience, level }, battle = null) {
    const { replay } = battle || resolveRaidAttack({ attackId, boss: raidBoss(bossId), hp, maxHp, fighters }).battle;
    return { id: attackId, boss: raidBoss(bossId).name, damage, felled: damage === hp, gold, experience, level, replay };
  }

  /** Sized once: from who came to the last boss and what they really dealt, or from who is around. */
  #arrive(last, now) {
    const id = (last?.id || 0) + 1;
    const boss = raidBossForVisit(id);
    const { helpers, typicalHit } = last ? this.raids.turnout(last.id) : this.#aroundNow(boss);
    return this.raids.arrive({ id, bossId: boss.id, maxHp: raidMaxHp({ helpers, typicalHit }), typicalHit, arrivedAt: now });
  }

  /** Before the first boss nobody has a record. About half of those who play will come. */
  #aroundNow(boss) {
    const at = this.now();
    const players = this.goals.playersSince(rosterDay(at.getTime() - DAY_MS), 40);
    if (!players.length) return { helpers: 1, typicalHit: RAID_RULES.newcomerHit };
    const hits = players.slice(0, TEAMS_MEASURED).map((playerId) => (
      resolveRaidAttack({ fighters: this.teamReader.team(playerId, at), boss, hp: 1_000_000, maxHp: 1_000_000, attackId: `measure:${playerId}` }).damage
    ));
    return { helpers: Math.ceil(players.length / 2), typicalHit: Math.max(RAID_RULES.newcomerHit, Math.round(hits.reduce((sum, hit) => sum + hit, 0) / hits.length)) };
  }

  #busyWith(playerId) {
    return this.repository.activityLocks.kindFor(playerId) || (this.repository.getActiveRun(playerId) ? 'dungeon-run' : null);
  }

  #areaNumber(playerId) {
    return this.areas.get(playerId).highestUnlockedAreaNumber;
  }

  #tell(eventType, body) {
    return this.stream.append({ kind: 'system', eventType, actorName: 'THREADBOUND', body, createdAt: this.now().toISOString() });
  }
}

/** What everybody may know, small enough for every notice and dashboard. */
function inPublic({ id, bossId, hp, maxHp, endedAt }) {
  const { name, visualAssetId } = raidBoss(bossId);
  return { id, name, visualAssetId, hp, maxHp, down: Boolean(endedAt) };
}
