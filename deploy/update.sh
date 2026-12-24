#!/usr/bin/env bash
# Run on the server: ./update.sh sha-<commit>
# Backs up the save file, switches version, and goes back if the new one is unhealthy.
set -u; umask 077; cd "$(dirname "$0")"
NEW=${1:?usage: update.sh sha-<commit>}; C=threadbound-threadbound-1
OLD=$(sed -n 's/^THREADBOUND_TAG=//p' .env)
fail(){ echo "ABORT (nothing changed): $1"; echo FINISHED; exit 1; }
[ -n "$OLD" ] || fail "no current version in .env"
[ "$OLD" != "$NEW" ] || fail "$NEW is already running"
docker pull -q "ghcr.io/pandesalpanpan/threadbound:$NEW" || fail "image not found"
B=backups/$(date +%F-%H%M%S)-$OLD.sqlite; mkdir -p backups
docker exec $C node -e "const {DatabaseSync,backup}=require('node:sqlite');backup(new DatabaseSync('/data/threadbound.sqlite'),'/data/backup.sqlite').then(()=>{const r=new DatabaseSync('/data/backup.sqlite').prepare('pragma integrity_check').get().integrity_check;console.log('backup',r);process.exit(r==='ok'?0:1)})" 2>/dev/null || fail "backup failed"
docker cp -q $C:/data/backup.sqlite "$B" && [ -s "$B" ] || fail "could not copy the backup"
echo "backup $PWD/$B"
switch(){ sed -i "s/^THREADBOUND_TAG=.*/THREADBOUND_TAG=$1/" .env; docker compose up -d 2>&1 | tail -1; }
healthy(){ for _ in $(seq 40); do [ "$(docker inspect -f '{{.Config.Image}} {{.State.Health.Status}}' $C 2>/dev/null)" = "ghcr.io/pandesalpanpan/threadbound:$1 healthy" ] && return 0; sleep 3; done; return 1; }
switch "$NEW"
if healthy "$NEW"; then echo "RUNNING $NEW"; else docker logs --tail 30 $C 2>&1 | cut -c1-200; echo "ROLLING BACK to $OLD"; switch "$OLD"; healthy "$OLD" && echo "RUNNING $OLD"; fi
echo FINISHED
