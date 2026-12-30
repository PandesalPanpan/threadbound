const LAST_TILE = 7;
const swap = { players: 'enemies', enemies: 'players', victory: 'defeat', defeat: 'victory' };
const across = (value) => (Number.isFinite(Number(value)) ? LAST_TILE - Number(value) : value);

/**
 * The same fight seen from the other end of the board. The server tells a Duel once,
 * from the challenger's side. The other player gets their own team at the front, and
 * their own win or loss.
 */
export function fromOtherSide(replay) {
  if (!replay) return replay;
  const turn = (unit) => ({ ...unit, team: swap[unit.team] || unit.team, x: across(unit.x), y: across(unit.y), facing: -Number(unit.facing || 1) });
  return {
    ...replay,
    outcome: swap[replay.outcome] || replay.outcome,
    combatants: [...(replay.combatants || [])].map(turn),
    finalCombatants: [...(replay.finalCombatants || [])].map(turn),
    events: (replay.events || []).map((event) => (event.kind === 'move'
      ? { ...event, fromX: across(event.fromX), fromY: across(event.fromY), toX: across(event.toX), toY: across(event.toY) }
      : event)),
  };
}

const standingText = (standing, of) => (standing > 0 && of > 1 ? `${standing} of ${of} still standing` : '');

/** How a Duel ended, in the words of whoever is looking. */
export function duelWords(duel, viewerId) {
  const { playerId, opponentId, challengerName, opponentName, outcome, standing, teamSizes } = duel;
  const challengerWon = outcome === 'win';
  const detail = outcome === 'draw' ? '' : standingText(standing, teamSizes?.[challengerWon ? 0 : 1]);
  if (outcome === 'draw') return { title: 'Nobody won before time was up', detail };
  const [winner, loser, winnerId] = challengerWon ? [challengerName, opponentName, playerId] : [opponentName, challengerName, opponentId];
  if (viewerId === winnerId) return { title: `You beat ${loser}`, detail };
  if (viewerId === playerId || viewerId === opponentId) return { title: `${winner} beat you`, detail };
  return { title: `${winner} beat ${loser}`, detail };
}
