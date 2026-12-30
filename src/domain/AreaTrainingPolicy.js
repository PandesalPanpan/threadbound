// Share of a fight's XP for each level above what the Area is made for, then the last one for good.
const OUTGROWN_SHARES = Object.freeze([0.5, 0.25, 0.1]);

/**
 * How much a fighter still learns in an Area. Up to its top level: everything.
 * Above it, less with every level, and nothing at all from Auto-Hunt, so nobody
 * leaves an Area far too strong for it by being away. The last Area has no limit,
 * because there is nowhere better to go.
 */
export function trainingShare({ level, topLevel, auto = false, lastArea = false }) {
  const above = Number(level) - Number(topLevel);
  if (lastArea || !(above > 0)) return 1;
  if (auto) return 0;
  return OUTGROWN_SHARES[Math.min(above, OUTGROWN_SHARES.length) - 1];
}

/** XP for one fighter. A reward never rounds away to nothing unless the share is zero. */
export function trainingExperience(experience, share) {
  const full = Math.max(0, Math.floor(Number(experience) || 0));
  if (share >= 1 || full === 0) return full;
  return share <= 0 ? 0 : Math.max(1, Math.round(full * share));
}
