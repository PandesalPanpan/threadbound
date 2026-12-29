import { useEffect, useState } from 'react';
import { NEWS } from '../content/news.js';
import { useNewVersion } from '../shell/installedApp.js';
import { usePlay } from './playContext.js';
import { Button, Icon, ScreenHead } from './ui.jsx';
import './news.css';

const KEY = 'threadbound.news';
const latest = NEWS[0].id;
const readLast = () => { try { return localStorage.getItem(KEY); } catch { return latest; } };
const markRead = () => { try { localStorage.setItem(KEY, latest); } catch { /* It will be offered again, nothing more. */ } };

const day = (date) => new Date(`${date}T12:00:00Z`).toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' });
const Lines = ({ title, lines }) => (lines?.length ? <><h3>{title}</h3><ul>{lines.map((line) => <li key={line}>{line}</li>)}</ul></> : null);

export function NewsScreen() {
  const { back } = usePlay();
  useEffect(markRead, []);
  return <><ScreenHead title="What’s new" onBack={() => back()} />
    <div className="news" data-testid="news-list">{NEWS.map((update) => <article key={update.id}>
      <h2>{update.title}</h2><time dateTime={update.date}>{day(update.date)}</time>
      <Lines title="New" lines={update.added} /><Lines title="Better" lines={update.better} />
    </article>)}</div></>;
}

/** One quiet strip, for a version that is ready to use or news not read yet. Closing it is final. */
export function NewsCall() {
  const { shell, route, navigate } = usePlay();
  const newVersion = useNewVersion();
  const [closed, setClosed] = useState(false);
  // Nothing is news to somebody who just started.
  const [unread] = useState(() => {
    if (readLast() === latest) return false;
    if (Number(shell.dashboard?.character?.level || 1) > 1) return true;
    markRead();
    return false;
  });
  if (newVersion) return <section className="duel-call news-call" role="status" data-testid="new-version"><Icon id="icon.level-up.v1" size={36} /><p><strong>The game was updated</strong></p><Button tone="primary" onClick={() => window.location.reload()}>Use it now</Button></section>;
  // A new title is told first, so two notes never stand on each other.
  if (!unread || closed || route.view !== 'home' || shell.dashboard?.titleNews?.length) return null;
  const close = () => { markRead(); setClosed(true); };
  return <section className="duel-call news-call" role="status" data-testid="news-call"><Icon id="icon.level-up.v1" size={36} /><p><strong>{NEWS[0].title}</strong><small>New in this update</small></p>
    <Button onClick={close} testId="news-close">Close</Button><Button tone="primary" onClick={() => { close(); navigate('news'); }} testId="news-open">See it</Button></section>;
}
