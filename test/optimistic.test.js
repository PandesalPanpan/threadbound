import test from 'node:test';
import assert from 'node:assert/strict';
import { sameContent } from '../frontend/src/shell/sameContent.js';
import { guessBank, guessDismiss, guessEquip, guessHire, guessLock, guessLook, guessPotion, guessPurchase, guessQuestAccepted, guessRunCommand, guessSell, guessTeamEquip, guessTitle, guessTitlesSeen, guessUpgrade, guessWearBest, isArriving, withGuesses } from '../frontend/src/shell/optimistic.js';
import { battleCost, nextRooms } from '../frontend/src/screens/presentation.js';
import { createPlayServer } from './fixtures/play-contract.js';

const dashboard = (values = {}) => ({ activeRun: null, character: { currentHealth: 20, maxHealth: 40, potions: [{ id: 'minor', heal: 8, quantity: 2 }, { id: 'major', heal: 40, quantity: 1 }, { id: 'locked', heal: 99, quantity: 1, unlocked: false }], ...values } });
const hp = (view) => view.character.currentHealth;

test('a potion shows its healing at once, never above full HP, and taps add up', () => {
  const answer = dashboard();
  const minor = guessPotion(answer, 'minor');
  const twice = withGuesses(answer, [minor, minor]);
  assert.equal(hp(twice), 36);
  assert.equal(twice.character.potions[0].quantity, 0);
  // The third tap has no potion behind it, so nothing is promised.
  assert.equal(guessPotion(twice, 'minor'), null);
  assert.equal(hp(withGuesses(answer, [minor, minor, minor])), 36);
  assert.equal(hp(withGuesses(answer, [guessPotion(answer, 'major')])), 40);
  assert.equal(hp(answer), 20);
});

test('a guess is laid over the newest answer, so a slower server view is never lost', () => {
  const minor = guessPotion(dashboard(), 'minor');
  assert.equal(hp(withGuesses(dashboard({ currentHealth: 5 }), [minor])), 13);
  assert.equal(hp(withGuesses(dashboard({ currentHealth: 5 }), [])), 5);
});

test('nothing is guessed when the server would refuse', () => {
  assert.equal(guessPotion(dashboard({ currentHealth: 40 })), null);
  assert.equal(guessPotion(dashboard({ potions: [] })), null);
  assert.equal(guessPotion(dashboard(), 'locked'), null);
  assert.equal(guessPotion({ ...dashboard(), activeRun: { id: 'run' } }), null);
});

test('a run potion, a move and Ready match what the server then answers', () => {
  const server = createPlayServer({ partner: { playerId: 'player-2', name: 'Pal' } });
  const post = (path, body, actor) => server.handle('POST', path, body, actor).body;
  let run = post('/api/dungeon-runs', { dungeonId: 'frayed-hollow' });
  run = post('/api/dungeon-runs/run-1/move', { version: run.version, nodeId: 'a2' });
  const potion = { fighterId: 'mate-orla', potionId: run.potions[0].id };
  const move = { placements: { 'mate-orla': { x: 0, y: 7 } } };
  for (const [action, body] of [['ready', { ready: true }], ['formation', move], ['potion', potion]]) {
    const guessed = guessRunCommand(run, action, body, 'player-1')(run);
    const { version, traits, risk, ...answered } = post(`/api/dungeon-runs/run-1/${action}`, { version: run.version, ...body }, 'player-1');
    assert.deepEqual({ team: guessed.team, players: guessed.players, potions: guessed.potions }, { team: answered.team, players: answered.players, potions: answered.potions }, action);
    run = { ...answered, version, traits, risk };
  }
  // A fight is never guessed, and neither is a tap that does not fit the room.
  for (const action of ['fight', 'move', 'card', 'buy', 'rest', 'continue']) assert.equal(guessRunCommand(run, action, {}, 'player-1'), null, action);
});

test('hiring shows the teammate and the price at once, and never more than the rules allow', () => {
  const team = createPlayServer().teamView();
  const hired = guessHire({ offerId: 'offer-bram' })(team);
  assert.equal(hired.gold, team.gold - 40);
  assert.equal(hired.fighters.at(-1).name, 'Bram Oxley');
  assert.equal(isArriving(hired.fighters.at(-1)), true);
  assert.equal(hired.roster.offers[1].hired, true);
  assert.equal(guessHire({ offerId: 'offer-free' })(hired), hired, 'a full team stays as it is');
  assert.equal(guessHire({ offerId: 'offer-sefa' })(team), team, 'too expensive');
  assert.equal(guessHire({ offerId: 'offer-free' })({ ...team, locked: 'auto-hunt' }).fighters.length, team.fighters.length);
  assert.deepEqual(guessDismiss({ fighterId: 'mate-orla' })(team).fighters.map((fighter) => fighter.id), ['player-1', 'mate-tomas']);
  assert.equal(guessDismiss({ fighterId: 'player-1' })(team).fighters.length, 3);
  const swapped = guessTeamEquip({ fighterId: 'mate-orla', item: team.fighters[0].equipment.weapon })(team);
  assert.equal(swapped.fighters[0].equipment.weapon, null);
  assert.equal(swapped.fighters[1].equipment.weapon.id, 'gear-sword');
});

test('after a fight the player sees what it took and every room ahead, even before picking a card', () => {
  const server = createPlayServer();
  const post = (path, body = {}) => server.handle('POST', path, body).body;
  let run = post('/api/dungeon-runs', { dungeonId: 'frayed-hollow' });
  run = post('/api/dungeon-runs/run-1/move', { version: run.version, nodeId: 'a2' });
  const before = new Map(run.team.map((fighter) => [fighter.id, fighter.hp]));
  run = post('/api/dungeon-runs/run-1/fight', { version: run.version });
  for (const [id, lost] of battleCost(run.lastBattle)) if (before.has(id)) assert.ok(lost >= 0 && lost <= before.get(id));
  assert.equal(battleCost(null).size, 0);
  assert.deepEqual(nextRooms(run).map((room) => room.id), ['b1', 'b2']);
  assert.deepEqual(nextRooms({ ...run, phase: 'card' }).map((room) => room.id), ['b1', 'b2']);
});

const purse = (gold, bankedGold = 0) => ({ dashboard: { character: { gold, equipment: {} }, inventory: [{ id: 'helm', slot: 'helmet' }] }, shop: { bank: { bankedGold }, offers: [] } });

test('Bank taps move Gold between the two balances and stack', () => {
  const seen = purse(10, 5);
  const taps = [guessBank(seen, 'deposit', 4), guessBank(seen, 'withdraw', 1)];
  assert.equal(withGuesses(seen.dashboard, taps).character.gold, 7);
  assert.equal(withGuesses(seen.shop, taps, 'shop').bank.bankedGold, 8);
  assert.equal(guessBank(seen, 'deposit', 11), null);
  assert.equal(guessBank(seen, 'withdraw', 6), null);
});

test('buying takes only the price on the shelf, and only what the player can pay', () => {
  const seen = purse(10);
  const shown = withGuesses(seen.dashboard, [guessPurchase(seen, { cost: 8 })]);
  assert.equal(shown.character.gold, 2);
  assert.equal(shown.inventory.length, 1);
  assert.equal(guessPurchase(seen, { cost: 11 }), null);
  assert.equal(guessPurchase(seen, { cost: 1, available: false }), null);
  assert.equal(guessPurchase({ dashboard: { ...seen.dashboard, activeRun: { id: 'run' } } }, { cost: 1 }), null);
});

test('equipping shows an owned item in its slot, and a Quest only leaves the board once', () => {
  const seen = purse(0);
  assert.equal(withGuesses(seen.dashboard, [guessEquip(seen, { id: 'helm', slot: 'helmet' })]).character.equipment.helmet.id, 'helm');
  assert.equal(guessEquip(seen, { id: 'someone-elses', slot: 'helmet' }), null);
  const board = { quests: [{ id: 'a', state: 'available' }, { id: 'b', state: 'completed' }] };
  assert.deepEqual(withGuesses(board, [guessQuestAccepted('a'), guessQuestAccepted('b')], 'quests').quests.map((quest) => quest.state), ['active', 'completed']);
});

const packed = () => {
  const next = { cost: 8, statKey: 'defenseBonus', statIncrease: 1, statText: '+1 Defense' };
  const item = (id, extra = {}) => ({ id, slot: 'helmet', defenseBonus: 1, sellValue: 5, nextUpgrade: next, progression: { level: 0, maxLevel: 1 }, ...extra });
  const worn = item('worn');
  return { dashboard: { character: { gold: 10, equipment: { helmet: worn } }, inventory: [worn, item('a'), item('b', { sellValue: 7 }), item('locked', { locked: true }), item('mates', { wornBy: 'Orla' }), item('bound', { sellValue: null })] } };
};

test('a sale takes the items and pays the shown prices at once, and is never promised for an item that must stay', () => {
  const seen = packed();
  const guess = guessSell(seen, [{ id: 'a' }, { id: 'b' }]);
  const shown = withGuesses(seen.dashboard, [guess]);
  assert.equal(shown.character.gold, 22);
  assert.deepEqual(shown.inventory.map((item) => item.id), ['worn', 'locked', 'mates', 'bound']);
  // Laid over an answer that already lacks one of them, only the other is still paid for.
  assert.equal(withGuesses({ ...seen.dashboard, inventory: seen.dashboard.inventory.slice(0, 2) }, [guess]).character.gold, 15);
  for (const id of ['worn', 'locked', 'mates', 'bound', 'gone']) assert.equal(guessSell(seen, [{ id: 'a' }, { id }]), null, id);
  assert.equal(guessSell({ dashboard: { ...seen.dashboard, activeRun: { id: 'run' } } }, [{ id: 'a' }]), null);
});

test('an Upgrade shows its known gain and price wherever the item is, and waits for the reply before the next', () => {
  const seen = packed();
  const shown = withGuesses(seen.dashboard, [guessUpgrade(seen, { id: 'worn' })]);
  for (const item of [shown.inventory[0], shown.character.equipment.helmet]) assert.deepEqual([item.defenseBonus, item.progression.level, item.nextUpgrade], [2, 1, null]);
  assert.equal(shown.character.gold, 2);
  assert.equal(guessUpgrade({ dashboard: shown }, { id: 'worn' }), null);
  assert.equal(guessUpgrade({ dashboard: shown }, { id: 'a' }), null);
  assert.equal(guessSell({ dashboard: withGuesses(seen.dashboard, [guessUpgrade(seen, { id: 'a' })]) }, [{ id: 'a' }]), null);
});

test('a lock, the best gear and several potions show at once', () => {
  const seen = packed();
  assert.equal(withGuesses(seen.dashboard, [guessLock({ id: 'worn' }, true)]).character.equipment.helmet.locked, true);
  const [, better] = seen.dashboard.inventory;
  assert.equal(withGuesses(seen.dashboard, [guessWearBest(seen, [{ slot: 'helmet', item: better }])]).character.equipment.helmet.id, 'a');
  assert.equal(guessWearBest(seen, []), null);
  const shopper = { dashboard: { character: { gold: 20, potions: [{ id: 'minor', quantity: 1 }] } } };
  const offer = { cost: 5, quantity: 1, potionId: 'minor' };
  const { gold, potions } = withGuesses(shopper.dashboard, [guessPurchase(shopper, offer, 4)]).character;
  assert.deepEqual([gold, potions[0].quantity], [0, 5]);
  assert.equal(guessPurchase(shopper, offer, 5), null);
});

test('an unchanged chat entry is recognised, and any difference is not', () => {
  const entry = () => ({ id: 'e', metadata: { turns: [{ hp: 3 }, null], gold: 0 } });
  assert.equal(sameContent(entry(), entry()), true);
  assert.equal(sameContent(entry(), { ...entry(), metadata: { turns: [{ hp: 2 }, null], gold: 0 } }), false);
  assert.equal(sameContent({ a: undefined }, { b: undefined }), false);
  assert.equal(sameContent({ a: [] }, { a: {} }), false);
  assert.equal(sameContent(undefined, entry()), false);
});

test('a look and a title show on the tap and touch nothing else', () => {
  const answer = { ...dashboard({ visualAssetId: 'character.road-sellsword.v1', title: null }), titleNews: [{ id: 'wolfbane', name: 'Wolfbane' }] };
  const shown = withGuesses(answer, [guessLook({ visualAssetId: 'character.trail-hunter.v1' }), guessTitle({ id: 'wolfbane', name: 'Wolfbane' })]);
  assert.deepEqual(shown, { ...answer, titleNews: [], character: { ...answer.character, visualAssetId: 'character.trail-hunter.v1', title: 'Wolfbane' } });
  assert.equal(withGuesses(shown, [guessTitle(null)]).character.title, null);
  assert.deepEqual(withGuesses(answer, [guessTitlesSeen()]), { ...answer, titleNews: [] });
});
