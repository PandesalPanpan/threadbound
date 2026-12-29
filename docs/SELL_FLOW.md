# Canonical Sell flow

M7-03 replaces the legacy player-facing salvage transaction with a canonical **Sell** use case while preserving migration aliases for older clients and persisted terminology.

## Authoritative boundary

`EquipmentSellPolicy` owns whether an item may be sold and the Gold value of a sale. `InventoryService.sell()` coordinates the use case. `SQLiteInventoryRepository.sellItem()` owns the destructive transaction that reads the persisted item, derives its policy-owned Sell value, removes the item, and credits carried Gold.

The browser does not calculate Sell value or decide whether an item is eligible. The existing Inventory rich card remains the chat-first presentation surface and keeps its explicit confirmation step. The repository does not accept a caller-authored payout amount, so an internal or stale caller cannot mint extra Gold or underpay a sale.

## Selling several, and the rest of the Bag

- **One command:** the Bag sells one or many items with `POST /api/items/sell` (`InventoryService.sellMany`, at most 200 items) and an `Idempotency-Key`. All items sell or none does, with one receipt: `Adventurer sold 12 items · +84 Gold.` A repeated key changes nothing. The phone sends the total it showed; if the real total differs, nothing is sold.
- **Prices:** every item in the dashboard carries `sellValue` from `equipmentSellValue`, or `null` when it can never be sold. The phone only adds these up.
- **Lock:** `POST /api/items/:id/lock` saves `items.locked`. A locked item is refused by single and bulk selling, and is never used up in cooking. It can still be worn, upgraded and lost like any other gear.
- **Spare items:** `spareGear` in `src/domain/BagPolicy.js` picks what nobody needs. An item is spare when the player owns, for every fighter on the team, another item for that slot that is at least 2 Strength better or at least as good in every way. Weapons are compared only within one role and Skill, and Healing must be matched. Worn, locked and teammates' gear is never picked.
- **Strength** (`EquipmentStrengthPolicy`) is one number from the item budget's own weights: 1 Attack, 1 Defense, 1 Speed, 4 Max HP or 1% Crit count as 1, and a special effect adds 1. Healing counts only for a healer.
- **Wear the best:** `POST /api/items/wear-best` puts on the strongest item per slot when it beats what is worn. It never takes from a teammate. A Weapon is only swapped within the Hero's role; a stronger one of another role is named and left to the player.
- **New:** `items.seen` marks what arrived since the Bag was last opened. Saves from before start with nothing new.

`BagPolicy.js` has no imports because the phone runs the same functions to show a result on the tap. The server always decides again.

## Sell value

M7-03 intentionally preserves the old salvage economics so the migration does not unexpectedly inflate or deflate existing inventories:

- Common: 4 Gold
- Uncommon: 7 Gold
- Rare: 12 Gold
- Epic: 20 Gold
- Legendary: 32 Gold
- Mythic: 50 Gold
- plus half of the item's other bonuses, rounded down (see `equipmentSellValue`)

The formula lives in domain policy, not browser code.

## Safety rules

A Sell is rejected when:

- the player is in an active dungeon/run;
- the item is equipped in **any** canonical slot (Weapon, Helmet, Armor, Boots, Accessory);
- the item came from a Honey purchase;
- the item is bound or otherwise protected;
- the player locked it, or a hired teammate wears it;
- the item is not owned by the player or no longer exists.

The repository repeats the active-run, ownership, equipped-slot, Honey-source, and protection checks inside `BEGIN IMMEDIATE`. It also derives the payout from that same persisted item snapshot. Item deletion and Gold credit occur in the same transaction, so a failed or raced Sell cannot delete gear without payment, pay without deleting the gear, or substitute a caller-chosen price.

Honey-purchased Training Cache gear is deliberately non-sellable. Threadbound must not convert Threaded-owned premium spending into locally minted Gold.

## Stream receipt

A committed sale publishes one `ItemSold` event. The Adventure Stream projects it as one concise public receipt:

`Adventurer sold Cinder Helm · +12 Gold.`

Historical `ItemSalvaged` events remain readable but are projected with canonical Sell/Gold wording instead of reviving Thread Dust terminology.

## Migration compatibility

The old names remain only as temporary transport/code aliases:

- `InventoryService.salvage()` delegates to `sell()`;
- `SQLiteInventoryRepository.salvageItem()` delegates to `sellItem()` and ignores the retired caller-authored salvage payout;
- the existing `/api/items/:itemId/salvage` route therefore executes the canonical Sell transaction until the HTTP transport is retired or renamed safely;
- response fields `salvaged` and `threadDust` remain compatibility aliases alongside canonical `sold`, `gold`, and `goldEarned`;
- `SALVAGE_BY_RARITY` remains a read-only compatibility export pointing at the domain-owned Sell value table.

New gameplay code should call the Sell API at the Service Layer and use Gold terminology.

## Verification

`test/bag-policy.test.js`, `test/bag-service.test.js` and `test/e2e/react-bag.local.spec.js` cover selling several, locks, spare items, Wear the best and the new mark.

`test/inventory-salvage.test.js` now proves the canonical transaction: successful atomic sale, transaction-owned valuation that ignores a caller-supplied payout, all-slot equipped protection, Honey/protected-item rejection, active-run recheck inside the write transaction, and compatibility delegation.

`test/inventory-sell-stream.test.js` proves one canonical `ItemSold` receipt and canonical projection of old `ItemSalvaged` history.

`test/e2e/inventory-rich-card.spec.js` exercises the mobile chat-first Sell journey using ordinary Shop equipment: confirmation does not mutate state, confirmed Sell removes the item, credits the exact server-owned Gold value, and adds exactly one public Sell receipt.

M7-03 changes behavior/copy but not the Inventory card layout, so it does not introduce a new mobile hierarchy or separate screen.

## Handoff

After M7-03 is merged and green on `main`, continue **M7-04 — add a simple crafting recipe model when item ingredients justify it**. Do not introduce a new headline crafting currency merely to support recipes; ingredients should remain ordinary items unless product direction explicitly changes.
