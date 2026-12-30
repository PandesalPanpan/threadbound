/**
 * One shared rule for long activities that own the whole team. A player holds at
 * most one lock. Dungeon runs use it now; Auto-Hunt will reuse the same policy.
 */
const DOING = Object.freeze({
  hunt: 'hunting',
  adventure: 'starting an Adventure',
  duel: 'starting a Duel',
  raid: 'attacking the boss',
  dungeon: 'starting another Dungeon',
  hire: 'hiring',
  team: 'changing your team',
  equip: 'changing equipment',
  upgrade: 'upgrading equipment',
  sell: 'selling equipment',
  cook: 'cooking',
  shop: 'visiting the Shop',
  deposit: 'depositing Gold',
  heal: 'using a potion here',
  party: 'changing your party',
});

const LOCKS = Object.freeze({
  'dungeon-run': Object.freeze({
    instruction: 'Finish or leave your Dungeon run before',
    // Depositing is blocked so carried Gold stays at risk for the whole run.
    blocks: Object.freeze(Object.keys(DOING)),
  }),
  'auto-hunt': Object.freeze({
    instruction: 'Stop Auto-Hunt before',
    blocks: Object.freeze(['hunt', 'adventure', 'dungeon', 'raid', 'hire', 'team', 'equip', 'party']),
  }),
});

export const ACTIVITY_LOCK_KINDS = Object.freeze(Object.keys(LOCKS));

export function activityBlocked(lockKind, activity) {
  if (!DOING[activity]) throw new Error(`Unknown activity: ${activity}`);
  return Boolean(lockKind && LOCKS[lockKind]?.blocks.includes(activity));
}

export function activityBlockedMessage(lockKind, activity) {
  return `${LOCKS[lockKind].instruction} ${DOING[activity]}.`;
}

export function assertActivityAllowed(lockKind, activity) {
  if (!activityBlocked(lockKind, activity)) return;
  const error = new Error(activityBlockedMessage(lockKind, activity));
  error.code = 'activity_locked';
  error.lock = lockKind;
  error.activity = activity;
  throw error;
}
