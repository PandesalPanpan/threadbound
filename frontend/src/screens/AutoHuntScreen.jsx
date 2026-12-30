import { useState } from 'react';
import { getAutoHunt, startAutoHunt, stopAutoHunt } from '../api/play.js';
import { formatDuration, useSecondsUntil } from '../shell/countdown.js';
import { guessAutoHuntStart, guessAutoHuntStop } from '../shell/optimistic.js';
import { usePlay } from './playContext.js';
import { rememberedView, useRemoteView } from './useRemoteView.js';
import { Button, Failure, Figure, ItemArt, Loading, Meter, Notice, ScreenHead, StatList } from './ui.jsx';

const readHunt = (payload) => ({ autoHunt: payload?.autoHunt || null, training: payload?.training || null });
const CHOICES = Object.freeze([
  { name: 'maxMinutes', label: 'Come back after', options: [[30, '30 min'], [60, '1 hour'], [120, '2 hours'], [240, '4 hours'], [480, '8 hours']] },
  { name: 'minHpPercent', label: 'When your HP is below', options: [[20, '20%'], [40, '40%'], [60, '60%'], [80, '80%']] },
  { name: 'lowHpAction', label: 'Then', options: [['rest', 'Rest, then carry on'], ['stop', 'Come back']] },
  { name: 'goldTarget', label: 'Stop after finding', options: [[null, 'No limit'], [25, '25 Gold'], [100, '100 Gold'], [250, '250 Gold']] },
  { name: 'lootTarget', label: 'Or after', options: [[null, 'No limit'], [1, '1 item'], [3, '3 items'], [5, '5 items']] },
]);
const FIRST_PLAN = Object.freeze({ maxMinutes: 60, minHpPercent: 40, lowHpAction: 'rest', goldTarget: null, lootTarget: null });

function Results({ totals }) {
  const { wins, fights, gold, goldLost, xp, potions, items, itemCount } = totals;
  return <>
    <StatList stats={[['Won', `${wins}/${fights}`], ['Gold', `+${gold}`], ['XP', `+${xp}`], ['Items', itemCount]]} />
    {goldLost ? <p className="play-muted">Lost {goldLost} Gold when you fell.</p> : null}
    {potions ? <p className="play-muted">Found {potions} Minor Health Potion{potions === 1 ? '' : 's'}.</p> : null}
    {items.length ? <ul className="auto-loot" aria-label="Items found">{items.map((item) => <li key={item.id}><ItemArt item={item} size={48} /><small>{item.name}</small></li>)}</ul> : null}
  </>;
}

/** Said before sending them out and while they are away, so nobody waits hours for XP that never comes. */
function Training({ training }) {
  if (!training?.topLevel) return null;
  if (training.earnsXp) return <p className="play-muted">Your Hero learns here up to level {training.topLevel}.</p>;
  return <Notice testId="auto-outgrown">You outgrew this Area. Auto-Hunt still brings Gold and items, but no XP for your Hero.</Notice>;
}

function Out({ hunt, training, busy, onStop }) {
  const seconds = useSecondsUntil(hunt.endsAt);
  const resting = hunt.status === 'resting';
  const hero = hunt.team[0];
  return <>
    <ScreenHead title="Auto-Hunt" copy={resting ? 'Resting until full HP' : 'Your team is out hunting'}><span className="auto-clock" data-testid="auto-time">{formatDuration(seconds)}</span></ScreenHead>
    <div className={`run-survivors${resting ? ' is-resting' : ''}`} aria-hidden="true">{hunt.team.map((fighter) => <Figure key={fighter.id} entity={fighter} size={112} flip move={resting ? 'idle' : 'walk'} />)}</div>
    <div className="play-hp"><Meter value={hero.hp} max={hero.maxHp} label={`${hero.hp} of ${hero.maxHp} HP`} /><b>{hero.hp}/{hero.maxHp} HP</b></div>
    <section className="play-section" data-testid="auto-progress"><header><h2>So far</h2></header><Results totals={hunt.totals} /></section>
    <Training training={training} />
    <p className="play-muted">They keep going when you close the game. You can still chat, shop, use the Bank, and play Games.</p>
    <div className="play-dock"><Button tone="danger" wide disabled={busy} onClick={onStop} testId="auto-stop">Call them back</Button></div>
  </>;
}

function Plan({ last, training, busy, hp, potion, onHeal, onStart }) {
  const [plan, setPlan] = useState(() => ({ ...FIRST_PLAN, ...(last?.settings || {}) }));
  return <>
    <ScreenHead title="Auto-Hunt" copy="Your team hunts while you are away." />
    {last ? <section className="auto-last" data-testid="auto-result"><h2>{last.stopText}</h2><Results totals={last.totals} /></section> : null}
    <p className="play-muted">Pays half of hunting yourself, and rare monsters stay away. Nobody dies for good. You can't Hunt or enter a Dungeon until they are back.</p>
    <Training training={training} />
    {CHOICES.map(({ name, label, options }) => <fieldset className="auto-choice" key={name}><legend>{label}</legend>
      <div className="town-chips">{options.map(([value, text]) => <button type="button" key={text} aria-pressed={plan[name] === value} data-testid={`auto-${name}-${value ?? 'any'}`} onClick={() => setPlan({ ...plan, [name]: value })}>{text}</button>)}</div>
    </fieldset>)}
    <div className="play-dock">{hp > 0 ? null : <p className="play-dock__note">You have 0 HP.</p>}{hp > 0 ? <Button tone="primary" wide disabled={busy} onClick={() => onStart(plan)} testId="auto-start">Send them out</Button> : <Button tone="primary" wide disabled={busy} onClick={onHeal} testId="auto-heal">{potion ? `Heal +${potion.heal} HP` : 'Go to the Healer'}</Button>}</div>
  </>;
}

export function AutoHuntScreen() {
  const { shell, navigate } = usePlay();
  const view = useRemoteView({ name: 'auto-hunt', load: getAutoHunt, read: readHunt, pulse: shell.dashboard, live: 'AutoHuntChanged' });
  if (view.status === 'loading') return <><ScreenHead title="Auto-Hunt" /><Loading label="Looking for your team" /></>;
  if (view.status === 'failed') return <><ScreenHead title="Auto-Hunt" /><Failure error={view.error} subject="Auto-Hunt" onRetry={() => view.reload()} /></>;
  const { autoHunt, training } = view.data;
  const act = async (send, guess) => { if (await view.act(send, { guess })) shell.check({ resume: true }); };
  const hero = shell.dashboard?.character;
  const hp = Number(hero?.currentHealth || 0);
  const potion = (hero?.potions || []).find((entry) => entry.quantity > 0 && entry.unlocked !== false);
  const start = (plan) => {
    const [, ...mates] = rememberedView('team')?.fighters || [];
    act(() => startAutoHunt(plan), guessAutoHuntStart(plan, [{ ...hero, kind: 'hero', hp, maxHp: Number(hero?.maxHealth || hp) }, ...mates]));
  };
  const out = autoHunt && autoHunt.status !== 'finished';
  return <>
    {view.notice ? <Notice tone="bad" onClose={view.clearNotice} testId="auto-error">{view.notice}</Notice> : null}
    {out ? <Out hunt={autoHunt} training={training} busy={view.busy} onStop={() => act(stopAutoHunt, guessAutoHuntStop())} />
      : <Plan key={autoHunt?.id || 'new'} last={autoHunt} training={training} busy={view.busy} hp={hp} potion={potion} onHeal={() => (potion ? void shell.heal(potion.id) : navigate({ view: 'town', place: 'heal' }))} onStart={start} />}
  </>;
}
