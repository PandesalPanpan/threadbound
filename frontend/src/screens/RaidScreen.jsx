import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { attackRaid, getRaid, openRaidChest } from '../api/play.js';
import { BattleTheater } from '../battle/BattleTheater.jsx';
import { standingReplay } from '../battle/standingReplay.js';
import { Glyph } from '../components/common/Glyph.jsx';
import { CoinBurst, buzz } from '../components/games/winEffects.jsx';
import { formatDuration, syncServerClock, useSecondsUntil } from '../shell/countdown.js';
import { HitFloat } from '../world/Raid.jsx';
import { useRaid, withHits } from '../world/raid.js';
import './daily-goals.css';
import { usePlay } from './playContext.js';
import { Button, Failure, Figure, Icon, Loading, Meter, Notice, ScreenHead } from './ui.jsx';
import { rememberedView, useRemoteView } from './useRemoteView.js';

const DAY = 86_400;
const CHEST_ART = Object.freeze({ small: 'icon.chest.v1', big: 'icon.chest.v1', royal: 'item.royal-treasure-chest.v1' });
const potions = (count) => `${count} Potion${count === 1 ? '' : 's'}`;
const read = (payload) => {
  if (!payload?.raid?.you) return null;
  syncServerClock(payload.raid.serverTime);
  return payload;
};
const giant = (raid) => ({ ...raid, isBoss: true });

function Chest({ chest, contents, opening, busy, onOpen }) {
  return <div className={`goals-chest${opening ? ' is-shaking' : ''}${contents ? ' is-opening' : ''}`} data-testid={`raid-chest-${chest.raidId}`} role={contents ? 'status' : undefined}>
    <Icon id={CHEST_ART[chest.tier]} size={56} />
    {contents ? <span><strong>+{contents.gold} Gold</strong><small>+{potions(contents.potions)}</small><small>{contents.item.name}, in your Bag</small></span>
      : <span><strong>{chest.name}</strong><small>From {chest.boss}</small></span>}
    {contents ? <CoinBurst size={chest.tier === 'royal' ? 'huge' : 'big'} /> : <Button tone="primary" disabled={busy && !opening} onClick={onOpen}>{opening ? 'Opening' : 'Open'}</Button>}
  </div>;
}

/** Your team and the boss in their places while the attack is on its way. The Team screen's last answer knows where they stand. */
function Waiting({ raid, assets }) {
  const replay = useMemo(() => standingReplay({
    team: rememberedView('team')?.fighters || [],
    enemies: [{ id: 'raid-boss', name: raid.name, visualAssetId: raid.visualAssetId, maxHp: raid.maxHp, position: { x: 3, y: 1 } }],
  }), []);
  return <div className="fight-screen" data-testid="raid-waiting"><header className="fight-head"><h1>{raid.name}</h1></header>
    <BattleTheater replay={replay} assets={assets} variant="full" waiting><div className="fight-next" /></BattleTheater></div>;
}

/** What is left of the day, in the words a player would use. */
function whenText(seconds) {
  return seconds >= DAY ? `${Math.ceil(seconds / DAY)} days` : formatDuration(seconds);
}

/** The boss everyone fights together. */
export function RaidScreen() {
  const { shell, navigate, back } = usePlay();
  const view = useRemoteView({ load: getRaid, read, name: 'raid' });
  const [stage, setStage] = useState(null);
  const [watched, setWatched] = useState(false);
  const [opening, setOpening] = useState(null);
  const [opened, setOpened] = useState([]);
  const known = view.data?.raid;
  const { raid: live, hit, hits } = useRaid(known && shell.dashboard.raid?.id === known.id ? { ...known, hp: Math.min(known.hp, shell.dashboard.raid.hp) } : known);
  const you = shell.dashboard.character.id;

  // The boss fell or a new one came: the rest of the screen changed with it, so it is asked for once.
  const asked = useRef('');
  const reload = useCallback((reason) => { if (asked.current !== reason) { asked.current = reason; void view.reload({ quiet: true }); } }, [view.reload]);
  const moved = known && live && (live.id !== known.id || live.down !== known.down) ? `${live.id}:${live.down}` : '';
  useEffect(() => { if (moved && !stage) reload(moved); }, [moved, stage, reload]);

  const raid = known && live?.id === known.id ? live : known;
  const waitsFor = !raid ? null : raid.down ? raid.nextBossAt : raid.you.attacksLeft ? raid.leavesAt : raid.you.moreAt;
  const seconds = useSecondsUntil(waitsFor);
  useEffect(() => { if (seconds === 0) reload(waitsFor); }, [seconds, waitsFor, reload]);

  if (!raid) return <><ScreenHead title="Boss" onBack={() => back('town')} />{view.status === 'failed' ? <Failure error={view.error} subject="The boss" onRetry={view.reload} /> : <Loading label="Looking for the boss" />}</>;

  const attack = async () => {
    setWatched(false);
    setStage('waiting');
    const reply = await view.act(() => attackRaid(raid.id));
    setStage(reply?.attack || null);
    if (reply) shell.check();
  };
  const open = async (chest) => {
    setOpening(chest.raidId);
    const reply = await view.act(() => openRaidChest(chest.raidId));
    if (reply?.chest) { buzz('big'); setOpened((list) => [...list.filter((entry) => entry.raidId !== chest.raidId), reply.chest]); shell.check(); }
    setOpening(null);
  };

  if (stage === 'waiting') return <Waiting raid={raid} assets={shell.assets} />;
  if (stage) return <div className="fight-screen" data-testid="raid-fight"><header className="fight-head"><h1>{stage.boss}</h1><button type="button" className="play-back" onClick={() => setStage(null)} aria-label="Back to the boss"><Glyph name="close" /></button></header>
    <BattleTheater key={stage.id} replay={stage.replay} assets={shell.assets} variant="full" playheadKey={stage.id} onComplete={() => setWatched(true)} resultTitle={stage.felled ? 'It fell!' : `−${stage.damage} HP`} finalTitle={`+${stage.gold} Gold, +${stage.experience} XP`} finalDetail={stage.level ? `Level ${stage.level}!` : ''}>
      <div className="fight-next">{watched ? <div className="play-actions"><Button tone="primary" wide onClick={() => setStage(null)} testId="raid-done">{stage.felled ? 'To the chest' : 'Continue'}</Button></div> : null}</div>
    </BattleTheater></div>;

  const { count, top } = withHits(raid.helpers, hits);
  const left = raid.you.attacksLeft;
  const chests = [...opened, ...raid.chests.filter((chest) => !opened.some((entry) => entry.raidId === chest.raidId))];
  const reached = raid.rewards.findIndex((chest) => chest.tier === raid.you.tier);
  return <>
    <ScreenHead title={raid.name} copy={raid.down ? `Down! Next boss in ${whenText(seconds)}` : count ? 'Everyone fights it together' : 'Nobody has hit it yet'} onBack={() => back('town')} backLabel="Back to Town" />
    {view.notice ? <Notice tone="bad" onClose={view.clearNotice} testId="raid-notice">{view.notice}</Notice> : null}
    <section className={`raid-stage${raid.down ? ' is-down' : ''}`} data-testid="raid-stage">
      <span className="raid-stage__boss" key={hit?.count || 0} data-hit={hit ? '' : undefined}><Figure entity={giant(raid)} side="foe" size={230} move={hit ? 'attack' : 'idle'} base={false} /></span>
      <HitFloat hit={hit} own={you} />
      <div className="raid-stage__hp"><Meter tone="boss" value={raid.hp} max={raid.maxHp} label={`Shared HP ${raid.hp} of ${raid.maxHp}`} /><b data-testid="raid-hp">{raid.hp}/{raid.maxHp} HP</b></div>
    </section>
    {chests.map((chest) => <Chest key={chest.raidId} chest={chest} contents={chest.item ? chest : null} opening={opening === chest.raidId} busy={view.busy} onOpen={() => open(chest)} />)}
    <section className="play-section raid-you">
      <header><h2>Your chest</h2><span data-testid="raid-you">{raid.you.damage} damage</span></header>
      <ol className="raid-tiers">{raid.rewards.map((chest, index) => <li key={chest.tier} className={index === reached ? 'is-yours' : index < reached ? 'is-behind' : ''}>
        <Icon id={CHEST_ART[chest.tier]} size={index === 0 ? 36 : 48} /><strong>{chest.name}</strong><small>{index === reached ? 'Yours' : `${chest.attacks} attack${chest.attacks === 1 ? '' : 's'}`}</small></li>)}</ol>
      <p className="play-muted">{raid.down ? 'Everyone who helped gets a chest.' : 'Yours when it falls or leaves. Strong attacks fill it faster.'}</p>
    </section>
    <section className="play-section"><header><h2>Helpers</h2><span>{count === 1 ? '1 player' : `${count} players`}</span></header>
      {top.length ? <ol className="raid-helpers" data-testid="raid-helpers">{top.map((helper) => <li key={helper.id} className={helper.id === you ? 'is-you' : ''}><Figure entity={helper} size={48} base={false} /><strong>{helper.name}</strong><span>{helper.damage}</span></li>)}</ol> : <p className="play-muted">Be the first to hit it.</p>}
    </section>
    <div className="play-dock raid-dock">
      {raid.down ? <Button wide onClick={() => navigate('town')}>Back to Town</Button> : <>
        <p className="play-dock__note">{raid.blocked || (left ? `${left} of ${raid.you.attacksPerDay} attacks left today${raid.leavesAt ? `. It leaves in ${whenText(seconds)}` : ''}` : `${raid.you.attacksPerDay} new attacks in ${whenText(seconds)}`)}</p>
        <Button tone="primary" wide disabled={!left || Boolean(raid.blocked) || view.busy} onClick={attack} testId="raid-attack">{left ? 'Attack' : 'Done for today'}</Button></>}
    </div>
  </>;
}
