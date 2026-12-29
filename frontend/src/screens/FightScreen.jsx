import { useEffect, useRef, useState } from 'react';
import { BattleTheater } from '../battle/BattleTheater.jsx';
import { HuntWaiting } from '../components/chat/HuntWaiting.jsx';
import { Glyph } from '../components/common/Glyph.jsx';
import { healthValue } from '../shell/presentation.js';
import { useFight, usePlay } from './playContext.js';
import { Button, ScreenHead } from './ui.jsx';

/** A chat fight, full screen. It carries on from where the chat card was. */
export function FightScreen() {
  const { route, shell, navigate, back } = usePlay();
  const fight = useFight(route.id);
  const [complete, setComplete] = useState(false);
  const [again, setAgain] = useState(false);
  const since = useRef(null);
  useEffect(() => { setComplete(false); }, [route.id]);
  useEffect(() => {
    if (!again) return;
    const next = [...shell.entries].reverse().find((entry) => entry.eventType === 'HuntResolved' && entry.actorPlayerId === shell.dashboard?.character?.id);
    const id = next?.metadata?.battleReplay?.battleId || next?.id;
    if (id && id !== since.current) { setAgain(false); navigate({ view: 'fight', id }, { replace: true }); }
  }, [again, shell.entries, shell.dashboard, navigate]);

  if (!fight) return <><ScreenHead title="Fight" onBack={() => navigate('home', { replace: true })} /><section className="play-failure"><h2>That fight is not in your recent chat</h2><p>Only fights still showing in chat can be watched again.</p><div className="play-actions"><Button tone="primary" onClick={() => navigate('home', { replace: true })}>Back to chat</Button></div></section></>;
  const hunt = fight.activity === 'hunt' && fight.own;
  const character = shell.dashboard?.character;
  const down = healthValue(character).current <= 0;
  const potion = (character?.potions || []).find((entry) => entry.quantity > 0 && entry.unlocked !== false);
  const heal = () => (potion ? void shell.heal(potion.id) : navigate({ view: 'town', place: 'heal' }));
  const huntAgain = async () => {
    since.current = route.id;
    setAgain(true);
    if (!await shell.request('hunt', '/api/hunt', { method: 'POST' })) setAgain(false);
  };
  if (again) return <div className="fight-screen" data-testid="fight-screen"><header className="fight-head"><h1>Hunt</h1></header><HuntWaiting hero={character} full /></div>;
  return <div className="fight-screen" data-testid="fight-screen"><header className="fight-head"><h1>{fight.label || 'Fight'}</h1><button type="button" className="play-back" onClick={() => back()} aria-label="Back to chat"><Glyph name="close" /></button></header>
    <BattleTheater key={route.id} replay={fight.replay} legacyReplay={fight.legacyReplay} assets={shell.assets} variant="full" playheadKey={route.id} finalTitle={fight.finalTitle} finalDetail={fight.finalDetail} onComplete={() => setComplete(true)}>
      <div className="fight-next">{complete ? <div className="play-actions"><Button onClick={() => back()}>Back to chat</Button>{hunt && down ? <Button tone="primary" disabled={shell.busy} onClick={heal} testId="fight-heal">{potion ? `Drink ${potion.shortName || potion.name}` : 'Go to the Healer'}</Button> : hunt ? <Button tone="primary" disabled={shell.busy || again} onClick={huntAgain} testId="hunt-again">Hunt again</Button> : null}</div> : null}</div>
    </BattleTheater></div>;
}
