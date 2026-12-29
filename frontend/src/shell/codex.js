const LABELS = Object.freeze({
  hp: 'HP', attack: 'Attack', defense: 'Defense', speed: 'Speed', retaliation: 'Hits for', gold: 'Gold', dropChance: 'Drop chance',
  recommendedAttack: 'Bring Attack', attackBonus: 'Attack', defenseBonus: 'Defense', maxHpBonus: 'Max HP', speedBonus: 'Speed', critChanceBonus: 'Crit',
  recommendedLevel: 'From level', rarity: 'Rarity', slot: 'Slot',
});
const BONUSES = new Set(['attackBonus', 'defenseBonus', 'maxHpBonus', 'speedBonus']);
const capital = (value) => String(value).replace(/[-_]/g, ' ').replace(/^\w/, (letter) => letter.toUpperCase());

/** The numbers a player can use, named in their words. Internal codes and empty bonuses are left out. */
export function mechanicFacts(mechanics) {
  return Object.entries(mechanics || {}).flatMap(([key, value]) => {
    const label = LABELS[key];
    if (!label || value === null || value === undefined || value === '') return [];
    // An enemy with its own Attack does not also need the older single hit number.
    if (key === 'retaliation' && mechanics.attack) return [];
    if (key === 'recommendedAttack' && mechanics.attack) return [];
    if ((key.endsWith('Bonus') || key === 'defense') && !Number(value)) return [];
    if (key === 'critChanceBonus') return [{ label, value: `+${Math.round(value * 100)}%` }];
    return [{ label, value: BONUSES.has(key) ? `+${value}` : typeof value === 'string' ? capital(value) : String(value) }];
  });
}

/** Equipment of one name and the same numbers is one page, with every effect it has come with. */
export function groupCodexEntries(entries = []) {
  const items = new Map();
  const grouped = [];
  for (const entry of entries) {
    const key = entry.category === 'items' ? `${entry.title}|${JSON.stringify(mechanicFacts(entry.mechanics))}` : null;
    const { effectName: name, effectDescription: description } = entry.mechanics || {};
    const effects = name && description ? [{ name, description }] : [];
    const known = key && items.get(key);
    if (known) {
      known.copies += 1;
      known.ids.push(entry.id);
      if (effects.length && !known.effects.some((effect) => effect.name === name)) known.effects.push(...effects);
      continue;
    }
    const own = key ? { ...entry, copies: 1, ids: [entry.id], effects } : entry;
    if (key) items.set(key, own);
    grouped.push(own);
  }
  return grouped;
}

export function searchCodex(entries, { category = 'all', query = '' } = {}) {
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  return entries.filter((entry) => {
    if (category !== 'all' && entry.category !== category) return false;
    if (!words.length) return true;
    const text = [entry.title, entry.summary, entry.body, ...(entry.foundIn || []), ...(entry.tags || [])].join(' ').toLowerCase();
    return words.every((word) => text.includes(word));
  });
}
