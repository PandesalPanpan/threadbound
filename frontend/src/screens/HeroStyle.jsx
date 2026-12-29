import { useEffect, useMemo, useState } from 'react';
import { api } from '../api/client.js';
import { Glyph } from '../components/common/Glyph.jsx';
import { usePlay } from './playContext.js';
import { useRemoteView } from './useRemoteView.js';
import { Button, Failure, Figure, Icon, Loading, Meter, Sheet } from './ui.jsx';
import './hero-style.css';

const getHero = () => api('/api/hero');
const asIs = (payload) => payload;

/** Every look and title with its goal. Asked for when the Profile opens, and nowhere else. */
export const useHeroStyle = () => useRemoteView({ name: 'hero', load: getHero, read: asIs });

const Waiting = ({ style, subject }) => (style.status === 'failed' ? <Failure error={style.error} subject={subject} onRetry={style.reload} /> : <Loading label={`Getting ${subject.toLowerCase()}`} />);

export function LookSheet({ open, style, onClose }) {
  const { shell } = usePlay();
  const worn = shell.dashboard.character.visualAssetId;
  return <Sheet open={open} title="Your look" onClose={onClose} testId="look-sheet">{style.data ? <ul className="hero-looks">{style.data.looks.map((look) => {
    const chosen = look.visualAssetId === worn;
    return <li key={look.id}><button type="button" aria-pressed={chosen} disabled={!look.unlocked} data-testid={`look-${look.id}`} onClick={() => { if (!chosen) void shell.quick.look(look); }}>
      <Figure entity={{ visualAssetId: look.visualAssetId }} size={92} base={false} />
      <strong>{look.name}</strong>
      {look.unlocked ? null : <small>{look.goal.text}<b>{look.goal.current}/{look.goal.target}</b></small>}
      {chosen ? <Glyph name="check" /> : null}
    </button></li>;
  })}</ul> : <Waiting style={style} subject="Looks" />}</Sheet>;
}

export function TitleSheet({ open, style, onClose }) {
  return <Sheet open={open} title="Your titles" onClose={onClose} testId="title-sheet">{style.data ? <Titles style={style} /> : <Waiting style={style} subject="Titles" />}</Sheet>;
}

function Titles({ style }) {
  const { shell } = usePlay();
  const { title: worn } = shell.dashboard.character;
  const { titles } = style.data;
  // What was new when the list opened stays marked until it closes.
  const [fresh] = useState(() => new Set(style.data.titleNews.map((title) => title.id)));
  useEffect(() => {
    if (!fresh.size) return;
    shell.forgetTitles();
    style.set({ ...style.data, titleNews: [] });
  }, [fresh]);
  const listed = useMemo(() => [...titles].sort((left, right) => fresh.has(right.id) - fresh.has(left.id) || right.earned - left.earned), [titles, fresh]);
  return <ul className="play-list hero-titles">{listed.map((title) => <li key={title.id} data-testid={`title-${title.id}`}>
    <div><strong>{title.name}{fresh.has(title.id) ? <em>New</em> : null}</strong><small>{title.goal.text}</small></div>
    {title.earned ? title.name === worn
      ? <Button onClick={() => shell.quick.title(null)} testId={`title-off-${title.id}`}>Take off</Button>
      : <Button tone="primary" onClick={() => shell.quick.title(title)} testId={`title-wear-${title.id}`}>Wear</Button>
      : <div className="hero-titles__far"><small>{title.goal.current}/{title.goal.target}</small><Meter value={title.goal.current} max={title.goal.target} tone="gold" /></div>}
  </li>)}</ul>;
}

const SHOWN_MS = 12_000;
const LOOK_MS = 600;
const fightPlaying = () => Boolean(document.querySelector('.play-home:not([hidden]) .stream-entry[data-own] .theater.is-playing'));

/** Waits for the player's own fight in chat to end, so a title never gives the result away. */
function useFightOver() {
  const [over, setOver] = useState(false);
  useEffect(() => {
    if (over) return undefined;
    const timer = window.setInterval(() => { if (!fightPlaying()) setOver(true); }, LOOK_MS);
    return () => window.clearInterval(timer);
  }, [over]);
  return over;
}

/** A new title, told once, where nothing else is going on. The Profile marks new titles itself. */
export function TitleNote() {
  const { shell, route } = usePlay();
  const { titleNews = [], duels, activeRun } = shell.dashboard || {};
  const taken = shell.hunting || activeRun || duels?.received?.length || duels?.fought?.length;
  if (!titleNews.length || taken || ['fight', 'dungeon', 'auto-hunt', 'profile'].includes(route.view)) return null;
  return <Note key={titleNews.map((title) => title.id).join()} titles={titleNews} />;
}

function Note({ titles }) {
  const { shell, navigate } = usePlay();
  const over = useFightOver();
  useEffect(() => {
    if (!over) return undefined;
    const timer = window.setTimeout(() => { if (!document.hidden) shell.forgetTitles(); }, SHOWN_MS);
    return () => window.clearTimeout(timer);
  }, [over]);
  if (!over) return null;
  const [title] = titles;
  const many = titles.length > 1;
  return <section className="title-note" role="status" data-testid="title-note">
    <Icon id="icon.level-up.v1" size={40} />
    <p>{many ? `${titles.length} new titles` : 'New title'}<strong>{many ? titles.map((entry) => entry.name).join(', ') : title.name}</strong></p>
    <Button onClick={shell.forgetTitles} testId="title-note-ok">OK</Button>
    {many ? <Button tone="primary" onClick={() => navigate('profile')} testId="title-note-see">See them</Button> : <Button tone="primary" onClick={() => shell.quick.title(title)} testId="title-note-wear">Wear it</Button>}
  </section>;
}
