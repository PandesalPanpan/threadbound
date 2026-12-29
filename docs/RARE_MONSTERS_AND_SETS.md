# Rare monsters and Equipment sets

## Rare monsters

`RareMonsterPolicy` owns the rule. One Hunt in 12 meets a golden version of the Area's monster ("Golden Thread Wolf"): 1.2x HP, 3x Gold, 2x XP, and a certain item from the Area's loot table moved up one rarity.

- The server decides with the same roll that picks the monster. The phone learns it from the reply to the Hunt (`rare: true` on `HuntResolved`) and never before.
- A golden monster keeps its ordinary id, so Quests, daily goals, the Hunt streak and the Codex count it as usual. Losing to one is an ordinary loss.
- Against a team one golden monster leads ordinary ones.
- Auto-Hunt never meets one. Like the Hunt streak, it belongs to the Hunts a player starts, and the Auto-Hunt screen says so. Auto-Hunt therefore pays half of an *ordinary* Hunt.
- Golden wins are also counted in `player_bestiary` under `rare:<monster id>`. The Codex shows them next to the normal count ("Beaten ×14, 2 golden").
- The gold look is a CSS filter on the existing art. The banner is shown once, for two seconds, and stands still under reduced motion.

## Equipment sets

`EquipmentSetPolicy` owns the sets and their bonuses. An item belongs to the set of its material (`materialFamily`), so items players already own count. Shop gear and older items never stored a material; `SQLiteItemMapper` reads it from their art. There is nothing to migrate.

| Set | Materials | 2 pieces | 3 or more |
| --- | --- | --- | --- |
| Traveler | wood, leather, lucky | +1 Speed | +4 Max HP |
| Guard | iron, steel, white, silver | +4 Max HP | +1 Defense |
| Orchard | nature, royal | +8 Max HP | +1 Defense |
| Ember | fire, sun | +1 Attack | +2% Crit |
| Frost | ice, moon, water | +1 Speed | +2 Defense |
| Star | arcane, gold, angel | +2% Crit | +2 Attack |
| Night | void | +2% Crit | +8 Max HP |
| Dawn | holy | +8 Max HP | +2 Defense |

The bonus for 3 pieces comes on top of the one for 2. The two starter items in the Shop are both Guard, so its first bonus is Max HP: +1 Defense there made the first Dungeon too easy (`test/simple-dungeon-balance.test.js`).

- `deriveCharacterStats` adds the bonuses, so Hunts, Dungeons, Duels, teammates, rivals and every shown number agree. Saved Max HP uses the same `equipmentMaxHpBonus`.
- Each bonus has a `strength` in the weights of `EquipmentStrengthPolicy`; a test keeps the two equal.
- "Wear best" compares whole outfits, not single items. It never wears a stronger item that costs more set bonus than it brings, and may pick a weaker one that completes a set. It always ends at least as strong as it started.
- "Sell spare items" keeps a piece of another set unless something beats it by more than any set step could give.

Checked with 100 random outfits per Area against that Area's monsters, the same gear with and without sets. Hunts won stayed at 100% in Areas 1 and 2 and at 99% in Area 3, and went from 88% to 90% in Area 4. HP lost per Hunt fell by 0 to 6 points.
