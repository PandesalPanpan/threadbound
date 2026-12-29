# Fast on a phone

Owner-approved on 2026-12-28. The server is far from many players, so the game must not wait for it to draw.

## Opening the game

- **Splash:** `frontend/index.html` draws a splash with inline CSS, before any script loads.
- **Last screen:** `frontend/src/shell/snapshot.js` keeps the last dashboard, Area and up to 8 chat entries in `localStorage` for 3 days. The game draws them at once, then replaces them with the server's answer.
- **Installed app:** `public/manifest.webmanifest` and `public/sw.js` let players add Threadbound to the home screen. The worker keeps the page shell, built files, art and the art list. It never keeps commands or any other `/api` answer.
- **One phone, two players:** signing in from Threaded names the player, and a last screen that belongs to someone else is thrown away before it is drawn.
- **From Threaded:** its link names who tapped it (`/auth/threaded?user=<Threaded id>`). If that person is already signed in here, the game opens without asking Threaded, and `public/sw.js` does it without asking any server. The name only confirms a session this browser already has, so it proves nothing by itself. Anyone else signs in as usual. After a week Threaded is asked again, which also brings a new name or picture. With Honey on, every visit signs in, because spending needs a fresh token.
- **Signing in** draws the splash after the first answer (`src/threaded/signInPage.js`) and downloads the game during the trip to Threaded and back.
- **Signing out** clears the last screen. A 401 also clears it and opens the sign-in page.
- After a deploy, a player may see the old page once. The next opening uses the new one. If its scripts are gone, the page repairs itself with one reload.

## Tapping

`frontend/src/shell/optimistic.js` draws safe results on the tap: potions (in the Bag, in chat and in a Dungeon), moving fighters, Ready, buying, the Bank, equipping, wearing the best, selling, upgrading, locking, taking a Quest, hiring, dismissing, starting and stopping Auto-Hunt, and in a Dungeon walking into a room the map shows, picking a card, resting and leaving. Each has one possible outcome, already written on the screen.

- It is an overlay on server state, never a second source of truth. The server's answer replaces it; a refusal removes it and says why.
- Fights, loot and games of chance are never guessed, and a result is never sent to the phone before the tap that asks for it: anyone could read it and Hunt only when they win.
- A Hunt shows the Hero setting off on the tap (`HuntWaiting.jsx`), which covers the trip and gives nothing away.
- A Dungeon fight does the same: the team steps up to the enemies the room already showed (`standingReplay.js`) only until the answer is there. Going in shows the door.
- A new room takes no taps for its first 350 ms, so a double tap on Go in never starts its Fight.
- A run command that loses a race with the partner's is sent again only if it still means the same: the same room, the same enemies, and never more potions than the button said.
- In co-op, a partner's update can arrive before the answer: the guess is laid over the newest server state, so neither is lost.

## One trip per tap

- `src/command-receipts.js` puts the chat entries a command wrote into that command's own reply. Commands with an `Idempotency-Key` are left alone, because a repeat must get exactly the first reply.
- Quests, travel and talking answer with the dashboard, the Area and the Quests, so nothing has to be asked again. A later check still runs, but never holds the player up.
- `frontend/src/shell/liveChanges.js` tells a player's own live notices from a partner's. Their own are skipped, because the reply already said it. Whatever still needs a look (HP, Gold, the Resume bar) is gathered into one quiet check.
- A partner's Dungeon screen gets the new view inside the notice itself, without a trip.
- Cards whose data is already on the phone (Area, Quest, Bank, Leaderboard) open on the tap and refresh behind the scenes.
- News about a friend that arrives while your own command is on its way is kept, and looked up right after the reply. The notice says who acted (`by`), so your own changes never cost a second look.

## Ready before the tap

- `frontend/src/shell/getReady.js` fetches the art of every monster in the current Area and the Team screen while the phone is idle. It does nothing when the player has Data Saver on.
- A run fetches the enemies behind the next two doors, and Team the gear it can show.
- The Dungeon list fetches the entrances the player can open.
- `useRemoteView` with a `name` opens a screen on its last answer. Its commands wait for the new one, so nothing is ever sent about an old state.

## Games of chance

- The games card opens on the tap. An open Blackjack hand is fetched when it appears in Resume, so its card and buttons need no trip.
- Coin, reels and cards start moving on the tap. A drawn card slides in face down, and only the server's answer turns it over. Nothing is guessed or sent early.
- Hit and Stand are one trip: the phone uses the hand it already shows. If that hand ended elsewhere, the server refuses and the games card opens.
- The purse waits for the table. The Gold total in the bar holds its old value until the coin or reels stop, so it cannot give the result away.

## Drawing the chat

A fight has about 300 elements and the chat holds 30 of them. Two rules keep that cheap:

- Every entry has `content-visibility: auto`, so a playing fight never makes the phone measure the other cards.
- An entry whose content did not change keeps its object (`sameContent.js`) and its row is memoised. Pass a new prop to `StreamRow` only when that card needs it.

## Motion

- Only `transform`, `scale` and `opacity` move, so the phone's compositor does the work.
- Everything stops under reduced motion.
- Games of chance celebrate only a payout above the wager. A returned wager and a loss are quiet, and near misses are never dressed up.

## Measured

With 250 ms latency, 4 Mbit/s and a 4x slowed CPU, in a test container (not the live server):

| | Before | After |
| --- | --- | --- |
| First visit, usable | 4.4 s | 3.5 s |
| Return visit, usable | 3.0 s | 0.9 s |
| Return visit, first paint | 0.48 s | 0.15 s |

From the tap in Threaded, same conditions, signed in to Threaded, median of 3. Setting up the secure connections is not included, so a real phone gains more on a return visit, which needs none:

| | Before | After |
| --- | --- | --- |
| First visit, something on screen | 1.1 s | 0.4 s |
| First visit, usable | 2.4 s | 2.0 s |
| Return visit, usable | 0.95 s | 0.17 s |

Taps, same conditions (2026-12-29). The Hunt is a median of 5 with 20 old fights in the chat; the others are one run each. Typing the command is included for cards opened in chat:

| | Before | After |
| --- | --- | --- |
| Hunt: the fight is on screen | 0.60 s | 0.37 s |
| Hunt: phone frozen during the first 3.5 s | 1.7 s | 0.15 s |
| Buy from the Shop | 1.10 s | 0.18 s |
| Put Gold in the Bank | 0.80 s | 0.21 s |
| Equip from the Bag | 1.47 s | 0.40 s |
| Open a Dungeon entrance | 0.97 s | 0.13 s |
| Enter a Dungeon | 1.11 s | 0.50 s |
| Open Team | 0.42 s | 0.17 s |
| Area card in chat | 1.00 s | 0.35 s |
| Open the games | 1.48 s | 0.76 s |
| Open a waiting Blackjack hand | 1.20 s | 0.28 s |
| Blackjack Hit: a card moves | 0.58 s | 0.07 s |
| Blackjack Hit: the real card | 0.58 s | 0.33 s |
| Open the Codex | 0.65 s | 0.25 s |

Dungeon, Team and Auto-Hunt, same conditions (2026-12-29), from the tap to the first change on screen, with the requests that tap caused. One run each on a build from before and after; the server is asked for the real answer in every case:

| | Before | After |
| --- | --- | --- |
| Hire, dismiss, change a teammate's gear | 0.29 to 0.32 s, 9 to 12 requests | 0.02 to 0.04 s, 2 |
| Move a teammate | 0.03 s, 5 | 0.03 s, 1 |
| Start Auto-Hunt | 0.30 s, 9 | 0.03 s, 3 (more once its first fight is over) |
| Stop Auto-Hunt | 0.28 s, 9 | 0.02 s, 3 |
| Enter a Dungeon | 0.33 s, 6 | 0.03 s for the door, 0.32 s for the map, 3 |
| Go in, any room | 0.29 to 0.34 s, 9 to 12 | 0.02 to 0.05 s, 1 |
| Fight | 0.31 to 0.33 s, 17 to 21 | 0.04 to 0.05 s for the team stepping up, 0.32 to 0.35 s for the fight, 4 |
| Take a card | 0.32 s, 9 | 0.04 s, 1 |
| Rest | 0.29 s, 9 | 0.03 s, 2 |
| Buy from a shop room | 0.30 s, 9 | 0.04 s, 2 |
| Leave | 0.30 s, 20 | 0.04 s, 4 |
| A partner sees the leader go in | 0.62 s | 0.09 s |
| A partner sees Ready | 0.64 s | 0.10 s |

Icons went from 17.0 KB to 6.6 KB on average. Items and icons are stored at 144 px, since they are drawn at 28 to 56 px.
