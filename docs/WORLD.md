# A world to walk in

Owner request, 2026-12-29: places like the ones in classic browser adventures, with every action quick.

Each Area is one street, drawn in `frontend/src/world/`. Dungeon gates stand on the left, Town is in the middle, and the hunting field is on the right. Every Area keeps the same order, so a player learns the way once, but has its own light, land and landmarks.

- **Tap a door** and the Hero dashes there and it opens. A dash is never longer than 260 ms, however far.
- **Tap a person** and they speak at once. The server's line replaces the first one when it knows about your Quests.
- **Tap the ground** and the Hero walks there. It waits for nothing. Other players are told where, see below.
- **The hunting field** shows what lives in the Area. Hunt still picks the enemy, so the field has one button.
- **The two ends** are a long way apart, so `‹ Dungeons` and `Hunt ›` stand at the top right while their end is out of sight. Dungeons walks to the gates; Hunt hunts.
- The list of places under the street does the same things, for speed and for screen readers.

## Rules

- The street is a picture of server state, never a source of it. Where the Hero stands is never saved on the server. The phone keeps it for the tab (`sessionStorage`), so the Codex, which is a page of its own, leads back to its own door.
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
- **Waving:** the sheet has a Wave button. Your Hero walks up to them and waves, and on their phone it says so.

## Talk, emotes, and good news

`acts.js` holds what each drawn Hero says and shows, `Acting.jsx` draws it, and `acting.css` moves it.

- **Bubbles** come from the chat entries every phone already gets live. Nothing is sent for them. Two lines of plain text, for 3 to 5 seconds, one per Hero. Whoever speaks beside someone who is speaking gets the next line up, and with three lines taken the oldest goes.
- **Commands** typed in chat ("party", "bank") are not talk and show no bubble.
- **Say** posts through the ordinary chat route with `said: true`, so a word like "help" said in Town stays something to say. It shows at once, and comes back into the box when the server refuses it.
- **Emotes** are only a picture: `POST /api/street/emote` with a name from `EMOTES` in `StreetPolicy.js`, 3 at once and then 1 a second. They leave with the next beat as `acted: [[who, emote, at whom]]`, are kept nowhere, and are not sent at all by a Hero who is alone. `at` is passed on only when that player stands in the same street.
- **Good news** ("Level 6!", "Golden Slime beaten!", "Grand Chest!", "Epic find!", "+50 Gold!") is read from receipts, and a fact that is not in one is not shown. Never about yourself: your fight may still be playing.
- **Cost:** a Hero listens for itself, so a bubble draws one Hero. While the street is off screen or the game is hidden, talk and emotes are dropped, not kept for later. A bubble appears without moving, because Chrome wakes the main thread for about six frames wherever an animation starts, repeats, or ends. Emotes are one round each for the same reason.
- `World` is memoised and figures read the art list from its own context (`useAssets`), so chat arriving behind the street does not draw it again. Give `World` props that stay the same.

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

Talk and emotes, 10 people standing around you, 390 x 844, 4x slowed CPU, median of 3 runs of 6 seconds on a busy machine, the build before against this one:

| | Before | With bubbles and emotes |
| --- | --- | --- |
| Everyone standing still | 3.2% | 2.7% |
| 1 message a second | 4.7% | 6.5% |
| 4 messages a second | 11.9% | 13.0% |
| 4 messages a second, Team screen open | 9.7% | 7.6% |
| All 10 emote at the same moment, every 2 seconds | | 7.8% |
| 5 emotes a second | | 14.8% |
| All 10 walking every second | 21.5% | 14.7% |

Most of what a message costs is the chat itself.
