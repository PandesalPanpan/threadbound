# Hosting

Players open Threadbound from the menu in Threaded and arrive signed in.

- **Image:** CI publishes `ghcr.io/pandesalpanpan/threadbound:sha-<commit>` after every check passes on `main`.
- **Data:** one SQLite file at `/data/threadbound.sqlite`. Keep `/data` on a volume and run one container only. Saves do not wait for the disk one by one (SQLite WAL with `synchronous = NORMAL`): a crash or restart loses nothing, but a power cut can undo the last moments of play.
- **Sign-in:** Threaded shares the player's id, name, and picture. Honey purchases stay off until Threaded offers them (`THREADBOUND_HONEY=1`).
- **HTTPS:** production cookies are HTTPS-only, so the container must sit behind a proxy that sets `X-Forwarded-Proto`.
- **Installed app:** players can add the site to their home screen. After an update they may see the old page once. `/sw.js` must not be cached by the proxy. See [PHONE_FIRST_SPEED.md](PHONE_FIRST_SPEED.md).

| Variable | Value |
| --- | --- |
| `SESSION_SECRET` | long random text; changing it signs everyone out |
| `THREADED_BASE_URL` | address of Threaded |
| `THREADED_CLIENT_ID` | printed by `php artisan threadbound:connect` in Threaded |
| `THREADED_REDIRECT_URI` | `https://<this site>/oauth/callback` |

## Back up

```bash
docker exec <container> node -e "const {DatabaseSync,backup}=require('node:sqlite');backup(new DatabaseSync('/data/threadbound.sqlite'),'/data/backup.sqlite')"
docker cp <container>:/data/backup.sqlite ./threadbound-$(date +%F).sqlite
```

## Update or roll back

On the server, with `deploy/docker-compose.yml`, `deploy/update.sh`, and `.env` in one folder:

```bash
./update.sh sha-<commit>
```

It backs up the save file to `backups/`, switches version, and goes back to the old one if the new one is unhealthy. To roll back by hand, run it with the older commit. Going back keeps the save file as it is; if a new version changed it in a way the old one cannot read, restore the backup too.
