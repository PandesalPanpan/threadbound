# First steps, training and visits

## The first minutes

- `NewcomerPolicy`: below level 3 monsters have 1 Attack less, and a level-up fills the HP bar.
- `FirstStepsPolicy`: one next step at a time (Hunt, hire, wear, Quest, level 3, Dungeon). `FirstStepsReader` gathers the facts and stops asking the save once the player has entered a Dungeon. The dashboard sends it as `nextStep`; `NextStep.jsx` shows it above the chat box at a fixed height, and hides it on phones shorter than 640 px so that a fight still fits.
- Below half HP the third quick button becomes Heal and drinks a potion on the tap. Hunt never moves. At 0 HP the buttons are Heal, Town and Team, never Games.
- Any Weapon goes on when the Hero holds none, whatever its role.

Measured with 300 simulated Heroes who Hunt every 15 seconds and never heal: 2% had lost by Hunt 6 and 30% by Hunt 12. Before this it was 76% and 100% with the same method. A test server with 70 Heroes at normal pace gave 66% by Hunt 6 before the change.

## An Area teaches up to its top level

`AreaTrainingPolicy`: up to the Area's recommended top level every Hunt and Adventure pays full XP. Above it, manual fights pay a half, a quarter, then a tenth, and Auto-Hunt pays none. Gold and items stay. The last Area always pays in full, because nothing follows it. Teammates learn by their own level. Opening the next Area still takes two real players.

## Visits

`player_visits` holds one row per player and day, with the first and last moment seen. `VisitService` writes at most every five minutes. `scripts/show-visits.mjs` prints the summary, see `HOSTING.md`.
