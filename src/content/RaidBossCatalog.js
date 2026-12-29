/**
 * The giants that visit, one after the other. Each asks for a slightly different
 * team: `pace` is how fast it hits and `power` how hard, so a fast one is softer.
 * None of their skills restores HP, because the HP belongs to everyone.
 */
const boss = (id, name, skillCode, targetingProfile, pace, power) => Object.freeze({
  id, name, visualAssetId: `boss.${id}.v1`, skillCode, targetingProfile, pace, power,
});

export const RAID_BOSSES = Object.freeze([
  boss('thornback-alpha', 'Old Thornback', 'thornwake', 'nearest', 11, 0.8),
  boss('bog-titanling', 'The Bog Titan', 'mire-song', 'nearest', 9, 1.1),
  boss('watcher-prime', 'The Great Watcher', 'ember-burst', 'backline', 10, 0.8),
  boss('ashhorn-brute', 'Ashhorn', 'shield-break', 'nearest', 11, 1),
  boss('grave-maw', 'Grave Maw', 'shadow-lunge', 'backline', 12, 0.75),
  boss('iron-husk', 'The Iron Husk', 'iron-bloom', 'nearest', 8, 1.2),
]);

const BY_ID = new Map(RAID_BOSSES.map((entry) => [entry.id, entry]));

export const raidBoss = (id) => BY_ID.get(id) || RAID_BOSSES[0];

/** They take turns, so everybody meets them all. */
export const raidBossForVisit = (visit) => RAID_BOSSES[(visit - 1) % RAID_BOSSES.length];
