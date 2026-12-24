import { formatDuration, useSecondsUntil } from '../../shell/countdown.js';
import './resume-bar.css';

function ResumeItem({ item, onOpen, busy }) {
  const seconds = useSecondsUntil(item.expiresAt);
  return (
    <button type="button" className="resume-bar__item" onClick={() => onOpen(item)} disabled={busy} data-testid={`resume-${item.kind}`}>
      <span className="resume-bar__copy"><strong>{item.title}</strong><small>{item.detail}</small></span>
      {seconds === null ? null : <span className="resume-bar__time" aria-label={`${formatDuration(seconds)} left`} data-testid={`resume-${item.kind}-time`}>{formatDuration(seconds)}</span>}
      <b>Resume</b>
    </button>
  );
}

/** Unfinished activities, always one tap away above the composer. */
export function ResumeBar({ items = [], onOpen, busy = false }) {
  if (!items.length) return null;
  return <section className="resume-bar" aria-label="Unfinished activities" data-testid="resume-bar">{items.map((item) => <ResumeItem key={`${item.kind}-${item.id}`} item={item} onOpen={onOpen} busy={busy} />)}</section>;
}
