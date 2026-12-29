# Duels

A Duel is team against team: a Hero with their hired teammates against another. It is for sport. It never changes anyone's HP, Gold, Honey, XP, or items, and it adds a win, loss, or draw to both records.

## Against a rival

The Leaderboard lists Guild Hall rivals. A rival brings as many teammates as the player does, up to three, so a new player without a team still meets one opponent. Who they bring is in `src/content/GuildHallTeamCatalog.js`: the same recruits players hire, at the rival's level.

## Against a player

One player asks, from Town or the Leaderboard, and nothing happens until the other accepts.

- A challenge waits one day. A player can have 5 waiting for an answer, and 10 can wait for one player.
- After "Not now" the same player can ask again after 10 minutes.
- Asking someone who already asked you accepts their challenge.
- The player who accepts must be free: a Dungeon run blocks it, as it blocks other Duels. The one who asked may be doing anything, because a Duel uses nobody's HP.
- Teams fight as they are when the challenge is accepted.
- Asking, declining, and taking back are private and tell only the two players. The Duel itself is one public receipt in the chat.
- It counts for both players' daily goals.

`src/domain/DuelChallengePolicy.js` holds these rules, `DuelChallengeService` runs them, and `SQLiteDuelChallengeRepository` keeps the challenges. Every step is one command with a request key. Accepting saves the answer and the Duel in one transaction, so a repeated tap fights nothing twice. The dashboard carries what waits for the player in `duels`: `received`, `sent`, and `fought` (Duels someone accepted that the challenger has not looked at yet).

## The fight

`src/domain/DuelBattle.js` puts both teams into the shared arena battle at full HP. Both sides follow the same rules:

- Team traits apply to both.
- Each team keeps its own formation. The opponent's is turned around to face the challenger.
- Both choose whom to attack in the same way (`context.evenSides`). Without it, the far side targets like monsters do.
- When two fighters are ready at the same moment, a seeded coin decides who acts first. A fixed pattern let one side win up to 90% of Duels between equal teams. `test/duel-teams.test.js` keeps this even.
- Healers tire as they do in Dungeons, so two healers cannot hold a Duel until time runs out.

The captains win or lose, whoever is left standing. The server saves the Duel once, from the challenger's side. The other player's phone turns the board around (`frontend/src/battle/otherSide.js`), so everyone sees their own team at the front and their own win or loss.

## Tests

`test/duel-service.test.js`, `test/duel-teams.test.js`, `test/e2e/react-team-duels.local.spec.js`, and `test/e2e/duel.spec.js`.
