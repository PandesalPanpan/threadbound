"""Builders for every item and icon: weapons, armour, trinkets, potions, food, keepsakes, symbols.

A family (ash, ember, frost, ...) gives colours, a sign and a rank; the builder gives
the shape. `thing_list.py` says which mix each item gets.
"""
from kit import _object, _turned
from thing_parts import *


# --- Blades --------------------------------------------------------------------------------------------

def sections(shape, length, width):
    """Left, right and ridge of a blade from the guard (z 0) to the tip."""
    rows, steps = [], 18
    for i in range(steps + 1):
        t = i / steps
        bend, ridge = 0, None
        point = max(.02, min(1, (1 - t) / .24))
        left = right = width * point
        if shape == 'leaf':
            left = right = width * (.72 + .42 * math.sin(min(1, t * 1.25) * math.pi * .72)) * max(.02, min(1, (1 - t) / .4)) ** .8
        elif shape == 'saber':
            bend = length * .3 * t ** 1.9 - .06 * t
            left, right = (width * .85 * max(.02, min(1, (1 - t) / span)) ** .75 for span in (.3, .5))
            ridge = -left * .45
        elif shape == 'falchion':
            left, right = width * .6, width * (.75 + t ** 1.4)
            if t > .72:
                rest = (1 - t) / .28
                left, right = width * (.6 - 1.55 * (1 - rest) ** 1.3), width * 1.55 * max(0, rest) ** .45 - width * .9 * (1 - rest) ** 2
                right = max(right, .006 - left)
            ridge = -left * .35
        elif shape == 'cleaver':
            left, right = width * .7, width * (1.5 + .25 * t)
            if t > .84:
                left -= width * .8 * ((t - .84) / .16) ** 2
            ridge = -left * .2
        elif shape == 'needle':
            left = right = width * max(.02, 1 - t) ** .75
        elif shape == 'fang':
            bend = length * .26 * math.sin(t * math.pi * .5) ** 2 * t
            left = right = width * 1.15 * max(.02, 1 - t ** 1.7)
        elif shape == 'wave':
            bend = math.sin(t * math.pi * 3.2) * width * .42 * (1 - .6 * t)
            left = right = width * max(.02, min(1, (1 - t) / .4)) ** .8
        elif shape == 'thorn':
            left = right = width * point * (1.32 if i % 4 == 2 else 1)
        elif shape == 'step':
            left = right = width * (1.12 if t < .45 else .74) * point
        elif shape == 'hook':
            bend = length * .67 * max(0, t - .35) ** 1.6
            left = right = width * max(.02, min(1, (1 - t) / .5)) ** .7
        rows.append((t * length, bend - left, bend + right, bend + (ridge or 0)))
    return rows


def guard(style, look, w=.24):
    edge = look.edge()
    if style == 'wing':
        return [tube([(0, 0, 0), (s * w * .5, 0, .0), (s * w, 0, .06), (s * w * 1.12, 0, .2)], .055, edge, [1.2, 1, .9, .25]) for s in (-1, 1)] + [ball((0, 0, 0), (.1, .085, .08), edge)]
    if style == 'horn':
        return [tube([(0, 0, 0), (s * w * .6, 0, -.02), (s * w * 1.05, 0, -.1), (s * w * 1.1, 0, -.22)], .055, edge, [1.2, 1, .8, .2]) for s in (-1, 1)] + [box((0, 0, .01), (.2, .15, .12), edge, bevel=.04)]
    if style == 'cup':
        return [lathe((0, 0, -.02), [(.05, -.1), (.17, -.04), (.21, .05), (.2, .07)], edge), tube([(.17, 0, -.02), (.21, 0, -.16), (.14, 0, -.32), (0, 0, -.37)], .026, edge)]
    if style == 'disc':
        return [lathe((0, 0, 0), [(.19, -.035), (.19, .035)], edge)]
    if style == 'leaf':
        return leaf_pair(.36, (0, 0, .03), .15, 68, look.accent if look.sign != 'leaf' else '#4fae4a') + [ball((0, 0, 0), .085, edge)]
    if style == 'crystal':
        return [cut(sized(CRYSTAL, .34), .07, gemstuff(look.accent), (s * .17, 0, 0), rot=(0, s * 62, 0)) for s in (-1, 1)] + [ball((0, 0, 0), .085, edge)]
    if style == 'moon':
        return crescent(.62, edge, (0, 0, .15), 157)
    if style == 'none':
        return [lathe((0, 0, 0), [(.085, -.05), (.085, .05)], edge)]
    return [box((0, 0, 0), (w * 2, .13, .11), edge, bevel=.045)] + [ball((s * w, 0, 0), .075, edge) for s in (-1, 1)]


def dressing(kind, look, length, width):
    """Small touches that set one blade apart from the next of its kind."""
    def z(t):
        return t * length
    if kind == 'core':
        return slab((0, 0, 0), [(-.022, z(.1)), (-.022, z(.72)), (0, z(.8)), (.022, z(.72)), (.022, z(.1))], .17, shiny(look.accent, .7), bevel=.008)
    if kind == 'runes':
        return [sign('rune', .17, (.03, -.075, z(t)), look.accent) for t in (.2, .45, .7)]
    if kind == 'signs':
        return sign(look.sign, .19, (0, -.085, z(.22)), look.accent, look.trim)
    if kind == 'vine':
        line = [(math.cos(t * 1.25) * width * 1.15, math.sin(t * 1.25) * .1, z(.04 + t * .062)) for t in range(12)]
        return [tube(line, .024, mat('#5a9a3a', .6)), leaf(.2, '#58bb48', (-width * 1.2, -.05, z(.32)), -60), leaf(.2, '#58bb48', (width * 1.2, -.05, z(.55)), 55)]
    if kind == 'thorns':
        return [spike(.12, mat(look.trim, .5), (s * (width + .03), 0, z(t)), s * 65, .45) for s, t in ((-1, .2), (1, .34), (-1, .48), (1, .62))]
    if kind == 'wrap':
        return [hoop(width * 1.02, .026, mat(look.cloth, .6), (0, 0, z(t)), (0, 14, 0)) for t in (.08, .15, .22)]
    if kind == 'flames':
        return [flame(.3, (s * (width + .04), .02, z(t)), depth=.16, turn=s * 24) for s, t in ((1.8, .3), (1.8, .62))]
    if kind == 'honey':
        gold = mat('#ff9a1f')
        return melt([limb((-width, -.04, z(.86)), (width * .9, -.04, z(.8)), .06, .06, gold), limb((-.05, -.08, z(.82)), (-.05, -.08, z(.56)), .035, .045, gold), limb((.05, -.08, z(.8)), (.05, -.08, z(.66)), .03, .04, gold)], shiny('#ff9a1f', .15), .018, 3)
    if kind == 'shards':
        return [cut(sized(CRYSTAL, .24 + .05 * i), .06, gemstuff(look.main if i % 2 else look.accent), (s * width * .95, -.02, z(t)), .4, rot=(0, s * 25, 0)) for i, (s, t) in enumerate(((-1, .12), (1, .2), (-1, .36)))]
    if kind == 'bolts':
        return bolt(.42, look.accent, (.02, -.03, z(.38)), 4, .2)
    if kind == 'bubbles':
        return [ball((x, -.05, z(t)), r, shiny(look.accent, .2)) for x, t, r in ((-width * .9, .3, .045), (width, .46, .06), (-width * .7, .62, .035))]
    if kind == 'spokes':
        return [spike(.15, look.edge(), (math.sin(math.radians(a)) * .19, -.03, math.cos(math.radians(a)) * .19), a, .35) for a in range(-120, 121, 40)]
    if kind == 'lamp':
        return lamp(.32, look.accent, look.trim, (.27, -.03, -.21))
    if kind == 'feathers':
        return [puff(sized(LEAF, .28), .03, mat(c, .6), (.09 + i * .07, -.05, -.27 - i * .03), rot=(0, 150 - i * 22, 0)) for i, c in enumerate((look.accent, '#ffffff'))]
    raise KeyError(kind)


def sword(family, shape='straight', length=1.0, width=.125, hilt='bar', extra=(), end='ball', thick=.06, hold=.3, colors=None):
    look = FAMILIES[family]
    edge = look.edge()
    paint = [gemstuff(c, .1) for c in colors] if colors else gemstuff(look.main, .1) if family in GLASSY else look.metal()
    parts = [blade(sections(shape, length, width), thick, paint), guard(hilt, look), limb((0, 0, -hold), (0, 0, -.03), .052, .05, mat(look.grip, .65))]
    parts += [lathe((0, 0, -hold + (hold - .03) * i / 4), [(.058, -.018), (.058, .018)], mat(look.trim, .5, .2), smooth=1, segments=20) for i in (1, 2, 3)]
    if end == 'ring':
        parts.append(hoop(.08, .03, edge, (0, 0, -hold - .08)))
    elif end == 'gem':
        parts.append(jewel(look.accent, (0, 0, -hold - .05), .17, look.trim))
    else:
        parts.append(ball((0, 0, -hold - .03), .08, edge))
    if look.rank >= 2:
        parts.append(jewel(look.accent, (0, -.09, 0), .17 if look.rank == 2 else .2, look.trim))
    return parts + [dressing(kind, look, length, width) for kind in extra]


# --- Heavy weapons --------------------------------------------------------------------------------------

AXE = curve([(.03, .1), (.03, .1), (.22, .2), (.4, .36), (.4, .36), (.5, .16), (.52, 0), (.5, -.18), (.4, -.38), (.4, -.38), (.22, -.2), (.03, -.1), (.03, -.1)], 4)
BEARD = curve([(.03, .12), (.03, .12), (.24, .16), (.44, .26), (.44, .26), (.52, .04), (.46, -.24), (.3, -.46), (.3, -.46), (.26, -.22), (.03, -.1), (.03, -.1)], 4)
SPLIT = [(.03, .1), (.2, .2), (.46, .4), (.42, .16), (.54, .02), (.42, -.12), (.46, -.38), (.2, -.2), (.03, -.1)]


def shaft(low, high, look, radius=.055, bands=(), wood=None):
    return [limb((0, 0, low), (0, 0, high), radius, radius, mat(wood or look.grip, .6)), lathe((0, 0, low), [(radius * 1.35, -.05), (radius * 1.35, .05)], look.edge(), segments=24)] + \
           [lathe((0, 0, low + (high - low) * t), [(radius * 1.25, -.03), (radius * 1.25, .03)], look.edge(), segments=24) for t in bands]


def head_extra(kind, look, at, high):
    """Touches for things on a shaft. at: middle of the head, high: its top."""
    if kind == 'vine':
        line = [(math.cos(t * 1.3) * .075, math.sin(t * 1.3) * .075, -.45 + t * .07) for t in range(11)]
        return [tube(line, .026, mat('#5a9a3a', .6)), leaf(.24, '#58bb48', (.13, -.04, -.1), 55), leaf(.24, '#58bb48', (-.13, -.04, -.28), -55)]
    if kind == 'leaves':
        return leaf_pair(.28, (0, -.03, high + .08), .14, 40, look.accent)
    if kind == 'ribbon':
        return slab((0, -.06, at - .24), [(0, .04), (.26, .0), (.19, -.09), (.32, -.22), (.0, -.1)], .045, cloth(look.cloth), bevel=.015)
    if kind == 'lamp':
        return [tube([(0, 0, at - .2), (-.16, 0, at - .16), (-.23, 0, at - .24)], .028, look.edge()), lamp(.38, look.accent, look.trim, (-.23, 0, at - .48))]
    if kind == 'flames':
        return [flame(.34, (x, -.02, z), turn=t) for x, z, t in ((-.13, high + .12, -10), (.11, high + .1, 12))]
    if kind == 'wrap':
        return [hoop(.062, .024, mat(look.cloth, .6), (0, 0, z), (0, 12, 0)) for z in (-.3, -.22, -.14, -.06)]
    if kind == 'branch':
        return [tube([(0, 0, at - .1), (-.1, 0, at + .06), (-.24, 0, at + .12)], .045, mat(look.grip, .6), [1, .8, .3]), snowflake(.28, look.accent, (-.3, -.02, at + .16), .08)]
    if kind == 'crown':
        return sign('crown', .32, (0, -.06, high + .14), GOLD)
    if kind == 'bubbles':
        return [ball((x, -.06, at + z), r, shiny(look.accent, .2)) for x, z, r in ((.16, .22, .05), (.26, -.24, .065), (-.12, -.2, .04))]
    if kind == 'drops':
        return [sign('drop', .22, (x, -.03, z), look.accent) for x, z in ((.18, at - .06), (-.18, at - .2))]
    raise KeyError(kind)


def axe_blade(outline, look, z, size=1.0, flip=False, gem=False):
    """A dark cheek on a wider, bright ground edge."""
    metal = gemstuff(look.main, .1) if gem else look.metal()
    bright = gemstuff('#d0f4ff') if gem else shiny('#dbe9fb')
    turn = mirrored if flip else list
    cheek = [(x * .84, y * .82) for x, y in outline]
    s = -1 if flip else 1
    return put([cut(turn(outline), .055, bright, table=.84, centre=(s * .1, 0)), cut(turn(cheek), .1, metal, table=.8, centre=(s * .1, 0))], (0, 0, z), size=size)


def axe(family, outline=AXE, double=False, extra=(), gem=False, wood=None, back='ball'):
    look, high = FAMILIES[family], .5
    at = high - .14
    parts = shaft(-.55, high, look, .058, (.12, .3), wood) + axe_blade(outline, look, at, gem=gem)
    if double:
        parts += axe_blade(outline, look, at, 1, True, gem)
    elif back == 'spike':
        parts.append(cut([(-.05, .1), (-.05, -.1), (-.34, -.03)], .08, look.metal(), (0, 0, at), 0, centre=(-.12, 0)))
    elif back == 'hammer':
        parts.append(box((-.17, 0, at), (.24, .24, .24), look.metal(), bevel=.05))
    else:
        parts.append(ball((-.1, 0, at), .1, look.metal()))
    parts += [box((0, 0, at), (.17, .2, .27), look.edge(), bevel=.05), ball((0, 0, high + .04), .075, look.edge())]
    if look.rank:
        parts.append(sign(look.sign, .24, (0, -.13, at), look.accent, look.trim))
    return parts + [head_extra(kind, look, at, high) for kind in extra]


def hammer(family, style='block', size=1.0, extra=(), marked=True):
    look, z = FAMILIES[family], .42
    metal, edge = look.metal(), look.edge()
    parts = shaft(-.55, z, look, .06, (.15, .32))
    top, face = .19, -.2 * size
    if style == 'block':
        parts += [box((0, 0, z), (.68 * size, .36 * size, .38 * size), metal, bevel=.07), box((0, 0, z), (.2 * size, .4 * size, .42 * size), edge, bevel=.04)]
        parts += [box((s * .32 * size, 0, z), (.1 * size, .4 * size, .42 * size), edge, bevel=.04) for s in (-1, 1)]
    elif style == 'stone':
        top, face = .25, -.26
        parts += [cut([(-.4, .16), (-.3, .25), (.3, .25), (.4, .16), (.4, -.16), (.3, -.25), (-.3, -.25), (-.4, -.16)], .24, metal, (0, 0, z), .75, bevel=.03), box((0, 0, z), (.17, .5, .54), edge, bevel=.05)]
    elif style == 'spike':
        top, face = .3, -.18
        parts += [box((-.14, 0, z), (.34, .3, .32), metal, bevel=.06), box((-.33, 0, z), (.09, .35, .37), edge, bevel=.04), cut([(.02, .14), (.02, -.14), (.47, -.06)], .13, metal, (0, 0, z), 0, centre=(.16, 0)), spike(.3, edge, (0, 0, z + .16), 0, .3), box((0, 0, z), (.15, .33, .35), edge, bevel=.04)]
    elif style == 'round':
        top = .21
        parts += [lathe((0, 0, z), [(.14, -.36), (.2, -.32), (.2, -.12), (.15, 0), (.2, .12), (.2, .32), (.14, .36)], metal, (0, 90, 0)), lathe((0, 0, z), [(.21, -.07), (.21, .07)], edge, (0, 90, 0))]
        parts += [lathe((s * .28, 0, z), [(.225, -.035), (.225, .035)], edge, (0, 90, 0)) for s in (-1, 1)]
    elif style == 'gems':
        parts += [cut(sized(CRYSTAL, .54), .17, gemstuff(c, .12), (x, y, z + dz), .5, rot=(0, a, 0)) for a, c, x, y, dz in ((-90, '#5fc3ff', -.2, 0, 0), (90, '#ff7ad0', .2, 0, 0), (50, '#ffe45a', .16, -.08, .17), (-50, '#6fe39a', -.16, -.08, .17), (0, '#b48bff', 0, -.1, .08))]
    if look.rank and marked and style != 'gems':
        parts.append(sign(look.sign, .29, (0, face - .03, z), look.accent, look.trim))
    return parts + [head_extra(kind, look, z, z + top) for kind in extra]


def mace(family, style='flange', extra=()):
    look, z = FAMILIES[family], .4
    metal, edge = look.metal(), look.edge()
    parts = shaft(-.5, z, look, .058, (.16, .34)) + [lathe((0, 0, z - .24), [(.1, -.04), (.13, .04)], edge)]
    if style == 'flange':
        parts += [ball((0, 0, z), .16, metal), ball((0, 0, z + .26), .08, edge)]
        parts += [slab((0, 0, z), [(.1, .24), (.24, .16), (.33, 0), (.24, -.16), (.1, -.24)], .07, metal, (0, 0, i * 45), bevel=.02) for i in range(8)]
        parts.append(sign(look.sign, .24, (0, -.34, z), look.accent, look.trim))
    elif style == 'wheel':
        parts += [hoop(.27, .07, metal, (0, 0, z)), ball((0, 0, z), (.12, .14, .12), edge)]
        for a in (i / 6 * TAU for i in range(6)):
            parts += [limb((0, 0, z), (math.cos(a) * .27, 0, z + math.sin(a) * .27), .045, .04, metal), ball((math.cos(a) * .36, 0, z + math.sin(a) * .36), .07, metal)]
    elif style == 'hex':
        parts += [cut(ring(6, .16), .17, shiny(c, .08), (x, 0, z + y), .7) for x, y, c in ((0, 0, look.accent), (.24, .14, look.main), (-.24, .14, look.main), (0, .28, look.main), (0, -.27, look.main), (.24, -.14, look.main), (-.24, -.14, look.main))]
    elif style == 'coil':
        parts += [ball((0, 0, z), .19, shiny(look.accent, .4)), cut(sized(CRYSTAL, .22), .06, edge, (0, 0, z + .31))]
        parts += [hoop(r, .052, metal, (0, 0, z + h), (0, 10, 0)) for r, h in ((.16, -.17), (.23, -.06), (.24, .06), (.17, .17))]
    elif style == 'box':
        parts += [box((0, 0, z), (.42, .42, .42), metal, bevel=.07), sign('keyhole', .26, (0, -.23, z), look.accent), ball((0, 0, z + .25), .08, edge)]
        parts += [box((0, 0, z + h), (.47, .47, .08), edge, bevel=.03) for h in (-.17, .17)]
    return parts + [head_extra(kind, look, z, z + .2) for kind in extra]


def flail(family):
    look = FAMILIES[family]
    links = [(-.27, .27), (-.18, .4), (-.02, .43), (.12, .36), (.2, .25)]
    parts = put(shaft(-.5, .35, look, .065, (.15, .5, .85)), (-.2, 0, -.1), (0, -12, 0)) + [hoop(.062, .027, look.edge(), (x, 0, z), (90, 0, 60 if i % 2 else 0)) for i, (x, z) in enumerate(links)]
    bell = [lathe((0, 0, 0), [(.3, -.24), (.27, -.2), (.2, .0), (.17, .14), (.08, .2), (0, .21)], look.metal()), lathe((0, 0, -.2), [(.32, -.04), (.32, .04)], look.edge()), ball((0, 0, -.27), .08, shiny(look.accent, .5)), sign(look.sign, .24, (0, -.23, -.02), look.accent, look.trim)]
    return parts + put(bell, (.22, 0, 0), (0, -8, 0), 1.1)


def scythe_blade(material):
    spine, rows = curve([(.05, .02), (-.18, .16), (-.48, .1), (-.72, -.16)], 6, False), []
    for i, (x, z) in enumerate(spine):
        t = i / (len(spine) - 1)
        w = .15 * max(.02, 1 - t ** 1.6)
        rows.append([(x, -.02, z + w * .6), (x + .02 * t, -.055 * (1 - t * .8), z - w * .2), (x + .05 * t, -.015, z - w * 1.4), (x + .05 * t, .015, z - w * 1.4), (x + .02 * t, .055 * (1 - t * .8), z - w * .2), (x, .02, z + w * .6)])
    return skin(rows, material, sharp=16, bevel=.008)


def polearm(family, style='spear', low=-.62, extra=()):
    look, high = FAMILIES[family], .35
    gem = family in GLASSY
    metal, edge = gemstuff(look.main, .1) if gem else look.metal(), look.edge()
    collar = lathe((0, 0, high), [(.075, -.07), (.1, 0), (.075, .07)], edge)
    parts = shaft(low, high, look, .052, (.1, .5, .62))

    def tip(shape, length, width, thick=.06, at=(0, 0, high + .02)):
        return put(blade(sections(shape, length, width), thick, metal), at)

    if style == 'spear':
        parts += tip('leaf', .52, .17) + [collar]
    elif style == 'pike':
        parts += tip('needle', .64, .14, .08) + [collar, box((0, 0, high + .02), (.38, .1, .1), edge, bevel=.035)]
    elif style == 'trident':
        parts += tip('needle', .5, .1, .07) + [collar] + [tube([(0, 0, high), (s * .2, 0, high + .03), (s * .22, 0, high + .18), (s * .2, 0, high + .38)], .055, metal, [1, 1, .8, .05]) for s in (-1, 1)]
    elif style == 'bolt':
        parts += [bolt(.76, look.accent, (0, 0, high + .34), 8, .13, .2), collar]
    elif style == 'crystal':
        parts += [cut(sized(CRYSTAL, .64), .12, metal, (0, 0, high + .3), .4), collar] + [cut(sized(CRYSTAL, .34), .07, gemstuff(look.accent), (s * .15, -.02, high + .1), .4, rot=(0, s * 32, 0)) for s in (-1, 1)]
    elif style == 'glaive':
        parts += tip('falchion', .74, .17, at=(-.02, 0, high)) + [collar]
    elif style == 'hookglaive':
        parts += tip('hook', .74, .17, at=(-.02, 0, high)) + [collar, cut([(.0, .08), (.0, -.08), (-.26, .1)], .06, edge, (-.05, 0, high + .1), 0, centre=(-.05, 0))]
    elif style in ('halberd', 'poleaxe'):
        at = high - .02
        parts += axe_blade(AXE if style == 'halberd' else BEARD, look, at, .85, gem=gem) + tip('needle', .42, .09, at=(0, 0, at + .12)) + [box((0, 0, at), (.15, .17, .27), edge, bevel=.05)]
        parts.append(cut([(-.04, .1), (-.04, -.1), (-.34, -.1)], .07, metal, (0, 0, at), 0, centre=(-.12, 0)) if style == 'halberd' else box((-.17, 0, at), (.24, .2, .2), metal, bevel=.045))
    elif style == 'scythe':
        parts += put(scythe_blade(metal), (0, 0, high + .02), size=1.12) + [box((0, 0, high + .03), (.17, .17, .22), edge, bevel=.05), ball((0, 0, high + .17), .065, edge), limb((0, -.02, -.12), (.17, -.02, -.08), .036, .036, mat(look.grip, .6))]
    if look.rank >= 2 or style in ('halberd', 'poleaxe', 'scythe'):
        parts.append(sign(look.sign, .19, (0, -.11, high), look.accent, look.trim))
    return parts + [head_extra(kind, look, high - .06, high + .1) for kind in extra]


# --- Ranged and arcane -----------------------------------------------------------------------------------

def arrow(at=(0, 0, 0), size=1.0, head=STEEL, feather='#e5483c', length=.95, rot=(0, 0, 0)):
    parts = [limb((0, 0, -length / 2), (0, 0, length / 2), .03, .03, mat('#e8bd7c', .6)), cut([(0, .2), (.1, -.05), (0, .0), (-.1, -.05)], .05, steel(head), (0, 0, length / 2), 0)]
    vane = [(.01, .12), (.11, .03), (.11, -.15), (.01, -.06)]
    parts += [slab((0, 0, -length / 2 + .08), vane if s > 0 else mirrored(vane), .03, mat(feather, .7), bevel=.008) for s in (-1, 1)]
    return put(parts, at, rot, size)


BOWS = {
    'recurve': [(-.3, .66), (-.17, .6), (-.02, .42), (.06, .18), (.0, 0)],
    'long': [(-.24, .74), (-.12, .58), (.0, .34), (.05, .12), (.05, 0)],
    'short': [(-.33, .5), (-.12, .5), (.04, .34), (.1, .15), (.04, 0)],
    'arc': [(-.32, .56), (-.1, .48), (.06, .3), (.13, .1), (.14, 0)],
}


def bow(family, style='recurve', extra=()):
    look = FAMILIES[family]
    edge, half = look.edge(), BOWS[style]
    body = gemstuff(look.main, .1) if family in GLASSY or family == 'storm' else mat(look.main, .42, .1)
    line = half + [(x, -z) for x, z in half[-2::-1]]
    (x, z), hold = half[0], half[-1][0]
    parts = [tube([(a, 0, b) for a, b in line], .072, body, [.45, .75, .95, 1.1, 1, 1.1, .95, .75, .45]), limb((x + .01, 0, z), (x + .01, 0, -z), .015, .015, mat('#fff3d2', .6, 0, .15)), limb((hold, 0, -.11), (hold, 0, .11), .082, .082, mat(look.grip, .7))]
    for s in (-1, 1):
        parts += [ball((x, 0, s * z), .06, edge), lathe((hold, 0, s * .13), [(.092, -.03), (.092, .03)], edge)]
        if look.rank:
            parts.append(lathe((half[2][0] + .015, 0, s * half[2][1]), [(.085, -.05), (.085, .05)], edge, (0, s * -22, 0)))
    if look.rank >= 2:
        parts.append(jewel(look.accent, (hold + .02, -.1, 0), .16, look.trim))
    parts += arrow((hold - .05, -.02, 0), .92, feather=look.cloth if family != 'wood' else '#e5483c', rot=(0, 90, 0))
    for kind in extra:
        if kind == 'leaves':
            parts += [leaf(.28, '#58bb48', (.03, -.05, s * .47), 60 if s > 0 else 120) for s in (-1, 1)]
        elif kind == 'lamp':
            parts += lamp(.36, look.accent, look.trim, (.18, -.05, -.36))
        elif kind == 'spikes':
            parts += [spike(.2, edge, (.09, 0, s * .3), 90 - s * 35, .3) for s in (-1, 1)]
        elif kind == 'wings':
            parts += [puff(sized(LEAF, .36 - i * .06), .035, mat('#ffffff', .5), (.12 + i * .02, 0, s * (.2 + i * .13)), rot=(0, 90 - s * (28 + i * 14), 0)) for s in (-1, 1) for i in range(3)]
        elif kind == 'flames':
            parts += [flame(.3, (.11, 0, s * .33), turn=60 if s > 0 else 120) for s in (-1, 1)]
        elif kind == 'bolts':
            parts += [bolt(.36, look.accent, (.17, -.02, s * .34), s * 20) for s in (-1, 1)]
    return parts


def crossbow(family, repeats=False, extra=()):
    look = FAMILIES[family]
    edge = look.edge()
    parts = [
        box((0, 0, -.08), (.18, .16, .98), mat(look.grip if family != 'wood' else look.main, .6), bevel=.05, taper=(.8, 1)), box((0, -.03, .3), (.24, .2, .16), edge, bevel=.05), box((0, -.02, -.5), (.25, .18, .2), edge, bevel=.06), box((0, -.09, -.12), (.12, .1, .1), edge, bevel=.03),
        tube([(-.52, 0, .12), (-.38, 0, .3), (-.18, 0, .41), (0, 0, .43), (.18, 0, .41), (.38, 0, .3), (.52, 0, .12)], .072, look.metal(), [.4, .8, 1, 1.15, 1, .8, .4]),
    ]
    parts += [limb((s * .5, -.03, .13), (0, -.1, -.12), .014, .014, mat('#fff3d2', .6, 0, .15)) for s in (-1, 1)] + arrow((0, -.12, .22), .85, '#f4faff', look.accent, .8)
    if repeats:
        parts += [box((0, -.17, .02), (.23, .2, .34), mat(look.cloth, .5), bevel=.05), box((0, -.17, -.08), (.255, .22, .07), edge, bevel=.03), sign(look.sign, .17, (0, -.29, .1), look.accent, look.trim)]
    if 'flames' in extra:
        parts += [flame(.34, (s * .43, -.03, .38), turn=s * 18) for s in (-1, 1)]
    if 'teeth' in extra:
        parts += [spike(.17, mat('#fff8e6', .4), (s * x, 0, z), s * 25) for s in (-1, 1) for x, z in ((.2, .46), (.36, .37))]
    if 'studs' in extra:
        parts += [ball((s * x, -.05, z), .05, edge) for s in (-1, 1) for x, z in ((.2, .41), (.4, .28))]
    return parts


def cannon(family, fat=1.0):
    look = FAMILIES[family]
    barrel = [lathe((0, 0, 0), [(.11, -.38), (.17, -.34), (.15, -.05), (.15, .28), (.21, .4), (.21, .49), (.15, .49), (.13, .3)], look.metal(), squash=(fat, fat)), lathe((0, 0, .42), [(0, -.01), (.14, -.01), (.14, .01), (0, .01)], mat('#5a3f5a'), squash=(fat, fat))]
    barrel += [lathe((0, 0, z), [(.185, -.04), (.185, .04)], look.edge(), squash=(fat, fat)) for z in (-.24, .14)]
    parts = put(barrel, (.08, 0, .1), (0, 62, 0)) + [limb((-.2, 0, -.06), (-.36, 0, -.42), .1, .105, mat(look.grip, .6)), ball((-.37, 0, -.44), .12, look.edge()), hoop(.09, .027, look.edge(), (-.1, 0, -.17))]
    return parts + [sign(look.sign, .28, (.06, -.17 * fat, .09), look.accent, look.trim), flame(.36, (.6, 0, .42), turn=52)]


def staff(family, style='orb', low=-.68, extra=()):
    look, high = FAMILIES[family], .3
    edge, z = look.edge(), high + .2
    seat = lathe((0, 0, high), [(.07, -.07), (.13, .05)], edge)
    parts = shaft(low, high, look, .052, (.12, .55))
    if style == 'orb':
        parts += [ball((0, 0, z), .19, gemstuff(look.accent, .3)), seat] + [tube([(0, 0, high - .1), (s * .2, 0, high + .02), (s * .28, 0, high + .2), (s * .16, 0, high + .44)], .05, edge, [1, 1, .9, .25]) for s in (-1, 1)]
    elif style == 'star':
        parts += [hoop(.29, .048, edge, (0, 0, z + .07)), cut(star(5, .27, .12), .1, shiny(look.accent, .25), (0, -.02, z + .07), 0), seat, spark('#fff6c0', (.34, -.02, z + .32), .12), spark('#fff6c0', (-.36, -.02, z + .2), .12)]
    elif style == 'gems':
        parts += [cut(sized(CRYSTAL, .54 if a == 0 else .38), .1, gemstuff(c, .12), (math.sin(math.radians(a)) * .2, -.05 if a == 0 else 0, high + .08 + math.cos(math.radians(a)) * .2), .45, rot=(0, a, 0)) for a, c in ((-62, '#6fe39a'), (62, '#ff7ad0'), (-31, '#ffe45a'), (31, '#b48bff'), (0, '#5fc3ff'))] + [seat]
    elif style == 'crystal':
        parts += [cut(sized(CRYSTAL, .54), .13, gemstuff(look.main, .12), (0, -.02, high + .26), .45), seat] + [cut(sized(CRYSTAL, .34), .08, gemstuff(look.accent, .12), (s * .17, 0, high + .12), .45, rot=(0, s * 36, 0)) for s in (-1, 1)]
    elif style == 'spark':
        parts += [tube([(math.cos(t * .9) * (.14 + t * .004), math.sin(t * .9) * .14, high - .05 + t * .023) for t in range(18)], .036, look.metal()), ball((0, 0, high + .15), .09, shiny(look.accent, .5)), ball((0, 0, high + .42), .1, look.metal())] + [bolt(.4, '#ffe24a', (s * .29, 0, high + .3), s * 28) for s in (-1, 1)]
    elif style == 'eye':
        parts += [crescent(1.0, edge, (0, 0, z + .06), 157), ball((0, 0, z + .08), .18, gemstuff(look.main, .25)), ball((0, -.14, z + .08), (.055, .06, .12), mat(INK))]
    elif style == 'curl':
        parts += [tube([(0, 0, high - .1), (-.1, 0, high + .1), (0, 0, high + .34), (.2, 0, high + .33), (.24, 0, high + .14), (.1, 0, high + .1)], .06, mat(look.grip, .6), [1, 1, .95, .85, .65, .3]), ball((.08, -.02, high + .2), .11, gemstuff(look.accent, .4))]
    if look.rank >= 2:
        parts.append(jewel(look.accent, (0, -.07, high - .02), .14, look.trim))
    for kind in extra:
        if kind == 'leaves':
            parts += [leaf(.28, '#58bb48', (s * .14, -.03, high + (.0 if s > 0 else -.14)), s * 62) for s in (-1, 1)]
        elif kind == 'horns':
            parts += [tube([(s * .1, 0, high + .36), (s * .28, 0, high + .46), (s * .22, 0, high + .68)], .05, edge, [1, .8, .1]) for s in (-1, 1)]
    return parts


def wand(family, style='orb'):
    look = FAMILIES[family]
    edge = look.edge()
    parts = [limb((0, 0, -.46), (0, 0, .3), .068, .045, mat(look.grip, .55)), lathe((0, 0, -.44), [(.085, -.06), (.1, .0), (.08, .05)], edge), lathe((0, 0, -.1), [(.085, -.03), (.085, .03)], edge), lathe((0, 0, .27), [(.06, -.05), (.1, .04)], edge)]
    if style == 'flame':
        parts += flame(.6, (0, 0, .56))
    elif style == 'flake':
        parts += snowflake(.68, look.accent, (0, 0, .62), .085) + leaf(.24, look.main, (.15, -.02, .06), 60) + leaf(.22, look.main, (-.14, -.02, -.02), -60)
    elif style == 'crown':
        parts += [sign('crown', .46, (0, -.02, .46), GOLD), ball((0, 0, .78), .11, gemstuff(look.accent, .3))]
    elif style == 'coil':
        parts += [tube([(math.cos(t * 1.1) * .11, math.sin(t * 1.1) * .11, -.05 + t * .036) for t in range(13)], .036, edge), ball((0, 0, .52), .21, shiny(look.main, .35)), hoop(.22, .04, edge, (0, 0, .52), (60, 20, 0))]
    return parts


def tome(family, seal=None, extra=()):
    look = FAMILIES[family]
    edge = look.edge()
    parts = [box((0, 0, 0), (.74, .24, .94), mat(look.cloth, .5), bevel=.05), box((.05, 0, 0), (.72, .16, .85), mat('#fff3d6', .8), bevel=.02), box((-.36, 0, 0), (.09, .27, .95), edge, bevel=.04), box((.37, 0, 0), (.07, .28, .14), edge, bevel=.03)]
    parts += [cut([(-.1, .1), (.1, .1), (.1, -.1), (.02, -.1), (-.1, .02)] if z > 0 else [(-.1, -.02), (.02, .1), (.1, .1), (.1, -.1), (-.1, -.1)], .04, edge, (.28, -.125, z), .8) for z in (.38, -.38)]
    parts += [disc(.26, .04, edge, (.0, -.13, 0)), disc(.215, .05, mat(look.grip, .5), (.0, -.14, 0)), sign(seal or look.sign, .37, (.0, -.19, 0), look.accent, look.trim)]
    if 'vine' in extra:
        parts += [tube([(-.38, -.15, -.45), (-.1, -.17, -.33), (.28, -.17, -.36), (.34, -.17, .1), (.22, -.17, .4)], .04, mat('#5a9a3a', .6)), leaf(.24, '#6fc24a', (.3, -.2, -.2), 30), leaf(.22, '#6fc24a', (-.2, -.2, -.34), -70)]
    return parts


def orb(family, inner='swirl'):
    look = FAMILIES[family]
    edge = look.edge()
    parts = [ball((0, 0, .1), .4, gemstuff({'grave': look.accent, 'thread': '#ff8a86'}.get(family, look.main), .16)), ball((-.15, -.33, .28), (.09, .04, .06), shiny('#ffffff', .8), (0, -35, 0)), lathe((0, 0, -.42), [(.3, -.1), (.32, -.06), (.2, .02), (.24, .12)], edge)]
    parts += [tube([(math.cos(a) * .24, math.sin(a) * .24, -.38), (math.cos(a) * .42, math.sin(a) * .42, -.14), (math.cos(a) * .41, math.sin(a) * .41, .12)], .055, edge, [1.1, .9, .2]) for a in (math.radians(b) for b in (-150, -30, 90))]
    if inner == 'rain':
        parts += [sign('drop', s, (x, -.42, z), look.accent) for x, z, s in ((0, .14, .36), (.2, .0, .22), (-.2, -.02, .22))]
    elif inner == 'thread':
        parts += [hoop(.4, .04, mat('#fff0d4', .5), (0, 0, .1), r) for r in ((22, 0, 0), (22, 55, 0), (22, -55, 0))]
    elif inner == 'sky':
        parts += [cut(sized(CRYSTAL, .5), .08, gemstuff(c, .25), (x, -.38, .1), .45, rot=(0, a, 0)) for a, c, x in ((-28, '#ffffff', -.13), (28, '#ffffff', .13), (0, look.accent, 0))]
    else:
        parts.append(sign(inner, .46, (0, -.42, .1), '#ffffff', look.trim))
    return parts


def focus(family, style='eye'):
    """A stone held between two metal arms."""
    look = FAMILIES[family]
    edge = look.edge()
    parts = [tube([(math.sin(math.radians(a)) * .43 * s, 0, -math.cos(math.radians(a)) * .43) for a in range(10, 151, 14)], .065, edge, [1.3 - i * .11 for i in range(11)]) for s in (-1, 1)]
    parts += [limb((0, 0, -.42), (0, 0, -.62), .065, .05, mat(look.grip, .6)), ball((0, 0, -.65), .075, edge)]
    if style == 'eye':
        return parts + [ball((0, 0, 0), .28, gemstuff(look.main, .22)), ball((0, -.2, 0), (.11, .1, .18), shiny(look.accent, .5)), ball((0, -.29, 0), (.045, .03, .11), mat(INK))]
    if style == 'leaf':
        return parts + [ball((0, 0, 0), .26, gemstuff(look.accent, .16)), leaf(.5, look.main, (0, -.22, 0), 16, '#fff8d8')]
    return parts + [disc(.3, .12, edge), disc(.25, .13, mat('#fff6dc', .4), (0, -.02, 0)), sign('compass', .46, (0, -.12, 0), '#e5483c', '#3f6fd8')]


def chakram(family):
    look = FAMILIES[family]
    glass = gemstuff(look.main, .1)
    parts = [hoop(.36, .065, glass, flat=.7), hoop(.27, .038, look.edge()), limb((-.25, 0, 0), (.25, 0, 0), .062, .062, mat(look.grip, .6)), jewel(look.accent, (0, -.06, 0), .22, look.trim)]
    return parts + [cut([(0, .27), (.14, -.03), (-.05, -.06)], .05, glass, (math.sin(math.radians(a)) * .4, 0, math.cos(math.radians(a)) * .4), 0, rot=(0, a + 28, 0)) for a in range(0, 360, 60)]


def dart(look):
    vane = [(.02, .14), (.17, .02), (.17, -.2), (.02, -.08)]
    return [blade(sections('needle', .5, .12), .07, look.metal()), lathe((0, 0, 0), [(.075, -.06), (.1, .0), (.065, .05)], look.edge()), limb((0, 0, -.34), (0, 0, 0), .04, .045, mat(look.grip, .6))] + [slab((0, 0, -.32), vane if s > 0 else mirrored(vane), .04, mat(look.accent, .6), bevel=.01) for s in (-1, 1)]


def darts(family, count=3):
    look = FAMILIES[family]
    if count == 1:
        return dart(look) + crescent(.3, look.edge(), (0, -.09, .02))
    return [put(dart(look), (x, y, 0), (0, turn, 0)) for x, turn, y in ((-.24, -28, .03), (.24, 28, .03), (0, 0, -.06))]


def sling(family):
    look = FAMILIES[family]
    pouch = curve([(-.34, -.1), (-.34, -.1), (0, -.2), (.34, -.1), (.34, -.1), (.2, -.42), (0, -.5), (-.2, -.42)])
    return [tube([(s * .34, 0, .52), (s * .2, 0, .1), (s * .24, 0, -.2)], .042, mat('#a8683c', .7)) for s in (-1, 1)] + [hoop(.08, .032, look.edge(), (-.35, 0, .58)), ball((.35, 0, .55), .075, look.edge()), puff(pouch, .13, mat('#c07c48', .7), centre=(0, -.28)), ball((0, -.1, -.16), .23, look.metal()), flame(.34, (0, -.34, -.14))]


def quiver(family):
    look = FAMILIES[family]
    vane = [(-.085, -.14), (-.085, .06), (0, .14), (.085, .06), (.085, -.14), (0, -.06)]
    parts = [lathe((0, 0, -.12), [(0, -.46), (.16, -.44), (.2, -.36), (.25, .32), (.26, .34), (.21, .34), (.2, .2)], mat(look.cloth, .6)), lathe((0, 0, .18), [(.27, -.05), (.28, .05)], look.edge()), lathe((0, 0, -.42), [(.225, -.05), (.23, .05)], look.edge()), tube([(.24, .02, .16), (.44, .06, -.1), (.22, .02, -.42)], .04, mat(look.grip, .7)), sign(look.sign, .32, (0, -.27, -.1), look.accent, look.trim)]
    for i, color in enumerate((look.accent, '#ffffff', look.trim, look.accent)):
        parts += put([limb((0, 0, 0), (0, 0, .36), .028, .028, mat('#e8bd7c')), slab((0, 0, .32), vane, .035, mat(color, .6), bevel=.01)], ((i - 1.5) * .11, .03 * (-1) ** i, .1), (0, (i - 1.5) * 7, 0))
    return parts


# --- Gear ------------------------------------------------------------------------------------------------

def shield(family, style='kite', extra=(), mark=None):
    look = FAMILIES[family]
    edge, face, mark = look.edge(), mat(look.cloth, .4, .1), mark or look.sign
    if style in ('round', 'buckler'):
        size = .5 if style == 'round' else .44
        parts = [disc(size, .14, edge), puff(ring(48, size * .84), .15, face, (0, -.05, 0), full=.45)]
        parts += [ball((math.cos(a) * size * .92, -.08, math.sin(a) * size * .92), .035, shiny('#fff6d8')) for a in (i / 8 * TAU + .39 for i in range(8))]
        if style == 'buckler':
            parts.append(hoop(size * .5, .03, edge, (0, -.18, 0)))
    elif style == 'scale':
        parts = [puff(HEATER, .16, edge, full=.3)]
        plate = curve([(-.1, .1), (0, .12), (.1, .1), (.1, -.03), (0, -.13), (0, -.13), (-.1, -.03)])
        for row in range(5):
            for i in range(4 - row % 2):
                x, z = (i - (3 - row % 2) / 2) * .19, .3 - row * .15
                if abs(x) < .33 - max(0, row - 2) * .1:
                    parts.append(puff(plate, .07, mat(('#ff9a4a' if row == 2 else look.cloth) if (row + i) % 2 else look.main, .4, .1), (x, -.17 + row * .012, z)))
    else:
        outline = HEATER if style == 'heater' else KITE
        parts = [puff(outline, .15, edge, full=.3), puff(sized(outline, .8), .13, face, (0, -.08, 0), full=.4)]
    if style != 'scale':
        parts.append(sign(mark, .46 if style != 'buckler' else .36, (0, -.24, .02), '#ffffff' if mark == 'crest' else look.accent, look.trim) if mark != 'none' else ball((0, -.2, 0), (.14, .09, .14), edge))
    if 'planks' in extra:
        parts += [box((x, -.185, 0), (.025, .03, .7), mat('#7f4e2e', .7), bevel=.005) for x in (-.2, .2)]
    if 'shards' in extra:
        parts += [cut(sized(CRYSTAL, .42), .08, gemstuff(look.main, .1), (x, .02, z), .4, rot=(0, a, 0)) for a, x, z in ((-24, -.27, .44), (24, .27, .44), (0, 0, .54))]
    if 'horns' in extra:
        parts += [tube([(s * .36, 0, .38), (s * .5, 0, .46), (s * .48, 0, .64)], .065, edge, [1, .8, .1]) for s in (-1, 1)]
    if 'wings' in extra:
        parts += wings((.45, .03, .34), .42, step=.16, turn=35)
    return parts


def hood(look):
    soft = cloth(look.cloth)
    face = curve([(0, .33), (.24, .2), (.27, -.08), (.16, -.3), (0, -.34), (-.16, -.3), (-.27, -.08), (-.24, .2)])
    rim = [(math.sin(a) * .285, -.36, .02 + math.cos(a) * .35) for a in (i / 12 * TAU for i in range(13))]
    return [melt([ball((0, .02, .08), (.42, .4, .42), soft), lathe((0, .02, -.3), [(.46, -.14), (.38, .1), (.3, .3)], soft), limb((0, .1, .4), (0, .26, .52), .14, .04, soft)], soft, .03, 8), puff(face, .1, mat('#5b3f4c', .8), (0, -.31, .02)), tube(rim, .05, mat(look.trim, .6)), ball((0, -.42, -.36), .08, gilt())]


def helm(family, style='open', extra=()):
    look = FAMILIES[family]
    if style == 'hood':
        return hood(look)
    metal, edge, dark = gemstuff(look.main, .08) if family in ('ice', 'storm') else look.metal(), look.edge(), mat('#4a4468', .6)
    parts = [lathe((0, 0, 0), [(.37, -.3), (.42, -.2), (.42, .1), (.36, .3), (.22, .44), (0, .5)], metal), lathe((0, 0, .08), [(.435, -.05), (.435, .05)], edge)]
    if style in ('knight', 'visor'):
        parts += [puff(curve([(-.34, .12), (0, .17), (.34, .12), (.32, -.2), (.12, -.44), (0, -.5), (-.12, -.44), (-.32, -.2)]), .19, metal, (0, -.33, -.06), full=.4), box((0, -.505, 0), (.5, .1, .085), dark, bevel=.03), box((0, -.53, -.16), (.055, .1, .34), edge, bevel=.02)]
        if style == 'knight':
            parts += [box((s * x, -.5, -.2), (.04, .08, .16), dark, bevel=.015) for s in (-1, 1) for x in (.1, .19)]
        else:
            parts.append(box((0, -.525, 0), (.38, .1, .04), shiny(look.accent, .9), bevel=.01))
    else:
        plate = curve([(-.35, .13), (0, .18), (.35, .13), (.36, -.2), (.3, -.5), (.3, -.5), (.08, -.44), (-.08, -.44), (-.3, -.5), (-.3, -.5), (-.36, -.2)])
        slit = [(-.27, .09), (-.07, .02), (.07, .02), (.27, .09), (.28, -.06), (.085, -.12), (.075, -.45), (-.075, -.45), (-.085, -.12), (-.28, -.06)]
        parts += [puff(plate, .19, metal, (0, -.33, -.04), full=.4), slab((0, -.5, -.04), slit, .1, dark, bevel=.015)]
        if style == 'eyes':
            eye = [(-.09, -.03), (.1, .05), (.06, -.05)]
            parts += [cut(eye if s > 0 else mirrored(eye), .03, shiny(look.accent, 1.2), (s * .16, -.55, -.03), 0) for s in (-1, 1)]
    if 'sweep' in extra:
        parts += [tube([(0, 0, .46), (.03, 0, .66), (.24, 0, .74), (.44, 0, .6), (.5, 0, .38)], .14, mat(look.cloth if family != 'gold' else '#ffffff', .7), [.5, 1, 1.15, .9, .1]), ball((0, 0, .5), .1, edge)]
    if 'horns' in extra:
        parts += [tube([(s * .34, -.05, .2), (s * .56, -.05, .26), (s * .62, -.05, .5), (s * .5, -.05, .72)], .1, mat('#fff0cc' if family != 'bone' else '#d0ab74', .5), [1, .95, .7, .06]) for s in (-1, 1)] + [hoop(.1, .035, edge, (s * .38, -.05, .21), (0, 80, 0)) for s in (-1, 1)]
    if 'wings' in extra:
        parts += wings((.5, -.1, .3), .52, step=.13, turn=18)
    if 'crystals' in extra:
        parts += [cut(sized(CRYSTAL, s), .09, gemstuff(look.accent if a else look.main, .12), (x, -.12, z), .4, rot=(0, a, 0)) for a, x, z, s in ((-30, -.24, .5, .42), (30, .24, .5, .42), (0, 0, .6, .56))]
    if 'flame' in extra:
        parts += flame(.64, (0, -.05, .68))
    if 'skull' in extra:
        parts += skull(.42, '#fff6e0', at=(0, -.4, .3)) + [spike(.22, mat('#fff8e6', .4), (x, -.1, .5 - abs(x) * .3), x * 70) for x in (-.28, 0, .28)]
    if 'bolt' in extra:
        parts += [bolt(.42, look.accent, (0, -.44, .3), 0, .1)] + [tube([(s * .36, 0, .2), (s * .56, 0, .34), (s * .52, 0, .6)], .065, edge, [1, .8, .1]) for s in (-1, 1)]
    elif look.rank >= 2:
        parts.append(jewel(look.accent, (0, -.45, .2), .2, look.trim))
    return parts


def cuirass(family, style='plate', extra=()):
    look = FAMILIES[family]
    metal, edge, soft = gemstuff(look.main, .08) if family == 'ice' else look.metal(), look.edge(), cloth(look.cloth)
    if style == 'plate':
        breast = [(.02, .16), (.02, -.1), (.16, -.15), (.33, -.03), (.3, .15)]
        face = (0, -.34, .14)
        parts = [lathe((0, 0, 0), [(.3, -.36), (.29, -.26), (.38, .02), (.41, .2), (.34, .36), (.2, .43)], metal, squash=(1, .68)), drape([(.42, -.6), (.3, -.32)], soft, folds=8, fold=.05, squash=.72)]
        parts += [puff(curve(breast if s > 0 else mirrored(breast)), .1, metal, (0, -.24, .16), centre=(s * .17, .02), full=.7) for s in (-1, 1)]
        parts += [lathe((0, 0, -.3), [(.325, -.055), (.325, .055)], mat(look.grip, .6), squash=(1, .72)), lathe((0, 0, .41), [(.23, -.04), (.21, .04)], edge, squash=(1, .72)), box((0, -.25, -.3), (.16, .07, .15), edge, bevel=.035)]
        for s in (-1, 1):
            parts += [ball((s * .46, 0, .28), (.2, .21, .18), metal), lathe((s * .5, 0, .19), [(.2, -.035), (.21, .035)], edge, (0, s * -24, 0)), limb((s * .5, 0, .14), (s * .54, 0, -.1), .12, .1, soft)]
    else:
        face = (0, -.3, .2)
        parts = [lathe((0, 0, 0), [(.3, -.2), (.33, .05), (.37, .22), (.3, .37), (.17, .43)], metal, squash=(1, .66)), drape([(.48, -.62), (.38, -.4), (.3, -.16)], soft, folds=10, fold=.05, gap=26, squash=.72)]
        parts += [box((0, -.25, .06), (.1, .06, .5), edge, bevel=.025), lathe((0, 0, -.17), [(.335, -.055), (.335, .055)], mat(look.grip, .6), squash=(1, .72)), box((0, -.26, -.17), (.16, .07, .15), edge, bevel=.035), hoop(.21, .07, soft, (0, 0, .42), (12, 0, 0))]
        for s in (-1, 1):
            parts += [melt([ball((s * .39, 0, .26), .16, soft), limb((s * .4, 0, .26), (s * .56, -.02, -.12), .15, .125, soft)], soft, .03, 5), lathe((s * .565, -.02, -.14), [(.14, -.05), (.14, .05)], edge, (0, s * -22, 0))]
    for kind in extra:
        if kind == 'sign':
            parts.append(sign(look.sign, .3, face, look.accent, look.trim))
        elif kind == 'weave':
            parts += [ball((x, -.25 + abs(x) * .18, z), (.05, .03, .05), edge) for z in (.24, .1, -.04) for x in (-.24, -.12, .12, .24)]
        elif kind == 'spikes':
            parts += [spike(.24, edge, (s * x, 0, z), s * a) for s in (-1, 1) for x, z, a in ((.44, .48, 15), (.6, .4, 48))]
        elif kind == 'wings':
            parts += wings((.56, -.02, .44), .38, step=.1, turn=24)
        elif kind == 'crystals':
            parts += [cut(sized(CRYSTAL, .32), .07, gemstuff(look.accent, .12), (s * x, -.02, z), .4, rot=(0, s * a, 0)) for s in (-1, 1) for x, z, a in ((.4, .5, 12), (.58, .42, 44))]
        elif kind == 'roots':
            parts += [tube([(s * .3, -.12, -.3), (s * .22, -.27, -.08), (s * .3, -.27, .12), (s * .1, -.3, .3)], .04, mat('#94623a', .6), [1, .9, .8, .3]) for s in (-1, 1)] + leaf(.3, '#6fc24a', (.12, -.36, .2), 35) + leaf(.26, '#6fc24a', (-.14, -.36, .06), -40)
        elif kind == 'rays':
            parts += [spike(.2, edge, (math.sin(math.radians(a)) * .22, -.3, .14 + math.cos(math.radians(a)) * .22), a) for a in range(-150, 181, 30)]
        elif kind == 'gem':
            parts.append(jewel(look.accent, face, .24, look.trim, GEM))
        elif kind == 'studs':
            parts += [ball((x, -.27, z), .035, edge) for z in (.22, -.06) for x in (-.2, .2)]
    return parts


def cloak(family, style='cloak', extra=()):
    look = FAMILIES[family]
    soft, edge, trim = cloth(look.cloth), look.edge(), mat(look.trim, .5)
    if style == 'mantle':
        clasp = (0, -.32, .16)
        parts = [drape([(.6, -.36), (.55, -.16), (.4, .1), (.22, .28)], soft, folds=11, fold=.05, gap=10, squash=.6, thick=.05), drape([(.42, -.02), (.38, .12), (.22, .32)], mat(look.main, .6), folds=9, fold=.04, gap=14, squash=.62, thick=.05), hoop(.2, .085, soft, (0, 0, .33), (14, 0, 0))]
    elif style == 'robe':
        clasp = (0, -.26, .3)
        parts = [drape([(.46, -.62), (.36, -.2), (.3, .1), (.34, .26), (.2, .4)], soft, folds=9, fold=.05, squash=.62), hoop(.2, .085, trim, (0, 0, .4), (14, 0, 0)), lathe((0, 0, -.04), [(.33, -.045), (.33, .045)], trim, squash=(1, .68)), box((0, -.25, -.32), (.14, .05, .54), trim, (8, 0, 0), bevel=.02)]
        for s in (-1, 1):
            parts += [melt([ball((s * .33, 0, .26), .15, soft), limb((s * .34, 0, .25), (s * .56, -.03, -.18), .13, .19, soft)], soft, .03, 5), lathe((s * .57, -.03, -.24), [(.21, -.045), (.21, .045)], trim, (0, s * -26, 0))]
    else:
        clasp = (0, -.32, .26)
        lining = cloth('#ffffff' if 'fur' in extra else look.trim)
        parts = [drape([(.58, -.64), (.5, -.3), (.38, .1), (.3, .28), (.2, .4)], soft, folds=11, fold=.07, gap=40, squash=.62, thick=.05), drape([(.46, -.6), (.32, .1), (.2, .34)], lining, (0, .06, 0), folds=8, fold=.03, squash=.45)]
        if 'hood' in extra:
            parts += [melt([ball((0, .02, .5), (.27, .24, .28), soft), hoop(.24, .1, soft, (0, 0, .32), (12, 0, 0)), limb((0, .06, .72), (0, .16, .8), .08, .02, soft)], soft, .03, 6), puff(ring(24, .18, squash=1.2), .06, mat('#5b4a68', .8), (0, -.22, .48))]
        elif 'fur' in extra:
            parts += [ball((math.cos(a) * .27, math.sin(a) * .2, .34 + .04 * math.sin(a)), .12, mat('#ffffff', .9)) for a in (i / 11 * TAU for i in range(11))]
        else:
            parts.append(hoop(.23, .1, soft, (0, 0, .37), (14, 0, 0)))
    if 'sign' in extra:
        parts += [disc(.16, .06, edge, clasp), sign(look.sign, .26, (clasp[0], clasp[1] - .06, clasp[2]), look.accent, look.trim)]
    else:
        parts.append(jewel(look.accent, clasp, .24, look.trim))
    for kind in extra:
        if kind == 'stars':
            parts += [cut(star(5, s, s * .45), .04, shiny('#ffe24a', .4), (x, y, z), 0) for x, y, z, s in ((-.32, -.32, -.12, .1), (.34, -.34, -.3, .12), (-.36, -.37, -.46, .09), (.28, -.29, .04, .075))]
        elif kind == 'flames':
            parts += [flame(.27, (x, y, -.25)) for x, y in ((-.46, -.22), (-.25, -.36), (0, -.42), (.25, -.36), (.46, -.22))]
        elif kind == 'chain':
            parts.append(tube([(-.26, -.26, .32), (0, -.42, .08), (.26, -.26, .32)], .032, edge))
        elif kind == 'spikes':
            parts += [spike(.24, edge, (s * .33, -.05, .42), s * 32) for s in (-1, 1)]
    return parts


def boots(family, style='boot', extra=()):
    look = FAMILIES[family]
    edge, plated = look.edge(), style == 'greave'
    hide = gemstuff(look.main, .08) if family == 'ice' else look.metal() if plated or family == 'holy' else mat(look.cloth if family != 'leather' else look.main, .6)
    one = [
        melt([limb((0, .04, .42), (0, .05, -.18), .17, .15, hide), ball((0, .02, -.28), (.17, .2, .16), hide), ball((0, -.24, -.33), (.17, .22, .14), hide), limb((0, .02, -.27), (0, -.2, -.3), .15, .14, hide)], hide, .026, 5),
        lathe((0, -.13, -.47), [(.185, -.045), (.185, .045)], mat(look.grip, .7), squash=(1, 1.78)), lathe((0, .04, .46), [(.2, -.07), (.215, .06), (.18, .07)], edge), hoop(.165, .035, mat(look.trim if plated else look.grip, .5), (0, .04, -.05), (0, 0, 0)), box((0, -.13, -.05), (.12, .06, .12), edge, bevel=.025),
    ]
    if plated:
        one += [puff(curve([(0, .28), (0, .28), (.13, .12), (.1, -.18), (0, -.24), (-.1, -.18), (-.13, .12)]), .08, look.metal(), (0, -.1, .22), full=.5), ball((0, -.32, -.31), (.15, .15, .1), edge)]
    for kind in extra:
        if kind == 'wings':
            one += [puff(sized(LEAF, .46 - i * .08, (0, .2)), .05, mat('#ffffff' if i != 1 else '#d4e4ff', .5), (-.19 - i * .012, -.04, .12 - i * .1), rot=(0, -28 - i * 24, -90)) for i in range(3)]
        elif kind == 'flames':
            one += flame(.34, (0, -.16, .2)) + flame(.28, (.12, -.3, -.3))
        elif kind == 'fur':
            one += [ball((math.cos(a) * .17, .04 + math.sin(a) * .17, .47), .085, mat('#ffffff', .9)) for a in (i / 8 * TAU for i in range(8))]
        elif kind == 'sign':
            one += sign(look.sign, .22, (0, -.2, .22), look.accent, look.trim)
        elif kind == 'gem':
            one += jewel(look.accent, (0, -.19, .24), .2, look.trim)
    two = [part.copy() for part in one]
    for twin in two:
        bpy.context.collection.objects.link(twin)
    return put(one, (-.2, 0, 0), (0, 0, 28)) + put(two, (.28, .3, .04), (0, 0, 28))


FINGERS = ((-.155, .4), (-.05, .5), (.06, .48), (.165, .37))


def gloves(family, style='glove', extra=()):
    """One open hand, its back towards the viewer."""
    look = FAMILIES[family]
    metal, edge = gemstuff(look.main, .08) if family == 'ice' else look.metal(), look.edge()
    hide = mat(look.cloth if family != 'wood' else look.main, .6) if style == 'glove' else metal
    hand = [box((0, 0, 0), (.46, .24, .42), hide, bevel=.11), limb((-.17, 0, -.04), (-.38, -.02, .17), .095, .085, hide)] + [limb((x, 0, .12), (x * 1.2, -.02, top), .088, .08, hide) for x, top in FINGERS]
    parts = [melt(hand, hide, .02, 2)]
    if style == 'glove':
        parts += [lathe((0, 0, -.3), [(.25, -.17), (.24, -.02), (.2, .1)], mat(look.grip, .65), squash=(1, .66)), lathe((0, 0, -.18), [(.235, -.04), (.23, .04)], edge, squash=(1, .68))]
    else:
        parts += [lathe((0, 0, -.3), [(.34, -.24), (.27, -.05), (.2, .12)], metal, squash=(1, .68)), lathe((0, 0, -.52), [(.35, -.04), (.35, .04)], edge, squash=(1, .68)), box((0, -.1, -.13), (.44, .16, .09), edge, bevel=.035)]
        parts += [ball((x, -.1, .17), (.068, .07, .068), edge) for x in (-.165, -.055, .06, .17)]
    if look.rank:
        parts.append(sign(look.sign, .26, (0, -.16, .02), look.accent, look.trim))
    for kind in extra:
        if kind == 'thorns':
            parts += [spike(.2, mat('#a56b3c', .5), (s * x, 0, z), s * 62) for s, x, z in ((-1, .33, -.4), (1, .33, -.4), (1, .27, -.02), (-1, .27, -.2), (1, .26, -.2))]
        elif kind == 'claws':
            parts += [lathe((x * 1.2, -.03, top + .04), [(.075, 0), (.045, .1), (0, .22)], mat('#fff4d8', .4), segments=14, smooth=0) for x, top in FINGERS]
        elif kind == 'vine':
            parts += [tube([(-.32, -.1, -.5), (-.05, -.24, -.4), (.2, -.18, -.28), (.24, -.12, -.1), (0, -.17, -.12)], .034, mat('#5a9a3a', .6)), leaf(.26, '#6fc24a', (.18, -.22, -.38), 60)]
    return parts


def finger_ring(family, stone='round', colors=None, extra=(), metal=None):
    look, top = FAMILIES[family], .3
    edge = look.edge()
    metal = gilt(metal) if metal == GOLD else steel(metal) if metal else look.metal()
    band = hoop(.36, .09, metal, (0, 0, -.12), (78, 0, 0), flat=1.5)
    seat = lathe((0, -.02, top - .06), [(.12, -.06), (.22, .06)], metal)
    if stone == 'none':
        parts = [band, hoop(.36, .105, edge, (0, 0, -.12), (78, 0, 0), flat=.5)]
    elif stone == 'round':
        parts = [band, seat, ball((0, -.02, top + .1), .2, gemstuff(look.accent, .22)), ball((-.07, -.19, top + .17), (.035, .02, .03), shiny('#ffffff', .8))]
    elif stone == 'cut':
        parts = [band, seat, cut(sized(GEM, .62, (0, .14)), .19, gemstuff((colors or [look.accent])[0], .2), (0, -.03, top), .5, (0, .15))]
    elif stone == 'band':
        parts = [hoop(.36, .13, metal, (0, 0, -.12), (78, 0, 0), flat=1.5), hoop(.36, .05, edge, (0, -.18, -.12), (78, 0, 0)), jewel(look.accent, (0, -.16, .26), .46, look.trim)]
    elif stone == 'cluster':
        parts = [band, seat] + [cut(sized(CRYSTAL, .32 if a else .42), .1, gemstuff(c, .16), (x, -.02 if a else -.08, top + .14), .45, rot=(0, a, 0)) for a, c, x in ((-34, colors[0], -.13), (0, colors[1], 0), (34, colors[2], .13))]
    elif stone == 'flame':
        parts = [band, seat, flame(.5, (0, -.02, top + .23))]
    elif stone == 'star':
        parts = [band, seat, cut(star(8, .25, .15), .12, gemstuff(look.accent, .2), (0, -.03, top + .16), .3)]
    if 'claws' in extra:
        parts += [tube([(s * .16, -.02, top - .02), (s * .27, -.02, top + .1), (s * .14, -.05, top + .29)], .04, metal, [1.1, .9, .2]) for s in (-1, 1)]
    if 'loops' in extra:
        parts += [hoop(.37, .05, edge, (0, 0, -.12 + z), (78 + r, r, 0)) for z, r in ((.08, 8), (-.08, -8))]
    return parts


def necklace(family, hang, cord=None, beads=None):
    """A chain, or a cord of the given colour, with something about .5 tall hanging in front."""
    look = FAMILIES[family]
    links = [(math.sin(math.radians(a)) * .36, .02 + .1 * math.cos(math.radians(a)), .24 - math.cos(math.radians(a)) * .4) for a in range(-168, 169, 21)]
    chain = [tube(links, .044, mat(cord, .6))] if cord else [ball(p, .064, gilt(beads or look.trim)) for p in links]
    return chain + [hoop(.07, .032, look.edge(), (0, -.07, -.17))] + put(hang, (0, -.12, -.48), size=1.3)


def pendant(family, stone='drop'):
    look = FAMILIES[family]
    if stone == 'drop':
        return [puff(sized(DROP, .6), .1, look.edge(), centre=(0, -.06), full=.4), puff(sized(DROP, .45), .12, gemstuff(look.accent, .22), (0, -.05, -.01), (0, -.05)), ball((-.06, -.17, -.02), (.028, .015, .055), shiny('#ffffff', .8), (0, 25, 0))]
    if stone == 'crystal':
        return [cut(sized(CRYSTAL, .6), .13, gemstuff(look.main, .16), (0, -.02, -.04), .45), lathe((0, 0, .22), [(.13, -.06), (.05, .05)], look.edge())]
    return [cut(sized(LOZENGE, .68), .1, look.edge(), table=.8), cut(sized(LOZENGE, .52), .15, gemstuff(look.accent, .2), (0, -.05, 0), .45)]


def belt(family, buckle='square', extra=()):
    look, front = FAMILIES[family], -.32
    edge = look.edge()
    hide = mat({'leather': look.main, 'iron': '#8a6a5a'}.get(family, look.cloth), .65)
    parts = [strap(.5, .23, hide, squash=.62)]
    if family != 'leather':
        parts += [strap(.515, .05, edge, z, .63, .07) for z in (-.115, .115)]
    if buckle == 'square':
        parts += [box((0, front, 0), (.38, .08, .36), edge, bevel=.05), box((0, front - .02, 0), (.21, .08, .19), hide, bevel=.02), box((.03, front - .06, 0), (.26, .05, .055), edge, bevel=.02)]
    elif buckle == 'hex':
        parts += [cut(ring(6, r), .1, shiny(c, .08), (x, front - .02, z), .7) for x, z, r, c in ((0, 0, .18, look.accent), (.29, 0, .13, look.main), (-.29, 0, .13, look.main), (.14, .23, .12, look.main), (-.14, .23, .12, look.main), (.14, -.23, .12, look.main), (-.14, -.23, .12, look.main))]
    elif buckle == 'round':
        parts += [disc(.24, .1, edge, (0, front - .01, 0)), disc(.18, .11, mat(look.grip, .5), (0, front - .03, 0)), sign(look.sign, .31, (0, front - .11, 0), look.accent, look.trim)]
    elif buckle == 'crest':
        parts += [puff(sized(HEATER, .56), .08, edge, (0, front, -.02), full=.35), puff(sized(HEATER, .43), .09, mat(look.cloth, .4), (0, front - .05, -.02), full=.4), sign(look.sign, .27, (0, front - .15, 0), '#ffffff', look.trim)]
    elif buckle == 'gem':
        parts.append(jewel(look.accent, (0, front - .01, 0), .55, look.trim, LOZENGE))
    if 'pouch' in extra:
        parts += [box((.34, -.26, -.13), (.22, .15, .26), mat('#d89a5c', .7), (0, 0, 30), bevel=.05), ball((.37, -.35, -.1), .035, gilt())]
    if 'studs' in extra:
        parts += [ball((math.cos(math.radians(a)) * .5, math.sin(math.radians(a)) * .32, 0), .05, edge) for a in (-150, -128, -52, -30)]
    if 'horns' in extra:
        parts += [tube([(s * .16, front, .08), (s * .28, front - .02, .18), (s * .24, front - .02, .34)], .055, edge, [1, .8, .1]) for s in (-1, 1)]
    return parts


def sash(family):
    look = FAMILIES[family]
    return [
        loop([(.46, -.03), (.51, .02), (.49, .13), (.51, .22), (.46, .28), (.42, .2), (.42, .05)], cloth(look.cloth), squash=.62), ball((.12, -.32, .1), (.14, .1, .16), cloth(look.main)),
        slab((.02, -.33, -.24), [(-.02, .3), (.16, .3), (.1, -.3), (-.02, -.22), (-.14, -.32)], .05, cloth(look.cloth), (8, 0, 0), bevel=.02), slab((.24, -.31, -.16), [(-.1, .22), (.06, .24), (.18, -.2), (.05, -.16), (-.04, -.24)], .05, cloth('#8fd6fa'), (8, 0, 0), bevel=.02),
        snowflake(.32, '#ffffff', (-.2, -.36, .12), .08), snowflake(.2, '#ffffff', (.02, -.42, -.3), .08),
    ]


def bracer(family, extra=()):
    look = FAMILIES[family]
    edge = look.edge()
    body = mat(look.main, .6) if family == 'leather' else mat(look.cloth, .45, .15) if family in ('royal', 'fire') else gemstuff(look.main, .08) if family == 'ice' else look.metal()

    parts = [strap(.38, .46, body, squash=.8, wall=.06, flare=.07), strap(.475, .09, edge, -.21, .8, .1), strap(.405, .09, edge, .21, .8, .1)]
    if family == 'leather':
        parts += [strap(.445, .1, mat(look.grip, .6), 0, .8, .06), box((0, -.36, 0), (.18, .07, .2), gilt(), bevel=.03), box((0, -.39, 0), (.08, .05, .09), body, bevel=.01)]
    elif family == 'iron':
        parts += [ball((math.cos(math.radians(a)) * .43, math.sin(math.radians(a)) * .34, 0), .06, edge) for a in (-150, -110, -70, -30)]
    else:
        parts.append(jewel(look.accent, (0, -.34, 0), .52, look.trim, LOZENGE))
    if 'spikes' in extra:
        parts += [spike(.24, edge, (s * .45, -.05, z), s * 60) for s in (-1, 1) for z in (-.1, .1)]
    if 'wings' in extra:
        parts += wings((.5, -.04, .14), .42, 2, turn=30)
    if 'crystals' in extra:
        parts += [cut(sized(CRYSTAL, .32), .07, gemstuff(look.accent, .12), (s * .47, -.04, .1), .4, rot=(0, s * 34, 0)) for s in (-1, 1)]
    return parts


def charm(family, style):
    """A lucky piece on a short cord with a tassel."""
    look = FAMILIES[family]
    edge = look.edge()
    parts = [tube([(0, 0, .28), (-.17, 0, .46), (0, 0, .62), (.17, 0, .46), (0, 0, .28)], .036, mat(look.cloth, .6)), ball((0, 0, .29), .065, edge), disc(.35, .12, edge, (0, .06, -.08)), ball((0, 0, -.45), .06, edge), lathe((0, 0, -.6), [(.1, -.1), (.08, 0), (.03, .12)], mat(look.cloth, .7))]
    if style == 'skull':
        return parts + skull(.6, '#fbf6e4', at=(0, -.08, -.08), glow=look.accent)
    return parts + [disc(.28, .13, mat(look.cloth, .5), (0, .04, -.08)), leaf(.66, look.main, (0, -.06, -.06), 14, '#fff8d8')]


def brooch(family, style='rift'):
    look = FAMILIES[family]
    edge = look.edge()
    if style == 'rift':
        parts = [cut(star(8, .52, .34), .1, edge, table=.8), cut(ring(8, .33, 22.5), .16, gemstuff(look.main, .16), (0, -.05, 0), .5), cut(sized(CRYSTAL, .38), .07, gemstuff(look.accent, .4), (0, -.19, 0), .3)]
        return parts + [ball((math.cos(a) * .43, -.08, math.sin(a) * .43), .055, shiny(look.accent, .3)) for a in (i / 4 * TAU for i in range(4))]
    return [disc(.44, .12, edge), disc(.36, .13, mat(look.cloth, .45), (0, -.02, 0)), sign('compass', .68, (0, -.12, 0), '#fff3d0', GOLD), limb((-.52, .1, -.36), (.52, .1, .36), .04, .02, steel()), leaf(.28, look.accent, (.36, -.08, -.34), 130)]


# --- Potions, food and supplies ----------------------------------------------------------------------------

FLASKS = {
    'round': [(0, -.42), (.2, -.41), (.35, -.28), (.39, -.1), (.33, .08), (.17, .2), (.14, .25)],
    'cone': [(0, -.42), (.34, -.41), (.4, -.34), (.3, -.06), (.17, .18), (.14, .25)],
    'tall': [(0, -.44), (.2, -.43), (.26, -.36), (.26, .06), (.2, .16), (.13, .22), (.13, .25)],
    'square': [(0, -.42), (.3, -.41), (.34, -.36), (.34, .04), (.27, .14), (.14, .2), (.14, .25)],
    'vial': [(0, -.46), (.13, -.44), (.19, -.35), (.19, .1), (.14, .2), (.13, .25)],
    'bell': [(0, -.42), (.26, -.41), (.3, -.36), (.26, -.18), (.34, -.02), (.3, .1), (.16, .2), (.14, .25)],
}


def flask(liquid, shape='round', mark=None, collar=GOLD, mark_color='#ffffff', extra=(), level=.72, second=GOLD):
    """A bottle, clear above the liquid. level: how full, 0 to 1."""
    outline, line = FLASKS[shape], -.42 + .62 * level
    lower = [p for p in outline if p[1] < line]
    upper = [p for p in outline if p[1] >= line]
    (r1, z1), (r2, z2) = lower[-1], upper[0]
    brim = r1 + (r2 - r1) * (line - z1) / (z2 - z1)
    neck, wide = outline[-1][0], max(r for r, _ in outline)
    spot = next(z for r, z in outline if r == wide)
    metal = gilt(collar)
    parts = [
        lathe((0, 0, 0), lower + [(brim, line)], mat(liquid, .08, 0, .2), segments=48, smooth=0), lathe((0, 0, 0), [(brim, line)] + upper + [(neck, .36)], mat('#e6f6ff', .06, 0, .04), segments=48, smooth=0),
        lathe((0, 0, .36), [(neck + .055, -.05), (neck + .055, .05)], metal), lathe((0, 0, .47), [(neck * .86, -.08), (neck * .98, .07)], mat('#c48a52', .8)),
        ball((-wide * .58, -wide * .72, spot + .13), (.04, .025, .11), shiny('#ffffff', .9), (0, 16, 0)), ball((-wide * .66, -wide * .72, spot - .07), (.028, .02, .035), shiny('#ffffff', .9)),
    ]
    if mark:
        parts.append(sign(mark, wide * 1.2, (.02, -wide - .03, -.17), mark_color, second))
    for kind in extra:
        if kind == 'feet':
            parts.append(lathe((0, 0, -.43), [(.27, -.05), (.22, .05)], metal))
        elif kind == 'handles':
            parts += [tube([(s * neck, 0, .32), (s * .38, 0, .32), (s * .46, 0, .1), (s * .35, 0, 0)], .04, metal) for s in (-1, 1)]
        elif kind == 'wings':
            parts += wings((wide + .1, .05, .16), .44, 2, turn=30)
        elif kind == 'leaf':
            parts += leaf(.32, '#58bb48', (.2, -.06, .4), 70) + leaf(.26, '#7fd46a', (-.17, -.06, .38), -66)
        elif kind == 'crown':
            parts.append(sign('crown', .32, (0, -.12, .62), GOLD))
        elif kind == 'thread':
            parts += [hoop(.19, .024, mat('#e5483c'), (0, 0, z), (0, 10, 0)) for z in (.2, .26)]
    return parts


def bowl(soup, toppings, color='#c98a4b', band='#8a5230'):
    return [lathe((0, 0, 0), [(.2, -.36), (.24, -.36), (.42, -.18), (.5, .06), (.45, .07), (.38, -.1)], mat(color, .5)), lathe((0, 0, .02), [(0, -.02), (.46, -.02), (.46, 0), (0, 0)], shiny(soup, .1)), lathe((0, 0, -.06), [(.468, -.035), (.49, .035)], mat(band, .6))] + toppings


def steam():
    return [tube([(x, .1, .22), (x + .06, .1, .34), (x - .04, .1, .46), (x + .03, .1, .6)], .04, mat('#e4f2ff', .8, 0, .2), [.5, 1, .9, .1]) for x in (-.14, .14)]


def food(kind):
    if kind == 'ration':
        blue = mat('#2f74ee', .6)
        return [box((0, 0, -.12), (.9, .5, .36), mat('#e8c890', .8), bevel=.09), box((0, 0, -.12), (.16, .53, .39), blue, bevel=.05), box((0, 0, -.12), (.93, .14, .39), blue, bevel=.05), ball((-.2, -.04, .17), (.24, .2, .15), mat('#d98a45', .7)), ball((.23, -.02, .16), (.17, .17, .15), shiny('#ff4a3a')), limb((.23, -.02, .28), (.26, -.02, .37), .02, .016, mat('#6a4a2a')), sign('crest', .28, (0, -.28, -.12), GOLD)]
    if kind == 'honeybread':
        crust, gold = mat('#e39a45', .6), shiny('#ffb21f', .15)
        glaze = [ball((x, -.05, .15), (.22, .24, .15), gold) for x in (-.28, 0, .28)] + [limb((x, -.24, .14), (x, -.3, z), .05, .06, gold) for x, z in ((-.3, -.02), (.02, -.1), (.27, .02))]
        return [melt([ball((x, 0, 0), (.26, .3, .27), crust) for x in (-.3, 0, .3)], crust, .03, 4), melt(glaze, gold, .025, 3), box((0, 0, -.26), (1.1, .66, .07), mat('#a9683a', .7), bevel=.03)]
    if kind == 'stew':
        chunks = [((-.2, -.1, .06), '#a85a30', .13), ((.16, .1, .07), '#ffc23a', .13), ((.12, -.2, .05), '#a85a30', .1), ((-.05, .16, .06), '#5fbf4a', .09)]
        return bowl('#ff6a2a', [ball(at, (r, r * .9, r * .65), mat(c)) for at, c, r in chunks] + flame(.46, (.02, -.04, .31)), '#8d9cba', '#ffb84a')
    if kind == 'fruit':
        fruit = [((-.2, -.08, .12), '#b05ae0'), ((.17, -.12, .12), '#8fd03a'), ((0, .16, .16), '#c46ae0'), ((-.02, -.05, .28), '#a4dc4a'), ((.28, .12, .12), '#b05ae0'), ((-.28, .15, .1), '#8fd03a')]
        return bowl('#8a9a3a', [ball(at, .17, shiny(c)) for at, c in fruit] + leaf(.3, '#4fae4a', (.1, -.1, .47), 40), '#b8743e')
    if kind == 'tea':
        cup, green = mat('#fff8ea', .3), mat('#4fae8a', .4)
        return [lathe((0, 0, 0), [(.22, -.36), (.3, -.32), (.38, -.05), (.4, .16), (.35, .16), (.33, 0)], cup), lathe((0, 0, .1), [(0, -.01), (.36, -.01), (.36, .01), (0, .01)], shiny('#7fc84a')), tube([(.37, 0, .08), (.58, 0, .06), (.56, 0, -.18), (.32, 0, -.2)], .055, cup), lathe((0, 0, -.38), [(.46, -.02), (.5, .04), (0, .03)], green), lathe((0, 0, .14), [(.4, -.035), (.41, .035)], green), sign('star', .36, (0, -.38, -.06), '#ffd24a'), steam(), leaf(.22, '#4fae4a', (.08, -.08, .17), 70)]
    if kind == 'tart':
        crust = [lathe((0, 0, -.1), [(.36, -.16), (.5, .1), (.5, .13), (0, .1)], mat('#e8a850', .7))] + [ball((math.cos(a) * .47, math.sin(a) * .47, .03), .085, mat('#f4bc68', .7)) for a in (i / 14 * TAU for i in range(14))]
        berries = [ball((math.cos(a) * .24, math.sin(a) * .24, .1), .135, shiny('#4f8cff' if i % 2 else '#6fa8ff')) for i, a in enumerate(j / 6 * TAU for j in range(6))]
        return crust + berries + [ball((0, 0, .22), (.18, .18, .12), mat('#ffffff', .7)), ball((.02, 0, .35), .1, shiny('#ff4a6a'))]
    if kind == 'jerky':
        strip = curve([(-.13, .45), (.1, .48), (.16, .2), (.1, -.05), (.17, -.3), (.08, -.48), (-.12, -.44), (-.1, -.15), (-.17, .1)])
        parts = [lathe((0, 0, -.12), [(.29, -.065), (.29, .065)], mat('#fff0c8', .7), squash=(1, .55))]
        for x, y, turn, c in ((-.2, .06, -16, '#c4583a'), (.2, .05, 18, '#d06a40'), (0, -.06, 2, '#e07a4a')):
            parts += put([slab((0, 0, 0), strip, .1, mat(c, .5), bevel=.035)] + [box((0, -.055, z), (.17, .02, .04), mat('#ffc8a0', .5), (0, 14, 0), bevel=.008) for z in (.28, .06, -.24)], (x, y, 0), (0, turn, 0))
        return parts
    if kind == 'mooncake':
        cake = [lathe((0, 0, -.1), [(.44, -.18), (.48, -.12), (.48, .1), (.42, .17), (0, .17)], mat('#e0923e', .55)), hoop(.33, .035, mat('#f8c878', .5), (0, 0, .08), (0, 0, 0))]
        return cake + [ball((math.cos(a) * .47, math.sin(a) * .47, -.1), (.09, .09, .16), mat('#e89c48', .55)) for a in (i / 12 * TAU for i in range(12))] + put(crescent(.66, mat('#ffefc4', .5)), (0, 0, .1), (-90, 0, 0))
    if kind == 'soup':
        return bowl('#7fc04a', [ball((-.18, -.08, .05), (.12, .11, .07), mat('#ff9a3a')), ball((.17, .08, .05), (.12, .11, .07), mat('#ffe9b0')), ball((0, -.24, .04), (.09, .08, .06), mat('#ff9a3a'))] + leaf(.4, '#3f9a3a', (0, -.04, .2), 24) + steam(), '#c08850')
    roast, bone = shiny('#d07a34'), mat('#fff4dc')
    return [lathe((0, 0, -.22), [(.4, -.05), (.56, .04), (.54, .06), (0, .02)], mat('#9fb4d4', .4)), melt([ball((.08, -.02, .02), (.3, .24, .22), roast), ball((-.12, -.02, .06), (.18, .16, .16), roast)], roast, .03, 4), limb((-.22, -.02, .1), (-.42, -.04, .26), .06, .055, bone), ball((-.45, -.05, .31), .08, bone), ball((-.4, -.05, .24), .07, bone), ball((.33, -.22, -.08), .12, shiny('#ff4a3a')), ball((-.22, -.32, -.1), (.17, .12, .1), mat('#5fbf4a')), ball((.08, -.36, -.11), .1, mat('#ffc23a'))]


def scroll(ribbon, mark=None):
    paper = mat(PAPER, .8)
    parts = [box((0, 0, 0), (.66, .05, .84), paper, bevel=.015)] + [limb((-.34, -.05, z), (.34, -.05, z), .105, .105, paper) for z in (-.42, .42)] + [limb((s * .3, -.05, z), (s * .47, -.05, z), .055, .06, gilt()) for s in (-1, 1) for z in (-.42, .42)]
    if mark:
        parts.append(sign(mark, .5, (0, -.06, .04), ribbon))
    else:
        parts += [box((x, -.035, z), (w, .025, .055), mat('#b98a5a', .8), bevel=.008) for x, z, w in ((0, .22, .44), (-.03, .09, .38), (0, -.04, .44), (-.1, -.17, .24))]
    return parts + [disc(.13, .07, shiny('#e5344a'), (.2, -.08, -.2)), slab((.2, -.05, -.36), [(-.09, .1), (.09, .1), (.11, -.12), (0, -.03), (-.11, -.12)], .025, mat(ribbon, .7), bevel=.006)]


def rolled_scroll(ribbon):
    tie = mat(ribbon, .6)
    parts = [lathe((0, 0, 0), [(.15, -.52), (.18, -.5), (.18, .5), (.15, .52)], mat(PAPER, .8), (0, 90, 0)), lathe((0, 0, 0), [(.2, -.1), (.2, .1)], tie, (0, 90, 0)), disc(.13, .08, shiny(ribbon), (0, -.21, 0)), sign('star', .18, (0, -.27, 0), '#ffd24a')]
    return parts + [lathe((s * .53, 0, 0), [(.11, -.02), (.11, .02)], mat('#d8b47a', .8), (0, 90, 0)) for s in (-1, 1)] + [slab((x, -.1, -.26), [(-.05, .12), (.05, .12), (.07, -.12), (0, -.05), (-.07, -.12)], .03, tie, (0, t, 0), bevel=.006) for x, t in ((-.07, 16), (.07, -16))]


def bomb(color, band, mark):
    return [ball((0, 0, -.06), .42, mat(color, .3, .1)), lathe((0, 0, .35), [(.17, -.06), (.16, .06)], gilt(band)), tube([(0, 0, .38), (.03, 0, .52), (.16, 0, .58), (.26, 0, .5)], .042, mat('#e8d0a0', .8)), ball((-.17, -.35, .12), (.07, .03, .1), shiny('#ffffff', .7), (0, 30, 0)), cut(star(8, .22, .1), .07, shiny('#ffd24a', .7), (.3, -.03, .5), 0), sign(mark, .46, (.03, -.44, -.08), '#ffffff', band)]


def smoke_jar():
    parts = [lathe((0, 0, 0), [(.24, -.44), (.33, -.4), (.36, -.1), (.32, .14), (.22, .22), (.22, .28)], mat('#8f86d0', .25, 0, .05), segments=48), lathe((0, 0, .27), [(.27, -.05), (.27, .05)], mat('#a56b3e', .6)), sign('swirl', .46, (.02, -.38, -.12), '#ffffff')]
    return parts + [ball((x, .02, z), r, mat('#dcd8f4', .9)) for x, z, r in ((-.1, .44, .15), (.13, .5, .17), (-.02, .67, .14))]


def snare():
    red, cord = mat('#e5483c', .6), mat('#fff0d8', .6)
    parts = [hoop(.4, .07, red)] + [spike(.22, steel(), (math.cos(math.radians(a)) * .46, 0, math.sin(math.radians(a)) * .46), 90 - a) for a in (20, 90, 160, 235, 305)]
    for a, b in ((80, 200), (30, 170), (350, 230), (320, 110), (260, 130), (290, 60)):
        parts.append(limb((math.cos(math.radians(a)) * .4, -.01, math.sin(math.radians(a)) * .4), (math.cos(math.radians(b)) * .4, -.01, math.sin(math.radians(b)) * .4), .026, .026, cord))
    return parts


def toolbox():
    parts = [box((0, 0, -.18), (.9, .46, .46), mat('#e5483c', .5), bevel=.08), box((0, 0, .02), (.94, .5, .1), gilt(), bevel=.04), tube([(-.2, -.1, .06), (-.2, -.1, .26), (.2, -.1, .26), (.2, -.1, .06)], .05, steel()), box((0, -.25, -.12), (.18, .06, .2), gilt(), bevel=.03)]
    return parts + put([limb((0, 0, -.3), (0, 0, .3), .055, .055, mat(WOOD)), box((0, 0, .32), (.4, .18, .18), steel(), bevel=.04)], (-.2, .1, .34), (0, -24, 0)) + put([limb((0, 0, -.3), (0, 0, .22), .06, .06, steel()), hoop(.11, .055, steel(), (0, 0, .32))], (.26, .1, .3), (0, 26, 0))


def salve():
    return [lathe((0, 0, -.12), [(.4, -.24), (.46, -.18), (.46, .1), (.42, .14), (0, .14)], mat('#fff4e2', .35)), lathe((0, 0, .06), [(.38, -.04), (.36, .1), (.2, .16), (0, .17)], shiny('#7fdc8a', .1)), lathe((0, 0, -.12), [(.47, -.08), (.47, .08)], mat('#43c95a', .5)), sign('plus', .38, (0, -.48, -.12), '#ffffff'), leaf(.36, '#43b84a', (.12, -.1, .32), 40)]


def winged_heart():
    return [puff(HEART, .22, gilt(), centre=(0, .02), full=.4), puff(sized(HEART, .76, (0, .02)), .2, shiny('#ff4a78', .15), (0, -.09, 0), (0, .03)), ball((-.16, -.27, .17), (.06, .03, .08), shiny('#ffffff', .8), (0, 35, 0))] + wings((.52, .06, .22), .58, step=.17)


# --- Materials and keepsakes ----------------------------------------------------------------------------------

def crystals(colors, base=None):
    spots = [(0, .05, .1, .96, 0), (-.27, 0, -.04, .66, -24), (.28, 0, -.02, .7, 22), (-.13, -.12, -.2, .5, -12), (.17, -.13, -.22, .46, 14)]
    parts = [cut(sized(CRYSTAL, size), .15 * size + .04, gemstuff(colors[i % len(colors)], .12), (x, y, z), .42, rot=(0, turn, 0)) for i, (x, y, z, size, turn) in enumerate(spots)]
    return parts + ([rock((x, y, -.44), r, base, i * 25) for i, (x, y, r) in enumerate(((-.3, -.05, .2), (.3, -.03, .19), (0, -.18, .2)))] if base else [])


def rock(at, size, color, turn=0):
    mesh = bpy.data.meshes.new('rock')
    form = bmesh.new()
    bmesh.ops.create_icosphere(form, subdivisions=1, radius=size)
    for i, vertex in enumerate(form.verts):
        vertex.co *= 1 + .16 * math.sin(i * 7.3 + turn)
    form.to_mesh(mesh)
    form.free()
    stone = _turned(_object('rock', mesh, mat(color, .6), False), at, (turn, turn * 2, turn * 3))
    edge = stone.modifiers.new('edge', 'BEVEL')
    edge.width, edge.segments = size * .07, 2
    return stone


def ore(color, vein, glow=.3):
    parts = [rock(at, r, color, turn) for at, r, turn in (((0, 0, -.02), .4, 10), ((-.27, -.08, -.2), .26, 40), ((.28, -.07, -.18), .28, 70), ((.08, -.05, .24), .22, 20))]
    if vein:
        parts += [cut(sized(CRYSTAL, s), .11, gemstuff(vein, glow), (x, y, z), .4, rot=(0, -t, 0)) for x, y, z, s, t in ((-.05, -.36, .1, .4, 20), (.2, -.3, -.12, .32, -35), (-.28, -.28, -.16, .28, 50), (.12, -.2, .36, .3, -20))]
    return parts


def key(family, head='ring', teeth=2):
    look = FAMILIES[family]
    metal, edge = look.metal(), look.edge()
    parts = [limb((0, 0, -.5), (0, 0, .2), .07, .07, metal), lathe((0, 0, .12), [(.11, -.035), (.11, .035)], edge)] + [box((.14, 0, -.46 + i * .18), (.24, .11, .11), metal, bevel=.03) for i in range(teeth)]
    if head == 'clover':
        return parts + [hoop(.12, .058, metal, (x, 0, z)) for x, z in ((-.15, .34), (.15, .34), (0, .56))]
    if head == 'vault':
        return parts + [cut(ring(6, .31), .09, metal, (0, 0, .44), .8), jewel('#ff4d5e', (0, -.09, .44), .34, look.trim)]
    if head == 'skull':
        return parts + skull(.62, look.main, at=(0, 0, .44))
    return parts + [hoop(.2, .072, metal, (0, 0, .4))]


def coin(mark='star', face=GOLD, rim='#ffb21f', size=.48, mark_color='#fff3b8'):
    return [disc(size, .15, gilt(rim)), hoop(size * .88, size * .12, gilt(face), (0, -.06, 0)), disc(size * .8, .16, gilt(face), (0, -.01, 0)), sign(mark, size * 1.05, (0, -.1, 0), mark_color, face)]


def coin_stacks():
    parts = []
    for x, y, high in ((-.2, .05, 5), (.27, .14, 3), (.08, -.28, 2)):
        for i in range(high):
            lean, z = .018 * (-1) ** i, i * .115
            parts += [lathe((x + lean, y + lean, z), [(.27, -.05), (.27, .05)], gilt(GOLD if i % 2 else '#f0a020'), smooth=1), lathe((x + lean, y + lean, z + .052), [(.2, -.008), (.2, .008)], gilt('#fff0a8'), smooth=0)]
    return parts


def chest(wood, band, stone=None, crown=False):
    lumber, metal = mat(wood, .55), gilt(band) if band == GOLD else steel(band)
    parts = [box((0, 0, -.2), (.96, .62, .44), lumber, bevel=.05), lathe((0, 0, .02), [(0, -.48), (.29, -.48), (.31, -.46), (.31, .46), (.29, .48), (0, .48)], lumber, (0, 90, 0))]
    for x, wide in ((-.43, .13), (.43, .13)):
        parts += [lathe((x, 0, .02), [(.335, -wide / 2), (.335, wide / 2)], metal, (0, 90, 0)), box((x, 0, -.2), (wide, .67, .46), metal, bevel=.03)]
    parts += [box((0, 0, .02), (1.0, .69, .1), metal, bevel=.03), box((0, 0, -.4), (1.0, .67, .085), metal, bevel=.03), puff(sized(HEATER, .42), .09, metal, (0, -.35, -.02), full=.4)]
    if stone:
        parts.append(cut(sized(LOZENGE, .32), .09, gemstuff(stone, .25), (0, -.43, -.01), .45))
    else:
        parts += [ball((0, -.45, .02), (.05, .03, .05), mat(INK)), box((0, -.45, -.05), (.045, .04, .1), mat(INK), bevel=.008)]
    return parts + ([sign('crown', .38, (0, -.1, .44), GOLD)] if crown else [])


def herb(kind):
    if kind == 'briar':
        return [tube([(0, 0, -.55), (.05, 0, -.1), (-.03, 0, .3)], .05, mat('#5a9a3a', .6), [1.1, 1, .6]), leaf(.52, '#4fbf4a', (.25, -.02, -.02), 55), leaf(.52, '#5fcf55', (-.24, -.04, .12), -52), leaf(.44, '#6fd860', (0, -.05, .42), 6)] + [ball((x, -.1, z), .1, shiny('#ff4a6a')) for x, z in ((.13, .22), (-.1, -.16), (.2, -.28))]
    if kind == 'cinder':
        petals = [puff(sized(LEAF, .5, (0, .28)), .1, shiny('#ff5a2a' if i % 2 else '#ff8a2e', .1), (0, -.02 * (i % 2), .16), rot=(0, i * 45, 0), centre=(0, .28)) for i in range(8)]
        return petals + [tube([(0, .05, -.6), (.04, .05, -.2), (0, .05, .16)], .05, mat('#6a9a3a', .6)), ball((0, -.1, .16), (.16, .1, .16), shiny('#ffe45a', .5)), leaf(.4, '#5fae4a', (.2, 0, -.36), 60)]
    main, small, touch = ('#a9b8ff', '#8f9ff5', crescent(.42, shiny('#fff2b0', .4), (.05, -.18, .14))) if kind == 'moon' else ('#8fdcff', '#6fc8f8', snowflake(.36, '#ffffff', (.0, -.18, .14), .08))
    return [tube([(0, 0, -.55), (.02, 0, -.2), (0, 0, .1)], .05, mat(small, .6)), leaf(.9, main, (0, -.02, .12), 14, '#ffffff', .12), leaf(.4, small, (-.24, 0, -.26), -60, '#ffffff'), touch]


def mushroom():
    stalk = mat('#f0faff', .6)
    parts = [limb((0, 0, -.45), (0, 0, .05), .18, .13, stalk), lathe((0, 0, .04), [(0, -.03), (.44, -.05), (.49, .02), (.4, .2), (.2, .33), (0, .37)], shiny('#5fc0ff', .06))] + [ball((x, y, z), (.095, .05, .085), mat('#ffffff', .6)) for x, y, z in ((-.2, -.35, .2), (.13, -.39, .15), (0, -.24, .33), (.33, -.24, .16))]
    return parts + put([limb((0, 0, -.2), (0, 0, .02), .09, .07, stalk), lathe((0, 0, 0), [(0, -.02), (.21, -.02), (.2, .06), (.1, .16), (0, .18)], shiny('#7fd4ff', .06))], (.36, -.12, -.26))


def folded_cloth(family):
    look = FAMILIES[family]
    layers = [box((0, 0, z), (.94 - i * .03, .6, .17), cloth(c), bevel=.075) for i, (z, c) in enumerate(((-.26, look.cloth), (-.08, '#3cbf9e'), (.1, look.cloth)))]
    return layers + [box((-.12, 0, -.08), (.15, .64, .56), mat(GOLD, .5, .2), bevel=.04), sign(look.sign, .32, (.22, -.34, -.07), '#ffffff')]


def pelt():
    hide = curve([(-.2, .5), (0, .42), (.2, .5), (.3, .3), (.5, .26), (.38, .02), (.5, -.3), (.26, -.3), (.12, -.5), (0, -.38), (-.12, -.5), (-.26, -.3), (-.5, -.3), (-.38, .02), (-.5, .26), (-.3, .3)])
    stitches = [limb((math.cos(a) * .32, -.115, math.sin(a) * .3), (math.cos(a + .2) * .32, -.115, math.sin(a + .2) * .3), .022, .022, mat('#ff9a4a')) for a in (i / 12 * TAU for i in range(12))]
    return [puff(hide, .08, mat('#a08a94', .7), full=.25), puff(sized(hide, .76), .05, mat('#ccb4b8', .75), (0, -.055, 0), full=.25)] + stitches


def big_bone():
    ivory = mat('#fbeecb', .5)
    return [melt([limb((0, 0, -.3), (0, 0, .3), .13, .11, ivory)] + [ball((x, 0, z), .17, ivory) for x, z in ((-.12, .42), (.12, .4), (-.12, -.4), (.12, -.42))], ivory, .028, 5), tube([(-.06, -.12, .14), (.05, -.14, .02), (-.03, -.14, -.1)], .02, mat('#a8845a'))]


def big_fang():
    return [tube([(.12, 0, .5), (.14, 0, .18), (.02, 0, -.2), (-.26, 0, -.52)], .24, mat('#fff4d8', .3), [.95, 1, .72, .04]), lathe((.12, 0, .38), [(.25, -.09), (.27, 0), (.22, .1)], mat('#e0607a', .5)), ball((.02, -.21, .1), (.035, .02, .14), shiny('#ffffff', .6), (0, 12, 0))]


def boss_core():
    horns = [spike(.23, steel('#9a72d0'), (math.sin(math.radians(a)) * .46, 0, math.cos(math.radians(a)) * .46), a, .4) for a in range(0, 360, 60)]
    return horns + [ball((0, 0, 0), .34, shiny('#ff3f5a', .35)), ball((-.12, -.29, .14), (.07, .03, .05), shiny('#ffffff', .8), (0, -35, 0))] + [hoop(.39, .055, gilt(), (0, 0, 0), r) for r in ((90, 0, 0), (62, 40, 0), (62, -40, 0))]


def seal():
    blue, tail = mat('#2f74ee', .5), [(-.14, .3), (.14, .3), (.16, -.24), (0, -.12), (-.16, -.24)]
    return [slab((s * .16, .04, -.38), tail, .05, blue, (0, -s * 14, 0), bevel=.015) for s in (-1, 1)] + [cut(star(12, .46, .4), .12, gilt('#f0a020'), (0, 0, .08), .8), disc(.35, .16, gilt(), (0, -.05, .08)), disc(.28, .17, blue, (0, -.07, .08)), sign('crest', .46, (0, -.18, .08), '#ffffff')]


def relic():
    rays = [spike(.22, gilt(), (math.sin(math.radians(a)) * .43, 0, .12 + math.cos(math.radians(a)) * .43), a, .4) for a in (-90, -45, 0, 45, 90)]
    return rays + [lathe((0, 0, -.42), [(.34, -.1), (.34, -.04), (.2, .02), (.1, .12), (.12, .2)], gilt()), ball((0, 0, .12), .27, gemstuff('#37d8c8', .3)), hoop(.37, .06, gilt(), (0, 0, .12)), hoop(.37, .04, gilt('#ffe27a'), (0, 0, .12), (70, 30, 0)), ball((-.09, -.23, .23), (.055, .03, .04), shiny('#ffffff', .8))]


def hourglass():
    sand = shiny('#ffc23a', .15)
    return [lathe((0, 0, z), [(.36, -.06), (.36, .06)], gilt()) for z in (-.5, .5)] + [lathe((0, 0, 0), [(.28, -.12), (.29, -.1), (.18, -.08), (.045, 0), (.18, .12), (.29, .3), (.28, .44)], mat('#d4f0ff', .08, 0, .05)), lathe((0, 0, 0), [(0, -.445), (.29, -.44), (.3, -.32), (.24, -.2), (0, -.1)], sand), lathe((0, 0, 0), [(0, .02), (.07, .03), (.21, .13), (.26, .2), (0, .2)], sand)] + [limb((math.cos(a) * .33, math.sin(a) * .33, -.46), (math.cos(a) * .33, math.sin(a) * .33, .46), .042, .042, mat('#a9683a', .5)) for a in (math.radians(b) for b in (-165, -15, 90))]


def compass():
    needle = [(0, .32), (.095, 0), (-.095, 0)]
    return [disc(.44, .16, gilt()), disc(.36, .17, mat('#fff6dc', .4), (0, -.02, 0)), hoop(.09, .04, gilt(), (0, 0, .54)), cut(needle, .06, shiny('#ff3f46'), (0, -.12, 0), 0, centre=(0, .08), rot=(0, 28, 0)), cut(needle, .06, shiny('#3f74e0'), (0, -.12, 0), 0, centre=(0, .08), rot=(0, 208, 0)), ball((0, -.17, 0), .06, gilt())] + [ball((math.sin(a) * .3, -.11, math.cos(a) * .3), .032, mat('#7a6a8a')) for a in (i / 4 * TAU for i in range(4))]


def coin_pouch():
    hide = cloth('#c4783c')
    parts = [melt([ball((0, 0, -.16), (.43, .37, .36), hide), lathe((0, 0, .1), [(.32, -.1), (.16, .1)], hide)], hide, .03, 6), drape([(.15, .18), (.2, .28), (.31, .42)], cloth('#d88c4c'), folds=7, fold=0, squash=.9, thick=.05), hoop(.17, .055, gilt(), (0, 0, .2), (0, 0, 0))]
    return parts + put(coin(size=.27), (.02, -.4, -.16)) + put(coin(size=.2), (.42, -.2, -.42), (-60, 0, 20)) + put(coin(size=.2), (-.42, -.24, -.42), (-60, 0, -20))


def shown_gem(color, outline):
    return [cut(outline, .24, gemstuff(color, .14), table=.52, bevel=.014), spark('#ffffff', (.24, -.27, .3), .16)]


def hung_crystal(color, metal, touch):
    return [cut(CRYSTAL, .19, gemstuff(color, .16), table=.42), lathe((0, 0, .5), [(.14, -.08), (.09, .06)], metal), hoop(.09, .035, metal, (0, 0, .65)), touch]


# --- Symbols -------------------------------------------------------------------------------------------------

def big_heart(color='#ff3448'):
    return [puff(HEART, .3, shiny(color, .1), centre=(0, .02), full=.62), ball((-.2, -.21, .2), (.095, .04, .06), shiny('#ffffff', .7), (0, -40, 0)), ball((-.32, -.14, .07), (.035, .02, .04), shiny('#ffffff', .7))]


def big_drop(color):
    return [puff(DROP, .3, shiny(color, .1), centre=(0, -.14), full=.62), ball((-.15, -.26, -.1), (.055, .04, .13), shiny('#ffffff', .8), (0, 20, 0)), ball((-.1, -.27, -.31), (.04, .03, .045), shiny('#ffffff', .8))]


def two_tone(outline, color, light, core=.64):
    """A thick symbol with a lighter raised middle."""
    return [slab((0, 0, 0), outline, .24, shiny(color, .1), bevel=.05), slab((0, -.1, 0), sized(outline, core), .1, shiny(light, .2), bevel=.025)]


def winged_boot(color='#1fc2b4', light='#bff6ee', trim=GOLD):
    hide = shiny(color, .06)
    parts = [melt([limb((0, 0, .36), (0, 0, -.14), .19, .17, hide), limb((0, 0, -.2), (.28, 0, -.27), .18, .16, hide), ball((.36, 0, -.3), (.17, .17, .13), hide)], hide, .024, 4), lathe((.15, 0, -.45), [(.36, -.05), (.36, .05)], mat('#8a6478', .6), squash=(1, .5)), lathe((0, 0, .4), [(.215, -.065), (.225, .06), (.18, .07)], gilt(trim)), hoop(.19, .04, gilt(trim), (0, 0, -.04), (0, 0, 0)), ball((-.12, -.26, .05), .08, gilt(trim))]
    return parts + put(swept_wing('#ffffff', light, 3, True), (-.08, -.18, .12), size=.72)


SWOOSH = curve([(0, -.1), (-.04, .06), (.3, .3), (1, .56), (1, .56), (.8, .16), (.4, -.1)])


def swept_wing(color='#ffffff', shade='#c4daff', count=4, flip=False):
    """Long feathers stacked under one another, swept to the right and up."""
    parts = []
    for i in range(count):
        plume = sized(SWOOSH, 1 - i * .17, (.02 * i, -.19 * i), 14 - i * 9)
        parts.append(puff(mirrored(plume) if flip else plume, .1, mat(shade if i % 2 else color, .45), (0, -.035 * i, 0), centre=((-1 if flip else 1) * .4 * (1 - i * .17), .1 - .19 * i), full=.5))
    return parts


def wing(color='#ffffff', shade='#c4daff', trim=GOLD):
    return swept_wing(color, shade, 5) + [ball((.0, -.12, -.12), (.13, .1, .13), gilt(trim))]


def feather(color='#ffffff', shade='#bcd2f6', quill=GOLD):
    vane = curve([(0, .6), (0, .6), (.16, .42), (.24, .1), (.2, -.2), (.03, -.36), (.03, -.36), (-.15, -.24), (-.22, .02), (-.17, .36)])
    half = [(min(0.0, x), z) for x, z in vane]
    nick = [(.0, .02), (.1, .07), (.1, .01)]
    return [puff(vane, .08, mat(color, .5), full=.7), puff(half, .09, mat(shade, .5), (0, -.004, 0), centre=(-.07, .05), full=.7), tube([(.02, -.1, .5), (0, -.11, 0), (-.03, -.05, -.36), (-.08, 0, -.62)], .036, gilt(quill), [.3, .8, 1, 1.2])] + [slab((s * .13, -.05, z), nick if s > 0 else mirrored(nick), .08, mat('#8fa9dc', .6), bevel=.004) for s, z in ((1, -.08), (-1, .1), (1, .18))]


def target(color='#ff4438', light='#fff6ea'):
    return [disc(r, .12 + i * .05, mat(c, .4)) for i, (r, c) in enumerate(((.5, color), (.385, light), (.265, color), (.135, '#ffd24a')))]


def bust(shirt, hair, at, size=1.0, helmet=None):
    parts = [lathe((0, 0, 0), [(.4, -.58), (.42, -.5), (.41, -.36), (.33, -.23), (.16, -.14), (0, -.13)], mat(shirt, .5), squash=(1, .62)), box((0, -.25, -.44), (.09, .05, .24), gilt(), (-6, 0, 0), bevel=.02), ball((0, -.02, .1), (.27, .25, .28), mat('#ffcf9f', .5)), ball((0, .05, .19), (.3, .27, .25), mat(hair, .5)), limb((-.14, -.18, .28), (.16, -.18, .29), .09, .075, mat(hair, .5)), hoop(.15, .055, gilt(), (0, -.01, -.17), (10, 0, 0))]
    parts += [ball((s * .1, -.262, .08), (.034, .02, .05), mat('#3a2a30', .3)) for s in (-1, 1)]
    if helmet:
        parts += [lathe((0, 0, .15), [(.33, 0), (.33, .1), (.23, .26), (0, .33)], steel(helmet)), lathe((0, 0, .17), [(.35, -.04), (.35, .04)], gilt()), ball((0, -.03, .5), (.065, .2, .1), mat(shirt, .6))]
    return put(parts, at, size=size)


def arch(inside, bars=None):
    """A stone doorway about 1.2 wide."""
    stone, light = mat('#93a3c8', .65), mat('#bccae4', .65)
    door = [(-.33, -.5), (-.33, .1)] + [(math.cos(math.radians(a)) * .33, .1 + math.sin(math.radians(a)) * .33) for a in range(170, 9, -10)] + [(.33, .1), (.33, -.5)]
    parts = [puff(door, .05, inside, (0, .1, 0), centre=(0, -.1), full=.2), box((0, -.06, -.58), (1.24, .56, .11), light, bevel=.045), box((0, -.34, -.67), (1.0, .4, .1), stone, bevel=.04)]
    for i, a in enumerate(range(-6, 187, 32)):
        parts.append(box((math.cos(math.radians(a)) * .43, 0, .1 + math.sin(math.radians(a)) * .43), (.235, .34, .215), stone if i % 2 else light, (0, -a, 0), bevel=.045))
    parts += [box((s * .44, 0, z), (.25 if i % 2 else .22, .35 if i % 2 else .33, .19), light if i % 2 else stone, bevel=.045) for s in (-1, 1) for i, z in enumerate((-.08, -.26, -.44))]
    if bars:
        parts += [limb((x, 0, -.52), (x, 0, .1 + math.sqrt(.33 ** 2 - x ** 2)), .038, .038, gilt(bars)) for x in (-.2, 0, .2)] + [limb((-.33, -.01, z), (.33, -.01, z), .034, .034, gilt(bars)) for z in (-.24, .06)]
    return parts


def wall_torch(at):
    return put([limb((0, 0, -.3), (0, 0, 0), .065, .075, mat(WOOD)), lathe((0, 0, .02), [(.11, -.06), (.15, .06)], gilt()), flame(.62, (0, -.04, .3))], at, size=.56)


def tent():
    red, cream = mat('#f2563f', .75), mat('#fff3da', .75)
    spots = [math.radians(i * 45 - 112.5) for i in range(9)]
    parts = [ball((0, 0, -.38), (.5, .46, .34), mat('#8a4a60', .8)), lathe((0, 0, -.5), [(.84, -.06), (.82, .05), (0, .06)], mat('#8fdc62', .8), squash=(1, .85))]
    for i in range(1, 8):
        low, high = spots[i], spots[i + 1]
        mesh = bpy.data.meshes.new('panel')
        mesh.from_pydata([(math.cos(a) * r, math.sin(a) * r, z) for a, r, z in ((low, .7, -.44), (high, .7, -.44), (high, .34, .1), (high, .05, .46), (low, .05, .46), (low, .34, .1))], [], [(0, 1, 2, 5), (5, 2, 3, 4)])
        panel = _object('panel', mesh, red if i % 2 else cream, False)
        panel.modifiers.new('thick', 'SOLIDIFY').thickness = .05
        parts.append(panel)
    door = curve([(0, .5), (0, .5), (.15, 0), (.42, -.44), (.42, -.44), (.24, -.44), (.09, -.1)])
    parts += [puff(door if s > 0 else mirrored(door), .06, red, (0, -.46, -.02), centre=(s * .16, -.08), rot=(-24, 0, 0)) for s in (-1, 1)]
    parts += [tube([(math.cos(a) * r, math.sin(a) * r, z) for r, z in ((.72, -.44), (.36, .1), (.06, .46))], .024, gilt()) for a in spots[:8]]
    return parts + [ball((0, 0, .47), .09, gilt()), limb((0, 0, .45), (0, 0, .86), .036, .032, mat(WOOD)), slab((.23, 0, .72), [(-.21, .15), (.27, .11), (.15, 0), (.27, -.12), (-.21, -.13)], .05, mat('#2f7fff', .6), bevel=.015), ball((0, 0, .9), .055, gilt())]


def campfire():
    parts = flame(1.0, (0, -.08, .2), depth=.26)
    for turn in (15, 75, 135):
        x, y = math.cos(math.radians(turn)) * .46, math.sin(math.radians(turn)) * .46
        parts += [limb((-x, -y, -.36), (x * .9, y * .9, -.2), .09, .09, mat('#a9683a', .7)), limb((-x, -y, -.36), (-x * 1.06, -y * 1.06, -.367), .068, .068, mat('#ffd9a0', .7))]
    return parts + [ball((math.cos(a) * .56, math.sin(a) * .5, -.42), (.14, .13, .11), mat('#bccae0' if i % 2 else '#98a6c0', .7)) for i, a in enumerate(j / 10 * TAU for j in range(10))]


def backpack():
    body, flap, dark = mat('#d07a3a', .65), mat('#e8964a', .6), mat('#8a4a2a', .65)
    lid = curve([(-.36, .14), (-.36, .14), (0, .2), (.36, .14), (.36, .14), (.33, -.14), (.18, -.25), (0, -.29), (-.18, -.25), (-.33, -.14)])
    parts = [box((0, 0, -.12), (.78, .42, .78), body, bevel=.17, taper=(.86, .9)), puff(lid, .13, flap, (0, -.17, .16), full=.35), box((0, -.25, -.28), (.46, .17, .32), flap, bevel=.07), box((0, -.34, -.16), (.49, .05, .09), dark, bevel=.03), limb((-.36, .02, .4), (.36, .02, .4), .14, .14, mat('#4fae6a', .75))]
    for x in (-.2, .2):
        parts += [box((x, -.29, .06), (.1, .07, .34), dark, bevel=.025), box((x, -.33, -.06), (.16, .06, .14), gilt(), bevel=.03), lathe((x, .02, .4), [(.155, -.04), (.155, .04)], dark, (0, 90, 0))]
    return parts + [box((s * .42, -.02, -.24), (.15, .26, .34), flap, bevel=.06) for s in (-1, 1)] + [ball((s * .48, .02, .4), (.03, .09, .09), mat('#bff0c0', .7)) for s in (-1, 1)]


def folded_map():
    red, land = mat('#e5344a', .5), mat('#74c95a', .7)

    def dash(x, z, turn):
        return box((x, -.02, z), (.075, .04, .05), red, (0, turn, 0), bevel=.01)
    left = [puff(curve([(-.12, .27), (.1, .3), (.18, .1), (.05, -.02), (-.12, .06)]), .03, land, (0, -.015, 0), centre=(.02, .15)), cut([(0, .13), (.11, -.09), (-.11, -.09)], .05, mat('#3f9a4a', .6), (-.0, -.05, .14), 0), dash(-.06, -.24, 20), dash(.1, -.18, -10)]
    middle = [tube([(-.05, -.03, .38), (.08, -.03, .2), (-.08, -.03, .02), (.06, -.03, -.18), (0, -.03, -.38)], .055, mat('#3f9aff', .5)), dash(-.1, -.1, 30), dash(.12, -.02, -20)]
    right = [puff(curve([(-.16, -.05), (.1, 0), (.16, -.2), (.02, -.32), (-.16, -.26)]), .03, land, (0, -.015, 0), centre=(0, -.18))] + [box((0, -.045, .14), (.32, .06, .1), red, (0, r, 0), bevel=.025) for r in (45, -45)]
    return [put([box((0, 0, 0), (.375, .035, .78), mat(paper, .8), bevel=.012)] + marks, (x, 0, 0), (0, 0, turn)) for x, turn, paper, marks in ((-.36, 16, '#fff0c8', left), (0, -16, '#ffe0a0', middle), (.36, 16, '#fff0c8', right))]


def padlock():
    return [box((0, 0, -.17), (.72, .32, .58), steel('#8fa6d0'), bevel=.1), tube([(-.22, 0, 0), (-.22, 0, .3), (-.18, 0, .5), (0, 0, .56), (.18, 0, .5), (.22, 0, .3), (.22, 0, 0)], .08, steel('#dbe8f8')), disc(.21, .06, gilt(), (0, -.16, -.16)), ball((0, -.19, -.12), (.068, .03, .068), mat(INK)), slab((0, -.19, -.22), [(-.04, .08), (.04, .08), (.07, -.08), (-.07, -.08)], .05, mat(INK), bevel=.005)] + [ball((s * .28, -.15, z), .038, gilt()) for s in (-1, 1) for z in (.04, -.38)]


def anvil():
    side = [(-.62, .28), (-.5, .34), (.5, .34), (.5, .1), (.24, .02), (.16, -.14), (.3, -.28), (.36, -.4), (-.36, -.4), (-.3, -.28), (-.16, -.14), (-.22, .02), (-.36, .1)]
    return [slab((0, 0, 0), side, .36, steel('#8d9dc0'), bevel=.045), box((0, 0, .335), (.94, .39, .07), steel('#dbe8f8'), bevel=.025), box((0, 0, -.42), (.86, .46, .11), steel('#7585aa'), bevel=.04)]


def letter_z(size, at, color):
    return put(slab((0, 0, 0), [(-.4, .5), (.4, .5), (.4, .25), (-.02, -.25), (.4, -.25), (.4, -.5), (-.4, -.5), (-.4, -.25), (.02, .25), (-.4, .25)], .24, shiny(color, .1), bevel=.05), at, (0, 8, 0), size)


def dazed():
    hoops = [hoop(r, .055, shiny(c, .1), (0, 0, -.12), (16, 0, 0)) for r, c in ((.42, '#ff9a1f'), (.24, '#ffc23a'))]
    return hoops + [cut(star(5, r, r * .48), r * .4, gilt(), at, 0) for at, r in (((-.4, -.2, .1), .25), ((.4, -.2, .16), .23), ((0, -.42, -.24), .26), ((.03, .3, .36), .21))]


def wind(color='#5fc0ff', light='#c8ecff'):
    lines = [([(-.5, .1), (-.1, .16), (.25, .2), (.42, .36), (.3, .53), (.12, .48), (.12, .34)], color), ([(-.56, -.08), (0, -.05), (.4, -.04), (.58, .08), (.55, .22)], light), ([(-.42, -.26), (0, -.24), (.24, -.26), (.36, -.4), (.24, -.53), (.1, -.46)], color)]
    return [tube([(x, -.03 * i, z) for x, z in points], .09, shiny(paint, .1), [.15] + [1] * (len(points) - 2) + [.35]) for i, (points, paint) in enumerate(lines)]


def cyclone(color='#5fb8ff', light='#e4f4ff'):
    parts = [put(hoop(r, .085 - i * .008, shiny(light if i % 2 else color, .1), rot=(0, 0, 0)), (.05 * (-1) ** i, 0, z), (0, -8, 0)) for i, (z, r) in enumerate(((.44, .46), (.22, .36), (.02, .27), (-.16, .19), (-.32, .12)))]
    return parts + [tube([(0, 0, -.38), (.05, 0, -.46), (-.02, 0, -.56)], .055, shiny(color, .1), [1, .8, .1])]


def sunny(color=GOLD, rays='#ff9a1f'):
    return [spike(.22 if i % 2 else .16, shiny(rays if i % 2 else color, .15), (math.sin(math.radians(a)) * .4, 0, math.cos(math.radians(a)) * .4), a, .45, .42) for i, a in enumerate(range(0, 360, 22))][:16] + [ball((0, 0, 0), (.33, .24, .33), shiny(color, .2))]


def spiral(color, light, count=4):
    parts = [ball((0, -.02, 0), .13, shiny(light, .5))]
    for i in range(count):
        points = [(math.cos(t * .42 + i / count * TAU) * (.1 + t * .046), 0, math.sin(t * .42 + i / count * TAU) * (.1 + t * .046)) for t in range(10)]
        parts.append(tube(points, .115, shiny(light if i % 2 else color, .12), [.6 + .6 * math.sin(t / 9 * math.pi) if t < 9 else .05 for t in range(10)]))
    return parts


def paw(color='#ffab2e'):
    pad = curve([(0, .1), (.2, .04), (.34, -.18), (.3, -.4), (.12, -.4), (0, -.35), (-.12, -.4), (-.3, -.4), (-.34, -.18), (-.2, .04)])
    parts = [puff(pad, .17, shiny(color, .08), centre=(0, -.18))]
    for x, z, turn in ((-.41, .1, -24), (-.16, .32, -8), (.16, .32, 8), (.41, .1, 24)):
        parts += [puff(ring(20, .13, squash=1.35), .14, shiny(color, .08), (x, 0, z), rot=(0, turn, 0)), spike(.27, mat('#fff0cc', .35), (x + math.sin(math.radians(turn)) * .2, 0, z + .21), turn)]
    return parts


def banner():
    red = mat('#e0343e', .7)
    flag = [(-.38, .5), (.38, .5), (.38, -.4), (.2, -.32), (0, -.56), (-.2, -.32), (-.38, -.4)]
    return [limb((-.48, 0, .5), (.48, 0, .5), .055, .055, mat(WOOD)), slab((0, 0, 0), flag, .09, red, bevel=.025), skull(.6, '#fff4dc', at=(0, -.08, .07))] + [box((s * .33, -.05, .06), (.05, .03, .84), gilt(), bevel=.01) for s in (-1, 1)] + [ball((s * .5, 0, .5), .085, gilt()) for s in (-1, 1)]


def crossed_swords():
    return [put(sword('steel', width=.15, thick=.07), (-s * .3, -.08 * s, -.27), (0, s * 40, 0)) for s in (1, -1)]
