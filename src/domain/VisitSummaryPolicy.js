const DAY_MS = 86_400_000;
const later = (day, days) => new Date(Date.parse(`${day}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);

/**
 * How many players came back. "Next day" and "within a week" only count players
 * whose first visit is long enough ago to tell.
 */
export function summarizeVisits(visits, today) {
  const players = new Map();
  for (const { playerId, day } of visits) players.set(playerId, [...(players.get(playerId) || []), day]);
  const histories = [...players.values()].map((days) => days.sort());
  const share = (known, came) => ({ players: known.length, came: known.filter(came).length });
  return {
    players: histories.length,
    today: histories.filter((days) => days.includes(today)).length,
    lastSevenDays: histories.filter((days) => days.at(-1) > later(today, -7)).length,
    nextDay: share(histories.filter(([first]) => later(first, 1) < today), (days) => days.includes(later(days[0], 1))),
    withinWeek: share(histories.filter(([first]) => later(first, 7) < today), (days) => days.some((day) => day > days[0] && day <= later(days[0], 7))),
  };
}
