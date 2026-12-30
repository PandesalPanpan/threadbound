# Your Hero's look and title

Owner request, 2026-12-29: a Hero that is the player's own, as in classic browser adventures.

On the Profile a player chooses their Hero's picture and one title. Both are for show: they change no fight, and neither Gold nor Honey can buy one.

## Rules

- **Looks** are in `src/content/HeroLookCatalog.js`. Some are free. The others open through levels, Dungeons cleared and different enemies beaten. A locked look shows what it takes and how far the player is.
- A look must be current character art that belongs to nobody: no townspeople, Leaderboard rivals or enemies. A test checks this.
- A player who never chose keeps the picture picked from their id, and that first look always stays on offer.
- **Titles** are in `src/content/TitleCatalog.js`. Each is an achievement (`title-<id>`), so the Codex and the Leaderboard count it too. An earned title is never taken back.
- Goals may only ask for what `src/domain/HeroGoalPolicy.js` can measure, and those are counts other parts of the game already keep. Nothing is counted for titles alone.
- "Go on N Hunts" uses the Leaderboard's Hunt count. Auto-Hunt fights are not in it.

## How it works

- `heroStyles(repository)` in `src/application/PlayerLooks.js` is the one place that knows a player's picture and title. Streets, fights, the Team, Dungeon runs, Duels and the Leaderboard all ask there. It keeps answers in memory, so a dashboard needs no extra read. This relies on one server process.
- A fight in chat keeps the picture it was fought with. A Dungeon run in progress shows the look as it is now.
- `HeroService` works out all progress when the Profile opens (`GET /api/hero`) and gives any title that is due, so what was done before titles existed counts. In play, it checks only the titles that the last event can move.
- `POST /api/hero/look` and `POST /api/hero/title` need a request key and answer with the dashboard. They publish `HeroChanged`, which updates the street. There is no chat message for them.
- New titles wait in `titleNews` on the dashboard. The phone tells about all of them in one note, after the player's own fight in chat has ended. The note leaves by itself, and `POST /api/hero/titles/seen` keeps it from coming back.
