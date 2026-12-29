import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { getCodex, getVisualAssets } from './api/client.js';
import { readCodex, writeCodex } from './shell/codexKept.js';
import { groupCodexEntries, mechanicFacts, searchCodex } from './shell/codex.js';
import { resolveShellAsset } from './shell/presentation.js';
import './screens/theme.css';
import './codex.css';

const CATEGORIES = Object.freeze([
  { id: 'all', name: 'All' },
  { id: 'enemies', name: 'Enemies', done: 'beaten' },
  { id: 'bosses', name: 'Bosses', done: 'beaten' },
  { id: 'items', name: 'Equipment' },
  { id: 'achievements', name: 'Achievements', done: 'unlocked' },
  { id: 'lore', name: 'Lore' },
  { id: 'history', name: 'History' },
]);
const PORTRAITS = new Set(['enemies', 'bosses', 'items']);
const PAGE = 48;
const PREVIEW = 6;
const keyOf = (entry) => `${entry.category}/${entry.id}`;

function readHash() {
  const [category, ...rest] = window.location.hash.replace(/^#/, '').split('/');
  const id = decodeURIComponent(rest.join('/'));
  return id && CATEGORIES.some((entry) => entry.id === category && category !== 'all') ? `${category}/${id}` : null;
}

function useWide() {
  const query = useMemo(() => window.matchMedia('(min-width: 900px)'), []);
  const [wide, setWide] = useState(query.matches);
  useEffect(() => {
    const change = () => setWide(query.matches);
    query.addEventListener('change', change);
    return () => query.removeEventListener('change', change);
  }, [query]);
  return wide;
}

const isUnmet = (entry) => (entry.category === 'enemies' || entry.category === 'bosses') && !entry.defeated;

/** Two items can share a name, so the list tells them apart by what they give. */
const itemNumbers = (entry) => mechanicFacts(entry.mechanics).filter(({ value }) => value.startsWith('+')).map(({ label, value }) => `${value} ${label}`).join(', ');

function tag(entry) {
  if (entry.category === 'enemies' || entry.category === 'bosses') return entry.defeated ? `Beaten ×${entry.defeated}${entry.rareDefeated ? `, ${entry.rareDefeated} golden` : ''}` : 'Not beaten yet';
  if (entry.category === 'items') return entry.copies > 1 ? `Found ×${entry.copies}` : 'Found once';
  if (entry.category === 'achievements') return entry.unlocked ? 'Unlocked' : 'Locked';
  return null;
}

function Art({ entry, assets, detail = false }) {
  const asset = entry.category === 'items' ? resolveShellAsset(entry, assets, ['item', 'icon'])
    : entry.visualAssetId ? assets.find((candidate) => candidate.id === entry.visualAssetId)
      : entry.category === 'achievements' ? assets.find((candidate) => candidate.id === (entry.unlocked ? 'icon.level-up.v1' : 'icon.locked.v1'))
        : assets.find((candidate) => candidate.id === (entry.category === 'lore' ? 'icon.quest-scroll.v1' : 'icon.map.v1'));
  return <span className={`codex-art is-${entry.category}${entry.category === 'items' ? ` is-${entry.mechanics?.rarity || 'common'}` : ''}${isUnmet(entry) ? ' is-unmet' : ''}`}>
    {asset ? <img src={asset.src} alt={detail ? `${entry.title} artwork` : ''} loading="lazy" decoding="async" draggable="false" data-testid={detail ? 'codex-detail-art' : 'codex-entry-art'} data-visual-asset-id={asset.id} /> : null}
  </span>;
}

function Entry({ entry, assets, open, onOpen }) {
  const portrait = PORTRAITS.has(entry.category);
  return <button type="button" className={portrait ? 'codex-tile' : 'codex-row'} aria-current={open || undefined} onClick={() => onOpen(entry)} data-testid="codex-entry" data-entry-id={entry.id}>
    <Art entry={entry} assets={assets} />
    <span><strong>{entry.title}</strong><small>{portrait ? (entry.category === 'items' && itemNumbers(entry)) || tag(entry) : entry.summary || entry.body}</small></span>
  </button>;
}

function Entries({ entries, assets, openKey, onOpen }) {
  const [shown, setShown] = useState(PAGE);
  const portraits = entries.filter((entry) => PORTRAITS.has(entry.category)).slice(0, shown);
  const rows = entries.filter((entry) => !PORTRAITS.has(entry.category)).slice(0, Math.max(0, shown - portraits.length));
  const list = (group) => group.map((entry) => <Entry key={keyOf(entry)} entry={entry} assets={assets} open={keyOf(entry) === openKey} onOpen={onOpen} />);
  return <>
    {portraits.length ? <div className="codex-tiles">{list(portraits)}</div> : null}
    {rows.length ? <div className="codex-rows">{list(rows)}</div> : null}
    {entries.length > shown ? <button type="button" className="codex-more" onClick={() => setShown((count) => count + PAGE)}>Show more · {entries.length - shown} left</button> : null}
  </>;
}

function Progress({ progress, onPick }) {
  const goals = CATEGORIES.filter((category) => category.done && progress?.[category.id]?.total);
  if (!goals.length) return null;
  return <div className="codex-goals">{goals.map(({ id, name, done }) => {
    const { found, total } = progress[id];
    return <button key={id} type="button" onClick={() => onPick(id)} data-testid={`codex-goal-${id}`}>
      <span>{name}</span><strong>{found}<small> of {total}</small></strong>
      <i role="img" aria-label={`${found} of ${total} ${done}`}><b style={{ transform: `scaleX(${found / total})` }} /></i>
    </button>;
  })}</div>;
}

function Detail({ entry, assets, onBack }) {
  const facts = mechanicFacts(entry.mechanics);
  const status = tag(entry);
  const when = entry.unlockedAt || entry.discoveredAt || entry.createdAt;
  const date = when ? new Date(String(when).replace(' ', 'T').replace(/(?<!Z)$/, 'Z').replace('ZZ', 'Z')) : null;
  return <article className="codex-detail" data-testid="codex-detail" data-category={entry.category} data-entry-id={entry.id}>
    <button type="button" className="codex-back" onClick={onBack} data-testid="codex-back">‹ Codex</button>
    <Art entry={entry} assets={assets} detail />
    <header><h2 data-testid="codex-detail-title">{entry.title}</h2>{status ? <span className={`codex-status-tag${entry.defeated || entry.unlocked ? ' is-done' : ''}`} data-testid="codex-detail-status">{status}</span> : null}</header>
    {entry.effects?.length ? null : <p data-testid="codex-detail-body">{entry.body || entry.summary}</p>}
    {facts.length ? <dl data-testid="codex-mechanics">{facts.map(({ label, value }) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl> : null}
    {entry.effects?.length ? <section data-testid="codex-effects"><h3>{entry.effects.length > 1 ? 'Comes with one of' : 'Effect'}</h3>{entry.effects.map((effect) => <p key={effect.name}><strong>{effect.name}.</strong> {effect.description}</p>)}</section> : null}
    {entry.foundIn?.length ? <section><h3>Found in</h3><p>{entry.foundIn.join(', ')}</p></section> : null}
    {date && !Number.isNaN(date.valueOf()) ? <p className="codex-date">{date.toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric' })}</p> : null}
  </article>;
}

/**
 * The Codex loads once and then answers every tap, filter and search from the
 * phone. On a small screen a page opens over the list, and Back closes it.
 */
export function CodexApp() {
  const [openKey, setOpenKey] = useState(readHash);
  const [category, setCategory] = useState('all');
  const [query, setQuery] = useState('');
  const [result, setResult] = useState(readCodex);
  const [assets, setAssets] = useState([]);
  const [error, setError] = useState('');
  const wide = useWide();
  const pushed = useRef(false);

  useEffect(() => {
    let cancelled = false;
    getVisualAssets().then((payload) => { if (!cancelled) setAssets(payload.assets || []); }).catch(() => {});
    const load = () => getCodex().then((payload) => { if (!cancelled) { setResult(payload); setError(''); writeCodex(payload); } }).catch((caught) => {
      if (cancelled) return;
      if (caught.status === 401) { window.location.replace('/'); return; }
      setError('The Codex did not answer. Trying again…');
      window.setTimeout(load, 3000);
    });
    load();
    const moved = () => { pushed.current = false; setOpenKey(readHash()); };
    window.addEventListener('popstate', moved);
    return () => { cancelled = true; window.removeEventListener('popstate', moved); };
  }, []);

  const everything = useMemo(() => groupCodexEntries(result?.entries || []), [result]);
  const matches = useMemo(() => searchCodex(everything, { category, query }), [everything, category, query]);
  const chosen = everything.find((entry) => keyOf(entry) === openKey || (entry.ids || []).some((id) => `${entry.category}/${id}` === openKey)) || null;
  const shown = chosen || (wide ? matches[0] || null : null);

  const open = useCallback((entry) => {
    const hash = `#${entry.category}/${encodeURIComponent(entry.id)}`;
    if (window.location.hash === hash) return;
    // One step of history however many pages are read, so Back always returns to the list.
    if (pushed.current || window.location.hash) window.history.replaceState(null, '', hash);
    else { window.history.pushState(null, '', hash); pushed.current = true; }
    setOpenKey(keyOf(entry));
  }, []);
  const close = useCallback(() => {
    if (pushed.current) { window.history.back(); return; }
    window.history.replaceState(null, '', window.location.pathname);
    setOpenKey(null);
  }, []);
  const pick = (next) => { setCategory(next); setQuery(''); if (wide && chosen) close(); window.scrollTo(0, 0); };

  const searching = Boolean(query.trim());
  const status = error || (!result ? 'Loading…' : searching ? `${matches.length} found` : '');
  return <div className={`codex${chosen && !wide ? ' is-reading' : ''}`}>
    <header className="codex-top">
      <nav aria-label="Threadbound"><a data-testid="nav-game" href="/game">‹ Play</a><h1>Codex</h1></nav>
      <input type="search" value={query} onChange={(event) => setQuery(event.target.value)} aria-label="Search the Codex" placeholder="Search" enterKeyHint="search" data-testid="codex-search" />
      <div className="codex-chips" role="group" aria-label="Codex categories">{CATEGORIES.map(({ id, name }) => <button key={id} type="button" aria-pressed={category === id} data-testid={`codex-tab-${id}`} onClick={() => pick(id)}>{name}</button>)}</div>
    </header>
    <main className="codex-body">
      <div className="codex-list" aria-label="Codex entries">
        <p className="codex-status" data-testid="codex-status" role="status">{status}</p>
        {category === 'all' && !searching ? <>
          <Progress progress={result?.progress} onPick={pick} />
          {CATEGORIES.slice(1).map(({ id, name }) => {
            const group = matches.filter((entry) => entry.category === id);
            return group.length ? <section key={id} className="codex-group"><header><h2>{name}</h2>{group.length > PREVIEW ? <button type="button" onClick={() => pick(id)} data-testid={`codex-all-${id}`}>All {group.length}</button> : null}</header><Entries entries={group.slice(0, PREVIEW)} assets={assets} openKey={shown && keyOf(shown)} onOpen={open} /></section> : null;
          })}
        </> : <Entries key={`${category}:${query}`} entries={matches} assets={assets} openKey={shown && keyOf(shown)} onOpen={open} />}
        {result && !matches.length ? <p className="codex-empty" data-testid="codex-empty">Nothing matches “{query}”.</p> : null}
      </div>
      {shown ? <Detail key={keyOf(shown)} entry={shown} assets={assets} onBack={close} /> : null}
    </main>
  </div>;
}
