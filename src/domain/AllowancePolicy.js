/**
 * Lets someone do a few things at once and then one every `everyMs`. Takes one from an
 * allowance `{ left, at }`, or returns null when it is used up. No allowance yet is a full one.
 */
export function takeOne(allowance, now, { atOnce, everyMs }) {
  const left = allowance ? Math.min(atOnce, allowance.left + Math.max(0, now - allowance.at) / everyMs) : atOnce;
  return left < 1 ? null : { left: left - 1, at: now };
}
