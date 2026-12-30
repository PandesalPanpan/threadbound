import { randomUUID } from 'node:crypto';
import { AUTO_HUNT_RULES, STOP_REASONS, addFight, autoHuntSettings, emptyTotals, nextStep } from '../domain/AutoHuntPolicy.js';
import { areaTraining } from '../content/AreaContentCatalog.js';
import { trainingShare } from '../domain/AreaTrainingPolicy.js';
import { SQLiteAreaRepository } from '../infrastructure/SQLiteAreaRepository.js';
import { SQLiteAutoHuntRepository } from '../infrastructure/SQLiteAutoHuntRepository.js';
import { GameCommandRunner } from './GameCommandRunner.js';
import { TeamReader } from './TeamReader.js';

const signed = (amount, noun) => `${amount < 0 ? '−' : '+'}${Math.abs(amount)} ${noun}`;

/** Sends the team hunting on the server, one ordinary Hunt at a time, until a limit is met. */
export class AutoHuntService {
  constructor({ repository, huntService, idFactory = randomUUID, now = () => new Date(), commandRunner = null, teamReader = null }) {
    this.repository = repository;
    this.huntService = huntService;
    this.idFactory = idFactory;
    this.now = now;
    this.hunts = new SQLiteAutoHuntRepository({ database: repository.db });
    this.areas = new SQLiteAreaRepository({ database: repository.db });
    this.reader = teamReader || new TeamReader({ repository });
    this.commands = commandRunner || new GameCommandRunner({ repository });
  }

  /** The current Auto-Hunt, or the last finished one so its result is still there on return. */
  view(playerId) {
    const saved = this.hunts.latest(playerId);
    const training = this.#training(playerId);
    if (!saved) return { autoHunt: null, training };
    const { id, status, startedAt, endsAt, settings, totals: { itemIds, ...totals }, stopReason } = saved;
    return {
      autoHunt: {
        id, status, startedAt, endsAt, settings, stopReason,
        stopText: STOP_REASONS[stopReason] || null,
        // Sold or upgraded-away items are gone, but still count.
        totals: { ...totals, itemCount: itemIds.length, items: itemIds.slice(-12).map((itemId) => this.repository.getItem(itemId)).filter(Boolean) },
        team: this.reader.team(playerId, this.now()),
      },
      training,
    };
  }

  /** Whether the Hero still earns XP here, and up to which level. */
  #training(playerId) {
    const rules = areaTraining(this.areas.get(playerId).currentAreaNumber);
    return { topLevel: rules.lastArea ? null : rules.topLevel, earnsXp: trainingShare({ level: this.reader.heroLevel(playerId), auto: true, ...rules }) > 0 };
  }

  resumeItem(playerId) {
    const saved = this.hunts.latest(playerId);
    if (!saved || saved.status === 'finished') return null;
    const { wins, gold } = saved.totals;
    return { kind: 'auto-hunt', id: saved.id, title: 'Auto-Hunt', detail: `${saved.status === 'resting' ? 'Resting · ' : ''}${wins} won · +${gold} Gold`, expiresAt: saved.endsAt };
  }

  start(playerId, body, idempotencyKey) {
    const settings = autoHuntSettings(body);
    const outcome = this.commands.run({ playerId, idempotencyKey, action: 'auto-hunt-start', payload: settings }, () => {
      if (this.repository.getActiveRun(playerId)) throw Object.assign(new Error('Finish your Dungeon first.'), { code: 'hunt_during_dungeon' });
      if (this.repository.getPlayer(playerId).currentHealth <= 0) throw Object.assign(new Error('You have 0 HP. Heal first.'), { code: 'too_wounded_to_hunt' });
      const id = this.idFactory();
      const startedAt = this.now();
      // Stopping and starting again must not skip the wait after the last fight.
      const readyAt = this.hunts.latest(playerId)?.nextStepAt || '';
      this.repository.activityLocks.acquireInTransaction(playerId, { kind: 'auto-hunt', referenceId: id, activity: 'hunt' });
      this.hunts.create({
        id, playerId, settings, totals: emptyTotals(),
        startedAt: startedAt.toISOString(),
        nextStepAt: readyAt > startedAt.toISOString() ? readyAt : startedAt.toISOString(),
        endsAt: new Date(startedAt.getTime() + settings.maxMinutes * 60_000).toISOString(),
      });
    });
    return { ...outcome, view: this.view(playerId) };
  }

  stop(playerId, _body, idempotencyKey) {
    const outcome = this.commands.run({ playerId, idempotencyKey, action: 'auto-hunt-stop' }, () => {
      const saved = this.hunts.latest(playerId);
      if (!saved || saved.status === 'finished') return {};
      return this.#finishInTransaction(saved, 'stopped');
    });
    return { ...outcome, view: this.view(playerId) };
  }

  /**
   * Takes one step for every team that is due. Time the server was down is not
   * replayed: the team simply carries on. Returns what changed, for live updates.
   */
  advance() {
    const changes = [];
    for (const saved of this.hunts.due(this.now().toISOString())) {
      try {
        changes.push({ playerId: saved.playerId, entry: this.#step(saved) });
      } catch (error) {
        console.error(`Auto-Hunt ${saved.id} could not take its next step:`, error);
        // Read again: the fight itself may already be saved.
        const current = this.hunts.latest(saved.playerId);
        if (current.status !== 'finished') this.#save(current);
      }
    }
    return changes;
  }

  #step(saved) {
    const act = (state) => {
      const { currentHealth: hp, maxHealth: maxHp } = this.repository.getPlayer(saved.playerId);
      return nextStep({ ...state, endsAt: new Date(saved.endsAt), now: this.now(), hp, maxHp });
    };
    let state = saved;
    let step = act(state);
    if (step.fight) {
      const fight = this.huntService.hunt(saved.playerId, { rewardShare: AUTO_HUNT_RULES.rewardShare });
      state = {
        ...saved,
        status: 'hunting',
        totals: addFight(saved.totals, {
          victory: fight.victory, gold: fight.gold, xp: fight.experience, itemId: fight.item?.id || null,
          goldLost: fight.deathPenalty?.goldLost || 0, potions: fight.healthPotionsFound || 0,
        }),
      };
      // Saved before anything else can fail, so a finished fight is never forgotten.
      this.#save(state);
      step = act(state);
    }
    if (step.stop) return this.repository.withTransaction(() => this.commands.stream.append({ kind: 'system', actorPlayerId: saved.playerId, actorName: 'THREADBOUND', ...this.#finishInTransaction(state, step.stop).receipt }));
    this.#save({ ...state, status: step.rest ? 'resting' : 'hunting' });
    return null;
  }

  #save(state) {
    // Paced from when this step was due, so waiting for the sweep never adds up. A step a
    // full interval late (the server was down) restarts from now instead of catching up.
    const pace = AUTO_HUNT_RULES.secondsPerFight * 1000;
    const now = this.now().getTime();
    const due = Date.parse(state.nextStepAt);
    const next = due > now ? due : (now - due < pace ? due : now) + pace;
    this.hunts.save({ ...state, nextStepAt: new Date(next).toISOString() });
  }

  #finishInTransaction(saved, reason) {
    this.hunts.save({ ...saved, status: 'finished', nextStepAt: new Date(this.now().getTime() + AUTO_HUNT_RULES.secondsPerFight * 1000).toISOString(), stopReason: reason });
    this.repository.activityLocks.releaseInTransaction(saved.id);
    const { fights, wins, gold, goldLost, xp, itemIds } = saved.totals;
    const name = this.repository.getPlayer(saved.playerId).displayName;
    const parts = [`${wins}/${fights} won`, signed(gold - goldLost, 'Gold'), signed(xp, 'XP'), ...(itemIds.length ? [signed(itemIds.length, itemIds.length === 1 ? 'item' : 'items')] : [])];
    return { receipt: { eventType: 'AutoHuntFinished', body: `${name}'s Auto-Hunt ended · ${parts.join(' · ')}`, metadata: { autoHuntId: saved.id, reason, fights, wins, gold, goldLost, xp, items: itemIds.length } } };
  }
}
