import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { groupCodexEntries, mechanicFacts, searchCodex } from '../frontend/src/shell/codex.js';
import { clearSnapshot, keepSnapshotFor, readSnapshot, writeSnapshot } from '../frontend/src/shell/snapshot.js';
import { AREA_CONTENT } from '../src/content/AreaContentCatalog.js';
import { isModernCharacterAssetId, resolveModernCharacterAssetId } from '../public/character-asset-policy.js';

function store() {
  const values = new Map();
  return { getItem: (key) => values.get(key) ?? null, setItem: (key, value) => values.set(key, value), removeItem: (key) => values.delete(key) };
}
const DAY = 24 * 60 * 60 * 1000;
const dashboard = { character: { id: 'hero' } };

test('the last screen comes back, keeps only recent chat, and grows too old to show', () => {
  const storage = store();
  const entries = Array.from({ length: 30 }, (_, index) => ({ id: `entry-${index}` }));
  assert.equal(writeSnapshot({ dashboard, entries, areas: { currentAreaNumber: 1 } }, storage, 1000), true);
  const saved = readSnapshot(storage, 1000 + DAY);
  assert.equal(saved.dashboard.character.id, 'hero');
  assert.deepEqual(saved.entries.map((entry) => entry.id), entries.slice(-8).map((entry) => entry.id));
  assert.equal(readSnapshot(storage, 1000 + 4 * DAY), null);
  clearSnapshot(storage);
  assert.equal(readSnapshot(storage, 1000), null);
});

test('the last screen stays for the same player and goes when another signs in', () => {
  const storage = store();
  writeSnapshot({ dashboard }, storage);
  keepSnapshotFor('hero', storage);
  assert.equal(readSnapshot(storage).dashboard.character.id, 'hero');
  keepSnapshotFor('someone-else', storage);
  assert.equal(readSnapshot(storage), null);
});

test('a chat too long to keep is cut, and a broken or blocked store costs nothing', () => {
  const storage = store();
  const heavy = Array.from({ length: 8 }, (_, index) => ({ id: index, replay: 'x'.repeat(300_000) }));
  assert.equal(writeSnapshot({ dashboard, entries: heavy }, storage, 1), true);
  assert.equal(readSnapshot(storage, 2).entries.length, 2);
  assert.equal(readSnapshot({ getItem: () => '{broken' }), null);
  assert.equal(writeSnapshot({ dashboard }, { setItem: () => { throw new Error('full'); } }), false);
  assert.equal(writeSnapshot({ dashboard: {} }, storage), false);
});

test('the installed app never keeps commands or player data', async () => {
  const worker = await readFile(new URL('../public/sw.js', import.meta.url), 'utf8');
  assert.match(worker, /request\.method !== 'GET'\) return;/);
  assert.deepEqual([...new Set(worker.match(/'\/api\/[^']*'/g))], ['\'/api/visual-assets\'']);
});

test('the Codex names numbers for players and hides codes, blanks and duplicates', () => {
  assert.deepEqual(mechanicFacts({ hp: 13, attack: 3, retaliation: 2, dungeonId: 'x', gold: 2, dropChance: '18%' }), [
    { label: 'HP', value: '13' }, { label: 'Attack', value: '3' }, { label: 'Gold', value: '2' }, { label: 'Drop chance', value: '18%' },
  ]);
  assert.deepEqual(mechanicFacts({ attackBonus: 0, maxHpBonus: 8, critChanceBonus: 0.05, rarity: 'rare', effectCode: 'mind_edge' }), [
    { label: 'Max HP', value: '+8' }, { label: 'Crit', value: '+5%' }, { label: 'Rarity', value: 'Rare' },
  ]);
  const item = (id, title, rarity = 'rare', effectName = 'Mind Edge', attackBonus = 0) => ({ id, category: 'items', title, mechanics: { rarity, attackBonus, effectName, effectDescription: `${effectName} text` } });
  const grouped = groupCodexEntries([item('a', 'Helm'), item('b', 'Helm'), item('c', 'Helm', 'epic'), item('d', 'Helm', 'rare', 'Venom Edge'), item('e', 'Helm', 'rare', 'Mind Edge', 2), { id: 'wolf', category: 'enemies', title: 'Thread Wolf', foundIn: ['Bellbloom Meadows'] }]);
  assert.deepEqual(grouped.map((entry) => [entry.id, entry.copies]), [['a', 3], ['c', 1], ['e', 1], ['wolf', undefined]]);
  // Copies that differ only in their effect share a page, and the page names every effect.
  assert.deepEqual(grouped[0].effects.map((effect) => effect.name), ['Mind Edge', 'Venom Edge']);
  assert.deepEqual(searchCodex(grouped, { query: 'BELLBLOOM wolf' }).map((entry) => entry.id), ['wolf']);
  assert.deepEqual(searchCodex(grouped, { category: 'items' }).map((entry) => entry.id), ['a', 'c', 'e']);
});

test('every Area enemy names current art, and retired slime art still becomes a slime', () => {
  for (const area of AREA_CONTENT) {
    for (const enemy of [...area.huntEncounters, ...area.adventureEncounters]) assert.ok(isModernCharacterAssetId(enemy.visualAssetId, 'mob'), `${enemy.id} uses ${enemy.visualAssetId}`);
  }
  assert.equal(resolveModernCharacterAssetId({ id: 'x', visualAssetId: 'mob.green-slime.v1' }), 'mob.marsh-blob.v1');
});
