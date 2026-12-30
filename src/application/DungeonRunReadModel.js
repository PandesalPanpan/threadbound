import { projectPotionInventory } from '../content/PotionCatalog.js';
import { defaultArenaFormation } from '../domain/ArenaCombatPolicy.js';
import { projectCombatLoadout } from '../domain/CombatLoadoutPolicy.js';
import { openNodeIds } from '../domain/DungeonMapPolicy.js';
import { enemiesAt, potionInRun, potionsLeft, restHealing } from '../domain/DungeonRunPolicy.js';
import { MAX_DUNGEON_LEVEL, runLevel } from '../domain/DungeonLevelPolicy.js';
import { publicFighter } from '../domain/FighterPolicy.js';
import { runRoomEvent } from '../content/RunRoomEventCatalog.js';
import { publicCard } from '../domain/RunCardCatalog.js';
import { planTeamHealing } from '../domain/RunHealingPolicy.js';
import { roomEventOptions, roomEventResult } from '../domain/RunRoomEventPolicy.js';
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

/** Every potion a player carries that their Area allows. */
export function ownedPotions(consumables, content) {
  return projectPotionInventory(consumables, content.areaNumber).filter((potion) => Number(potion.quantity || 0) > 0);
}

/**
 * A "?" room as the phone shows it. What it does is on its buttons before anyone
 * chooses. Only an option with a `chance` has an end the phone cannot know.
 */
function roomEvent(state, stop, { content, consumablesOf }) {
  const { id, name, note, intro, visualAssetId, options } = runRoomEvent(stop.eventId);
  const potions = options.some((option) => option.potion) ? ownedPotions(consumablesOf(state.players.find((player) => player.leader).playerId), content) : [];
  return {
    id, name, note, intro, visualAssetId,
    options: roomEventOptions(state, stop, { content, potions }).map(({ changes: { cardId, chance, fight, ...changes }, ...option }) => {
      const waiting = fight ? enemiesAt(state, stop.id, content, stop.eventGroupId) : [];
      return {
        ...option,
        changes: {
          ...changes, certain: !chance, card: cardId ? publicCard(cardId) : null, fight: fight ? { threat: threatOf(waiting), tiles: tilesAt(waiting) } : null,
          result: chance || fight ? null : roomEventResult({ cardId, ...changes }),
        },
      };
    }),
  };
}

/** The potions a player may still use in this run. */
export function usablePotions(state, playerId, { content, consumables }) {
  const uses = potionsLeft(state, playerId);
  return ownedPotions(consumables, content)
    .map(({ id, name, heal, quantity }) => ({ id, name, heal: potionInRun(state, { heal }).heal, quantity: Math.min(Number(quantity), uses), owned: Number(quantity) }))
    .filter((potion) => potion.quantity > 0);
}

/** What one "Heal the team" tap would drink. */
export function healingPlan(state, playerId, potions) {
  return planTeamHealing({ team: state.team, potions, uses: potionsLeft(state, playerId) });
}

export function projectRun({ version, state }, { content, viewerId, carriedGold, consumables, consumablesOf = () => [], replay }) {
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
    level: runLevel(state),
    status: state.status,
    phase: state.phase,
    map: {
      rows: state.map.rows,
      nodes: state.map.nodes.map((stop) => {
        const { id, row, col, type, next } = stop;
        const waiting = enemiesAt(state, id, content);
        return {
          id, row, col, type, next, state: nodeState(id), threat: threatOf(waiting), tiles: tilesAt(waiting),
          ...(type === 'event' ? { event: roomEvent(state, stop, { content, consumablesOf }) } : {}),
        };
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
    lastEvent: state.lastEvent || null,
    restHealPercent: restHealing(state).rest,
    potions,
    potionsLeft: active ? potionsLeft(state, viewerId) : 0,
    healPlan: potions.length ? healingPlan(state, viewerId, potions) : [],
    openedArea: state.openedAreaFor?.includes(viewerId) ? content.opensArea : null,
    openedLevel: state.newBestFor?.includes(viewerId) && runLevel(state) < MAX_DUNGEON_LEVEL ? runLevel(state) + 1 : null,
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
