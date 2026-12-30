import { useEffect, useState } from 'react';
import { Figure } from '../screens/ui.jsx';

/** Walks for `ms` from when it is drawn, then rests. Each new walk needs a new key. */
export function Walker({ entity, size, ms, rest = 'idle' }) {
  const [walking, setWalking] = useState(ms > 0);
  useEffect(() => {
    if (!ms) return undefined;
    const timer = window.setTimeout(() => setWalking(false), ms);
    return () => window.clearTimeout(timer);
  }, []);
  return <Figure entity={entity} size={size} move={walking ? 'walk' : rest} />;
}
