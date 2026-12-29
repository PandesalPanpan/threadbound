import { config } from './config.js';
import { createApp } from './app.js';
import { installGamblingRoutes } from './gambling-routes.js';
import { installTeamRoutes } from './team-routes.js';
import { installDungeonRunRoutes } from './dungeon-run-routes.js';
import { installAutoHuntRoutes } from './auto-hunt-routes.js';
import { installStreetRoutes } from './street-routes.js';
import { SQLiteGameRepository } from './infrastructure/SQLiteGameRepository.js';
import { SQLiteCodexRepository } from './infrastructure/SQLiteCodexRepository.js';
import { SQLiteArcManifestRepository } from './infrastructure/SQLiteArcManifestRepository.js';
import { ThreadedGateway } from './threaded/ThreadedGateway.js';

const repository = new SQLiteGameRepository({ filename: config.databasePath });
const codexRepository = new SQLiteCodexRepository({ database: repository.db });
const manifestRepository = new SQLiteArcManifestRepository({ database: repository.db });
const threadedGateway = config.authMode === 'threaded' ? new ThreadedGateway(config.threaded) : null;
const app = createApp({ config, threadedGateway, repository, codexRepository, manifestRepository });
const gambling = installGamblingRoutes(app, { repository });
installTeamRoutes(app, { repository });
installDungeonRunRoutes(app, { repository });
const autoHunt = installAutoHuntRoutes(app, { repository });
installStreetRoutes(app, { repository });

// Finishes idle Blackjack hands for players who never come back.
function sweepIdleHands() {
  try { gambling.settleIdleHands(); } catch (error) { console.error('Blackjack auto-stand sweep failed:', error); }
}
sweepIdleHands();
const idleHandSweep = setInterval(sweepIdleHands, 15_000);

// Auto-Hunting teams fight here, also while their players are away.
function sweepAutoHunts() {
  try { autoHunt.advance(); } catch (error) { console.error('Auto-Hunt sweep failed:', error); }
}
const autoHuntSweep = setInterval(sweepAutoHunts, 5_000);

// The old boss leaves and the next one arrives on time, also when nobody is looking.
function turnRaid() {
  try { app.locals.raidService.turn(); } catch (error) { console.error('Raid boss sweep failed:', error); }
}
turnRaid();
const raidSweep = setInterval(turnRaid, 20_000);

const server = app.listen(config.port, config.host, () => {
  console.log(`Threadbound listening on http://${config.host}:${config.port} (${config.authMode} auth)`);
});
app.locals.realtimeHub.attachWebSocketServer(server);

function shutdown() {
  clearInterval(idleHandSweep);
  clearInterval(autoHuntSweep);
  clearInterval(raidSweep);
  app.locals.realtimeHub.close();
  server.close(() => {
    repository.close();
    process.exit(0);
  });
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
