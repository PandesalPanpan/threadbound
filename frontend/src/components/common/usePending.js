import { useCallback, useEffect, useRef, useState } from 'react';

/** Marks a control as working until the promise its handler returned settles. */
export function usePending(onClick) {
  const [pending, setPending] = useState(false);
  const alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  const run = useCallback((event) => {
    const result = onClick?.(event);
    if (typeof result?.then !== 'function') return;
    const settle = () => { if (alive.current) setPending(false); };
    setPending(true);
    result.then(settle, settle);
  }, [onClick]);
  return [pending, onClick ? run : undefined];
}
