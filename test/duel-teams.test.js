import assert from 'node:assert/strict';
import test from 'node:test';
import { duelWords, fromOtherSide } from '../frontend/src/battle/otherSide.js';
import { DuelChallengeService } from '../src/application/DuelChallengeService.js';
import { DuelService } from '../src/application/DuelService.js';
import { DUEL_CHALLENGE_RULES } from '../src/domain/DuelChallengePolicy.js';
import { SQLiteGameRepository } from '../src/infrastructure/SQLiteGameRepository.js';
import { SQLiteTeamRepository } from '../src/infrastructure/SQLiteTeamRepository.js';

function setup() {
  let ids = 0;
  const repository = new SQLiteGameRepository({ filename: ':memory:', idFactory: () => `player-${(ids += 1)}` });
  const teams = new SQLiteTeamRepository({ database: repository.db });
  const clock = { at: new Date('2027-01-02T10:00:00.000Z') };
  const now = () => clock.at;
  const events = [];
  const duels = new DuelService({ repository, eventBus: { publish: (event) => events.push(event) }, now });
  const challenges = new DuelChallengeService({ repository, duelService: duels, describe: (id) => ({ name: repository.getPlayer(id).displayName }), now });
  const join = (name, templates = []) => {
    const { id } = repository.getOrCreatePlayer({ threadedUserId: name, displayName: name });
    templates.forEach((templateId, index) => teams.add({ id: `${id}:mate-${index}`, ownerPlayerId: id, templateId, name: `${name} ${index + 1}`, experience: 0, hp: 1, hpUpdatedAt: now().toISOString() }));
    return id;
  };
  let keys = 0;
  const key = () => `key-000${(keys += 1)}`;
  return { repository, teams, duels, challenges, clock, events, join, key };
}
const refusal = (code) => (error) => error.code === code;
const ofTeam = (event, team) => event.battleReplay.arenaReplay.combatants.filter((unit) => unit.team === team);

test('a rival brings as many teammates as the player does', () => {
  const { duels, events, join } = setup();
  duels.duel(join('Solo'), 'guild-mira');
  duels.duel(join('Trio', ['stable-hand', 'wall-archer']), 'guild-mira');
  duels.duel(join('Full', ['stable-hand', 'wall-archer', 'wayfarer-healer']), 'guild-rook');
  assert.deepEqual(events.map((event) => [ofTeam(event, 'players').length, ofTeam(event, 'enemies').length]), [[1, 1], [3, 3], [4, 4]]);
  assert.deepEqual(events[1].teamSizes, [3, 3]);
  assert.deepEqual(ofTeam(events[1], 'enemies').map((unit) => unit.name), ['Mira', 'Odell', 'Sorrel']);
});

test('everyone fights rested, keeps their formation, and goes home as they came', () => {
  const { repository, teams, duels, events, join } = setup();
  const player = join('Ana', ['tower-guard']);
  teams.setPosition?.(`${player}:mate-0`, { x: 0, y: 5 });
  repository.db.prepare('UPDATE players SET current_health = 3 WHERE id = ?').run(player);
  const before = JSON.stringify([repository.getPlayer(player).currentHealth, teams.list(player)]);
  duels.duel(player, 'guild-lio');
  for (const unit of events[0].battleReplay.arenaReplay.combatants) assert.equal(unit.hp, unit.maxHp);
  for (const unit of ofTeam(events[0], 'enemies')) assert.ok(unit.y <= 2, 'the other team starts across the board');
  assert.equal(JSON.stringify([repository.getPlayer(player).currentHealth, teams.list(player)]), before);
});

test('two equal teams win about as often from either side', () => {
  const { duels, join } = setup();
  const equal = ['mine-breaker', 'trail-hunter', 'ash-reader'];
  const wins = { win: 0, loss: 0, draw: 0 };
  for (let index = 0; index < 120; index += 1) {
    const event = duels.fightPlayers(join(`left-${index}`, equal), join(`right-${index}`, equal), `even-${index}`);
    wins[event.outcome] += 1;
  }
  // A fair coin lands outside this about once in ten thousand runs, and these fights are seeded, so they never change by chance.
  assert.ok(wins.win > 38 && wins.loss > 38, JSON.stringify(wins));
});

test('two healers cannot keep a Duel going forever', () => {
  const { duels, join } = setup();
  const patient = ['tower-guard', 'wall-archer', 'wayfarer-healer'];
  for (let index = 0; index < 4; index += 1) {
    const event = duels.fightPlayers(join(`one-${index}`, patient), join(`two-${index}`, patient), `patient-${index}`);
    assert.ok(event.battleReplay.arenaReplay.durationMs < 60_000);
  }
});

test('a Duel between players happens only once the other accepts', () => {
  const { duels, challenges, events, join, key } = setup();
  const [ana, bo] = [join('Ana', ['stable-hand']), join('Bo')];
  const asked = challenges.send(ana, { playerId: bo }, 'ask-0001');
  assert.deepEqual([asked.playerIds, asked.events, asked.entry], [[ana, bo], [], null]);
  assert.equal(duels.duelRepository.recordFor(ana).total, 0);
  const [call] = challenges.view(bo).received;
  assert.equal(call.player.name, 'Ana');
  assert.equal(challenges.view(ana).sent[0].player.name, 'Bo');
  assert.throws(() => challenges.accept(ana, call.id, key()), refusal('duel_challenge_over'), 'nobody accepts for someone else');

  const accepted = challenges.accept(bo, call.id, 'yes-0001');
  const [event] = accepted.events;
  assert.deepEqual([event.playerId, event.opponentId, event.actorId, event.targetPlayerId], [ana, bo, bo, bo]);
  assert.deepEqual(event.teamSizes, [2, 1]);
  assert.equal(accepted.view.duelId, event.duelId);
  assert.equal(duels.duelRepository.recordFor(ana).total, 1);
  assert.equal(duels.duelRepository.recordFor(bo).total, 1);
  assert.deepEqual(events, [], 'the command publishes it once it is saved');

  // A lost answer, tapped again, fights nothing twice.
  assert.equal(challenges.accept(bo, call.id, 'yes-0001').repeated, true);
  assert.throws(() => challenges.accept(bo, call.id, key()), refusal('duel_challenge_over'));
  assert.deepEqual(challenges.view(bo), { received: [], sent: [], fought: [] });

  const [fought] = challenges.view(ana).fought;
  assert.deepEqual([fought.player.name, fought.duelId], ['Bo', event.duelId]);
  challenges.markSeen(bo, fought.id);
  assert.equal(challenges.view(ana).fought.length, 1, 'only the challenger puts it away');
  challenges.markSeen(ana, fought.id);
  assert.equal(challenges.view(ana).fought.length, 0);
});

test('asking someone who already asked you is a yes', () => {
  const { challenges, join, key } = setup();
  const [ana, bo] = [join('Ana'), join('Bo')];
  challenges.send(ana, { playerId: bo }, key());
  const both = challenges.send(bo, { playerId: ana }, key());
  assert.equal(both.events[0].type, 'DuelResolved');
  assert.deepEqual([both.events[0].playerId, both.events[0].opponentId], [ana, bo]);
});

test('challenges are refused, taken back, limited, and forgotten', () => {
  const { repository, challenges, clock, join, key } = setup();
  const [ana, bo] = [join('Ana'), join('Bo')];
  assert.throws(() => challenges.send(ana, { playerId: ana }, key()), refusal('duel_self_target'));
  assert.throws(() => challenges.send(ana, { playerId: 'nobody' }, key()), refusal('duel_opponent_unavailable'));
  challenges.send(ana, { playerId: bo }, key());
  assert.throws(() => challenges.send(ana, { playerId: bo }, key()), refusal('duel_already_asked'));

  challenges.decline(bo, challenges.view(bo).received[0].id, key());
  assert.throws(() => challenges.send(ana, { playerId: bo }, key()), (error) => refusal('duel_refused_lately')(error) && /10 min/.test(error.message));
  clock.at = new Date(clock.at.getTime() + DUEL_CHALLENGE_RULES.restAfterNoMs);
  challenges.send(ana, { playerId: bo }, key());
  challenges.cancel(ana, challenges.view(ana).sent[0].id, key());
  assert.equal(challenges.view(bo).received.length, 0);

  challenges.send(ana, { playerId: bo }, key());
  const { id } = challenges.view(bo).received[0];
  clock.at = new Date(clock.at.getTime() + DUEL_CHALLENGE_RULES.opensForMs);
  assert.equal(challenges.view(bo).received.length, 0, 'it closes after a day');
  assert.throws(() => challenges.accept(bo, id, key()), refusal('duel_challenge_over'));

  for (let index = 0; index < DUEL_CHALLENGE_RULES.mostSent; index += 1) challenges.send(ana, { playerId: join(`friend-${index}`) }, key());
  assert.throws(() => challenges.send(ana, { playerId: bo }, key()), refusal('duel_too_many_sent'));
  assert.equal(repository.db.prepare("SELECT COUNT(*) AS kept FROM duel_challenges WHERE opponent_id = ?").get(bo).kept, 0, 'old ones do not pile up');
});

test('nobody accepts a Duel in the middle of a Dungeon', () => {
  const { repository, challenges, join, key } = setup();
  const [ana, bo] = [join('Ana'), join('Bo')];
  challenges.send(ana, { playerId: bo }, key());
  repository.activityLocks.assertAllowed = (_player, activity) => { throw Object.assign(new Error('Finish'), { code: 'activity_locked', activity }); };
  assert.throws(() => challenges.accept(bo, challenges.view(bo).received[0].id, key()), refusal('activity_locked'));
  assert.equal(challenges.view(bo).received.length, 1, 'it still waits');
});

test('the other player sees the same Duel from their own side', () => {
  const { duels, join } = setup();
  const [ana, bo] = [join('Ana', ['wall-archer']), join('Bo')];
  const event = duels.fightPlayers(ana, bo, 'duel-sides');
  const theirs = event.battleReplay.arenaReplay;
  const mine = fromOtherSide(theirs);
  const bosHero = mine.combatants.find((unit) => unit.id === bo);
  assert.deepEqual([bosHero.team, bosHero.y >= 5], ['players', true]);
  assert.equal(mine.outcome, { victory: 'defeat', defeat: 'victory' }[theirs.outcome]);
  assert.deepEqual(fromOtherSide(mine).combatants.map(({ id, x, y, team }) => ({ id, x, y, team })), theirs.combatants.map(({ id, x, y, team }) => ({ id, x, y, team })));
  assert.equal(mine.events.length, theirs.events.length);

  const won = { ...event, outcome: 'win', standing: 1 };
  assert.deepEqual(duelWords(won, ana), { title: 'You beat Bo', detail: '1 of 2 still standing' });
  assert.equal(duelWords(won, bo).title, 'Ana beat you');
  assert.equal(duelWords(won, 'someone').title, 'Ana beat Bo');
});
