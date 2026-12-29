import { useState } from 'react';
import { CoinBurst, buzz } from '../components/games/winEffects.jsx';
import { Glyph } from '../components/common/Glyph.jsx';
import { openPlayView } from './playRoute.js';
import { usePlay } from './playContext.js';
import { Button, Icon } from './ui.jsx';
import './daily-goals.css';

const PLACE = Object.freeze({
  hunts: 'home', monsters: 'home', 'dungeon-fights': 'dungeon', 'party-fights': 'dungeon', duel: { view: 'town', place: 'leaderboard' },
  talk: 'town', gear: 'bag', bank: { view: 'town', place: 'bank' },
});
const CHEST_ART = Object.freeze({ daily: 'icon.chest.v1', weekly: 'item.royal-treasure-chest.v1' });
const chestId = (chest) => `${chest.period}:${chest.kind}`;
const potions = (count) => `${count} Potion${count === 1 ? '' : 's'}`;

/** On the way to play: how the day is going, and gold when a chest is waiting. Gone once the day is done. */
export function GoalsChip({ daily }) {
  if (!daily || (daily.done && !daily.chests.length)) return null;
  const ready = daily.chests.length > 0;
  const met = daily.goals.filter((goal) => goal.complete).length;
  return <button type="button" className={`goals-chip${ready ? ' is-ready' : ''}`} onClick={() => openPlayView({ view: 'town', place: 'quests' })} aria-label={ready ? 'Open your chest' : `Daily goals, ${met} of ${daily.goals.length} done`} data-testid="goals-chip">
    <Icon id={ready ? 'icon.chest.v1' : 'icon.quest-scroll.v1'} size={ready ? 32 : 24} />{ready ? null : `${met}/${daily.goals.length}`}
  </button>;
}

/** Shakes from the tap until the server says what was inside. */
function Chest({ chest, contents, opening, onOpen, busy }) {
  return <div className={`goals-chest${opening ? ' is-shaking' : ''}${contents ? ' is-opening' : ''}`} data-testid={`goal-chest-${chest.kind}`} role={contents ? 'status' : undefined}>
    <Icon id={CHEST_ART[chest.kind]} size={56} />
    {contents ? <span><strong>+{contents.gold} Gold</strong><small>+{potions(contents.potions)}</small>{contents.item ? <small>{contents.item.name}, in your Bag</small> : null}</span>
      : <span><strong>{chest.name}</strong><small>{chest.gold} Gold, {potions(chest.potions)}{chest.equipment ? ', Equipment' : ''}</small></span>}
    {contents ? <CoinBurst size={chest.kind === 'weekly' ? 'huge' : 'big'} /> : <Button tone="primary" disabled={busy && !opening} onClick={onOpen}>{opening ? 'Opening' : 'Open'}</Button>}
  </div>;
}

export function DailyGoals() {
  const { shell, navigate } = usePlay();
  const daily = shell.dashboard.dailyGoals;
  // Chests opened on this visit stay, so their contents can be read.
  const [opened, setOpened] = useState([]);
  const [opening, setOpening] = useState(null);
  if (!daily) return null;
  const open = async (chest) => {
    if (opening) return;
    setOpening(chestId(chest));
    const reply = await shell.request('open chest', `/api/daily-goals/chests/${chest.kind}/${chest.period}/open`, { method: 'POST' });
    if (reply?.chest) { buzz('big'); setOpened((list) => [...list, reply.chest]); }
    setOpening(null);
  };
  const known = new Set(opened.map(chestId));
  const chests = [...opened, ...daily.chests.filter((chest) => !known.has(chestId(chest)))].sort((left, right) => chestId(left).localeCompare(chestId(right)));
  const { days, needed } = daily.week;
  return <section className="daily-goals" data-testid="daily-goals">
    <header><h2>{daily.done ? 'Done for today' : 'Today'}</h2>{daily.done ? null : <span className="daily-goals__reward"><Icon id="icon.chest.v1" size={26} />{daily.reward.gold} Gold, {potions(daily.reward.potions)}</span>}</header>
    {daily.done ? null : <ul>{daily.goals.map((goal) => <li key={goal.kind} className={goal.complete ? 'is-complete' : ''}>
      <button type="button" disabled={goal.complete} onClick={() => navigate(PLACE[goal.kind])} data-testid={`daily-goal-${goal.kind}`}>
        <span>{goal.label}</span><b>{goal.current}/{goal.target}</b><Glyph name={goal.complete ? 'check' : 'back'} />
      </button></li>)}</ul>}
    {chests.map((chest) => <Chest key={chestId(chest)} chest={chest} contents={known.has(chestId(chest)) ? chest : null} opening={opening === chestId(chest)} busy={shell.busy} onOpen={() => open(chest)} />)}
    <footer><span>Weekly Chest</span><i className="daily-goals__days" aria-hidden="true">{Array.from({ length: needed }, (_, index) => <b key={index} className={index < days ? 'is-won' : ''} />)}</i><small>{days >= needed ? 'Earned' : `${days} of ${needed} days`}</small></footer>
  </section>;
}
