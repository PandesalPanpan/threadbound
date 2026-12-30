import { SQLiteVisitRepository } from '../infrastructure/SQLiteVisitRepository.js';

const WRITE_EVERY_MS = 5 * 60_000;

/** Notes that a player is here. The phone asks for the dashboard all the time, so most calls write nothing. */
export class VisitService {
  constructor({ repository, now = () => new Date() }) {
    this.visits = new SQLiteVisitRepository({ database: repository.db });
    this.now = now;
    this.noted = new Map();
  }

  note(playerId) {
    const at = this.now();
    const last = this.noted.get(playerId);
    const sameDay = last && last.toISOString().slice(0, 10) === at.toISOString().slice(0, 10);
    if (sameDay && at - last < WRITE_EVERY_MS) return;
    this.noted.set(playerId, at);
    try {
      this.visits.record(playerId, at);
    } catch (error) {
      // Counting visits must never keep anybody from playing.
      console.error('Could not note a visit:', error);
    }
  }
}
