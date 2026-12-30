"""Which shape, family and touches each item and icon gets, and how it lies in its picture.

THINGS maps a visual asset id to (build, pose, pixels). pose: roll leans it in the picture,
tilt tips it towards you, turn turns it on its foot.
"""
from things import *

THINGS = {}
WEAPON = dict(roll=42, turn=10)     # Points up and to the right.
SWEEP = dict(roll=-40, turn=8)      # Bows and scythes, whose heads reach to the left.
BOTTLE = dict(tilt=10, turn=-14)
FACE = dict(tilt=6, turn=-16)       # Flat things, turned a little to show how thick they are.


def lies(name, build, pose, pixels=160):
    THINGS[name] = (build, pose, pixels)


def item(name, build, version=1, **pose):
    lies(f'item.{name}.v{version}', build, pose)


def icon(name, build, pixels=160, **pose):
    lies(f'icon.{name}.v1', build, pose, pixels)


def items(table, make=None, **pose):
    """table: {name: arguments for make}, or {name: build} without make."""
    for name, args in table.items():
        item(name, (lambda a=args: make(*a[:-1], **a[-1]) if isinstance(a[-1], dict) else make(*a)) if make else args, **pose)


# --- Weapons of the item library ---------------------------------------------------------------------------

items({
    'ashbite-sword': ('ash', 'thorn', dict(extra=['core'])),
    'threadsteel-longsword': ('thread', 'straight', dict(length=1.1, width=.125, extra=['wrap'])),
    'ember-edge': ('ember', 'wave', dict(hilt='horn', width=.14)),
    'moonlit-saber': ('moon', 'saber', dict(hilt='moon', width=.14)),
    'bramble-falchion': ('briar', 'falchion', dict(hilt='leaf', extra=['vine'])),
    'guildwatch-blade': ('guild', 'straight', dict(hilt='wing', width=.145, extra=['signs'])),
    'cinder-cleaver': ('cinder', 'cleaver', dict(length=.85, width=.16, hilt='none', extra=['flames'], end='ring')),
    'violet-needle': ('violet', 'needle', dict(length=.95, width=.12, hilt='disc', end='gem')),
    'dawn-rapier': ('dawn', 'needle', dict(length=1.1, width=.1, hilt='cup')),
    'ironroot-greatsword': ('ironroot', 'step', dict(length=1.1, width=.18, hilt='horn', extra=['vine'])),
    'hollow-fang': ('bone', 'fang', dict(hilt='horn', width=.16)),
    'glasswind-scimitar': ('glass', 'saber', dict(width=.17, hilt='wing', extra=['bubbles'])),
    'bronze-wardblade': ('bronze', 'leaf', dict(width=.16, extra=['signs'])),
    'nightweave-dirk': ('night', 'leaf', dict(length=.72, width=.13, hilt='wing', extra=['signs'])),
    'sunspoke-sword': ('sun', 'straight', dict(hilt='disc', extra=['spokes'], width=.14)),
    'stormcurve-blade': ('storm', 'saber', dict(width=.16, hilt='horn', extra=['bolts'])),
    'warden-shortsword': ('warden', 'leaf', dict(length=.8, width=.16)),
    'runebreaker': ('rune', 'cleaver', dict(width=.13, extra=['runes'])),
    'frostglass-dagger': ('frost', 'needle', dict(length=.72, width=.16, hilt='crystal', extra=['shards'])),
    'coilblade': ('gloam', 'wave', dict(length=1.05, width=.14, hilt='disc', extra=['wrap'])),
    'ashen-broadsword': ('ash', 'straight', dict(width=.19, length=.98, extra=['signs'])),
    'lantern-knife': ('lantern', 'leaf', dict(length=.72, width=.14, extra=['lamp'])),
    'crownless-sword': ('crownless', 'straight', dict(hilt='wing', width=.14, end='gem', extra=['core'])),
    'mirefang': ('mire', 'fang', dict(width=.17, hilt='horn', extra=['bubbles'])),
    'riftglass-saber': ('rift', 'saber', dict(width=.15, hilt='crystal', end='gem')),
    'threadpiercer': ('thread', 'needle', dict(length=1.05, width=.145, hilt='wing', extra=['wrap'], end='ring')),
    'honeyed-blade': ('honey', 'leaf', dict(width=.16, extra=['honey'])),
    'vaultbreaker': ('vault', 'step', dict(width=.19, extra=['signs'])),
    'duskwire-knife': ('dusk', 'saber', dict(length=.72, width=.15, hilt='disc', end='ring')),
    'emberthorn': ('ember', 'thorn', dict(width=.14, hilt='wing', extra=['core'])),
    'copperleaf-sword': ('copper', 'leaf', dict(width=.18, hilt='leaf')),
    'gloam-razor': ('gloam', 'cleaver', dict(length=.85, width=.14, hilt='none', end='ring', extra=['core'])),
    'skyshard-blade': ('sky', 'thorn', dict(width=.16, hilt='crystal', extra=['shards'])),
    'bonewhite-dagger': ('bone', 'leaf', dict(length=.7, width=.14, hilt='horn', extra=['signs'])),
    'starfall-greatblade': ('star', 'step', dict(length=1.1, width=.2, hilt='wing', extra=['signs'], end='gem')),
    'gravehook-saber': ('grave', 'hook', dict(width=.15, hilt='horn')),
    'briar-knife': ('briar', 'thorn', dict(length=.7, width=.125, hilt='leaf', extra=['thorns'])),
    'prism-edge': ('prism', 'straight', dict(width=.16, hilt='crystal', colors=RAINBOW)),
    'hearthsteel-sword': ('hearth', 'straight', dict(width=.16, hilt='horn', extra=['signs'])),
    'wanderer-s-blade': ('wanderer', 'straight', dict(width=.135, length=.95, extra=['feathers'])),
    'briar-throwing-knife': ('briar', 'leaf', dict(length=.6, width=.16, hilt='none', hold=.2, end='ring', extra=['signs'])),
}, sword, **WEAPON)
items({
    'ashwood-axe': ('ash', BEARD, dict(wood='#b07f4c')), 'threadsteel-axe': ('thread', AXE, dict(extra=['wrap'], back='spike')), 'copperhead-axe': ('copper', SPLIT, dict(back='hammer')),
    'frostbranch-axe': ('frost', AXE, dict(gem=True, extra=['branch'])), 'crownsplitter-axe': ('crownless', SPLIT, dict(double=True, extra=['crown'])), 'ironvine-axe': ('ironroot', AXE, dict(double=True, extra=['vine'])),
}, axe, **WEAPON)
items({
    'ember-maul': ('ember', 'block', dict(extra=['flames'])), 'violet-warhammer': ('violet', 'spike'), 'ironroot-hammer': ('ironroot', 'stone', dict(extra=['vine'])), 'hearth-maul': ('hearth', 'stone'),
    'starfall-hammer': ('star', 'block', dict(size=1.08)), 'sunforge-hammer': ('sun', 'round', dict(extra=['flames'])), 'prism-maul': ('prism', 'gems'), 'bronzebloom-hammer': ('bronze', 'round', dict(extra=['leaves'])), 'guildstone-maul': ('guild', 'stone', dict(extra=['ribbon'])),
}, hammer, **WEAPON)
items({'guildbreaker-mace': ('guild', 'flange'), 'vault-mace': ('vault', 'box'), 'honeycomb-mace': ('honey', 'hex'), 'bonewheel-mace': ('bone', 'wheel'), 'ashcoil-mace': ('ash', 'coil')}, mace, **WEAPON)
items({'nightbell-flail': ('night',), 'emberbell-flail': ('ember',)}, flail, roll=8, turn=8)
items({
    'cinder-pike': ('cinder', 'pike'), 'moonspike-spear': ('moon', 'spear', dict(extra=['ribbon'])), 'briar-halberd': ('briar', 'halberd', dict(extra=['vine'])), 'glasswind-glaive': ('glass', 'glaive'),
    'rainspike-spear': ('rain', 'crystal', dict(extra=['drops'])), 'duskhook-halberd': ('dusk', 'halberd', dict(extra=['ribbon'])), 'rift-pike': ('rift', 'crystal'), 'lantern-poleaxe': ('lantern', 'poleaxe', dict(extra=['lamp'])),
    'warden-spear': ('warden', 'spear'), 'mirehook-glaive': ('mire', 'hookglaive', dict(extra=['bubbles'])), 'goldleaf-halberd': ('goldleaf', 'halberd', dict(extra=['leaves'])), 'stormstake-spear': ('storm', 'bolt'),
    'gloam-pike': ('gloam', 'trident'), 'skyroot-poleaxe': ('sky', 'poleaxe', dict(extra=['vine'])), 'wanderer-s-spear': ('wanderer', 'spear', dict(extra=['ribbon'])), 'cinder-javelin': ('cinder', 'spear', dict(low=-.45, extra=['flames'])),
}, polearm, **WEAPON)
items({'gravewake-scythe': ('grave', 'scythe'), 'threadhook-scythe': ('thread', 'scythe', dict(extra=['ribbon'])), 'cinderwake-scythe': ('cinder', 'scythe', dict(extra=['flames']))}, polearm, **SWEEP)
items({
    'ashstring-bow': ('ash', 'recurve'), 'threadwind-bow': ('thread', 'arc', ['wings']), 'guildwatch-longbow': ('guild', 'long'), 'ironroot-shortbow': ('ironroot', 'short', ['leaves']),
    'lantern-arcbow': ('lantern', 'arc', ['lamp']), 'warden-longbow': ('warden', 'long', ['spikes']), 'stormglass-bow': ('storm', 'recurve', ['bolts']),
    'wood-bow': ('wood', 'long'), 'iron-bow': ('iron', 'recurve'), 'steel-bow': ('steel', 'recurve'), 'gold-bow': ('gold', 'recurve', ['spikes']), 'nature-bow': ('nature', 'recurve', ['leaves']),
    'void-bow': ('void', 'arc', ['spikes']), 'holy-bow': ('holy', 'arc', ['wings']), 'fire-bow': ('fire', 'arc', ['flames']),
}, bow, **SWEEP)
items({
    'ember-crossbow': ('ember', False, ['flames']), 'violet-repeater': ('violet', True), 'bonewire-crossbow': ('bone', False, ['teeth']), 'bronze-repeater': ('bronze', True, ['studs']),
    'wood-crossbow': ('wood',), 'iron-crossbow': ('iron',), 'steel-crossbow': ('steel', False, ['studs']), 'fire-crossbow': ('fire', False, ['flames']),
}, crossbow, roll=42, tilt=14)
items({
    'copper-sparkstaff': ('copper', 'spark'), 'starfall-staff': ('star', 'star'), 'rift-scepter': ('rift', 'crystal', dict(low=-.45, extra=['horns'])), 'prism-staff': ('prism', 'gems'), 'gloam-staff': ('gloam', 'eye'),
    'nature-staff': ('nature', 'curl', dict(extra=['leaves'])), 'arcane-staff': ('arcane', 'orb'), 'ice-staff': ('ice', 'crystal'),
}, staff, **WEAPON)
items({'hearth-wand': ('hearth', 'flame'), 'frostbranch-wand': ('frost', 'flake'), 'crownless-wand': ('crownless', 'crown'), 'embercoil-wand': ('ember', 'coil')}, wand, **WEAPON)
items({'vault-grimoire': ('vault',), 'honey-rune-tome': ('honey', 'rune'), 'nightcoil-tome': ('night', 'moon'), 'ironvine-tome': ('ironroot', 'leaf', ['vine'])}, tome, roll=8, tilt=8, turn=24)
items({'rain-orb': ('rain', 'rain'), 'graveglass-orb': ('grave', 'skull'), 'threadcaster-orb': ('thread', 'thread'), 'skyshard-orb': ('sky', 'sky')}, orb, tilt=8)
items({'dusklight-focus': ('dusk', 'eye'), 'goldleaf-focus': ('goldleaf', 'leaf'), 'wanderer-s-focus': ('wanderer', 'compass')}, focus, roll=10)
items({'sunforge-hand-cannon': ('sun',), 'guildspark-cannon': ('guild', 1.25)}, cannon, turn=-14)
item('moonshot-dart', lambda: darts('moon', 1), **WEAPON)
item('mirethorn-darts', lambda: darts('mire', 3), roll=12)
item('glasswind-chakram', lambda: chakram('glass'), tilt=8, turn=-20)
item('ashen-sling', lambda: sling('ash'), tilt=6)
item('cinder-quiver', lambda: quiver('cinder'), roll=24, tilt=8)

# --- The plain series of the older item sheet ----------------------------------------------------------------

OLD_BLADES = {
    'wood': ('straight', dict(hilt='none', width=.135)), 'iron': ('straight', dict(width=.135)), 'steel': ('straight', dict(width=.145)), 'gold': ('leaf', dict(hilt='wing', width=.16)), 'ice': ('thorn', dict(hilt='crystal', width=.16)),
    'void': ('thorn', dict(hilt='horn', width=.16, extra=['core'])), 'holy': ('step', dict(hilt='wing', width=.17, extra=['signs'])), 'fire': ('wave', dict(hilt='horn', width=.16, extra=['core'])),
}
for metal, (shape, look) in OLD_BLADES.items():
    item(f'{metal}-sword', lambda m=metal, s=shape, l=look: sword(m, s, **l), **WEAPON)
for metal, (shape, look) in {**{m: b for m, b in OLD_BLADES.items() if m not in ('steel', 'holy')}, 'crimson': ('fang', dict(hilt='wing'))}.items():
    item(f'{metal}-dagger', lambda m=metal, s=shape, l=look: sword(m, s, **{**l, 'length': .66, 'width': .14, 'hold': .26, 'extra': []}), **WEAPON)
items({'wood-spear': ('wood', 'spear'), 'iron-spear': ('iron', 'spear'), 'steel-spear': ('steel', 'pike', dict(extra=['ribbon'])), 'gold-spear': ('gold', 'spear'), 'ice-spear': ('ice', 'crystal'), 'void-spear': ('void', 'trident'), 'holy-spear': ('holy', 'pike', dict(extra=['ribbon'])), 'fire-spear': ('fire', 'trident', dict(extra=['flames']))}, polearm, **WEAPON)
items({'wood-axe': ('wood', BEARD), 'iron-axe': ('iron', AXE), 'steel-axe': ('steel', AXE, dict(back='spike')), 'gold-axe': ('gold', AXE, dict(double=True)), 'ice-axe': ('ice', SPLIT, dict(gem=True, back='spike')), 'void-axe': ('void', SPLIT, dict(double=True)), 'fire-axe': ('fire', BEARD, dict(double=True, extra=['flames']))}, axe, **WEAPON)

# --- Gear ----------------------------------------------------------------------------------------------------

items({
    'ashguard-shield': ('ash', 'kite'), 'threadsteel-buckler': ('thread', 'buckler'), 'lantern-shield': ('lantern', 'round'), 'ashscale-shield': ('ash', 'scale'),
    'wood-shield': ('wood', 'round', ['planks']), 'iron-shield': ('iron', 'round'), 'steel-shield': ('steel', 'heater'), 'gold-shield': ('gold', 'kite'), 'ice-shield': ('ice', 'kite', ['shards']), 'void-shield': ('void', 'kite', ['horns']), 'holy-shield': ('holy', 'heater', ['wings']), 'fire-shield': ('fire', 'heater', ['horns']),
}, shield, **FACE)
items({
    'ember-helm': ('ember', 'open', ['flame']), 'violet-visor': ('violet', 'visor', ['sweep']), 'bonecrest-helm': ('bone', 'open', ['skull', 'horns']), 'stormglass-helm': ('storm', 'visor', ['bolt']),
    'leather-hood': ('leather', 'hood'), 'iron-helmet': ('iron', 'open'), 'steel-helmet': ('steel', 'knight', ['sweep']), 'gold-helmet': ('gold', 'open', ['sweep']), 'ice-helmet': ('ice', 'open', ['crystals']), 'void-helmet': ('void', 'eyes', ['horns']), 'holy-helmet': ('holy', 'open', ['wings']), 'fire-helmet': ('fire', 'eyes', ['horns']),
}, helm, tilt=8, turn=-24)
items({
    'guildplate-coat': ('guild', 'coat', ['sign']), 'ironroot-cuirass': ('ironroot', 'plate', ['roots']), 'sunforge-plate': ('sun', 'plate', ['rays', 'sign']), 'bronzeweave-coat': ('bronze', 'coat', ['weave']),
    'wood-armor': ('leather', 'coat', ['studs']), 'iron-armor': ('iron', 'plate', ['studs']), 'steel-armor': ('steel', 'plate', ['sign']), 'gold-armor': ('gold', 'plate', ['gem']), 'ice-armor': ('ice', 'plate', ['crystals', 'gem']), 'void-armor': ('void', 'plate', ['spikes', 'gem']), 'holy-armor': ('holy', 'plate', ['wings', 'sign']), 'fire-armor': ('fire', 'plate', ['spikes', 'sign']),
}, cuirass, tilt=8, turn=-18)
items({
    'dusk-mantle': ('dusk', 'mantle', ['sign']), 'cinder-mantle': ('cinder', 'mantle', ['flames']), 'starfall-cloak': ('star', 'cloak', ['stars', 'sign']), 'crownless-cloak': ('crownless', 'cloak', ['fur', 'sign']),
    'nature-robe': ('nature', 'robe'), 'arcane-robe': ('arcane', 'robe', ['stars']), 'fire-robe': ('fire', 'robe', ['sign']), 'holy-robe': ('holy', 'robe', ['sign']), 'royal-robe': ('royal', 'robe', ['sign']), 'void-robe': ('void', 'robe', ['spikes']), 'shadow-robe': ('shadow', 'robe', ['spikes']), 'crimson-robe': ('crimson', 'robe'),
    'wood-cloak': ('wood', 'cloak', ['hood']), 'iron-cloak': ('iron', 'cloak', ['chain']), 'steel-cloak': ('steel', 'cloak'), 'gold-cloak': ('gold', 'cloak', ['chain', 'sign']), 'ice-cloak': ('ice', 'cloak', ['fur']), 'void-cloak': ('void', 'cloak', ['hood']), 'holy-cloak': ('holy', 'cloak', ['fur', 'sign']), 'fire-cloak': ('fire', 'cloak', ['spikes']),
}, cloak, tilt=8, turn=-14)
items({
    'cinder-boots': ('cinder', 'boot', ['flames']), 'moonstep-greaves': ('moon', 'greave', ['wings']), 'warden-boots': ('warden', 'boot', ['sign']), 'gloam-greaves': ('gloam', 'greave', ['sign']),
    'leather-boots': ('leather',), 'iron-boots': ('iron', 'greave'), 'royal-boots': ('royal', 'boot', ['gem']), 'gold-boots': ('gold', 'greave'), 'ice-boots': ('ice', 'boot', ['fur']), 'void-boots': ('void', 'greave', ['gem']), 'holy-boots': ('holy', 'boot', ['wings']), 'fire-boots': ('fire', 'greave', ['flames']),
}, boots, tilt=14, turn=34)
items({
    'briar-gauntlets': ('briar', 'gauntlet', ['thorns']), 'glasswind-gloves': ('glass', 'glove'), 'mirehide-gloves': ('mire', 'glove', ['claws']), 'ironvine-gauntlets': ('ironroot', 'gauntlet', ['vine']),
    'wood-gauntlets': ('wood', 'glove'), 'iron-gauntlets': ('iron', 'gauntlet'), 'steel-gauntlets': ('steel', 'gauntlet'), 'gold-gauntlets': ('gold', 'gauntlet'), 'ice-gauntlets': ('ice', 'gauntlet'), 'void-gauntlets': ('void', 'gauntlet', ['claws']), 'holy-gauntlets': ('holy', 'gauntlet'), 'fire-gauntlets': ('fire', 'gauntlet', ['claws']),
}, gloves, roll=16, tilt=6, turn=-10)
items({
    'copperloop-ring': ('copper', 'round', dict(extra=['loops'])), 'hearthstone-band': ('hearth', 'band'), 'prism-ring': ('prism', 'cluster', ['#ff7ad0', '#5fc3ff', '#ffe45a'], dict(metal=GOLD)), 'emberstone-ring': ('ember', 'flame', dict(metal=GOLD)),
    'wood-ring': ('wood', 'none'), 'iron-ring': ('iron', 'none'), 'steel-ring': ('steel', 'round'), 'gold-ring': ('gold', 'cut'), 'ice-ring': ('ice', 'cluster', ['#4fbfff', '#c8f2ff', '#7fd4ff'], dict(metal='#dbe8f8')), 'void-ring': ('void', 'round', dict(extra=['claws'])), 'holy-ring': ('holy', 'star'), 'fire-ring': ('fire', 'flame', dict(extra=['claws'], metal='#a85a6c')),
}, finger_ring, roll=14, tilt=4, turn=-10)
items({
    'vault-amulet': lambda: necklace('vault', [cut(ring(8, .35, 22.5), .1, gilt(), table=.85), sign('keyhole', .48, (0, -.1, 0), '#7f9ae0')]),
    'rainthread-pendant': lambda: necklace('rain', pendant('rain'), beads='#7fa4e0'),
    'nightcoil-amulet': lambda: necklace('night', [disc(.33, .08, mat('#515cd8', .4), (0, .05, 0)), crescent(.76, gilt('#ffd84a'), (0, -.05, 0))]),
    'skyshard-pendant': lambda: necklace('sky', pendant('sky', 'crystal'), beads='#7fa4e0'),
    'fang-necklace': lambda: necklace('bone', [tube([(.05, 0, .22), (0, 0, 0), (-.13, 0, -.26)], .13, mat('#fff6dc', .35), [1, .9, .05]), lathe((.05, 0, .2), [(.14, -.05), (.11, .06)], gilt('#d0ab74'))], '#a04c3c'),
    'silver-medallion': lambda: necklace('iron', [disc(.31, .11, steel('#c4d2e6')), disc(.24, .12, steel('#e8f2ff'), (0, -.02, 0)), sign('crest', .4, (0, -.1, 0), '#7f98c8')], '#a04c3c'),
    'water-pendant': lambda: necklace('rain', pendant('rain'), '#5a7ab0'),
    'fire-pendant': lambda: necklace('fire', [cut(sized(LOZENGE, .68), .1, gilt(), table=.8), cut(sized(LOZENGE, .52), .15, gemstuff('#ff3f34', .2), (0, -.05, 0), .45)]),
    'nature-pendant': lambda: necklace('nature', leaf(.66, '#4fbf4a', (0, -.02, -.02), 8), '#8a5a34'),
    'moon-pendant': lambda: necklace('moon', crescent(.82, shiny('#a98bff', .15), (.05, -.02, 0)), '#8e9bf5'),
    'sun-pendant': lambda: necklace('sun', put(sunny(), size=.58), '#d88a30'),
    'demon-pendant': lambda: necklace('crimson', [cut(sized(GEM, .52), .13, gemstuff('#ff3f5a', .2), table=.45)] + [spike(.34, mat('#a8456a', .5), (s * .26, .03, .06), s * 62, .34) for s in (-1, 1)] + [spike(.17, mat('#a8456a', .5), (s * .13, .0, .26), s * 18) for s in (-1, 1)], '#8f2440'),
}, tilt=2, turn=-8)
items({
    'honeycomb-belt': ('honey', 'hex'), 'threadbound-belt': ('thread', 'round'), 'guildmark-belt': ('guild', 'crest', ['studs']), 'leather-belt': ('leather', 'square', ['pouch']), 'iron-belt': ('iron', 'square', ['studs']), 'royal-belt': ('royal', 'round'),
    'gold-belt': ('gold', 'round', ['studs']), 'ice-belt': ('ice', 'gem'), 'void-belt': ('void', 'gem', ['horns']), 'holy-belt': ('holy', 'round', ['studs']), 'fire-belt': ('fire', 'gem', ['horns']),
}, belt, tilt=26, turn=-12)
items({
    'leather-bracer': ('leather',), 'iron-bracer': ('iron',), 'royal-bracer': ('royal',), 'gold-bracer': ('gold',), 'ice-bracer': ('ice', ['crystals']), 'void-bracer': ('void', ['spikes']), 'holy-bracer': ('holy', ['wings']), 'fire-bracer': ('fire', ['spikes']),
}, bracer, roll=10, tilt=30)
items({'graveward-charm': ('grave', 'skull'), 'goldleaf-charm': ('goldleaf', 'leaf')}, charm, turn=-10)
items({'rift-brooch': ('rift',), 'wanderer-s-brooch': ('wanderer', 'compass')}, brooch, **FACE)
item('frostweave-sash', lambda: sash('frost'), tilt=16, turn=-8)

# --- Supplies --------------------------------------------------------------------------------------------------

RED, BLUE = '#ff3b4e', '#3a8cff'
items({
    'minor-healing-flask': (RED, 'vial', None, dict(collar='#d8a060', level=.6)), 'healing-flask': (RED, 'round', 'plus', dict(collar='#d8a060')), 'greater-healing-flask': (RED, 'round', 'heart', dict(extra=['feet'])), 'major-healing-flask': (RED, 'bell', 'heart', dict(extra=['feet', 'handles', 'crown'])),
    'threadheart-elixir': ('#ff5fa0', 'cone', 'heart', dict(extra=['feet', 'thread'])), 'ember-tonic': ('#ff7a24', 'square', 'flame', dict(collar='#d8804a')), 'moonwater-draught': ('#8f9cff', 'round', 'moon', dict(collar='#dfe6ff', mark_color='#fffbe0')), 'briar-antidote': ('#6fc84a', 'cone', 'leaf', dict(collar='#a56b3c', extra=['leaf'], mark_color='#e4ffd0')),
    'glassskin-potion': ('#7feaf0', 'square', 'gem', dict(collar='#dff4ff', mark_color='#f0ffff')), 'ironroot-brew': ('#b87848', 'bell', 'leaf', dict(collar='#9fb0c6')), 'mana-vial': (BLUE, 'vial', None, dict(collar='#d8a060', level=.7)), 'greater-mana-vial': (BLUE, 'tall', 'drop', dict(extra=['feet'], mark_color='#e0f4ff')),
    'focus-tonic': ('#37b6ff', 'cone', 'eye', dict(second='#2f6fe0')), 'haste-draught': ('#ffd22e', 'tall', 'bolt', dict(extra=['wings'])), 'stoneguard-brew': ('#a9b3c6', 'square', 'crest', dict(collar='#7f8da6')), 'flameward-elixir': ('#ff4a2a', 'bell', 'flame', dict(extra=['feet'])),
    'frostward-elixir': ('#6fd0ff', 'bell', 'flake', dict(collar='#e2f6ff', extra=['feet'])), 'shockward-elixir': ('#7f6cff', 'bell', 'bolt', dict(mark_color='#ffe24a', extra=['feet'])), 'venom-ward-tonic': ('#8fd83a', 'tall', 'skull', dict(collar='#9a6ad8')),
    'health-potion': (RED,), 'mana-potion': (BLUE,), 'nature-potion': ('#43c95a', 'round', 'leaf', dict(mark_color='#d8ffb8')), 'arcane-potion': ('#9a5cff', 'cone', 'star', dict(mark_color='#ffe24a')), 'arcane-potion-2': ('#9a5cff',), 'stamina-potion': ('#ffb81f', 'round', 'bolt'),
    'fire-potion': ('#ff7a1f', 'round', 'flame'), 'clear-potion': ('#a8d8f4', dict(collar='#dbe8f8')), 'greater-health-potion': (RED, 'round', 'heart', dict(extra=['feet', 'handles'])),
}, flask, **BOTTLE)
item('luck-phial', lambda: flask('#ffcf3a', 'vial') + clover(.42, (0, -.24, -.12)), **BOTTLE)
item('flash-flask', lambda: flask('#fff07a', 'cone', collar='#8fa6c8') + [cut(star(8, .32, .15), .09, shiny('#ffffff', .7), (0, -.4, -.22), 0)], **BOTTLE)
item('smoke-jar', smoke_jar, **BOTTLE)
for name, (kind, tilt, turn) in {
    'guild-ration': ('ration', 26, -24), 'honeybread': ('honeybread', 26, -10), 'ember-stew': ('stew', 24, 0), 'mirefruit-bowl': ('fruit', 24, 0), 'starleaf-tea': ('tea', 24, -10), 'frostberry-tart': ('tart', 36, 0),
    'copper-jerky': ('jerky', 6, -10), 'mooncake-ration': ('mooncake', 52, 0), 'briar-soup': ('soup', 26, 0), 'wanderer-s-meal': ('roast', 26, -10),
}.items():
    item(name, lambda k=kind: food(k), tilt=tilt, turn=turn)
item('cinder-bomb', lambda: bomb('#7a6a96', '#ff8a2e', 'flame'), tilt=6)
item('thread-snare', snare, tilt=8, turn=-16)
item('ward-scroll', lambda: scroll('#2f7fff', 'crest'), roll=8, turn=-14, tilt=4)
item('recall-scroll', lambda: scroll('#9a5cff', 'swirl'), roll=8, turn=-14, tilt=4)
item('repair-kit', toolbox, tilt=12, turn=-20)
item('mending-salve', salve, tilt=22)
item('revival-charm', winged_heart, turn=-8)
item('dungeon-camp-kit', lambda: put(tent(), (0, .1, .1), size=.86) + [limb((-.5, -.42, -.36), (0, -.5, -.36), .13, .13, mat('#4f8cff', .75)), lathe((-.25, -.46, -.36), [(.145, -.035), (.145, .035)], mat('#fff0c8'), (0, 90, 9)), lamp(.44, at=(.42, -.45, -.27))], tilt=12, turn=-6)

# --- Materials, keys, keepsakes ----------------------------------------------------------------------------------

item('gold-coin', coin, tilt=6, turn=-24)
item('gold-coin', lambda: coin('crown', mark_color=GOLD), version=2, tilt=6, turn=-24)
item('silver-coin', lambda: coin('star', '#dbe8f8', '#9fb0ca', mark_color='#ffffff'), tilt=6, turn=-24)
item('coin-stack', coin_stacks, tilt=26)
item('coin-pouch', coin_pouch, tilt=8)
item('honey-point-crystal', lambda: crystals(['#ffb21f', '#ffd24a', '#ff9a1f', '#ffe27a', '#ffc53d'], '#c98a4b'), turn=-10, tilt=4)
item('rift-crystal', lambda: crystals(['#c050ff', '#5fe8ff', '#e080ff', '#8a5cff', '#5fd0ff']), turn=-10, tilt=4)
item('thread-shard', lambda: [cut(CRYSTAL, .17, gemstuff('#ff6a7a', .16), table=.42), tube([(-.3, .02, -.2), (0, -.36, -.12), (.32, -.02, 0), (0, .3, .05), (-.3, -.02, .1), (0, -.36, .18), (.27, 0, .28)], .045, mat('#fff0c8', .6))], roll=14, turn=-14)
item('violet-prism', lambda: [cut([(0, .55), (.52, -.35), (-.52, -.35)], .2, gemstuff('#a66cff', .16), table=.5, centre=(0, -.05)), cut([(0, .2), (.19, -.13), (-.19, -.13)], .04, gemstuff('#f0d0ff', .3), (0, -.2, -.05), .5)] + [slab((.5, .06, z), [(-.2, .04), (.24, .09), (.24, -.01), (-.2, -.04)], .05, shiny(c, .2), (0, r, 0), bevel=.01) for z, r, c in ((.08, -8, '#ff6f91'), (-.04, 2, '#ffe45a'), (-.16, 12, '#5fc3ff'))], turn=-8)
item('star-shard', lambda: [cut(star(5, .56, .26), .22, gemstuff('#ffd84a', .2), table=0), spark('#fff0b0', (.4, -.1, .42), .17), spark('#fff0b0', (-.44, -.1, -.34), .13)], roll=10, turn=-12)
item('ember-ore', lambda: ore('#8a6472', '#ff7a24', .5), tilt=14)
item('moon-ore', lambda: ore('#7f8cc8', '#e4ecff'), tilt=14)
item('ironroot-ore', lambda: ore('#b07f4c', '#d4e2f6', .1), tilt=14)
item('briar-herb', lambda: herb('briar'), roll=8)
item('moonleaf', lambda: herb('moon'), roll=16)
item('cinder-bloom', lambda: herb('cinder'), roll=8)
item('frostleaf', lambda: herb('frost'), roll=16)
item('frostcap-mushroom', mushroom, tilt=6)
item('warden-cloth', lambda: folded_cloth('warden'), tilt=26, turn=-24)
item('ash-leather', pelt, turn=-16, tilt=6)
item('bone-fragment', big_bone, roll=42)
item('monster-fang', big_fang, roll=14)
item('boss-core', boss_core)
items({'copper-key': ('copper', 'ring'), 'silver-key': ('steel', 'clover'), 'vault-key': ('gold', 'vault', 3), 'dungeon-key': ('iron', 'skull')}, key, roll=40, turn=-10)
item('guild-seal', seal, turn=-12)
item('quest-scroll', lambda: rolled_scroll('#e5344a'), roll=-32, tilt=10)
item('quest-scroll', lambda: scroll('#e5344a'), version=2, roll=8, turn=-14, tilt=4)
item('treasure-map', folded_map, tilt=14, turn=-10, roll=-4)
item('rune-tablet', lambda: [cut([(-.36, .5), (.2, .52), (.4, .36), (.38, -.5), (-.38, -.5)], .16, mat('#93a3c4', .7), table=.84, bevel=.03)] + [sign('rune', s, (x, -.18, z), '#5ff0ff') for x, z, s in ((-.14, .18, .42), (.16, -.02, .42), (-.12, -.28, .3))], turn=-20, tilt=6)
item('ancient-relic', relic, tilt=6)
item('threadbound-emblem', lambda: [puff(HEATER, .16, gilt(), full=.3), puff(sized(HEATER, .82), .13, mat('#e5483c', .4), (0, -.09, 0), full=.4)] + [hoop(.15, .055, mat('#fff4dc', .4, 0, .1), (x, y, z)) for x, y, z in ((-.12, -.24, .13), (.12, -.27, .13), (0, -.3, -.07))], **FACE)
items({
    'sapphire': ('#3f8cff', GEM), 'ruby': ('#ff3f56', ring(8, .5, 22.5)), 'amethyst': ('#a65cff', CRYSTAL),
    'emerald': ('#2fcf6a', [(-.24, .52), (.24, .52), (.42, .34), (.42, -.34), (.24, -.52), (-.24, -.52), (-.42, -.34), (-.42, .34)]),
}, shown_gem, roll=10, turn=-14)
item('fire-crystal', lambda: hung_crystal('#ff4a34', gilt(), flame(.36, (0, -.24, -.04))), roll=22, turn=-14)
item('ice-crystal', lambda: hung_crystal('#7fdcff', steel('#dbe8f8'), snowflake(.38, '#ffffff', (0, -.24, -.04), .08)), roll=22, turn=-14)
item('lucky-clover', clover, roll=8)
item('white-feather', lambda: feather(quill='#8fa6c8'), roll=34)
item('angel-feather', lambda: wing('#fffaf0', '#ffdf9a'))
item('hourglass', hourglass, roll=10, tilt=8)
item('compass', compass, **FACE)
items({'iron-treasure-chest': ('#b8743e', '#a3b0c4'), 'gold-treasure-chest': ('#c4622e', GOLD, '#3f9aff'), 'royal-treasure-chest': ('#7a4ae0', GOLD, '#ff4d6a', True)}, chest, tilt=20, turn=-24)
item('heart-icon', big_heart, turn=-10)
item('mana-drop', lambda: big_drop(BLUE), turn=-10)
item('attack-icon', lambda: sword('steel', width=.15, thick=.07), **WEAPON)
item('defense-icon', lambda: shield('steel', 'heater'), **FACE)
item('speed-icon', lambda: winged_boot('#3f9ff0', '#c4e2ff'))
item('critical-icon', lambda: [cut(star(8, .56, .27, 100), .15, shiny('#ff5a24', .15), table=0), put(sword('gold', 'needle', length=.7, width=.15, hilt='wing', hold=.2), (-.12, -.22, -.14), (0, 40, 0), .85)], turn=-6)
item('poison-icon', lambda: big_drop('#7fd03a') + skull(.5, '#f4ffdc', at=(0, -.24, -.13)), turn=-8)
item('burn-icon', lambda: flame(depth=.24), turn=-10)
item('freeze-icon', lambda: snowflake(1, '#5fc4ff', thick=.08), turn=-10)
item('party-link-icon', lambda: [hoop(.27, .09, gilt(), (-.2, -.04, 0)), hoop(.27, .09, shiny('#3f8cff', .1), (.2, .04, 0)), ball((-.2, -.04, 0), .14, shiny('#ff5a5a')), ball((.2, .04, 0), .14, shiny('#5fd06a'))], roll=-8, turn=-8)

# --- The sheet of 60 icons -----------------------------------------------------------------------------------------

icon('attack-sword', lambda: sword('steel', length=.95, width=.16, thick=.07), **WEAPON)
icon('defense-shield', lambda: shield('steel', 'heater'), **FACE)
icon('armor-helmet', lambda: helm('steel', 'knight', ['sweep']), tilt=8, turn=-24)
icon('chest-armor', lambda: cuirass('steel', 'plate', ['sign']), tilt=8, turn=-16)
icon('boots', lambda: boots('leather'), tilt=14, turn=34)
icon('gauntlet', lambda: gloves('steel', 'gauntlet'), roll=16, tilt=6, turn=-10)
icon('magic-ring', lambda: finger_ring('gold', 'cut', ['#3a9cff']), roll=14, tilt=4, turn=-10)
icon('magic-necklace', lambda: necklace('steel', [cut(sized(LOZENGE, .78), .1, gilt(), table=.8), cut(sized(LOZENGE, .6), .15, gemstuff('#3a9cff', .2), (0, -.05, 0), .45)]), turn=-8)
icon('health-potion', lambda: flask(RED), **BOTTLE)
icon('mana-potion', lambda: flask(BLUE), **BOTTLE)
icon('health', big_heart, turn=-10)
icon('mana', lambda: [ball((0, 0, 0), .5, gemstuff(BLUE, .14)), ball((-.2, -.4, .24), (.12, .04, .075), shiny('#ffffff', .9), (0, -38, 0)), sign('star', .56, (.03, -.5, -.03), '#d8f0ff')])
icon('energy', lambda: two_tone(BOLT, '#4fd63a', '#c8ff8a'), turn=-14)
icon('poison', lambda: skull(1.0, '#8fe04a', '#2f5a34') + [ball((x, -.1, z), r, shiny('#6fd03a', .15)) for x, z, r in ((-.46, -.36, .1), (.47, -.3, .13), (.34, -.5, .075))], turn=-8)
icon('bleed', lambda: big_drop('#f0283c') + put(big_drop('#f0283c'), (.4, .05, -.3), size=.45), turn=-8)
icon('burn', lambda: flame(depth=.24), turn=-10)
icon('freeze', lambda: snowflake(1, '#5fc4ff', thick=.08), turn=-10)
icon('stun', dazed, tilt=14)
icon('sleep', lambda: letter_z(.72, (-.22, 0, -.22), '#8a6cff') + letter_z(.5, (.24, -.05, .2), '#987aff') + letter_z(.36, (.54, -.08, .54), '#a68cff'), turn=-10)
icon('curse', lambda: [puff(sized(FLAME, 1.3, (0, .08)), .2, shiny('#8a45f0', .2), (0, .2, 0), centre=(0, -.1))] + skull(.88, '#e8d8ff', '#4a2a8a', at=(0, -.14, -.14)), turn=-8)
icon('holy-damage', lambda: [slab((0, 0, 0), CROSS, .2, gilt(), bevel=.045), slab((0, -.09, 0), sized(CROSS, .72, (0, .035)), .08, shiny('#fff2b0', .3), bevel=.015)] + [spark('#ffd24a', (s * .37, -.05, z), .17) for s in (-1, 1) for z in (.44, -.28)], turn=-12)
icon('impact', lambda: [cut(star(9, .56, .32, 95), .14, shiny('#ff6a24', .2), table=0), cut(star(9, .42, .24, 75), .14, shiny('#ffc23a', .3), (0, -.08, 0), 0), cut(star(9, .22, .13, 95), .1, shiny('#fffbe0', .7), (0, -.18, 0), 0)], turn=-10)
icon('wind', wind)
icon('target', target, **FACE)
icon('flight', wing)
icon('level-up', lambda: two_tone(ARROW, '#35c040', '#a8f070', .68), turn=-16)
icon('level-down', lambda: put(two_tone(ARROW, '#ee3440', '#ff9a90', .68), rot=(0, 180, 0)), turn=-196)
icon('healing', lambda: two_tone(PLUS, '#35c84c', '#d8ffd0', .66) + [spark('#6fe07a', (.5, -.1, .46), .18), spark('#6fe07a', (-.48, -.1, -.44), .15)], turn=-12)
icon('feather', feather, roll=34)
icon('party', lambda: bust('#ff6a3a', '#8a4a2a', (-.42, .24, -.1), .88) + bust('#3fbf5a', '#ffcf5a', (.42, .24, -.1), .88) + bust('#2f7fff', '#5a3a2a', (0, -.2, .0), 1.05, '#dbe8f8'), tilt=4)
icon('chest', lambda: chest('#c4622e', GOLD), tilt=20, turn=-24)
icon('inventory-bag', backpack, tilt=8, turn=-20)
icon('key', lambda: key('gold'), roll=40, turn=-10)
icon('locked', padlock, **FACE)
icon('gold', lambda: put(coin(size=.36), (.3, .16, .22)) + put(coin(size=.47), (-.1, -.12, -.08)), tilt=6, turn=-22)
icon('crystal-currency', lambda: shown_gem('#3fb0ff', GEM), roll=8, turn=-14)
icon('royal-currency', lambda: [disc(.5, .16, gilt('#f0a020')), hoop(.44, .06, gilt(), (0, -.06, 0)), disc(.4, .17, mat('#7a4ae0', .35), (0, -.01, 0)), sign('crown', .58, (0, -.13, 0), GOLD)], tilt=6, turn=-20)
icon('quest-scroll', lambda: scroll('#e5344a'), roll=8, turn=-14, tilt=4)
icon('map', folded_map, tilt=14, turn=-10, roll=-4)
# The Dungeon door and the campfire are also shown large, at 150 to 230 pixels.
icon('dungeon', lambda: arch(mat('#5a4a9a', .5, 0, .12), GOLD) + wall_torch((-.52, -.26, .06)) + wall_torch((.52, -.26, .06)) + jewel('#ff4d5e', (0, -.18, .54), .2), tilt=10, pixels=384)
icon('campfire', campfire, tilt=14, pixels=320)
icon('forge-anvil', anvil, tilt=16, turn=-24)
icon('crafting-hammer', lambda: hammer('steel', 'round', marked=False), **WEAPON)
icon('upgrade', lambda: put(two_tone(ARROW, '#35c040', '#a8f070', .68), (0, -.05, .16), size=.95) + [lathe((0, 0, -.42), [(.5, -.1), (.46, .02), (0, .02)], mat('#93a3bf', .6)), lathe((0, 0, -.36), [(.36, -.05), (.34, .04), (0, .04)], mat('#c4d2e6', .6))], tilt=14)
icon('camp', tent, tilt=12, turn=-6)
icon('enemy-banner', banner, turn=-16, tilt=4)
icon('portal', lambda: arch(shiny('#9a45ff', .4)) + swirl('#e8b8ff', (0, 0, -.05), .78, 1.7, .085, .7), tilt=10)
icon('battle', crossed_swords)
icon('radiance', lambda: [cut(star(8, .44, .27, 67.5), .1, shiny('#ff9a1f', .15), table=0), cut(star(4, .6, .22), .2, shiny('#ffd23a', .2), (0, -.06, 0), 0), ball((0, -.22, 0), .1, shiny('#fffbe0', .8))], turn=-10)
icon('arcane-flame', lambda: flame(outer='#8a3cf0', middle='#c46aff', inner='#ffd8ff', depth=.24), turn=-10)
icon('nature', lambda: leaf(1.0, '#3fbf46', depth=.16), roll=34)
icon('water', lambda: big_drop('#2f9aff'), turn=-10)
icon('fire', lambda: flame(outer='#f0342a', middle='#ff8a1f', inner='#ffe45a', depth=.24), turn=-10)
icon('light', sunny, turn=-8)
icon('earth', lambda: ore('#b8906a', None) + leaf(.34, '#5fbf4a', (.16, -.34, .3), 40) + leaf(.28, '#7fd46a', (-.02, -.36, .28), -30), tilt=14)
icon('wind-2', cyclone, tilt=12)
icon('shadow', lambda: crescent(1.3, shiny('#8a5cf0', .12), (.1, 0, 0)) + [spark('#c8a4ff', (.26, -.04, .12), .18), spark('#c8a4ff', (.42, -.04, -.16), .12)], turn=-8)
icon('lightning', lambda: two_tone(BOLT, '#ffb01f', '#fff2a0'), turn=-14)
icon('ice', lambda: crystals(['#7fdcff', '#4fb8ff', '#a8ecff', '#d0f6ff', '#5fc4ff']), turn=-10)
icon('arcane', lambda: spiral('#8a45f0', '#c88aff'), turn=-8)

# One emblem for each team trait. Each has its own outline and its own colour, so it reads at 20 pixels.
icon('trait-shieldwall', lambda: [puff(HEATER, .17, shiny('#1f5fe0', .05), full=.3), puff(sized(HEATER, .78), .13, shiny('#4f9cff', .08), (0, -.1, 0), full=.4)] + [slab((0, -.24, z), [(-.26, 0), (0, .17), (.26, 0), (.26, -.15), (0, .02), (-.26, -.15)], .07, mat('#ffffff', .35, 0, .15), bevel=.02) for z in (.17, -.1)], turn=-10)
icon('trait-deadeye', lambda: [hoop(.36, .11, shiny('#ff4f24', .08)), ball((0, -.03, 0), .17, shiny('#ffc23a', .25))] + [limb((math.cos(a) * .34, 0, math.sin(a) * .34), (math.cos(a) * .56, 0, math.sin(a) * .56), .09, .09, shiny('#ff4f24', .08)) for a in (i / 4 * TAU for i in range(4))], turn=-10)
icon('trait-spellbound', lambda: [cut(star(4, .6, .28), .24, shiny('#8f38ff', .1), table=0), cut(star(4, .42, .2, 45), .16, shiny('#c78aff', .15), (0, 0, 0), 0), ball((0, -.2, 0), .12, shiny('#fff0ff', .7))], turn=-10)
icon('trait-lifebinder', lambda: [puff(HEART, .26, shiny('#2fb84a', .1), centre=(0, .02), full=.62), tube([(0, -.16, -.4), (.01, -.27, -.1), (0, -.24, .2)], .042, mat('#e4ffc8', .4, 0, .15), [1.2, 1, .4])] + [limb((0, -.27, z), (s * .23, -.2, z + .19), .036, .018, mat('#e4ffc8', .4, 0, .15)) for s in (-1, 1) for z in (-.2, 0)], turn=-10)
icon('trait-swift', lambda: winged_boot('#12b5b0', '#c4fbf4', '#ffe27a'))
icon('trait-wild', paw, turn=-8)
