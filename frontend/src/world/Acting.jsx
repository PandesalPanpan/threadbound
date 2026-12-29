import { memo, useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { postStreamMessage } from '../api/client.js';
import { Glyph } from '../components/common/Glyph.jsx';
import { EMOTES } from './acts.js';
import { acts, street } from './street.js';
import './acting.css';

const DRAWINGS = Object.freeze({
  wave: <path className="is-bone" d="M22 60c-8-6-13-15-17-23-2-5 4-8 8-4l6 8V14c0-6 8-6 8 0v16V9c0-6 8-6 8 0v21V12c0-6 8-6 8 0v20V19c0-6 8-6 8 0v24c0 10-6 17-14 17z" />,
  cheer: <path className="is-gold" d="m32 4 8 19 21 2-16 14 5 21-18-11-18 11 5-21L3 25l21-2z" />,
  laugh: <><circle className="is-gold" cx="32" cy="32" r="27" /><path className="is-line" d="M15 27q6-8 11 0M38 27q6-8 11 0" /><path className="is-dark" d="M16 38h32c-2 17-30 17-32 0z" /></>,
  dance: <><path className="is-line is-thick" d="M24 49V14l31-7v35" /><path className="is-chalk" d="M24 49V14l31-7v35" /><ellipse className="is-moss" cx="16" cy="50" rx="10" ry="8" /><ellipse className="is-moss" cx="47" cy="43" rx="10" ry="8" /></>,
  thumbs: <><path className="is-bone" d="m20 31 12-25c8 0 10 6 8 12l-2 8h14c7 0 9 5 8 9l-4 17c-1 4-4 6-8 6H20z" /><path className="is-slate" d="M5 30h15v29H5z" /></>,
  sleepy: <><path className="is-line is-thick" d="M7 27h22L8 55h23M38 7h18L39 30h19" /><path className="is-chalk" d="M7 27h22L8 55h23M38 7h18L39 30h19" /></>,
});

const Drawing = ({ name, size }) => <svg className="emote-art" viewBox="0 0 64 64" width={size} height={size} aria-hidden="true" focusable="false">{DRAWINGS[name]}</svg>;

/** A Hero in the street with what they say and show. It listens for this one Hero, so nobody else is drawn again. */
export function Acting({ id, x, mine = false, children }) {
  const { over, emote } = useSyncExternalStore(useCallback((draw) => acts.join(id, draw), [id]), () => acts.of(id));
  useEffect(() => { acts.place(id, x, mine); }, [id, x, mine]);
  return <span className="act">
    <span className={emote ? `act__body is-${emote.name}` : 'act__body'}>{children}</span>
    {emote ? <i className="act__symbol" key={`emote-${emote.key}`} data-emote={emote.name}><Drawing name={emote.name} size={38} /></i> : null}
    {over ? <span className={`act__over is-${over.kind}`} key={`over-${over.key}`} style={{ '--line': over.line, '--shift': `${over.shift}px` }}><span><span>{over.text}</span></span></span> : null}
  </span>;
}

/** Under the street: say something, or let the Hero show it. Both happen here at once and reach the others a moment later. */
export const StreetBar = memo(function StreetBar({ id, onAct }) {
  const [talking, setTalking] = useState(false);
  const [text, setText] = useState('');
  const [problem, setProblem] = useState('');
  const sent = useRef(Promise.resolve());
  const say = (event) => {
    event.preventDefault();
    const words = text.trim();
    if (!words) return;
    setText('');
    setProblem('');
    onAct();
    acts.say(id, words);
    // One after the other, so two quick lines never arrive the wrong way round.
    sent.current = sent.current.then(() => postStreamMessage(words, { said: true })).catch((error) => {
      acts.unsay(id);
      setText((typed) => typed || words);
      setProblem(error.message);
    });
  };
  if (talking) return <form className="street-bar is-talking" onSubmit={say} data-testid="street-bar">
    <input value={text} onChange={(event) => setText(event.target.value)} onKeyDown={(event) => { if (event.key === 'Escape') setTalking(false); }} maxLength={200} enterKeyHint="send" autoComplete="off" placeholder="Say something" aria-label="Say something" data-testid="street-words" autoFocus />
    <button type="submit" className="is-send" disabled={!text.trim()} data-testid="street-send">Say</button>
    <button type="button" onClick={() => setTalking(false)} aria-label="Stop talking"><Glyph name="close" /></button>
    {problem ? <p role="alert">{problem}</p> : null}
  </form>;
  return <div className="street-bar" role="group" aria-label="Your Hero" data-testid="street-bar">
    <button type="button" className="is-say" onClick={() => setTalking(true)} data-testid="street-say">Say</button>
    {EMOTES.map(([name, label]) => <button type="button" key={name} onClick={() => { onAct(); acts.emote(id, name); street.emote(name); }} aria-label={label} data-testid={`emote-${name}`}><Drawing name={name} size={30} /></button>)}
  </div>;
});
