import { useEffect, useState } from 'react';
import { getActiveRun, runFrom } from '../api/play.js';
import { usePlay } from './playContext.js';
import { Notice } from './ui.jsx';

/** During a run the server refuses to trade, bank, or change gear. Say so before the player tries. */
export function RunNotice() {
  const { shell, navigate } = usePlay();
  const [run, setRun] = useState(null);
  useEffect(() => {
    let open = true;
    getActiveRun().then((payload) => { if (open) setRun(runFrom(payload)); }).catch(() => {});
    return () => { open = false; };
  }, [shell.dashboard]);
  if (!run) return null;
  return <Notice testId="run-notice">Your team is in {run.name}. You can look around, but the Shop, putting Gold in the Bank, selling, and changing Equipment open again when you are out. <button type="button" className="play-link" onClick={() => navigate('dungeon')}>Back to the Dungeon</button></Notice>;
}
