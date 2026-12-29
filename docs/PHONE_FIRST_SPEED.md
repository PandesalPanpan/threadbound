# Fast on a phone

Owner-approved on 2026-12-28. The server is far from many players, so the game must not wait for it to draw.

## Opening the game

- **Splash:** `frontend/index.html` draws a splash with inline CSS, before any script loads.
- **Last screen:** `frontend/src/shell/snapshot.js` keeps the last dashboard, Area and up to 8 chat entries in `localStorage` for 3 days. The game draws them at once, then replaces them with the server's answer.
- **Installed app:** `public/manifest.webmanifest` and `public/sw.js` let players add Threadbound to the home screen. The worker keeps the page shell, built files, art and the art list. It never keeps commands or any other `/api` answer.
- **One phone, two players:** signing in from Threaded names the player, and a last screen that belongs to someone else is thrown away before it is drawn.
- **Signing out** clears the last screen. A 401 also clears it and opens the sign-in page.
- After a deploy, a player may see the old page once. The next opening uses the new one. If its scripts are gone, the page repairs itself with one reload.

## Tapping

`frontend/src/shell/optimistic.js` draws safe results on the tap: potions (in the Bag, in chat and in a Dungeon), moving fighters, and Ready. Each has one possible outcome, already written on the screen.

- It is an overlay on server state, never a second source of truth. The server's answer replaces it; a refusal removes it and says why.
- Fights, loot and games of chance are never guessed.
- In co-op, a partner's update can arrive before the answer: the guess is laid over the newest server state, so neither is lost.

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

Icons went from 17.0 KB to 6.6 KB on average. Items and icons are stored at 144 px, since they are drawn at 28 to 56 px.
