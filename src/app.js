import { BestiaryProjector } from './application/BestiaryProjector.js';
import { SQLiteBestiaryRepository } from './infrastructure/SQLiteBestiaryRepository.js';
import { readFile } from 'node:fs/promises';
import compression from 'compression';
import express from 'express';
import session from 'express-session';
import { commandRoutes } from './command-routes.js';
import { installDuelRoutes } from './duel-routes.js';
import { installRaidRoutes } from './raid-routes.js';
import { RaidService } from './application/RaidService.js';
import { installHeroRoutes } from './hero-routes.js';
import { createCommandReceipts } from './command-receipts.js';
import { createSignInPage } from './threaded/signInPage.js';
import { createCodeChallenge, createCodeVerifier, createOAuthState } from './oauth/pkce.js';
import { ThreadedApiError } from './threaded/ThreadedGateway.js';
import { EventBus } from './application/EventBus.js';
import { AchievementProjector } from './application/AchievementProjector.js';
import { ArcAchievementProjector } from './application/ArcAchievementProjector.js';
import { WorldHistoryProjector } from './application/WorldHistoryProjector.js';
import { CodexService } from './application/CodexService.js';
import { ArcManifestService } from './application/ArcManifestService.js';
import { ActivityStreamService } from './application/ActivityStreamService.js';
import { CombatPreviewService } from './application/CombatPreviewService.js';
import { GameService } from './application/GameService.js';
import { HuntService } from './application/HuntService.js';
import { HeroService } from './application/HeroService.js';
import { AdventureService } from './application/AdventureService.js';
import { DailyGoalService } from './application/DailyGoalService.js';
import { playerLooks } from './application/PlayerLooks.js';
import { DuelChallengeService } from './application/DuelChallengeService.js';
import { DuelService } from './application/DuelService.js';
import { ShopService } from './application/ShopService.js';
import { SimpleDungeonService } from './application/SimpleDungeonService.js';
import { HoneyPurchaseService } from './application/HoneyPurchaseService.js';
import { InventoryService } from './application/InventoryService.js';
import { PartyService } from './application/PartyService.js';
import { ArenaFormationService } from './application/ArenaFormationService.js';
import { AreaService } from './application/AreaService.js';
import { VisitService } from './application/VisitService.js';
import { TownService } from './application/TownService.js';
import { QuestService } from './application/QuestService.js';
import { ResumeService } from './application/ResumeService.js';
import { RunCommandIdempotencyService } from './application/RunCommandIdempotencyService.js';
import { QUEST_CATALOG } from './content/QuestCatalog.js';
import { isModernCharacterAsset, VISUAL_ASSETS, VISUAL_ASSET_CATALOG_VERSION } from './content/VisualAssetCatalog.js';
import { decorateRunUpgradeOffers } from './domain/RunUpgradeOfferPolicy.js';
import { RealtimeHub } from './infrastructure/RealtimeHub.js';
import { SQLiteActivityStreamRepository } from './infrastructure/SQLiteActivityStreamRepository.js';
import { SQLiteInventoryRepository } from './infrastructure/SQLiteInventoryRepository.js';
import { SQLitePlayerProgressionRepository } from './infrastructure/SQLitePlayerProgressionRepository.js';
import { SQLiteRunCommandRepository } from './infrastructure/SQLiteRunCommandRepository.js';
import { SQLiteSessionStore } from './infrastructure/SQLiteSessionStore.js';

const LOCAL_PROFILES = Object.freeze({
  a: Object.freeze({ id: 'local:a', name: 'Local Weaver A', username: 'local-a', capabilities: Object.freeze({ arcWorkshop: true }) }),
  b: Object.freeze({ id: 'local:b', name: 'Local Weaver B', username: 'local-b', capabilities: Object.freeze({ arcWorkshop: true }) }),
  c: Object.freeze({ id: 'local:c', name: 'Local Weaver C', username: 'local-c', capabilities: Object.freeze({ arcWorkshop: false }) }),
  d: Object.freeze({ id: 'local:d', name: 'Local Weaver D', username: 'local-d', capabilities: Object.freeze({ arcWorkshop: true }) }),
  ...(process.env.NODE_ENV === 'test' ? {
    e: Object.freeze({ id: 'local:e', name: 'Local Weaver E', username: 'local-e', capabilities: Object.freeze({ arcWorkshop: false }) }),
    f: Object.freeze({ id: 'local:f', name: 'Local Weaver F', username: 'local-f', capabilities: Object.freeze({ arcWorkshop: false }) }),
    g: Object.freeze({ id: 'local:g', name: 'Local Weaver G', username: 'local-g', capabilities: Object.freeze({ arcWorkshop: false }) }),
    h: Object.freeze({ id: 'local:h', name: 'Local Weaver H', username: 'local-h', capabilities: Object.freeze({ arcWorkshop: false }) }),
    i: Object.freeze({ id: 'local:i', name: 'Local Weaver I', username: 'local-i', capabilities: Object.freeze({ arcWorkshop: false }) }),
    j: Object.freeze({ id: 'local:j', name: 'Local Weaver J', username: 'local-j', startingGold: 300, capabilities: Object.freeze({ arcWorkshop: false }) }),
    k: Object.freeze({ id: 'local:k', name: 'Local Weaver K', username: 'local-k', startingGold: 120, capabilities: Object.freeze({ arcWorkshop: false }) }),
    l: Object.freeze({ id: 'local:l', name: 'Local Weaver L', username: 'local-l', capabilities: Object.freeze({ arcWorkshop: false }) }),
    m: Object.freeze({ id: 'local:m', name: 'Local Weaver M', username: 'local-m', capabilities: Object.freeze({ arcWorkshop: false }) }),
    n: Object.freeze({ id: 'local:n', name: 'Local Weaver N', username: 'local-n', capabilities: Object.freeze({ arcWorkshop: false }) }),
    o: Object.freeze({ id: 'local:o', name: 'Local Weaver O', username: 'local-o', startingGold: 200, capabilities: Object.freeze({ arcWorkshop: false }) }),
    p: Object.freeze({ id: 'local:p', name: 'Local Weaver P', username: 'local-p', startingGold: 200, capabilities: Object.freeze({ arcWorkshop: false }) }),
    goals: Object.freeze({ id: 'local:goals', name: 'Goal Chaser', username: 'local-goals', capabilities: Object.freeze({ arcWorkshop: false }) }),
    raid: Object.freeze({ id: 'local:raid', name: 'Ada Stormfield', username: 'local-raid', capabilities: Object.freeze({ arcWorkshop: false }) }),
    raidmate: Object.freeze({ id: 'local:raidmate', name: 'Ben Oakhollow', username: 'local-raidmate', capabilities: Object.freeze({ arcWorkshop: false }) }),
    q: Object.freeze({ id: 'local:q', name: 'Local Weaver Q', username: 'local-q', capabilities: Object.freeze({ arcWorkshop: false }) }),
    r: Object.freeze({ id: 'local:r', name: 'Local Weaver R', username: 'local-r', capabilities: Object.freeze({ arcWorkshop: false }) }),
    s: Object.freeze({ id: 'local:s', name: 'Local Weaver S', username: 'local-s', capabilities: Object.freeze({ arcWorkshop: false }) }),
    t: Object.freeze({ id: 'local:t', name: 'Local Weaver T', username: 'local-t', capabilities: Object.freeze({ arcWorkshop: false }) }),
    u: Object.freeze({ id: 'local:u', name: 'Local Weaver U', username: 'local-u', startingGold: 200, capabilities: Object.freeze({ arcWorkshop: false }) }),
    v: Object.freeze({ id: 'local:v', name: 'Local Weaver V', username: 'local-v', capabilities: Object.freeze({ arcWorkshop: false }) }),
    w: Object.freeze({ id: 'local:w', name: 'Local Weaver W', username: 'local-w', capabilities: Object.freeze({ arcWorkshop: false }) }),
    x: Object.freeze({ id: 'local:x', name: 'Local Weaver X', username: 'local-x', capabilities: Object.freeze({ arcWorkshop: false }) }),
    y: Object.freeze({ id: 'local:y', name: 'Local Weaver Y', username: 'local-y', capabilities: Object.freeze({ arcWorkshop: false }) }),
    z: Object.freeze({ id: 'local:z', name: 'Local Weaver Z', username: 'local-z', capabilities: Object.freeze({ arcWorkshop: false }) }),
    social: Object.freeze({ id: 'local:social', name: 'Wren Alder', username: 'local-social', capabilities: Object.freeze({ arcWorkshop: false }) }),
    socialmate: Object.freeze({ id: 'local:socialmate', name: 'Finn Marlow', username: 'local-socialmate', capabilities: Object.freeze({ arcWorkshop: false }) }),
    newcomer: Object.freeze({ id: 'local:newcomer', name: 'Local Hero New', username: 'local-newcomer', capabilities: Object.freeze({ arcWorkshop: false }) }),
    games: Object.freeze({ id: 'local:games', name: 'Local Weaver Games', username: 'local-games', startingGold: 200, capabilities: Object.freeze({ arcWorkshop: false }) }),
    bag: Object.freeze({ id: 'local:bag', name: 'Local Weaver Bag', username: 'local-bag', startingGold: 200, capabilities: Object.freeze({ arcWorkshop: false }) }),
    hunter: Object.freeze({ id: 'local:hunter', name: 'Local Weaver Hunter', username: 'local-hunter', startingGold: 200, capabilities: Object.freeze({ arcWorkshop: false }) }),
    sets: Object.freeze({ id: 'local:sets', name: 'Local Weaver Sets', username: 'local-sets', startingGold: 200, capabilities: Object.freeze({ arcWorkshop: false }) }),
    ana: Object.freeze({ id: 'local:ana', name: 'Ana Fern', username: 'local-ana', startingGold: 20, capabilities: Object.freeze({ arcWorkshop: false }) }),
    news: Object.freeze({ id: 'local:news', name: 'News Reader', username: 'local-news', capabilities: Object.freeze({ arcWorkshop: false }) }),
    cora: Object.freeze({ id: 'local:cora', name: 'Cora Ashdown', username: 'local-cora', startingGold: 60, capabilities: Object.freeze({ arcWorkshop: false }) }),
    dov: Object.freeze({ id: 'local:dov', name: 'Dov Reedwater', username: 'local-dov', capabilities: Object.freeze({ arcWorkshop: false }) }),
    bo: Object.freeze({ id: 'local:bo', name: 'Bo Thornwick', username: 'local-bo', capabilities: Object.freeze({ arcWorkshop: false }) }),
    dungeon: Object.freeze({ id: 'local:dungeon', name: 'Local Weaver Ada', username: 'local-dungeon', startingGold: 200, capabilities: Object.freeze({ arcWorkshop: false }) }),
    dungeonmate: Object.freeze({ id: 'local:dungeonmate', name: 'Local Weaver Ben', username: 'local-dungeonmate', startingGold: 200, capabilities: Object.freeze({ arcWorkshop: false }) }),
    depth: Object.freeze({ id: 'local:depth', name: 'Deep Diver', username: 'local-depth', startingGold: 200, capabilities: Object.freeze({ arcWorkshop: false }) }),
    dungeonsolo: Object.freeze({ id: 'local:dungeonsolo', name: 'Local Weaver Cy', username: 'local-dungeonsolo', startingGold: 200, capabilities: Object.freeze({ arcWorkshop: false }) }),
  } : {}),
});
const INITIAL_STREAM_LIMIT = 30;

function sharedHead(title) {
  return `<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="theme-color" content="#1e1f22"><title>${title}</title><link rel="stylesheet" href="/threadbound-theme.css"><link rel="stylesheet" href="/ui-v2/index.css"><script>document.documentElement.classList.add('threadbound-v2', 'threadbound-v2-' + (location.pathname.split('/')[1] || 'home'))</script>`;
}

function canAccessArcWorkshop(connection) {
  return Boolean(connection?.source === 'local' && connection.profile?.capabilities?.arcWorkshop === true);
}

function sessionCapabilities(connection) {
  return { arcWorkshop: canAccessArcWorkshop(connection) };
}

function topNav(active, authMode = 'threaded', capabilities = null) {
  const canShowWorkshop = capabilities === null ? authMode === 'local' : capabilities.arcWorkshop === true;
  const workshop = canShowWorkshop ? `<a data-testid="nav-workshop" href="/arc-workshop"${active === 'workshop' ? ' aria-current="page"' : ''}>Arc Workshop</a>` : '';
  return `<nav class="threadbound-topnav" aria-label="Threadbound"><a class="brand" href="/game">THREADBOUND</a><div class="nav-links"><a data-testid="nav-game" href="/game"${active === 'game' ? ' aria-current="page"' : ''}>Play</a><a data-testid="nav-codex" href="/codex"${active === 'codex' ? ' aria-current="page"' : ''}>Codex</a>${workshop}</div></nav>`;
}

function gamePage(authMode, capabilities = {}) {
  return `<!doctype html><html lang="en"><head>${sharedHead('Threadbound')}<link rel="stylesheet" href="/adventure-stream.css"></head><body>${topNav('game', authMode, capabilities)}<main class="threadbound-page threadbound-game-page"><header class="page-hero"><div><span class="eyebrow">THE LOOM IS MOVING</span><h1>Threadbound</h1><p>Hunt for gear, grow stronger, then challenge dangerous dungeons with your party.</p></div></header><div id="status" data-testid="app-status">Loading…</div><section id="identity"></section><section id="stream" data-testid="adventure-stream"></section><section id="character"></section><section id="party"></section><section id="dungeon"></section><section id="inventory"></section><section id="achievements"></section><section id="world"></section><section id="honey"></section><form class="signout" action="/disconnect" method="post"><button type="submit">Sign out</button></form></main><script>window.THREADBOUND_AUTH_MODE=${JSON.stringify(authMode)}</script><script src="/run-command-idempotency.js"></script><script type="module" src="/game.js"></script><script type="module" src="/adventure-stream.js"></script><script type="module" src="/adventure-meta-commands.js"></script><script type="module" src="/simple-loop.js"></script><script type="module" src="/ordinary-adventure.js"></script></body></html>`;
}

function codexPage(authMode, capabilities = {}) {
  return `<!doctype html><html lang="en"><head>${sharedHead('Threadbound Codex')}</head><body>${topNav('codex', authMode, capabilities)}<main class="threadbound-page codex-shell"><div class="codex-heading-row"><header class="page-hero"><div><span class="eyebrow">LIVING ARCHIVE</span><h1>Codex</h1><p><span class="codex-description-mobile">Everything the world has revealed so far.</span><span class="codex-description-desktop">Relics, enemies, bosses, achievements, lore, and history from the same evolving world.</span></p></div></header><div class="toolbar"><label class="codex-search-control"><span aria-hidden="true">⌕</span><input id="codex-search" data-testid="codex-search" type="search" aria-label="Search the Loom" placeholder="Search the Loom…" autocomplete="off"></label><div id="codex-tabs" class="tabs"></div></div></div><div id="codex-status" data-testid="codex-status">Loading…</div><div id="codex-counts" class="counts"></div><div class="codex-layout"><aside id="codex-category-rail" class="codex-category-rail" aria-label="Codex categories"><span class="codex-rail-label">BROWSE</span><div id="codex-rail-items"></div><p>The Codex grows from authoritative state and published Arc content.</p></aside><section id="codex-list" class="codex-list" aria-label="Codex entries"></section><article id="codex-detail" class="codex-detail" data-testid="codex-detail"></article></div><footer class="codex-footer">Authoritative game/content state · not a duplicate wiki</footer></main><script type="module" src="/codex.js"></script></body></html>`;
}

function arcWorkshopPage(authMode, capabilities = {}) {
  return `<!doctype html><html lang="en"><head>${sharedHead('Threadbound Arc Workshop')}<link rel="stylesheet" href="/ui-v2/workshop.css"></head><body>${topNav('workshop', authMode, capabilities)}<main class="threadbound-page workshop-shell" data-workshop-view="editor"><header class="page-hero workshop-hero"><div><span id="workshop-page-eyebrow" class="eyebrow">WORLD AUTHORING</span><h1 id="workshop-page-title">Arc Workshop</h1><div class="workshop-chip-row"><span id="workshop-record-chip" class="workshop-record-chip" hidden></span><span id="workshop-local-chip" class="workshop-local-chip">LOCAL DEV ONLY</span></div><p id="workshop-page-subtitle">Bring a v2 Arc Manifest from any AI, local model, or human-written JSON file.</p></div></header><section class="workshop-notice" aria-labelledby="workshop-notice-title"><strong id="workshop-notice-title">No paid AI API required.</strong><p>Export world context + JSON Schema, generate anywhere, then validate here. Uploading never publishes automatically.</p></section><div class="workshop-resource-actions" aria-label="Authoring resources"><button id="download-context" data-testid="download-world-context" type="button">World context</button><button id="download-schema" data-testid="download-manifest-schema" type="button">JSON Schema</button></div><p id="workshop-status" class="workshop-status" data-testid="workshop-status" role="status" aria-live="polite">Loading…</p><section id="workshop-editor-view" class="workshop-view workshop-editor-view" aria-labelledby="workshop-editor-title"><h2 id="workshop-editor-title">1 · Upload or paste</h2><div class="workshop-upload"><div><strong>Choose arc-manifest.json</strong><small>JSON · maximum 512 KB</small></div><input id="manifest-file" data-testid="manifest-file" type="file" accept="application/json,.json"><label class="workshop-browse-button" for="manifest-file">Browse</label></div><textarea id="manifest-editor" data-testid="manifest-editor" spellcheck="false" aria-label="Arc Manifest JSON" placeholder="Paste arc-manifest.json here…"></textarea><div class="workshop-editor-actions"><button id="validate-manifest" data-testid="validate-manifest" class="primary-action" type="button">Validate</button><div id="save-manifest-slot"><button id="save-manifest" data-testid="save-manifest" type="button" disabled>Save valid draft</button></div></div><p class="workshop-help">Impact preview updates as valid JSON is parsed.</p></section><section id="editor-impact-view" class="workshop-impact-section workshop-editor-impact-view" aria-labelledby="workshop-impact-editor-title"><h2 id="workshop-impact-editor-title">Impact preview</h2><div id="editor-preview-slot" class="workshop-preview-slot"><div id="manifest-preview" data-testid="manifest-preview"><p class="muted">No manifest loaded.</p></div></div></section><section id="workshop-review-view" class="workshop-view workshop-review-view" aria-labelledby="workshop-drafts-title" hidden><div class="workshop-review-package"><h2 class="workshop-review-package-title">Validation + package impact</h2><section id="validation-result" class="workshop-validation-card" data-testid="validation-result" aria-live="polite"><p class="muted">Validate a manifest to see errors and warnings.</p></section><div id="review-actions" class="workshop-review-actions"><div id="review-publish-actions" hidden><button id="review-publish" class="primary-action" type="button">Publish revision</button><button id="back-to-editor" type="button">Back to editor</button></div></div><section class="workshop-impact-section workshop-review-impact" aria-labelledby="workshop-impact-review-title"><h2 id="workshop-impact-review-title">Impact preview</h2><div id="review-preview-slot" class="workshop-preview-slot"></div></section><div class="workshop-human-guidance"><p>HUMAN REVIEW BEFORE PUBLISH</p><ul><li>70% lighthearted/colorful guild adventure</li><li>20% exciting danger</li><li>10% serious/emotional weight</li><li>Original Threadbound identity; references translated into abstract traits</li><li>No copied characters, factions, locations, artifacts, dialogue, bosses, or storylines</li></ul></div><p class="workshop-review-help">Publishing revalidates authoritative rules. This visual checklist complements schema validation; it does not replace human judgment.</p></div><section class="workshop-drafts-section" aria-labelledby="workshop-drafts-title"><h2 id="workshop-drafts-title">Drafts &amp; publications</h2><p class="workshop-drafts-intro">Saved manifests are versioned records. Only draft records expose Publish.</p><div id="manifest-list" data-testid="manifest-list"><p class="muted">No uploaded manifests yet.</p></div><div class="workshop-safety-note"><p>AUTHORITATIVE BOUNDARY</p><span>Manifest data may only reference Threadbound-owned mechanic IDs, objective types, equipment slots/stats/rarities, reward types, visual asset IDs, and constrained effect resistances.</span></div><p class="workshop-drafts-status">Status · ready to publish after human review</p></section></section></main><script type="module" src="/arc-workshop.js"></script></body></html>`;
}

function localLoginForms() {
  return `<h2>Local development login</h2><p>No Threaded server is required. Open another private/incognito window and choose a different Weaver to test co-op locally.</p><div>${Object.entries(LOCAL_PROFILES).map(([slot, profile]) => `<form method="post" action="/auth/local" style="display:inline"><input type="hidden" name="slot" value="${slot}"><button type="submit" data-testid="local-login-${slot}">Enter as ${profile.name}</button></form>`).join('')}</div><p><small>Local auth is rejected when NODE_ENV=production. Honey purchases are unavailable because Threaded remains the authoritative wallet owner.</small></p>`;
}

// Signing out always passes this page. Signing in from Threaded does not: see /oauth/callback.
const FORGET_LAST_SCREEN = "<script>try{localStorage.removeItem('threadbound.snapshot');localStorage.removeItem('threadbound.codex');caches.open('threadbound-v1').then((kept)=>kept.delete('/signed-in')).catch(()=>{})}catch{}</script>";

function homePage({ connected, authMode, capabilities = {} }) {
  const login = authMode === 'local' ? localLoginForms() : '<p><a data-testid="threaded-login" class="primary-link" href="/auth/threaded">Connect with Threaded</a></p>';
  const workshop = capabilities.arcWorkshop === true ? ' · <a href="/arc-workshop">Arc Workshop</a>' : '';
  return `<!doctype html><html lang="en"><head>${sharedHead('Threadbound')}</head><body>${FORGET_LAST_SCREEN}<main class="threadbound-page home-shell"><header class="page-hero"><div><span class="eyebrow">PERSISTENT CO-OP ROGUELITE</span><h1>Threadbound</h1><p>Enter an evolving world tied to your Threaded identity and Honey wallet.</p></div></header><section class="panel">${connected ? `<p>Connected successfully. <a data-testid="enter-game" href="/game">Enter Threadbound</a> · <a href="/codex">Open Codex</a>${workshop}</p>` : login}</section></main></body></html>`;
}

const SESSION_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;
// After this, signing in asks Threaded again, so a new name or picture arrives.
const QUICK_ENTRY_MS = 7 * 24 * 60 * 60 * 1000;

export function createApp({ config, threadedGateway, repository, codexRepository, manifestRepository }) {
  const app = express();
  const eventBus = new EventBus();
  app.locals.eventBus = eventBus;
  const realtimeHub = new RealtimeHub();
  app.locals.realtimeHub = realtimeHub;
  const receipts = createCommandReceipts();
  const resumeService = new ResumeService();
  app.locals.resumeService = resumeService;
  const streamRepository = new SQLiteActivityStreamRepository({ database: repository.db });
  const inventoryRepository = new SQLiteInventoryRepository({ database: repository.db });
  const runCommandRepository = new SQLiteRunCommandRepository({ database: repository.db });
  const progressionRepository = new SQLitePlayerProgressionRepository({ database: repository.db });
  const sessionStore = new SQLiteSessionStore({ database: repository.db });
  app.locals.sessionStore = sessionStore;
  const activityStream = new ActivityStreamService({ streamRepository, gameRepository: repository });
  const arcManifestService = new ArcManifestService({ gameRepository: repository, codexRepository, manifestRepository });
  const achievements = new AchievementProjector(repository);
  const bestiary = new BestiaryProjector(new SQLiteBestiaryRepository({ database: repository.db }));
  const arcAchievements = new ArcAchievementProjector({ gameRepository: repository, manifestRepository, arcManifestService });
  const history = new WorldHistoryProjector({ gameRepository: repository, codexRepository });

  const affectedPlayerIds = (event) => {
    const ids = new Set(Array.isArray(event.participantIds) ? event.participantIds : []);
    if (event.playerId) ids.add(event.playerId);
    if (event.targetPlayerId) ids.add(event.targetPlayerId);
    if (event.runId) {
      const run = repository.getRun(event.runId);
      for (const participant of run?.participants || []) ids.add(participant.playerId);
    }
    if (event.partyId) {
      const party = repository.getParty(event.partyId);
      for (const member of party?.members || []) ids.add(member.playerId);
    }
    return [...ids];
  };

  eventBus.subscribe((event) => achievements.handle(event));
  eventBus.subscribe((event) => bestiary.handle(event));
  eventBus.subscribe((event) => arcAchievements.handle(event));
  eventBus.subscribe((event) => history.handle(event));
  eventBus.subscribe((event) => {
    const playerIds = affectedPlayerIds(event);
    realtimeHub.broadcast(
      { type: 'state_changed', eventType: event.type, by: event.actorId || event.playerId },
      playerIds.length > 0 ? { playerIds } : {},
    );
    try {
      const entry = activityStream.recordDomainEvent(event);
      if (entry) realtimeHub.broadcast({ type: 'stream_entry', entry });
      receipts.collect(entry);
    } catch (error) {
      console.error('Activity stream projection failed:', error);
    }
  });
  const dailyGoalService = new DailyGoalService({ repository, eventBus, progressionRepository });
  // Listens after the chat and the daily goals, so their counts are up to date.
  const visitService = new VisitService({ repository });
  const heroService = new HeroService({ repository, eventBus });
  const duelService = new DuelService({ repository, eventBus });
  const duelChallengeService = new DuelChallengeService({ repository, duelService, describe: playerLooks({ repository, progressionRepository }) });
  const raidService = new RaidService({ repository, describe: playerLooks({ repository, progressionRepository }), send: (message) => realtimeHub.broadcast(message) });
  app.locals.raidService = raidService;
  const gameService = new GameService({ repository, eventBus, arcManifestService, progressionRepository, dailyGoalService, duelChallengeService, raidService });
  const huntService = new HuntService({ repository, eventBus, progressionRepository });
  app.locals.huntService = huntService;
  const adventureService = new AdventureService({ repository, eventBus, progressionRepository });
  const shopService = new ShopService({ repository, eventBus });
  const simpleDungeonService = new SimpleDungeonService({ repository, eventBus, arcManifestService });
  const combatPreview = new CombatPreviewService({ repository });
  const inventoryService = new InventoryService({ inventoryRepository, gameRepository: repository, eventBus });
  const partyService = new PartyService({ repository, eventBus });
  const arenaFormationService = new ArenaFormationService({ repository, eventBus });
  const townService = new TownService({ repository, eventBus, arcManifestService, leaderboardKeptMs: 10_000 });
  const areaService = new AreaService({ repository, eventBus, townService });
  const questService = new QuestService({ repository, eventBus, progressionRepository, arcManifestService, catalog: QUEST_CATALOG });
  const codexService = new CodexService({ gameRepository: repository, codexRepository, arcManifestService });
  const purchaseService = threadedGateway ? new HoneyPurchaseService({ repository, threadedGateway }) : null;
  const runCommandIdempotency = new RunCommandIdempotencyService({ repository: runCommandRepository });

  app.disable('x-powered-by');
  if (config.secureCookies) app.set('trust proxy', 1);
  app.use(compression());
  app.use(express.urlencoded({ extended: false, limit: '4kb' }));
  app.use(express.json({ limit: '512kb' }));
  app.use('/api', receipts.middleware);
  app.use('/assets/runtime', express.static('public/assets/runtime', {
    immutable: true,
    maxAge: '1y',
  }));
  // Vite puts a content hash in these file names, so a new build is a new URL.
  app.use('/react-battle/assets', express.static('public/react-battle/assets', { immutable: true, maxAge: '1y' }));
  // Names every other file the phone keeps, so it is checked on each visit.
  app.use('/sw.js', express.static('public/sw.js', { setHeaders: (response) => response.setHeader('Cache-Control', 'no-cache') }));
  app.use(express.static('public'));
  app.use(session({ store: sessionStore, name: 'threadbound.sid', secret: config.sessionSecret, resave: false, saveUninitialized: false, cookie: { httpOnly: true, sameSite: 'lax', secure: Boolean(config.secureCookies), maxAge: SESSION_MAX_AGE_MS }, rolling: true }));

  const requireConnection = (request, response, next) => {
    if (!request.session.threaded?.playerId) return response.status(401).json({ error: 'identity_not_connected', message: 'Sign in to Threadbound first.' });
    next();
  };
  const requireWorkshop = (request, response, next) => {
    if (!request.session.threaded?.playerId) return response.status(401).json({ error: 'identity_not_connected', message: 'Sign in to Threadbound first.' });
    if (config.authMode !== 'local' || !canAccessArcWorkshop(request.session.threaded)) return response.status(403).json({ error: 'arc_workshop_unavailable', message: 'Arc Workshop is only available to an authorized local authoring profile.' });
    next();
  };
  const idempotentRunCommand = (request, response, next) => {
    if (request.method !== 'POST') return next();
    const idempotencyKey = String(request.get('Idempotency-Key') || '').trim();
    if (!idempotencyKey) return next();

    let claim;
    try {
      claim = runCommandIdempotency.begin({
        playerId: request.session.threaded.playerId,
        idempotencyKey,
        method: request.method,
        path: request.originalUrl.split('?')[0],
        body: request.body ?? null,
        runId: request.params.runId,
      });
    } catch (error) {
      if (error.code === 'invalid_idempotency_key') return response.status(422).json({ error: error.code, message: error.message });
      if (error.code === 'run_command_replay_mismatch' || error.code === 'run_command_in_progress') return response.status(409).json({ error: error.code, message: error.message });
      throw error;
    }

    if (claim.mode === 'replay') {
      response.setHeader('Idempotency-Replayed', 'true');
      return response.status(claim.responseStatus).json(claim.responseBody);
    }
    if (claim.mode !== 'claimed') return next();

    const originalJson = response.json.bind(response);
    response.json = (body) => {
      if (response.statusCode < 500) {
        runCommandIdempotency.complete(claim, { responseStatus: response.statusCode, responseBody: body });
        response.setHeader('Idempotency-Replayed', 'false');
      }
      return originalJson(body);
    };
    return next();
  };

  app.get('/health', (_request, response) => response.json({ status: 'ok', service: 'threadbound', version: config.version || 'dev', auth_mode: config.authMode }));
  app.get('/', (request, response) => response.type('html').send(homePage({ connected: Boolean(request.session.threaded), authMode: config.authMode, capabilities: sessionCapabilities(request.session.threaded) })));
  const serveReactGame = (request, response, next) => response.sendFile('react-battle/index.html', { root: 'public' }, (error) => error ? next(error) : undefined);
  const serveLegacyGame = (request, response) => request.session.threaded ? response.type('html').send(gamePage(config.authMode, sessionCapabilities(request.session.threaded))) : response.redirect('/');
  const serveReactCodex = (request, response, next) => response.sendFile('react-battle/index.html', { root: 'public' }, (error) => error ? next(error) : undefined);
  // Development-only sandbox; it has no player or save dependency.
  app.get('/arena-combat', (request, response, next) => process.env.NODE_ENV === 'production' ? response.status(404).send('Not found') : serveReactGame(request, response, next));
  const serveLegacyCodex = (request, response) => request.session.threaded ? response.type('html').send(codexPage(config.authMode, sessionCapabilities(request.session.threaded))) : response.redirect('/');
  app.get('/game', (request, response, next) => {
    if (!request.session.threaded?.playerId) return response.redirect('/');
    return config.legacyGameRoute ? serveLegacyGame(request, response) : serveReactGame(request, response, next);
  });
  app.get('/game-react', requireConnection, serveReactGame);
  app.get('/game-legacy', (request, response) => process.env.NODE_ENV === 'production' ? response.status(404).send('Legacy game route is disabled.') : serveLegacyGame(request, response));
  app.get('/codex', (request, response, next) => {
    if (!request.session.threaded?.playerId) return response.redirect('/');
    return config.legacyCodexRoute ? serveLegacyCodex(request, response) : serveReactCodex(request, response, next);
  });
  app.get('/codex-react', requireConnection, serveReactCodex);
  app.get('/codex-legacy', (request, response) => process.env.NODE_ENV === 'production' ? response.status(404).send('Legacy Codex route is disabled.') : serveLegacyCodex(request, response));
  app.get('/arc-workshop', (request, response) => request.session.threaded?.playerId && config.authMode === 'local' && canAccessArcWorkshop(request.session.threaded) ? response.type('html').send(arcWorkshopPage(config.authMode, sessionCapabilities(request.session.threaded))) : response.redirect('/'));

  app.post('/auth/local', (request, response) => {
    if (config.authMode !== 'local') return response.status(404).send('Not found');
    const slot = String(request.body?.slot || '').toLowerCase();
    const profile = LOCAL_PROFILES[slot];
    if (!profile) return response.status(422).json({ error: 'invalid_local_profile', message: 'Choose one of the configured local Weaver profiles.' });
    const player = gameService.ensurePlayer(profile);
    if (process.env.NODE_ENV === 'test' && Number(profile.startingGold || 0) > Number(player.threadDust || 0)) {
      repository.addThreadDust(player.id, Number(profile.startingGold) - Number(player.threadDust || 0));
    }
    request.session.threaded = { source: 'local', accessToken: null, profile, wallet: { balance: null, lifetime_earned: null, unavailable: true }, playerId: player.id, connectedAt: new Date().toISOString() };
    return response.redirect('/game');
  });

  const signInPage = createSignInPage();
  // The phone may hold another player's last screen. The id tells the page whose may stay.
  const gameAddress = (playerId) => config.legacyGameRoute ? '/game' : `/game?player=${encodeURIComponent(playerId)}`;
  // Spending Honey needs a fresh token from Threaded, so then every visit signs in.
  const quickEntryUntil = (connection) => connection?.source === 'threaded' && connection.playerId && !config.threaded?.honeyEnabled
    ? new Date(Date.parse(connection.connectedAt) + QUICK_ENTRY_MS).toISOString()
    : null;

  app.get('/auth/threaded', (request, response) => {
    if (config.authMode !== 'threaded' || !threadedGateway) return response.status(404).send('Not found');
    response.setHeader('Cache-Control', 'no-store');
    const connection = request.session.threaded;
    // Threaded's link names who tapped it. It only confirms a session this browser already has:
    // another name, as on a shared phone, signs in as usual.
    if (request.query.user && String(request.query.user) === String(connection?.profile?.id) && Date.parse(quickEntryUntil(connection)) > Date.now()) return response.redirect(gameAddress(connection.playerId));
    const codeVerifier = createCodeVerifier();
    const codeChallenge = createCodeChallenge(codeVerifier);
    const state = createOAuthState();
    request.session.oauth = { codeVerifier, state };
    response.type('html').send(signInPage(threadedGateway.getAuthorizationUrl({ state, codeChallenge, scopes: ['profile:read', ...(config.threaded?.honeyEnabled ? ['wallet:read', 'wallet:spend'] : [])] })));
  });

  app.get('/oauth/callback', async (request, response) => {
    if (config.authMode !== 'threaded' || !threadedGateway) return response.status(404).send('Not found');
    const pending = request.session.oauth;
    const { code, state, error, error_description: errorDescription } = request.query;
    if (error) { delete request.session.oauth; return response.status(400).json({ error: 'oauth_authorization_failed', message: errorDescription || String(error) }); }
    if (!pending || !state || state !== pending.state) { delete request.session.oauth; return response.status(400).json({ error: 'invalid_oauth_state', message: 'OAuth state did not match the session that started the login.' }); }
    if (!code) { delete request.session.oauth; return response.status(400).json({ error: 'missing_authorization_code', message: 'Threaded did not return an authorization code.' }); }
    try {
      const token = await threadedGateway.exchangeAuthorizationCode({ code: String(code), codeVerifier: pending.codeVerifier });
      const profile = await threadedGateway.getCurrentUser(token.access_token);
      const wallet = config.threaded?.honeyEnabled ? await threadedGateway.getWallet(token.access_token) : { balance: null, lifetime_earned: null, unavailable: true };
      const player = gameService.ensurePlayer(profile);
      request.session.threaded = { source: 'threaded', accessToken: token.access_token, profile, wallet, playerId: player.id, connectedAt: new Date().toISOString() };
      delete request.session.oauth;
      return response.redirect(gameAddress(player.id));
    } catch (caught) {
      delete request.session.oauth;
      if (caught instanceof ThreadedApiError) return response.status(caught.status || 502).json({ error: caught.code || 'threaded_api_error', message: caught.message });
      throw caught;
    }
  });

  app.get('/connected', (request, response) => {
    const connection = request.session.threaded;
    if (!connection) return response.status(401).json({ connected: false, message: 'Sign in first.' });
    return response.json({ connected: true, source: connection.source || 'threaded', identity: connection.profile, threaded_user: connection.source === 'local' ? null : connection.profile, wallet: connection.wallet, player_id: connection.playerId, connected_at: connection.connectedAt });
  });

  app.get('/api/dashboard', requireConnection, (request, response) => {
    const connection = request.session.threaded;
    visitService.note(connection.playerId);
    const dashboard = gameService.dashboard(connection.playerId);
    const runUpgrades = decorateRunUpgradeOffers(dashboard.activeRun, dashboard.runUpgrades);
    const actionPreviews = request.query.previews === '1' && dashboard.activeRun && !dashboard.activeRun.simpleCombat
      ? combatPreview.preview(connection.playerId, dashboard.activeRun.id)
      : null;
    const dungeonReadiness = dashboard.dungeons.map((dungeon) => {
      try { return simpleDungeonService.readiness(connection.playerId, dungeon.id); }
      catch { return { dungeonId: dungeon.id, dungeonName: dungeon.name, recommendedAttack: 9, ready: false, members: [] }; }
    });
    response.setHeader('Cache-Control', 'no-store');
    response.json({
      authSource: connection.source || 'threaded',
      threadedUser: connection.profile,
      quickEntryUntil: quickEntryUntil(connection),
      capabilities: sessionCapabilities(connection),
      wallet: connection.wallet,
      ...dashboard,
      runUpgrades: dashboard.activeRun?.simpleCombat ? [] : runUpgrades,
      combatSkills: dashboard.activeRun?.simpleCombat ? [] : dashboard.combatSkills,
      actionPreviews,
      simpleLoop: {
        huntAvailable: !dashboard.activeRun,
        dungeonReadiness,
      },
    });
  });

  app.get('/api/resume', requireConnection, (request, response) => {
    response.setHeader('Cache-Control', 'no-store');
    // serverTime lets a phone with a wrong clock still show the right countdown.
    return response.json({ items: resumeService.list(request.session.threaded.playerId), serverTime: new Date().toISOString() });
  });

  app.get('/api/visual-assets', requireConnection, (_request, response) => {
    response.setHeader('Cache-Control', 'public, max-age=300');
    return response.json({ version: VISUAL_ASSET_CATALOG_VERSION, assets: VISUAL_ASSETS });
  });

  app.get('/api/events', requireConnection, (request, response) => realtimeHub.attach(response, { playerId: request.session.threaded.playerId }));
  app.get('/api/realtime-token', requireConnection, (request, response) => {
    response.setHeader('Cache-Control', 'no-store');
    return response.json(realtimeHub.issueWebSocketToken(request.session.threaded.playerId));
  });
  app.get('/api/stream', requireConnection, (request, response) => {
    const before = String(request.query.before || '').trim() || null;
    const requested = Math.max(1, Number(request.query.limit) || INITIAL_STREAM_LIMIT);
    const limit = before ? Math.min(50, requested) : Math.min(INITIAL_STREAM_LIMIT, requested);
    response.setHeader('Cache-Control', 'no-store');
    return response.json(activityStream.page({ limit, before }));
  });
  app.post('/api/stream/messages', requireConnection, (request, response) => {
    try {
      const entry = activityStream.postChat({ playerId: request.session.threaded.playerId, body: request.body?.body, said: request.body?.said === true });
      realtimeHub.broadcast({ type: 'stream_entry', entry });
      return response.status(201).json({ entry });
    } catch (error) {
      if (error.code === 'chatting_too_fast') return response.status(429).json({ error: error.code, message: error.message });
      if (error.code === 'invalid_chat_message') return response.status(422).json({ error: error.code, message: error.message });
      throw error;
    }
  });
  app.post('/api/stream/inventory-view', requireConnection, (request, response) => {
    const playerId = request.session.threaded.playerId;
    const dashboard = gameService.dashboard(playerId);
    const entry = activityStream.recordInventoryView({ playerId, dashboard });
    realtimeHub.broadcast({ type: 'stream_entry', entry });
    return response.status(201).json({ entry, dashboard });
  });
  app.post('/api/stream/status-view', requireConnection, (request, response) => {
    const playerId = request.session.threaded.playerId;
    const dashboard = gameService.dashboard(playerId);
    const entry = activityStream.recordStatusView({ playerId, dashboard });
    realtimeHub.broadcast({ type: 'stream_entry', entry });
    return response.status(201).json({ entry });
  });
  app.post('/api/stream/shop-view', requireConnection, (request, response) => {
    const playerId = request.session.threaded.playerId;
    const shop = shopService.browse(playerId);
    const entry = activityStream.recordShopView({ playerId, shop });
    realtimeHub.broadcast({ type: 'stream_entry', entry });
    return response.status(201).json({ entry, shop });
  });

  app.get('/api/codex', requireConnection, (request, response) => {
    const category = String(request.query.category || 'all').toLowerCase();
    const query = String(request.query.q || '').slice(0, 120);
    response.json(codexService.browse(request.session.threaded.playerId, { category, query }));
  });
  app.get('/api/codex/:category/:id', requireConnection, (request, response) => {
    const entry = codexService.detail(request.session.threaded.playerId, String(request.params.category).toLowerCase(), String(request.params.id));
    if (!entry) return response.status(404).json({ error: 'codex_entry_not_found', message: 'Codex entry not found.' });
    return response.json({ entry });
  });

  app.get('/api/arc-workshop/context', requireWorkshop, (request, response) => {
    const context = arcManifestService.worldContext();
    if (request.query.download === '1') response.setHeader('Content-Disposition', 'attachment; filename="threadbound-world-context.json"');
    return response.json(context);
  });
  app.get('/api/arc-workshop/schema', requireWorkshop, async (request, response) => {
    const schemaText = await readFile(new URL('../schemas/arc-manifest.schema.json', import.meta.url), 'utf8');
    if (request.query.download === '1') response.setHeader('Content-Disposition', 'attachment; filename="threadbound-arc-manifest.schema.json"');
    return response.type('application/schema+json').send(schemaText);
  });
  app.post('/api/arc-workshop/validate', requireWorkshop, (request, response) => {
    const validation = arcManifestService.validate(request.body?.manifest);
    return response.status(validation.valid ? 200 : 422).json({ validation });
  });
  app.get('/api/arc-workshop/manifests', requireWorkshop, (_request, response) => response.json({ manifests: arcManifestService.list() }));
  app.get('/api/arc-workshop/visual-assets', requireWorkshop, (_request, response) => response.json({
    version: VISUAL_ASSET_CATALOG_VERSION,
    assets: VISUAL_ASSETS.filter((asset) => !['character', 'mob', 'boss'].includes(asset.kind) || isModernCharacterAsset(asset, asset.kind)).map(({ id, kind, label, description, family, role, tags, sourceMaster }) => ({
      id,
      kind,
      label,
      description,
      ...(family ? { family } : {}),
      ...(role ? { role } : {}),
      ...(sourceMaster?.boardCategory ? { boardCategory: sourceMaster.boardCategory } : {}),
      tags,
    })),
  }));
  app.get('/api/arc-workshop/manifests/:id', requireWorkshop, (request, response) => {
    const record = arcManifestService.get(String(request.params.id));
    if (!record) return response.status(404).json({ error: 'arc_manifest_not_found', message: 'Arc Manifest not found.' });
    return response.json({ record });
  });
  app.post('/api/arc-workshop/manifests', requireWorkshop, (request, response) => {
    try {
      const record = arcManifestService.saveDraft(request.body?.manifest, { source: String(request.body?.source || 'manual-upload').slice(0, 64) });
      return response.status(201).json({ record });
    } catch (error) {
      if (error.code === 'arc_manifest_invalid') return response.status(422).json({ error: error.code, message: error.message, validation: error.validation });
      throw error;
    }
  });
  app.post('/api/arc-workshop/manifests/:id/publish', requireWorkshop, (request, response) => {
    try {
      const record = arcManifestService.publish(String(request.params.id));
      realtimeHub.broadcast({ type: 'state_changed', eventType: 'ArcPublished' });
      return response.json({ record });
    } catch (error) {
      if (error.code === 'arc_manifest_invalid') return response.status(422).json({ error: error.code, message: error.message, validation: error.validation });
      throw error;
    }
  });

  app.post('/api/party/create', requireConnection, (request, response) => response.status(201).json({ party: partyService.createParty(request.session.threaded.playerId) }));
  app.post('/api/party/join', requireConnection, (request, response) => response.json({ party: partyService.joinParty(request.session.threaded.playerId, request.body?.joinCode) }));
  app.post('/api/party/ready', requireConnection, (request, response) => response.json({ party: partyService.setReady(request.session.threaded.playerId, Boolean(request.body?.ready)) }));
  app.post('/api/party/leave', requireConnection, (request, response) => { partyService.leaveParty(request.session.threaded.playerId); response.json({ party: null }); });
  app.get('/api/arena/formation', requireConnection, (request, response) => response.json({ formation: arenaFormationService.get(request.session.threaded.playerId) }));
  app.post('/api/arena/formation', requireConnection, idempotentRunCommand, (request, response) => {
    const formation = arenaFormationService.set(
      request.session.threaded.playerId,
      { x: Number(request.body?.x), y: Number(request.body?.y) },
      Number(request.body?.version),
    );
    return response.json({ formation, dashboard: gameService.dashboard(request.session.threaded.playerId) });
  });

  // Everything a change of place, person or Quest can alter, so the reply needs no follow-up.
  const placesOf = (playerId) => ({
    dashboard: gameService.dashboard(playerId),
    area: areaService.browse(playerId),
    quests: questService.browse(playerId),
  });
  app.get('/api/areas', requireConnection, (request, response) => {
    response.setHeader('Cache-Control', 'no-store');
    return response.json({ area: areaService.browse(request.session.threaded.playerId) });
  });
  app.post('/api/areas/:areaNumber/travel', requireConnection, (request, response) => {
    const playerId = request.session.threaded.playerId;
    areaService.travel(playerId, request.params.areaNumber);
    return response.json({ ...placesOf(playerId), shop: shopService.browse(playerId) });
  });
  app.post('/api/towns/:townId/npcs/:npcId/interact', requireConnection, (request, response) => {
    const playerId = request.session.threaded.playerId;
    const interaction = townService.interact(playerId, request.params.townId, request.params.npcId);
    return response.json({ interaction, ...placesOf(playerId) });
  });
  app.get('/api/quests', requireConnection, (request, response) => {
    response.setHeader('Cache-Control', 'no-store');
    return response.json(questService.browse(request.session.threaded.playerId));
  });
  app.post('/api/quests/:questId/accept', requireConnection, (request, response) => {
    const playerId = request.session.threaded.playerId;
    const accepted = questService.accept(playerId, request.params.questId);
    return response.status(201).json({ accepted, ...placesOf(playerId) });
  });
  app.post('/api/quests/:questId/claim', requireConnection, (request, response) => {
    const playerId = request.session.threaded.playerId;
    const claimed = questService.claim(playerId, request.params.questId);
    return response.json({ claimed, ...placesOf(playerId) });
  });
  app.post('/api/daily-goals/chests/:kind/:period/open', requireConnection, (request, response) => {
    const playerId = request.session.threaded.playerId;
    const chest = dailyGoalService.open(playerId, request.params.kind, request.params.period);
    return response.json({ chest, dashboard: gameService.dashboard(playerId) });
  });

  app.post('/api/hunt', requireConnection, (request, response) => {
    const playerId = request.session.threaded.playerId;
    const hunt = huntService.hunt(playerId);
    return response.json({ hunt, dashboard: gameService.dashboard(playerId), quests: questService.browse(playerId) });
  });
  app.post('/api/adventure', requireConnection, (request, response) => {
    const playerId = request.session.threaded.playerId;
    const adventure = adventureService.adventure(playerId);
    return response.json({ adventure, dashboard: gameService.dashboard(playerId) });
  });
  app.post('/api/duels/:opponentId', requireConnection, idempotentRunCommand, (request, response) => {
    const playerId = request.session.threaded.playerId;
    const duel = duelService.duel(playerId, request.params.opponentId);
    return response.status(201).json({ duel });
  });
  installRaidRoutes(app, { raids: raidService });
  installHeroRoutes(app, { heroService, dashboard: (playerId) => gameService.dashboard(playerId) });
  installDuelRoutes(app, { challenges: duelChallengeService, dashboard: (playerId) => gameService.dashboard(playerId) });
  app.post('/api/recovery/potion', requireConnection, (request, response) => {
    const playerId = request.session.threaded.playerId;
    const recovery = huntService.useHealthPotion(playerId, request.body?.potion || request.body?.potionId || null);
    return response.json({ recovery, dashboard: gameService.dashboard(playerId) });
  });
  app.get('/api/shop', requireConnection, (request, response) => {
    response.setHeader('Cache-Control', 'no-store');
    return response.json(shopService.browse(request.session.threaded.playerId));
  });
  app.post('/api/shop/purchases/:sku', requireConnection, (request, response) => {
    const playerId = request.session.threaded.playerId;
    const purchase = shopService.purchase(playerId, request.params.sku, { count: request.body?.count });
    return response.json({ purchase, shop: shopService.browse(playerId), dashboard: gameService.dashboard(playerId) });
  });
  // Compatibility route for older clients during the chat-first migration.
  app.post('/api/shop/health-potion', requireConnection, (request, response) => {
    const playerId = request.session.threaded.playerId;
    const purchase = shopService.purchase(playerId, String(request.body?.sku || 'single'));
    return response.json({ purchase, shop: shopService.browse(playerId), dashboard: gameService.dashboard(playerId) });
  });
  app.post('/api/dungeons/:dungeonId/start-simple', requireConnection, (request, response) => {
    const playerId = request.session.threaded.playerId;
    const started = simpleDungeonService.startDungeon(playerId, request.params.dungeonId, { sharedSurface: false });
    return response.status(201).json({ run: started });
  });
  app.post('/api/dungeons/:dungeonId/start-shared', requireConnection, idempotentRunCommand, (request, response) => {
    const playerId = request.session.threaded.playerId;
    const started = simpleDungeonService.startDungeon(playerId, request.params.dungeonId, { sharedSurface: true });
    const resolved = gameService.resolveSimpleEncounter(playerId, started.id);
    return response.status(201).json({ run: resolved.run, battleReplay: resolved.battleReplay || null });
  });

  // Canonical Area progression challenges use the guarded shared run path even
  // through this compatibility URL. Other legacy dungeon IDs retain their old
  // tactical start behavior for persisted journeys and migration coverage.
  app.post('/api/dungeons/:dungeonId/start', requireConnection, (request, response) => {
    const playerId = request.session.threaded.playerId;
    const dungeonId = request.params.dungeonId;
    if (simpleDungeonService.definition(dungeonId)?.progressionAdventure) {
      const started = simpleDungeonService.startDungeon(playerId, dungeonId, { sharedSurface: true });
      const resolved = gameService.resolveSimpleEncounter(playerId, started.id);
      return response.status(201).json({ run: resolved.run, battleReplay: resolved.battleReplay || null });
    }
    return response.status(201).json({ run: gameService.startDungeon(playerId, dungeonId) });
  });
  app.use('/api/runs/:runId', requireConnection, idempotentRunCommand);
  app.post('/api/runs/:runId/attack', requireConnection, (request, response) => response.json(gameService.attack(request.session.threaded.playerId, request.params.runId)));
  app.post('/api/runs/:runId/continue', requireConnection, (request, response) => response.json(gameService.continueDungeon(request.session.threaded.playerId, request.params.runId)));
  app.post('/api/runs/:runId/formation', requireConnection, (request, response) => response.json(gameService.setDungeonFormation(request.session.threaded.playerId, request.params.runId, { x: Number(request.body?.x), y: Number(request.body?.y) }, Number(request.body?.version))));
  app.post('/api/runs/:runId/formation/ready', requireConnection, (request, response) => response.json(gameService.setDungeonFormationReady(request.session.threaded.playerId, request.params.runId)));
  app.post('/api/runs/:runId/potion', requireConnection, (request, response) => response.json(gameService.useDungeonPotion(request.session.threaded.playerId, request.params.runId, request.body?.potion || request.body?.potionId || null)));
  app.post('/api/runs/:runId/retreat', requireConnection, (request, response) => response.json(gameService.retreatDungeon(request.session.threaded.playerId, request.params.runId)));
  app.post('/api/runs/:runId/guard', requireConnection, (request, response) => response.json(gameService.guard(request.session.threaded.playerId, request.params.runId)));
  app.post('/api/runs/:runId/interrupt', requireConnection, (request, response) => response.json(gameService.interrupt(request.session.threaded.playerId, request.params.runId)));
  app.post('/api/runs/:runId/mend', requireConnection, (request, response) => response.json(gameService.mend(request.session.threaded.playerId, request.params.runId, String(request.body?.targetPlayerId || ''))));
  app.post('/api/runs/:runId/revive', requireConnection, (request, response) => response.json(gameService.revive(request.session.threaded.playerId, request.params.runId, String(request.body?.targetPlayerId || ''))));
  app.post('/api/runs/:runId/skills/:skillId', requireConnection, (request, response) => response.json(gameService.useSkill(request.session.threaded.playerId, request.params.runId, String(request.params.skillId || ''))));
  app.post('/api/runs/:runId/upgrade', requireConnection, (request, response) => response.json({ run: gameService.chooseUpgrade(request.session.threaded.playerId, request.params.runId, String(request.body?.upgradeId || '')) }));
  app.post('/api/items/:itemId/equip', requireConnection, (request, response) => response.json(gameService.equipItem(request.session.threaded.playerId, request.params.itemId)));
  app.post('/api/items/:itemId/salvage', requireConnection, (request, response) => {
    const playerId = request.session.threaded.playerId;
    const result = inventoryService.salvage(playerId, request.params.itemId);
    return response.json({ ...result, dashboard: gameService.dashboard(playerId) });
  });
  // Selling and wearing the best carry a request key: a repeat changes nothing and says how things stand.
  const bagCommand = (path, eventType, run) => commandRoutes(app).command(path, eventType, (playerId, body, key) => {
    const outcome = run(playerId, body, key);
    return { ...outcome, view: () => ({ ...outcome.view, dashboard: gameService.dashboard(playerId) }) };
  });
  bagCommand('/api/items/sell', 'ItemSold', (playerId, body, key) => inventoryService.sellMany(playerId, body, key));
  bagCommand('/api/items/wear-best', 'ItemEquipped', (playerId, _body, key) => inventoryService.wearBest(playerId, key));
  // Private notes on the player's own Bag, so nothing is said in the chat.
  app.post('/api/items/seen', requireConnection, (request, response) => {
    inventoryService.markSeen(request.session.threaded.playerId, request.body?.itemIds);
    return response.json({ ok: true });
  });
  app.post('/api/items/:itemId/lock', requireConnection, (request, response) => {
    const playerId = request.session.threaded.playerId;
    inventoryService.setLocked(playerId, request.params.itemId, request.body?.locked === true);
    return response.json({ dashboard: gameService.dashboard(playerId) });
  });
  app.post('/api/items/:itemId/upgrade', requireConnection, (request, response) => {
    const playerId = request.session.threaded.playerId;
    const result = inventoryService.upgrade(playerId, request.params.itemId, request.body?.attunementCode || null);
    return response.json({ ...result, dashboard: gameService.dashboard(playerId) });
  });

  const purchaseHandler = async (request, response) => {
    const connection = request.session.threaded;
    if (connection.source === 'local' || connection.wallet?.unavailable || !purchaseService) return response.status(409).json({ error: 'threaded_wallet_unavailable', message: 'Honey purchases require Threaded auth because Threaded owns the authoritative Honey wallet.' });
    const idempotencyKey = String(request.get('Idempotency-Key') || '').trim();
    if (idempotencyKey.length < 8 || idempotencyKey.length > 128) return response.status(422).json({ error: 'invalid_idempotency_key', message: 'Idempotency-Key must be between 8 and 128 characters.' });
    try {
      const result = await purchaseService.purchaseTrainingCache({ playerId: connection.playerId, threadedUserId: connection.profile.id, accessToken: connection.accessToken, idempotencyKey });
      request.session.threaded.wallet = { ...connection.wallet, balance: result.spend.balance };
      realtimeHub.broadcast({ type: 'state_changed', eventType: 'HoneyPurchaseCompleted' }, { playerIds: [connection.playerId] });
      return response.status(result.grantApplied ? 201 : 200).json({ ok: true, item: result.item || repository.getItem(result.grant.itemInstanceId), wallet: request.session.threaded.wallet, threaded_transaction_id: result.spend.transaction_id, grant_applied: result.grantApplied, grant_count: 1 });
    } catch (caught) {
      if (caught instanceof ThreadedApiError) return response.status(caught.status || 502).json({ error: caught.code || 'threaded_api_error', message: caught.message });
      if (caught.code === 'purchase_replay_mismatch') return response.status(409).json({ error: caught.code, message: caught.message });
      throw caught;
    }
  };

  app.post('/api/honey/purchases/training-cache', requireConnection, purchaseHandler);
  app.post('/spike/purchases/demo-item', requireConnection, purchaseHandler);
  app.post('/disconnect', (request, response, next) => request.session.destroy((error) => error ? next(error) : response.redirect('/')));

  app.use((error, _request, response, _next) => {
    console.error(error);
    const knownMessage = error instanceof Error ? error.message : 'Unknown error';
    const conflictCodes = new Set([
      'stale_run_version',
      'activity_locked',
      'worn_by_teammate',
      'stale_formation_version',
      'invalid_formation_version',
      'invalid_arena_formation',
      'arena_formation_tile_occupied',
      'arena_formation_not_ready',
      'formation_during_run',
      'formation_not_between_encounters',
      'equipped_item_cannot_be_salvaged',
      'equipped_item_cannot_be_sold',
      'item_sell_during_run',
      'honey_item_cannot_be_sold',
      'protected_item_cannot_be_sold',
      'locked_item_cannot_be_sold',
      'item_not_found',
      'invalid_items',
      'invalid_potion_count',
      'stale_relic_upgrade',
      'insufficient_thread_dust',
      'relic_upgrade_during_run',
      'relic_max_level',
      'invalid_relic_attunement',
      'relic_attunement_locked',
      'hunt_during_dungeon',
      'too_wounded_to_hunt',
      'adventure_during_dungeon',
      'too_wounded_to_adventure',
      'adventure_unavailable_in_area',
      'duel_during_dungeon',
      'duel_opponent_unavailable',
      'duel_self_target',
      'duel_replay_mismatch',
      'health_already_full',
      'no_health_potions',
      'potion_not_between_encounters',
      'dungeon_potion_intermission_already_claimed',
      'simple_dungeon_decision_only',
      'dungeon_continue_not_available',
      'dungeon_retreat_not_available',
      'potion_during_dungeon',
      'heal_during_dungeon',
      'too_wounded_to_enter_dungeon',
      'progression_challenge_area_mismatch',
      'potion_not_found',
      'potion_unavailable',
      'potion_locked',
      'shop_during_dungeon',
      'shop_offer_not_found',
      'insufficient_gold',
      'insufficient_carried_gold',
      'insufficient_banked_gold',
      'invalid_bank_amount',
      'unsupported_shop_offer',
      'simple_combat_attack_only',
      'area_locked',
      'area_unavailable',
      'town_unavailable',
      'npc_unavailable',
      'quest_unavailable',
      'quest_area_mismatch',
      'quest_already_accepted',
      'quest_not_accepted',
      'quest_not_complete',
      'quest_already_claimed',
      'goal_chest_not_ready',
    ]);
    const status = conflictCodes.has(error?.code) || /not found|Unknown|active dungeon|active run|party|leader|ready|member|participant|cannot act|Mend|Revive|interrupt|enemy action|only be chosen|not currently in combat|full|state changed|salvag|Focus|cooldown|combat skill|Temper|attunement|Thread Dust|relic|simple combat|hunting/i.test(knownMessage) ? 409 : 500;
    response.status(status).json({ error: error?.code || (status === 409 ? 'game_rule_violation' : 'internal_error'), message: knownMessage });
  });

  return app;
}
