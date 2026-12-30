import { DUNGEONS } from '../domain/DungeonRun.js';
import { rareBestiaryId } from '../domain/RareMonsterPolicy.js';
import { HUNT_ENEMIES } from '../domain/HuntEncounter.js';
import { prepareSimpleDungeon } from '../domain/SimpleDungeonPolicy.js';
import { ACHIEVEMENTS } from './AchievementProjector.js';
import { TITLES } from '../content/TitleCatalog.js';
import { AREA_CONTENT } from '../content/AreaContentCatalog.js';
import { allCanonicalNarrativeEntries } from '../content/CanonicalContent.js';
import { SQLiteBestiaryRepository } from '../infrastructure/SQLiteBestiaryRepository.js';
import { RUN_DUNGEONS, runDungeon } from '../content/RunDungeonCatalog.js';
import { resolveVisualAssetId } from '../content/VisualAssetCatalog.js';

function normalize(text) {
  return String(text ?? '').trim().toLowerCase();
}

function matchesQuery(entry, query) {
  if (!query) return true;
  const haystack = [entry.title, entry.summary, entry.body, entry.category, ...(entry.tags || [])].join(' ').toLowerCase();
  return haystack.includes(query);
}

function visualAssetField(entity, kind) {
  const visualAssetId = resolveVisualAssetId(entity, kind);
  return visualAssetId ? { visualAssetId } : {};
}

function enemyEntries(dungeons) {
  const seen = new Set();
  const entries = [];
  for (const dungeon of dungeons) {
    for (const enemy of dungeon.encounters) {
      if (seen.has(enemy.id)) continue;
      seen.add(enemy.id);
      entries.push({
        id: enemy.id,
        category: 'enemies',
        title: enemy.name,
        summary: `Guards ${dungeon.name}.`,
        body: `${enemy.name} guards the rooms of ${dungeon.name}. It has ${enemy.hp} HP and hits for about ${enemy.retaliation}. Bigger teams meet tougher ones.`,
        foundIn: [dungeon.name],
        mechanics: { hp: enemy.hp, retaliation: enemy.retaliation, dungeonId: dungeon.id, recommendedAttack: dungeon.recommendedAttack || 9 },
        source: dungeon.sourceManifestId ? 'arc-manifest' : 'domain-model',
        tags: [dungeon.id, dungeon.arcId, 'enemy', 'dungeon'].filter(Boolean),
        ...visualAssetField(enemy, 'mob'),
      });
    }
  }
  return entries;
}

function huntEnemyEntries() {
  return HUNT_ENEMIES.map((enemy) => ({
    id: enemy.id,
    category: 'enemies',
    title: enemy.name,
    summary: 'You can meet it on a Hunt.',
    body: `You can meet ${enemy.name} on a Hunt. It has ${enemy.hp} HP and hits for about ${enemy.retaliation}.`,
    mechanics: {
      hp: enemy.hp,
      retaliation: enemy.retaliation,
      gold: enemy.gold,
      dropChance: `${Math.round(enemy.dropChance * 100)}%`,
    },
    source: 'hunt-catalog',
    tags: ['enemy', 'hunt'],
    ...visualAssetField(enemy, 'mob'),
  }));
}

/** Enemies out in the open Areas, so everything a Hunt or Adventure can meet has a page. */
function areaEnemyEntries() {
  const found = new Map();
  for (const area of AREA_CONTENT) {
    for (const enemy of [...area.huntEncounters, ...area.adventureEncounters]) {
      const known = found.get(enemy.id);
      if (known) known.areas.add(area.name);
      else found.set(enemy.id, { enemy, areas: new Set([area.name]) });
    }
  }
  return [...found.values()].map(({ enemy, areas }) => {
    const places = [...areas].join(' and ');
    return {
      id: enemy.id,
      category: 'enemies',
      title: enemy.name,
      summary: `Roams ${places}.`,
      foundIn: [...areas],
      body: `You can meet ${enemy.name} while hunting or adventuring in ${places}. It has ${enemy.hp} HP and ${enemy.attack} Attack.`,
      mechanics: {
        hp: enemy.hp,
        attack: enemy.attack,
        defense: enemy.defense || 0,
        speed: enemy.speed,
        ...(enemy.gold ? { gold: enemy.gold } : {}),
        ...(enemy.dropChance ? { dropChance: `${Math.round(enemy.dropChance * 100)}%` } : {}),
      },
      source: 'area-catalog',
      tags: ['enemy', 'hunt', ...areas],
      ...visualAssetField(enemy, 'mob'),
    };
  });
}

/** One page per enemy: a Hunt or Dungeon page is kept, and learns which Areas it also roams. */
function mergeEnemies(groups) {
  const byId = new Map();
  for (const entry of groups.flat()) {
    const known = byId.get(entry.id);
    if (!known) byId.set(entry.id, entry);
    else byId.set(entry.id, { ...known, mechanics: { ...entry.mechanics, ...known.mechanics }, tags: [...new Set([...known.tags, ...entry.tags])], foundIn: [...new Set([...(known.foundIn || []), ...(entry.foundIn || [])])] });
  }
  return [...byId.values()];
}

function bossEntries(dungeons) {
  return dungeons.map((dungeon) => ({
    id: dungeon.boss.id,
    category: 'bosses',
    title: dungeon.boss.name,
    summary: `Boss of ${dungeon.name}.`,
    body: `${dungeon.boss.name} waits in the last room of ${dungeon.name}. It has ${dungeon.boss.hp} HP and hits for about ${dungeon.boss.retaliation}. Bring at least ${dungeon.recommendedAttack || 9} Attack.`,
    foundIn: [dungeon.name],
    mechanics: { hp: dungeon.boss.hp, retaliation: dungeon.boss.retaliation, dungeonId: dungeon.id, recommendedAttack: dungeon.recommendedAttack || 9 },
    source: dungeon.sourceManifestId ? 'arc-manifest' : 'domain-model',
    tags: [dungeon.id, dungeon.arcId, 'boss', 'dungeon'].filter(Boolean),
    ...visualAssetField(dungeon.boss, 'boss'),
  }));
}

/** Everything that waits in the branching Dungeons, straight from the content their fights use. */
function runDungeonEntries(category) {
  const found = new Map();
  for (const dungeon of RUN_DUNGEONS) {
    for (const enemy of Object.values(dungeon.enemies)) {
      if (Boolean(enemy.isBoss) !== (category === 'bosses') || found.has(enemy.id)) continue;
      found.set(enemy.id, {
        id: enemy.id,
        category,
        title: enemy.name,
        summary: enemy.isBoss ? `Boss of ${dungeon.name}.` : `Waits in ${dungeon.name}.`,
        body: `${enemy.name} ${enemy.isBoss ? 'waits in the last room' : 'fights in the rooms'} of ${dungeon.name}. ${enemy.behavior}. It has ${enemy.hp} HP and ${enemy.attack} Attack, and more the deeper you go.`,
        foundIn: [dungeon.name],
        mechanics: { hp: enemy.hp, attack: enemy.attack, defense: enemy.defense, speed: enemy.speed, dungeonId: dungeon.id, recommendedLevel: dungeon.recommendedLevel },
        source: 'run-catalog',
        tags: [dungeon.id, enemy.isBoss ? 'boss' : 'enemy', 'dungeon'],
        visualAssetId: enemy.visualAssetId,
      });
    }
  }
  return [...found.values()];
}

function achievementEntries(gameRepository, playerId, arcManifestService) {
  const unlocked = new Map(gameRepository.listAchievements(playerId).map((achievement) => [achievement.id, achievement]));
  const canonical = [...Object.values(ACHIEVEMENTS), ...TITLES.map((title) => title.achievement)].map((achievement) => ({ id: achievement.id, title: achievement.name, description: achievement.description, source: 'achievement-catalog' }));
  const generated = (arcManifestService?.publishedAchievements() || []).map((achievement) => ({ id: achievement.id, title: achievement.title, description: achievement.description, source: 'arc-manifest', arcId: achievement.arcId, event: achievement.event, threshold: achievement.threshold }));
  return [...canonical, ...generated].map((achievement) => ({
    id: achievement.id,
    category: 'achievements',
    title: achievement.title,
    summary: achievement.description,
    body: achievement.description,
    unlocked: unlocked.has(achievement.id),
    unlockedAt: unlocked.get(achievement.id)?.unlockedAt ?? null,
    source: achievement.source,
    mechanics: achievement.event ? { event: achievement.event, threshold: achievement.threshold } : undefined,
    tags: ['achievement', achievement.arcId, unlocked.has(achievement.id) ? 'unlocked' : 'locked'].filter(Boolean),
  }));
}

function narrativeEntries(gameRepository, codexRepository) {
  const world = gameRepository.getWorldState();
  const canonical = allCanonicalNarrativeEntries().map((entry) => ({
    ...entry,
    category: 'lore',
    mechanics: entry.id === world.arcId
      ? { currentClears: world.frayedHollowClears, targetClears: world.target }
      : undefined,
  }));
  const published = codexRepository.listPublishedContentEntries().map((entry) => ({
    id: entry.id,
    category: 'lore',
    title: entry.title,
    summary: entry.summary,
    body: entry.body,
    revision: entry.version,
    source: entry.source,
    arcId: entry.arcId,
    tags: entry.tags,
    publishedAt: entry.publishedAt,
  }));
  const byId = new Map();
  for (const entry of [...published, ...canonical]) byId.set(entry.id, entry);
  return [...byId.values()];
}

function itemStatSummary(item) {
  const stats = [
    ['attackBonus', 'Attack'],
    ['defenseBonus', 'Defense'],
    ['maxHpBonus', 'Max HP'],
    ['speedBonus', 'Speed'],
  ].flatMap(([key, label]) => {
    const value = Math.max(0, Number(item[key]) || 0);
    return value > 0 ? [`+${value} ${label}`] : [];
  });
  const critChance = Math.max(0, Number(item.critChanceBonus) || 0);
  if (critChance > 0) stats.push(`+${Math.round(critChance * 100)}% Crit`);
  return stats.length ? stats.join(' · ') : 'No listed bonuses';
}

function itemEntries(codexRepository) {
  return codexRepository.listCodexItems().map((item) => ({
    id: item.id,
    category: 'items',
    title: item.name,
    summary: `${item.rarity} ${item.slot} · ${itemStatSummary(item)} · ${item.effect?.name || 'Equipment'}`,
    body: `${item.name} was recovered from ${item.source}. ${item.effect.description}`,
    mechanics: {
      attackBonus: item.attackBonus,
      defenseBonus: item.defenseBonus,
      maxHpBonus: item.maxHpBonus,
      speedBonus: item.speedBonus,
      critChanceBonus: item.critChanceBonus,
      rarity: item.rarity,
      slot: item.slot,
      effectCode: item.effectCode,
      effectName: item.effect.name,
      effectDescription: item.effect.description,
    },
    source: item.source,
    discoveredAt: item.createdAt,
    tags: [item.rarity, item.slot, item.effectCode, item.source],
    ...(item.visualAssetId ? { visualAssetId: item.visualAssetId } : {}),
  }));
}

function historyEntries(codexRepository) {
  return codexRepository.listWorldHistory(250).map((entry) => ({
    id: entry.id,
    category: 'history',
    title: entry.title,
    summary: entry.summary,
    body: entry.body || entry.summary,
    source: 'world-history',
    createdAt: entry.createdAt,
    entityType: entry.entityType,
    entityId: entry.entityId,
    tags: [entry.eventType, entry.entityType].filter(Boolean),
  }));
}

const collected = (entries, isFound) => ({ found: entries.filter(isFound).length, total: entries.length });

export class CodexService {
  constructor({ gameRepository, codexRepository, arcManifestService = null }) {
    this.gameRepository = gameRepository;
    this.codexRepository = codexRepository;
    this.arcManifestService = arcManifestService;
    this.bestiary = new SQLiteBestiaryRepository({ database: gameRepository.db });
  }

  browse(playerId, { category = 'all', query = '' } = {}) {
    const q = normalize(query);
    const sourceDungeons = [...Object.values(DUNGEONS), ...(this.arcManifestService?.runtimeDungeons() || [])];
    // A Dungeon with branching runs is described by what those runs really hold.
    const dungeons = sourceDungeons.filter((dungeon) => !runDungeon(dungeon.id)).map((dungeon) => prepareSimpleDungeon(dungeon));
    const defeated = this.bestiary.forPlayer(playerId);
    const withDefeats = (entry) => ({ ...entry, defeated: defeated.get(entry.id) || 0, rareDefeated: defeated.get(rareBestiaryId(entry.id)) || 0 });
    const groups = {
      items: itemEntries(this.codexRepository),
      enemies: mergeEnemies([areaEnemyEntries(), huntEnemyEntries(), runDungeonEntries('enemies'), enemyEntries(dungeons)]).map(withDefeats),
      bosses: [...runDungeonEntries('bosses'), ...bossEntries(dungeons)].map(withDefeats),
      lore: narrativeEntries(this.gameRepository, this.codexRepository),
      achievements: achievementEntries(this.gameRepository, playerId, this.arcManifestService),
      history: historyEntries(this.codexRepository),
    };
    const entries = category === 'all' ? Object.values(groups).flat() : (groups[category] || []);
    const filtered = entries
      .filter((entry) => matchesQuery(entry, q))
      .sort((a, b) => {
        if (a.category === 'history' && b.category === 'history') return String(b.createdAt).localeCompare(String(a.createdAt));
        return a.title.localeCompare(b.title);
      });
    return {
      category,
      query,
      counts: Object.fromEntries(Object.entries(groups).map(([key, value]) => [key, value.length])),
      total: filtered.length,
      // What this player has collected so far, for the categories that can be completed.
      progress: {
        enemies: collected(groups.enemies, (entry) => entry.defeated > 0),
        bosses: collected(groups.bosses, (entry) => entry.defeated > 0),
        achievements: collected(groups.achievements, (entry) => entry.unlocked),
      },
      entries: filtered,
    };
  }

  detail(playerId, category, id) {
    return this.browse(playerId, { category }).entries.find((entry) => entry.id === id) || null;
  }
}
