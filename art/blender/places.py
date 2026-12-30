"""The places of Threadbound: Town buildings, the land of each Area, and the battle grounds.

One unit is 32 px on the street, so a person (2 units) and a building share one scale.
Buildings stand on z=0 around the origin with their door towards the camera (-Y).
Colours that change with the Area come from THEMES; shapes are the same everywhere,
so a player who knows one Town knows them all.
"""
import random

from kit import *
import gear

GOLD, STEEL, WOOD, DARKWOOD = '#ffc53d', '#c9d6e6', '#b0703c', '#7d4a2a'
CREAM, INKY, WARM = '#fff3d6', '#4a3040', '#ffd66b'

THEMES = {
    1: dict(roof='#e8513f', wall='#f7e2b8', stone='#c3cad6', cloth='#3b93ea', trim='#ffc53d', leaf='#5cb83f', glow='#6fd6ff', grass=('#8bcf4e', '#74bd42'), path=('#f0cf94', '#c99a5e'), rock='#b9c1cc'),
    2: dict(roof='#249a94', wall='#f8d79c', stone='#d3b49c', cloth='#f0922e', trim='#ffd257', leaf='#f08a2c', glow='#ffb347', grass=('#d9bb52', '#c9a344'), path=('#f3d3a0', '#c28a58'), rock='#cbb0a0'),
    3: dict(roof='#2f7fe0', wall='#f6eeda', stone='#cdd6e2', cloth='#ef5a4c', trim='#ffc53d', leaf='#3f9f6a', glow='#9fe4ff', grass=('#a3d873', '#88c763'), path=('#e6d2a4', '#b59a6c'), rock='#c2ccd8'),
    4: dict(roof='#8f66dd', wall='#eef0ea', stone='#a9cdd0', cloth='#ff7f9f', trim='#ffd66b', leaf='#22b39b', glow='#7ff5e0', grass=('#5fcfae', '#49bb9f'), path=('#ecd9b4', '#b99b86'), rock='#9ec6cc'),
}

_dice = random.Random(3)


def between(low, high):
    return low + (high - low) * _dice.random()


def tint(color, amount):
    """Lighter (towards warm white) or darker (towards violet) by amount -1..1."""
    parts = [int(color[i:i + 2], 16) for i in (1, 3, 5)]
    goal = (255, 250, 232) if amount > 0 else (52, 24, 70)
    return '#' + ''.join(f'{round(part + (to - part) * abs(amount)):02x}' for part, to in zip(parts, goal))


def moved(parts, at=(0, 0, 0), rot=(0, 0, 0), size=1.0):
    """As in kit, without waiting for Blender each time: a street has thousands of parts."""
    x, y, z = (Matrix.Rotation(math.radians(angle), 4, axis) for angle, axis in zip(rot, 'XYZ'))
    place = Matrix.Translation(at) @ z @ y @ x @ Matrix.Scale(size, 4)
    for part in parts:
        part.matrix_basis = place @ part.matrix_basis
    return parts


def cloth(color):
    return mat(color, 0.75)


# --- Parts of buildings ------------------------------------------------------------------------

def roof(at, width, depth, height, color, over=0.32, rows=4, tile=0.46, thick=0.13):
    """A pitched roof of rounded shingles. The ridge runs along X, and the eaves swing out."""
    x0, y0, z0 = at
    parts = []
    run = depth / 2 + over
    curve = lambda t: (t ** 0.86) * run  # 0 at the ridge, 1 at the eave
    drop = lambda t: height * (1 - t) ** 1.18
    for side in (-1, 1):
        for row in range(rows):
            t1, t2 = row / rows, (row + 1.12) / rows
            y1, y2, z1, z2 = curve(t1), curve(min(t2, 1.03)), drop(t1), drop(min(t2, 1))
            slope = math.degrees(math.atan2(z1 - z2, y2 - y1))
            long = math.hypot(z1 - z2, y2 - y1)
            count = max(3, round((width + over * 2) / tile))
            wide = (width + over * 2) / count
            for i in range(count):
                shift = 0.5 * wide if row % 2 else 0
                x = -(width / 2 + over) + wide * (i + .5) + shift
                w = wide
                if row % 2 and i == count - 1:
                    x, w = x - wide * .25 - 0.0, wide * .5
                parts.append(box((x0 + x, y0 + side * (y1 + y2) / 2, z0 + (z1 + z2) / 2 + thick * .3 * (rows - row) * .0 + .05), (w * .97, long * 1.02, thick), mat(tint(color, _dice.choice((0, .07, -.06, .03))), .5), (side * -slope if side > 0 else slope, 0, 0), bevel=.05))
            if row % 2:
                parts.append(box((x0 - (width / 2 + over) + wide * .25, y0 + side * (y1 + y2) / 2, z0 + (z1 + z2) / 2 + .05), (wide * .48, long * 1.02, thick), mat(color, .5), (side * -slope if side > 0 else slope, 0, 0), bevel=.05))
    parts.append(limb((x0 - width / 2 - over - .04, y0, z0 + height + .06), (x0 + width / 2 + over + .04, y0, z0 + height + .06), .13, .13, mat(tint(color, -.18), .5)))
    return parts


def gable(at, width, depth, height, color, thick=.14):
    """The triangular wall under a roof, its flat sides left and right."""
    x, y, z = at
    points = [(-depth / 2, 0), (depth / 2, 0), (depth * .3, height * .36), (0, height * .93), (-depth * .3, height * .36)]
    return [slab((x + side * (width / 2 - thick / 2), y, z), points, thick, mat(color, .7), (0, 0, 90), bevel=.02) for side in (-1, 1)]


def house(width, depth, tall, theme, high=1.5, over=.34, timber=True, base=True, rows=4):
    """Plaster walls on a stone foot under a big shingle roof."""
    wall, stone = theme['wall'], theme['stone']
    parts = [box((0, 0, tall / 2), (width, depth, tall), mat(wall, .75), bevel=.07)]
    if base:
        parts += [box((0, 0, .16), (width + .16, depth + .16, .32), mat(tint(stone, -.08), .7), bevel=.09)]
    if timber:
        for x in (-1, 1):
            for y in (-1, 1):
                parts.append(box((x * (width / 2 - .02), y * (depth / 2 - .02), tall / 2 + .1), (.22, .22, tall), mat(DARKWOOD, .65), bevel=.05))
        for y in (-1, 1):
            parts.append(box((0, y * depth / 2, tall - .08), (width + .1, .18, .2), mat(DARKWOOD, .65), bevel=.05))
    parts += gable((0, 0, tall - .05), width, depth, high, tint(wall, -.05))
    parts += roof((0, 0, tall - .06), width, depth, high, theme['roof'], over, rows)
    return parts


def window(at, width=.5, height=.6, rot=0, frame=DARKWOOD):
    x, y, z = at
    parts = [box((0, 0, 0), (width + .16, .12, height + .16), mat(frame, .6), bevel=.04), box((0, -.04, 0), (width, .1, height), mat(WARM, .3, 0, 1.15), bevel=.03),
             box((0, -.09, 0), (.055, .05, height), mat(frame, .6), bevel=.02), box((0, -.09, .02), (width, .05, .055), mat(frame, .6), bevel=.02), box((0, -.06, -height / 2 - .1), (width + .26, .22, .1), mat(tint(frame, .1), .6), bevel=.04)]
    return moved(parts, at, (0, 0, rot))


def arch_points(width, height, steps=14):
    """An upright door shape: straight sides, a half round top."""
    r = width / 2
    points = [(-r, 0), (r, 0)]
    return points + [(r * math.cos(i / steps * math.pi), height - r + r * math.sin(i / steps * math.pi)) for i in range(steps + 1)]


def door(at, width=.8, height=1.3, color=WOOD, frame=None):
    x, y, z = at
    parts = [slab((x, y, z), arch_points(width + .24, height + .12), .16, mat(frame or DARKWOOD, .6), bevel=.04), slab((x, y - .07, z), arch_points(width, height), .12, mat(color, .6), bevel=.02)]
    for i in (-1, 0, 1):
        parts.append(box((x + i * width * .27, y - .14, z + height * .4), (width * .22, .04, height * .74), mat(tint(color, .1), .6), bevel=.018))
    parts.append(ball((x + width * .3, y - .19, z + height * .42), .055, gear.gilt()))
    return parts


def stones(outline_at, count, size, color):
    return [ball((x, y, size * .3), (size * between(.8, 1.2), size * between(.7, 1), size * between(.55, .85)), mat(tint(color, between(-.12, .12)), .75), (0, 0, between(0, 180))) for x, y in outline_at[:count]]


def lantern(at, color=WARM, size=1.0, frame='#6b4a3a'):
    x, y, z = at
    s = size
    return [lathe((x, y, z), [(.05 * s, 0), (.13 * s, .05 * s), (.15 * s, .17 * s), (.12 * s, .29 * s), (.05 * s, .33 * s)], mat(color, .2, 0, 1.6)), lathe((x, y, z), [(.15 * s, .3 * s), (.13 * s, .37 * s), (.03 * s, .46 * s)], mat(frame, .5)), lathe((x, y, z), [(.1 * s, -.05 * s), (.12 * s, .02 * s)], mat(frame, .5))]


def sack(at, color='#d9a765', size=1.0):
    x, y, z = at
    return [lathe((x, y, z), [(.16 * size, 0), (.27 * size, .08 * size), (.28 * size, .25 * size), (.13 * size, .44 * size), (.09 * size, .48 * size), (.17 * size, .58 * size)], cloth(color)), lathe((x, y, z + .45 * size), [(.12 * size, -.02), (.12 * size, .04)], cloth('#e5483c'))]


def barrel(at, size=1.0, color=WOOD):
    x, y, z = at
    s = size
    return [lathe((x, y, z), [(.24 * s, 0), (.32 * s, .3 * s), (.24 * s, .62 * s)], mat(color, .6)), lathe((x, y, z), [(.2 * s, .6 * s), (.2 * s, .64 * s)], mat(tint(color, .25), .6))] + [lathe((x, y, z + h * s), [(.3 * s, -.035 * s), (.32 * s, 0), (.3 * s, .035 * s)], gear.steel('#9aa7b8')) for h in (.12, .5)]


def crate(at, size=.55, rot=0, color=WOOD):
    x, y, z = at
    s = size
    parts = [box((x, y, z + s / 2), (s, s, s), mat(tint(color, .12), .65), (0, 0, rot), bevel=.03)]
    for h in (.08, .92):
        parts.append(box((x, y, z + s * h), (s * 1.1, s * 1.1, s * .17), mat(tint(color, -.12), .65), (0, 0, rot), bevel=.025))
    return parts


def coin(at, size=.3, rot=(90, 0, 0)):
    return moved([lathe((0, 0, 0), [(size * .86, -size * .13), (size, -size * .07), (size, size * .07), (size * .86, size * .13)], gear.gilt()), lathe((0, 0, 0), [(size * .7, size * .1), (size * .66, size * .2)], gear.gilt('#ffdc72')), box((0, 0, size * .2), (size * .24, size * .7, size * .12), gear.gilt('#ef9f1e'), bevel=.03)], at, rot)


def coins(at, tall=4, size=.2):
    x, y, z = at
    return [lathe((x + between(-.02, .02), y + between(-.02, .02), z + i * size * .34), [(size * .94, 0), (size, size * .08), (size, size * .24), (size * .94, size * .32)], gear.gilt(('#ffc53d', '#ffd257')[i % 2])) for i in range(tall)]


def potion(at, color, size=1.0, cork=WOOD):
    x, y, z = at
    s = size
    return [lathe((x, y, z), [(.05 * s, 0), (.17 * s, .03 * s), (.21 * s, .15 * s), (.17 * s, .28 * s), (.075 * s, .35 * s), (.07 * s, .45 * s), (.1 * s, .47 * s), (.1 * s, .51 * s)], mat(color, .12, 0, .35)), lathe((x, y, z), [(.065 * s, .48 * s), (.075 * s, .6 * s)], mat(cork, .7)), ball((x - .08 * s, y - .16 * s, z + .2 * s), (.03 * s, .02 * s, .06 * s), mat('#ffffff', .1, 0, 1))]


def dormer(at, t, size=1.0):
    """A little lit window with its own roof, looking out of a big one."""
    parts = [box((0, .3, .32), (.92, .9, .9), mat(t['wall'], .75), bevel=.05)] + window((0, -.17, .36), .42, .46)
    for side in (-1, 1):
        parts.append(box((side * .32, .2, .92), (.82, 1.2, .13), mat(tint(t['roof'], .05), .5), (0, side * 38, 0), bevel=.05))
    parts.append(limb((0, -.42, 1.17), (0, .75, 1.17), .09, .09, mat(tint(t['roof'], -.18), .5)))
    return moved(parts, at, (0, 0, 0), size)


def star_points(outer, inner, tips=5):
    return [((outer if i % 2 == 0 else inner) * math.sin(i / (tips * 2) * TAU), (outer if i % 2 == 0 else inner) * math.cos(i / (tips * 2) * TAU)) for i in range(tips * 2)]


def star(at, size=.3, thick=.12, color=GOLD, rot=(0, 0, 0)):
    return slab(at, star_points(size, size * .52), thick, gear.gilt(color), rot, bevel=.035)


def awning(at, width, out, drop, first, second=CREAM, stripes=6):
    """A striped cloth roof over a counter, with a scalloped edge."""
    x, y, z = at
    parts = []
    wide = width / stripes
    long, slope = math.hypot(out, drop), math.degrees(math.atan2(drop, out))
    for i in range(stripes):
        color = cloth(first if i % 2 == 0 else second)
        cx = x - width / 2 + wide * (i + .5)
        parts.append(box((cx, y - out / 2, z - drop / 2), (wide * 1.0, long, .11), color, (slope, 0, 0), bevel=.03))
        parts.append(slab((cx, y - out, z - drop + .02), [(-wide / 2, 0), (wide / 2, 0), (wide / 2, -.16), (wide * .3, -.27), (0, -.31), (-wide * .3, -.27), (-wide / 2, -.16)], .09, color, bevel=.025))
    return parts


def chimney(at, tall=1.1, color='#c3cad6'):
    x, y, z = at
    return [box((x, y, z + tall / 2), (.5, .5, tall), mat(color, .75), bevel=.06), box((x, y, z + tall), (.64, .64, .2), mat(tint(color, -.15), .7), bevel=.06), box((x, y, z + tall + .08), (.36, .36, .1), mat('#5a4450', .8), bevel=.03)] + [box((x + dx, y - .24, z + h), (.24, .08, .14), mat(tint(color, a), .75), bevel=.03) for dx, h, a in ((-.1, .3, -.14), (.1, .55, .16), (-.08, .8, .1))]


def bush(at, size=.5, color='#5cb83f', flowers=None):
    x, y, z = at
    s = size
    parts = [ball((x + dx * s, y + dy * s, z + dz * s), r * s, mat(tint(color, t), .75)) for dx, dy, dz, r, t in ((-.55, 0, .35, .55, .02), (.55, .05, .32, .52, -.08), (0, .1, .62, .68, .1), (.1, -.35, .3, .5, 0), (-.25, -.25, .55, .42, .16))]
    if flowers:
        for _ in range(7):
            a, h = between(-1.2, 1.2), between(.35, 1.1)
            parts.append(ball((x + math.sin(a) * .78 * s, y - .62 * s * math.cos(a), z + h * s), .1 * s + .02, mat(flowers, .5)))
    return parts


# --- The buildings -------------------------------------------------------------------------------

def bank(t):
    """A stone treasury: round vault door, gold coin over it, money spilling out."""
    s = t['stone']
    parts = [box((0, 0, .14), (3.7, 2.7, .28), mat(tint(s, -.12), .7), bevel=.1), box((0, 0, 1.3), (3.2, 2.2, 2.3), mat(s, .65), bevel=.12)]
    for x in (-1.42, 1.42):
        for y in (-1.02, 1.02):
            parts += [lathe((x, y, .26), [(.32, 0), (.32, .16), (.23, .24), (.21, 1.8), (.3, 1.92), (.32, 2.06)], mat(tint(s, .35), .6))]
    parts += [box((0, 0, 2.5), (3.6, 2.6, .3), mat(tint(s, .3), .6), bevel=.09)]
    parts += roof((0, 0, 2.6), 3.2, 2.2, 1.05, t['roof'], .32, 3, .5)
    parts += gable((0, 0, 2.6), 3.1, 2.3, 1.0, tint(s, .25))
    # The vault door
    parts += [lathe((0, -1.1, 1.22), [(.98, 0), (.98, .1), (.88, .18)], mat(tint(s, -.32), .6), (90, 0, 0)), lathe((0, -1.12, 1.22), [(.84, 0), (.84, .16), (.74, .26), (.5, .28)], gear.steel('#a9bdd6'), (90, 0, 0)), lathe((0, -1.12, 1.22), [(.42, .26), (.38, .36), (.12, .4)], gear.gilt(), (90, 0, 0))]
    for i in range(8):
        a = i / 8 * TAU
        parts.append(ball((math.cos(a) * .64, -1.4, 1.22 + math.sin(a) * .64), .07, gear.gilt('#ffd257')))
    for a in (30, 90, 150):
        c, n = math.cos(math.radians(a)) * .4, math.sin(math.radians(a)) * .4
        parts.append(limb((-c, -1.54, 1.22 - n), (c, -1.54, 1.22 + n), .05, .05, gear.steel('#eef5ff')))
    parts += coin((0, -1.5, 3.1), .56, (78, 0, 0))
    parts += coins((-1.25, -1.55, 0), 5, .22) + coins((-.95, -1.8, 0), 3, .22) + sack((1.28, -1.6, 0), '#d9a765', 1.15) + coins((.92, -1.85, 0), 2, .2)
    return parts


def quests(t):
    """A roofed notice board with pinned letters and a wax seal."""
    parts = []
    for x in (-1.35, 1.35):
        parts += [limb((x, 0, 0), (x, 0, 2.95), .17, .15, mat(DARKWOOD, .65)), lathe((x, 0, 0), [(.34, 0), (.32, .18), (.2, .26)], mat(t['stone'], .7))]
    for i in range(4):
        parts.append(box((0, .02, 1.12 + i * .4), (2.72, .16, .39), mat(tint(WOOD, (.12, .02, .16, .06)[i]), .65), bevel=.045))
    parts += [box((0, -.06, .86), (2.95, .24, .18), mat(DARKWOOD, .65), bevel=.05), box((0, -.06, 2.56), (2.95, .24, .18), mat(DARKWOOD, .65), bevel=.05)]
    parts += roof((0, 0, 2.72), 2.75, .95, .85, t['roof'], .3, 3, .46)
    paper = mat('#fff4d2', .8)
    for x, z, w, h, r in ((-.86, 1.78, .72, .92, 5), (.92, 1.72, .66, .8, -6), (.88, 1.12, .5, .34, 4)):
        parts.append(box((x, -.12, z), (w, .05, h), paper, (0, r, 0), bevel=.02))
        parts += [box((x + between(-.04, .02), -.155, z + h * .3 - i * .15), (w * (.68 if i else .5), .02, .045), mat('#b98d5c', .8), (0, r, 0), bevel=.008) for i in range(max(1, int(h / .22)))]
        parts.append(ball((x, -.17, z + h * .42), .06, mat('#e5483c', .4)))
    # The big one in the middle: a scroll with a seal
    parts += [box((.02, -.18, 1.68), (.86, .06, 1.14), mat('#ffe9b0', .8), bevel=.02), limb((-.46, -.2, 2.27), (.5, -.2, 2.27), .09, .09, mat('#f3d68e', .8)), limb((-.46, -.2, 1.1), (.5, -.2, 1.1), .09, .09, mat('#f3d68e', .8))]
    parts += [star((.02, -.24, 1.86), .3, .06, '#f0a52a')] + [box((.02, -.22, 1.45 - i * .13), (.56 - i * .12, .02, .05), mat('#b98d5c', .8), bevel=.008) for i in range(2)]
    parts.append(lathe((.32, -.2, 1.18), [(.15, 0), (.13, .08)], mat('#e5483c', .4), (90, 0, 0)))
    parts += crate((-1.75, -.35, 0), .5, 12) + bush((1.75, -.2, 0), .42, t['leaf'], '#ffffff')
    return parts


def shop(t):
    """A market house: striped awning, a counter of wares, a purse on the sign."""
    parts = moved(house(3.5, 2.0, 2.35, t, 1.35, .34), (0, .35, 0))
    parts += [box((0, -.66, 1.42), (2.9, .12, 1.15), mat('#6a4334', .8), bevel=.05), box((0, -.7, 1.42), (2.7, .1, .95), mat('#8a5a40', .8, 0, .15), bevel=.05)]
    for x in (-.9, 0, .9):
        parts += [box((x, -.78, 1.36), (.78, .1, .06), mat(WOOD, .6), bevel=.02)]
    for x, c in ((-1.05, '#ff5a6e'), (-.72, '#4fb4ff'), (-.1, '#7fdc4a'), (.22, '#c98aff'), (.78, '#ffb43d'), (1.1, '#4fe0c0')):
        parts += potion((x, -.86, 1.4), c, .78)
    parts += [box((0, -1.12, .45), (3.3, .7, .9), mat(WOOD, .65), bevel=.06), box((0, -1.14, .94), (3.6, .9, .16), mat(tint(WOOD, .28), .6), bevel=.06)]
    parts += [box((x, -1.49, .45), (.5, .06, .72), mat(tint(WOOD, a), .65), bevel=.03) for x, a in ((-1.3, .1), (-.78, -.04), (-.26, .12), (.26, 0), (.78, .14), (1.3, -.03))]
    # Wares on the counter
    for x, y, z, c in ((-1.3, -1.2, 1.1, '#ef4d3f'), (-1.08, -1.3, 1.1, '#ff6a4d'), (-1.2, -1.1, 1.28, '#e8413a'), (-.88, -1.18, 1.1, '#ef4d3f')):
        parts += [ball((x, y, z), .14, mat(c, .3))]
    parts += [ball((.1, -1.2, 1.12), (.17, .17, .15), mat('#7fcf45', .5)), ball((.4, -1.28, 1.12), (.17, .17, .15), mat('#8bdb4e', .5)), ball((.25, -1.15, 1.28), (.16, .16, .15), mat('#74c43e', .5))]
    parts += moved(gear.sword(length=.85), (1.15, -1.25, 1.12), (0, 78, 0), .95)
    parts += awning((0, -.55, 2.45), 3.7, 1.12, .62, t['cloth'], CREAM, 7)
    for x in (-1.72, 1.72):
        parts.append(limb((x, -1.5, 0), (x, -1.52, 1.9), .075, .07, mat(DARKWOOD, .6)))
    parts += dormer((.75, -.42, 2.72), t, .92) + window((-1.78, .35, 1.35), .62, .66, -90) + lantern((-1.72, -1.6, 1.32), WARM, .9)
    return parts


def smith(t):
    """A stone forge: a fire in the arch, an anvil and hammer in front, a smoking chimney."""
    s = t['stone']
    parts = [box((-.15, .3, 1.1), (3.1, 2.1, 2.2), mat(s, .75), bevel=.1), box((-.15, .3, .16), (3.3, 2.3, .32), mat(tint(s, -.2), .75), bevel=.09)]
    for x, z, w, a in ((-1.4, .7, .5, -.12), (-1.3, 1.6, .55, .2), (1.1, 1.75, .5, -.1), (1.15, .75, .45, .18), (-1.42, 1.15, .4, .1), (.95, 1.25, .5, .08)):
        parts.append(box((x, -.75, z), (w, .1, .28), mat(tint(s, a), .75), bevel=.05))
    parts += gable((-.15, .3, 2.1), 3.0, 2.1, 1.3, tint(s, .1)) + roof((-.15, .3, 2.1), 3.1, 2.1, 1.35, t['roof'], .32, 4)
    parts += chimney((.95, .75, 2.4), 1.85, s) + window((-1.72, .4, 1.2), .6, .6, -90) + dormer((-.75, -.5, 2.45), t, .82)
    parts += [slab((-.45, -.78, .1), arch_points(1.6, 1.75), .22, mat(tint(s, -.28), .7), bevel=.05), slab((-.45, -.86, .1), arch_points(1.2, 1.5), .16, mat('#7a3326', .8, 0, .5), bevel=.02)]
    flame = lambda r, h: [(0, -.05), (r * .8, .02), (r, h * .3), (r * .6, h * .62), (0, h), (-r * .7, h * .6), (-r, h * .3), (-r * .8, .02)]
    parts += [slab((-.45, -.98, .3), flame(.46, 1.15), .16, mat('#ff7a1f', .4, 0, 1.4), bevel=.05, round_off=1), slab((-.42, -1.08, .3), flame(.29, .76), .14, mat('#ffc93a', .4, 0, 1.8), bevel=.05, round_off=1)]
    parts += [limb((-.95, -1.02, .24), (.05, -1.02, .28), .1, .09, mat(DARKWOOD, .7)), limb((-.05, -1.12, .24), (-.85, -1.0, .32), .09, .1, mat(WOOD, .7))]
    # The anvil on its block
    iron = gear.steel('#7d93b2')
    parts += moved([lathe((0, 0, 0), [(.4, 0), (.37, .46)], mat(WOOD, .7)), box((0, 0, .56), (.55, .42, .2), iron, bevel=.05), box((0, 0, .74), (.32, .28, .26), iron, bevel=.05), box((.02, 0, .95), (.86, .42, .26), iron, bevel=.06), limb((-.3, 0, .97), (-.78, 0, 1.0), .15, .04, iron)], (1.1, -1.35, 0), (0, 0, -8), 1.05)
    parts += moved(gear.hammer(length=.72, size=1.0), (.72, -1.42, 1.2), (0, 72, 10), .9)
    parts += barrel((-1.7, -1.05, 0), 1.0) + moved(gear.sword(length=.9), (-1.72, -1.05, .95), (188, 14, 0), .8)
    return parts


def heal(t):
    """A round white pavilion with a red cross, herbs and a big healing flask."""
    white = cloth('#fffaf0')
    parts = [lathe((0, 0, 0), [(1.72, 0), (1.72, .2), (1.55, .28)], mat(tint(t['stone'], .1), .7)), lathe((0, 0, .2), [(1.42, 0), (1.42, 1.6), (1.36, 1.7)], white)]
    # Coloured panels of the wall and roof
    for i in range(12):
        a = (i + .5) / 12 * TAU
        color = cloth(t['cloth']) if i % 2 else white
        wedge = [(0, 0), (.52, 0), (.52, 0), (0, 0)]
        points = [(1.92, -.12), (1.95, .06), (1.35, .72), (.7, 1.42), (.16, 2.12), (0, 2.12)]
        mesh = bpy.data.meshes.new('panel')
        form = bmesh.new()
        half, steps = math.pi / 12 + .004, 5
        rows = [[form.verts.new((r * math.cos(a - half + half * 2 * k / steps), r * math.sin(a - half + half * 2 * k / steps), z + .05 * math.cos((k / steps - .5) * math.pi) * (r / 2))) for k in range(steps + 1)] for r, z in points if r > .01]
        for low, high in zip(rows, rows[1:]):
            for k in range(steps):
                form.faces.new((low[k], low[k + 1], high[k + 1], high[k]))
        form.to_mesh(mesh)
        form.free()
        import kit
        panel = kit._object('panel', mesh, color)
        panel.location = (0, 0, 1.9)
        thick = panel.modifiers.new('thick', 'SOLIDIFY')
        thick.thickness = .07
        parts.append(panel)
        parts.append(ball((1.9 * math.cos(a), 1.9 * math.sin(a), 1.76), (.47, .47, .16), color))
    parts += [lathe((0, 0, 3.95), [(.14, 0), (.17, .1), (.07, .2), (.06, .42)], gear.gilt()), ball((0, 0, 4.42), .13, gear.gilt())]
    # The way in
    parts += [slab((0, -1.4, .24), arch_points(1.1, 1.5), .14, mat('#c98f62', .8, 0, .25), bevel=.03), slab((-.4, -1.5, .24), [(-.28, 0), (.05, 0), (.18, .5), (.34, 1.42), (-.28, 1.42)], .1, cloth(t['cloth']), bevel=.04), slab((.4, -1.5, .24), [(.28, 0), (-.05, 0), (-.18, .5), (-.34, 1.42), (.28, 1.42)], .1, cloth(t['cloth']), bevel=.04)]
    # The cross on its shield
    tilt = -38
    parts += moved([lathe((0, 0, 0), [(.62, -.06), (.62, .06), (.56, .1)], gear.gilt()), lathe((0, 0, 0), [(.52, .08), (.5, .14)], mat('#ffffff', .4)), box((0, 0, .17), (.7, .23, .1), mat('#ea3b3b', .35, 0, .15), bevel=.05), box((0, 0, .17), (.23, .7, .1), mat('#ea3b3b', .35, 0, .15), bevel=.05)], (0, -1.62, 2.75), (90 + tilt * .55, 0, 0))
    parts += potion((1.42, -1.45, 0), '#ff5f86', 1.75) + bush((-1.5, -1.3, 0), .5, '#58bf4b', '#ffd9ec') + [ball((-1.0, -1.72, .1), .14, mat('#ffffff', .5))]
    return parts


def travel(t):
    """A signpost with arrows, a milestone and a packed bag."""
    parts = [limb((0, 0, 0), (0, 0, 3.75), .16, .12, mat(DARKWOOD, .65)), ball((0, 0, 3.85), .19, gear.gilt())]
    arrow = lambda w: [(-w * .5, -.24), (w * .42, -.24), (w * .62, 0), (w * .42, .24), (-w * .5, .24), (-w * .42, 0)]
    for z, w, flip, color, r in ((3.2, 1.7, 1, t['cloth'], 3), (2.52, 1.6, -1, '#ffc53d', -4), (1.86, 1.4, 1, t['roof'], 2)):
        points = [(x * flip, y) for x, y in arrow(w)][::flip]
        parts += [slab((.14 * flip, -.17, z), points, .16, mat(color, .55), (0, r, 0), bevel=.05), slab((.14 * flip, -.23, z), [(x * .84, y * .66) for x, y in points], .08, mat(tint(color, .28), .55), (0, r, 0), bevel=.03)]
        parts += [ball((.14 * flip + dx, -.29, z), .045, gear.steel('#8d7a70')) for dx in (-.4 * flip,)]
    parts += lantern((-.52, -.1, 2.72 - .9), t['glow'] if t['glow'] != '#6fd6ff' else WARM, 1.1) + [tube([(0, 0, 2.3), (-.3, -.05, 2.38), (-.52, -.1, 2.28)], .045, mat(DARKWOOD, .6))]
    parts += [box((.72, -.28, .38), (.62, .42, .76), mat(t['stone'], .75), (0, 4, -10), bevel=.16), star((.68, -.52, .46), .17, .05, '#8b95a8', (0, 0, -10))]
    # The bag
    parts += moved([box((0, 0, .36), (.72, .46, .68), mat('#b86b3a', .7), bevel=.18), box((0, -.12, .5), (.76, .4, .4), mat('#d2874a', .7), bevel=.16), box((0, -.33, .36), (.16, .08, .2), gear.gilt(), bevel=.03), limb((-.44, 0, .82), (.44, 0, .82), .15, .15, cloth(t['cloth']))], (-.68, -.5, 0), (0, 0, 14))
    parts += stones([(.2, -.35), (-.25, .3), (.28, .25), (-.1, -.32)], 4, .17, t['stone'])
    return parts


def games(t):
    """A striped show tent with dice and cards."""
    a, b = cloth(t['cloth']), cloth(CREAM)
    parts = []
    # Walls: striped drapes on eight sides, squashed deep
    n = 14
    for i in range(n):
        g = (i + .5) / n * TAU
        x, y = math.cos(g) * 1.62, math.sin(g) * 1.15
        parts.append(ball((x, y, .95), (.4, .3, .98), a if i % 2 else b, (0, 0, math.degrees(g) + 90)))
    parts.append(lathe((0, 0, 0), [(1.55, 0), (1.5, 1.9)], b, squash=(1, .72)))
    r = t['roof']
    parts += [lathe((0, 0, 1.7), [(1.95, 0), (1.98, .08), (1.35, .5), (.72, 1.05), (.22, 1.75), (.08, 1.9)], cloth(r), squash=(1, .74))]
    for i in range(n):
        g = (i + .5) / n * TAU
        parts.append(ball((math.cos(g) * 1.9, math.sin(g) * 1.4, 1.68), (.42, .3, .2), cloth(CREAM if i % 2 else r), (0, 0, math.degrees(g) + 90)))
    for i in range(n // 2):
        g = (i * 2 + .5) / n * TAU
        pts = [(1.84, 1.86), (1.35, 2.24), (.72, 2.79), (.22, 3.48)]
        parts.append(tube([(math.cos(g) * q, math.sin(g) * q * .74, z) for q, z in pts], .13, cloth(CREAM), [1.5, 1.3, .9, .4]))
    parts += [limb((0, 0, 3.4), (0, 0, 4.0), .07, .05, gear.gilt()), ball((0, 0, 4.0), .1, gear.gilt())]
    parts += [slab((0, -1.22, 0), arch_points(1.15, 1.55), .16, mat('#8f4a63', .8, 0, .25), bevel=.03)]
    parts += [slab((s * .5, -1.36, 0), [(s * .25, 0), (-s * .02, 0), (-s * .12, .6), (-s * .42, 1.5), (s * .25, 1.5)][::s], .12, cloth(r), bevel=.05) for s in (-1, 1)]
    parts += [star((0, -1.62, 2.12), .44, .16)]
    def die(at, size, rot, faces):
        half = size / 2
        body = [box((0, 0, 0), (size, size, size), mat('#fffdf5', .3), bevel=size * .16)]
        dot = mat('#e5483c', .4)
        spots = {1: [(0, 0)], 2: [(-1, 1), (1, -1)], 3: [(-1, 1), (0, 0), (1, -1)], 5: [(-1, 1), (1, 1), (0, 0), (-1, -1), (1, -1)], 6: [(-1, 1), (1, 1), (-1, 0), (1, 0), (-1, -1), (1, -1)]}
        k = size * .24
        body += [ball((u * k, -half, v * k), (size * .085, size * .03, size * .085), dot) for u, v in spots[faces[0]]]
        body += [ball((u * k, v * k, half), (size * .085, size * .085, size * .03), dot) for u, v in spots[faces[1]]]
        body += [ball((-half, u * k, v * k), (size * .03, size * .085, size * .085), dot) for u, v in spots[faces[2]]]
        return moved(body, at, rot)
    parts += die((-1.25, -1.75, .4), .78, (0, 0, 14), (5, 3, 2)) + die((1.15, -1.8, .33), .64, (0, 0, -24), (3, 6, 1))
    return parts


def leaderboard(t):
    """Three winners' steps under a great gold cup."""
    parts = []
    for x, tall, color in ((-1.28, 1.1, '#c9d6e6'), (0, 1.7, '#ffd257'), (1.28, .8, '#e2985c')):
        parts += [box((x, 0, tall / 2), (1.26, 1.3, tall), mat(tint(t['stone'], .12), .65), bevel=.09), box((x, 0, tall), (1.36, 1.4, .18), mat(tint(t['stone'], .5), .6), bevel=.06)]
        parts.append(lathe((x, -.66, tall * .5), [(.3, 0), (.3, .06), (.25, .1)], gear.gilt(color), (90, 0, 0)))
    dark = mat('#7c5230', .5)
    # 1, 2 and 3
    parts += [box((.0, -.78, .85), (.09, .05, .32), dark, bevel=.015), box((-.05, -.78, .96), (.1, .05, .07), dark, (0, -40, 0), bevel=.015)]
    digits = {-1.28: ([(-.09, .1), (0, .15), (.09, .08), (-.08, -.12), (.1, -.12)], .55), 1.28: ([(-.09, .13), (.08, .1), (-.01, .01), (.09, -.08), (-.09, -.13)], .4)}
    for x, (line, z) in digits.items():
        for a, b in zip(line, line[1:]):
            parts.append(limb((x + a[0], -.78, z + a[1]), (x + b[0], -.78, z + b[1]), .038, .038, dark))
    parts += [box((0, -.02, 1.8), (1.0, 1.46, .05), cloth(t['cloth']), bevel=.02), box((0, -.73, 1.66), (1.0, .05, .3), cloth(t['cloth']), bevel=.02)]
    cup = gear.gilt()
    parts += [lathe((0, 0, 1.8), [(.5, 0), (.5, .12), (.4, .2), (.14, .34), (.12, .6), (.24, .72), (.56, .98), (.72, 1.4), (.76, 1.86), (.68, 1.9), (.62, 1.8), (.5, 1.4)], cup)]
    parts += [tube([(s * .66, 0, 3.52), (s * 1.12, 0, 3.6), (s * 1.12, 0, 3.0), (s * .5, 0, 2.78)], .085, cup) for s in (-1, 1)]
    parts += [star((0, -.72, 3.2), .32, .12, '#fff2b8', (-12, 0, 0))]
    parts += bush((-1.72, -.55, 0), .34, t['leaf'], '#ffffff') + coins((1.2, -1.05, 0), 3, .17)
    return parts


def codex(t):
    """A great open book on a stand, with a quill and a stack beside it."""
    parts = [lathe((0, 0, 0), [(.95, 0), (.92, .2), (.62, .3), (.34, .6), (.3, 1.3), (.6, 1.75)], mat(WOOD, .6)), lathe((0, 0, .28), [(.68, 0), (.68, .08)], gear.gilt())]
    book = []
    cover, page = mat(t['roof'], .5), mat('#fff6dc', .8)
    for s in (-1, 1):
        book.append(box((s * .92, 0, -.02), (1.8, 2.35, .14), cover, (0, -s * 12, 0), bevel=.05))
        for i in range(3):
            book.append(box((s * (.86 - i * .02), 0, .14 + i * .1), (1.66 - i * .05, 2.15 - i * .03, .12), mat(('#f3e2b6', '#fff0cc', '#fff9e6')[i], .8), (0, -s * (12 - i * 2.0), 0), bevel=.05))
        for i in range(5):
            wide = 1.15 if i % 3 else .85
            book.append(box((s * .88 - (0 if i % 3 else .12), .72 - i * .3, .47 + .0), (wide, .09, .03), mat('#c2915a', .8), (0, -s * 8, 0), bevel=.01))
    book.append(limb((0, -1.2, .02), (0, 1.2, .02), .13, .13, cover))
    # A star drawn on the right page and a ribbon
    book += [box((.12, -1.25, .28), (.2, .7, .05), mat('#ea3b3b', .6), (22, 0, 0), bevel=.02)]
    parts += moved(book, (0, -.1, 2.35), (52, 0, 0), .92)
    parts += [star((.98, -1.22, 2.32), .24, .06, '#ffb52e', (-38, 0, 0))]
    for i, (c, w, r) in enumerate((('#ea5a4a', 1.0, 6), (t['cloth'], .9, -8), ('#ffc53d', .78, 14))):
        parts += [box((1.15, -.6, .13 + i * .23), (w, .7, .22), mat(c, .55), (0, 0, r), bevel=.05), box((1.15, -.63, .13 + i * .23), (w * .92, .7, .14), mat('#fff6dc', .8), (0, 0, r), bevel=.02)]
    parts += [lathe((-1.15, -.55, 0), [(.2, 0), (.24, .16), (.12, .3), (.13, .36)], mat('#3f5f9f', .3)), slab((-1.12, -.55, .9), [(0, -.62), (.13, -.1), (.2, .35), (.1, .75), (-.1, .42), (-.13, -.1)], .05, mat('#ffffff', .7), (0, 14, 0), bevel=.02)]
    return parts


def gate(t):
    """The door of a Dungeon: a stone arch around a swirl of light, two torches, steps."""
    s = t['stone']
    parts = [box((0, -.35, .12), (4.7, 2.4, .24), mat(tint(s, -.15), .75), bevel=.1), box((0, -.55, .34), (3.6, 1.7, .24), mat(tint(s, .05), .75), bevel=.09)]
    for side in (-1, 1):
        for i in range(4):
            parts.append(box((side * (1.72 + .05 * (i % 2)), .1, .75 + i * .72), (1.02 - .06 * (i % 2), 1.25, .7), mat(tint(s, (.06, -.1, .14, -.04)[(i + (side > 0)) % 4]), .75), (0, between(-1.5, 1.5), 0), bevel=.11))
    ring = 11
    for i in range(ring):
        a = math.pi * (i + .5) / ring
        big = i == ring // 2
        parts.append(box((math.cos(a) * 1.74, .1 - (.1 if big else 0), 3.32 + math.sin(a) * 1.74), (.98 + (.3 if big else 0), 1.25 + (.2 if big else 0), .58 + (.1 if big else 0)), mat(tint(s, .3 if big else (.08, -.08, .15)[i % 3]), .75), (0, -math.degrees(a), 0), bevel=.1))
    parts += [lathe((0, -.68, 5.12), [(.34, 0), (.3, .12)], gear.gilt(), (90, 0, 0)), ball((0, -.82, 5.12), (.2, .12, .2), mat(t['glow'], .1, 0, 1.4))]
    # The light inside
    g = t['glow']
    parts += [slab((0, .1, .4), arch_points(2.6, 4.2), .1, mat(tint(g, -.42), .5, 0, .7), bevel=.02)]
    for r, c, e, turn in ((1.18, tint(g, -.2), .9, 0), (.86, g, 1.0, 2.1), (.52, tint(g, .35), 1.2, 4.2)):
        for arm in range(3):
            path = [(math.cos(turn + arm * TAU / 3 + k * .42) * r * (1 - k * .09), 0 - .05 * k * .2, 2.35 + 1.28 * math.sin(turn + arm * TAU / 3 + k * .42) * r * (1 - k * .09)) for k in range(6)]
            parts.append(tube(path, .15, mat(c, .4, 0, e), [.2, .8, 1.1, 1, .7, .15]))
    parts.append(ball((0, .02, 2.35), (.24, .12, .32), mat('#ffffff', .3, 0, 1.6)))
    # Torches
    for side in (-1, 1):
        x = side * 1.78
        parts += [limb((x, -.6, 1.75), (x, -.82, 2.35), .07, .11, mat(DARKWOOD, .6)), lathe((x, -.82, 2.32), [(.12, 0), (.2, .16), (.17, .18)], gear.gilt()), ball((x, -.84, 2.66), (.17, .15, .27), mat('#ff8a24', .3, 0, 1.6)), ball((x, -.9, 2.6), (.1, .1, .17), mat('#ffe069', .3, 0, 2))]
    leaf = mat(t['leaf'], .7)
    for x, y, z, r in ((-2.1, -.5, 4.0, .28), (-1.85, -.55, 4.45, .32), (-1.5, -.5, 4.85, .24), (-2.25, -.5, 3.6, .2), (2.2, -.4, .5, .34), (1.9, -.75, .42, .24), (-2.25, -.55, .45, .3)):
        parts += [ball((x, y, z), r, leaf), ball((x + r * .7, y - .08, z - r * .4), r * .7, mat(tint(t['leaf'], .14), .7))]
    return parts


# name: (picture width and height in street pixels, builder, how far it turns, size)
BUILDINGS = {
    'gate': ((190, 220), gate, 14, 1), 'bank': ((152, 158), bank, 20, .98), 'shop': ((160, 158), shop, 18, 1), 'smith': ((152, 170), smith, 18, .97), 'heal': ((146, 160), heal, 14, .93),
    'quests': ((132, 138), quests, 16, .92), 'travel': ((104, 146), travel, 14, 1), 'games': ((142, 150), games, 14, 1), 'leaderboard': ((132, 146), leaderboard, 18, .92), 'codex': ((120, 130), codex, 12, .86),
}


# --- Growing things and street furniture --------------------------------------------------------

def tree(at, size=1.0, color='#5cb83f', extra=None, trunk=DARKWOOD):
    """A round tree of soft leaf clouds, lighter towards the sun. extra: blossom or fruit colour."""
    s = size
    parts = [tube([(0, 0, -.1), (.06, 0, .7), (-.05, 0, 1.4), (.02, 0, 2.1)], .2, mat(trunk, .7), [1.7, 1, .85, .8]), limb((.0, 0, 1.2), (.62, -.1, 1.95), .1, .08, mat(trunk, .7)), limb((-.02, 0, 1.35), (-.6, .05, 2.0), .1, .08, mat(trunk, .7))]
    crown = ((0, .1, 2.75, 1.12, .02), (-.85, 0, 2.35, .72, .06), (.88, 0, 2.3, .7, -.14), (-.45, -.35, 3.25, .72, .2), (.5, -.2, 3.2, .7, .06), (0, -.62, 2.35, .74, 0), (0, 0, 3.72, .6, .24), (-1.05, -.2, 2.85, .5, .16), (1.05, -.15, 2.85, .48, -.02))
    for x, y, z, r, a in crown:
        parts.append(ball((x, y, z), (r, r, r * .92), mat(tint(color, a), .8)))
    for _ in range(16):
        x, y, z, r, a = _dice.choice(crown)
        g, h = between(-1.2, 1.0), between(-.4, 1.1)
        parts.append(ball((x + math.sin(g) * math.cos(h) * r, y - math.cos(g) * math.cos(h) * r, z + math.sin(h) * r * .92), r * between(.16, .26), mat(tint(color, a + .12), .8)))
    if extra:
        for i in range(11):
            x, y, z, r, a = crown[i % len(crown)]
            g, h = between(-1.0, 1.0), between(-.6, .7)
            parts.append(ball((x + math.sin(g) * math.cos(h) * r, y - math.cos(g) * math.cos(h) * r - .03, z + math.sin(h) * r * .92), .11, mat(extra, .4)))
    return moved(parts, at, (0, 0, between(-20, 20)), s)


def pine(at, size=1.0, color='#3f9f6a', snow=None):
    parts = [limb((0, 0, -.1), (0, 0, 1), .2, .16, mat(DARKWOOD, .7))]
    for i, (z, r, h) in enumerate(((.7, 1.12, 1.35), (1.55, .9, 1.2), (2.3, .66, 1.1), (3.0, .42, .95))):
        parts.append(lathe((0, 0, z), [(r * .5, .04), (r * .93, -.12), (r, -.02), (r * .62, h * .42), (r * .2, h * .86), (0, h)], mat(tint(color, i * .07 - .05), .8), segments=20))
        for k in range(9):
            a = k / 9 * TAU + i
            parts.append(ball((math.cos(a) * r * .88, math.sin(a) * r * .88, z - .04), (r * .27, r * .27, .15), mat(tint(color, i * .07), .8)))
    return moved(parts, at, (0, 0, between(0, 90)), size)


def rock(at, size=.5, color='#b9c1cc', moss=None):
    x, y, z = at
    parts = []
    for dx, dy, r, turn in ((0, 0, 1, 12), (.85, -.25, .55, 40), (-.75, -.3, .42, 70)):
        parts.append(box((x + dx * size, y + dy * size, z + r * size * .42), (r * size * 1.3, r * size * 1.05, r * size), mat(tint(color, between(-.1, .1)), .8), (between(-8, 8), between(-9, 9), turn), bevel=r * size * .3, taper=(.7, .7)))
    if moss:
        parts.append(ball((x - .05 * size, y, z + size * .86), (size * .52, size * .42, size * .16), mat(moss, .85)))
    return parts


def tuft(at, size=.4, color='#6fbf3f'):
    x, y, z = at
    return [limb((x + dx * size * .3, y, z - .02), (x + dx * size, y - .04, z + h * size), .085 * size + .012, .012, mat(tint(color, a), .8)) for dx, h, a in ((-.62, .62, .04), (-.28, .95, -.1), (.04, 1.15, .12), (.36, .9, -.04), (.68, .58, .08))]


def flower(at, size=.22, color='#ffffff', heart=GOLD, stem='#5cab3c'):
    x, y, z = at
    parts = [limb((x, y, z), (x, y, z + size * 1.5), .03, .024, mat(stem, .8))]
    for i in range(5):
        a = i / 5 * TAU
        parts.append(ball((x + math.cos(a) * size * .52, y - .03, z + size * 1.55 + math.sin(a) * size * .52), (size * .38, size * .16, size * .38), mat(color, .6)))
    return parts + [ball((x, y - .06, z + size * 1.55), (size * .28, size * .18, size * .28), mat(heart, .5))]


def bellflower(at, size=.5, color='#6d7cff'):
    """The big nodding bells that Bellbloom is named after."""
    x, y, z = at
    s = size
    bell = [(.0, .5), (.16, .47), (.25, .32), (.27, .12), (.4, -.05), (.36, -.06), (.2, .1)]
    parts = [tube([(x, y, z), (x + .02 * s, y, z + 1.4 * s), (x + .2 * s, y, z + 2.1 * s), (x + .62 * s, y, z + 2.0 * s)], .055 * s + .012, mat('#4f9f3a', .8))]
    for dx, dz, k, r in ((.62, 1.52, 1.0, -8), (-.1, 1.1, .72, 14)):
        parts += [lathe((x + dx * s, y - .05, z + dz * s), [(a * s * k, b * s * k) for a, b in bell], mat(color, .45), (0, r, 0)), ball((x + dx * s, y - .05, z + (dz - .08 * k) * s), .09 * s * k, gear.gilt())]
    parts.append(limb((x, y, z + 1.35 * s), (x - .12 * s, y - .04, z + 1.5 * s), .04 * s, .03 * s, mat('#4f9f3a', .8)))
    parts += [slab((x + d * .25 * s, y, z), [(0, 0), (.16 * s, .45 * s), (0, 1.0 * s), (-.12 * s, .45 * s)], .05, mat('#5cb83f', .8), (0, d * 32, 0), bevel=.015) for d in (-1, 1)]
    return parts


def fence(start, end, color=WOOD, tall=.85, gap=1.3):
    a, b = Vector(start), Vector(end)
    count = max(1, round((b - a).length / gap))
    turn = math.degrees(math.atan2(b.y - a.y, b.x - a.x))
    parts = []
    for i in range(count + 1):
        p = a.lerp(b, i / count)
        parts.append(box((p.x, p.y, p.z + tall / 2), (.2, .2, tall + between(-.05, .08)), mat(tint(color, between(-.12, .1)), .7), (0, between(-3, 3), turn), bevel=.06, taper=(.8, .8)))
        if i < count:
            m = a.lerp(b, (i + .5) / count)
            for h in (.32, .66):
                parts.append(box((m.x, m.y - .08, m.z + tall * h), ((b - a).length / count * 1.04, .1, .17), mat(tint(color, between(0, .2)), .7), (0, between(-2, 2), turn), bevel=.04))
    return parts


def lamp(at, glow=WARM, tall=2.5, color=DARKWOOD):
    x, y, z = at
    return [limb((x, y, z), (x, y, z + tall), .1, .08, mat(color, .6)), lathe((x, y, z), [(.24, 0), (.2, .16), (.1, .24)], mat(tint(color, -.1), .6)), tube([(x, y, z + tall - .1), (x + .16, y, z + tall + .16), (x + .5, y, z + tall + .1), (x + .52, y, z + tall - .06)], .055, mat(color, .6))] + lantern((x + .52, y, z + tall - .52), glow, 1.15)


def bunting(start, end, sag=.6, colors=('#e8513f', '#ffc53d', '#3b93ea'), flags=7, bells=False):
    a, b = Vector(start), Vector(end)
    at = lambda f: a.lerp(b, f) - Vector((0, 0, sag * 4 * f * (1 - f)))
    parts = [tube([tuple(at(i / 8)) for i in range(9)], .03, mat('#fff3d6', .7))]
    for i in range(flags):
        p = at((i + .5) / flags)
        if bells and i % 2:
            parts += [lathe((p.x, p.y, p.z - .36), [(.2, 0), (.15, .1), (.11, .26), (0, .33)], gear.gilt()), ball((p.x, p.y, p.z - .38), .055, gear.gilt('#d98f1e'))]
        else:
            parts.append(slab((p.x, p.y, p.z), [(-.17, 0), (.17, 0), (0, -.42)], .045, cloth(colors[i % len(colors)]), bevel=.012))
    return parts


def mushroom(at, size=.4, cap='#ff7f9f', glow=0):
    x, y, z = at
    s = size
    return [lathe((x, y, z), [(.2 * s, 0), (.15 * s, .4 * s), (.2 * s, .75 * s)], mat('#fff4e0', .7)), lathe((x, y, z + .7 * s), [(.1 * s, .0), (.62 * s, -.05 * s), (.66 * s, .06 * s), (.45 * s, .42 * s), (0, .56 * s)], mat(cap, .4, 0, glow))] + [ball((x + dx * s, y - dy * s, z + dz * s), .09 * s, mat('#ffffff', .5, 0, glow)) for dx, dy, dz in ((-.25, .42, .98), (.2, .4, 1.02), (.0, .3, 1.16), (.42, .25, .9))]


def crystal(at, size=.8, color='#8ff5e4'):
    x, y, z = at
    parts = []
    for dx, h, r, lean in ((0, 1.5, .26, 4), (.4, .95, .2, 18), (-.36, .8, .18, -20)):
        parts.append(lathe((x + dx * size, y, z - .05), [(r * .8 * size, 0), (r * size, h * .62 * size), (0, h * size)], mat(tint(color, between(-.1, .25)), .12, 0, .55), (0, lean, 0), segments=6, smooth=0))
        for face in parts[-1].data.polygons:
            face.use_smooth = False
    return parts


def reeds(at, size=.8, color='#2fae8d'):
    x, y, z = at
    parts = []
    for i in range(6):
        d = (i - 2.5) * .16 * size
        h = between(.8, 1.35) * size
        parts.append(tube([(x + d, y, z), (x + d * 1.3, y, z + h * .6), (x + d * 1.9, y, z + h)], .04 * size + .008, mat(tint(color, between(-.12, .15)), .8), [1.2, 1, .3]))
        if i % 2:
            parts.append(limb((x + d * 1.5, y - .03, z + h * .85), (x + d * 1.7, y - .03, z + h * 1.12), .07 * size, .06 * size, mat('#b0703c', .8)))
    return parts


def willow(at, size=1.0, color='#22b39b', bloom='#ffb6d9'):
    """A dreamy tree of the fen: a bent trunk under hanging curtains of leaves."""
    parts = [tube([(0, 0, -.1), (-.25, 0, .8), (.1, 0, 1.7), (.0, 0, 2.6)], .24, mat('#8b7aa8', .7), [1.7, 1, .85, .7])]
    for x, y, z, r, a in ((0, 0, 3.0, 1.0, .06), (-.85, 0, 2.75, .7, .1), (.85, 0, 2.7, .7, -.08), (-.3, -.3, 3.5, .65, .22), (.45, -.2, 3.4, .6, .12)):
        parts.append(ball((x, y, z), (r, r * .9, r * .75), mat(tint(color, a), .8)))
    for i in range(15):
        a = math.pi + (i / 14) * math.pi
        x, y = math.cos(a) * 1.38, math.sin(a) * .85
        low = between(.95, 1.7)
        parts.append(tube([(x * .85, y * .85, 2.85), (x * 1.08, y * 1.08, 2.4), (x * 1.12, y * 1.12, low + .3), (x * 1.08, y * 1.1, low)], .17, mat(tint(color, between(-.1, .2)), .8), [1.1, 1, .8, .35]))
        if i % 3 == 0:
            parts.append(ball((x * 1.13, y * 1.13 - .12, between(1.8, 2.6)), .1, mat(bloom, .5, 0, .3)))
    return moved(parts, at, (0, 0, between(-15, 15)), size)


def tent(at, color='#3b93ea', turn=20, size=1.0):
    parts = [slab((0, 0, 0), [(-1.25, 0), (1.25, 0), (.1, 1.75), (-.1, 1.75)], 2.2, cloth(color), bevel=.09), slab((0, -1.14, 0), [(-.55, 0), (.55, 0), (0, 1.25)], .08, mat('#7a4a5a', .9), bevel=.02), slab((0, -1.13, 0), [(-1.28, 0), (-1.05, 0), (.0, 1.6), (1.05, 0), (1.28, 0), (.1, 1.8), (-.1, 1.8)], .14, cloth(CREAM), bevel=.03), limb((0, -1.3, 1.72), (0, 1.3, 1.72), .07, .07, mat(DARKWOOD, .6))]
    return moved(parts, at, (0, 0, turn), size)


def campfire(at, size=1.0):
    parts = stones([(math.cos(i / 8 * TAU) * .55, math.sin(i / 8 * TAU) * .5) for i in range(8)], 8, .17, '#b9c1cc')
    parts += [limb((-.42, -.1, .1), (.42, .1, .22), .09, .08, mat(DARKWOOD, .7)), limb((.38, -.14, .1), (-.36, .14, .24), .09, .08, mat(WOOD, .7))]
    parts += [ball((0, 0, .45), (.25, .22, .42), mat('#ff7a1f', .4, 0, 1.4)), ball((.02, -.1, .38), (.15, .14, .28), mat('#ffd33a', .4, 0, 1.9))]
    return moved(parts, at, (0, 0, 0), size)


def target(at, size=1.0, turn=18):
    parts = [limb((-.5, .3, 0), (-.1, 0, 1.5), .07, .06, mat(WOOD, .7)), limb((.5, .3, 0), (.1, 0, 1.5), .07, .06, mat(WOOD, .7))]
    for r, c, d in ((.62, '#e8513f', 0), (.46, '#fff6e6', .04), (.3, '#e8513f', .08), (.14, GOLD, .12)):
        parts.append(lathe((0, -.05, .98), [(r, 0), (r, .1 + d), (r * .95, .12 + d)], mat(c, .6), (80, 0, 0)))
    parts += [limb((.12, -.2, 1.05), (.5, -.75, 1.3), .03, .03, mat(WOOD, .6))]
    return moved(parts, at, (0, 0, turn), size)


# --- The land of each Area ----------------------------------------------------------------------

def ground_mat(first, second, scale=.35, soft=.5, rough=.9):
    """Two close colours that drift into each other, so a big floor is never flat."""
    material = bpy.data.materials.new('ground')
    material.use_nodes = True
    nodes, links = material.node_tree.nodes, material.node_tree.links
    where = nodes.new('ShaderNodeNewGeometry')
    noise = nodes.new('ShaderNodeTexNoise')
    noise.inputs['Scale'].default_value, noise.inputs['Detail'].default_value = scale, 1.5
    ramp = nodes.new('ShaderNodeValToRGB')
    ramp.color_ramp.elements[0].position, ramp.color_ramp.elements[1].position = .5 - soft / 2 * .5, .5 + soft / 2 * .5
    ramp.color_ramp.elements[0].color, ramp.color_ramp.elements[1].color = (*rgb(second), 1), (*rgb(first), 1)
    links.new(where.outputs['Position'], noise.inputs['Vector'])
    links.new(noise.outputs[0], ramp.inputs[0])
    links.new(ramp.outputs[0], nodes['Principled BSDF'].inputs['Base Color'])
    nodes['Principled BSDF'].inputs['Roughness'].default_value = rough
    nodes['Principled BSDF'].inputs['Specular IOR Level'].default_value = .2
    return material


def sheet(outline, z, thick, material, bevel=.12):
    """A flat piece of ground cut from outline points (x, y), its top at z."""
    return slab((0, 0, z - thick / 2), [(x, y) for x, y in outline], thick, material, (-90, 0, 0), bevel=bevel)


# Where each building stands along the street, as in frontend/src/world/places.js.
STREET = {'travel': 470, 'bank': 590, 'quests': 735, 'shop': 880, 'smith': 1040, 'heal': 1195, 'games': 1340, 'leaderboard': 1475, 'codex': 1595}
LAND_WIDE, LAND_TALL, DOORSTEP = 1900, 380, 212  # Street pixels; DOORSTEP is the row where buildings stand.
SINE = math.sin(math.radians(20))


def spot(px, row, up=0):
    """A point of the street picture as a place on the ground."""
    return ((px - LAND_WIDE / 2) / 32, (DOORSTEP - row) / 32 / SINE, up)


def road(top, bottom, wave):
    xs = [i * 20 for i in range(-3, 99)]
    upper = [spot(x, top + wave * math.sin(x / 190) + wave * .5 * math.sin(x / 71 + 1)) for x in xs]
    lower = [spot(x, bottom + wave * math.sin(x / 230 + 2) + wave * .5 * math.sin(x / 83)) for x in xs]
    return [(x, y) for x, y, _ in upper] + [(x, y) for x, y, _ in lower[::-1]]


def land(area):
    """Everything that stays in place on the street: ground, road and what grows beside it."""
    t = THEMES[area]
    _dice.seed(area * 11)
    parts = []
    crest = [spot(x, 178 + 7 * math.sin(x / 150 + area) + 4 * math.sin(x / 47)) for x in range(-60, 1980, 20)]
    low = [spot(1960, 420), spot(-60, 420)]
    parts.append(sheet([(x, y) for x, y, _ in crest + low], 0, .5, ground_mat(*t['grass'], .16, .7), .2))
    outline = road(256, 344, 5)
    parts.append(sheet([(x, y + (.22 if i < len(outline) / 2 else -.3)) for i, (x, y) in enumerate(outline)], .03, .3, mat(tint(t['path'][1], .12), .9), .05))
    parts.append(sheet(outline, .1, .3, ground_mat(t['path'][0], tint(t['path'][1], .45), .3, .8), .08))
    # A few flat stones in the road, close to its own colour, so it stays calm behind the people.
    for _ in range(26):
        x, y, _z = spot(between(20, 1880), between(268, 334))
        parts.append(ball((x, y, .09), (between(.22, .42), between(.3, .55), .05), mat(tint(t['path'][0], between(-.1, .2)), .9)))
    stem = t['grass'][1]
    for _ in range(60):
        px, row = between(10, 1890), _dice.choice((between(246, 254), between(350, 358), between(362, 377), between(190, 236)))
        parts += tuft(spot(px, row), between(.26, .46), tint(stem, between(-.12, .1)))
    back = lambda px, row=186: spot(px, row)
    if area == 1:
        for px, size, color, extra in ((318, 1.02, '#ff9fc4', '#ffe3ef'), (402, .8, '#63c247', None), (668, .82, '#ff9fc4', '#ffe3ef'), (958, .98, '#63c247', None), (1118, .72, '#ff9fc4', '#ffe3ef'), (1268, .84, '#63c247', '#ffffff'), (1408, .9, '#ff9fc4', '#ffe3ef'), (1536, .8, '#63c247', None), (1660, 1.05, '#ff9fc4', '#ffe3ef'), (1880, 1.0, '#63c247', None), (14, .9, '#63c247', '#ffffff')):
            parts += tree(back(px, 190), size, color, extra)
        parts += fence(spot(1650, 214), spot(1895, 206), tint(WOOD, .1)) + fence(spot(370, 206), spot(436, 206), tint(WOOD, .1), gap=1.0)
        for px, row, size, color in ((52, 352, .5, '#7d86ff'), (92, 366, .38, '#9a7dff'), (432, 366, .42, '#7d86ff'), (1000, 368, .4, '#9a7dff'), (1212, 366, .46, '#7d86ff'), (1562, 368, .5, '#7d86ff'), (1600, 356, .36, '#9a7dff'), (1855, 362, .5, '#7d86ff'), (394, 226, .5, '#7d86ff'), (1112, 230, .42, '#9a7dff'), (1540, 226, .45, '#7d86ff'), (300, 236, .42, '#9a7dff')):
            parts += bellflower(spot(px, row), size * 1.35, color)
        for _ in range(46):
            px, row = between(10, 1890), _dice.choice((between(352, 376), between(200, 246)))
            parts += flower(spot(px, row), between(.17, .27), _dice.choice(('#ffffff', '#ffe066', '#ff8fb0', '#ffffff')))
    elif area == 2:
        for px, size, color, extra in ((316, 1.05, '#f0852a', '#e23f33'), (404, .78, '#f7b532', None), (668, .85, '#e8632c', None), (958, .98, '#f7b532', '#e23f33'), (1118, .74, '#f0852a', None), (1268, .86, '#e8632c', None), (1408, .92, '#f7b532', '#e23f33'), (1536, .8, '#f0852a', None), (1660, 1.08, '#e8632c', None), (1880, 1.0, '#f7b532', '#e23f33'), (14, .92, '#f0852a', '#e23f33')):
            parts += tree(back(px, 190), size, color, extra, '#8a5236')
            for side in (-1, 1):
                x, y, _z = back(px, 190)
                high = 3.1 * size * between(.62, .8)
                parts += [limb((x + side * .8 * size, y - .95 * size, high), (x + side * .8 * size, y - .95 * size, high - .4), .02, .02, mat('#7d4a2a', .7))] + lantern((x + side * .8 * size, y - .95 * size, high - .82), _dice.choice(('#ffcf4d', '#ff9a4d', '#ffe38a')), .95)
        parts += fence(spot(1650, 214), spot(1895, 206), '#a9683a') + fence(spot(370, 206), spot(436, 206), '#a9683a', gap=1.0)
        for px, row, size in ((60, 362, .62), (440, 368, .5), (1010, 370, .5), (1560, 366, .6), (1862, 364, .55), (396, 232, .5), (1112, 236, .44)):
            x, y, z = spot(px, row)
            for i in range(7):
                a = i / 7 * TAU
                parts.append(ball((x + math.cos(a) * size * .32, y + math.sin(a) * size * .3, size * .42), (size * .34, size * .34, size * .42), mat(tint('#ff8a2a', .06 * (i % 2)), .5)))
            parts.append(tube([(x, y, size * .75), (x + .03, y, size * 1.0), (x + .14, y, size * 1.08)], .05, mat('#5f8f3a', .7)))
        parts += crate(spot(1545, 222), .62, 14) + [ball((spot(1545, 222)[0] + dx, spot(1545, 222)[1] + dy, .72), .15, mat('#e23f33', .35)) for dx, dy in ((-.15, -.1), (.13, -.12), (0, .12))]
        for _ in range(64):
            px, row = between(10, 1890), _dice.choice((between(350, 377), between(196, 248), between(196, 248)))
            x, y, _z = spot(px, row)
            parts.append(ball((x, y, .04), (between(.1, .17), between(.12, .2), .03), mat(_dice.choice(('#f0852a', '#e8532c', '#ffce4a')), .7), (between(-15, 15), between(-15, 15), between(0, 180))))
    elif area == 3:
        for px, size in ((306, 1.0), (352, .72), (404, .84), (668, .84), (944, .98), (978, .66), (1118, .78), (1268, .82), (1408, .92), (1536, .78), (1652, 1.05), (1690, .72), (1880, .98), (12, .95), (44, .66)):
            parts += pine(back(px, 190), size, _dice.choice(('#3f9f6a', '#4cab62', '#35927a')))
        for px, row, size in ((70, 360, .75), (436, 368, .5), (1012, 372, .55), (1556, 366, .72), (1868, 364, .62), (396, 234, .55), (1112, 238, .5), (1540, 230, .5), (286, 232, .5)):
            parts += rock(spot(px, row), size, t['rock'], '#8fcf62')
        parts += fence(spot(1660, 214), spot(1895, 206), '#c08a56') + fence(spot(370, 206), spot(436, 206), '#c08a56', gap=1.0)
        for _ in range(34):
            px, row = between(10, 1890), _dice.choice((between(352, 376), between(200, 246)))
            parts += flower(spot(px, row), between(.14, .21), _dice.choice(('#ffffff', '#8fb8ff', '#ffe066')))
    else:
        for px, size in ((312, 1.05), (402, .8), (668, .84), (956, 1.0), (1118, .76), (1268, .84), (1408, .92), (1536, .8), (1656, 1.08), (1882, 1.0), (14, .95)):
            parts += willow(back(px, 190), size, _dice.choice(('#22b39b', '#38c4a6', '#2aa6b0')), _dice.choice(('#ffb6d9', '#fff0a8')))
        water = mat('#7fe9ec', .04, 0, .22)
        shore = mat('#e6f3d8', .9)
        for px, row, wide, deep in ((140, 366, 84, 9), (520, 368, 76, 8), (1065, 368, 104, 9), (1420, 367, 80, 8), (1770, 367, 96, 9), (1112, 240, 34, 7), (396, 238, 30, 7), (1540, 238, 30, 7)):
            x, y, _z = spot(px, row)
            ring = lambda k: [(x + math.cos(i / 40 * TAU) * wide / 32 * k * (1 + .06 * math.sin(i / 40 * TAU * 3)), y + math.sin(i / 40 * TAU) * deep / 32 / SINE * k * (1 + .08 * math.cos(i / 40 * TAU * 2))) for i in range(40)]
            parts += [sheet(ring(1.09), .05, .2, shore, .04), sheet(ring(1), .075, .2, water, .02)]
            for dx, r in ((-.4, .34), (.25, .26)):
                if wide > 60:
                    parts += [lathe((x + dx * wide / 32, y - .1, .09), [(r, 0), (r * 1.06, .05), (r * .9, .06)], mat('#3fbf7f', .6)), flower((x + dx * wide / 32, y - .15, .1), .2, '#ffb6d9')]
            parts += reeds((x + wide / 32 * .92, y + .2, 0), .7)
        for px, row, size in ((60, 236, .6), (300, 238, .7), (428, 360, .55), (962, 366, .5), (1545, 364, .7), (1580, 372, .45), (1870, 360, .7), (1660, 236, .6)):
            parts += mushroom(spot(px, row), size, _dice.choice(('#ff8fc0', '#b69bff', '#ffd36b')), .3)
        for px, row, size in ((372, 222, .8), (1524, 222, .75), (1628, 372, .5)):
            parts += crystal(spot(px, row), size)
    # The hunting field begins where the road leaves Town.
    parts += tent(spot(1722, 200), t['cloth'], 24, .98) + target(spot(1838, 214), .95) + campfire(spot(1784, 232), .8)
    for px in (440, 1660):
        parts += lamp(spot(px, 238), t['glow'] if area in (2, 4) else WARM, 2.3)
    return parts


# --- What lies in the distance -------------------------------------------------------------------

FAR_WIDE, FAR_TALL = 960, 220


def haze(color, sky, amount):
    a, b = [int(color[i:i + 2], 16) for i in (1, 3, 5)], [int(sky[i:i + 2], 16) for i in (1, 3, 5)]
    return '#' + ''.join(f'{round(x + (y - x) * amount):02x}' for x, y in zip(a, b))


def far(area):
    """Hills that repeat every FAR_WIDE pixels, paler the further they lie. x and up are in units."""
    _dice.seed(area * 5)
    wide = FAR_WIDE / 32
    parts = []

    def twice(build, x, *rest):
        for shift in (-wide, 0, wide):
            state = _dice.getstate()
            if -4 < x + shift < wide + 4:
                parts.append(build(x + shift, *rest))
            if shift < wide:
                _dice.setstate(state)

    hill = lambda x, y, up, r, high, color: ball((x, y, up), (r, 1.5, high), mat(color, .95))
    dot = lambda x, y, up, r, color: [ball((x, y, up + r * .7), (r, r * .6, r * 1.05), mat(color, .95)), ball((x - r * .5, y - .1, up + r * .45), (r * .6, r * .5, r * .7), mat(tint(color, .12), .95))]
    if area == 1:
        sky = '#bfe6ff'
        for x, r, high in ((2, 6, 3.6), (9, 5, 2.8), (15.5, 6.5, 4.0), (23, 5.4, 3.1), (28, 5, 2.6)):
            twice(hill, x, 40, .3, r, high, haze('#6fbf63', sky, .55))
        for x, r, high in ((5.5, 5, 2.4), (13, 5.5, 2.0), (20, 6, 2.6), (27, 5, 2.1)):
            twice(hill, x, 30, .2, r, high, haze('#7cc957', sky, .3))
        for x, up in ((4.2, 2.2), (4.9, 2.35), (6.6, 2.3), (12.1, 1.95), (13.4, 1.95), (18.6, 2.35), (21.7, 2.35), (22.4, 2.1), (26.2, 2.05), (28.4, 1.9)):
            twice(dot, x, 27, up, between(.32, .5), haze(_dice.choice(('#58b04a', '#ff9fc4', '#58b04a')), sky, .3))

        def tower(x):
            pale = haze('#fff3d6', sky, .25)
            return [box((x, 28, 3.1), (1.1, .9, 2.6), mat(pale, .9), bevel=.08), lathe((x, 28, 4.35), [(.95, 0), (.62, .55), (.16, 1.15), (0, 1.3)], mat(haze('#e8513f', sky, .25), .8)), lathe((x, 27.4, 3.35), [(.34, 0), (.24, .16), (.17, .44), (0, .54)], mat(haze(GOLD, sky, .15), .5)), box((x, 27.5, 2.2), (.4, .2, .6), mat(haze('#8a5a40', sky, .3), .8), bevel=.05)]
        twice(tower, 9.4)
    elif area == 2:
        sky = '#ffe2b0'
        for x, r, high in ((3, 6.4, 3.7), (11, 6, 3.0), (18, 6, 3.9), (26, 6, 3.2)):
            twice(hill, x, 40, .2, r, high, haze('#d9794a', sky, .55))
        for x, r, high in ((0, 5, 2.3), (7.4, 5.4, 2.6), (15, 5.2, 2.0), (22.4, 5.4, 2.5)):
            twice(hill, x, 30, .2, r, high, haze('#e0a63f', sky, .28))
        for row, up in ((0, 2.15), (1, 1.62)):
            for i in range(15):
                x = i * 2 + row * 1.0
                lift = up + .5 * math.sin((x + 3) / wide * TAU * 4) * .5
                twice(dot, x, 26 - row * 2, lift, .42, haze(_dice.choice(('#e8632c', '#f0852a', '#f7b532')), sky, .25))

        def house_far(x):
            return [box((x, 27, 2.7), (1.7, .9, 1.2), mat(haze('#fff0cf', sky, .2), .9), bevel=.07), slab((x, 27, 3.2), [(-1.15, 0), (1.15, 0), (.7, .95), (-.7, .95)], 1.2, mat(haze('#249a94', sky, .25), .8), bevel=.06), box((x + .3, 26.45, 2.7), (.34, .1, .42), mat('#ffd66b', .5, 0, 1), bevel=.03), box((x - .4, 26.45, 2.7), (.34, .1, .42), mat('#ffd66b', .5, 0, 1), bevel=.03)]
        twice(house_far, 19.6)
    elif area == 3:
        sky = '#d3ecff'
        def peak(x, y, r, high, color, snow):
            """A rugged mountain whose snow line is ragged."""
            mesh = bpy.data.meshes.new('peak')
            form = bmesh.new()
            around, levels = 14, (1, .8, .6, .43, .27, .12)
            rings = [[form.verts.new((math.cos((k + i * .5) / around * TAU) * r * w * between(.86, 1.1), math.sin((k + i * .5) / around * TAU) * r * w * .5, high * (1 - w ** 1.15) + between(-.14, .14) * bool(i))) for k in range(around)] for i, w in enumerate(levels)]
            top = form.verts.new((0, 0, high))
            for i, (low, up) in enumerate(zip(rings, rings[1:] + [[top] * around])):
                for k in range(around):
                    j = (k + 1) % around
                    for corners in ((low[k], low[j], up[k]), (low[j], up[j], up[k])):
                        if len(set(corners)) == 3:
                            face = form.faces.new(corners)
                            face.material_index = int(i > 3 or (i == 3 and k % 3 != 0) or (i == 2 and k % 5 == 1))
            bmesh.ops.recalc_face_normals(form, faces=form.faces)
            form.to_mesh(mesh)
            form.free()
            import kit
            made = kit._object('peak', mesh, mat(color, .95), False)
            mesh.materials.append(mat(snow, .9))
            made.location = (x, y, -.3)
            soft = made.modifiers.new('soft', 'BEVEL')
            soft.width, soft.segments = .08, 2
            return made
        for x, r, high in ((2, 4.4, 5.0), (8.5, 5, 6.2), (15, 4.2, 4.8), (21.5, 5.2, 6.6), (27, 4, 4.9)):
            twice(peak, x, 40, r, high, haze('#5f8fc9', sky, .45), haze('#ffffff', sky, .05))
        for x, r, high in ((5, 3.6, 3.4), (12, 4, 3.0), (18.4, 3.6, 3.6), (25, 3.8, 3.1)):
            twice(peak, x, 34, r, high, haze('#5a9f9a', sky, .3), haze('#8fcf8a', sky, .3))
        for i in range(20):
            twice(lambda x, up, r: ball((x, 26, up), (r * 1.6, .8, r * .8), mat('#ffffff', .95, 0, .12)), i * 1.5, 1.35 + .3 * math.sin(i * 2.1), between(.7, 1.05))
    else:
        sky = '#ffe1ee'
        for x, r, high in ((3, 5.6, 3.0), (12, 6.4, 3.6), (21, 5.6, 2.9), (28, 5, 3.3)):
            twice(hill, x, 40, .3, r, high, haze('#8f8fe0', sky, .5))
        for x, r, high in ((7.5, 5, 2.2), (16.5, 5, 2.5), (25, 5.4, 2.1)):
            twice(hill, x, 34, .3, r, high, haze('#46bfc0', sky, .38))
        for x, up in ((5.4, 2.0), (6.4, 2.25), (9.4, 2.0), (15.6, 2.35), (18.2, 2.25), (24.4, 2.05), (26.4, 1.95)):
            twice(dot, x, 30, up, between(.4, .62), haze('#2fb8a5', sky, .32))

        def arch(x):
            stone_far = mat(haze('#a9bfe8', sky, .3), .9)
            return [tube([(x - 1.5, 29, 1.2), (x - 1.5, 29, 3.2), (x - .9, 29, 4.4), (x + .5, 29, 4.7), (x + 1.4, 29, 3.7), (x + 1.55, 29, 1.2)], .42, stone_far, [1.15, 1, 1, .95, 1, 1.2]), ball((x, 28.6, 2.7), (.5, .2, .5), mat('#fff6d0', .5, 0, 1))]
        twice(arch, 12)
        parts.append(box((wide / 2, 24, 1.05), (wide + 8, .5, 1.1), mat(haze('#7fe0e6', sky, .2), .05, 0, .12), bevel=.02))
        for i in range(11):
            twice(lambda x, up, w: box((x, 23.6, up), (w, .1, .05), mat('#ffffff', .5, 0, .8), bevel=.02), i * 2.7 + .8, between(1.0, 1.5), between(.6, 1.6))
    for made in bpy.data.objects:
        made.visible_shadow = False  # Distance has no small shadows.
    return parts


FLAG_FRAMES = 8


def flag(t, at):
    """One moment of a flag in the wind, its pole at the left. 46 by 34 street pixels."""
    points, wide, tall = [], 1.18, .62
    steps = 14
    wave = lambda f: .13 * f * math.sin(f * 7.5 - at * TAU)
    mesh = bpy.data.meshes.new('flag')
    form = bmesh.new()
    rows = [[form.verts.new((.1 + wide * k / steps, -.35 * wave(k / steps) * 2, .28 + (tall * (1 - .28 * k / steps) * (v / 4 - .5)) + .38 + wave(k / steps))) for k in range(steps + 1)] for v in range(5)]
    for low, high in zip(rows, rows[1:]):
        for k in range(steps):
            form.faces.new((low[k], low[k + 1], high[k + 1], high[k]))
    form.to_mesh(mesh)
    form.free()
    import kit
    cloth_part = kit._object('flag', mesh, cloth(t['cloth'] if t['cloth'] != t['roof'] else GOLD))
    thick = cloth_part.modifiers.new('thick', 'SOLIDIFY')
    thick.thickness = .06
    return [cloth_part, limb((.06, 0, -.1), (.06, 0, 1.02), .045, .04, mat(DARKWOOD, .6)), ball((.06, 0, 1.05), .075, gear.gilt())]


def kite(color, second):
    """A kite with a tail of bows. 56 by 104 street pixels, hung from its middle."""
    shape = [(0, .95), (.62, .22), (0, -.85), (-.62, .22)]
    parts = [slab((0, 0, 0), shape, .07, cloth(color), bevel=.02)]
    parts += [slab((0, -.05, 0), [(0, .82), (.5, .2), (0, .2)], .04, cloth(second), bevel=.01), slab((0, -.05, 0), [(0, .12), (0, -.7), (-.5, .12)], .04, cloth(second), bevel=.01)]
    line = [(0, 0, -.85), (.22, 0, -1.2), (-.2, 0, -1.55), (.14, 0, -1.95)]
    parts.append(tube(line, .022, mat('#fff3d6', .7)))
    for (x, y, z), c in zip(((.12, 0, -1.16), (-.1, 0, -1.5), (.1, 0, -1.84)), (second, color, second)):
        parts += [ball((x + d * .1, -.03, z), (.1, .04, .065), cloth(c), (0, d * 20, 0)) for d in (-1, 1)]
    return moved(parts, (0, 0, 0), (0, 16, 0))


def clouds():
    """A strip of clouds, 720 by 84 street pixels, that joins up with itself."""
    _dice.seed(9)
    parts = []
    for cx, up, s in ((2.6, 1.1, 1.0), (10.2, 1.5, .7), (17.0, 1.05, 1.15)):
        for dx, dz, r in ((-1.2, 0, .5), (-.45, .3, .72), (.45, .24, .66), (1.2, 0, .46), (0, -.08, .62), (1.75, -.12, .28), (-1.7, -.1, .3)):
            parts.append(ball((cx + dx * s, 0, up + dz * s), (r * s * 1.15, r * s * .7, r * s), mat('#ffffff', .95, 0, .1)))
    return parts


# --- Battle grounds ------------------------------------------------------------------------------
# One unit is one tile here. Column c lies between x = c and c + 1, row r between y = -r and -r - 1.
# The page stretches the picture so tiles become squares again, and the camera of the fight
# squashes them back, so TILT in render_places.py matches the angle a fight is usually seen from.

COLUMNS, ROWS, LEFT, ABOVE = 24, 12.6, 8, 3.6


def soft_mat(first, second, scale):
    return ground_mat(first, second, scale, 1.1)


def board(light, dark, gap=0.0, high=.06, bevel=.03, uneven=0.0):
    """The 8 by 8 tiles units stand on, in two close shades."""
    parts = []
    for row in range(8):
        for column in range(8):
            material = (dark if (row + column) % 2 else light)
            parts.append(box((column + .5, -row - .5, -high / 2 + between(-uneven, uneven)), (1 - gap, 1 - gap, high), material if not isinstance(material, tuple) else _dice.choice(material), bevel=bevel))
    return parts


def ground(kind):
    _dice.seed(21)
    return {'field': field_ground, 'ring': ring_ground, 'cellar': cellar_ground}[kind]()


def field_ground():
    """A sunny clearing with a hedge and trees behind it."""
    t = THEMES[1]
    parts = [sheet([(-10, 6), (18, 6), (18, -11), (-10, -11)], -.002, .3, soft_mat('#7cb851', '#70ad48', .5), .02)]
    parts += board(soft_mat('#8dc75c', '#86c057', .8), soft_mat('#7ab650', '#74af4b', .8), high=.02, bevel=.0015)
    for _ in range(26):  # Little marks inside the board stay low and pale.
        x, y = between(.1, 7.9), -between(.15, 7.9)
        parts += tuft((x, y, 0), between(.12, .19), tint('#6fb63c', between(-.05, .15)))
    for _ in range(16):
        x, y = between(.1, 7.9), -between(.3, 7.9)
        parts += flower((x, y, 0), between(.05, .07), _dice.choice(('#ffffff', '#ffe680')))
    greens = ('#5cb83f', '#4fae44', '#68c04a')
    x = -8.4
    while x < 16.6:
        parts += tree((x, between(2.3, 2.8), 0), between(.54, .66), _dice.choice(greens + ('#ff9fc4',)), _dice.choice((None, None, '#ffffff')))
        x += between(1.15, 1.7)
    x = -8.4
    while x < 16.6:
        parts += bush((x, between(1.05, 1.45), 0), between(.42, .56), _dice.choice(greens), _dice.choice((None, '#ffffff', '#ffd9ec', None)))
        x += between(.72, 1.0)
    parts += fence((-8.4, .56, 0), (2.2, .56, 0), tint(WOOD, .15), .5, .8) + fence((4.9, .56, 0), (16.4, .56, 0), tint(WOOD, .15), .5, .8)
    parts += rock((3.5, .62, 0), .34, t['rock'], '#7cc957') + bellflower((2.75, .5, 0), .34, '#7d86ff') + bellflower((4.3, .5, 0), .3, '#9a7dff')
    # Beyond the sides: bushes, rocks and flowers, thicker further out.
    for side in (-1, 1):
        for _ in range(26):
            out = between(1.1, 8) ** 1.0
            x, y = (-out if side < 0 else 8 + out), -between(-.2, 8.8)
            pick = _dice.random()
            if pick < .34:
                parts += bush((x, y, 0), between(.26, .46), _dice.choice(greens), _dice.choice((None, '#ffffff', '#ffd9ec')))
            elif pick < .5:
                parts += rock((x, y, 0), between(.2, .34), t['rock'], '#7cc957')
            elif pick < .7:
                parts += bellflower((x, y, 0), between(.24, .34), _dice.choice(('#7d86ff', '#9a7dff')))
            else:
                parts += tuft((x, y, 0), between(.2, .3), '#6fb63c') + flower((x + .2, y, 0), .1, _dice.choice(('#ffffff', '#ffe680', '#ff8fb0')))
    return parts


def flame(at, size=1.0):
    """A plump drop of fire, yellow at its heart."""
    drop = [(0, 0), (.13, .03), (.2, .16), (.17, .3), (.08, .46), (0, .62)]
    x, y, z = at
    return [lathe((x, y, z), [(r * size, h * size) for r, h in drop], mat('#ff7d1c', .4, 0, 1.25), smooth=0), lathe((x, y - .13 * size, z - .02 * size), [(r * size * .62, h * size * .6) for r, h in drop], mat('#ffd23a', .4, 0, 1.7), smooth=0)]


def shield(at, color, size=.34, rot=(90, 0, 0)):
    return moved([lathe((0, 0, 0), [(size, 0), (size, .07), (size * .86, .1)], gear.gilt()), lathe((0, 0, 0), [(size * .8, .08), (size * .5, .14), (0, .16)], mat(color, .45)), ball((0, 0, .15), size * .2, gear.gilt())], at, rot)


def banner(at, color, wide=.62, tall=1.05, sign=GOLD):
    x, y, z = at
    return [slab((x, y, z), [(-wide / 2, 0), (wide / 2, 0), (wide / 2, -tall), (0, -tall * .78), (-wide / 2, -tall)], .06, cloth(color), bevel=.02), slab((x, y - .035, z), [(-wide * .4, -.06), (wide * .4, -.06), (wide * .4, -.16), (-wide * .4, -.16)], .03, gear.gilt(), bevel=.01), star((x, y - .06, z - tall * .45), wide * .28, .05, sign), limb((x - wide * .62, y, z + .02), (x + wide * .62, y, z + .02), .045, .045, mat(DARKWOOD, .6))]


def brazier(at, size=1.0):
    x, y, z = at
    s = size
    return [lathe((x, y, z), [(.26 * s, 0), (.12 * s, .1 * s), (.09 * s, .5 * s), (.3 * s, .72 * s), (.32 * s, .82 * s), (.25 * s, .8 * s)], gear.steel('#8d99ad'))] + flame((x, y, z + .74 * s), 1.05 * s)


def ring_ground():
    """A sand ring for Duels: a painted palisade with shields and banners behind it."""
    parts = [sheet([(-10, 6), (18, 6), (18, -11), (-10, -11)], -.05, .3, soft_mat('#d9b67c', '#cfaa70', .5), .02)]
    parts += board(soft_mat('#ecd3a0', '#e6cb97', .8), soft_mat('#dcbf8a', '#d5b680', .8), high=.03, bevel=.006)
    # A low rim of pale stones around the fighting floor.
    rim = '#d8cdbf'
    for i in range(20):
        x = -1.5 + i * .5 + 1.0
        if x < 8.7:
            parts.append(box((x + .06, .3, .06), (.47, .34, .22), mat(tint(rim, between(-.1, .12)), .8), (0, 0, between(-3, 3)), bevel=.07))
    for side in (-.45, 8.45):
        for i in range(17):
            parts.append(box((side, .25 - i * .52, .05), (.32, .48, .18), mat(tint(rim, between(-.1, .12)), .8), (0, 0, between(-3, 3)), bevel=.07))
    for _ in range(22):
        x, y = between(.2, 7.8), -between(.2, 7.8)
        parts.append(ball((x, y, 0), (between(.05, .1), between(.04, .08), .025), mat(tint('#d3ab68', between(-.05, .2)), .9)))
    # The palisade
    colors = ('#e8513f', '#3b93ea')
    x, i = -8.4, 0
    while x < 16.6:
        tall = 1.55 + .1 * (i % 2)
        parts.append(lathe((x, 1.35, 0), [(.19, 0), (.19, tall), (.02, tall + .26)], mat(tint(WOOD, between(-.06, .2)), .7), segments=14))
        x, i = x + .37, i + 1
    for z in (.4, 1.2):
        parts.append(box((4, 1.14, z), (26, .12, .17), mat(DARKWOOD, .65), bevel=.04))
    for i, x in enumerate([-7.2 + k * 1.6 for k in range(15)]):
        if i % 2:
            parts += shield((x, 1.02, .82), colors[(i // 2) % 2], .36)
        else:
            parts += banner((x, 1.0, 1.42), colors[(i // 2) % 2], .66, 1.1)
    for x in (-2.35, .4, 3.2, 4.8, 7.6, 10.35):
        parts += brazier((x, .72, 0), .82)
    for i, x in enumerate([-8 + k * 1.9 for k in range(14)]):
        parts += tent((x, between(2.7, 3.1), 0), ('#e8513f', '#ffc53d', '#3b93ea', '#fff3d6')[i % 4], between(-20, 20), .72)
    # Beyond the sides
    for side in (-1, 1):
        for k in range(5):
            x = 4 + side * (6.4 + k * 1.35)
            y = -between(.4, 7.8)
            parts += _dice.choice((lambda: barrel((x, y, 0), .8) + barrel((x + .5, y - .3, 0), .7), lambda: crate((x, y, 0), .55, 20) + crate((x + .1, y + .1, .55), .4, -10), lambda: target((x, y, 0), .8, side * -30), lambda: brazier((x, y, 0), .8)))()
        x = 4 + side * 5.3
        parts += fence((x, .5, 0), (x, -9, 0), WOOD, .55, 1.0)
    return parts


def cellar_ground():
    """A cosy vaulted hall: warm flagstones, a brick wall, torches, barrels and a chest."""
    light, dark = ('#ead2ac', '#e4caa2', '#eed7b3'), ('#d5b68e', '#cfae86', '#dabc96')
    parts = [sheet([(-10, 6), (18, 6), (18, -11), (-10, -11)], -.07, .3, mat('#c39f7e', .9), .02)]
    parts += board(tuple(mat(c, .7) for c in light), tuple(mat(c, .7) for c in dark), .03, .1, .035, .006)
    for row in range(-1, 9):
        for column in range(-9, 17):
            if row in range(0, 8) and column in range(0, 8):
                continue
            parts.append(box((column + .5, -row - .5, -.07), (.97, .97, .1), mat(_dice.choice(('#c0a07f', '#b99877', '#c7a888') if (row + column) % 2 else ('#cfb08d', '#c8a885')), .75), bevel=.045))
    # The wall: big soft blocks
    wall = '#c39a80'
    parts.append(box((4, 1.5, 1.6), (27, .5, 3.6), mat(tint(wall, -.35), .8), bevel=.05))
    for level in range(6):
        x = -9 + (level % 2) * .55
        while x < 17:
            wide = between(.85, 1.25)
            parts.append(box((x + wide / 2, 1.2, .32 + level * .58), (wide - .05, .28, .53), mat(tint(wall, between(-.1, .2)), .8), bevel=.08))
            x += wide
    parts.append(box((4, 1.02, .1), (27, .3, .26), mat(tint(wall, .3), .75), bevel=.07))
    # Pillars, torches, and banners between them
    for x in (-5.1, -1.35, 2.35, 5.65, 9.35, 13.1):
        parts += [box((x, .85, .2), (.95, .6, .42), mat('#e6d0bd', .7), bevel=.09), box((x, .92, 1.8), (.66, .46, 3.2), mat('#d9beac', .7), bevel=.1), box((x, .88, 1.55), (.76, .54, .16), mat('#ffc53d', .35, .25), bevel=.04)]
    torches = (-3.2, .5, 4.0, 7.5, 11.2)
    for x in torches:
        parts += [limb((x, .95, .85), (x, .72, 1.3), .05, .08, mat(DARKWOOD, .6)), lathe((x, .7, 1.28), [(.1, 0), (.17, .13), (.15, .15)], gear.gilt())] + flame((x, .68, 1.38), .95)
        light_data = bpy.data.lights.new('torch', 'POINT')
        light_data.energy, light_data.color, light_data.shadow_soft_size = 60, (1, .62, .28), .5
        glow = bpy.data.objects.new('torch', light_data)
        bpy.context.collection.objects.link(glow)
        glow.location = (x, .1, 1.75)
    for x, c in ((-6.9, '#3b93ea'), (1.42, '#e8513f'), (6.58, '#3b93ea'), (-2.25, '#8f66dd'), (10.25, '#e8513f'), (14.6, '#8f66dd')):
        parts += banner((x, 1.0, 1.95), c, .62, 1.15)
    # Stores along the wall
    parts += barrel((-.55, .55, 0), .85) + barrel((-.12, .62, 0), .75) + crate((8.4, .5, 0), .55, 8) + crate((8.42, .52, .55), .42, -14) + sack((7.95, .45, 0), '#d9a765', .9)
    parts += [box((4.85, .52, .2), (.8, .5, .38), mat('#b86b3a', .6), bevel=.05), limb((4.47, .52, .42), (5.23, .52, .42), .24, .24, mat('#c97a44', .6)), box((4.85, .27, .36), (.17, .06, .22), gear.gilt(), bevel=.03)] + [box((4.85 + d, .5, .34), (.09, .56, .6), gear.gilt(), bevel=.03) for d in (-.3, .3)]
    parts += coins((5.5, .42, 0), 3, .13) + coins((4.3, .45, 0), 2, .12) + potion((2.9, .5, 0), '#4fb4ff', .6) + potion((3.12, .42, 0), '#ff5a6e', .5)
    for side in (-1, 1):
        for k, y in enumerate((-1.6, -4.4, -7.2)):
            x = 4 + side * 6.2
            parts += [box((x, y, .14), (.95, .95, .3), mat('#e6d0bd', .7), bevel=.1), box((x, y, .5), (.66, .66, .5), mat('#d9beac', .7), bevel=.09), box((x, y, .8), (.82, .82, .16), mat('#f0dcc8', .7), bevel=.06)] + flame((x, y, .84), 1.15)
            parts += (barrel((x + side * 1.2, y - .5, 0), .9) + barrel((x + side * 1.8, y - .2, 0), .8)) if k % 2 else (crate((x + side * 1.3, y - .4, 0), .7, 14) + sack((x + side * 2.0, y - .6, 0), '#d9a765', 1.0))
    return parts
