import { randomUUID } from 'node:crypto';
import { DUEL_CHALLENGE_RULES, challengeBlock, expiresAt } from '../domain/DuelChallengePolicy.js';
import { SQLiteDuelChallengeRepository } from '../infrastructure/SQLiteDuelChallengeRepository.js';
import { GameCommandRunner } from './GameCommandRunner.js';

const DAY = 86_400_000;
const refuse = (code, message) => Object.assign(new Error(message), { code });

/**
 * One player asks another for a Duel, and nothing happens until they accept.
 * Asking, declining, and taking it back stay between the two of them; only the
 * Duel itself is shown in the chat.
 */
export class DuelChallengeService {
  constructor({ repository, duelService, describe, commandRunner = null, challenges = null, idFactory = randomUUID, now = () => new Date() }) {
    this.repository = repository;
    this.duelService = duelService;
    this.describe = describe;
    this.commands = commandRunner || new GameCommandRunner({ repository });
    this.challenges = challenges || new SQLiteDuelChallengeRepository({ database: repository.db });
    this.idFactory = idFactory;
    this.now = now;
  }

  /** Travels with every dashboard: two small indexed reads, and names only when there is something to show. */
  view(playerId) {
    const now = this.now().toISOString();
    const sent = this.challenges.sent(playerId, now);
    const between = (challenge, otherId) => ({ id: challenge.id, player: { id: otherId, ...this.describe(otherId) }, expiresAt: challenge.expiresAt });
    return {
      received: this.challenges.received(playerId, now).map((challenge) => between(challenge, challenge.challengerId)),
      sent: sent.filter((challenge) => challenge.state === 'waiting').map((challenge) => between(challenge, challenge.opponentId)),
      // Duels someone accepted while you were busy with something else.
      fought: sent.filter((challenge) => challenge.state === 'fought').map((challenge) => ({
        id: challenge.id,
        player: { id: challenge.opponentId, ...this.describe(challenge.opponentId) },
        duelId: challenge.duelId,
        outcome: this.duelService.duelRepository.get(challenge.duelId)?.outcome || 'draw',
      })),
    };
  }

  send(playerId, { playerId: opponentId }, idempotencyKey) {
    return this.#command(playerId, idempotencyKey, 'duel-ask', { opponentId }, () => {
      const at = this.now();
      const now = at.toISOString();
      this.#tidy(at);
      const target = this.repository.getPlayer(String(opponentId || ''));
      // Both asked for the same Duel, so there is nobody left to ask.
      const theirs = target && this.challenges.waitingBetween(target.id, playerId, now);
      if (theirs) return this.#fight(theirs, now);
      const opponent = target && { id: target.id, name: target.displayName };
      const block = challengeBlock({
        challengerId: playerId,
        opponent,
        already: Boolean(opponent && this.challenges.waitingBetween(playerId, opponent.id, now)),
        sent: this.challenges.sent(playerId, now).filter((challenge) => challenge.state === 'waiting').length,
        received: opponent ? this.challenges.received(opponent.id, now).length : 0,
        refusedAt: opponent && this.challenges.refusedAt(playerId, opponent.id),
      }, at);
      if (block) throw refuse(block.code, block.message);
      this.challenges.add({ id: this.idFactory(), challengerId: playerId, opponentId: opponent.id, expiresAt: expiresAt(at) });
      return { playerIds: [playerId, opponent.id] };
    });
  }

  accept(playerId, challengeId, idempotencyKey) {
    return this.#command(playerId, idempotencyKey, 'duel-accept', { challengeId }, () => (
      this.#fight(this.#waiting(challengeId, 'opponentId', playerId), this.now().toISOString())
    ));
  }

  decline(playerId, challengeId, idempotencyKey) {
    return this.#command(playerId, idempotencyKey, 'duel-decline', { challengeId }, () => {
      const challenge = this.#waiting(challengeId, 'opponentId', playerId);
      this.challenges.answer(challenge.id, 'refused', this.now().toISOString());
      return { playerIds: [playerId, challenge.challengerId] };
    });
  }

  cancel(playerId, challengeId, idempotencyKey) {
    return this.#command(playerId, idempotencyKey, 'duel-cancel', { challengeId }, () => {
      const challenge = this.#waiting(challengeId, 'challengerId', playerId);
      this.challenges.remove(challenge.id);
      return { playerIds: [playerId, challenge.opponentId] };
    });
  }

  /** The challenger watched it, or does not want to. Repeating it changes nothing. */
  markSeen(playerId, challengeId) {
    this.challenges.markSeen(playerId, String(challengeId || ''));
  }

  /** The one who says yes must be free to fight. The one who asked said so when they asked. */
  #fight(challenge, now) {
    this.duelService.assertReady(challenge.opponentId);
    const event = this.duelService.fightPlayers(challenge.challengerId, challenge.opponentId);
    this.challenges.answer(challenge.id, 'fought', now, event.duelId);
    return { events: [event], playerIds: [challenge.challengerId, challenge.opponentId] };
  }

  #waiting(challengeId, role, playerId) {
    const challenge = this.challenges.get(challengeId);
    if (challenge?.[role] !== playerId || challenge.state !== 'waiting' || challenge.expiresAt <= this.now().toISOString()) {
      throw refuse('duel_challenge_over', 'That challenge is over.');
    }
    return challenge;
  }

  #command(playerId, idempotencyKey, action, payload, operation) {
    const outcome = this.commands.run({ playerId, idempotencyKey, action, payload }, operation);
    return { ...outcome, view: { duelId: outcome.events[0]?.duelId || null } };
  }

  #tidy(at) {
    const before = (ms) => new Date(at.getTime() - ms).toISOString();
    this.challenges.tidy({ now: at.toISOString(), refusedBefore: before(DUEL_CHALLENGE_RULES.restAfterNoMs), foughtBefore: before(DAY) });
  }
}
