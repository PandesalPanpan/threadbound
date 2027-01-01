"""Every slime, toad, bug, plant, ghost and golem in the game."""
from critters import *

# name: (build, moves, picture height in units)
CAST = {
    'marsh-blob': (marsh_blob, SLIME, 2.5),
    'frost-blob': (frost_blob, SLIME, 2.62),
    'glow-jelly': (glow_jelly, JELLY, 2.5),
    'rot-pudding': (rot_pudding, SLIME, 2.75),
    'sap-ooze': (sap_ooze, SLIME, 2.65),
    'tar-slug': (tar_slug, SLUG, 2.35),
    'fen-toad': (fen_toad, TOAD, 2.24),
    'marsh-hopper': (marsh_hopper, TOAD, 2.02),
    'bog-titanling': (bog_titanling, TITAN, 3.1),
    'cap-shambler': (cap_shambler, SHROOM, 2.4),
    'spore-bud': (spore_bud, SHROOM, 2.2),
    'bloom-leech': (bloom_leech, LEECH, 2.2),
    'root-creeper': (root_creeper, CREEPER, 2.6),
    'thorn-sprout': (thorn_sprout, SPROUT, 2.5),
    'moss-maw': (moss_maw, MAW, 2.4),
    'grave-maw': (grave_maw, GRAVE, 3.82),
    'mold-mite': (mold_mite, BUG, 2.15),
    'mud-tick': (mud_tick, BUG, 2.38),
    'needle-gnat': (needle_gnat, FLY, 2.5),
    'pebble-beetle': (pebble_beetle, BUG, 2.28),
    'red-scarab': (red_scarab, BUG, 2.42),
    'root-ant': (root_ant, BUG, 2.5),
    'scrap-roach': (scrap_roach, BUG, 2.52),
    'glow-firefly': (glow_firefly, FLY, 2.42),
    'grave-wisp': (grave_wisp, WISP, 2.5),
    'shade-drifter': (shade_drifter, DRIFTER, 2.85),
    'hex-skull': (hex_skull, SKULL, 2.75),
    'iron-husk': (iron_husk, GOLEM, 3.05),
    'watcher-prime': (watcher_prime, WATCHER, 3.5),
}
MODELS = {name: entry[0] for name, entry in CAST.items()}
MOVES_BY_NAME = {name: entry[1] for name, entry in CAST.items()}
MOVES = SLIME
FRAME = {name: entry[2] for name, entry in CAST.items()}
