# A world to walk in

Owner request, 2026-12-29: places like the ones in classic browser adventures, with every action quick.

Each Area is one street, drawn in `frontend/src/world/`. Dungeon gates stand on the left, Town is in the middle, and the hunting field is on the right. Every Area keeps the same order, so a player learns the way once, but has its own light, land and landmarks.

- **Tap a door** and the Hero dashes there and it opens. A dash is never longer than 260 ms, however far.
- **Tap a person** and they speak at once. The server's line replaces the first one when it knows about your Quests.
- **Tap the ground** and the Hero walks there. It waits for nothing. Other players are told where, see below.
- **The hunting field** shows what lives in the Area. Hunt still picks the enemy, so the field has one button.
- The list of places under the street does the same things, for speed and for screen readers.

## Rules

- The street is a picture of server state, never a source of it. Where the Hero stands is never saved.
- One set of drawings in `scenery.jsx` serves every Area through the colours in `world.css`. Nothing is downloaded for it.
- The street scrolls natively. Only `transform` and `scale` move. Reduced motion stops all of it.
- A new Area needs a palette, a hill line, and a few props. A new place needs one entry in `places.js`.

## Other players

Everyone with a live connection stands in the street of the Area they last travelled to, with their name. This includes players who are reading chat or looking in their Bag. A title they wear stands under the name. Tap one to see their title, level, what they wear, and how to play together.

- **Who is here** is kept in memory by `src/application/StreetService.js`. It is a picture for others, never game state: no rule may read it. A restart forgets it, and phones fill it again when they reconnect.
- **Joining and leaving** follow the realtime connection (WebSocket or SSE, `RealtimeHub.watchConnections`). Several tabs are one Hero. A phone that is back within 3 seconds never blinks.
- **Messages:** arriving gives one picture of the street. After that, everything that happens within a quarter of a second goes out as one `street` message, and only to players in that Area.
- **Walking** is reported with a small POST (`/api/street/walk`), because the socket only speaks from server to phone and a POST uses the sign-in and error handling that exist. The phone sends the last place at most every 1.2 seconds, and nothing while nobody else is there or the game is hidden. The server takes a number only, keeps it on the street, and allows 3 at once and then 1 a second.
- **Private by design:** others get the player id, name, level, title and look, which the Leaderboard shows too. Equipment is asked for on the tap. Asking about someone who is not in your street gives the same answer whether they are offline, elsewhere, or do not exist.
- **Drawing:** at most 12 Heroes, your party first, one to a spot, below the signs and clear of the people of the Town. Places are therefore close, not exact, and others step aside for you. The button at the top left counts everyone and lists up to 60 by name. `Neighbours.jsx` listens by itself, so a walk redraws one Hero and not the street.
- **A new look or title** (`HeroChanged`) sends that one Hero again, the same way as an arrival, so nobody has to reload. See `HERO_LOOKS_AND_TITLES.md`.
- **Party:** the sheet uses the join code that parties already have. There is no invite to accept.
- **Duel:** asks them for a [team Duel](DUEL_SHARED_BATTLE.md#against-a-player). Nothing happens until they accept.

## Measured

On a 4x slowed CPU in a test container, Town keeps the main thread 1.3% busy and causes no layout. A door opens about 0.13 s after the tap.

With 12 other players (same slowed CPU, 10 seconds each, a noisy container):

| | Main thread busy |
| --- | --- |
| 12 others standing still | 2.6% |
| 1 of them walking every second | 8 to 13% |
| All 12 walking every second, the most the server allows | 9 to 11% |
| The same while the Team screen is open | 2 to 3% |

The longest single task was 55 ms. Each phone received less than 1 KB a second of news in the busiest case.
