import { rivalTeammates } from '../content/GuildHallTeamCatalog.js';
import { teammateTemplate } from '../content/TeammateCatalog.js';
import { deriveCharacterStats } from '../domain/CharacterStatPolicy.js';
import { emptyEquipmentLoadout } from '../domain/EquipmentSlotPolicy.js';
import { buildFighter, teammateBaseMaxHealth } from '../domain/FighterPolicy.js';
import { recoverTeammate } from '../domain/FighterRecoveryPolicy.js';
import { experienceForLevel, progressionForExperience } from '../domain/LevelProgressionPolicy.js';
import { resolveTeamFormation } from '../domain/TeamFormationPolicy.js';
import { SQLiteEquipmentRepository } from '../infrastructure/SQLiteEquipmentRepository.js';
import { SQLitePlayerProgressionRepository } from '../infrastructure/SQLitePlayerProgressionRepository.js';
import { SQLiteTeamRepository } from '../infrastructure/SQLiteTeamRepository.js';
import { heroStyles } from './PlayerLooks.js';

function templateFighter({ template, id, ownerPlayerId, name, level, equipment, hp, position }) {
  return buildFighter({
    id,
    ownerPlayerId,
    kind: 'teammate',
    name,
    level,
    baseAttack: template.baseAttack,
    baseMaxHealth: teammateBaseMaxHealth(template.baseMaxHealth, level),
    equipment,
    hp,
    position,
    traits: [...template.traits],
    naturalProfileCode: template.combatProfileCode,
    skillCode: template.skillCode,
    visualAssetId: template.visualAssetId,
  });
}

/** Builds current fighter snapshots from saved players, teammates, and Equipment. */
export class TeamReader {
  constructor({ repository, teamRepository = null, equipmentRepository = null, progressionRepository = null }) {
    this.repository = repository;
    this.styles = heroStyles(repository);
    this.teamRepository = teamRepository || new SQLiteTeamRepository({ database: repository.db });
    this.equipmentRepository = equipmentRepository || new SQLiteEquipmentRepository({ database: repository.db });
    this.progressionRepository = progressionRepository || new SQLitePlayerProgressionRepository({ database: repository.db });
  }

  heroLevel(playerId) {
    return progressionForExperience(this.progressionRepository.get(playerId).experience).level;
  }

  hero(playerId) {
    const player = this.repository.getPlayer(playerId);
    if (!player) throw new Error('Player not found.');
    return buildFighter({
      id: playerId,
      ownerPlayerId: playerId,
      kind: 'hero',
      name: player.displayName,
      level: this.heroLevel(playerId),
      baseAttack: player.baseAttack,
      baseMaxHealth: player.baseMaxHealth,
      equipment: this.equipmentRepository.getLoadout(playerId),
      hp: player.currentHealth,
      position: this.repository.getArenaFormation(playerId).position,
      visualAssetId: this.styles.visualAssetId(playerId),
    });
  }

  teammates(playerId, now) {
    return this.teamRepository.list(playerId).map((saved) => {
      const template = teammateTemplate(saved.templateId);
      const level = progressionForExperience(saved.experience).level;
      const equipment = this.teamRepository.loadout(saved.id);
      return templateFighter({
        template,
        id: saved.id,
        ownerPlayerId: playerId,
        name: saved.name,
        level,
        equipment,
        hp: this.#recovery(saved, now).hp,
        position: saved.position,
      });
    });
  }

  #recovery(saved, now) {
    const { level } = progressionForExperience(saved.experience);
    const maxHealth = teammateBaseMaxHealth(teammateTemplate(saved.templateId).baseMaxHealth, level);
    const { maxHp } = deriveCharacterStats({ maxHealth, equipment: this.teamRepository.loadout(saved.id) });
    return recoverTeammate({ hp: saved.hp, maxHp, updatedAt: saved.hpUpdatedAt, now });
  }

  /** When each teammate last gained HP. Save it with new HP to keep partial healing. */
  recoveredAt(playerId, now) {
    return new Map(this.teamRepository.list(playerId).map((saved) => [saved.id, this.#recovery(saved, now).recoveredAt]));
  }

  /** The Hero first, then teammates in hiring order, each on a unique tile. */
  team(playerId, now) {
    return resolveTeamFormation([this.hero(playerId), ...this.teammates(playerId, now)]);
  }

  /**
   * A Guild Hall rival with up to `teammates` of the team they Duel with, built by
   * the same rules as a player's. Their Hero keeps the stats the Leaderboard shows.
   */
  rivalTeam(adventurer, { visualAssetId, teammates }) {
    const hero = buildFighter({
      id: adventurer.id,
      ownerPlayerId: adventurer.id,
      kind: 'hero',
      name: adventurer.name,
      level: adventurer.level,
      baseAttack: adventurer.stats.attack,
      baseMaxHealth: adventurer.stats.maxHp,
      equipment: adventurer.equipment,
      hp: Number.MAX_SAFE_INTEGER,
      visualAssetId,
    });
    const { attack, defense, speed, critChance, maxHp } = adventurer.stats;
    const company = rivalTeammates(adventurer.id).slice(0, teammates).map(({ templateId, name }, index) => templateFighter({
      template: teammateTemplate(templateId),
      id: `${adventurer.id}:${index + 1}`,
      ownerPlayerId: adventurer.id,
      name,
      level: adventurer.level,
      equipment: emptyEquipmentLoadout(),
      hp: Number.MAX_SAFE_INTEGER,
      position: null,
    }));
    return resolveTeamFormation([{ ...hero, attack, defense, speed, critChance, maxHp, hp: maxHp }, ...company]);
  }

  recruit(offer) {
    const fighter = templateFighter({
      template: teammateTemplate(offer.templateId),
      id: offer.id,
      ownerPlayerId: null,
      name: offer.name,
      level: offer.level,
      equipment: emptyEquipmentLoadout(),
      hp: Number.MAX_SAFE_INTEGER,
      position: null,
    });
    return { fighter, experience: experienceForLevel(offer.level) };
  }
}
