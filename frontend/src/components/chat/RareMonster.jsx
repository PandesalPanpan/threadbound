import { useEffect, useState } from 'react';
import { RARE_MONSTER_RULES, RARE_TAG } from '../../../../src/domain/RareMonsterPolicy.js';
import { CoinBurst, buzz, useJustHappened } from '../games/winEffects.jsx';
import './rare-monster.css';

export const isRare = (unit) => Boolean(unit?.tags?.includes(RARE_TAG));

/** One band across the field as a golden monster steps in. It is gone before the fight is under way. */
export function RareBanner({ name }) {
  return <div className="rare-banner" data-testid="rare-banner"><strong>{name}</strong><span>Rare monster</span></div>;
}

/** Each win throws its coins once, on whichever screen shows it first. */
const celebrated = new Set();

/** Coins and a buzz for the player who just won. Needs a positioned box around it. */
export function RareParty({ id, own = false, createdAt }) {
  // A Hunt is watched first, so this shows well after the server wrote it.
  const fresh = useJustHappened(createdAt, 60_000);
  const [party] = useState(() => own && fresh && !celebrated.has(id));
  useEffect(() => { if (party) { celebrated.add(id); buzz('big'); } }, [party, id]);
  return party ? <CoinBurst size="big" /> : null;
}

/** What beating a golden monster paid. The amounts themselves are in the result above it. */
export function RareWin({ name, art = null, ...party }) {
  return <div className="rare-win" data-testid="rare-win">
    {art ? <img src={art.src} alt="" data-visual-asset-id={art.id} /> : null}
    <span><strong>{name}</strong><small>Rare: {RARE_MONSTER_RULES.gold}× Gold, {RARE_MONSTER_RULES.experience}× XP, better item</small></span>
    <RareParty {...party} />
  </div>;
}
