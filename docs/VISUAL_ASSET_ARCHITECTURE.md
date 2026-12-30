# Visual Asset Architecture and Execution Plan

## Outcome

The five project-owned AI-generated sheets in `public/assets/generated/` remain source masters for existing catalog IDs. New equipment rewards and starter offers use 240 committed SVG source masters from the Figma `THREADBOUND · ITEM ASSET SOURCES` section, alongside the existing character library. The deterministic generator writes 764 lossless WebP catalog entries across the legacy sheets, Figma battle concepts, the item library, and the character library. Threadbound entities and Arc Manifests reference stable `visualAssetId` values rather than file paths or sheet coordinates.

## Decisions

1. Keep source sheets, all 340 Figma SVG masters, and generated runtime assets committed.
2. Use canon-neutral semantic IDs, labels, descriptions, and tags.
3. Keep `visualAssetId` optional for backward compatibility, but validate it strictly when present; v2 NPC artwork, when supplied, must be a `character` asset.
4. Require new AI-authored content, through generation guidance, to select exact allowlisted IDs.
5. Use deterministic fallbacks only for legacy content with no explicit mapping.
6. Expose a compact shortlist in world context and the complete authoring catalog through a separate endpoint.
7. Serve content-hashed runtime files with one-year immutable caching.

These boundaries follow Fowler-style Registry and Data Mapper responsibilities: the visual catalog is the registry, while canonical/manifest entity IDs are mapped to presentation assets without teaching gameplay objects about URLs or crop geometry.

## Data flow

`source sheet or Figma SVG master -> deterministic extractor -> runtime WebP + catalog -> visual asset mapper -> UI`

An Arc Manifest may carry `visualAssetId` on an enemy, boss, or item template. A v2 NPC may optionally carry a character-only ID. Validation checks both existence and kind. Runtime dungeon/reward/Town materialization preserves stable IDs, and browser presentation resolves them through the catalog.

## Authoring contract

Asset IDs have the form `<kind>.<semantic-name>.v<version>`, for example `mob.shadow-beast.v1`. The supported manifest kinds are:

- `mob` for ordinary enemies
- `boss` for bosses
- `item` for item templates
- `character` for players, allies, and optional v2 NPC artwork

New equipment defaults use the Figma item library. Its 156 slot-compatible equipment artworks provide semantic item IDs and labels for generated rewards; the remaining assets cover shields, consumables, materials, and utility art. Two Figma names that overlap legacy sheet IDs use version 2, preserving the original version 1 art. Catalog records carry source node IDs and collection provenance; compact world context and the Workshop endpoint omit runtime URLs and provenance.

The Figma character library remains grouped by authoring family: humanoids (boards XIII–XIX) can author `character` or `mob` aliases; common mobs (XX–XXVII) author `mob`; elite boards (XXVIII–XXIX) author `mob` and `boss`. The stable IDs are derived from the source name, for example `character.road-sellsword.v1`, `mob.marsh-blob.v1`, and `boss.iron-husk.v1`. Catalog records carry family, role, board category, and source-master provenance.

## Blender figures and pictures

Since 2026-12-30 the figures, items and icons are modelled in Blender by the scripts in `art/blender/` (owner request: bright and chunky, neither childish nor dark). The semantic IDs did not change, so saves, content and Arc Manifests keep working.

- `kit.py` holds materials, rounded shapes, bones, light and camera. `gear.py`, `people.py` and the other part files build on it. Each `cast_*.py` lists models with their moves and picture height.
- `python art/blender/render.py <frames> [names]` renders with the `bpy` package (Blender 5, CPU is enough, about ten seconds a figure). `node art/blender/pack.mjs <frames> [names]` writes `public/assets/generated/figures/v1/<name>.webp`, the still, and `<name>.moves.webp`, the sheet of 8 by 3 frames of 192 px: idle, walk, attack.
- `public/assets/generated/things/v1/<visualAssetId>.webp` does the same for items and icons.
- `npm run assets:generate` prefers these pictures over the older source of the same asset and adds `moves` to the catalog record of a figure that has a sheet.

`Figure` with `move` and the battle board show the still first and swap to the sheet once it is decoded (`frontend/src/screens/moves.jsx`). Only a transform moves. Long lists stay still, and phones that save data or ask for less motion never fetch a sheet.

## Regeneration

Run `npm run assets:generate`. The command removes only generator-owned, content-hashed WebP files under `public/assets/runtime/`, recreates sheet crops, renders the committed Figma battle, item, and character sources, and rewrites `public/visual-asset-catalog.js`. Review changed images and catalog labels before committing.

## Rollout and compatibility

Older sheet-backed item IDs remain registered so persisted inventory and legacy content keep resolving to their original artwork. Existing manifests without `visualAssetId` remain valid. Canonical entities use explicit presentation mappings; unmapped legacy/generated entities receive a deterministic same-kind fallback.

## Verification plan

- Generator determinism: rerunning produces the same catalog and filenames.
- Catalog integrity: IDs are unique, URLs resolve, Figma item source masters match their provenance, and kind lookup rejects mismatches.
- Manifest validation: valid same-kind IDs pass; unknown and cross-kind IDs fail.
- Runtime propagation: published enemy/boss, generated item, and illustrated v2 NPC/Town data retain explicit IDs.
- HTTP behavior: runtime assets return long-lived immutable cache headers.
- Presentation: mob, boss, item, character, and icon crops are visually reviewed for clipping.
