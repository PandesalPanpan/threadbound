import { TeamService } from './application/TeamService.js';
import { commandRoutes } from './command-routes.js';

export function installTeamRoutes(app, { repository, teamService = new TeamService({ repository }) }) {
  const routes = commandRoutes(app);
  routes.get('/api/team', (playerId) => teamService.view(playerId));
  for (const command of ['hire', 'dismiss', 'equip', 'unequip', 'formation']) {
    routes.command(`/api/team/${command}`, 'TeamChanged', (playerId, body, key) => teamService[command](playerId, body, key));
  }
}
