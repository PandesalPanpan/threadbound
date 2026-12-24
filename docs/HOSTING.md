# Hosting

Players open Threadbound from the menu in Threaded and arrive signed in.

- **Image:** CI publishes `ghcr.io/pandesalpanpan/threadbound:sha-<commit>` after every check passes on `main`.
- **Data:** one SQLite file at `/data/threadbound.sqlite`. Keep `/data` on a volume and run one container only.
- **Sign-in:** Threaded shares the player's id, name, and picture. Honey purchases stay off until Threaded offers them (`THREADBOUND_HONEY=1`).
- **HTTPS:** production cookies are HTTPS-only, so the container must sit behind a proxy that sets `X-Forwarded-Proto`.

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

Change the image tag to the wanted commit and redeploy. Back up first: new versions may change the database.
