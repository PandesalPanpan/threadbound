import { randomUUID } from 'node:crypto';
import { projectAutomaticBattleResult } from './AutomaticBattleReadModel.js';
import { TeamReader } from './TeamReader.js';
import { FOUNDATION_GUILD_HALL_ROSTERS } from '../content/FoundationGuildHallCatalog.js';
import { resolveVisualAssetId } from '../content/VisualAssetCatalog.js';
import { resolveDuelBattle } from '../domain/DuelBattle.js';
import { SQLiteDuelRepository } from '../infrastructure/SQLiteDuelRepository.js';
import { SQLiteSimulatedAdventurerRepository } from '../infrastructure/SQLiteSimulatedAdventurerRepository.js';

function refuse(code, message) {
  return Object.assign(new Error(message), { code });
}

function catalogRival(rivalId) {
  for (const entries of Object.values(FOUNDATION_GUILD_HALL_ROSTERS)) {
    const match = entries.find((entry) => entry.adventurer.id === rivalId);
    if (match) return match;
  }
  return null;
}

/**
 * Duels between two teams: against a Guild Hall rival, or against another player.
 *
 * The shared battle engine decides the fight. This service loads both teams, saves
 * the immutable result, and describes it once. Duels are for sport: they never
 * change anyone's HP, Gold, Honey, XP, or items.
 */
export class DuelService {
  constructor({
    repository,
    eventBus,
    teamReader = null,
    simulatedAdventurerRepository = null,
    duelRepository = null,
    idFactory = randomUUID,
    now = () => new Date(),
  } = {}) {
    if (!repository) throw new Error('DuelService requires the game repository.');
    if (!eventBus) throw new Error('DuelService requires the event bus.');
    if (typeof idFactory !== 'function') throw new Error('DuelService idFactory must be a function.');
    this.repository = repository;
    this.eventBus = eventBus;
    this.teamReader = teamReader || new TeamReader({ repository });
    this.simulatedAdventurerRepository = simulatedAdventurerRepository || new SQLiteSimulatedAdventurerRepository({ database: repository.db });
    this.duelRepository = duelRepository || new SQLiteDuelRepository({ database: repository.db });
    this.idFactory = idFactory;
    this.now = now;
  }

  /** A rival brings as many teammates as the player does, up to their whole team. */
  duel(playerId, rivalId, { duelId = null } = {}) {
    const targetId = String(rivalId || '').trim();
    const requestedIdentity = String(duelId || '').trim();
    const existing = requestedIdentity ? this.duelRepository.get(requestedIdentity) : null;
    if (existing) return this.#again(existing, playerId, targetId);

    this.assertReady(playerId);
    const challenger = this.#playerTeam(playerId);
    const seeded = catalogRival(targetId);
    if (!seeded) throw refuse('duel_opponent_unavailable', 'Duel opponent is not available in the Guild Hall.');
    const rival = this.simulatedAdventurerRepository.ensure(seeded.adventurer).adventurer;
    const fighters = this.teamReader.rivalTeam(rival, {
      visualAssetId: resolveVisualAssetId({ id: rival.id, spriteVariant: seeded.spriteVariant }, 'character'),
      teammates: challenger.fighters.length - 1,
    });
    const { event, battle, recorded } = this.fight(challenger, { id: rival.id, name: rival.name, fighters }, requestedIdentity || this.idFactory());
    if (recorded.applied) this.eventBus.publish(event);

    const hero = battle.details.combatants.find((combatant) => combatant.id === rival.id);
    return Object.freeze({
      duelId: event.duelId,
      opponent: Object.freeze({
        id: rival.id,
        name: rival.name,
        level: rival.level,
        stats: rival.stats,
        equipment: rival.equipment,
        visualAssetId: hero?.visualAssetId || null,
        signatureSkill: hero?.signatureSkill || null,
      }),
      outcome: event.outcome,
      replayed: recorded.replayed,
      record: event.challengerRecord,
      opponentRecord: event.opponentRecord,
      battle: recorded.duel.battleReplay || battle,
    });
  }

  /**
   * Fights a Duel one player asked for and the other accepted. Call it inside the
   * command's transaction and publish the returned event once that is saved.
   */
  fightPlayers(challengerId, opponentId, duelId = this.idFactory()) {
    const { event } = this.fight(this.#playerTeam(challengerId), this.#playerTeam(opponentId), duelId);
    return { ...event, actorId: opponentId, targetPlayerId: opponentId };
  }

  assertReady(playerId) {
    this.repository.activityLocks?.assertAllowed(playerId, 'duel');
    if (this.repository.getActiveRun(playerId)) throw refuse('duel_during_dungeon', 'Finish the active dungeon before starting a Duel.');
  }

  fight(challenger, opponent, duelId) {
    const identity = String(duelId || '').trim();
    if (!identity) throw new Error('Duel id is required.');
    const result = resolveDuelBattle({ challenger, opponent, duelId: identity });
    const battle = projectAutomaticBattleResult(result.battle, { viewerId: challenger.id });
    const turnCount = result.battle.turns.length;
    const { outcome, winnerId, loserId } = result;
    const recorded = this.duelRepository.recordResult({
      duelId: identity, challengerId: challenger.id, opponentId: opponent.id, outcome, winnerId, loserId, turnCount, battleReplay: battle,
    });
    const standing = result.battle.combatants.filter((fighter) => fighter.hp > 0 && fighter.team === (outcome === 'loss' ? 'enemies' : 'players')).length;
    const event = {
      type: 'DuelResolved',
      playerId: challenger.id,
      duelId: identity,
      challengerName: challenger.name,
      opponentId: opponent.id,
      opponentName: opponent.name,
      outcome,
      winnerId,
      loserId,
      standing,
      teamSizes: [challenger.fighters.length, opponent.fighters.length],
      turnCount,
      challengerRecord: this.duelRepository.recordFor(challenger.id),
      opponentRecord: this.duelRepository.recordFor(opponent.id),
      receiptText: battle.receipt.text,
      battleReplay: battle,
    };
    return { event, battle, recorded };
  }

  #playerTeam(playerId) {
    const fighters = this.teamReader.team(playerId, this.now());
    return { id: playerId, name: fighters[0].name, fighters };
  }

  #again(existing, playerId, targetId) {
    if (existing.challengerId !== playerId || existing.opponentId !== targetId) {
      throw refuse('duel_replay_mismatch', 'Duel id was already used for a different battle.');
    }
    const fought = existing.battleReplay?.details?.combatants?.find((combatant) => combatant.id === targetId) || null;
    const seeded = catalogRival(targetId)?.adventurer;
    return Object.freeze({
      duelId: existing.duelId,
      opponent: Object.freeze({
        id: targetId,
        name: fought?.label || seeded?.name || targetId,
        level: seeded?.level ?? null,
        stats: fought?.stats || seeded?.stats || null,
        equipment: fought?.equipment || seeded?.equipment || null,
        visualAssetId: fought?.visualAssetId || null,
        signatureSkill: fought?.signatureSkill || null,
      }),
      outcome: existing.outcome,
      replayed: true,
      record: this.duelRepository.recordFor(playerId),
      opponentRecord: this.duelRepository.recordFor(targetId),
      battle: existing.battleReplay,
    });
  }
}
