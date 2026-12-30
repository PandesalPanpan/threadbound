// Shows whether players come back. Only reads.
//   node scripts/show-visits.mjs [database file]
import { DatabaseSync } from 'node:sqlite';
import { summarizeVisits } from '../src/domain/VisitSummaryPolicy.js';

const db = new DatabaseSync(process.argv[2] || process.env.THREADBOUND_DB_PATH || 'data/threadbound.sqlite', { readOnly: true });
const rows = db.prepare(`
  SELECT v.player_id AS playerId, p.display_name AS name, v.day, v.first_at AS firstAt, v.last_at AS lastAt
  FROM player_visits v JOIN players p ON p.id = v.player_id ORDER BY v.day, p.display_name
`).all();
const today = new Date().toISOString().slice(0, 10);
const summary = summarizeVisits(rows, today);
const part = ({ players, came }) => (players ? `${came} of ${players} (${Math.round((came / players) * 100)}%)` : 'too early to tell');
console.log(`Players seen: ${summary.players}. Today: ${summary.today}. In the last 7 days: ${summary.lastSevenDays}.`);
console.log(`Came back the next day: ${part(summary.nextDay)}`);
console.log(`Came back within a week: ${part(summary.withinWeek)}`);
const byPlayer = Map.groupBy(rows, (row) => row.playerId);
console.table([...byPlayer.values()].map((days) => ({ player: days[0].name, 'first day': days[0].day, 'last day': days.at(-1).day, 'days played': days.length })));
