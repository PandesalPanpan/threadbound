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
  and a boss. The next stop's enemies are visible before committing.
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

### Interruptions
- Unfinished Blackjack hands and Dungeon runs are saved and shown in a Resume bar.
  Quitting never costs a team or a wager.
- A Blackjack hand may stay open during Hunts. It stands automatically after 10
  minutes without an action, settled by the server on next access or a sweep.
- Hunts, Adventures, Duels, hiring, and Auto-Hunt are blocked during a run.

### Auto-Hunt
- Runs on the server for up to 8 hours, also while the app is closed.
- The player picks stop conditions: low HP percentage, Gold or loot target, or
  time. At low HP it either stops or rests and then continues.
- Earns about half of manual hunting (tune). Never causes permanent death.
- Blocks manual Hunts, Adventures, and Dungeon runs. Chat, Shop, Bank, and
  gambling stay available. One summary receipt on finish, not one per fight.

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

GET  /api/dungeon-runs/active         { run: RunView|null }
GET  /api/dungeon-runs/preview/:dungeonId   { dungeon, risk, canEnter, reason|null }
POST /api/dungeon-runs                { dungeonId }
POST /api/dungeon-runs/:id/move       { version, nodeId }
POST /api/dungeon-runs/:id/formation  { version, placements }
POST /api/dungeon-runs/:id/ready      { version, ready }          two-player only
POST /api/dungeon-runs/:id/fight      { version }
POST /api/dungeon-runs/:id/card       { version, cardId|null }    null skips
POST /api/dungeon-runs/:id/buy        { version, sku }
POST /api/dungeon-runs/:id/rest       { version, choice: "heal"|"train" }
POST /api/dungeon-runs/:id/potion     { version, fighterId, potionId }
POST /api/dungeon-runs/:id/continue   { version }                 leaves shop or rest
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
RunView     { id, version, dungeonId, name, status: "active"|"won"|"left"|"lost",
              phase: "map"|"prepare"|"card"|"shop"|"rest"|"finished",
              map: { rows, nodes: [{ id, row, col, type: "fight"|"elite"|"shop"|"rest"|"boss",
                     next: [nodeId], state: "done"|"current"|"open"|"locked", threat: [EnemySummary] }] },
              currentNodeId, players: [{ playerId, name, ready, leader }],
              team: [Fighter], fallen: [Fighter], traits: [Trait],
              cards: [Card], cardChoices: [Card],
              shop: { offers: [{ sku, name, price, kind, sold, visualAssetId }] }|null,
              enemies: [EnemySummary & { position }], potions: [{ id, name, heal, quantity }],
              loot: { gold, items: [Item] }, risk: { carriedGold, lootGold, lootItems, teammates },
              lastBattle: { id, outcome, arenaReplay, deaths: [fighterId], rewards }|null }
Card        { id, name, description, rarity }
EnemySummary{ id, name, visualAssetId, role, maxHp, attack, count }
AutoHuntView{ id, status: "hunting"|"resting"|"finished", startedAt, endsAt, settings,
              totals: { fights, wins, gold, xp, items: [Item] }, team: [Fighter], stopReason|null }
```

`arenaReplay` is the existing versioned `arena-combat-replay`. The leader chooses
the route, cards, and shop purchases; each player places only their own fighters.

## Boundaries

New domain policies and repositories live in their own files; do not grow
`GameService` or `SQLiteGameRepository`. Fights use `simulateArenaCombat`. Each
command commits its fight, deaths, loot, Gold, and version in one transaction.
Existing saved runs and historical replays stay readable. The Frayed Hollow moves
first; other Dungeons keep the current flow until PV2-O07.
