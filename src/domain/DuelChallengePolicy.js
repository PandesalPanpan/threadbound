const HOUR = 3_600_000;

export const DUEL_CHALLENGE_RULES = Object.freeze({
  /** Long enough for a friend who plays in the evening. */
  opensForMs: 24 * HOUR,
  /** Challenges one player may have waiting for an answer. */
  mostSent: 5,
  /** Challenges that may wait for one player, so nobody comes back to a pile. */
  mostReceived: 10,
  /** After "Not now", the same player cannot ask again right away. */
  restAfterNoMs: 10 * 60_000,
});

export const expiresAt = (now) => new Date(now.getTime() + DUEL_CHALLENGE_RULES.opensForMs).toISOString();

/**
 * Why this challenge cannot be sent, as `{ code, message }`, or null when it can.
 * `sent` and `received` count what is still waiting. `refusedAt` is when this
 * opponent last said no to this challenger.
 */
export function challengeBlock({ challengerId, opponent, already, sent, received, refusedAt }, now) {
  const rules = DUEL_CHALLENGE_RULES;
  if (!opponent) return { code: 'duel_opponent_unavailable', message: 'That player is not here any more.' };
  if (opponent.id === challengerId) return { code: 'duel_self_target', message: 'You cannot Duel yourself.' };
  if (already) return { code: 'duel_already_asked', message: `You already asked ${opponent.name}. They have a day to answer.` };
  if (sent >= rules.mostSent) return { code: 'duel_too_many_sent', message: `${rules.mostSent} players still have to answer you. Take one back to ask someone else.` };
  if (received >= rules.mostReceived) return { code: 'duel_opponent_busy', message: `${opponent.name} has a lot of Duels waiting. Try again later.` };
  const rest = refusedAt ? Date.parse(refusedAt) + rules.restAfterNoMs - now.getTime() : 0;
  if (rest > 0) return { code: 'duel_refused_lately', message: `${opponent.name} said not now. Ask again in ${Math.ceil(rest / 60_000)} min.` };
  return null;
}
