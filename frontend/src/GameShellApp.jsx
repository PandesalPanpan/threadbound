import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { api, commandKey, connectRealtime, getAreas, getDashboard, getGambling, getQuests, getResume, getShop, getStream, getVisualAssets, postInventoryView, postShopView, postStatusView, postStreamMessage } from './api/client.js';
import { TableInView } from './components/games/BlackjackSurface.jsx';
import { AdventureStream } from './components/chat/AdventureStream.jsx';
import { HuntWaiting } from './components/chat/HuntWaiting.jsx';
import { CommandComposer } from './components/chat/CommandComposer.jsx';
import { renderGameplayPanel } from './components/panels/GameplayPanels.jsx';
import { GameTopBar } from './components/shell/GameTopBar.jsx';
import { LiveContextRail } from './components/shell/LiveContextRail.jsx';
import { NextStep } from './components/shell/NextStep.jsx';
import { ResumeBar } from './components/shell/ResumeBar.jsx';
import { QuickRail } from './components/shell/QuickRail.jsx';
import { syncServerClock } from './shell/countdown.js';
import { addressAfterSignOut, forgetEntry, rememberEntry } from './shell/quickEntry.js';
import { clearSnapshot, readSnapshot, writeSnapshot } from './shell/snapshot.js';
import { guessBank, guessDuelAsked, guessDuelGone, guessEquip, guessLock, guessLook, guessPotion, guessPurchase, guessQuestAccepted, guessSell, guessTitle, guessTitlesSeen, guessUpgrade, guessWearBest, withGuesses } from './shell/optimistic.js';
import { PlayFrame } from './screens/PlayFrame.jsx';
import { openAutoHunt, openDungeonRun, openPlayView } from './screens/playRoute.js';
import { sameContent } from './shell/sameContent.js';
import { getReady } from './shell/getReady.js';
import { acts, street } from './world/street.js';
import { raidLive } from './world/raid.js';
import { tellLiveChange, useQuietCheck } from './shell/liveChanges.js';
import { lookForNewVersion } from './shell/installedApp.js';
import { commandLabel, isPlainChat, normalizeCommand, pendingCopy } from './shell/presentation.js';

const CHAT_LENGTH = 30;

/** The page can come from the phone, so only the server's answer tells that the sign-in is gone. */
function signedOut() {
  clearSnapshot();
  forgetEntry();
  window.location.replace(addressAfterSignOut());
}

const RETRY_LOAD_MS = 3000;
// The socket announces changes. Asking is only a safety net while it is open.
const POLL_MS = 5000;
const POLL_CONNECTED_MS = 15_000;

/** Commands after which the next tap depends on the Areas, Quests or run they changed. */
const changesPlaces = (path) => /^\/api\/(?:runs\/|dungeons\/)/.test(path);
const TELLS_WORLD = /^\/api\/(?:areas|quests|towns)\//;

/** The newest chat page, reusing what is already on screen so unchanged cards are not drawn again. */
function keepKnown(current, next) {
  const shown = new Map(current.map((entry) => [entry.id, entry]));
  const page = sortEntries(next.map((entry) => (entry.id && sameContent(shown.get(entry.id), entry) ? shown.get(entry.id) : entry))).slice(-CHAT_LENGTH);
  return page.length === current.length && page.every((entry, index) => entry === current[index]) ? current : page;
}

function sortEntries(entries) {
  return [...entries].sort((left, right) => {
    const leftTime = new Date(left?.createdAt || 0).valueOf();
    const rightTime = new Date(right?.createdAt || 0).valueOf();
    return leftTime - rightTime;
  });
}

function terminalDungeonReplay(entries = []) {
  for (let index = entries.length - 1; index >= 0; index -= 1) {
    const entry = entries[index];
    const replay = entry?.metadata?.battleReplay;
    if (replay?.kind !== 'simple-dungeon-battle' || !['victory', 'defeat'].includes(replay.status)) continue;
    return { id: replay.battleId || replay.runId || entry.id || null, replay };
  }
  return null;
}

function latestDungeonReplay(entries = []) {
  for (let index = entries.length - 1; index >= 0; index -= 1) {
    const entry = entries[index];
    const replay = entry?.metadata?.battleReplay;
    if (replay?.kind !== 'simple-dungeon-battle') continue;
    return { id: replay.battleId || replay.runId || entry.id || null, replay };
  }
  return null;
}

function newestHuntId(entries, playerId) {
  return entries.findLast((entry) => entry.eventType === 'HuntResolved' && entry.actorPlayerId === playerId)?.id || null;
}

function dashboardBeforeDungeonReplay(dashboard, replayReference, completedIds) {
  const replay = replayReference?.replay;
  if (!dashboard || !replayReference?.id || completedIds.has(replayReference.id)) return dashboard;
  const startHpByPlayerId = new Map((replay?.players || []).map((player) => {
    const id = String(player.playerId || player.id || '');
    const hp = Number(player.startingHp ?? player.hp?.initial ?? player.hp);
    return [id, Number.isFinite(hp) ? hp : null];
  }).filter(([id, hp]) => id && hp !== null));
  const viewerId = String(dashboard.character?.id || '');
  const startingHp = startHpByPlayerId.get(viewerId);
  if (startingHp === undefined) return dashboard;

  const maskParticipant = (participant) => {
    if (!participant) return participant;
    const hp = startHpByPlayerId.get(String(participant.playerId || participant.id || ''));
    return hp === undefined ? participant : { ...participant, hp };
  };
  const run = dashboard.activeRun && String(dashboard.activeRun.id) === String(replay.runId)
    ? {
      ...dashboard.activeRun,
      participants: (dashboard.activeRun.participants || []).map(maskParticipant),
      viewer: maskParticipant(dashboard.activeRun.viewer),
    }
    : dashboard.activeRun;

  return {
    ...dashboard,
    character: { ...dashboard.character, currentHealth: startingHp },
    activeRun: run,
  };
}

function pendingAreaUnlockReplay(entries, viewerId, completedIds) {
  const terminal = terminalDungeonReplay(entries);
  if (!terminal?.id || completedIds.has(terminal.id)) return null;
  const unlock = terminal.replay.areaUnlocks?.find((candidate) => String(candidate.playerId) === String(viewerId));
  const areaNumber = Number(unlock?.areaNumber);
  return Number.isInteger(areaNumber) && areaNumber > 1
    ? { replayId: terminal.id, areaNumber }
    : null;
}

function areaProjectionBeforeReplay(areas, areaNumber) {
  const gatedNumber = Math.floor(Number(areaNumber));
  const currentNumber = Number(areas?.currentAreaNumber || 1);
  if (!areas || !Number.isInteger(gatedNumber) || gatedNumber < 1 || gatedNumber <= currentNumber) return areas;

  const candidate = (areas.areas || []).find((area) => Number(area.number) === gatedNumber)
    || (Number(areas.nextLockedArea?.number) === gatedNumber ? areas.nextLockedArea : null);
  if (!candidate) return areas;
  const visibleAreas = (areas.areas || []).filter((area) => Number(area.number) < gatedNumber);
  const previousFrontier = visibleAreas.at(-1) || areas.highestUnlockedArea;
  return {
    ...areas,
    highestUnlockedArea: previousFrontier,
    highestUnlockedAreaNumber: Math.max(1, gatedNumber - 1),
    areas: visibleAreas,
    nextLockedArea: {
      ...candidate,
      unlocked: false,
      locked: true,
      lockReason: 'Battle replay in progress. Travel opens when playback ends.',
      progressionChallenge: null,
    },
  };
}

export function GameShellApp() {
  // Drawn at once from the last visit; the first answer below replaces all of it.
  const [snapshot] = useState(readSnapshot);
  const [dashboard, setDashboard] = useState(snapshot?.dashboard || null);
  const [assets, setAssets] = useState([]);
  const [entries, setEntries] = useState(snapshot?.entries || []);
  const [areas, setAreas] = useState(snapshot?.areas || null);
  const [quests, setQuests] = useState(snapshot?.quests || null);
  const [shop, setShop] = useState(snapshot?.shop || null);
  // False while only the picture from the last visit is on screen.
  const loadNowRef = useRef(null);
  const loadedRef = useRef(false);
  const [panel, setPanel] = useState(null);
  const [resumeItems, setResumeItems] = useState([]);
  // Your HP and Gold from before a Hunt, shown until its fight has played.
  const [beforeHunt, setBeforeHunt] = useState(null);
  const [shownFightIds, setShownFightIds] = useState(() => new Set());
  const markFightShown = useCallback((id) => setShownFightIds((current) => current.has(id) ? current : new Set([...current, id])), []);
  const [blackjack, setBlackjack] = useState(null);
  const blackjackRef = useRef(null);
  blackjackRef.current = blackjack;
  const [tablesInView, setTablesInView] = useState([]);
  // The same hand can be on two cards at once, so each card speaks for itself.
  const reportTable = useCallback((card, roundId) => setTablesInView((current) => {
    const others = current.filter((seen) => seen.card !== card);
    return roundId ? [...others, { card, roundId }] : others.length === current.length ? current : others;
  }), []);
  const missedRef = useRef(false);
  const [suspenseGold, setSuspenseGold] = useState(null);
  const [completedDungeonReplayIds, setCompletedDungeonReplayIds] = useState(() => new Set());
  const [presentationReplay, setPresentationReplay] = useState(null);
  const [pendingReplayAreaUnlock, setPendingReplayAreaUnlock] = useState(null);
  const [connected, setConnected] = useState(false);
  const [busy, setBusy] = useState(false);
  const [pendingCommand, setPendingCommand] = useState('');
  const [error, setError] = useState('');
  // Results shown before the server has confirmed them, and the queue that confirms them in order.
  const [guesses, setGuesses] = useState([]);
  const guessesRef = useRef([]);
  const quickQueueRef = useRef(Promise.resolve());
  // A Dungeon run or Auto-Hunt holds the team, so the server may refuse what normally always works.
  const activityRef = useRef(false);
  const busyRef = useRef(false);
  const panelRef = useRef(null);
  const connectedRef = useRef(false);
  const dashboardRef = useRef(snapshot?.dashboard || null);
  const completedDungeonReplayIdsRef = useRef(new Set());
  const pendingReplayAreaUnlockRef = useRef(null);
  const deferredWorldRefreshRef = useRef(false);
  const refreshWorldRef = useRef(null);
  // Reads and commands take a number. A slower, older read never replaces a newer answer.
  const turnRef = useRef(0);
  const shownTurnRef = useRef(0);

  useEffect(() => { busyRef.current = busy; }, [busy]);
  useEffect(() => { panelRef.current = panel; }, [panel]);
  useEffect(() => { connectedRef.current = connected; }, [connected]);

  const mergeEntry = useCallback((entry) => {
    if (!entry) return;
    const unlockGate = pendingAreaUnlockReplay([entry], dashboardRef.current?.character?.id, completedDungeonReplayIdsRef.current);
    if (unlockGate) {
      pendingReplayAreaUnlockRef.current = unlockGate;
      setPendingReplayAreaUnlock(unlockGate);
    }
    setEntries((current) => {
      // Most entries arrive twice, live and with the next check. Keeping the same list spares the phone a redraw.
      if (entry.id && sameContent(current.find((candidate) => candidate.id === entry.id), entry)) return current;
      const byId = new Map(current.map((candidate) => [candidate.id || `${candidate.createdAt}-${candidate.body}`, candidate]));
      byId.set(entry.id || `${entry.createdAt}-${entry.body}`, entry);
      // Older messages the player asked for stay.
      return sortEntries([...byId.values()]).slice(-Math.max(CHAT_LENGTH, current.length));
    });
  }, []);

  const markDungeonReplayComplete = useCallback((replayId) => {
    if (!replayId) return;
    completedDungeonReplayIdsRef.current.add(replayId);
    setCompletedDungeonReplayIds((current) => current.has(replayId) ? current : new Set([...current, replayId]));
    if (pendingReplayAreaUnlockRef.current?.replayId === replayId) {
      pendingReplayAreaUnlockRef.current = null;
      setPendingReplayAreaUnlock(null);
      if (deferredWorldRefreshRef.current) {
        deferredWorldRefreshRef.current = false;
        refreshWorldRef.current?.().catch(() => {});
      }
    }
  }, []);

  const applyPayload = useCallback((payload) => {
    if (!payload || typeof payload !== 'object') return;
    const replay = payload.battleReplay;
    if (replay?.kind === 'simple-dungeon-battle') {
      const nextPresentationReplay = { id: replay.battleId || replay.runId || null, replay };
      if (nextPresentationReplay.id) {
        setPresentationReplay(nextPresentationReplay);
      }
    }
    const nextDashboard = payload.dashboard || (payload.character && payload.inventory ? payload : null);
    if (nextDashboard) {
      shownTurnRef.current = ++turnRef.current;
      // Some commands answer with only part of the dashboard. Keep the rest.
      dashboardRef.current = { ...dashboardRef.current, ...nextDashboard };
      setDashboard((current) => ({ ...current, ...nextDashboard }));
    }
    payload.entries?.forEach?.(mergeEntry);
    if (payload.entry?.id) mergeEntry(payload.entry);
    if (payload.blackjack) setBlackjack(payload.blackjack);
    const carried = (payload.blackjack || payload.coinflip || payload.slots)?.carriedGold;
    if (Number.isFinite(carried) && !nextDashboard) {
      const paid = (current) => (current ? { ...current, character: { ...current.character, gold: carried, threadDust: carried } } : current);
      shownTurnRef.current = ++turnRef.current;
      dashboardRef.current = paid(dashboardRef.current);
      setDashboard(paid);
    }
    if (payload.shop) setShop(payload.shop);
    if (payload.quests) setQuests(payload.quests);
    if (payload.area) setAreas(payload.area);
    if (Object.prototype.hasOwnProperty.call(payload, 'party')) setDashboard((current) => current ? { ...current, party: payload.party } : current);
    if (payload.run?.id) setDashboard((current) => current ? { ...current, activeRun: payload.run } : current);
    if (payload.state?.id && payload.state?.participants) setDashboard((current) => current ? { ...current, activeRun: payload.state } : current);
  }, [mergeEntry]);

  // Unfinished activities. An open Gold games card also follows hands played in another tab.
  const refreshResume = useCallback(async () => {
    const [resume, seen] = await Promise.all([getResume(), panelRef.current?.kind === 'gambling' ? getGambling() : null]);
    syncServerClock(resume.serverTime);
    setResumeItems(resume.items || []);
    activityRef.current = (resume.items || []).some((item) => ['dungeon-run', 'auto-hunt'].includes(item.kind));
    // An open hand is fetched before it is asked for, so its card and buttons answer on the tap.
    const hand = (resume.items || []).find((item) => item.kind === 'blackjack');
    const gambling = seen || (hand && blackjackRef.current?.round?.id !== hand.id ? await getGambling() : null);
    if (gambling) setBlackjack(gambling.blackjack);
  }, []);

  // Someone else may be signed in by now, for example from another tab. Nothing on this screen is theirs.
  const startAgainForAnotherPlayer = useCallback((nextDashboard) => {
    const shownId = dashboardRef.current?.character?.id;
    const nextId = nextDashboard?.character?.id;
    if (!shownId || !nextId || shownId === nextId) return false;
    loadedRef.current = false;
    clearSnapshot();
    window.location.reload();
    return true;
  }, []);

  // `includeStream: 'latest'` tops the chat up. The socket already delivered the rest.
  const refresh = useCallback(async ({ includeStream = true, resume = true } = {}) => {
    const turn = ++turnRef.current;
    const latestOnly = includeStream === 'latest' && connectedRef.current;
    const [nextDashboard, nextStream] = await Promise.all([
      getDashboard(),
      includeStream ? getStream({ limit: latestOnly ? 5 : CHAT_LENGTH }) : Promise.resolve(null),
      resume ? refreshResume().catch(() => {}) : null,
    ]);
    if (startAgainForAnotherPlayer(nextDashboard)) return;
    // While a tap is still being confirmed, its own reply is the one that counts.
    if (turn > shownTurnRef.current && !guessesRef.current.length) {
      shownTurnRef.current = turn;
      dashboardRef.current = nextDashboard;
      setDashboard(nextDashboard);
    }
    if (latestOnly) nextStream?.entries?.forEach(mergeEntry);
    else if (nextStream?.entries) {
      const sortedEntries = sortEntries(nextStream.entries);
      const unlockGate = pendingAreaUnlockReplay(sortedEntries, nextDashboard?.character?.id, completedDungeonReplayIdsRef.current);
      pendingReplayAreaUnlockRef.current = unlockGate;
      setPendingReplayAreaUnlock(unlockGate);
      // Keep anything the socket delivered while this page was on its way.
      const known = new Set(sortedEntries.map((entry) => entry.id));
      const newest = sortedEntries.at(-1)?.createdAt || '';
      setEntries((current) => keepKnown(current, [...sortedEntries, ...current.filter((entry) => !known.has(entry.id) && entry.createdAt >= newest)]));
    }
    return { dashboard: nextDashboard, stream: nextStream };
  }, [mergeEntry, refreshResume]);

  const refreshWorld = useCallback(async () => {
    if (pendingReplayAreaUnlockRef.current) {
      deferredWorldRefreshRef.current = true;
      return null;
    }
    const [areaPayload, questPayload] = await Promise.all([getAreas(), getQuests()]);
    setAreas(areaPayload?.area || null);
    setQuests(questPayload || null);
  }, []);
  refreshWorldRef.current = refreshWorld;

  // The socket brings the chat, so only a notice from elsewhere (`stream`) tops it up.
  const check = useQuietCheck(async ({ resume = false, world = false, stream = false }) => {
    await refresh({ includeStream: stream ? 'latest' : !connectedRef.current, resume });
    if (world) await refreshWorld();
  });

  const recordCommand = useCallback(async (command) => {
    const text = String(command || '').trim();
    if (!text) return null;
    try {
      const parsed = normalizeCommand(text);
      const payload = parsed.name === 'inventory'
        ? await postInventoryView()
        : parsed.name === 'status'
          ? await postStatusView()
          : parsed.name === 'shop'
            ? await postShopView()
            : await postStreamMessage(text);
      applyPayload(payload);
      return payload?.entry || null;
    } catch (caught) {
      setError(caught.message);
      return null;
    }
  }, [applyPayload]);

  useEffect(() => {
    let cancelled = false;
    let retry = null;
    refreshResume().catch(() => {});
    const load = () => {
      const turn = ++turnRef.current;
      // The art list is usually on the phone already, so figures do not wait for the rest.
      const art = getVisualAssets();
      art.then((payload) => { if (!cancelled) setAssets(payload?.assets || []); }).catch(() => {});
      return Promise.all([getDashboard(), art, getStream({ limit: CHAT_LENGTH }), getAreas(), getQuests(), getShop()])
      .then(([nextDashboard, , streamPayload, areaPayload, questPayload, shopPayload]) => {
        if (cancelled || startAgainForAnotherPlayer(nextDashboard)) return;
        if (retry !== null) setError('');
        loadedRef.current = true;
        rememberEntry(nextDashboard);
        // A command given to the picture from the last visit may already have a newer answer.
        const newest = turn > shownTurnRef.current && !guessesRef.current.length;
        if (newest) {
          shownTurnRef.current = turn;
          dashboardRef.current = nextDashboard;
          setDashboard(nextDashboard);
        }
        const initialEntries = sortEntries(streamPayload?.entries || []);
        const unlockGate = pendingAreaUnlockReplay(initialEntries, nextDashboard?.character?.id, completedDungeonReplayIdsRef.current);
        pendingReplayAreaUnlockRef.current = unlockGate;
        setPendingReplayAreaUnlock(unlockGate);
        setEntries((current) => {
          const known = new Set(initialEntries.map((entry) => entry.id));
          const last = initialEntries.at(-1)?.createdAt || '';
          return keepKnown(current, [...initialEntries, ...current.filter((entry) => !known.has(entry.id) && entry.createdAt > last)]);
        });
        setAreas(areaPayload?.area || null);
        setQuests(questPayload || null);
        setShop(shopPayload || null);
      })
      .catch((caught) => {
        if (cancelled) return;
        if (caught?.status === 401) { signedOut(); return; }
        setError('The game did not answer. Trying again…');
        retry = window.setTimeout(() => { loadNowRef.current = null; load(); }, RETRY_LOAD_MS);
        // The live connection may be back first, as when the server restarts for an update.
        loadNowRef.current = () => { loadNowRef.current = null; window.clearTimeout(retry); load(); };
      });
    };
    load();
    return () => { cancelled = true; loadNowRef.current = null; window.clearTimeout(retry); };
  }, [refreshResume]);

  useEffect(() => {
    let closed = false;
    let firstConnection = true;
    let closeSocket = () => {};
    closeSocket = connectRealtime((message) => {
      if (closed) return;
      if (message.type === 'street') street.receive(message);
      if (message.type === 'raid') raidLive.receive(message);
      if (message.type === 'stream_entry') { mergeEntry(message.entry); acts.heard(message.entry); }
      if (message.type === 'state_changed' && tellLiveChange(message)) {
        if (busyRef.current || guessesRef.current.length) {
          // The reply on its way covers this player's own change, not a friend's.
          if (message.by && message.by !== dashboardRef.current?.character?.id) missedRef.current = true;
          return;
        }
        const needsWorldRefresh = ['AreaUnlocked', 'AreaTraveled', 'QuestAccepted', 'QuestProgressed', 'QuestCompleted', 'QuestClaimed', 'DungeonCompleted', 'NpcInteracted'].includes(message.eventType);
        check({ stream: true, resume: true, ...(needsWorldRefresh ? { world: true } : {}) });
      }
    }, (nextConnected) => {
      if (closed) return;
      setConnected(nextConnected);
      connectedRef.current = nextConnected;
      if (!nextConnected) street.clear();
      // The first load is already on its way. Later connections catch up on what was missed.
      if (nextConnected && !firstConnection) lookForNewVersion();
      if (nextConnected) loadNowRef.current?.();
      if (nextConnected && !busyRef.current) refresh({ includeStream: firstConnection ? 'latest' : true }).catch(() => {});
      if (nextConnected) firstConnection = false;
    });
    let asked = Date.now();
    const ask = () => {
      if (busyRef.current || guessesRef.current.length || document.hidden) return;
      asked = Date.now();
      refresh({ includeStream: !connectedRef.current }).catch(() => {});
    };
    const fallback = window.setInterval(() => {
      // Nothing announces that a fallen Hero is back on their feet, so that is asked for often.
      const waiting = !connectedRef.current || Number(dashboardRef.current?.character?.currentHealth) === 0;
      if (Date.now() - asked >= (waiting ? POLL_MS : POLL_CONNECTED_MS) - 50) ask();
    }, POLL_MS);
    // Coming back to the game shows the truth at once, not at the next tick.
    const returned = () => { if (!document.hidden && Date.now() - asked > 2000) ask(); };
    document.addEventListener('visibilitychange', returned);
    return () => { closed = true; closeSocket(); window.clearInterval(fallback); document.removeEventListener('visibilitychange', returned); };
  }, [check, mergeEntry, refresh]);

  useEffect(() => {
    if (!missedRef.current || busy || guesses.length) return;
    missedRef.current = false;
    check({ stream: true, resume: true });
  }, [busy, check, guesses.length]);

  useEffect(() => { if (loadedRef.current) getReady({ areas, assets }); }, [areas, assets]);

  // Kept a moment after the last change, and at once when the game is put away.
  const latestRef = useRef(null);
  latestRef.current = { dashboard, entries, areas, quests, shop };
  useEffect(() => {
    const save = () => { if (loadedRef.current) writeSnapshot(latestRef.current); };
    const hide = () => { if (document.hidden) save(); };
    const timer = window.setTimeout(save, 1500);
    document.addEventListener('visibilitychange', hide);
    window.addEventListener('pagehide', save);
    return () => { window.clearTimeout(timer); document.removeEventListener('visibilitychange', hide); window.removeEventListener('pagehide', save); };
  }, [dashboard, entries, areas, quests, shop]);

  /** A message, or a command that only posts a card. It shows the same waiting state as any other, and a double tap posts once. */
  const postCommand = useCallback(async (command, waiting = command) => {
    if (busyRef.current) return null;
    busyRef.current = true;
    setBusy(true);
    setPendingCommand(waiting);
    try { return await recordCommand(command); } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }, [recordCommand]);

  /** Notes a command in the chat without holding the player up. A double tap notes it once. */
  const notingRef = useRef(new Set());
  const noteCommand = useCallback((command) => {
    if (notingRef.current.has(command)) return;
    notingRef.current.add(command);
    recordCommand(command).finally(() => notingRef.current.delete(command));
  }, [recordCommand]);

  /** Shows the result now and confirms it behind the scenes. Several taps queue up and are sent in order. */
  const quickRequest = useCallback((path, options, guess) => {
    const settle = () => {
      guessesRef.current = guessesRef.current.filter((entry) => entry !== guess);
      setGuesses(guessesRef.current);
    };
    guessesRef.current = [...guessesRef.current, guess];
    setGuesses(guessesRef.current);
    setError('');
    setBeforeHunt(null);
    const sent = quickQueueRef.current.then(() => api(path, options)).then((payload) => {
      settle();
      applyPayload(payload);
      if (!connectedRef.current && !guessesRef.current.length) refresh({ includeStream: true }).catch(() => {});
      return payload;
    }, async (caught) => {
      settle();
      setError(caught.message);
      await refresh({ includeStream: 'latest' }).catch(() => {});
      return null;
    });
    quickQueueRef.current = sent;
    return sent;
  }, [applyPayload, refresh]);

  // `onError` may turn a refusal into something the player can act on by returning true.
  const request = useCallback(async (command, path, { onError, ...options } = {}) => {
    if (busyRef.current) return null;
    busyRef.current = true;
    setBusy(true);
    setPendingCommand(command);
    setError('');
    if (path !== '/api/hunt') setBeforeHunt(null);
    try {
      // A potion still being confirmed goes first, so the server sees the taps in order.
      await quickQueueRef.current;
      const payload = await api(path, options);
      applyPayload(payload);
      const changesWorld = /^\/api\/(?:hunt|adventure|runs\/|dungeons\/|areas\/|quests\/|towns\/)/.test(path);
      if ((payload?.dashboard || payload?.entry) && !changesPlaces(path)) {
        // The reply already holds the new state. Everything else can catch up without holding the player.
        const told = payload.dashboard && TELLS_WORLD.test(path);
        refresh({ includeStream: 'latest' }).then(() => (changesWorld && !told ? refreshWorld() : null)).catch(() => {});
      } else {
        await Promise.all([refresh({ includeStream: 'latest' }), changesWorld ? refreshWorld() : null]);
      }
      if (path.startsWith('/api/shop/purchases/')) {
        postShopView().then(applyPayload).catch(() => {});
      }
      return payload;
    } catch (caught) {
      if (!onError?.(caught)) setError(caught.message);
      await refresh({ includeStream: true }).catch(() => {});
      return null;
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }, [applyPayload, mergeEntry, refresh, refreshWorld]);

  /** Drinks a potion, by id or name. The HP bar moves on the tap; when it cannot, the server explains why. */
  const heal = useCallback((choice = null) => {
    if (busyRef.current) return null;
    const shown = withGuesses(dashboardRef.current, guessesRef.current);
    const wanted = String(choice || '').toLowerCase();
    const potion = choice ? shown?.character?.potions?.find((entry) => entry.id === choice || String(entry.shortName || '').toLowerCase() === wanted) : null;
    const options = { method: 'POST', headers: { 'Idempotency-Key': commandKey('shell-potion') }, ...(choice ? { body: JSON.stringify({ potion: potion?.id || choice }) } : {}) };
    const guess = (choice && !potion) || activityRef.current ? null : guessPotion(shown, potion?.id);
    return guess ? quickRequest('/api/recovery/potion', options, guess) : request('heal', '/api/recovery/potion', options);
  }, [quickRequest, request]);

  const shopRef = useRef(null);
  shopRef.current = shop;
  /** Shows a sure result on the tap, or falls back to an ordinary command when only the server can answer. */
  const quickCommand = useCallback((command, path, guessFrom, options = {}) => {
    if (busyRef.current) return null;
    const seen = { dashboard: withGuesses(dashboardRef.current, guessesRef.current), shop: withGuesses(shopRef.current, guessesRef.current, 'shop') };
    const guess = activityRef.current ? null : guessFrom(seen);
    return guess ? quickRequest(path, { method: 'POST', ...options }, guess) : request(command, path, { method: 'POST', ...options });
  }, [quickRequest, request]);
  const quick = useMemo(() => ({
    bank: (kind, amount) => quickCommand(`bank ${kind} ${amount}`, `/api/shop/purchases/bank-${kind}-${amount}`, (seen) => guessBank(seen, kind, amount)),
    buy: (offer, count = 1) => quickCommand(`buy ${offer.name}`, `/api/shop/purchases/${encodeURIComponent(offer.sku)}`, (seen) => guessPurchase(seen, offer, count), count > 1 ? { body: JSON.stringify({ count }) } : {}),
    sell: (items) => quickCommand(`sell ${items.length === 1 ? items[0].name : `${items.length} items`}`, '/api/items/sell', (seen) => guessSell(seen, items), { headers: { 'Idempotency-Key': commandKey('sell') }, body: JSON.stringify({ itemIds: items.map((item) => item.id), gold: items.reduce((sum, item) => sum + item.sellValue, 0) }) }),
    wearBest: (changes) => quickCommand('equip your best', '/api/items/wear-best', (seen) => guessWearBest(seen, changes), { headers: { 'Idempotency-Key': commandKey('best') } }),
    upgrade: (item) => quickCommand(`upgrade ${item.name}`, `/api/items/${encodeURIComponent(item.id)}/upgrade`, (seen) => guessUpgrade(seen, item)),
    lock: (item, locked) => quickCommand(`${locked ? 'lock' : 'unlock'} ${item.name}`, `/api/items/${encodeURIComponent(item.id)}/lock`, () => guessLock(item, locked), { body: JSON.stringify({ locked }) }),
    equip: (item) => quickCommand(`equip ${item.name}`, `/api/items/${encodeURIComponent(item.id)}/equip`, (seen) => guessEquip(seen, item)),
    askDuel: (player) => quickCommand(`ask ${player.name}`, '/api/duel-challenges', () => guessDuelAsked(player), { headers: { 'Idempotency-Key': commandKey('duel-ask') }, body: JSON.stringify({ playerId: player.id }) }),
    declineDuel: (challenge) => quickCommand(`not now ${challenge.player.name}`, `/api/duel-challenges/${encodeURIComponent(challenge.id)}/decline`, () => guessDuelGone(challenge.id), { headers: { 'Idempotency-Key': commandKey('duel-no') } }),
    cancelDuel: (challenge) => quickCommand(`take back ${challenge.player.name}`, `/api/duel-challenges/${encodeURIComponent(challenge.id)}/cancel`, () => guessDuelGone(challenge.id), { headers: { 'Idempotency-Key': commandKey('duel-back') } }),
    acceptQuest: (quest) => quickCommand(`accept quest ${quest.title}`, `/api/quests/${encodeURIComponent(quest.id)}/accept`, () => guessQuestAccepted(quest.id)),
    // Neither touches what a Dungeon or Auto-Hunt holds, so they never wait for one.
    look: (look) => quickRequest('/api/hero/look', { method: 'POST', headers: { 'Idempotency-Key': commandKey('hero-look') }, body: JSON.stringify({ lookId: look.id }) }, guessLook(look)),
    title: (title) => quickRequest('/api/hero/title', { method: 'POST', headers: { 'Idempotency-Key': commandKey('hero-title') }, body: JSON.stringify({ titleId: title?.id || null }) }, guessTitle(title)),
  }), [quickCommand, quickRequest]);

  const acceptDuel = useCallback((challenge) => request(`duel ${challenge.player.name}`, `/api/duel-challenges/${encodeURIComponent(challenge.id)}/accept`, { method: 'POST', headers: { 'Idempotency-Key': commandKey('duel-yes') } }), [request]);
  const forgetDuel = useCallback((id) => setDashboard((current) => guessDuelGone(id)(current)), []);
  const forgetTitles = useCallback(() => {
    setDashboard(guessTitlesSeen().dashboard);
    api('/api/hero/titles/seen', { method: 'POST' }).catch(() => {});
  }, []);

  const requestFromView = useCallback(async (command, path, options = {}) => {
    const payload = await request(command, path, options);
    const mutatingRequest = ['POST', 'PUT', 'PATCH', 'DELETE'].includes(String(options.method || 'GET').toUpperCase());
    if (payload !== null && mutatingRequest) setPanel(null);
    return payload;
  }, [request]);

  const openGambling = useCallback(async (game = null) => {
    setPanel({ kind: 'gambling', data: { game, key: commandKey('games') } });
    try { setBlackjack((await getGambling()).blackjack); } catch (caught) { setError(caught.message); }
  }, []);

  const offerRecovery = useCallback((command) => (caught) => {
    if (!/^too_wounded_to_(hunt|adventure)$/.test(caught.code || '')) return false;
    setPanel({ kind: 'recovery', data: { command } });
    return true;
  }, []);

  // What the phone already knows opens on the tap. The server's copy replaces it a moment later.
  const openResource = useCallback(async (kind, command, known, loader, setter, { data, note = true } = {}) => {
    if (busyRef.current) return;
    setError('');
    const load = async () => {
      const payload = await loader();
      setter(payload?.area || payload?.shop || payload);
    };
    if (known) {
      setPanel({ kind, data });
      if (note) noteCommand(command);
      load().catch(() => {});
      return;
    }
    busyRef.current = true;
    setBusy(true);
    setPendingCommand(command);
    try {
      if (note) noteCommand(command);
      await load();
      setPanel({ kind, data });
    } catch (caught) {
      setError(caught.message);
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }, [noteCommand]);

  // `keepPanel` leaves the Gold games card open so the next play is one tap away.
  const handleCommand = useCallback(async (input, { keepPanel = false } = {}) => {
    const parsed = normalizeCommand(input);
    if (!parsed.name || busyRef.current) return;
    setError('');
    if (isPlainChat(parsed)) return Boolean(await postCommand(parsed.raw, 'say'));
    switch (parsed.name) {
      case 'status':
      case 'inventory':
        await postCommand(parsed.raw);
        setPanel(null);
        break;
      case 'help':
      case 'party':
      case 'dungeon':
      case 'world':
      case 'honey':
      case 'codex':
        setPanel({ kind: parsed.name });
        noteCommand(parsed.raw);
        break;
      case 'gambling':
      case 'casino':
      case 'blackjack':
      case 'hit':
      case 'stand':
      case 'coinflip':
      case 'slots': {
        const wager = Number(parsed.args[0]);
        const needsChoice = parsed.args.length < (parsed.name === 'coinflip' ? 2 : 1);
        if (['gambling', 'casino'].includes(parsed.name) || (!['hit', 'stand'].includes(parsed.name) && needsChoice)) {
          await openGambling(['blackjack', 'coinflip', 'slots'].includes(parsed.name) ? parsed.name : null);
          break;
        }
        const post = (path, body, { onError, key = commandKey(`shell-${parsed.name}`) } = {}) => request(parsed.raw, `/api/gambling/${path}`, { method: 'POST', headers: { 'Idempotency-Key': key }, ...(body ? { body: JSON.stringify(body) } : {}), onError });
        if (parsed.name === 'hit' || parsed.name === 'stand') {
          let round = blackjackRef.current?.round;
          if (round?.status !== 'active') {
            try { round = (await getGambling()).blackjack?.round || null; } catch (caught) { setError(caught.message); break; }
          }
          if (!round) {
            await refresh().catch(() => {});
            await openGambling('blackjack');
            setError('You have no open Blackjack hand. Choose a wager to deal.');
            break;
          }
          // Keyed by the cards on the table, so racing taps or tabs replay one action.
          let over = false;
          await post(`blackjack/${encodeURIComponent(round.id)}/${parsed.name}`, null, { key: `shell-${parsed.name}-${round.id}-${round.playerHand.length}`, onError: (caught) => { over = /^blackjack_round_/.test(caught.code || ''); return over; } });
          if (over) {
            await openGambling('blackjack');
            setError('That hand is already over. Choose a wager to deal.');
          } else setPanel(null);
          break;
        }
        if (parsed.name === 'blackjack') {
          let openHand = null;
          const dealt = await post('blackjack', { wager }, { onError: (caught) => { openHand = caught.code === 'blackjack_round_active' ? caught.payload?.blackjack : null; return Boolean(openHand); } });
          if (openHand) await openGambling('blackjack');
          else if (dealt || !keepPanel) setPanel(null);
          break;
        }
        const choiceToken = String(parsed.args[1] || '').toLowerCase();
        const choice = choiceToken === 'h' ? 'heads' : choiceToken === 't' ? 'tails' : parsed.args[1];
        const result = await post(parsed.name, parsed.name === 'coinflip' ? { wager, choice } : { wager });
        if (!keepPanel) setPanel(null);
        else if (result) setPanel((current) => ({ kind: 'gambling', data: { ...current?.data, game: parsed.name, result: { ...current?.data?.result, [parsed.name]: result[parsed.name] } } }));
        break;
      }
      case 'news':
        openPlayView({ view: 'news' });
        break;
      case 'recovery':
        setPanel({ kind: 'recovery', data: { command: 'hunt' } });
        break;
      case 'leaderboard':
        await openResource('leaderboard', parsed.raw, areas, getAreas, setAreas);
        break;
      case 'profile': {
        await openResource('leaderboard', parsed.raw, areas, getAreas, setAreas, { data: { profileQuery: parsed.args.join(' ') }, note: false });
        break;
      }
      case 'shop':
        await request(parsed.raw, '/api/stream/shop-view', { method: 'POST' });
        setPanel(null);
        break;
      case 'bank':
        await openResource('bank', parsed.raw, shop, getShop, setShop);
        break;
      case 'area':
        await openResource('area', parsed.raw, areas, getAreas, (payload) => setAreas(payload?.area || payload));
        break;
      case 'talk':
      case 'speak': {
        const targetName = parsed.args.join(' ').replace(/^(to|with)\s+/i, '').trim();
        if (!targetName) {
          setPanel({ kind: 'area' });
          setError('Type talk <NPC name> to speak with someone in this Town.');
          break;
        }
        let townData = areas;
        if (!townData?.towns) {
          try {
            const payload = await getAreas();
            townData = payload?.area || payload;
            setAreas(townData);
          } catch (caught) {
            setError(caught.message);
            break;
          }
        }
        const normalizeName = (value) => String(value || '').normalize('NFKC').trim().toLocaleLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ');
        const requested = normalizeName(targetName);
        const candidates = (townData?.towns || []).flatMap((town) => (town.npcs || []).map((npc) => ({ town, npc })));
        const match = candidates.find(({ npc }) => normalizeName(npc.name) === requested || normalizeName(npc.id) === requested)
          || candidates.find(({ npc }) => normalizeName(npc.name).startsWith(requested));
        if (!match) {
          setPanel({ kind: 'area' });
          setError(`No Town resident named “${targetName}” is available here. Open Area to see who you can talk to.`);
          break;
        }
        await request(parsed.raw, `/api/towns/${encodeURIComponent(match.town.id)}/npcs/${encodeURIComponent(match.npc.id)}/interact`, { method: 'POST' });
        setPanel(null);
        break;
      }
      case 'quest':
        await openResource('quest', parsed.raw, quests, getQuests, setQuests);
        break;
      case 'hunt': {
        setBeforeHunt({ character: dashboard?.character, huntStreak: dashboard?.huntStreak, dailyGoals: dashboard?.dailyGoals, huntId: newestHuntId(entries, dashboard?.character?.id) });
        const payload = await request(parsed.raw, '/api/hunt', { method: 'POST', onError: offerRecovery('hunt') });
        if (payload) setPanel(null);
        else setBeforeHunt(null);
        break;
      }
      case 'adventure': {
        const payload = await request(parsed.raw, '/api/adventure', { method: 'POST', onError: offerRecovery('adventure') });
        if (payload) setPanel(null);
        break;
      }
      case 'heal': {
        const activeRun = dashboard?.activeRun;
        if (!(activeRun?.simpleCombat && activeRun.phase === 'between_encounter')) {
          heal(parsed.args[0] || null);
          break;
        }
        await request(parsed.raw, `/api/runs/${encodeURIComponent(activeRun.id)}/potion`, {
          method: 'POST',
          headers: { 'Idempotency-Key': commandKey('shell-potion') },
          ...(parsed.args[0] ? { body: JSON.stringify({ potion: parsed.args[0] }) } : {}),
        });
        break;
      }
      case 'continue':
      case 'retreat':
      case 'attack':
      case 'guard':
      case 'interrupt':
      case 'mend':
      case 'revive': {
        const run = dashboard?.activeRun;
        if (!run?.id) {
          await postCommand(parsed.raw);
          setPanel({ kind: 'dungeon' });
          setError('Open a Dungeon and start a run before taking that action.');
          break;
        }
        const options = { method: 'POST', headers: { 'Idempotency-Key': commandKey(`shell-${parsed.name}`) } };
        const payload = await request(parsed.raw, `/api/runs/${encodeURIComponent(run.id)}/${parsed.name}`, options);
        break;
      }
      default:
        await postCommand(parsed.raw);
        setPanel({ kind: 'help' });
        setError(`Unknown command “${parsed.name}”. Try help.`);
        break;
    }
  }, [areas, dashboard, heal, noteCommand, offerRecovery, openGambling, openResource, postCommand, quests, refresh, request, shop]);

  const loadEarlier = useCallback(async () => {
    const before = entries[0]?.id;
    if (!before || busyRef.current) return;
    try {
      const payload = await getStream({ limit: CHAT_LENGTH, before });
      setEntries((current) => sortEntries([...(payload.entries || []), ...current]));
    } catch (caught) { setError(caught.message); }
  }, [entries]);

  if (!dashboard) {
    return <main className="splash" role="status"><img src="/icons/icon-192.png" alt="" width="104" height="104" />Threadbound<i />{error ? <p data-testid="stream-error">{error}</p> : null}</main>;
  }

  const terminalReplay = terminalDungeonReplay(entries);
  const terminalReplayId = terminalReplay?.id || null;
  const terminalReplayPending = Boolean(terminalReplayId && !completedDungeonReplayIds.has(terminalReplayId));
  const viewerId = dashboard?.character?.id;
  const latestReplayFromStream = latestDungeonReplay(entries);
  const activePresentationReplay = presentationReplay?.id && !completedDungeonReplayIds.has(presentationReplay.id)
    ? presentationReplay
    : latestReplayFromStream;
  const dungeonReplayPending = Boolean(activePresentationReplay?.id && !completedDungeonReplayIds.has(activePresentationReplay.id));
  const presentedDashboard = dashboardBeforeDungeonReplay(withGuesses(dashboard, guesses), activePresentationReplay, completedDungeonReplayIds);
  const huntId = newestHuntId(entries, viewerId);
  const huntPlaying = Boolean(beforeHunt?.character) && (huntId === beforeHunt.huntId || !shownFightIds.has(huntId));
  const chatDashboard = huntPlaying ? { ...presentedDashboard, character: beforeHunt.character, huntStreak: beforeHunt.huntStreak, dailyGoals: beforeHunt.dailyGoals }
    : suspenseGold !== null ? { ...presentedDashboard, character: { ...presentedDashboard.character, gold: suspenseGold, threadDust: suspenseGold } } : presentedDashboard;
  // Asks for the HP on show, so "Heal" never tells how a fight ends while it is still playing.
  const contextualActions = (() => {
    if (dashboard.activeRun) return [{ command: 'status', label: 'Status', hint: 'Your HP and gear' }];
    if (resumeItems.some((item) => item.kind === 'dungeon-run')) return [{ command: 'dungeon', label: 'Dungeon', hint: 'Your team is waiting', onOpen: openDungeonRun }, { command: 'gambling', label: 'Games', hint: 'Play for Gold' }];
    if (resumeItems.some((item) => item.kind === 'auto-hunt')) return [{ command: 'auto-hunt', label: 'Auto-Hunt', hint: 'Your team is out', onOpen: openAutoHunt }, { command: 'gambling', label: 'Games', hint: 'Play for Gold' }];
    if (Number(chatDashboard.character.currentHealth) === 0) return [{ command: 'recovery', label: 'Heal', hint: 'You have 0 HP' }, { command: 'team', label: 'Team', hint: 'Get stronger', onOpen: () => openPlayView({ view: 'team' }) }];
    if (dashboard.simpleLoop?.huntAvailable) {
      const { currentHealth, maxHealth, potions = [] } = chatDashboard.character;
      const hurt = Number(currentHealth) < Number(maxHealth) / 2;
      const potion = potions.find((entry) => entry.quantity > 0 && entry.unlocked !== false);
      // Heal takes the last place, so Hunt never moves from under the thumb.
      const last = hurt
        ? { command: 'heal-now', label: 'Heal', hint: potion ? `Potion, +${potion.heal} HP` : 'Get potions', urgent: true, onOpen: () => (potion ? void heal(potion.id) : openPlayView({ view: 'town', place: 'heal' })) }
        : { command: 'auto-hunt', label: 'Auto-Hunt', hint: 'While you are away', onOpen: openAutoHunt };
      return [{ command: 'hunt', label: 'Hunt', hurt, hint: hurt ? `Only ${currentHealth} HP left` : 'Quick battle' }, { command: 'dungeon', label: 'Dungeon', hint: 'Risk your team', onOpen: openDungeonRun }, last];
    }
    return [{ command: 'inventory', label: 'Inventory', hint: 'Gear and potions' }, { command: 'quest', label: 'Quest', hint: 'What to do next' }];
  })();
  // The streak stays a surprise until its fight has played, like the HP and Gold above.
  const streak = chatDashboard.huntStreak;
  const composerActions = contextualActions.map((action) => action.command === 'hunt' && streak?.current > 0
    ? { ...action, streak, hint: action.hurt ? action.hint : streak.winsToChest === 1 ? 'Win for a chest' : `Chest in ${streak.winsToChest} wins` } : action);
  const replayUnlock = terminalReplayPending
    ? (pendingReplayAreaUnlock?.replayId === terminalReplayId
      ? pendingReplayAreaUnlock
      : terminalReplay?.replay?.areaUnlocks?.find((unlock) => String(unlock.playerId) === String(viewerId)) || null)
    : null;
  const presentedAreas = areaProjectionBeforeReplay(areas, replayUnlock?.areaNumber);
  const shownShop = withGuesses(shop, guesses, 'shop');
  const shownQuests = withGuesses(quests, guesses, 'quests');
  // A fight on its way. The scene covers the trip, and the screen reader still hears the wait.
  const hunting = busy ? { hunt: 'hunt', adventure: 'adventure', adv: 'adventure', duel: 'duel' }[pendingCommand.replace(/^\//, '').split(' ')[0].toLowerCase()] || null : null;
  const ephemeralCard = hunting ? <HuntWaiting hero={presentedDashboard.character} kind={hunting} /> : renderGameplayPanel({ panel, blackjack, dashboard: presentedDashboard, assets, areas: presentedAreas, quests, shop, onRequest: requestFromView, onCommand: handleCommand, onPlay: (command) => handleCommand(command, { keepPanel: true }), onSuspense: setSuspenseGold, onClose: () => setPanel(null), dungeonChooserDisabled: terminalReplayPending || dungeonReplayPending, busy });
  // A hand on the table, or one that just ended, needs no way back to it. A bar for it would push the table around.
  const shownResume = resumeItems.filter((item) => item.kind !== 'blackjack' || (!tablesInView.some((seen) => seen.roundId === item.id) && !(item.id === blackjack?.round?.id && blackjack.round.status !== 'active')));
  const shell = { dashboard: presentedDashboard, assets, entries, areas: presentedAreas, quests: shownQuests, shop: shownShop, busy, hunting, quick, error, clearError: () => setError(''), request, heal, acceptDuel, forgetDuel, forgetTitles, run: handleCommand, refresh: () => refresh({ includeStream: true }).catch(() => {}), check, refreshWorld: () => refreshWorld().catch(() => {}) };
  return (
    <PlayFrame shell={shell}>
    <div className="game-shell">
      <GameTopBar dashboard={chatDashboard} areas={presentedAreas} connected={connected} onOpen={handleCommand} />
      <div className="game-shell-layout">
        <QuickRail dashboard={presentedDashboard} onCommand={handleCommand} />
        <main className="game-shell-center">
          <TableInView.Provider value={reportTable}><AdventureStream entries={entries} ephemeralCard={ephemeralCard} panel={panel} onLoadMore={loadEarlier} hasMore={false} connected={connected} viewerId={viewerId} assets={assets} areas={presentedAreas} onRequest={request} onCommand={handleCommand} onDungeonReplayComplete={markDungeonReplayComplete} onFightShown={markFightShown} busy={busy} dashboard={presentedDashboard} /></TableInView.Provider>
          <div className="game-shell-busy-slot">{busy ? <span className={hunting ? 'sr-only' : 'game-shell-busy'} role="status" data-testid="stream-busy"><span className="tb-spinner" aria-hidden="true" />{pendingCopy(pendingCommand)}</span> : null}</div>
          <ResumeBar items={shownResume} onOpen={(item) => item.kind === 'blackjack' ? openGambling('blackjack') : item.kind === 'dungeon-run' ? openDungeonRun() : item.kind === 'auto-hunt' ? openAutoHunt() : handleCommand('dungeon')} busy={busy} />
          <NextStep step={dashboard.nextStep} waiting={huntPlaying} busy={busy} onHunt={() => handleCommand('hunt')} />
          <CommandComposer onSubmit={handleCommand} busy={busy} contextualActions={composerActions} />
        </main>
        <LiveContextRail dashboard={chatDashboard} areas={presentedAreas} quests={quests} connected={connected} onCommand={handleCommand} />
      </div>
      {error ? <div className="game-shell-error" role="alert" data-testid="stream-error"><span>!</span>{error}<button type="button" onClick={() => setError('')} aria-label="Dismiss error">×</button></div> : null}
    </div>
    </PlayFrame>
  );
}

export { commandLabel };
