# Raid Boss

One giant boss is out at a time, for every player. It has one shared HP bar. Alone or in a group, everyone who hits it earns a chest.

## Rules

- **Attack:** your Hero and hired teammates fight it for up to 20 seconds on the shared arena engine, rested. Hunt HP is neither used nor changed, and there is no fee. What the team dealt comes off the shared HP. The last blow counts only for what was left.
- **3 attacks a UTC day.** Every attack pays Gold and XP: a typical one like 2.5 Hunts in your highest Area, a weaker one less (never under a quarter of that), a stronger one no more. Teammates get the same XP.
- **Arrival:** a boss waits until somebody hits it. It then stays for three UTC days, counting the first. If it falls, the next one arrives at the next 00:00 UTC. If it leaves, the next one arrives right then.
- **Chests:** one for each helper, whether the boss fell or left. The tier follows your attacks or your damage counted in typical attacks, whichever is better. It is never a ranking. A chest waits until it is opened, also after the next boss came.

| Chest | Typical attacks | Gold (quest rewards of your Area) | Potions | Item |
| --- | --- | --- | --- | --- |
| Small | 1 | 0.75 | 1 | Usual odds |
| Big | 2 | 1 | 2 | Common half as likely |
| Royal | 3 | 1.5 | 3 | Never common |

A Dungeon run and an Auto-Hunt block attacks (`ActivityLockPolicy`). Opening a chest is always allowed.

## How the HP is sized

`HP = typical hit x (2.5 + 1.8 x helpers)`, decided on arrival and never changed.

- `helpers`: how many hit the last boss. `typical hit`: the average of each helper's best attack on it.
- The first boss has no record. It takes half of those who opened the game since yesterday, and measures up to four of their teams.

That is about 4 attacks for one player, 11 for five, and 20 for ten, out of 3 each a day. The boss has no Defense, so new players count, and its Attack follows the attacker's Hero level and team size. All numbers are in `RaidPolicy`, `RaidBattle`, and `RaidBossCatalog`.

## How it works

- `RaidService.attack` is one idempotent command: the fight, the shared HP, the player's row, the pay, and the last blow are one transaction. The same request key is answered with the same fight, worked out again from what it started from.
- `RaidService.turn` lets the old boss go and the next one in. The server calls it every 20 seconds, and so do the raid routes. Calling it again changes nothing.
- Chat gets one line when a boss arrives, falls, or leaves. Single attacks are not in chat: they show on the boss itself and in its list of helpers.
- After each attack, every connected phone gets one `raid` notice with the new HP and who hit. The phone moves the bar from it and asks the server for nothing. The open boss screen loads once more when a boss falls or a new one comes.
- `/api/dashboard` carries `raid`: name, art, HP, your attacks left, and waiting chests, from one indexed read.

| Table | Holds |
| --- | --- |
| `raid_bosses` | One row for each visit: HP, typical hit, arrival, when it leaves, when it ended |
| `raid_helpers` | One row for each player and boss: damage, best attack, attacks, and the chest (`opened_at`, contents) |
| `raid_last_attacks` | The start of each player's latest attack, to answer a repeated request |

Routes: `GET /api/raid`, `POST /api/raid/:id/attack`, `POST /api/raid/:id/chest`.
