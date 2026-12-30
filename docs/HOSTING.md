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

## See who comes back

The game notes which days each player opened it, once a day and with no other detail. To read it, run this where Docker runs the game:

```bash
docker exec threadbound node scripts/show-visits.mjs
```

It prints how many players came back the next day and within a week, then one line for each player. It only reads. With few players, a percentage says little: ask the ones who stopped.

## Automatic updates

Run once on the server, in the folder that holds `update.sh` and `.env`:

```bash
curl -fsSO https://raw.githubusercontent.com/PandesalPanpan/threadbound/main/deploy/auto-update.sh
chmod +x auto-update.sh && ./auto-update.sh on
```

- Every 2 minutes the server looks for a newer `main` image. CI moves that image only after every check passes.
- `https://<your address>/health` shows the running version as the commit it was built from.
- A new version installs through `update.sh`, so the save file is backed up first and an unhealthy version is rolled back. It is not tried again until a newer version exists.
- Nothing outside the server gets a login to it: no key is stored in GitHub.
- `./auto-update.sh status` shows what is running and what happened last. `./auto-update.sh off` stops it.
- To stay on an older version, turn it off first. Otherwise the newest one comes back within 2 minutes.
