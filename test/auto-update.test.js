import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { chmodSync, copyFileSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';

const OLD = `sha-${'a'.repeat(40)}`;
const NEW = `sha-${'b'.repeat(40)}`;

/** The real script beside a stand-in docker, crontab and update.sh. */
function server(t, { newest = NEW, healthy = true } = {}) {
  const folder = mkdtempSync(path.join(tmpdir(), 'threadbound-update-'));
  t.after(() => rmSync(folder, { recursive: true, force: true }));
  const file = (name) => path.join(folder, name);
  const program = (name, body) => { writeFileSync(file(name), `#!/usr/bin/env bash\n${body}\n`); chmodSync(file(name), 0o755); };
  copyFileSync(new URL('../deploy/auto-update.sh', import.meta.url), file('auto-update.sh'));
  chmodSync(file('auto-update.sh'), 0o755);
  writeFileSync(file('.env'), `SESSION_SECRET=keep-me\nTHREADBOUND_TAG=${OLD}\n`);
  program('docker', `echo "$@" >> "${file('docker.log')}"
case "$1" in inspect) echo "${newest.replace('sha-', '')}";; images) printf '%s\\n' main ${OLD} ${NEW} sha-ancient;; esac`);
  program('crontab', `if [ "$1" = -l ]; then cat "${file('cron')}" 2>/dev/null; else cat > "${file('cron')}"; fi`);
  program('update.sh', `echo "$1" >> "${file('updates')}"
${healthy ? `sed -i "s/^THREADBOUND_TAG=.*/THREADBOUND_TAG=$1/" "${file('.env')}"; echo "RUNNING $1"` : 'echo "ROLLING BACK to old"'}`);
  const read = (name) => (existsSync(file(name)) ? readFileSync(file(name), 'utf8') : '');
  const run = (command) => execFileSync(file('auto-update.sh'), [command], { encoding: 'utf8', env: { ...process.env, PATH: `${folder}:${process.env.PATH}` } });
  return { run, read, file };
}

test('a new version installs once, and only this game\'s old images are cleaned up', (t) => {
  const { run, read } = server(t);
  run('check');
  run('check');
  assert.equal(read('updates'), `${NEW}\n`);
  assert.match(read('.env'), new RegExp(`SESSION_SECRET=keep-me\nTHREADBOUND_TAG=${NEW}`));
  assert.deepEqual(read('docker.log').split('\n').filter((line) => line.startsWith('rmi')), ['rmi ghcr.io/pandesalpanpan/threadbound:sha-ancient']);
});

test('an unhealthy version is tried once and then left alone', (t) => {
  const { run, read } = server(t, { healthy: false });
  run('check');
  run('check');
  assert.equal(read('updates'), `${NEW}\n`);
  assert.match(read('.env'), new RegExp(`THREADBOUND_TAG=${OLD}`));
  assert.match(run('status'), new RegExp(`Skipped, was unhealthy: ${NEW}`));
});

test('the running version and an image without a commit change nothing', (t) => {
  for (const newest of [OLD, 'sha-', 'sha-not-a-commit']) {
    const { run, read } = server(t, { newest });
    run('check');
    assert.equal(read('updates'), '');
  }
});

test('on and off change only their own line in the schedule', (t) => {
  const { run, read, file } = server(t);
  writeFileSync(file('cron'), '0 3 * * * /home/me/other-backup.sh\n');
  assert.match(run('on'), /^ON\./);
  run('on');
  assert.equal(read('cron').split('\n').filter((line) => line.includes('auto-update.sh')).length, 1);
  assert.match(run('status'), /^ON\./);
  run('off');
  assert.equal(read('cron'), '0 3 * * * /home/me/other-backup.sh\n');
});
