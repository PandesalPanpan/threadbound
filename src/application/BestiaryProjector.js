import { rareBestiaryId } from '../domain/RareMonsterPolicy.js';

const FIGHTS_WON = new Set(['HuntResolved', 'AdventureResolved']);

/** Counts beaten enemies from facts already committed elsewhere. */
export class BestiaryProjector {
  constructor(bestiaryRepository) { this.bestiary = bestiaryRepository; }

  handle(event) {
    const beaten = event.type === 'EnemyDefeated' || (FIGHTS_WON.has(event.type) && event.victory);
    if (!beaten || !event.playerId || !event.enemyId) return;
    this.bestiary.record(event.playerId, String(event.enemyId));
    if (event.rare) this.bestiary.record(event.playerId, rareBestiaryId(event.enemyId));
  }
}
