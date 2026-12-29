# Daily goals

Owner request, 2026-12-29: a small reason to play today, without a punishment for not playing.

Each day a player has three small goals. All three earn a Daily Chest. Any four days in a week, Monday to Sunday, earn a Weekly Chest.

- **No streak.** The four days need not be in a row, and a missed day costs nothing.
- **An earned chest waits** until it is opened, also after midnight or the end of the week.
- **Days** change at midnight UTC, like the hiring roster (`rosterDay`).

## The goals

Drawn per player with the first look of the day, then fixed. One of each row:

| | Goals |
| --- | --- |
| In the field | Win 3, 4 or 5 Hunts, or hunt 2 kinds of monsters |
| A harder fight | Win 2 Dungeon fights, or finish a Duel. In a party: win 2 Dungeon fights together |
| In Town | Talk to 2 people, equip or sell something, or put Gold in the Bank |

Only what the player can do is drawn. Dungeon fights need Level 3, the level of the easiest Dungeon; before that it is a Duel, and never more than 3 Hunts. Equipment and Gold goals need something in the Bag or some carried Gold. Games of chance are never a goal. If the party ends, its goal becomes 2 ordinary Dungeon fights. Auto-Hunt wins count. A Duel between two players counts for both.

## What the chests pay

The Area is the highest one open when the goals were drawn.

| Gold | Area 1 | Area 2 | Area 3 | Area 4 |
| --- | --- | --- | --- | --- |
| One Hunt | 2 to 4 | 9 to 12 | 22 to 25 | 44 to 52 |
| Hunt streak: fifth, tenth win | 6, 14 | 12, 26 | 18, 38 | 24, 50 |
| An average Quest | 19 | 41 | 62 | 103 |
| **Daily Chest** (and 1 Potion) | 10 | 20 | 30 | 50 |
| **Weekly Chest** (2 Potions, 1 Equipment) | 20 | 40 | 60 | 100 |

A Daily Chest is half a Quest and a Weekly Chest is one Quest. A player can take new Quests all day, so four days of chests are worth three Quests, and all seven are worth four and a half. It is a thank-you, never the best way to earn. There is no XP in a chest.

## How it works

- `src/domain/DailyGoalPolicy.js` owns the goals, the weeks and the rewards.
- `src/application/DailyGoalService.js` listens to facts other services already committed. Each goal turns a fact into a key (the fight, the person, the item) and keeps the keys, so a fact told twice counts once.
- `src/infrastructure/SQLiteDailyGoalRepository.js` keeps one row with today's goals per player and one row per earned chest. The last goal and its chest are saved in one transaction.
- `POST /api/daily-goals/chests/:kind/:period/open` pays once. A second tap, or a retry after a lost answer, gets the same contents and no Gold.
- Progress travels in the dashboard (`dailyGoals`), which every command already answers with. There is no new polling. It costs three small indexed reads, and one write on the first look of the day.
- Progress posts nothing in the chat. Opening a chest posts one receipt.

Two events carry a little more for this: `HuntResolved` has `resolvedAt`, and `EnemyDefeated` from a Dungeon run has `battleId` and `partySize`.

## On the phone

The goals live on top of **Quests** in Town. Tapping a goal goes to where it is done. Next to the Gold on Home a small button shows `1/3` and opens the goals. It turns into a gold chest when one is waiting, and is gone when the day is done. After a Hunt it waits until the fight has played.

A chest shakes from the tap until the server answers. The phone never knows the Equipment inside before that.
