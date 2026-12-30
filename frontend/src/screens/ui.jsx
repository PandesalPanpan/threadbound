import { MovingSheet, useMoves } from './moves.jsx';
import { useEffect, useRef, useState } from 'react';
import { resolveShellAsset } from '../shell/presentation.js';
import { Glyph } from '../components/common/Glyph.jsx';
import { usePending } from '../components/common/usePending.js';
import { useAssets, useOwnHero, usePlay } from './playContext.js';
import { explainFailure } from '../api/play.js';

export function Icon({ id, size = 28, className = '' }) {
  const asset = useAssets().find((candidate) => candidate.id === id);
  return asset ? <img className={`play-icon ${className}`} src={asset.src} alt="" width={size} height={size} data-visual-asset-id={asset.id} /> : <span className={`play-icon ${className}`} style={{ width: size, height: size }} aria-hidden="true" />;
}

export function ItemArt({ item, size = 48 }) {
  const asset = resolveShellAsset(item, useAssets(), ['item', 'icon']);
  return <span className={`play-item-art is-${item?.rarity || 'common'}`} style={{ width: size, height: size }}>{asset ? <img src={asset.src} alt="" data-visual-asset-id={asset.id} /> : null}</span>;
}

export function characterAsset(entity, assets, side = 'ally') {
  const kinds = side === 'foe' ? (entity?.isBoss || String(entity?.visualAssetId || '').startsWith('boss.') ? ['boss', 'mob'] : ['mob', 'boss', 'character']) : ['character', 'npc'];
  return resolveShellAsset(entity, assets, kinds);
}

/**
 * A cut-out figure on its team base, the same piece used in battle. With `move`
 * it stands, walks or strikes; in long lists it stays a still picture.
 */
export function Figure({ entity, side = 'ally', size = 96, base = true, flip = false, move = null }) {
  const hero = useOwnHero();
  // Your own Hero looks the way you chose, also in a view that was asked for before that.
  const asset = characterAsset(hero.id && entity?.id === hero.id ? hero : entity, useAssets(), side);
  const tall = !asset || asset.width >= 200;
  const sheet = useMoves(move ? asset?.moves : null);
  return <span className={`play-figure is-${side}${sheet ? ' is-moving' : ''}${tall ? '' : ' is-pixel'}${flip ? ' is-flipped' : ''}`} style={{ '--figure': `${size}px` }}>
    {base ? <i /> : null}{asset ? <img src={asset.src} alt="" data-visual-asset-id={asset.id} draggable="false" /> : null}{sheet ? <MovingSheet src={sheet} move={move} /> : null}
  </span>;
}

/** `lost` draws what was just taken as a paler stretch after the bar. A rise in `value` floats up as a gain. */
export function Meter({ value, max, tone = 'hp', label, lost = 0 }) {
  const top = Math.max(1, Number(max || 1));
  const ratio = Math.max(0, Math.min(1, Number(value || 0) / top));
  const before = Math.max(ratio, Math.min(1, (Number(value || 0) + Number(lost || 0)) / top));
  const gain = useGain(tone === 'hp' ? Number(value || 0) : 0);
  return <span className="play-meter-wrap"><span className={`play-meter is-${tone}${tone === 'hp' && ratio < 0.35 ? ' is-low' : ''}`} role="img" aria-label={label || `${value} of ${max}`}>{lost ? <em style={{ transform: `scaleX(${before})` }} /> : null}<i style={{ transform: `scaleX(${ratio})` }} /></span>{gain ? <b key={gain.id} className="play-gain" aria-hidden="true">+{gain.amount}</b> : null}</span>;
}

/** The latest rise in a number, for a short floating "+8". Cleared so it never replays on a later render. */
export function useGain(value) {
  const last = useRef(value);
  const [gain, setGain] = useState(null);
  useEffect(() => {
    const amount = value - last.current;
    last.current = value;
    if (!(amount > 0)) return undefined;
    setGain({ id: performance.now(), amount });
    const timer = window.setTimeout(() => setGain(null), 900);
    return () => window.clearTimeout(timer);
  }, [value]);
  return gain;
}

export function Button({ tone = 'plain', wide = false, children, testId, onClick, ...props }) {
  const [pending, run] = usePending(onClick);
  return <button type="button" className={`play-button is-${tone}${wide ? ' is-wide' : ''}${pending ? ' is-pending' : ''}`} data-testid={testId} aria-busy={pending || undefined} onClick={run} {...props}>{children}</button>;
}

export function ScreenHead({ title, copy, onBack, backLabel = 'Back', children }) {
  return <header className="play-head">
    {onBack ? <button type="button" className="play-back" onClick={onBack} aria-label={backLabel}><Glyph name="back" /></button> : null}
    <div><h1>{title}</h1>{copy ? <p>{copy}</p> : null}</div>
    {children ? <div className="play-head__aside">{children}</div> : null}
  </header>;
}

export function Gold({ amount, label = 'Gold' }) {
  return <span className="play-gold"><Icon id="icon.gold.v1" size={22} /><b>{Number(amount || 0)}</b><span className="sr-only"> {label}</span></span>;
}

export function Notice({ tone = 'info', children, onClose, testId }) {
  return <div className={`play-notice is-${tone}`} role={tone === 'bad' ? 'alert' : 'status'} data-testid={testId}><p>{children}</p>{onClose ? <button type="button" onClick={onClose} aria-label="Dismiss"><Glyph name="close" /></button> : null}</div>;
}

export function Loading({ label }) {
  return <div className="play-loading" role="status"><span className="tb-spinner" aria-hidden="true" /><span>{label}…</span></div>;
}

export function Failure({ error, subject, onRetry, children }) {
  const { title, copy, retry } = explainFailure(error, subject);
  return <section className="play-failure" data-testid="play-failure"><h2>{title}</h2><p>{copy}</p><div className="play-actions">{retry && onRetry ? <Button tone="primary" onClick={onRetry}>Try again</Button> : null}{children}</div></section>;
}

/** An in-app sheet. The native dialog element gives focus trapping and Escape. It covers the screen, so what went wrong is said inside it. */
export function Sheet({ open, title, onClose, children, testId, error = null, onClearError = null }) {
  const { shell } = usePlay();
  const problem = error || shell?.error;
  const ref = useRef(null);
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);
  if (!open) return null;
  return <dialog ref={ref} className="play-sheet" aria-label={title} data-testid={testId} onCancel={(event) => { event.preventDefault(); onClose(); }} onClick={(event) => { if (event.target === ref.current) onClose(); }}>
    <div className="play-sheet__body"><header><h2>{title}</h2><button type="button" className="play-back" onClick={onClose} aria-label="Close"><Glyph name="close" /></button></header>{problem ? <Notice tone="bad" onClose={error ? onClearError : shell.clearError} testId="sheet-error">{problem}</Notice> : null}{children}</div>
  </dialog>;
}

export function Confirm({ open, title, children, confirmLabel, cancelLabel = 'Keep things as they are', tone = 'danger', busy, onConfirm, onClose, testId }) {
  return <Sheet open={open} title={title} onClose={onClose} testId={testId}><div className="play-prose">{children}</div><div className="play-actions is-stacked"><Button tone={tone} wide disabled={busy} onClick={onConfirm}>{confirmLabel}</Button><Button wide onClick={onClose}>{cancelLabel}</Button></div></Sheet>;
}

/** One candle for each fighter. It goes out when they die. */
export function Candle({ lit = true, low = false, size = 40 }) {
  return <svg className={`play-candle${lit ? ' is-lit' : ''}${low ? ' is-low' : ''}`} viewBox="0 0 40 64" width={size * 0.625} height={size} aria-hidden="true" focusable="false">
    <path d="M8 60h24l-3-6H11z" fill="#6b5a4e" stroke="#120c0e" strokeWidth="3" strokeLinejoin="round" />
    <path d={low ? 'M13 54V42c3 2 5-2 7 1s5-2 7 0v11z' : 'M13 54V30c3 3 5-2 7 1s5-3 7 0v23z'} fill="#e9dcc0" stroke="#120c0e" strokeWidth="3" strokeLinejoin="round" />
    <path d={low ? 'M20 42v-6' : 'M20 30v-6'} stroke="#120c0e" strokeWidth="3" strokeLinecap="round" />
    {lit ? <path className="flame" d={low ? 'M20 18c6 7 6 15 0 18-6-3-6-11 0-18z' : 'M20 4c7 8 7 17 0 21-7-4-7-13 0-21z'} fill="#f0a441" stroke="#120c0e" strokeWidth="2.5" strokeLinejoin="round" />
      : <path className="smoke" d="M20 21c-7-5 6-8 0-16" fill="none" stroke="#8d8390" strokeWidth="2.5" strokeLinecap="round" />}
  </svg>;
}

export function StatList({ stats }) {
  return <dl className="play-stats">{stats.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>;
}

export function Comparison({ rows }) {
  if (!rows.length) return <p className="play-muted">No stat bonuses.</p>;
  return <ul className="play-compare">{rows.map((row) => <li key={row.label} className={`is-${row.tone}`}><span>{row.label}</span><b>{row.text}<span className="sr-only">{row.tone === 'up' ? ' better' : row.tone === 'down' ? ' worse' : ''}</span></b></li>)}</ul>;
}
