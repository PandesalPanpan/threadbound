# Autobattler runs, teams, and Auto-Hunt

Owner decisions from 2026-12-24 and the contract that server and UI work share.
Terms are defined in `CONTEXT.md`. Tuning numbers marked (tune) may change with
measured balance work; everything else is a decision.

## Rules

### Team
- Each player has one permanent Hero plus up to 3 hired teammates. A team is at
  most 4 fighters. With two players, each brings their Hero plus 1 teammate.
- Hire with carried Gold from a roster that changes daily. One weak recruit is
  always free, so a player can never be stuck without a team.
- Teammates have a role, level, HP, traits, and the same five Equipment slots.
- Traits are a team bonus at 2 and sometimes 4 matching fighters. Start with 4-6.
- The whole team fights in Hunts. Teammates can be wounded there, never killed.

### Healing
- Outside fights and Dungeon runs, every fighter recovers 1% of max HP every
  6 seconds (10 minutes from empty). Potions heal immediately.
- Hunts keep their damage. No Dungeon entry with a fighter at 0 HP.

### Dungeon run
- A small branching map of about 8 rows: fights, 1-2 elites, a shop, a rest stop,
  a "?" room or two, and a boss. The next stop's enemies are visible before committing.
- HP carries between stops. There is no passive healing during a run.
- Elites reward a choice of 1 run card from 3. Ordinary fights do not.
- After any stop the player continues or leaves. Leaving keeps all loot.
- A teammate reduced to 0 HP in a won fight is permanently dead. A Hero reduced
  to 0 HP in a won fight returns with 20% HP (tune).
- A dead teammate's Equipment joins the run's loot: kept on a win or on leaving,
  lost if the team falls.
- If the whole team falls, its teammates die, all run loot and carried Gold are
  lost, and the Hero survives with their own Equipment. Banked Gold is safe.
- Show this cost before entry and before every fight.
- After a won fight, one screen shows every fighter's HP, potions to use there,
  the next stops with their enemies, and the loot at risk, beside Leave and Go deeper.
  "Heal the team with N potions" heals everyone in one tap, and each next stop has its
  own Go in.

### Interruptions
- Unfinished Blackjack hands and Dungeon runs are saved and shown in a Resume bar.
  Quitting never costs a team or a wager.
- A Blackjack hand may stay open during Hunts. It stands automatically after 10
  minutes without an action, settled by the server on next access or a sweep.
- Hunts, Adventures, Duels, hiring, and Auto-Hunt are blocked during a run.

### Auto-Hunt
- It never meets a rare monster (`docs/RARE_MONSTERS_AND_SETS.md`).
- Runs on the server for up to 8 hours, also while the app is closed.
- The player picks stop conditions: low HP percentage, Gold or loot target, or
  time. At low HP it either stops or rests and then continues.
- Earns about half of manual hunting (tune). Never causes permanent death.
- Blocks manual Hunts, Adventures, and Dungeon runs. Chat, Shop, Bank, and
  gambling stay available. One summary receipt on finish, not one per fight.
- As built: one ordinary Hunt every 15 seconds, the manual pace, at half Gold, XP,
  item chance, and potion chance. It follows the Hero's HP; "rest" waits for full HP.
  A lost fight costs carried Gold like any Hunt. Time the server is down is skipped,
  never replayed. The finished result stays on the Auto-Hunt screen until the next one.

## API contract

All mutations are POST, need a session, take an `Idempotency-Key` header, and
return the full updated view. Run mutations also take `version`; a stale version
returns 409 with `error: "stale_run"`. Errors are `{ error, message }`, where
`message` is plain enough to show to a player.

```
GET  /api/resume                      { items: [{ kind: "blackjack"|"dungeon-run"|"auto-hunt", id, title, detail, expiresAt|null }] }

GET  /api/team                        TeamView
POST /api/team/hire                   { offerId }
POST /api/team/dismiss                { fighterId }
POST /api/team/equip                  { fighterId, itemId }
POST /api/team/unequip                { fighterId, slot }
POST /api/team/formation              { placements: { [fighterId]: { x, y } } }

GET  /api/dungeon-runs/active         { run: RunView|null }     active runs only
GET  /api/dungeon-runs/:id            { run: RunView }          also finished runs, players in it only
GET  /api/dungeon-runs/preview/:dungeonId   { dungeon, risk, canEnter, reason|null }
POST /api/dungeon-runs                { dungeonId, level }        level 1 when left out
POST /api/dungeon-runs/:id/move       { version, nodeId }
POST /api/dungeon-runs/:id/formation  { version, placements }
POST /api/dungeon-runs/:id/ready      { version, ready }          two-player only
POST /api/dungeon-runs/:id/fight      { version }
POST /api/dungeon-runs/:id/card       { version, cardId|null }    null skips
POST /api/dungeon-runs/:id/buy        { version, sku }
POST /api/dungeon-runs/:id/rest       { version, choice: "heal"|"train" }   returns to the map
POST /api/dungeon-runs/:id/event      { version, optionId }       a "?" room; returns to the map, or to prepare for its Elite
POST /api/dungeon-runs/:id/potion     { version, fighterId, potionId }
POST /api/dungeon-runs/:id/heal       { version }                 drinks the whole healPlan
POST /api/dungeon-runs/:id/continue   { version }                 leaves shop, or skips a rest or "?" room
POST /api/dungeon-runs/:id/leave      { version }

GET  /api/auto-hunt                   { autoHunt: AutoHuntView|null }
POST /api/auto-hunt                   { maxMinutes, minHpPercent, lowHpAction: "stop"|"rest", goldTarget|null, lootTarget|null }
POST /api/auto-hunt/stop              {}
```

```
Fighter     { id, ownerPlayerId, kind: "hero"|"teammate", name, level, role, roleLabel,
              visualAssetId, hp, maxHp, attack, defense, speed, critChance,
              traits: [traitId], skill: { id, name, description }|null,
              equipment: { weapon, helmet, armor, boots, accessory }, position: { x, y } }
Trait       { id, name, description, count, nextAt|null, active }
TeamView    { fighters: [Fighter], maxTeammates, traits: [Trait], gold, locked: null|"dungeon-run"|"auto-hunt",
              roster: { refreshesAt, offers: [{ id, price, hired, fighter: Fighter }] } }
RunView     { id, version, dungeonId, name, level, status: "active"|"won"|"left"|"lost",
              phase: "map"|"prepare"|"card"|"shop"|"rest"|"event"|"finished",
              map: { rows, nodes: [{ id, row, col, type: "fight"|"elite"|"shop"|"rest"|"event"|"boss",
                     next: [nodeId], state: "done"|"current"|"open"|"locked", threat: [EnemySummary],
                     tiles: [{ id, enemy, x, y }], event?: RoomEvent }] },
              lastEvent: { nodeId, text }|null, restHealPercent, openedLevel: number|null,
              currentNodeId, players: [{ playerId, name, ready, leader }],
              team: [Fighter], fallen: [Fighter], traits: [Trait],
              cards: [Card], cardChoices: [Card],
              shop: { offers: [{ sku, name, price, kind: "card"|"heal"|"item", sold, visualAssetId,
                                 description?, item?: Item }] }|null,
              enemies: [EnemySummary & { position }], potions: [{ id, name, heal, quantity }],
              potionsLeft, healPlan: [{ fighterId, potionId, heal }],
              loot: { gold, items: [Item & { ownerPlayerId, recovered }] }, risk: { carriedGold, lootGold, lootItems, teammates },
              lastBattle: { id, outcome, arenaReplay, deaths: [fighterId], rewards }|null }
Card        { id, name, description, rarity }
RoomEvent   { id, name, note, intro, visualAssetId, options: [{ id, name, blocked: string|null,
              effects: [{ tone: "good"|"bad"|"chance", text }],
              changes: { certain, hurtPercent, healPercent, attack, gold, potionId, card, fight: { threat, tiles }|null, result } }] }
EnemySummary{ id, name, visualAssetId, role, maxHp, attack, count, behavior }
AutoHuntView{ id, stopText|null, status: "hunting"|"resting"|"finished", startedAt, endsAt, settings,
              totals: { fights, wins, gold, goldLost, xp, potions, itemCount, items: [Item] (newest 12) }, team: [Fighter], stopReason|null }
```

`arenaReplay` is the existing versioned `arena-combat-replay`. The leader chooses
the route, cards, and shop purchases; each player places only their own fighters.

### Details settled while building the server

- `tiles` says where a room's enemies stand (`enemy` is an EnemySummary id), so the phone
  can open a room on the tap. Nothing about a fight's outcome, a card offer, loot or a
  shop's goods is sent before the command that reveals it.
- `healPlan` is what one `heal` would drink for the player looking: the biggest heals
  first, a potion only where at least half of it counts, and never more than
  `potionsLeft` (`src/domain/RunHealingPolicy.js`). It is one command and one receipt.
- `lastBattle.arenaReplay` is large, so only `fight` and the two GETs carry it. Other
  commands leave it out and the phone keeps the one it has.
- The live `state_changed` notice names the `command` (its Idempotency-Key) behind it, so
  the phone that sent it does not ask again. After every run command except `fight`, the
  partner's notice also carries their own RunView as `view`.

- Additions to the first contract, all optional for the UI: `GET /api/dungeon-runs/:id`
  (a partner or a reload can still watch the final fight after `active` is null),
  `behavior` on enemies ("Attacks your back row"), `description`/`item` on shop
  offers, `ownerPlayerId`/`recovered` on loot, and `players` on the preview.
- A repeated `Idempotency-Key` changes nothing and returns the current view. The key
  is saved inside the command's transaction, so a failed or crashed command can be
  retried with the same key. Keys are 8-128 visible characters.
- Error status: 401 signed out, 404 not found, 422 `invalid_*`, 409 for any other
  rule, with `stale_run` and `activity_locked` among them.
- Equipping an item moves it from whoever wears it. Worn items cannot be sold or cooked.
- Two players use the existing party: both ready, the leader starts. Each brings their
  highest level teammate, or the earliest hired when levels tie.
- Moving a fighter asks both players to get ready again.
- Either player can leave, and that ends the run for both with all loot kept. A
  missing partner can never lock someone inside a run.
- Players may also leave from `prepare`, before the fight starts.
- Found Gold is split evenly (the leader gets an odd coin) and found items alternate.
  Recovered Equipment returns to its owner.
- The shop takes only Gold found in this run. Carried Gold cannot be spent there and
  depositing is blocked during a run, so it stays at risk.
- Each player can use 3 potions per run. Resting heals 50%, or trains +2 Attack for the
  rest of the run. A Team Meal heals 30%.
- A fight that reaches 60 seconds counts as lost.
- Experience is paid when the run ends, also after a loss, to the Hero and survivors.
- After a full loss the Hero has 0 HP and recovers normally. Purchased and bound
  Equipment is never destroyed, matching the older death rules.
- The game only opens branching runs. The older start routes still answer older phones,
  and a saved older run plays to its end in chat. Old and new Dungeons block each other.
- `ActivityLockPolicy` is the one place that decides what a run or Auto-Hunt blocks.

### Balance evidence

Measured 2026-12-24 with `npm run simulate:dungeon-runs -- 100`: 100 seeded Frayed Hollow
runs per lineup through the real rules and combat engine. A simple fixed player picks
the route, takes the first card, drinks potions under 45% HP, and never leaves early.
"Prepared" means a level 4 Hero and three level 3 paid teammates in basic Equipment.

| Lineup | Wins | Wins that lost a teammate | Seconds per fight |
| --- | --- | --- | --- |
| New Hero alone | 0% (dies in the first fight) | - | 3.3 |
| New Hero + 3 free recruits | 0% (about 3 fights) | - | 7.0 |
| Prepared: tank, archer, healer | 51% | 45% | 8.9 |
| Same team, bad formation | 10% | 80% | 10.1 |
| Same team, traits removed | 5% | 80% | 9.9 |
| Same team, avoids elites | 46% | 57% | 8.9 |
| 4 frontline | 42% | 57% | 8.3 |
| 3 ranged | 55% | 45% | 6.0 |
| 2 healers | 59% | 69% | 13.4 |
| Wild strikers | 54% | 31% | 7.0 |
| Spellbound | 46% | 59% | 6.8 |
| Over-levelled (level 9-10, better gear) | 98% | 7% | 6.9 |

- No fight reached the 60 second limit.
- One card held from the first fight moves the prepared team by -9 to +48 points
  (60 runs per card). This is an upper limit: real cards arrive later. Strongest:
  Shoulder to Shoulder, Hold the Line, Long Reach. Weakest: Challenge.
- Hunts (`npm run simulate:hunts -- 100`): every lineup wins. New Hero alone 5.1s and
  -35% HP; with 3 free recruits 6.9s and -29%; with 3 paid teammates 6.7s and -8%.

Known limits:

- With 100 runs, a result can be off by about 10 points either way.
- Every prepared build now wins 42-59%; 4 frontline and spellbound sit just below half.
  Wild strikers were strong because of Chain Brawler's Attack, not the Wild trait:
  removing the trait barely changed their 73%. Its Attack went from 8 to 6.
- 98% of the prepared team's losses are at the boss, so earlier fights wear the team
  down more than they end runs.
- Two-player runs of the Frayed Hollow are not measured. The Area Dungeons are, below.
- The simulation cannot say whether runs are fun or whether losses feel fair. Real
  playtests decide the next tuning.

### The Area Dungeons

`RunDungeonCatalog` holds every Dungeon. Four belong to an Area and are entered from it:

| Dungeon | Area | From level | Players | Opens |
| --- | --- | --- | --- | --- |
| Brightbell Parade Trial | Bellbloom Meadows | 5 | 2 | Emberglass Orchard |
| Emberglass Procession | Emberglass Orchard | 11 | 2 | Kitewind Heights |
| Kitewind Summit | Kitewind Heights | 17 | 2 | The Mirrorfen |
| Mirrorfen Descent | The Mirrorfen | 19 | 1 or 2 | - |

- Beating the boss opens the next Area for each player in the same transaction as the loot.
- A boss that opens an Area gains 10% HP and Attack each time it beats a team, up to 40%,
  until someone beats it. This is shared by everyone, as before. The entry screen says so.
- Gold, XP and shop prices follow the Area.

Measured 2026-12-29 with `npm run simulate:dungeon-runs -- 100 --area`, at the level each
Dungeon asks for, in that Area's Equipment, with one teammate per player:

| Team | Brightbell | Emberglass | Kitewind | Mirrorfen |
| --- | --- | --- | --- | --- |
| Two prepared players | 47% | 55% | 51% | 58% |
| Two, no healer | 73% | 82% | 81% | 84% |
| Two, no teammates | 0% | 0% | 0% | 0% |
| Two, 3 levels early | 23% | 36% | 37% | 43% |
| One prepared player | - | - | - | 21% |

- No fight reached the 60 second limit. Nearly all losses of prepared teams are at the boss.
- Two Heroes who bring no teammate do not win. Free recruits are offered daily, and the
  entry screen says who comes along.
- A team without a healer wins more often than one with a healer, because healers tire.
  Real playtests decide whether that needs a change.

### Dungeon levels

Beating a Dungeon's boss opens it at level 2, then 3, 4 and 5, for each player who was there.
Each level keeps every twist below it and adds one. The rules are in
`src/domain/DungeonLevelPolicy.js`; each Dungeon's own strength is `levelStrength` in its content.

| Level | New twist | Gold and XP | The boss drops |
| --- | --- | --- | --- |
| 1 | - | as before | an item |
| 2 | More Elites, and some you must fight | +50% | Rare or better |
| 3 | Monsters start every fight with their skill ready | +100% | two, Rare or better |
| 4 | The Dungeon's healer stands by the boss | +150% | Epic or better, and Rare or better |
| 5 | Potions, rest and meals heal half | +200% | two, Epic or better |

- The entrance shows all of it, and the preview carries it as `dungeon.levels`, so looking
  through the levels asks the server nothing. A locked level can be read, not entered.
- The entrance starts on the hardest level already beaten, never on a harder one.
- The party leader chooses from the levels the leader has open. Everyone in a won run has
  beaten that level, so a friend who comes along opens the next one too.
- Level 1 is unchanged and is all the next Area asks for. Losing or winning a harder level
  neither angers nor calms the boss that guards an Area, and its anger stays at level 1.
- `player_dungeon_levels` holds the best level per player and Dungeon. When the table is
  first made it is filled from won runs, so earlier winners start with level 2 open.
- A saved run without a `level` is level 1 (`test/fixtures/run-before-levels.json` is one).

Measured 2026-12-29 with `npm run simulate:dungeon-runs -- 100 --levels`, 100 runs each.
"Fitting" is the prepared team from the tables above. "Well equipped" is 3 levels higher in
the Area's better drops with two upgrades each. "Veteran" is 6 levels higher in fully
upgraded Epic gear (Legendary in the Mirrorfen):

| Dungeon | Fitting, 1 | Well equipped, 2 | 3 | 4 | Veteran, 3 | 4 | 5 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Frayed Hollow | 55% | 55% | 19% | 3% | 98% | 83% | 33% |
| Brightbell Parade Trial | 45% | 46% | 15% | 3% | 100% | 95% | 32% |
| Emberglass Procession | 55% | 53% | 21% | 2% | 97% | 70% | 28% |
| Kitewind Summit | 47% | 50% | 46% | 3% | 97% | 59% | 28% |
| Mirrorfen Descent | 64% | 54% | 27% | 6% | 97% | 73% | 25% |

- A fitting team wins level 2 in 0-2% of runs, which is why the entrance names the level and
  gear each one asks for. A well equipped team wins level 1 every time and level 5 never.
- Fewer than 1 fight in 100 at any level reached the 60 second limit, through the healer.
- The simulated player never leaves early and takes the first choice that suits it. More
  Elites also means more cards, so that twist alone would make runs easier; the added
  strength is tuned around it.

### "?" rooms

One or two stops on each map hold a choice instead of a fight. The seven rooms are plain data
in `src/content/RunRoomEventCatalog.js`; `RunRoomEventPolicy` works out each option in full,
with its Gold and its named card, and the button shows exactly that.

- Walking on is always possible and always free. A choice never brings anyone below 1 HP.
- Only the Coin Well is random, and its odds are on the button. The phone shows every other
  choice on the tap; for the well it waits for the server.
- The Guarded Chest names its Elite first. After "Fight for it" the room is an Elite room.
- The leader chooses, as for routes, cards and shops. A given potion is the leader's.
- The rooms took over some Shops and rest stops, which first cost a fitting team about 8
  points at level 1. Stronger choices brought it back ("Fitting, 1" above).

## Boundaries

New domain policies and repositories live in their own files; do not grow
`GameService` or `SQLiteGameRepository`. Fights use `simulateArenaCombat`. Each
command commits its fight, deaths, loot, Gold, and version in one transaction.
Existing saved runs and historical replays stay readable.
