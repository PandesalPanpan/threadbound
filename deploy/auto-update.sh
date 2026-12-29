#!/usr/bin/env bash
# Run on the server, beside update.sh:
#   ./auto-update.sh on      check every 2 minutes and install each new version
#   ./auto-update.sh off     stop checking
#   ./auto-update.sh status  what is running, and what happened last
#
# The server asks for the newest version itself, so no key or password ever leaves it.
# CI moves the "main" image only after every test passes. update.sh backs up the save
# file and goes back to the old version if the new one is unhealthy.
set -u; umask 077; cd "$(dirname "$0")"
export PATH="$PATH:/usr/local/bin:/usr/bin:/bin"
IMAGE=ghcr.io/pandesalpanpan/threadbound; ME="$PWD/auto-update.sh"; LOG=auto-update.log; FAILED=.auto-update-failed
running(){ sed -n 's/^THREADBOUND_TAG=//p' .env; }
say(){ echo "$(date '+%F %T') $1" >> "$LOG"; }

check(){
  exec 9> .auto-update.lock; flock -n 9 || exit 0
  docker pull -q "$IMAGE:main" > /dev/null 2>&1 || exit 0
  commit=$(docker inspect -f '{{index .Config.Labels "org.opencontainers.image.revision"}}' "$IMAGE:main" 2>/dev/null)
  [[ $commit =~ ^[0-9a-f]{40}$ ]] || exit 0
  new="sha-$commit"; old=$(running)
  [ "$new" = "$old" ] && exit 0
  # A version that was unhealthy once is left alone until a newer one exists.
  [ "$new" = "$(cat "$FAILED" 2>/dev/null)" ] && exit 0
  say "installing $new over $old"
  out=$(./update.sh "$new" 2>&1); echo "$out" >> "$LOG"
  if [ "$(running)" = "$new" ]; then
    rm -f "$FAILED"; say "running $new"
    # Keep this version and the one before it. Older ones only fill the disk.
    docker images --format '{{.Tag}}' "$IMAGE" | grep '^sha-' | grep -vxF -e "$new" -e "$old" | while read -r tag; do docker rmi "$IMAGE:$tag" > /dev/null 2>&1; done
  elif [[ $out == *"ROLLING BACK"* ]]; then
    echo "$new" > "$FAILED"; say "$new was unhealthy, still running $old"
  fi
  tail -n 500 "$LOG" > "$LOG.tmp" && mv "$LOG.tmp" "$LOG"
}
# Reads the whole schedule before writing it, so other jobs on this server are never lost.
schedule(){
  local others; others=$(crontab -l 2>/dev/null | grep -vF "$ME")
  printf '%s' "${others:+$others$'\n'}${1:+$1$'\n'}" | crontab -
}

case "${1:-}" in
  on)
    [ -x update.sh ] && [ -n "$(running)" ] || { echo "Put this file in the folder with update.sh and .env."; exit 1; }
    for tool in crontab flock docker; do command -v "$tool" > /dev/null || { echo "$tool is not installed."; exit 1; }; done
    schedule "*/2 * * * * \"$ME\" check"; echo "ON. Running $(running). New versions install within about 2 minutes. Log: $PWD/$LOG";;
  off) schedule; echo "OFF. Running $(running).";;
  status)
    if crontab -l 2>/dev/null | grep -qF "$ME"; then echo "ON. Running $(running)."; else echo "OFF. Running $(running)."; fi
    [ -f "$FAILED" ] && echo "Skipped, was unhealthy: $(cat "$FAILED")"; tail -n 5 "$LOG" 2>/dev/null; true;;
  check) check;;
  *) sed -n '2,5p' "$0"; exit 1;;
esac
