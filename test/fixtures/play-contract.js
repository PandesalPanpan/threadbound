import { planTeamHealing } from '../../src/domain/RunHealingPolicy.js';
import { simulateArenaCombat } from '../../src/domain/ArenaCombatEngine.js';

/**
 * A test-only stand-in for the Team and Dungeon-run endpoints, shaped like the
 * contract in docs/AUTOBATTLER_RUNS.md. Fights come from the real engine.
 * Nothing in frontend/ imports this file.
 */

const NO_GEAR = Object.freeze({ weapon: null, helmet: null, armor: null, boots: null, accessory: null });
const gear = (id, name, slot, visualAssetId, stats = {}, extra = {}) => ({ id, name, slot, rarity: 'common', visualAssetId, ...stats, ...extra });

const SKILLS = {
  'shield-break': { id: 'shield-break', name: 'Shield Break', description: 'A crushing blow that lowers Defense.' },
  'mending-chorus': { id: 'mending-chorus', name: 'Mending Chorus', description: 'Restores HP and Mana to the team.' },
  thornwake: { id: 'thornwake', name: 'Thornwake', description: 'Drives in a thorn that poisons for two turns.' },
  'blood-pact': { id: 'blood-pact', name: 'Blood Pact', description: 'Spends a little HP on a much harder hit.' },
  'ember-burst': { id: 'ember-burst', name: 'Ember Burst', description: 'Splashes fire over every enemy.' },
};
const ROLE_LABELS = { frontline: 'Frontline', ranged: 'Ranged', healer: 'Healer' };

function fighter(id, name, role, visualAssetId, position, values = {}) {
  const { skill = 'shield-break', ...rest } = values;
  return { id, ownerPlayerId: 'player-1', kind: 'teammate', name, level: 3, role, roleLabel: ROLE_LABELS[role], visualAssetId, hp: 34, maxHp: 34, attack: 8, defense: 2, speed: 11, critChance: 0.08, traits: ['oathbound'], skill: SKILLS[skill], equipment: { ...NO_GEAR }, position, ...rest };
}

export const TRAITS = [
  { id: 'oathbound', name: 'Oathbound', description: 'Oathbound fighters gain Defense.' },
  { id: 'wayfarer', name: 'Wayfarer', description: 'Wayfarers act sooner.' },
  { id: 'ashen', name: 'Ashen', description: 'Ashen fighters hit harder below half HP.' },
];

function traitView(team) {
  return TRAITS.map((trait) => {
    const memberIds = team.filter((member) => member.hp > 0 && member.traits.includes(trait.id)).map((member) => member.id);
    const count = memberIds.length;
    return { ...trait, summary: trait.description.replace(/\.$/, ''), memberIds, tiers: [2, 4].map((step) => ({ count: step, text: `+${step}`, reached: count >= step })), count, nextAt: count < 2 ? 2 : count < 4 ? 4 : null, active: count >= 2 };
  }).filter((trait) => trait.count);
}

export function sampleTeam(playerId = 'player-1', heroName = 'Local Weaver D') {
  return [
    fighter(playerId, heroName, 'frontline', 'character.road-sellsword.v1', { x: 3, y: 5 }, { ownerPlayerId: playerId, kind: 'hero', level: 4, hp: 46, maxHp: 52, attack: 10, defense: 4, traits: ['oathbound'], equipment: { ...NO_GEAR, weapon: gear('gear-sword', 'Bronze Sword', 'weapon', 'item.bronze-wardblade.v1', { attackBonus: 1 }, { weaponFamily: 'sword' }) } }),
    fighter('mate-orla', 'Orla Fen', 'healer', 'character.wayfarer-healer.v1', { x: 4, y: 7 }, { ownerPlayerId: playerId, hp: 26, maxHp: 28, attack: 6, traits: ['wayfarer'], skill: 'mending-chorus', equipment: { ...NO_GEAR, weapon: gear('gear-staff', 'Copper Sparkstaff', 'weapon', 'item.wood-staff.v1', { healingPowerBonus: 2 }, { weaponFamily: 'staff', combatProfileCode: 'healer' }) } }),
    fighter('mate-tomas', 'Tomas Reed', 'ranged', 'character.wall-archer.v1', { x: 2, y: 7 }, { ownerPlayerId: playerId, hp: 9, maxHp: 26, attack: 9, defense: 0, traits: ['wayfarer', 'ashen'], skill: 'thornwake', equipment: { ...NO_GEAR, weapon: gear('gear-bow', 'Ashstring Bow', 'weapon', 'item.wood-bow.v1', { attackBonus: 2 }, { weaponFamily: 'bow', combatProfileCode: 'ranged' }) } }),
  ];
}

function sampleOffers() {
  return [
    { id: 'offer-free', price: 0, hired: false, fighter: fighter('recruit-pim', 'Pim', 'frontline', 'character.barracks-trainee.v1', { x: 0, y: 5 }, { level: 1, hp: 20, maxHp: 20, attack: 4, defense: 1, traits: ['oathbound'] }) },
    { id: 'offer-bram', price: 40, hired: false, fighter: fighter('recruit-bram', 'Bram Oxley', 'frontline', 'character.chain-brawler.v1', { x: 5, y: 5 }, { hp: 44, maxHp: 44, attack: 9, defense: 5, speed: 8, traits: ['oathbound', 'ashen'], skill: 'blood-pact' }) },
    { id: 'offer-sefa', price: 260, hired: false, fighter: fighter('recruit-sefa', 'Sefa Rune', 'ranged', 'character.rune-novice.v1', { x: 6, y: 7 }, { level: 5, attack: 13, traits: ['wayfarer'], skill: 'ember-burst' }) },
  ];
}

const enemy = (id, name, visualAssetId, values = {}) => ({ id, name, visualAssetId, role: 'frontline', maxHp: 20, attack: 6, count: 1, ...values });
const WISP = enemy('frayed-wisp', 'Frayed Wisp', 'mob.grave-wisp.v1', { role: 'ranged', maxHp: 16, attack: 5 });
const STALKER = enemy('hollow-stalker', 'Hollow Stalker', 'mob.shade-drifter.v1', { maxHp: 22, attack: 7 });
const GUARD = enemy('silkbound-guard', 'Silkbound Guard', 'mob.town-watcher.v1', { maxHp: 30, attack: 7 });
const NEEDLE = enemy('first-needle', 'The First Needle', 'boss.black-banner-captain.v1', { role: 'boss', maxHp: 80, attack: 11 });

const node = (id, row, col, type, next, threat = []) => ({ id, row, col, type, next, state: 'locked', threat, tiles: spawn(threat).map((entry) => ({ id: entry.id, enemy: threat.find((kind) => entry.id.startsWith(kind.id)).id, ...entry.position })) });
function sampleMap() {
  return { rows: 8, nodes: [
    node('a1', 0, 0, 'fight', ['b1'], [{ ...WISP, count: 2 }]), node('a2', 0, 1, 'fight', ['b1', 'b2'], [STALKER, WISP]),
    node('b1', 1, 0, 'elite', ['c1'], [GUARD, STALKER, WISP]), node('b2', 1, 1, 'fight', ['c1', 'c2'], [{ ...STALKER, count: 2 }]),
    node('c1', 2, 0, 'shop', ['d1']), node('c2', 2, 1, 'fight', ['d1', 'd2'], [GUARD, WISP]),
    node('d1', 3, 0, 'rest', ['e1', 'e2']), node('d2', 3, 1, 'fight', ['e2'], [{ ...WISP, count: 3 }]),
    node('e1', 4, 0, 'fight', ['f1'], [GUARD, STALKER]), node('e2', 4, 1, 'elite', ['f1', 'f2'], [{ ...GUARD, count: 2 }, WISP]),
    node('f1', 5, 0, 'fight', ['g1'], [STALKER, WISP]), node('f2', 5, 1, 'shop', ['g1']),
    node('g1', 6, 0, 'rest', ['h1']), node('h1', 7, 0, 'boss', [], [NEEDLE, WISP]),
  ] };
}

function spawn(threat) {
  const spots = [[3, 2], [5, 1], [1, 1], [4, 0], [6, 2]];
  return threat.flatMap((entry) => Array.from({ length: entry.count }, (_, index) => ({ ...entry, id: `${entry.id}-${index + 1}`, count: 1 })))
    .map((entry, index) => ({ ...entry, position: { x: spots[index][0], y: spots[index][1] } }));
}

/** Runs the real engine with contract fighters on one side and enemies on the other. */
export function fightReplay({ team, enemies, seed = 'fixture', context = {} }) {
  const living = team.filter((member) => member.hp > 0);
  const { replay } = simulateArenaCombat({
    players: living.map((member) => ({ id: member.id, playerId: member.ownerPlayerId, displayName: member.name, hp: member.hp, maxHp: member.maxHp, attack: member.attack, defense: member.defense, speed: member.speed, critChance: member.critChance, visualAssetId: member.visualAssetId, equipment: member.equipment, combatProfileCode: member.role === 'healer' ? 'healer' : member.role, skillCode: member.skill?.id })),
    enemies: enemies.map((foe) => ({ id: foe.id, displayName: foe.name, hp: foe.maxHp, maxHp: foe.maxHp, attack: foe.attack, defense: 1, speed: 10, critChance: 0.05, visualAssetId: foe.visualAssetId, combatProfileCode: foe.role === 'ranged' ? 'ranged' : 'frontline', skillCode: foe.role === 'boss' ? 'shield-break' : foe.role === 'ranged' ? 'mire-song' : 'shadow-lunge', isBoss: foe.role === 'boss' })),
    placements: Object.fromEntries([...living, ...enemies].map((unit) => [unit.id, unit.position])),
    seed, context: { battleId: `run-battle-${seed}`, activity: 'dungeon-run', ...context },
  });
  return replay;
}

const CARD_CHOICES = [
  { id: 'iron-oath', name: 'Iron Oath', description: 'Your frontline takes 2 less damage from every hit.', rarity: 'common' },
  { id: 'quick-hands', name: 'Quick Hands', description: 'The first skill each fighter uses costs no Mana.', rarity: 'uncommon' },
  { id: 'last-light', name: 'Last Light', description: 'When a teammate dies, everyone else gains 4 Attack.', rarity: 'rare' },
];

const copy = (value) => structuredClone(value);

/** One player's (or one pair's) server, small enough to read in a test. */
export function createPlayServer({ playerId = 'player-1', heroName = 'Local Weaver D', partner = null, gold = 64, team = null, run = null } = {}) {
  const state = { gold, team: team || sampleTeam(playerId, heroName), offers: sampleOffers(), run, requests: [] };
  const fail = (status, error, message) => ({ status, body: { error, message } });
  const ok = (body) => ({ status: 200, body: copy(body) });
  const teamView = () => ({ fighters: state.team, maxTeammates: 3, traits: traitView(state.team), gold: state.gold, locked: state.run?.status === 'active' ? 'dungeon-run' : null, roster: { refreshesAt: new Date(Date.now() + 5 * 3600e3).toISOString(), offers: state.offers } });
  const over = () => state.run && state.run.status !== 'active';
  const risk = () => ({ carriedGold: over() ? 0 : state.gold, lootGold: state.run?.loot.gold || 0, lootItems: state.run?.loot.items.length || 0, teammates: (state.run?.team || state.team).filter((member) => member.kind === 'teammate' && member.hp > 0).length });
  const reply = () => { state.run.version += 1; state.run.risk = risk(); state.run.traits = traitView(state.run.team); state.run.healPlan = planTeamHealing({ team: state.run.team, potions: state.run.potions, uses: 3 }); return ok(state.run); };

  const openNext = (current) => {
    for (const entry of state.run.map.nodes) if (entry.state === 'open' || entry.state === 'current') entry.state = entry.id === current?.id || entry.state === 'current' ? 'done' : 'locked';
    if (current) current.state = 'current';
    for (const id of current ? current.next : ['a1', 'a2']) state.run.map.nodes.find((entry) => entry.id === id).state = 'open';
  };

  function begin() {
    const players = [{ playerId, name: heroName, ready: false, leader: true }];
    if (partner) players.push({ playerId: partner.playerId, name: partner.name, ready: false, leader: false });
    const members = partner ? [...state.team.slice(0, 2), ...sampleTeam(partner.playerId, partner.name).slice(0, 1).map((member) => ({ ...member, visualAssetId: 'character.mine-breaker.v1', position: { x: 5, y: 5 } })), { ...sampleTeam(partner.playerId)[2], id: 'mate-wren', name: 'Wren', ownerPlayerId: partner.playerId, position: { x: 6, y: 7 } }] : state.team;
    state.run = { id: 'run-1', version: 1, dungeonId: 'frayed-hollow', name: 'Frayed Hollow', status: 'active', phase: 'map', map: sampleMap(), currentNodeId: null, players, team: copy(members), fallen: [], traits: [], cards: [], cardChoices: [], shop: null, enemies: [], potions: [{ id: 'minor-health-potion', name: 'Minor Health Potion', heal: 8, quantity: 2 }], loot: { gold: 0, items: [] }, risk: null, lastBattle: null };
    openNext(null);
    return reply();
  }

  function fight() {
    const { run: active } = state;
    const current = active.map.nodes.find((entry) => entry.id === active.currentNodeId);
    const replay = fightReplay({ team: active.team, enemies: active.enemies, seed: `${current.id}-${active.version}`, context: { runId: active.id } });
    const final = new Map(replay.finalCombatants.map((unit) => [unit.id, unit]));
    const won = replay.outcome === 'victory';
    const deaths = active.team.filter((member) => member.kind === 'teammate' && member.hp > 0 && (!won || final.get(member.id).hp <= 0)).map((member) => member.id);
    active.team = active.team.map((member) => ({ ...member, hp: final.get(member.id)?.hp ?? member.hp }));
    active.fallen.push(...active.team.filter((member) => deaths.includes(member.id)));
    active.team = active.team.filter((member) => !deaths.includes(member.id)).map((member) => (member.hp <= 0 ? { ...member, hp: Math.ceil(member.maxHp * 0.2) } : member));
    const item = gear(`loot-${current.id}`, 'Hollow Charm', 'accessory', 'item.gold-ring.v1', { maxHpBonus: 4 });
    const rewards = { gold: won ? 14 : 0, experience: won ? 20 : 0, items: won && current.type === 'elite' ? [item] : [] };
    for (const id of deaths) for (const worn of Object.values(active.fallen.find((member) => member.id === id).equipment)) if (worn) active.loot.items.push({ ...worn, ownerPlayerId: playerId, recovered: true });
    active.lastBattle = { id: `battle-${current.id}-${active.version}`, outcome: replay.outcome, arenaReplay: replay, deaths, rewards };
    active.enemies = [];
    if (!won) { active.status = 'lost'; active.phase = 'finished'; active.risk = risk(); active.version += 1; state.gold = 0; return ok(active); }
    active.loot.gold += rewards.gold; active.loot.items.push(...rewards.items.map((found) => ({ ...found, ownerPlayerId: playerId, recovered: false })));
    if (current.type === 'boss') { active.status = 'won'; active.phase = 'finished'; } else if (current.type === 'elite') { active.phase = 'card'; active.cardChoices = copy(CARD_CHOICES); } else { active.phase = 'map'; openNext(current); }
    return reply();
  }

  function runCommand(action, body, actorId) {
    const { run: active } = state;
    if (!active) return fail(404, 'run_not_found', 'That Dungeon run is over.');
    if (Number(body.version) !== active.version) return fail(409, 'stale_run', 'The run has changed.');
    const current = active.map.nodes.find((entry) => entry.id === active.currentNodeId);
    const settle = () => { active.phase = 'map'; openNext(current); return reply(); };
    if (action === 'move') {
      const target = active.map.nodes.find((entry) => entry.id === body.nodeId);
      if (target?.state !== 'open') return fail(422, 'node_not_open', 'You cannot reach that room from here.');
      if (current) current.state = 'done';
      for (const entry of active.map.nodes) if (entry.state === 'open') entry.state = 'locked';
      target.state = 'current'; active.currentNodeId = target.id;
      active.phase = ['shop', 'rest'].includes(target.type) ? target.type : 'prepare';
      active.enemies = active.phase === 'prepare' ? spawn(target.threat) : [];
      active.players.forEach((player) => { player.ready = false; });
      active.shop = target.type === 'shop' ? { offers: [{ sku: 'card-iron-oath', name: 'Iron Oath', price: 12, kind: 'card', sold: false, visualAssetId: 'item.honey-rune-tome.v1', description: CARD_CHOICES[0].description }, { sku: 'team-meal', name: 'Team Meal · +30% HP', price: 9, kind: 'heal', sold: false, visualAssetId: 'item.ember-stew.v1' }, { sku: `item-${target.id}`, name: 'Ridge Helm', price: 60, kind: 'item', sold: false, visualAssetId: 'item.iron-helmet.v1', item: gear('shop-helm', 'Ridge Helm', 'helmet', 'item.iron-helmet.v1', { defenseBonus: 1, maxHpBonus: 3 }) }] } : null;
      return reply();
    }
    if (action === 'formation') { if (active.players.length > 1) active.players.forEach((player) => { player.ready = false; }); active.team = active.team.map((member) => body.placements[member.id] ? { ...member, position: body.placements[member.id] } : member); return reply(); }
    if (action === 'ready') { active.players.find((player) => player.playerId === actorId).ready = body.ready; return reply(); }
    if (action === 'fight') return active.phase === 'prepare' ? fight() : fail(422, 'wrong_phase', 'There is nothing to fight here.');
    if (action === 'card') { const card = active.cardChoices.find((entry) => entry.id === body.cardId); if (card) active.cards.push(card); active.cardChoices = []; return settle(); }
    if (action === 'buy') { const offer = active.shop.offers.find((entry) => entry.sku === body.sku); if (offer.price > active.loot.gold) return fail(409, 'insufficient_gold', `You need ${offer.price} Gold found in this run. You have ${active.loot.gold}.`); offer.sold = true; active.loot.gold -= offer.price; if (offer.kind === 'heal') active.team = active.team.map((member) => ({ ...member, hp: Math.min(member.maxHp, member.hp + Math.ceil(member.maxHp * 0.3)) })); if (offer.kind === 'card') active.cards.push(CARD_CHOICES[0]); return reply(); }
    if (action === 'rest') { if (body.choice === 'heal') active.team = active.team.map((member) => ({ ...member, hp: Math.min(member.maxHp, member.hp + Math.ceil(member.maxHp * 0.5)) })); return settle(); }
    if (action === 'potion') { const potion = active.potions.find((entry) => entry.id === body.potionId); potion.quantity -= 1; active.team = active.team.map((member) => (member.id === body.fighterId ? { ...member, hp: Math.min(member.maxHp, member.hp + potion.heal) } : member)); return reply(); }
    if (action === 'heal') { for (const { fighterId, potionId, heal } of active.healPlan) { active.potions.find((entry) => entry.id === potionId).quantity -= 1; active.team.find((member) => member.id === fighterId).hp += heal; } return reply(); }
    if (action === 'continue') return settle();
    if (action === 'leave') { active.status = 'left'; active.phase = 'finished'; return reply(); }
    return fail(404, 'not_found', 'Not found.');
  }

  return {
    state,
    teamView,
    /** Answers a contract request, or returns null for any other path. */
    handle(method, path, body = {}, actorId = playerId, key = null) {
      if (!/^\/api\/(team|dungeon-runs|resume|auto-hunt)(\/|$)/.test(path)) return null;
      state.requests.push({ method, path, body, key });
      if (method === 'GET') {
        if (path === '/api/team') return ok(teamView());
        if (path === '/api/resume') return ok({ items: [] });
        if (path === '/api/auto-hunt') return ok({ autoHunt: null });
        if (path === '/api/dungeon-runs/active') return ok({ run: state.run?.status === 'active' ? state.run : null });
        if (state.run && path === `/api/dungeon-runs/${state.run.id}`) return ok({ run: state.run });
        if (path.startsWith('/api/dungeon-runs/preview/')) { const down = state.team.find((member) => member.hp <= 0); return ok({ dungeon: { id: 'frayed-hollow', name: 'Frayed Hollow', description: 'A branching run to The First Needle.', recommendedLevel: 3, boss: { id: NEEDLE.id, name: NEEDLE.name, visualAssetId: NEEDLE.visualAssetId } }, risk: risk(), players: [{ playerId, name: heroName }, ...(partner ? [{ playerId: partner.playerId, name: partner.name }] : [])], canEnter: !down, reason: down ? `${down.name} has 0 HP. Heal them first.` : null }); }
      }
      if (path === '/api/team/hire') {
        const offer = state.offers.find((entry) => entry.id === body.offerId);
        state.gold -= offer.price; offer.hired = true;
        const taken = new Set(state.team.map((member) => `${member.position.x},${member.position.y}`));
        const spot = [0, 1, 2, 3, 4, 5, 6, 7].map((x) => ({ x, y: 6 })).find(({ x, y }) => !taken.has(`${x},${y}`));
        state.team.push({ ...offer.fighter, ownerPlayerId: playerId, position: spot });
        return ok(teamView());
      }
      if (path === '/api/team/dismiss') { state.team = state.team.filter((member) => member.id !== body.fighterId); return ok(teamView()); }
      if (path === '/api/team/formation') { state.team = state.team.map((member) => (body.placements[member.id] ? { ...member, position: body.placements[member.id] } : member)); return ok(teamView()); }
      if (path === '/api/team/equip' || path === '/api/team/unequip') {
        const member = state.team.find((entry) => entry.id === body.fighterId);
        if (path.endsWith('unequip')) member.equipment[body.slot] = null;
        else { const item = (state.bag || []).find((entry) => entry.id === body.itemId); member.equipment[item.slot] = item; }
        return ok(teamView());
      }
      if (path === '/api/dungeon-runs') return begin();
      const command = path.match(/^\/api\/dungeon-runs\/[^/]+\/([a-z]+)$/);
      return command ? runCommand(command[1], body, actorId) : fail(404, 'not_found', 'Not found.');
    },
  };
}
