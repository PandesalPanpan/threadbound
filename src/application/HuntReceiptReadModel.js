function nonNegativeNumber(value) {
  const number = Number(value ?? 0);
  return Number.isFinite(number) ? Math.max(0, number) : 0;
}

function titleize(value) {
  return String(value || '')
    .split(/[-_]/g)
    .filter(Boolean)
    .map((part) => part[0]?.toUpperCase() + part.slice(1))
    .join(' ');
}

function normalizeQuestProgress(entries) {
  if (!Array.isArray(entries)) return [];
  return entries
    .filter((entry) => entry && typeof entry === 'object' && (entry.questName || entry.name || entry.label || entry.questId))
    .map((entry) => {
      const current = nonNegativeNumber(entry.current);
      return Object.freeze({
        questId: entry.questId ? String(entry.questId) : null,
        questName: String(entry.questName || entry.name || entry.label || entry.questId),
        current,
        required: Math.max(current, nonNegativeNumber(entry.required ?? entry.target)),
        completed: Boolean(entry.completed),
      });
    });
}

function normalizeFightBuffs(entries) {
  if (!Array.isArray(entries)) return [];
  return entries
    .filter((entry) => entry && typeof entry === 'object' && (entry.code || entry.name))
    .map((entry) => Object.freeze({
      code: entry.code ? String(entry.code) : null,
      name: String(entry.name || titleize(entry.code)),
      remainingFights: nonNegativeNumber(entry.remainingFights),
      expired: Boolean(entry.expired),
    }));
}

function normalizeCooldown(event) {
  if (!event.nextHuntReadyAt) return null;
  const readyAt = new Date(event.nextHuntReadyAt);
  if (Number.isNaN(readyAt.getTime())) return null;
  return Object.freeze({
    nextReadyAt: readyAt.toISOString(),
    cooldownSeconds: nonNegativeNumber(event.huntCooldownSeconds),
  });
}

function normalizeItemStats(event) {
  const source = event.itemStats && typeof event.itemStats === 'object' ? event.itemStats : {};
  return Object.freeze({
    attackBonus: nonNegativeNumber(source.attackBonus ?? event.itemAttackBonus),
    defenseBonus: nonNegativeNumber(source.defenseBonus ?? event.itemDefenseBonus),
    maxHpBonus: nonNegativeNumber(source.maxHpBonus ?? source.maxHealthBonus ?? event.itemMaxHpBonus),
    speedBonus: nonNegativeNumber(source.speedBonus ?? event.itemSpeedBonus),
    critChanceBonus: nonNegativeNumber(source.critChanceBonus ?? event.itemCritChanceBonus),
    healingPowerBonus: nonNegativeNumber(source.healingPowerBonus ?? event.itemHealingPowerBonus),
    attackSpeedBonus: nonNegativeNumber(source.attackSpeedBonus ?? event.itemAttackSpeedBonus),
    movementSpeedBonus: nonNegativeNumber(source.movementSpeedBonus ?? event.itemMovementSpeedBonus),
  });
}

function itemStatText(stats) {
  const bonuses = [
    [stats.attackBonus, 'Attack'],
    [stats.defenseBonus, 'Defense'],
    [stats.maxHpBonus, 'Max HP'],
    [stats.speedBonus, 'Speed'],
  ].filter(([value]) => value > 0).map(([value, label]) => `+${value} ${label}`);
  if (stats.critChanceBonus > 0) {
    const percent = Math.round(stats.critChanceBonus * 1000) / 10;
    bonuses.push(`+${Number.isInteger(percent) ? percent : percent.toFixed(1)}% Crit`);
  }
  return bonuses.length ? ` · ${bonuses.join(' · ')}` : '';
}

/**
 * Projects already-authoritative HuntResolved facts into one concise stream receipt.
 * It never calculates combat, rewards, loot, death penalties, level, quest completion, buff consumption, or cooldown legality.
 */
export function projectHuntReceipt(event, { actorName = 'Adventurer', fallbackEnemyName = 'enemy' } = {}) {
  if (!event || event.type !== 'HuntResolved') throw new Error('Hunt receipt requires a HuntResolved event.');

  const victory = Boolean(event.victory);
  const enemyName = String(event.enemyName || fallbackEnemyName || 'enemy');
  const damageTaken = nonNegativeNumber(event.damageTaken);
  const remainingHp = nonNegativeNumber(event.remainingHp);
  const maxHp = nonNegativeNumber(event.maxHp);
  const gold = victory ? nonNegativeNumber(event.gold ?? event.threadDust) : 0;
  const goldLost = victory ? 0 : nonNegativeNumber(event.goldLost);
  const carriedGold = event.carriedGold == null ? null : nonNegativeNumber(event.carriedGold);
  const bankedGold = event.bankedGold == null ? null : nonNegativeNumber(event.bankedGold);
  const xp = victory ? nonNegativeNumber(event.experienceGained ?? event.xp) : 0;
  const maxHealthIncrease = victory ? nonNegativeNumber(event.maxHealthIncrease) : 0;
  const healthPotionsFound = victory ? nonNegativeNumber(event.healthPotionsFound) : 0;
  const questProgress = normalizeQuestProgress(event.questProgress);
  const fightBuffs = normalizeFightBuffs(event.fightBuffsConsumed);
  const cooldown = normalizeCooldown(event);
  const itemStats = normalizeItemStats(event);
  const loot = victory && event.itemName ? Object.freeze({
    id: event.itemId || null,
    name: String(event.itemName),
    slot: event.itemSlot || null,
    rarity: event.itemRarity ? String(event.itemRarity) : null,
    ...(event.itemVisualAssetId ? { visualAssetId: String(event.itemVisualAssetId) } : {}),
    ...(event.itemCombatProfileCode ? { combatProfileCode: String(event.itemCombatProfileCode) } : {}),
    ...(event.itemWeaponFamily ? { weaponFamily: String(event.itemWeaponFamily) } : {}),
    attackBonus: itemStats.attackBonus,
    stats: itemStats,
  }) : null;

  const resultText = victory
    ? `Victory — ${actorName} defeated ${enemyName}.`
    : `Defeat — ${actorName} fell to ${enemyName}.`;
  const teamDamage = (Array.isArray(event.team) ? event.team : [])
    .reduce((sum, teammate) => sum + Math.max(0, nonNegativeNumber(teammate.startingHp) - nonNegativeNumber(teammate.hp)), 0);
  const hpText = ` −${damageTaken} HP · ${remainingHp}/${maxHp} HP.${teamDamage > 0 ? ` Team −${teamDamage} HP.` : ''}`;
  const rewardText = victory
    ? ` +${gold} Gold · +${xp} XP.`
    : goldLost > 0
      ? ` −${goldLost} carried Gold · Bank safe.`
      : ' No rewards.';
  const levelText = victory && event.leveledUp
    ? ` Level up — ${nonNegativeNumber(event.level)}.${maxHealthIncrease > 0 ? ` Max HP +${maxHealthIncrease}.` : ''}`
    : '';
  const lootText = loot
    ? ` Loot — ${loot.rarity ? `${titleize(loot.rarity)} ` : ''}${loot.name}${itemStatText(loot.stats)}.`
    : '';
  const potionText = healthPotionsFound
    ? ` +${healthPotionsFound} Health Potion${healthPotionsFound === 1 ? '' : 's'}.`
    : '';
  const questText = questProgress.map((progress) => {
    if (progress.completed) return ` Quest complete — ${progress.questName}.`;
    return progress.required > 0
      ? ` Quest — ${progress.questName} ${progress.current}/${progress.required}.`
      : ` Quest — ${progress.questName}.`;
  }).join('');
  const buffText = fightBuffs.map((buff) => buff.expired
    ? ` ${buff.name} expired.`
    : ` ${buff.name} — ${buff.remainingFights} fight${buff.remainingFights === 1 ? '' : 's'} left.`).join('');
  const streak = nonNegativeNumber(event.streak?.current);
  const chest = victory && event.chest ? Object.freeze({
    name: String(event.chest.name || 'Chest'),
    gold: nonNegativeNumber(event.chest.gold),
    potions: nonNegativeNumber(event.chest.potions),
    itemName: event.chest.item?.name ? String(event.chest.item.name) : null,
  }) : null;
  const chestText = chest
    ? ` ${streak} wins in a row — ${chest.name}: +${chest.gold} Gold${chest.potions ? ` · +${chest.potions} Health Potion${chest.potions === 1 ? '' : 's'}` : ''}${chest.itemName ? ` · ${chest.itemName}` : ''}.`
    : '';
  const cooldownText = cooldown ? ` Next Hunt — ${cooldown.nextReadyAt}.` : '';

  return Object.freeze({
    kind: 'hunt-result',
    victory,
    enemy: Object.freeze({ id: event.enemyId || null, name: enemyName, visualAssetId: event.enemyVisualAssetId || null }),
    hp: Object.freeze({ damageTaken, remaining: remainingHp, max: maxHp }),
    rewards: Object.freeze({ gold, xp }),
    deathPenalty: victory ? null : Object.freeze({ goldLost, carriedGold, bankedGold }),
    progression: Object.freeze({
      level: nonNegativeNumber(event.level),
      leveledUp: victory && Boolean(event.leveledUp),
      levelsGained: victory ? nonNegativeNumber(event.levelsGained) : 0,
      ...(victory && event.maxHealthIncrease != null ? { maxHealthIncrease } : {}),
      ...(victory && event.maxHealth != null ? { maxHealth: nonNegativeNumber(event.maxHealth) } : {}),
      ...(victory && event.currentHealth != null ? { currentHealth: nonNegativeNumber(event.currentHealth) } : {}),
    }),
    loot,
    healthPotionsFound,
    ...(event.streak ? { streak, chest } : {}),
    questProgress: Object.freeze(questProgress),
    fightBuffs: Object.freeze(fightBuffs),
    cooldown,
    text: `${resultText}${hpText}${rewardText}${levelText}${lootText}${potionText}${chestText}${questText}${buffText}${cooldownText}`,
  });
}
