import { SQLiteActivityStreamRepository } from '../infrastructure/SQLiteActivityStreamRepository.js';
import { SQLiteGameCommandRepository } from '../infrastructure/SQLiteGameCommandRepository.js';

const KEY_PATTERN = /^[\x21-\x7e]{8,128}$/;

/**
 * Runs one player command as one transaction: claim the request key, apply the
 * change, and append at most one public receipt. A repeated key changes nothing.
 */
export class GameCommandRunner {
  constructor({ repository }) {
    this.repository = repository;
    this.commands = new SQLiteGameCommandRepository({ database: repository.db });
    this.stream = new SQLiteActivityStreamRepository({ database: repository.db });
  }

  run({ playerId, idempotencyKey, action, payload = {} }, operation) {
    const key = String(idempotencyKey || '').trim();
    if (!KEY_PATTERN.test(key)) {
      const error = new Error('This action needs a request key of 8 to 128 characters.');
      error.code = 'invalid_idempotency_key';
      throw error;
    }
    return this.repository.withTransaction(() => {
      if (!this.commands.claimInTransaction(playerId, key, JSON.stringify([action, payload]))) {
        return { repeated: true, entry: null, events: [], playerIds: [] };
      }
      const { receipt = null, events = [], playerIds = [playerId] } = operation() || {};
      const entry = receipt ? this.stream.append({
        kind: 'system',
        actorPlayerId: playerId,
        actorName: 'THREADBOUND',
        ...receipt,
      }) : null;
      return { repeated: false, entry, events, playerIds };
    });
  }
}
