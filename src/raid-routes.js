import { commandRoutes } from './command-routes.js';

/** The boss everyone fights together. See docs/RAID_BOSS.md. */
export function installRaidRoutes(app, { raids }) {
  const { get, command } = commandRoutes(app);
  get('/api/raid', (playerId) => {
    raids.turn();
    return { raid: raids.view(playerId) };
  });
  command('/api/raid/:id/attack', 'RaidAttacked', (playerId, _body, key, request) => raids.attack(playerId, request.params.id, key));
  command('/api/raid/:id/chest', 'RaidChestOpened', (playerId, _body, _key, request) => raids.open(playerId, request.params.id));
}
