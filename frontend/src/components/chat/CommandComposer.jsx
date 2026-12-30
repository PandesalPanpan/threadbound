import { useMemo, useRef, useState } from 'react';
import { usePending } from '../common/usePending.js';
import { COMMAND_SUGGESTIONS } from '../../shell/presentation.js';

function QuickAction({ action, onSubmit, busy }) {
  const [pending, run] = usePending(() => (action.onOpen ? action.onOpen() : onSubmit(action.command)));
  return <button type="button" className={`shell-suggestion-button${pending ? ' is-pending' : ''}${action.urgent ? ' is-urgent' : ''}`} onClick={run} disabled={busy} aria-busy={pending || undefined} data-testid={`stream-context-${action.command}`}>
    <span>{action.label}</span><small>{action.hint}</small>{action.streak ? <i className="streak-pips" aria-hidden="true">{Array.from({ length: action.streak.winsPerChest }, (_, index) => <b key={index} className={index < action.streak.winsPerChest - action.streak.winsToChest ? 'is-won' : ''} />)}</i> : null}
  </button>;
}

export function CommandComposer({ onSubmit, busy = false, contextualActions = [] }) {
  const [value, setValue] = useState('');
  const inputRef = useRef(null);
  const suggestions = useMemo(() => {
    const query = value.trim().replace(/^\//, '').toLowerCase();
    if (!query) return [];
    return COMMAND_SUGGESTIONS.filter((command) => command.startsWith(query)).slice(0, 4);
  }, [value]);

  const submit = async (event) => {
    event.preventDefault();
    const next = value.trim();
    if (!next || busy) return;
    const submitter = event.nativeEvent?.submitter || null;
    const canRestoreDesktopFocus = window.matchMedia?.('(pointer: fine) and (hover: hover)').matches;
    const startedWithComposerFocus = document.activeElement === inputRef.current;
    const startedWithSendFocus = document.activeElement === submitter;
    setValue('');
    try {
      // A message that did not send goes back in the box.
      if (await onSubmit(next) === false) setValue((current) => current || next);
    } finally {
      if (!canRestoreDesktopFocus) {
        inputRef.current?.blur();
      } else if (startedWithComposerFocus || startedWithSendFocus) {
        const active = document.activeElement;
        if (active === document.body || active === submitter || active === inputRef.current) {
          inputRef.current?.focus({ preventScroll: true });
        }
      }
    }
  };

  return (
    <section className="shell-composer-wrap" aria-label="Adventure command composer">
      {contextualActions.length ? (
        <div className="shell-context-actions" aria-label="Suggested actions">
          {contextualActions.slice(0, 3).map((action) => <QuickAction key={action.command} action={action} onSubmit={onSubmit} busy={busy} />)}
        </div>
      ) : null}
      <form className="shell-composer" onSubmit={submit} data-testid="stream-composer">
        <span className="shell-composer__mark" aria-hidden="true">›</span>
        <input
          ref={inputRef}
          value={value}
          onChange={(event) => setValue(event.target.value)}
          placeholder="Chat, or type a command"
          aria-label="Adventure Stream command"
          autoComplete="off"
          data-testid="stream-message"
        />
        <button type="submit" className="shell-composer__send" aria-label="Send command" disabled={!value.trim() || busy} data-testid="stream-send">↗</button>
      </form>
      {suggestions.length ? (
        <div className="shell-command-suggestions" data-testid="stream-suggestions">
          {suggestions.map((suggestion) => <button key={suggestion} type="button" onClick={() => { setValue(suggestion); }}>/ {suggestion}</button>)}
        </div>
      ) : null}
      <p className="shell-composer__hint"><button type="button" onClick={() => onSubmit('help')}>What can I do here?</button></p>
    </section>
  );
}
