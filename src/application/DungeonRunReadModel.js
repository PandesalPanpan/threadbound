import { projectPotionInventory } from '../content/PotionCatalog.js';
import { defaultArenaFormation } from '../domain/ArenaCombatPolicy.js';
import { projectCombatLoadout } from '../domain/CombatLoadoutPolicy.js';
import { openNodeIds } from '../domain/DungeonMapPolicy.js';
import { enemiesAt, potionsLeft } from '../domain/DungeonRunPolicy.js';
import { publicFighter } from '../domain/FighterPolicy.js';
import { publicCard } from '../domain/RunCardCatalog.js';
import { planTeamHealing } from '../domain/RunHealingPolicy.js';
import { projectTeamTraits } from '../domain/TraitPolicy.js';

function enemySummary(enemy, id) {
  return {
    id,
    name: enemy.name,
    visualAssetId: enemy.visualAssetId,
    role: projectCombatLoadout({ combatant: enemy }).role,
    maxHp: enemy.maxHp,
    attack: enemy.attack,
    count: 1,
    behavior: enemy.behavior,
  };
}

/** Where each enemy of a stop will stand, so the phone can draw the room on the tap. */
function tilesAt(enemies) {
  const tiles = defaultArenaFormation([], enemies);
  return enemies.map((enemy) => ({ id: enemy.id, enemy: enemy.definitionId, ...tiles[enemy.id] }));
}

/** Same enemies grouped with a count, for the map preview. */
function threatOf(enemies) {
  const threat = new Map();
  for (const enemy of enemies) {
    const known = threat.get(enemy.definitionId);
    if (known) known.count += 1;
    else threat.set(enemy.definitionId, enemySummary(enemy, enemy.definitionId));
  }
  return [...threat.values()];
}

/** The potions a player may still use in this run. */
export function usablePotions(state, playerId, { content, consumables }) {
  const uses = potionsLeft(state, playerId);
  return projectPotionInventory(consumables, content.areaNumber)
    .map(({ id, name, heal, quantity }) => ({ id, name, heal, quantity: Math.min(Number(quantity || 0), uses) }))
    .filter((potion) => potion.quantity > 0);
}

/** What one "Heal the team" tap would drink. */
export function healingPlan(state, playerId, potions) {
  return planTeamHealing({ team: state.team, potions, uses: potionsLeft(state, playerId) });
}

export function projectRun({ version, state }, { content, viewerId, carriedGold, consumables, replay }) {
  const open = new Set(openNodeIds(state.map, state.currentNodeId, state.phase));
  const visited = new Set(state.visited);
  const nodeState = (id) => {
    if (visited.has(id)) return 'done';
    if (id === state.currentNodeId) return 'current';
    return open.has(id) ? 'open' : 'locked';
  };
  const enemies = state.phase === 'prepare' ? enemiesAt(state, state.currentNodeId, content) : [];
  const enemyTiles = defaultArenaFormation([], enemies);
  const active = state.status === 'active';
  const potions = active ? usablePotions(state, viewerId, { content, consumables }) : [];
  return {
    id: state.id,
    version,
    dungeonId: state.dungeonId,
    name: content.name,
    status: state.status,
    phase: state.phase,
    map: {
      rows: state.map.rows,
      nodes: state.map.nodes.map(({ id, row, col, type, next }) => {
        const waiting = enemiesAt(state, id, content);
        return { id, row, col, type, next, state: nodeState(id), threat: threatOf(waiting), tiles: tilesAt(waiting) };
      }),
    },
    currentNodeId: state.currentNodeId,
    players: state.players.map(({ playerId, name, ready, leader }) => ({ playerId, name, ready, leader })),
    team: state.team.map(publicFighter),
    fallen: state.fallen.map(publicFighter),
    traits: projectTeamTraits(state.team),
    cards: state.cards.map(publicCard),
    cardChoices: state.cardChoices.map(publicCard),
    shop: state.shop ? {
      offers: state.shop.offers.map(({ cardId, item, ...offer }) => ({
        ...offer,
        ...(cardId ? { description: publicCard(cardId).description } : {}),
        ...(item ? { item } : {}),
      })),
    } : null,
    enemies: enemies.map((enemy) => ({ ...enemySummary(enemy, enemy.id), position: enemyTiles[enemy.id] })),
    potions,
    potionsLeft: active ? potionsLeft(state, viewerId) : 0,
    healPlan: potions.length ? healingPlan(state, viewerId, potions) : [],
    openedArea: state.openedAreaFor?.includes(viewerId) ? content.opensArea : null,
    loot: { gold: state.loot.gold, items: state.loot.items.map(({ item, ownerPlayerId, recovered }) => ({ ...item, ownerPlayerId, recovered })) },
    risk: {
      carriedGold: active ? carriedGold : 0,
      lootGold: state.loot.gold,
      lootItems: state.loot.items.length,
      teammates: state.team.filter((fighter) => fighter.kind === 'teammate' && fighter.ownerPlayerId === viewerId).length,
    },
    lastBattle: state.lastBattle ? {
      id: state.lastBattle.id,
      outcome: state.lastBattle.outcome,
      // Heavy, so it is sent once: with the fight, and whenever the run is opened.
      ...(replay ? { arenaReplay: replay } : {}),
      deaths: state.lastBattle.deaths,
      rewards: state.lastBattle.rewards,
    } : null,
  };
}
