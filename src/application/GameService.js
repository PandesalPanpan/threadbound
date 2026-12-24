import { randomUUID } from 'node:crypto';
import { Character } from '../domain/Character.js';
import { combatSkill, publicCombatSkills } from '../domain/CombatSkillCatalog.js';
import { AdventureRun as DungeonRun, DUNGEONS, RUN_UPGRADES } from '../domain/AdventureRun.js';
import { resolveNormalDeathPenalty } from '../domain/DeathPenaltyPolicy.js';
import { DUNGEON_REWARD_RULES, projectDungeonRisk } from '../domain/DungeonRiskPolicy.js';
import { resolveDungeonPotionAction } from '../domain/HealingPolicy.js';
import { ItemGenerator } from '../domain/ItemGenerator.js';
import { automaticBattleSkillForCombatant } from '../domain/AutomaticBattleSkillCatalog.js';
import { projectCombatLoadout } from '../domain/CombatLoadoutPolicy.js';
import { progressionForExperience } from '../domain/LevelProgressionPolicy.js';
import { runBuildModifiers } from '../domain/RunBuildPolicy.js';
import { Party } from '../domain/Party.js';
import { formationReadyForParticipants, normalizePlayerArenaPosition } from '../domain/ArenaFormationPolicy.js';
import { publicRelicAttunements, relicProgression } from '../domain/RelicProgressionPolicy.js';
import { BATTLE_FIGMA_VISUAL_ASSET_IDS, resolveVisualAssetId } from '../content/VisualAssetCatalog.js';
import { areaContentForDungeon, itemRewardProfileForArea } from '../content/AreaContentCatalog.js';
import { projectPotionInventory, selectPotionForUse } from '../content/PotionCatalog.js';
import { SQLiteBankRepository } from '../infrastructure/SQLiteBankRepository.js';
import { SQLiteAreaRepository } from '../infrastructure/SQLiteAreaRepository.js';
import { SQLiteEquipmentRepository } from '../infrastructure/SQLiteEquipmentRepository.js';
import { SQLiteFightBuffRepository } from '../infrastructure/SQLiteFightBuffRepository.js';
import { SQLitePlayerProgressionRepository } from '../infrastructure/SQLitePlayerProgressionRepository.js';

function healthRecovery(row, now = Date.now(), paused = false) {
  if (paused) return { nextHealthInSeconds: 0, fullHealthInSeconds: 0 };
  if (row.currentHealth >= row.maxHealth) return { nextHealthInSeconds: 0, fullHealthInSeconds: 0 };
  const value = String(row.healthUpdatedAt || '');
  const timestamp = new Date(value.includes('T') ? value : `${value.replace(' ', 'T')}Z`).getTime();
  const elapsedSeconds = Number.isFinite(timestamp) ? Math.max(0, Math.floor((now - timestamp) / 1000)) : 0;
  const nextHealthInSeconds = Math.max(1, 60 - (elapsedSeconds % 60));
  return { nextHealthInSeconds, fullHealthInSeconds: nextHealthInSeconds + Math.max(0, row.maxHealth - row.currentHealth - 1) * 60 };
}

const SIMPLE_AUTO_TURN_CAP = 120;
const SIMPLE_PLAYER_VISUALS = Object.freeze([
  BATTLE_FIGMA_VISUAL_ASSET_IDS['bramble-druid'],
  BATTLE_FIGMA_VISUAL_ASSET_IDS['rune-bard'],
  BATTLE_FIGMA_VISUAL_ASSET_IDS['iron-vanguard'],
]);

function stableIndex(value, length) {
  if (!length) return 0;
  let hash = 2166136261;
  for (const character of String(value || 'threadbound')) {
    hash ^= character.codePointAt(0);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0) % length;
}

function playerVisualAssetId(playerId) {
  return SIMPLE_PLAYER_VISUALS[stableIndex(playerId, SIMPLE_PLAYER_VISUALS.length)] || resolveVisualAssetId({ id: playerId }, 'character');
}

function participantProjection(repository, participant) {
  const player = repository.getPlayer(participant.playerId);
  return {
    id: participant.playerId,
    playerId: participant.playerId,
    displayName: player?.displayName || 'Weaver',
    visualAssetId: playerVisualAssetId(participant.playerId),
    hp: Number(participant.hp || 0),
    maxHp: Number(participant.maxHp || 1),
    mana: Number(participant.mana || 0),
    maxMana: Number(participant.maxMana || 100),
  };
}

export function publicItemProjection(item) {
  if (!item) return null;
  return {
    id: item.id || null,
    name: item.name || null,
    slot: item.slot || null,
    rarity: item.rarity || 'common',
    attackBonus: Number(item.attackBonus ?? item.stats?.attackBonus ?? 0),
    defenseBonus: Number(item.defenseBonus ?? item.stats?.defenseBonus ?? 0),
    maxHpBonus: Number(item.maxHpBonus ?? item.stats?.maxHpBonus ?? 0),
    speedBonus: Number(item.speedBonus ?? item.stats?.speedBonus ?? 0),
    critChanceBonus: Number(item.critChanceBonus ?? item.stats?.critChanceBonus ?? 0),
    healingPowerBonus: Number(item.healingPowerBonus ?? item.stats?.healingPowerBonus ?? 0),
    attackSpeedBonus: Number(item.attackSpeedBonus ?? item.stats?.attackSpeedBonus ?? 0),
    movementSpeedBonus: Number(item.movementSpeedBonus ?? item.stats?.movementSpeedBonus ?? 0),
    combatProfileCode: item.combatProfileCode || item.effect?.equipmentTemplate?.combatProfileCode || null,
    effect: item.effect ? {
      code: item.effect.code || item.effectCode || null,
      name: item.effect.name || null,
      description: item.effect.description || null,
    } : null,
    visualAssetId: item.visualAssetId || null,
  };
}

function simpleBattleBeat({ repository, before, outcome, actorId }) {
  const defeated = outcome.events.find((event) => event.type === 'EnemyDefeated') || null;
  const damageEvent = outcome.events.find((event) => event.type === 'EnemyDamaged') || null;
  const playerDamage = outcome.events.find((event) => event.type === 'PlayerDamaged') || null;
  const beforeActor = before.participants.find((participant) => participant.playerId === actorId);
  const afterActor = outcome.state.participants.find((participant) => participant.playerId === actorId);
  const beforeEnemy = before.enemy || null;
  const afterEnemy = outcome.state.enemy || null;
  const enemy = afterEnemy || {
    id: defeated?.enemyId || beforeEnemy?.id || 'enemy',
    name: defeated?.enemyName || beforeEnemy?.name || 'Enemy',
    visualAssetId: defeated?.visualAssetId || beforeEnemy?.visualAssetId || null,
    hp: 0,
    maxHp: beforeEnemy?.maxHp || 1,
    isBoss: Boolean(defeated?.isBoss || beforeEnemy?.isBoss),
  };
  const actor = participantProjection(repository, afterActor || beforeActor || { playerId: actorId, hp: 0, maxHp: 1 });
  const damage = Number(outcome.damage || damageEvent?.damage || 0);
  const retaliation = Number(outcome.retaliation || playerDamage?.damage || 0);
  const critical = Boolean(outcome.critical || outcome.events.some((event) => event.type === 'CriticalStrikeLanded'));
  const defeatedName = defeated?.enemyName || beforeEnemy?.name || enemy.name;
  const summary = defeated
    ? `${actor.displayName} defeated ${defeatedName}${damage ? ` for ${damage} damage` : ''}.`
    : `${actor.displayName} hit ${enemy.name} for ${damage} damage${critical ? ' · Critical' : ''}${retaliation ? ` · −${retaliation} HP` : ''}.`;

  return {
    index: 0,
    actorId,
    actorName: actor.displayName,
    actorVisualAssetId: actor.visualAssetId,
    targetId: enemy.id,
    targetName: enemy.name,
    targetVisualAssetId: resolveVisualAssetId(enemy, enemy.isBoss ? 'boss' : 'mob') || enemy.visualAssetId || null,
    targetIsBoss: Boolean(enemy.isBoss),
    targetHpBefore: Number(beforeEnemy?.hp || 0),
    targetHpAfter: Number(afterEnemy?.hp ?? (defeated ? 0 : beforeEnemy?.hp || 0)),
    targetMaxHp: Number(beforeEnemy?.maxHp || enemy.maxHp || 1),
    damage,
    retaliation,
    retaliationActorId: retaliation ? enemy.id : null,
    retaliationActorName: retaliation ? enemy.name : null,
    retaliationActorVisualAssetId: retaliation ? resolveVisualAssetId(enemy, enemy.isBoss ? 'boss' : 'mob') : null,
    retaliationTargetId: playerDamage?.playerId || null,
    retaliationTargetName: playerDamage ? participantProjection(repository, before.participants.find((participant) => participant.playerId === playerDamage.playerId) || {}).displayName : null,
    retaliationTargetVisualAssetId: playerDamage ? playerVisualAssetId(playerDamage.playerId) : null,
    retaliationActorHpBefore: retaliation ? Number(afterEnemy?.hp ?? beforeEnemy?.hp ?? 0) : null,
    retaliationActorHpAfter: retaliation ? Number(afterEnemy?.hp ?? beforeEnemy?.hp ?? 0) : null,
    retaliationTargetHpBefore: playerDamage ? Number(before.participants.find((participant) => participant.playerId === playerDamage.playerId)?.hp || 0) : null,
    retaliationTargetHpAfter: playerDamage ? Number(outcome.state.participants.find((participant) => participant.playerId === playerDamage.playerId)?.hp || 0) : null,
    actorHpBefore: Number(beforeActor?.hp || actor.hp),
    actorHpAfter: Number(afterActor?.hp ?? actor.hp),
    critical,
    defeated: Boolean(defeated),
    phase: outcome.state.phase,
    events: outcome.events.map((event) => event.type),
    summary,
    participants: outcome.state.participants.map((participant) => participantProjection(repository, participant)),
  };
}

function simpleBattleReplay({ repository, initial, final, beats = [], actions = beats, runId, actorPlayerId }) {
  const initialParticipants = initial.participants.map((participant) => participantProjection(repository, participant));
  const finalParticipants = final.participants.map((participant) => participantProjection(repository, participant));
  const hasAtomicActions = actions.some((action) => action?.phase === 'player' || action?.phase === 'enemy');
  if (!hasAtomicActions) {
    const firstEnemy = initial.enemy || initial.enemies?.[0] || beats[0]?.target || null;
    const lastBeat = beats.at(-1) || null;
    const enemy = {
      id: firstEnemy?.id || lastBeat?.targetId || 'enemy',
      name: firstEnemy?.name || lastBeat?.targetName || 'Enemy',
      visualAssetId: resolveVisualAssetId(firstEnemy || {}, firstEnemy?.isBoss ? 'boss' : 'mob') || firstEnemy?.visualAssetId || lastBeat?.targetVisualAssetId || null,
      isBoss: Boolean(firstEnemy?.isBoss || lastBeat?.targetIsBoss),
      startingHp: Number(firstEnemy?.hp || lastBeat?.targetHpBefore || 0),
      endingHp: Number(final.enemy?.hp ?? lastBeat?.targetHpAfter ?? 0),
      maxHp: Number(firstEnemy?.maxHp || lastBeat?.targetMaxHp || 1),
    };
    return {
      version: 1,
      kind: 'simple-dungeon-battle',
      battleId: `dungeon:${runId}:room:${Number(initial.encounterIndex || 0)}`,
      runId,
      actorPlayerId,
      roomIndex: Number(initial.encounterIndex || 0),
      status: final.phase === 'failed' ? 'defeat' : final.phase === 'complete' ? 'victory' : 'room_clear',
      startedAt: null,
      players: initialParticipants.map((participant) => ({
        ...participant,
        startingHp: participant.hp,
        endingHp: finalParticipants.find((candidate) => candidate.id === participant.id)?.hp ?? participant.hp,
        startingMana: participant.mana,
        endingMana: finalParticipants.find((candidate) => candidate.id === participant.id)?.mana ?? participant.mana,
        maxMana: participant.maxMana,
      })),
      enemy,
      beats: beats.map((beat, index) => ({ ...beat, index })),
      finalPhase: final.phase,
      nextEncounter: final.nextEncounter ? {
        id: final.nextEncounter.enemy?.id || null,
        name: final.nextEncounter.enemy?.name || null,
        visualAssetId: resolveVisualAssetId(final.nextEncounter.enemy || {}, final.nextEncounter.enemy?.isBoss ? 'boss' : 'mob') || final.nextEncounter.enemy?.visualAssetId || null,
        hp: final.nextEncounter.enemy?.hp ?? null,
        maxHp: final.nextEncounter.enemy?.maxHp ?? null,
        isBoss: Boolean(final.nextEncounter.enemy?.isBoss),
      } : null,
      rewards: [],
    };
  }
  const initialEnemies = Array.isArray(initial.enemies) && initial.enemies.length
    ? initial.enemies
    : (initial.enemy ? [initial.enemy] : []);
  const finalEnemies = Array.isArray(final.enemies) ? final.enemies : (final.enemy ? [final.enemy] : []);
  const lastActionByEnemy = new Map();
  for (const action of actions) {
    if (action.actorCombatantId && String(action.actorCombatantId).startsWith('room-')) lastActionByEnemy.set(String(action.actorCombatantId), action);
    if (action.targetCombatantId && String(action.targetCombatantId).startsWith('room-')) lastActionByEnemy.set(String(action.targetCombatantId), action);
  }
  const enemies = initialEnemies.map((source) => {
    const combatantId = String(source.combatantId || source.id || source.definitionId || 'enemy');
    const ending = finalEnemies.find((candidate) => String(candidate.combatantId || candidate.id || candidate.definitionId) === combatantId);
    const last = lastActionByEnemy.get(combatantId);
    const endingHp = ending?.hp ?? last?.targetHpAfter ?? last?.actorHpAfter ?? 0;
    const signatureSkill = (() => {
      try { return automaticBattleSkillForCombatant(source); } catch { return null; }
    })();
    const visualAssetId = resolveVisualAssetId(source, source.isBoss ? 'boss' : 'mob') || source.visualAssetId || null;
    return {
      id: combatantId,
      combatantId,
      definitionId: source.definitionId || source.id || null,
      name: source.name || source.definitionId || source.id || 'Enemy',
      visualAssetId,
      isBoss: Boolean(source.isBoss),
      targetingProfile: source.targetingProfile || 'random',
      startingHp: Number(source.hp || source.maxHp || 0),
      endingHp: Number(endingHp),
      maxHp: Number(source.maxHp || 1),
      startingMana: Number(source.mana ?? 0),
      endingMana: Number(ending?.mana ?? last?.actorManaAfter ?? source.mana ?? 0),
      maxMana: Number(source.maxMana ?? 0),
      skillCode: signatureSkill?.id || source.skillCode || null,
      signatureSkill: signatureSkill ? {
        id: signatureSkill.id,
        name: signatureSkill.name,
        description: signatureSkill.description,
        manaCost: signatureSkill.manaCost,
      } : null,
      effects: structuredClone(ending?.effects || source.effects || []),
    };
  });
  const primaryEnemy = enemies[0] || {
    id: 'enemy',
    combatantId: 'enemy',
    name: 'Enemy',
    visualAssetId: null,
    isBoss: false,
    startingHp: 0,
    endingHp: 0,
    maxHp: 1,
  };
  const replayBeats = actions.map((action, index) => {
    const isPlayer = action.phase === 'player';
    const actorPlayer = isPlayer
      ? initialParticipants.find((participant) => participant.id === action.actorId)
      : null;
    const actorEnemy = !isPlayer ? enemies.find((enemy) => enemy.combatantId === action.actorId) : null;
    const targetEnemy = isPlayer ? enemies.find((enemy) => enemy.combatantId === action.targetId) : null;
    const targetPlayer = !isPlayer ? initialParticipants.find((participant) => participant.id === action.targetId) : null;
    return {
      ...action,
      index,
      actorId: action.actorId,
      actorCombatantId: action.actorCombatantId || actorEnemy?.combatantId || null,
      actorDefinitionId: action.actorDefinitionId || actorEnemy?.definitionId || null,
      actorName: isPlayer ? (actorPlayer?.displayName || action.actorName || 'Weaver') : (actorEnemy?.name || action.actorName || 'Enemy'),
      actorVisualAssetId: action.actorVisualAssetId || actorPlayer?.visualAssetId || actorEnemy?.visualAssetId || null,
      targetId: action.targetId,
      targetCombatantId: action.targetCombatantId || targetEnemy?.combatantId || null,
      targetName: !isPlayer ? (targetPlayer?.displayName || action.targetName || 'Weaver') : (targetEnemy?.name || action.targetName || 'Enemy'),
      targetVisualAssetId: action.targetVisualAssetId || targetPlayer?.visualAssetId || targetEnemy?.visualAssetId || null,
      targetIsBoss: Boolean(targetEnemy?.isBoss),
      damage: Number(action.damage || 0),
      retaliation: 0,
      summary: action.summary || `${action.actorName || actorPlayer?.displayName || actorEnemy?.name || 'Combatant'} acted.`,
      participants: final.participants.map((participant) => participantProjection(repository, participant)),
    };
  });
  const nextEnemies = final.nextEncounter?.enemies || (final.nextEncounter?.enemy ? [final.nextEncounter.enemy] : []);
  const nextPrimary = nextEnemies[0] || null;

  return {
    version: 2,
    kind: 'simple-dungeon-battle',
    battleId: `dungeon:${runId}:room:${Number(initial.encounterIndex || 0)}`,
    runId,
    actorPlayerId,
    roomIndex: Number(initial.encounterIndex || 0),
    status: final.phase === 'failed' ? 'defeat' : final.phase === 'complete' ? 'victory' : 'room_clear',
    startedAt: null,
    players: initialParticipants.map((participant) => ({
      ...participant,
      startingHp: participant.hp,
      endingHp: finalParticipants.find((candidate) => candidate.id === participant.id)?.hp ?? participant.hp,
      startingMana: participant.mana,
      endingMana: finalParticipants.find((candidate) => candidate.id === participant.id)?.mana ?? participant.mana,
      maxMana: participant.maxMana,
    })),
    enemies,
    // Keep the old singleton field as a readable first-enemy projection for
    // clients that have not yet learned the roster shape.
    enemy: primaryEnemy,
    beats: replayBeats,
    actions: replayBeats,
    finalPhase: final.phase,
    nextEncounter: final.nextEncounter ? {
      id: nextPrimary?.id || null,
      combatantId: nextPrimary?.combatantId || null,
      name: nextPrimary?.name || null,
      visualAssetId: resolveVisualAssetId(nextPrimary || {}, nextPrimary?.isBoss ? 'boss' : 'mob') || nextPrimary?.visualAssetId || null,
      hp: nextPrimary?.hp ?? null,
      maxHp: nextPrimary?.maxHp ?? null,
      isBoss: Boolean(nextPrimary?.isBoss),
      enemies: structuredClone(nextEnemies),
    } : null,
    rewards: [],
  };
}

export class GameService {
  constructor({ repository, eventBus, arcManifestService = null, progressionRepository = null, equipmentRepository = null, fightBuffRepository = null, bankRepository = null, itemGenerator = new ItemGenerator(), idFactory = randomUUID }) {
    this.repository = repository;
    this.eventBus = eventBus;
    this.arcManifestService = arcManifestService;
    this.progressionRepository = progressionRepository || new SQLitePlayerProgressionRepository({ database: repository.db });
    this.equipmentRepository = equipmentRepository || new SQLiteEquipmentRepository({ database: repository.db });
    this.fightBuffRepository = fightBuffRepository || new SQLiteFightBuffRepository({ database: repository.db });
    this.bankRepository = bankRepository || new SQLiteBankRepository({ database: repository.db });
    this.areaRepository = new SQLiteAreaRepository({ database: repository.db });
    this.itemGenerator = itemGenerator;
    this.idFactory = idFactory;
  }

  ensurePlayer(identityProfile) {
    return this.repository.getOrCreatePlayer({
      threadedUserId: identityProfile.id,
      displayName: identityProfile.name || identityProfile.username || `Weaver ${identityProfile.id}`,
    });
  }

  dashboard(playerId) {
    const row = this.repository.getPlayer(playerId);
    if (!row) throw new Error('Player not found.');
    const loadout = this.equipmentRepository.getLoadout(playerId);
    const equippedItem = loadout.weapon;
    const character = new Character({ ...row, equippedItem, equipment: loadout });
    const stats = character.stats;
    const progression = progressionForExperience(this.progressionRepository.get(playerId).experience);
    const party = this.repository.getPartyForPlayer(playerId);
    const activeRun = this.repository.getActiveRun(playerId);
    const area = this.areaRepository.get(playerId);
    const activeParticipant = activeRun?.participants?.find((participant) => participant.playerId === playerId) || null;
    const currentHealth = activeParticipant ? Number(activeParticipant.hp || 0) : row.currentHealth;
    const potions = projectPotionInventory(this.repository.listConsumables(playerId), area.currentAreaNumber);
    const generatedDungeons = this.arcManifestService?.runtimeDungeons() || [];
    const allDungeons = [...Object.values(DUNGEONS), ...generatedDungeons];
    const decorateItem = (item) => {
      if (!item) return null;
      const itemLoadout = item.slot === 'weapon' ? projectCombatLoadout({
        equipment: { weapon: item },
        equippedItem: item,
        combatant: { team: 'players' },
      }) : null;
      return {
        ...item,
        progression: relicProgression(item),
        ...(itemLoadout ? { combatLoadout: {
          profileCode: itemLoadout.profileCode,
          role: itemLoadout.roleLabel,
          basicAction: itemLoadout.basicActionLabel,
          signatureSkill: itemLoadout.signatureSkill?.name || null,
        } } : {}),
      };
    };
    const equipment = Object.fromEntries(Object.entries(loadout).map(([slot, item]) => [slot, decorateItem(item)]));
    const combatLoadout = projectCombatLoadout({
      equipment,
      equippedItem: equipment.weapon,
      combatant: { weaponFamily: equipment.weapon?.weaponFamily || equipment.weapon?.family },
    });
    const signatureSkill = combatLoadout.signatureSkill || automaticBattleSkillForCombatant({
      equipment,
      weaponFamily: equipment.weapon?.weaponFamily || equipment.weapon?.family,
    }, { defaultSkill: 'threadsong' });
    const activeFightBuffs = this.fightBuffRepository.listActive(playerId).map((buff) => ({
      code: buff.code,
      name: buff.name,
      description: buff.description,
      sourceRecipeId: buff.sourceRecipeId,
      remainingFights: buff.remainingFights,
    }));
    const arenaFormation = this.repository.getArenaFormation?.(playerId) || { position: null, version: 0 };

    return {
      character: {
        id: character.id,
        displayName: character.displayName,
        visualAssetId: playerVisualAssetId(playerId),
        baseAttack: character.baseAttack,
        stats,
        attack: stats.attack,
        defense: stats.defense,
        maxHp: stats.maxHp,
        speed: stats.speed,
        critChance: stats.critChance,
        critChancePercent: stats.critChancePercent,
        // Compatibility aliases while older Hunt/dungeon/presentation callers migrate.
        attackPower: stats.attack,
        maxHealth: stats.maxHp,
        currentHealth,
        healthPotions: row.healthPotions,
        potions,
        consumables: potions,
        healthRecovery: healthRecovery({ ...row, currentHealth }, Date.now(), Boolean(activeRun) || this.repository.activityLocks?.kindFor(playerId) === 'dungeon-run'),
        gold: character.gold,
        experience: progression.experience,
        xp: progression.experience,
        level: progression.level,
        levelProgression: progression,
        // Compatibility alias until the persisted thread_dust column and older callers migrate.
        threadDust: character.threadDust,
        // Canonical five-slot loadout. `equippedItem` remains a temporary Weapon alias for
        // legacy combat/presentation callers while the strangler migration continues.
        equipment,
        equippedItem: equipment.weapon,
        signatureSkill: {
          id: signatureSkill.id,
          name: signatureSkill.name,
          description: signatureSkill.description,
          manaCost: signatureSkill.manaCost,
        },
        combatLoadout: {
          profileCode: combatLoadout.profileCode,
          role: combatLoadout.roleLabel,
          basicAction: combatLoadout.basicActionLabel,
        },
      },
      activeFightBuffs,
      arenaFormation: { position: arenaFormation.position, version: arenaFormation.version },
      party: party ? this.#decorateParty(party, playerId) : null,
      inventory: this.repository.listItems(playerId).map(decorateItem),
      activeRun: activeRun ? this.#decorateRun(activeRun, playerId) : null,
      achievements: this.repository.listAchievements(playerId),
      world: this.repository.getWorldState(),
      area: area.currentArea,
      dungeons: allDungeons.map(({ id, name, recommendedPlayers, minPlayers, maxPlayers, arcId, arcTitle, sourceManifestRevision }) => ({ id, name, recommendedPlayers, minPlayers, maxPlayers, arcId: arcId || 'arc-1', arcTitle: arcTitle || 'The First Unraveling', sourceManifestRevision: sourceManifestRevision || null })),
      runUpgrades: Object.values(RUN_UPGRADES),
      combatSkills: publicCombatSkills(),
      relicAttunements: publicRelicAttunements(),
    };
  }

  startDungeon(playerId, dungeonId) {
    this.repository.activityLocks?.assertAllowed(playerId, 'dungeon');
    if (this.repository.getActiveRun(playerId)) throw new Error('Finish or fail the active run before starting another.');
    const player = this.repository.getPlayer(playerId);
    if (!player) throw new Error('Player not found.');
    const dungeonDefinition = DUNGEONS[dungeonId] || this.arcManifestService?.resolveDungeon(dungeonId);
    if (!dungeonDefinition) throw new Error(`Unknown dungeon: ${dungeonId}`);

    const storedParty = this.repository.getPartyForPlayer(playerId);
    let participantPlayers;
    let ownerType;
    let ownerId;

    if (storedParty) {
      const party = new Party(storedParty);
      if (!party.canStart(playerId)) throw new Error('Only the ready party leader can start a dungeon.');
      participantPlayers = party.participantIds().map((participantId) => {
        this.repository.activityLocks?.assertAllowed(participantId, 'dungeon');
        if (this.repository.getActiveRun(participantId)) throw new Error('A party member is already in an active dungeon.');
        const participant = this.repository.getPlayer(participantId);
        if (!participant) throw new Error('Party member was not found.');
        return participant;
      });
      ownerType = 'party';
      ownerId = party.id;
    } else {
      participantPlayers = [player];
      ownerType = 'player';
      ownerId = player.id;
    }

    const wounded = participantPlayers.find((participant) => Number(participant.currentHealth || 0) <= 0);
    if (wounded) {
      const error = new Error(`${wounded.displayName || 'A Weaver'} is too wounded to enter a Dungeon. Recover or use a potion first.`);
      error.code = 'too_wounded_to_enter_dungeon';
      error.playerId = wounded.id;
      throw error;
    }

    const run = DungeonRun.start({
      id: this.idFactory(),
      ownerType,
      ownerId,
      startedByPlayerId: playerId,
      participants: participantPlayers.map((participant) => ({ playerId: participant.id, maxHealth: participant.maxHealth, currentHealth: participant.currentHealth })),
      dungeonId,
      dungeonDefinition,
    });
    const persisted = this.repository.createRun(run.toJSON());
    const actor = persisted.participants.find((participant) => participant.playerId === playerId);
    this.eventBus.publish({
      type: 'DungeonStarted',
      playerId,
      participantIds: persisted.participants.map((participant) => participant.playerId),
      runId: persisted.id,
      dungeonId,
      ownerType,
      ownerId,
      simpleCombat: Boolean(persisted.simpleCombat),
      dungeonName: persisted.dungeonDefinition?.name || null,
      recommendedAttack: persisted.dungeonDefinition?.recommendedAttack || null,
      enemyId: persisted.enemy?.id || null,
      enemyName: persisted.enemy?.name || null,
      enemyVisualAssetId: persisted.enemy?.visualAssetId || null,
      enemyHp: persisted.enemy?.hp ?? null,
      enemyMaxHp: persisted.enemy?.maxHp ?? null,
      actorHp: actor?.hp ?? null,
      actorMaxHp: actor?.maxHp ?? null,
      phase: persisted.phase,
    });
    return this.#decorateRun(persisted, playerId);
  }

  attack(playerId, runId) {
    const { run, character, equipped } = this.#combatContext(playerId, runId);
    if (run.state.simpleCombat) return this.resolveSimpleEncounter(playerId, runId);
    return this.resolveLegacyArenaEncounter(playerId, runId, { action: 'attack' });
  }

  resolveSimpleEncounter(playerId, runId, { recovery = null } = {}) {
    const { run } = this.#combatContext(playerId, runId);
    if (!run.state.simpleCombat) return this.attack(playerId, runId);
    if (!['combat', 'boss'].includes(run.state.phase)) {
      return {
        run: this.#decorateRun(run.toJSON(), playerId),
        battleReplay: null,
      };
    }

    if (Number(run.state.simpleCombatVersion || 1) >= 1) {
      const initial = run.toJSON();
      const playerActions = {};
      for (const participant of run.state.participants.filter((candidate) => candidate.hp > 0)) {
        const player = this.repository.getPlayer(participant.playerId);
        if (!player) throw new Error('Player not found.');
        const equipment = this.equipmentRepository.getLoadout(participant.playerId);
        const equipped = equipment.weapon;
        const character = new Character({ ...player, equippedItem: equipped, equipment });
        playerActions[participant.playerId] = {
          attackPower: character.attackPower,
          equipmentEffect: equipped?.effectCode ?? 'none',
          defense: character.stats.defense,
          speed: character.stats.speed,
          critChance: character.stats.critChance,
          maxHp: participant.maxHp,
          equipment,
          equippedItem: equipped,
          weaponFamily: equipped?.weaponFamily || equipped?.family || null,
          visualAssetId: playerVisualAssetId(participant.playerId),
        };
      }
      const outcome = run.resolveSimpleEncounter({
        playerActions,
        signatureSkills: true,
        now: new Date().toISOString(),
      });
      const battleReplay = simpleBattleReplay({
        repository: this.repository,
        initial,
        final: outcome.state,
        actions: outcome.actions,
        runId,
        actorPlayerId: playerId,
      });
      battleReplay.arenaReplay = structuredClone(outcome.arenaReplay);
      if (outcome.arenaReplay?.outcome === 'draw') battleReplay.status = 'draw';
      battleReplay.recovery = recovery ? structuredClone(recovery) : null;
      return this.#persistCombatOutcome(playerId, run, {
        ...outcome,
        battleReplay,
      }, 'auto-attack');
    }

    const initial = run.toJSON();
    const baseVersion = Number.isInteger(initial.version) ? initial.version : 0;
    const beats = [];
    const events = [];
    let totalDamage = 0;
    let totalRetaliation = 0;
    let lastOutcome = null;
    let actorCursor = 0;

    for (let turn = 0; turn < SIMPLE_AUTO_TURN_CAP && ['combat', 'boss'].includes(run.state.phase); turn += 1) {
      const alive = run.state.participants.filter((participant) => participant.hp > 0);
      if (!alive.length) break;
      const actor = alive[actorCursor % alive.length];
      actorCursor += 1;
      const player = this.repository.getPlayer(actor.playerId);
      if (!player) throw new Error('Player not found.');
      const equipment = this.equipmentRepository.getLoadout(actor.playerId);
      const equipped = equipment.weapon;
      const character = new Character({ ...player, equippedItem: equipped, equipment });
      const before = run.toJSON();

      // The persisted run is versioned once for the public command. Advancing the
      // in-memory version between beats keeps deterministic critical-strike policy
      // varied without pretending these internal beats were separate commands.
      run.state.version = baseVersion + turn;
      const outcome = run.attack({
        playerId: actor.playerId,
        attackPower: character.attackPower,
        equipmentEffect: equipped?.effectCode ?? 'none',
        attunementCode: equipped?.effect?.attunementCode ?? null,
      });
      lastOutcome = outcome;
      totalDamage += Number(outcome.damage || 0);
      totalRetaliation += Number(outcome.retaliation || 0);
      beats.push(simpleBattleBeat({ repository: this.repository, before, outcome, actorId: actor.playerId }));
      events.push(...outcome.events);

      if (outcome.state.phase === 'failed' || !['combat', 'boss'].includes(outcome.state.phase)) break;
    }

    if (!lastOutcome) throw new Error('The simple Dungeon encounter could not resolve.');
    if (['combat', 'boss'].includes(run.state.phase)) {
      const error = new Error('The simple Dungeon encounter exceeded its safe auto-resolve limit.');
      error.code = 'simple_dungeon_auto_turn_cap';
      throw error;
    }

    run.state.version = baseVersion;
    const final = run.toJSON();
  const battleReplay = simpleBattleReplay({
      repository: this.repository,
      initial,
      final,
      beats,
      runId,
      actorPlayerId: playerId,
  });
  battleReplay.recovery = recovery ? structuredClone(recovery) : null;

    return this.#persistCombatOutcome(playerId, run, {
      ...lastOutcome,
      state: final,
      events,
      damage: totalDamage,
      retaliation: totalRetaliation,
      battleReplay,
      simpleCombat: true,
    }, 'auto-attack');
  }

  resolveLegacyArenaEncounter(playerId, runId, { action = 'attack', targetPlayerId = null, skillId = null } = {}) {
    const { run } = this.#combatContext(playerId, runId);
    if (run.state.simpleCombat) {
      if (action !== 'attack') return run[action]?.({ playerId, targetPlayerId });
      return this.resolveSimpleEncounter(playerId, runId);
    }
    const commandAction = String(action || 'attack').trim().toLowerCase();
    const initial = run.toJSON();
    const actor = run.participant(playerId);
    if (!actor || actor.hp <= 0) throw new Error('A downed player cannot act until revived.');
    const pendingIntent = run.state.enemyIntent ? structuredClone(run.state.enemyIntent) : null;
    let mappedSkillCode = null;
    let legacySkill = null;
    let preferredSupportTargetId = null;
    let commandEvents = [];
    let focusCost = 0;
    let skillCooldown = 0;

    if (commandAction === 'guard') {
      mappedSkillCode = 'iron-bloom';
      actor.threat = Number(actor.threat || 0) + 10;
    } else if (commandAction === 'interrupt') {
      if (!pendingIntent) throw new Error('There is no enemy action to interrupt.');
      mappedSkillCode = 'frost-bind';
      actor.threat = Number(actor.threat || 0) + 3;
      run.state.enemy.effects = [...(run.state.enemy.effects || []), { type: 'attack-down', potency: 2, remainingTurns: 1 }];
    } else if (commandAction === 'mend') {
      const target = run.participant(targetPlayerId);
      if (!target) throw new Error('Mend target is not a participant in this run.');
      if (target.hp <= 0) throw new Error('Mend cannot heal a downed player; use Revive.');
      if (target.hp >= target.maxHp) throw new Error('Mend target is already at full health.');
      if (Number(actor.mendCharges || 0) <= 0) throw new Error('Mend has already been used this encounter.');
      mappedSkillCode = 'mending-chorus';
      preferredSupportTargetId = target.playerId;
      actor.threat = Number(actor.threat || 0) + 2;
    } else if (commandAction === 'revive') {
      const target = run.participant(targetPlayerId);
      if (!target) throw new Error('Revive target is not a participant in this run.');
      if (target.playerId === playerId) throw new Error('Players cannot revive themselves.');
      if (target.hp > 0) throw new Error('Revive target is not downed.');
      if (Number(actor.reviveCharges || 0) <= 0) throw new Error('Revive has already been used this run.');
      const participants = structuredClone(run.state.participants);
      const acting = participants.find((candidate) => candidate.playerId === playerId);
      const revived = participants.find((candidate) => candidate.playerId === targetPlayerId);
      revived.hp = Math.max(1, Math.ceil(revived.maxHp * 0.3));
      revived.threat = 0;
      revived.guarding = false;
      acting.reviveCharges = Math.max(0, Number(acting.reviveCharges || 0) - 1);
      acting.revives = Number(acting.revives || 0) + 1;
      acting.threat = Number(acting.threat || 0) + 4;
      run.state.participants = participants;
      commandEvents.push({ type: 'PlayerRevived', playerId, targetPlayerId, runId, restoredHp: revived.hp });
    } else if (commandAction === 'skill') {
      legacySkill = combatSkill(skillId);
      const remaining = Number(actor.skillCooldowns?.[legacySkill.id] || 0);
      if (remaining > 0) throw new Error(`${legacySkill.name} is on cooldown for ${remaining} more action${remaining === 1 ? '' : 's'}.`);
      if (Number(actor.focus || 0) < legacySkill.cost) throw new Error(`${legacySkill.name} requires ${legacySkill.cost} Focus.`);
      mappedSkillCode = legacySkill.id === 'piercing-stitch' ? 'thornwake'
        : legacySkill.id === 'severing-knot' ? 'shadow-lunge'
          : 'mending-chorus';
      focusCost = legacySkill.cost;
      skillCooldown = legacySkill.cooldown;
      if (mappedSkillCode === 'mending-chorus') {
        preferredSupportTargetId = run.state.participants.find((candidate) => candidate.hp > 0 && candidate.hp < candidate.maxHp)?.playerId || playerId;
      }
    } else if (commandAction !== 'attack') {
      throw new Error(`Unsupported Dungeon action: ${commandAction}.`);
    }

    const build = runBuildModifiers(run.state);
    const exposed = Number(run.state.enemy?.statuses?.exposed || 0) > 0;
    let commandCounterBonus = 0;
    if (commandAction === 'guard' && pendingIntent?.reaction === 'guard') {
      commandCounterBonus = (run.state.reactionStyle === 'guard' ? 3 : 0) + Number(build.guardCounterBonus || 0);
    } else if ((commandAction === 'interrupt' && pendingIntent)
      || (commandAction === 'skill' && legacySkill?.interrupts && pendingIntent)) {
      commandCounterBonus = 4 + Number(build.interruptCounterBonus || 0);
    }
    const playerActions = {};
    for (const participant of run.state.participants.filter((candidate) => candidate.hp > 0)) {
      const player = this.repository.getPlayer(participant.playerId);
      if (!player) throw new Error('Player not found.');
      const equipment = this.equipmentRepository.getLoadout(participant.playerId);
      const equipped = equipment.weapon;
      const character = new Character({ ...player, equippedItem: equipped, equipment });
      const actorCommand = participant.playerId === playerId && mappedSkillCode;
      playerActions[participant.playerId] = {
        attackPower: character.stats.attack + Number(run.state.runAttackBonus || 0),
        attackBonus: exposed ? Number(build.exposedDamageBonus || 0) : 0,
        firstActionDamageBonus: Number(participant.reactionDamageBonus || 0) + (participant.playerId === playerId ? commandCounterBonus : 0),
        defense: character.stats.defense,
        speed: character.stats.speed,
        critChance: Math.min(1, character.stats.critChance + (exposed ? Number(build.exposedCritChanceBonus || 0) : 0)),
        startingMana: actorCommand ? 100 : Number(participant.mana ?? (Number(participant.focus || 0) * 25)),
        maxHp: participant.maxHp,
        equipment,
        equippedItem: equipped,
        weaponFamily: equipped?.weaponFamily || equipped?.family || null,
        visualAssetId: playerVisualAssetId(participant.playerId),
        ...(actorCommand ? { skillCode: mappedSkillCode, forceSkillCast: true, ...(preferredSupportTargetId ? { preferredSupportTargetId } : {}) } : {}),
      };
    }
    const outcome = run.resolveLegacyArenaEncounter({
      playerActions,
      actorPlayerId: playerId,
      command: {
        action: commandAction,
        method: commandAction === 'skill' ? 'useSkill' : commandAction,
        skillId: legacySkill?.id || null,
        skillCode: mappedSkillCode,
        focusCost,
        skillCooldown,
        pendingIntent,
        attunementCode: this.equipmentRepository.getLoadout(playerId).weapon?.effect?.attunementCode || null,
        events: commandEvents,
      },
      now: new Date().toISOString(),
    });
    const battleReplay = simpleBattleReplay({
      repository: this.repository,
      initial,
      final: outcome.state,
      actions: outcome.actions,
      runId,
      actorPlayerId: playerId,
    });
    battleReplay.arenaReplay = structuredClone(outcome.arenaReplay);
    if (outcome.arenaReplay?.outcome === 'draw') battleReplay.status = 'draw';
    return this.#persistCombatOutcome(playerId, run, { ...outcome, battleReplay }, commandAction === 'skill' ? skillId : commandAction);
  }

  continueDungeon(playerId, runId) {
    const { run, state } = this.#simpleDecisionContext(playerId, runId);
    if (state.formationReady && !formationReadyForParticipants(state.formationReady, state.participants)) {
      const error = new Error('Every party member must ready the next-room formation before Continue.');
      error.code = 'arena_formation_not_ready';
      throw error;
    }
    const outcome = run.continueEncounter({ playerId });
    outcome.state = this.repository.saveRun(outcome.state);
    this.eventBus.publishAll(outcome.events.map((event) => ({
      ...event,
      playerId,
      participantIds: outcome.state.participants.map((participant) => participant.playerId),
      silentStream: Boolean(state.sharedSurface),
    })));
    if (!state.sharedSurface) {
      const decoratedRun = this.#decorateRun(outcome.state, playerId);
      return { run: decoratedRun, state: decoratedRun, battleReplay: null, continued: true, previousPhase: state.phase };
    }
    const resolved = this.resolveSimpleEncounter(playerId, runId);
    return { ...resolved, continued: true, previousPhase: state.phase };
  }

  setDungeonFormation(playerId, runId, position, expectedRevision = null) {
    const { run, state } = this.#simpleDecisionContext(playerId, runId);
    if (state.phase !== 'between_encounter') {
      const error = new Error('Formation can only change between Dungeon rooms.');
      error.code = 'formation_not_between_encounters';
      throw error;
    }
    const actorId = String(playerId);
    if (!run.hasParticipant(actorId)) throw new Error('Run not found.');
    if (expectedRevision !== null) {
      const expected = Number(expectedRevision);
      if (!Number.isInteger(expected) || expected < 0) {
        const error = new Error('Formation version is required. Refresh the run card and retry.');
        error.code = 'invalid_formation_version';
        throw error;
      }
      if (Number(state.formationRevision || 0) !== expected) {
        const error = new Error('The next-room formation changed before this placement could be saved. Refresh and retry.');
        error.code = 'stale_formation_version';
        throw error;
      }
    }
    const normalized = normalizePlayerArenaPosition(position, actorId);
    const participantIds = state.participants.map((participant) => String(participant.playerId));
    const previous = state.arenaFormation || {};
    if (participantIds.some((id) => id !== actorId && previous[id]?.x === normalized.x && previous[id]?.y === normalized.y)) {
      const error = new Error('Each party member needs a separate starting tile.');
      error.code = 'arena_formation_tile_occupied';
      throw error;
    }
    if (previous[actorId]?.x === normalized.x && previous[actorId]?.y === normalized.y) {
      return { run: this.#decorateRun(state, playerId), formationChanged: false };
    }
    state.arenaFormation = { ...previous, [actorId]: normalized };
    state.formationReady = Object.fromEntries(participantIds.map((id) => [id, participantIds.length === 1]));
    state.formationRevision = Number(state.formationRevision || 0) + 1;
    const saved = this.repository.saveRun(state);
    this.eventBus.publish({
      type: 'DungeonFormationChanged', playerId: actorId, participantIds, runId,
      dungeonId: saved.dungeonId,
      encounterIndex: saved.nextEncounter?.encounterIndex ?? saved.encounterIndex,
      position: normalized,
      formationRevision: saved.formationRevision,
    });
    return { run: this.#decorateRun(saved, playerId), formationChanged: true };
  }

  setDungeonFormationReady(playerId, runId) {
    const { run, state } = this.#simpleDecisionContext(playerId, runId);
    if (state.phase !== 'between_encounter') {
      const error = new Error('Formation readiness can only change between Dungeon rooms.');
      error.code = 'formation_not_between_encounters';
      throw error;
    }
    const actorId = String(playerId);
    if (!run.hasParticipant(actorId)) throw new Error('Run not found.');
    state.formationReady ||= Object.fromEntries(state.participants.map((participant) => [String(participant.playerId), true]));
    if (state.formationReady[actorId] === true) return { run: this.#decorateRun(state, playerId), formationReady: true };
    state.formationReady[actorId] = true;
    const saved = this.repository.saveRun(state);
    this.eventBus.publish({
      type: 'DungeonFormationReadied', playerId: actorId,
      participantIds: saved.participants.map((participant) => String(participant.playerId)),
      runId, dungeonId: saved.dungeonId,
      allReady: formationReadyForParticipants(saved.formationReady, saved.participants),
    });
    return { run: this.#decorateRun(saved, playerId), formationReady: true };
  }

  useDungeonPotion(playerId, runId, potionSelection = null) {
    const { run } = this.#simpleDecisionContext(playerId, runId);
    const participant = run.participant(playerId);
    // A spent shared claim takes precedence over caller HP/inventory validation
    // so every participant sees the authoritative window state consistently.
    run.assertIntermissionPotionAvailable();
    const potion = selectPotionForUse(this.repository.listConsumables(playerId), potionSelection, this.areaRepository.get(playerId).currentAreaNumber);
    const plan = resolveDungeonPotionAction({
      activeRun: run.state,
      currentHealth: participant.hp,
      maxHealth: participant.maxHp,
      potionQuantity: potion.quantity,
      potionId: potion.id,
      potionName: potion.name,
      potionHeal: potion.heal,
    });
    const outcome = run.usePotionBetweenEncounters({ playerId, healed: plan.healed });
    const persisted = this.repository.saveRunWithPotion(outcome.state, playerId, { consumableId: potion.id });
    outcome.state = persisted.state;
    const event = {
      ...outcome.events[0],
      healthPotions: persisted.healthPotions,
      potionId: potion.id,
      potionName: potion.name,
      participantIds: outcome.state.participants.map((candidate) => candidate.playerId),
    };
    // Healing is one player command and gets one concise shared receipt. Only
    // fine-grained battle events stay silent while the committed replay plays.
    this.eventBus.publish(event);
    const recovery = { ...plan, quantity: persisted.quantity, healthPotions: persisted.healthPotions };
    const decoratedRun = this.#decorateRun(outcome.state, playerId);
    return {
      run: decoratedRun,
      state: decoratedRun,
      battleReplay: null,
      recovery,
      intermission: Object.freeze({
        windowId: event.intermissionWindowId,
        potionClaimed: true,
        claimedByPlayerId: event.intermissionPotionClaimedByPlayerId,
      }),
    };
  }

  retreatDungeon(playerId, runId) {
    const { run } = this.#simpleDecisionContext(playerId, runId);
    const outcome = run.retreat({ playerId });
    outcome.state = this.repository.saveRun(outcome.state);
    this.eventBus.publishAll(outcome.events.map((event) => ({
      ...event,
      playerId,
      participantIds: outcome.state.participants.map((participant) => participant.playerId),
    })));
    return { run: this.#decorateRun(outcome.state, playerId), retreated: true };
  }

  guard(playerId, runId) {
    const { run, equipped } = this.#combatContext(playerId, runId);
    if (!run.state.simpleCombat) return this.resolveLegacyArenaEncounter(playerId, runId, { action: 'guard' });
    return this.#persistCombatOutcome(playerId, run, run.guard({ playerId, attunementCode: equipped?.effect?.attunementCode ?? null }), 'guard');
  }

  interrupt(playerId, runId) {
    const { run, equipped } = this.#combatContext(playerId, runId);
    if (!run.state.simpleCombat) return this.resolveLegacyArenaEncounter(playerId, runId, { action: 'interrupt' });
    return this.#persistCombatOutcome(playerId, run, run.interrupt({ playerId, attunementCode: equipped?.effect?.attunementCode ?? null }), 'interrupt');
  }

  mend(playerId, runId, targetPlayerId) {
    const { run, equipped } = this.#combatContext(playerId, runId);
    if (!run.state.simpleCombat) return this.resolveLegacyArenaEncounter(playerId, runId, { action: 'mend', targetPlayerId });
    return this.#persistCombatOutcome(playerId, run, run.mend({ playerId, targetPlayerId, attunementCode: equipped?.effect?.attunementCode ?? null }), 'mend');
  }

  revive(playerId, runId, targetPlayerId) {
    const { run, equipped } = this.#combatContext(playerId, runId);
    if (!run.state.simpleCombat) return this.resolveLegacyArenaEncounter(playerId, runId, { action: 'revive', targetPlayerId });
    return this.#persistCombatOutcome(playerId, run, run.revive({ playerId, targetPlayerId, attunementCode: equipped?.effect?.attunementCode ?? null }), 'revive');
  }

  useSkill(playerId, runId, skillId) {
    const { run, character, equipped } = this.#combatContext(playerId, runId);
    if (!run.state.simpleCombat) return this.resolveLegacyArenaEncounter(playerId, runId, { action: 'skill', skillId });
    const outcome = run.useSkill({ playerId, skillId, attackPower: character.attackPower, attunementCode: equipped?.effect?.attunementCode ?? null });
    return this.#persistCombatOutcome(playerId, run, outcome, 'skill');
  }

  chooseRunEvent(playerId, runId, choiceId) {
    const runState = this.repository.getRun(runId);
    if (!runState) throw new Error('Run not found.');
    const run = new DungeonRun(runState);
    if (!run.hasParticipant(playerId)) throw new Error('Run not found.');
    if (runState.ownerType === 'party') {
      const party = this.repository.getParty(runState.ownerId);
      if (!party || party.leaderPlayerId !== playerId) throw new Error('Only the party leader can choose the shared run event.');
    }
    const outcome = run.chooseRunEvent(choiceId);
    outcome.state = this.repository.saveRun(outcome.state);
    this.eventBus.publishAll(outcome.events.map((event) => ({ ...event, playerId, participantIds: outcome.state.participants.map((participant) => participant.playerId) })));
    return this.#decorateRun(outcome.state, playerId);
  }

  chooseUpgrade(playerId, runId, upgradeId) {
    const runState = this.repository.getRun(runId);
    if (!runState) throw new Error('Run not found.');
    const run = new DungeonRun(runState);
    if (!run.hasParticipant(playerId)) throw new Error('Run not found.');
    if (runState.ownerType === 'party') {
      const party = this.repository.getParty(runState.ownerId);
      if (!party || party.leaderPlayerId !== playerId) throw new Error('Only the party leader can choose the shared run upgrade.');
    }
    const outcome = run.chooseUpgrade(upgradeId);
    outcome.state = this.repository.saveRun(outcome.state);
    this.eventBus.publishAll(outcome.events.map((event) => ({ ...event, playerId })));
    return this.#decorateRun(outcome.state, playerId);
  }

  equipItem(playerId, itemId) {
    const item = this.repository.getItem(itemId);
    if (!item || item.playerId !== playerId) throw new Error('Item not found.');
    const equipped = this.equipmentRepository.equip(playerId, itemId);
    this.eventBus.publish({ type: 'ItemEquipped', playerId, itemId, slot: equipped.slot });
    return this.dashboard(playerId);
  }

  #combatContext(playerId, runId) {
    const runState = this.repository.getRun(runId);
    if (!runState) throw new Error('Run not found.');
    const run = new DungeonRun(runState);
    if (!run.hasParticipant(playerId)) throw new Error('Run not found.');
    const player = this.repository.getPlayer(playerId);
    const equipment = this.equipmentRepository.getLoadout(playerId);
    const equipped = equipment.weapon;
    return { run, player, equipped, character: new Character({ ...player, equippedItem: equipped, equipment }) };
  }

  #simpleDecisionContext(playerId, runId) {
    const state = this.repository.getRun(runId);
    if (!state) throw new Error('Run not found.');
    if (state.simpleCombat !== true) {
      const error = new Error('This decision is only available for a simple Dungeon run.');
      error.code = 'simple_dungeon_decision_only';
      throw error;
    }
    const run = new DungeonRun(state);
    if (!run.hasParticipant(playerId)) throw new Error('Run not found.');
    return { run, state };
  }

  #publishResolvedAction(playerId, action, outcome) {
    const state = outcome.state;
    const actor = state.participants.find((participant) => participant.playerId === playerId) || null;
    const lastEvent = (type) => [...outcome.events].reverse().find((event) => event.type === type) || null;
    const replay = outcome.battleReplay || null;
    const damaged = lastEvent('PlayerDamaged');
    const damagedTarget = damaged ? state.participants.find((participant) => participant.playerId === damaged.playerId) || null : null;
    const defeated = lastEvent('EnemyDefeated');
    const healed = lastEvent('PlayerHealed');
    const revived = lastEvent('PlayerRevived');
    const interrupted = lastEvent('EnemyInterrupted');
    const combo = lastEvent('SkillComboTriggered');
    const protectedAlly = lastEvent('PlayerProtected');
    const bossPhaseChanged = lastEvent('BossPhaseChanged');
    const relicTrigger = lastEvent('RelicAttunementTriggered');
    const enemyRoster = Array.isArray(state.enemies) && state.enemies.length
      ? state.enemies
      : (state.enemy ? [state.enemy] : []);
    const resolvedEnemyRoster = enemyRoster.length ? enemyRoster : (replay?.enemies || []);
    const nextEnemyRoster = Array.isArray(state.nextEncounter?.enemies)
      ? state.nextEncounter.enemies
      : (state.nextEncounter?.enemy ? [state.nextEncounter.enemy] : []);
    const prevented = protectedAlly
      ? Number(protectedAlly.prevented || 0)
      : damaged
        ? Math.max(0, Number(damaged.rawDamage || 0) - Number(damaged.damage || 0))
        : 0;

    this.eventBus.publish({
      type: 'CombatActionResolved',
      playerId,
      participantIds: state.participants.map((participant) => participant.playerId),
      runId: state.id,
      dungeonId: state.dungeonId,
      action,
      autoResolved: Boolean(replay),
      battleReplay: replay ? structuredClone(replay) : null,
      recovery: outcome.recovery ? structuredClone(outcome.recovery) : replay?.recovery ? structuredClone(replay.recovery) : null,
      rewards: outcome.rewards ? outcome.rewards.map((entry) => ({ playerId: entry.playerId, item: publicItemProjection(entry.item) })) : replay?.rewards ? structuredClone(replay.rewards) : [],
      skillId: outcome.skillId || null,
      combo: combo?.combo || null,
      comboBonus: Number(combo?.bonusDamage || 0),
      damage: Number(outcome.damage || 0),
      retaliation: Number(outcome.retaliation || damaged?.damage || 0),
      prevented,
      healed: Number(outcome.healed || healed?.amount || 0),
      restoredHp: Number(outcome.restoredHp || revived?.restoredHp || 0),
      targetPlayerId: healed?.targetPlayerId || revived?.targetPlayerId || damaged?.playerId || null,
      protectedPlayerId: protectedAlly?.targetPlayerId || null,
      protectionRawDamage: Number(protectedAlly?.rawDamage || 0),
      relicAttunement: relicTrigger ? {
        code: relicTrigger.attunementCode,
        name: relicTrigger.attunementName,
        effect: relicTrigger.effect,
        amount: Number(relicTrigger.amount || 0),
      } : null,
      actorHp: actor?.hp ?? null,
      actorMaxHp: actor?.maxHp ?? null,
      actorFocus: actor?.focus ?? null,
      actorMaxFocus: actor?.maxFocus ?? null,
      actorSkillCooldowns: actor?.skillCooldowns ? structuredClone(actor.skillCooldowns) : {},
      targetHp: damagedTarget?.hp ?? null,
      targetMaxHp: damagedTarget?.maxHp ?? null,
      enemyId: state.enemy?.id || defeated?.enemyId || replay?.enemy?.id || null,
      enemyName: state.enemy?.name || defeated?.enemyName || replay?.enemy?.name || null,
      enemyVisualAssetId: state.enemy?.visualAssetId || defeated?.visualAssetId || replay?.enemy?.visualAssetId || null,
      enemyHp: state.enemy?.hp ?? replay?.enemy?.endingHp ?? null,
      enemyMaxHp: state.enemy?.maxHp ?? replay?.enemy?.maxHp ?? null,
      enemyStatuses: state.enemy?.statuses ? structuredClone(state.enemy.statuses) : {},
      bossBattlePhase: state.enemy?.isBoss ? Number(state.enemy.battlePhase || 1) : null,
      bossPhaseName: state.enemy?.isBoss ? state.enemy.phaseName || null : null,
      bossPhaseChanged: bossPhaseChanged ? {
        fromBattlePhase: bossPhaseChanged.fromBattlePhase,
        battlePhase: bossPhaseChanged.battlePhase,
        phaseName: bossPhaseChanged.phaseName,
      } : null,
      runEvent: state.runEvent ? structuredClone(state.runEvent) : null,
      defeatedEnemyId: defeated?.enemyId || null,
      defeatedEnemyName: defeated?.enemyName || null,
      defeatedEnemyVisualAssetId: defeated?.visualAssetId || null,
      enemies: resolvedEnemyRoster.map((enemy) => ({
        combatantId: enemy.combatantId || enemy.id || null,
        id: enemy.id || enemy.definitionId || null,
        definitionId: enemy.definitionId || enemy.id || null,
        name: enemy.name || enemy.definitionId || 'Enemy',
        visualAssetId: resolveVisualAssetId(enemy, enemy.isBoss ? 'boss' : 'mob') || enemy.visualAssetId || null,
        hp: enemy.hp ?? null,
        maxHp: enemy.maxHp ?? null,
        isBoss: Boolean(enemy.isBoss),
        targetingProfile: enemy.targetingProfile || 'random',
      })),
      enemyCount: resolvedEnemyRoster.length,
      defeatedBoss: Boolean(defeated?.isBoss),
      roomCleared: Boolean(lastEvent('DungeonRoomCleared') || replay?.status === 'room_clear'),
      nextEnemyId: state.nextEncounter?.enemy?.id || replay?.nextEncounter?.id || null,
      nextEnemyName: state.nextEncounter?.enemy?.name || replay?.nextEncounter?.name || null,
      nextEnemyVisualAssetId: state.nextEncounter?.enemy?.visualAssetId || replay?.nextEncounter?.visualAssetId || null,
      nextEnemyHp: state.nextEncounter?.enemy?.hp ?? replay?.nextEncounter?.hp ?? null,
      nextEnemyMaxHp: state.nextEncounter?.enemy?.maxHp ?? replay?.nextEncounter?.maxHp ?? null,
      nextEnemyIsBoss: Boolean(state.nextEncounter?.enemy?.isBoss || replay?.nextEncounter?.isBoss),
      nextEnemies: nextEnemyRoster.map((enemy) => ({
        combatantId: enemy.combatantId || enemy.id || null,
        id: enemy.id || enemy.definitionId || null,
        name: enemy.name || enemy.definitionId || 'Enemy',
        visualAssetId: resolveVisualAssetId(enemy, enemy.isBoss ? 'boss' : 'mob') || enemy.visualAssetId || null,
        hp: enemy.hp ?? null,
        maxHp: enemy.maxHp ?? null,
        isBoss: Boolean(enemy.isBoss),
      })),
      interruptedIntentId: interrupted?.intentId || null,
      enemyIntent: state.enemyIntent ? structuredClone(state.enemyIntent) : null,
      phase: state.phase,
      encounterIndex: state.encounterIndex,
    });
  }

  #persistCombatOutcome(playerId, run, outcome, action) {
    if (outcome.state.phase === 'failed') {
      const penaltiesByPlayer = Object.fromEntries((outcome.state.participants || []).map((participant) => {
        const balance = this.bankRepository.getBalance(participant.playerId);
        return [participant.playerId, resolveNormalDeathPenalty({ carriedGold: balance.carriedGold })];
      }));
      const failed = this.repository.saveFailedRunWithPenalty(outcome.state, penaltiesByPlayer);
      outcome.state = failed.state;
      outcome.events = outcome.events.map((event) => event.type === 'DungeonFailed'
        ? {
            ...event,
            deathPenalties: failed.penalties,
            goldLost: failed.penalties[playerId]?.goldLost || 0,
            carriedGold: failed.penalties[playerId]?.carriedGoldAfter ?? null,
            bankedGold: failed.penalties[playerId]?.bankedGold ?? null,
          }
        : event);
    } else {
      outcome.state = this.repository.saveRun(outcome.state);
    }
    let rewards = null;
    if (outcome.state.phase === 'complete' && !outcome.state.rewardsGranted) {
      const rewardsByPlayer = {};
      const rewardItemIds = {};
      for (const participant of outcome.state.participants) {
        const sourceArea = areaContentForDungeon(outcome.state.dungeonId);
        const rewardProfile = itemRewardProfileForArea(sourceArea?.number || 1);
        const reward = this.arcManifestService?.generateReward(outcome.state.dungeonId)
          || this.itemGenerator.generateReward({ source: outcome.state.dungeonId, ...rewardProfile });
        rewardsByPlayer[participant.playerId] = reward;
        rewardItemIds[participant.playerId] = reward.id;
      }

      const completedRun = new DungeonRun(outcome.state);
      completedRun.markRewards(rewardItemIds);
      const generatedArcId = outcome.state.dungeonDefinition?.arcId;
      const configuredUnlock = Number(outcome.state.dungeonDefinition?.unlocksAreaNumber);
      const areaUnlockNumber = outcome.state.dungeonDefinition?.progressionAdventure && Number.isInteger(configuredUnlock) && configuredUnlock > 1
        ? configuredUnlock
        : null;
      const completion = this.repository.completeRunWithRewards(completedRun.toJSON(), rewardsByPlayer, {
        threadDust: DUNGEON_REWARD_RULES.completionGold,
        worldProgressKey: generatedArcId ? `arc:${generatedArcId}:${outcome.state.dungeonId}:clears` : 'arc-1-frayed-hollow-clears',
        areaUnlockNumber,
      });

      outcome.state = completion.state;
      if (completion.applied) {
        rewards = Object.entries(rewardsByPlayer).map(([participantId, item]) => ({ playerId: participantId, item }));
        if (outcome.battleReplay) {
          outcome.battleReplay.rewards = rewards.map((entry) => ({ playerId: entry.playerId, item: publicItemProjection(entry.item) }));
          outcome.battleReplay.areaUnlocks = (completion.areaUnlocks || []).map((unlock) => ({
            playerId: unlock.playerId,
            areaNumber: unlock.areaNumber,
          }));
        }
        const participantIds = completion.state.participants.map((participant) => participant.playerId);
        for (const participant of completion.state.participants) {
          this.eventBus.publish({
            type: 'DungeonCompleted',
            silentStream: Boolean(outcome.battleReplay),
            playerId: participant.playerId,
            participantIds,
            runId: completion.state.id,
            dungeonId: completion.state.dungeonId,
          });
          this.eventBus.publish({ type: 'ItemGenerated', silentStream: Boolean(outcome.battleReplay), playerId: participant.playerId, itemId: rewardItemIds[participant.playerId], itemTemplateId: rewardsByPlayer[participant.playerId]?.definitionId || null, source: completion.state.dungeonId });
        }
        for (const unlock of completion.areaUnlocks || []) {
          this.eventBus.publish({
            type: 'AreaUnlocked',
            silentStream: Boolean(outcome.battleReplay),
            playerId: unlock.playerId,
            participantIds,
            runId: completion.state.id,
            dungeonId: completion.state.dungeonId,
            areaNumber: unlock.areaNumber,
          });
        }
      }
    }

    if (outcome.battleReplay && !rewards) outcome.battleReplay.rewards = [];
    const eventsForStream = outcome.battleReplay
      ? outcome.events.map((event) => ({ ...event, silentStream: true }))
      : outcome.events;
    this.eventBus.publishAll(eventsForStream);
    outcome.rewards = rewards;
    this.#publishResolvedAction(playerId, action, outcome);

    const decoratedRun = this.#decorateRun(outcome.state, playerId);
    return {
      ...outcome,
      state: decoratedRun,
      run: decoratedRun,
      rewards,
      reward: rewards?.find((entry) => entry.playerId === playerId)?.item ?? null,
    };
  }

  #decorateParty(party, viewerPlayerId) {
    const model = new Party(party);
    return {
      ...party,
      members: (party.members || []).map((member) => ({
        ...member,
        formation: this.repository.getArenaFormation?.(member.playerId)?.position || null,
      })),
      isLeader: party.leaderPlayerId === viewerPlayerId,
      allReady: model.allReady,
      canStart: model.canStart(viewerPlayerId),
    };
  }

  #decorateRun(runState, viewerPlayerId) {
    const participants = runState.participants.map((participant) => ({
      ...participant,
      displayName: this.repository.getPlayer(participant.playerId)?.displayName || 'Unknown Weaver',
      visualAssetId: playerVisualAssetId(participant.playerId),
    }));
    const rawEnemies = Array.isArray(runState.enemies) && runState.enemies.length
      ? runState.enemies
      : (runState.enemy ? [runState.enemy] : []);
    const enemies = rawEnemies.map((enemy) => ({
      ...enemy,
      visualAssetId: resolveVisualAssetId(enemy, enemy.isBoss ? 'boss' : 'mob'),
    }));
    const decoratedEnemy = runState.enemy
      ? {
          ...runState.enemy,
          visualAssetId: resolveVisualAssetId(runState.enemy, runState.enemy.isBoss ? 'boss' : 'mob'),
        }
      : enemies[0] || null;
    const nextEnemies = Array.isArray(runState.nextEncounter?.enemies)
      ? runState.nextEncounter.enemies.map((enemy) => ({
          ...enemy,
          visualAssetId: resolveVisualAssetId(enemy, enemy.isBoss ? 'boss' : 'mob'),
        }))
      : runState.nextEncounter?.enemy
        ? [{
            ...runState.nextEncounter.enemy,
            visualAssetId: resolveVisualAssetId(runState.nextEncounter.enemy, runState.nextEncounter.enemy.isBoss ? 'boss' : 'mob'),
          }]
        : [];
    return {
      ...runState,
      participants,
      viewer: participants.find((participant) => participant.playerId === viewerPlayerId) || null,
      enemies,
      enemy: decoratedEnemy,
      nextEncounter: runState.nextEncounter ? {
        ...runState.nextEncounter,
        enemies: nextEnemies,
        enemy: nextEnemies[0] || null,
      } : null,
      risk: projectDungeonRisk({ carriedGold: this.bankRepository.getBalance(viewerPlayerId).carriedGold }),
      isLeader: runState.ownerType === 'player'
        ? runState.startedByPlayerId === viewerPlayerId
        : this.repository.getParty(runState.ownerId)?.leaderPlayerId === viewerPlayerId,
    };
  }
}
