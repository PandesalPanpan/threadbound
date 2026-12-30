import { randomUUID } from 'node:crypto';
import { itemRewardProfileForArea } from '../content/AreaContentCatalog.js';
import { runDungeon } from '../content/RunDungeonCatalog.js';
import { potionById } from '../content/PotionCatalog.js';
import {
  buyOffer, chooseCard, chooseEventOption, chooseNode, continueRun, createRun, drinkPotion, enemiesAt, goldShares, leaveRun,
  placeTeam, resolveFight, restTeam, runError, RUN_RULES, setReady,
} from '../domain/DungeonRunPolicy.js';
import { levelName, MAX_DUNGEON_LEVEL, openLevel, projectDungeonLevels, rarityWeightsFrom, runLevel } from '../domain/DungeonLevelPolicy.js';
import { progressionBossEnrage } from '../domain/ProgressionBossEnragePolicy.js';
import { RECOVERY_PAUSED_AT } from '../domain/FighterRecoveryPolicy.js';
import { ItemGenerator } from '../domain/ItemGenerator.js';
import { publicCard } from '../domain/RunCardCatalog.js';
import { TEAM_RULES } from '../domain/TeammateRosterPolicy.js';
import { SQLiteAreaRepository } from '../infrastructure/SQLiteAreaRepository.js';
import { SQLiteBankRepository } from '../infrastructure/SQLiteBankRepository.js';
import { SQLiteDungeonLevelRepository } from '../infrastructure/SQLiteDungeonLevelRepository.js';
import { SQLiteDungeonRunRepository } from '../infrastructure/SQLiteDungeonRunRepository.js';
import { isItemLossProtected } from '../infrastructure/SQLiteEquipmentRepository.js';
import { SQLiteProgressionBossEnrageRepository } from '../infrastructure/SQLiteProgressionBossEnrageRepository.js';
import { healingPlan, ownedPotions, projectRun, usablePotions } from './DungeonRunReadModel.js';
import { GameCommandRunner } from './GameCommandRunner.js';
import { TeamReader } from './TeamReader.js';

const plural = (count, noun) => `${count} ${noun}${count === 1 ? '' : 's'}`;

export class DungeonRunService {
  constructor({ repository, idFactory = randomUUID, seedFactory = randomUUID, now = () => new Date(), teamReader = null, commandRunner = null }) {
    this.repository = repository;
    this.idFactory = idFactory;
    this.seedFactory = seedFactory;
    this.now = now;
    this.reader = teamReader || new TeamReader({ repository });
    this.teams = this.reader.teamRepository;
    this.runs = new SQLiteDungeonRunRepository({ database: repository.db });
    this.levels = new SQLiteDungeonLevelRepository({ database: repository.db });
    this.bank = new SQLiteBankRepository({ database: repository.db });
    this.areas = new SQLiteAreaRepository({ database: repository.db });
    this.rage = new SQLiteProgressionBossEnrageRepository({ database: repository.db });
    this.locks = repository.activityLocks;
    this.commands = commandRunner || new GameCommandRunner({ repository });
    this.createItem = ({ random, content, minimumRarity = null }) => {
      const profile = itemRewardProfileForArea(content.areaNumber);
      return new ItemGenerator({ rng: random, idFactory: this.idFactory })
        .generateReward({ source: content.id, ...profile, rarityWeights: rarityWeightsFrom(profile.rarityWeights, minimumRarity) });
    };
  }

  active(playerId) {
    const saved = this.#dressed(this.runs.getActiveForPlayer(playerId));
    return { run: saved ? this.#view(saved, playerId) : null };
  }

  /** The player's open run as a Resume item, or null. */
  resumeItem(playerId) {
    const { run } = this.active(playerId);
    return run ? { kind: 'dungeon-run', id: run.id, title: run.name, detail: 'Your team is waiting', expiresAt: null } : null;
  }

  /** Also serves finished runs, so a partner or a reload can still see the last fight. */
  get(playerId, runId) {
    return { run: this.#view(this.#load(playerId, runId), playerId) };
  }

  preview(playerId, dungeonId) {
    const content = this.#content(dungeonId);
    const entry = this.#entry(playerId, content);
    const boss = content.enemies[content.groups.boss[0].enemyIds[0]];
    return {
      dungeon: {
        id: content.id,
        name: content.name,
        description: content.description,
        recommendedLevel: content.recommendedLevel,
        boss: { id: boss.id, name: boss.name, visualAssetId: boss.visualAssetId },
        bossRage: this.#bossRage(content),
        // The leader goes first, and goes only where the leader may go.
        levels: projectDungeonLevels(content, this.levels.best(entry.players[0].playerId, content.id)),
        opensArea: content.opensArea && entry.players.some((player) => this.areas.get(player.playerId).highestUnlockedAreaNumber < content.opensArea.number) ? content.opensArea : null,
      },
      risk: {
        carriedGold: this.repository.getPlayer(playerId).threadDust,
        lootGold: 0,
        lootItems: 0,
        teammates: entry.team.filter((fighter) => fighter.kind === 'teammate' && fighter.ownerPlayerId === playerId).length,
      },
      players: entry.players,
      canEnter: !entry.problem,
      reason: entry.problem?.message || null,
      problem: entry.problem?.code || null,
    };
  }

  start(playerId, { dungeonId, level = 1 }, idempotencyKey) {
    const content = this.#content(dungeonId);
    if (!Number.isInteger(level) || level < 1 || level > MAX_DUNGEON_LEVEL) throw runError('invalid_level', `Choose a level from 1 to ${MAX_DUNGEON_LEVEL}.`);
    const outcome = this.commands.run({ playerId, idempotencyKey, action: 'run-start', payload: { dungeonId, ...(level > 1 ? { level } : {}) } }, () => {
      const { players, team, party, problem } = this.#entry(playerId, content);
      if (problem) throw problem;
      if (level > openLevel(this.levels.best(playerId, content.id))) throw runError('level_locked', `Beat level ${level - 1} first.`);
      const state = createRun({ id: this.idFactory(), seed: this.seedFactory(), content, players, team, level, bossRage: level === 1 ? this.#bossRage(content) : 0 });
      this.runs.create(state, this.#timestamp());
      for (const player of players) {
        this.locks.acquireInTransaction(player.playerId, { kind: 'dungeon-run', referenceId: state.id, activity: 'dungeon' });
      }
      if (party) this.repository.setPartyStatus(party.id, 'in_run');
      this.#saveHealth(state, RECOVERY_PAUSED_AT);
      const mates = team.length - players.length;
      return this.#receipt(state, playerId, 'DungeonRunStarted',
        `${players.map((player) => player.name).join(' and ')} entered ${levelName(content, level)}${mates ? ` with ${plural(mates, 'teammate')}` : ' alone'}.`);
    });
    // A repeated start answers with the run it created, or with nothing once that run is over.
    const saved = this.runs.getActiveForPlayer(playerId);
    return { ...outcome, view: saved ? this.#view(saved, playerId) : null };
  }

  move(playerId, runId, { version, nodeId }, key) {
    return this.#command(playerId, runId, version, key, 'move', { nodeId }, ({ state, content }) => ({
      state: chooseNode(state, playerId, nodeId, { content, createItem: this.createItem }),
    }));
  }

  formation(playerId, runId, { version, placements }, key) {
    return this.#command(playerId, runId, version, key, 'formation', { placements }, ({ state }) => ({
      state: placeTeam(state, playerId, placements),
    }));
  }

  ready(playerId, runId, { version, ready }, key) {
    return this.#command(playerId, runId, version, key, 'ready', { ready }, ({ state }) => ({ state: setReady(state, playerId, ready) }));
  }

  fight(playerId, runId, { version }, key) {
    return this.#command(playerId, runId, version, key, 'fight', {}, ({ state: before, content }) => {
      const battleId = this.idFactory();
      const { state, battle, dead, hpLost } = resolveFight(before, playerId, { content, battleId, createItem: this.createItem });
      this.runs.saveBattle(state.id, battleId, battle.replay);
      for (const fighter of dead) this.teams.remove(fighter.id);
      const deaths = dead.length ? ` · ${dead.map((fighter) => fighter.name).join(' and ')} died` : '';
      const who = this.#who(state);
      if (state.status === 'lost') {
        return {
          state,
          text: `${who} fell in ${levelName(content, runLevel(state))}${deaths} · all carried Gold and run loot lost · Bank safe.`,
        };
      }
      const { rewards } = state.lastBattle;
      if (state.status === 'won') {
        state.openedAreaFor = this.#openNextArea(state, content);
        const level = runLevel(state);
        state.newBestFor = state.players.map((player) => player.playerId).filter((id) => this.levels.recordInTransaction(id, content.id, level));
        const opened = `${state.openedAreaFor.length ? ` · ${content.opensArea.name} is open` : ''}${state.newBestFor.length && level < MAX_DUNGEON_LEVEL ? ` · Level ${level + 1} is open` : ''}`;
        return { state, text: `${who} cleared ${levelName(content, level)} · ${this.#lootText(state)}${opened}${deaths}.` };
      }
      const stop = state.map.nodes.find((node) => node.id === state.lastBattle.nodeId);
      return {
        state,
        text: `${who} won ${stop.type === 'elite' ? 'an elite fight' : 'a fight'} in ${content.name} · −${hpLost} HP · +${rewards.gold} Gold${rewards.items.map((item) => ` · ${item.name}`).join('')}${deaths}.`,
      };
    });
  }

  card(playerId, runId, { version, cardId = null }, key) {
    return this.#command(playerId, runId, version, key, 'card', { cardId }, ({ state }) => ({
      state: chooseCard(state, playerId, cardId),
      text: cardId === null ? null : `${this.#who(state)} took ${publicCard(cardId).name}.`,
    }));
  }

  buy(playerId, runId, { version, sku }, key) {
    return this.#command(playerId, runId, version, key, 'buy', { sku }, ({ state: before }) => {
      const { state, offer, healed } = buyOffer(before, playerId, sku);
      const name = offer.kind === 'heal' ? `a Team Meal · +${healed} HP` : offer.name;
      return { state, text: `${this.#who(state)} bought ${name} · −${offer.price} run Gold.` };
    });
  }

  rest(playerId, runId, { version, choice }, key) {
    return this.#command(playerId, runId, version, key, 'rest', { choice }, ({ state: before }) => {
      const { state, healed } = restTeam(before, playerId, choice);
      return { state, text: `${this.#who(state)} ${choice === 'heal' ? `rested · +${healed} HP` : `trained · +${RUN_RULES.trainAttack} Attack this run`}.` };
    });
  }

  /** One option of a "?" room. */
  event(playerId, runId, { version, optionId }, key) {
    return this.#command(playerId, runId, version, key, 'event', { optionId }, ({ state: before, content }) => {
      const potions = ownedPotions(this.repository.listConsumables(playerId), content);
      const { state, option, text } = chooseEventOption(before, playerId, optionId, { content, potions });
      const { potionId } = option.changes;
      if (potionId) {
        if (!this.runs.spendPotion(playerId, potionId)) throw runError('no_potions_left', 'You have no potion to give.');
        this.repository.addConsumable(playerId, potionId, 0); // refreshes the older potion counter
      }
      return { state, text: text && `${this.#who(state)} · ${option.name} · ${text}.` };
    });
  }

  potion(playerId, runId, { version, fighterId, potionId }, key) {
    return this.#command(playerId, runId, version, key, 'potion', { fighterId, potionId }, ({ state: before }) => {
      const potion = potionById(potionId);
      if (!potion) throw runError('invalid_potion', 'Choose one of your potions.');
      const { state, fighter, healed } = drinkPotion(before, playerId, fighterId, potion);
      if (!this.runs.spendPotion(playerId, potion.id)) throw runError('no_potions_left', `You have no ${potion.name} left.`);
      this.repository.addConsumable(playerId, potion.id, 0); // refreshes the older potion counter
      return { state, text: `${fighter.name} drank a ${potion.name} · +${healed} HP.` };
    });
  }

  /** One tap for the whole team: the plan the player just saw, in one command. */
  heal(playerId, runId, { version }, key) {
    return this.#command(playerId, runId, version, key, 'heal', {}, ({ state: before, content }) => {
      const potions = usablePotions(before, playerId, { content, consumables: this.repository.listConsumables(playerId) });
      const plan = healingPlan(before, playerId, potions);
      if (!plan.length) throw runError('nothing_to_heal', potions.length ? 'Nobody is hurt enough to need a potion.' : 'You have no potions left for this run.');
      let state = before;
      for (const { fighterId, potionId } of plan) {
        state = drinkPotion(state, playerId, fighterId, potionById(potionId)).state;
        if (!this.runs.spendPotion(playerId, potionId)) throw runError('no_potions_left', 'You have fewer potions than that.');
      }
      for (const potionId of new Set(plan.map((drink) => drink.potionId))) this.repository.addConsumable(playerId, potionId, 0); // refreshes the older potion counter
      return { state, text: `${this.#who(state)} healed the team · +${plan.reduce((sum, drink) => sum + drink.heal, 0)} HP · −${plural(plan.length, 'potion')}.` };
    });
  }

  continue(playerId, runId, { version }, key) {
    return this.#command(playerId, runId, version, key, 'continue', {}, ({ state }) => ({ state: continueRun(state, playerId) }));
  }

  leave(playerId, runId, { version }, key) {
    return this.#command(playerId, runId, version, key, 'leave', {}, ({ state: before, content }) => {
      const state = leaveRun(before);
      return { state, text: `${this.#who(state)} left ${content.name} · ${this.#lootText(state)}.` };
    });
  }

  #command(playerId, runId, version, idempotencyKey, action, payload, operation) {
    const outcome = this.commands.run({ playerId, idempotencyKey, action: `run-${action}`, payload: { runId, version, ...payload } }, () => {
      const saved = this.#load(playerId, runId);
      if (saved.version !== version) throw runError('stale_run', 'The run changed. Here is the latest.');
      const content = this.#content(saved.state.dungeonId);
      const { state, text = null } = operation({ state: saved.state, content });
      this.runs.save(state, version, this.#timestamp());
      const events = state.status === 'active' ? [] : this.#settle(state, content);
      if (state.status === 'active') this.#saveHealth(state, RECOVERY_PAUSED_AT);
      return {
        ...this.#receipt(state, playerId, text ? `DungeonRun${action[0].toUpperCase()}${action.slice(1)}` : null, text),
        events: [...this.#battleEvents(saved.state, state, content), ...events],
      };
    });
    // A fight is the one command that brings something to watch. Its replay is too heavy to
    // push, so a partner fetches it. Every other result reaches them with the live notice.
    const fought = action === 'fight';
    return {
      ...outcome,
      view: this.#view(this.#load(playerId, runId), playerId, { replay: fought }),
      ...(fought ? {} : { viewFor: (partnerId) => this.#view(this.#load(partnerId, runId), partnerId, { replay: false }) }),
    };
  }

  /** Everything that ends with the run commits together with its last command. */
  #settle(state, content) {
    const timestamp = this.#timestamp();
    const kept = state.status !== 'lost';
    const events = [];
    if (kept) {
      const shares = goldShares(state);
      for (const [playerId, gold] of shares) this.repository.addThreadDust(playerId, gold);
      for (const { item, ownerPlayerId, recovered } of state.loot.items) {
        if (recovered) continue;
        this.repository.addItem(ownerPlayerId, item);
        events.push({ type: 'ItemGenerated', playerId: ownerPlayerId, itemId: item.id, source: content.id, silentStream: true });
      }
    } else {
      for (const { playerId } of state.players) {
        this.bank.loseCarriedGoldInTransaction(playerId, this.bank.getBalance(playerId).carriedGold);
      }
      for (const { item, ownerPlayerId, recovered } of state.loot.items) {
        // Bound and purchased Equipment is never destroyed, matching older death rules.
        if (recovered && !isItemLossProtected(item)) this.teams.deleteItems(ownerPlayerId, [item.id]);
      }
    }
    for (const fighter of state.team) {
      if (fighter.kind === 'hero') {
        this.repository.setPlayerHealth(fighter.id, fighter.hp, timestamp);
        this.reader.progressionRepository.grantExperienceInTransaction(fighter.id, state.loot.experience, { currentHealthAfterCombat: fighter.hp });
      } else {
        this.teams.setHealth(fighter.id, fighter.hp, timestamp);
        this.teams.addExperience(fighter.id, state.loot.experience);
      }
    }
    if (state.status === 'won') {
      this.repository.incrementWorldProgress(content.worldProgressKey, 1);
      const participantIds = state.players.map((player) => player.playerId);
      const completed = { type: 'DungeonCompleted', dungeonId: content.id, runId: state.id, level: runLevel(state), participantIds, silentStream: true };
      events.push(completed, ...participantIds.map((playerId) => ({ ...completed, playerId })));
      for (const playerId of state.openedAreaFor || []) {
        events.push({ type: 'AreaUnlocked', playerId, participantIds, runId: state.id, dungeonId: content.id, areaNumber: content.opensArea.number, silentStream: true });
      }
    } else if (state.status === 'lost') {
      events.push({ type: 'DungeonFailed', dungeonId: content.id, runId: state.id, level: runLevel(state), participantIds: state.players.map((player) => player.playerId), silentStream: true });
    }
    this.locks.releaseInTransaction(state.id);
    const party = this.repository.getPartyForPlayer(state.players[0].playerId);
    if (state.players.length > 1 && party) this.runs.releaseParty(party.id);
    return events;
  }

  /** A boss that opens an Area grows stronger with each team it beats, until someone beats it. */
  #bossRage(content) {
    return content.opensArea ? progressionBossEnrage(this.rage.get(content.id)).percentIncrease : 0;
  }

  #openNextArea(state, content) {
    if (!content.opensArea) return [];
    return state.players.map((player) => player.playerId).filter((playerId) => this.areas.unlockInTransaction(playerId, content.opensArea.number));
  }

  #battleEvents(before, after, content) {
    if (after.lastBattle === before.lastBattle || after.lastBattle?.id === before.lastBattle?.id || after.lastBattle.outcome !== 'victory') return [];
    const enemies = enemiesAt(after, after.lastBattle.nodeId, content);
    return after.players.flatMap(({ playerId }) => enemies.map((enemy) => ({
      type: 'EnemyDefeated', playerId, runId: after.id, battleId: after.lastBattle.id, partySize: after.players.length, enemyId: enemy.definitionId, isBoss: Boolean(enemy.isBoss), silentStream: true,
    })));
  }

  /** Who would enter, and the first plain reason they cannot. */
  #entry(playerId, content) {
    const party = this.repository.getPartyForPlayer(playerId);
    const together = party && party.members.length > 1 ? party : null;
    const now = this.now();
    // The leader goes first: run rules treat the first player as the one who decides.
    const memberIds = together
      ? [together.leaderPlayerId, ...together.members.map((member) => member.playerId).filter((id) => id !== together.leaderPlayerId)]
      : [playerId];
    const players = memberIds.map((id) => ({ playerId: id, name: this.repository.getPlayer(id).displayName }));
    const team = memberIds.flatMap((id) => {
      const [hero, ...teammates] = this.reader.team(id, now);
      return [hero, ...(together ? this.#coopTeammates(teammates) : teammates)];
    });
    return { party: together, players, team, problem: this.#entryProblem({ playerId, together, players, team, content }) };
  }

  /** Two players bring one teammate each: the highest level one, or the earliest hired. */
  #coopTeammates(teammates) {
    return [...teammates].sort((left, right) => right.level - left.level).slice(0, TEAM_RULES.coopTeammates);
  }

  #entryProblem({ playerId, together, players, team, content }) {
    if (content.mustBeInArea) {
      const away = players.find((player) => this.areas.get(player.playerId).currentAreaNumber !== content.areaNumber);
      if (away) return runError('wrong_area', away.playerId === playerId ? `Travel to ${content.areaName} first.` : `${away.name} must travel to ${content.areaName} first.`);
    }
    if (players.length < (content.requiredPlayers || 1)) return runError('party_required', 'This Dungeon takes two players. Form a party first.');
    if (together) {
      if (together.members.length > 2) return runError('party_too_big', 'Dungeon runs are for one or two players.');
      if (together.leaderPlayerId !== playerId) return runError('leader_only', 'Only the party leader can start the run.');
      const waiting = together.members.find((member) => !member.ready);
      if (waiting) return runError('not_ready', `Waiting for ${players.find((player) => player.playerId === waiting.playerId).name} to get ready.`);
    }
    for (const { playerId: id, name } of players) {
      if (this.repository.getActiveRun(id)) return runError('activity_locked', `${id === playerId ? 'You are' : `${name} is`} already in a Dungeon.`);
      try {
        this.locks.assertAllowed(id, 'dungeon');
      } catch (error) {
        return id === playerId ? error : runError('activity_locked', `${name} is busy with another activity.`);
      }
    }
    const down = team.find((fighter) => fighter.hp <= 0);
    return down ? runError('fighter_down', `${down.name} is at 0 HP. Heal or wait before entering.`) : null;
  }

  /** Mirrors run HP onto the saved fighters, so every other screen shows the truth. */
  #saveHealth(state, updatedAt) {
    for (const fighter of state.team) {
      if (fighter.kind === 'hero') this.repository.setPlayerHealth(fighter.id, fighter.hp, updatedAt);
      else this.teams.setHealth(fighter.id, fighter.hp, updatedAt);
    }
  }

  #receipt(state, playerId, eventType, body) {
    return {
      receipt: body ? {
        eventType,
        body,
        dungeonId: state.dungeonId,
        metadata: {
          playerId,
          branchingRunId: state.id,
          status: state.status,
          participantIds: state.players.map((player) => player.playerId),
          ...(eventType === 'DungeonRunFight' ? { battleId: state.lastBattle.id, deaths: state.lastBattle.deaths.length } : {}),
        },
      } : null,
      playerIds: state.players.map((player) => player.playerId),
    };
  }

  #who(state) {
    return state.players.map((player) => player.name).join(' and ');
  }

  #lootText(state) {
    const items = state.loot.items.length;
    return `+${state.loot.gold} Gold${items ? ` · ${plural(items, 'item')}` : ''}`;
  }

  #timestamp() {
    return this.now().toISOString();
  }

  #content(dungeonId) {
    const content = runDungeon(dungeonId);
    if (!content) throw runError('dungeon_not_found', 'That Dungeon does not have branching runs yet.');
    return content;
  }

  #load(playerId, runId) {
    const saved = this.runs.getForPlayer(runId, playerId);
    if (!saved) throw runError('run_not_found', 'That run was not found.');
    return this.#dressed(saved);
  }

  /** The Heroes as they look now, also when they changed it during the run. A fight already fought keeps its own picture. */
  #dressed(saved) {
    const { styles } = this.reader;
    return saved && { ...saved, state: { ...saved.state, team: styles.dress(saved.state.team), fallen: styles.dress(saved.state.fallen) } };
  }

  #view(saved, viewerId, { replay = true } = {}) {
    return projectRun(saved, {
      content: this.#content(saved.state.dungeonId),
      viewerId,
      carriedGold: this.repository.getPlayer(viewerId).threadDust,
      consumables: this.repository.listConsumables(viewerId),
      consumablesOf: (playerId) => this.repository.listConsumables(playerId),
      replay: replay && saved.state.lastBattle ? this.runs.getReplay(saved.state.id) : null,
    });
  }
}
