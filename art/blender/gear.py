"""Weapons and carried things. Each is built upright at the origin, gripped at (0, 0, 0)."""
from kit import *

WOOD, DARKWOOD, STEEL, GOLD, LEATHER = '#a9683a', '#7a4628', '#c9d6e6', '#ffc53d', '#8a5230'


def steel(color=STEEL):
    return mat(color, 0.28, 0.35)


def gilt(color=GOLD):
    return mat(color, 0.3, 0.3)


def pole(low, high, radius=0.035, color=WOOD):
    return limb((0, 0, low), (0, 0, high), radius, radius, mat(color, 0.6))


def sword(blade=STEEL, guard=GOLD, grip=LEATHER, length=0.95, width=0.1):
    w = width
    return [
        slab((0, 0, 0), [(-w, .16), (-w, length - .16), (0, length + .06), (w, length - .16), (w, .16)], 0.06, steel(blade), bevel=0.028),
        slab((0, 0, 0), [(-w * .26, .2), (-w * .26, length - .24), (0, length - .14), (w * .26, length - .24), (w * .26, .2)], 0.085, steel('#eef5ff'), bevel=0.01),
        box((0, 0, .14), (.36, .1, .085), gilt(guard), bevel=0.035),
        limb((0, 0, -.12), (0, 0, .12), .042, .042, mat(grip, 0.7)),
        ball((0, 0, -.17), .065, gilt(guard)),
    ]


def dagger(blade=STEEL, guard=GOLD, grip=LEATHER):
    return sword(blade, guard, grip, 0.52, 0.075)


def axe(head=STEEL, wood=WOOD, double=False, length=0.85):
    blade = [(.02, .0), (.2, -.17), (.33, -.2), (.4, 0), (.33, .2), (.2, .17)]
    parts = [pole(-.25, length, .042, wood), slab((0, 0, length - .14), blade, .085, steel(head), bevel=.032), box((0, 0, length - .14), (.13, .13, .2), gilt(), bevel=.03)]
    if double:
        parts.append(slab((0, 0, length - .14), [(-x, z) for x, z in blade], .085, steel(head), bevel=.032))
    else:
        parts.append(ball((-.09, 0, length - .14), .06, steel(head)))
    return parts


def hammer(head=STEEL, wood=WOOD, band=GOLD, length=0.85, size=1.0):
    return [
        pole(-.25, length, .045, wood),
        box((0, 0, length), (.5 * size, .27 * size, .27 * size), steel(head), bevel=.05),
        box((0, 0, length), (.12 * size, .3 * size, .3 * size), gilt(band), bevel=.03),
    ]


def mace(head=STEEL, wood=WOOD, length=0.7):
    parts = [pole(-.22, length, .04, wood), ball((0, 0, length), .16, steel(head))]
    for i in range(6):
        a = i / 6 * TAU
        parts.append(slab((math.cos(a) * .14, math.sin(a) * .14, length), [(-.03, -.13), (.08, -.08), (.11, 0), (.08, .08), (-.03, .13)], .05, gilt(), (0, 0, math.degrees(a)), bevel=.015))
    return parts


def spear(head=STEEL, wood=WOOD, ribbon='#e5483c', length=1.25):
    return [
        pole(-.65, length, .034, wood),
        slab((0, 0, length), [(-.05, -.04), (-.1, .1), (0, .36), (.1, .1), (.05, -.04)], .06, steel(head), bevel=.025),
        lathe((0, 0, length - .08), [(.05, -.05), (.066, 0), (.05, .05)], gilt()),
        slab((0, -.02, length - .15), [(0, 0), (.2, -.05), (.12, -.13), (.22, -.24), (.01, -.12)], .03, mat(ribbon, .7), bevel=.01) if ribbon else None,
    ]


def pitchfork(head=STEEL, wood=WOOD, length=1.1):
    return [pole(-.6, length, .034, wood), box((0, 0, length), (.34, .05, .05), steel(head), bevel=.02)] + [limb((x, 0, length), (x, 0, length + .3), .026, .012, steel(head)) for x in (-.15, 0, .15)]


def staff(orb='#56d6ff', wood=WOOD, trim=GOLD, length=1.2, style='orb'):
    parts = [pole(-.65, length, .038, wood)]
    if style == 'orb':
        parts += [ball((0, 0, length + .17), .13, mat(orb, .15, 0, 1.1))]
        parts += [tube([(0, 0, length - .06), (s * .13, 0, length + .02), (s * .19, 0, length + .16), (s * .11, 0, length + .3)], .032, gilt(trim), [1, 1, .9, .3]) for s in (-1, 1)]
    elif style == 'leaf':
        parts += [tube([(0, 0, length - .1), (-.12, 0, length + .06), (0, 0, length + .24), (.14, 0, length + .1), (.04, 0, length + .06)], .036, mat(wood, .6), [1, 1, .9, .7, .4])]
        parts += [slab((x, -.03, length + z), [(0, 0), (.07, .06), (.06, .16), (0, .22), (-.06, .16), (-.07, .06)], .03, mat(orb, .5), (0, r, 0), bevel=.01) for x, z, r in ((-.13, .06, -50), (.12, .16, 40), (0, .24, 0))]
    elif style == 'cross':
        parts += [box((0, 0, length + .12), (.09, .07, .42), gilt(trim), bevel=.03), box((0, 0, length + .15), (.34, .07, .09), gilt(trim), bevel=.03), ball((0, -.05, length + .15), .065, mat(orb, .15, 0, 1))]
    elif style == 'bell':
        parts += [tube([(0, 0, length), (0, 0, length + .22), (.2, 0, length + .22), (.2, 0, length + .1)], .03, gilt(trim)), lathe((.2, 0, length - .1), [(.13, 0), (.11, .04), (.075, .14), (.03, .19), (0, .2)], gilt(trim)), ball((.2, 0, length - .11), .035, mat(DARKWOOD))]
    elif style == 'lantern':
        parts += [tube([(0, 0, length), (0, 0, length + .15), (.18, 0, length + .15), (.18, 0, length + .04)], .028, steel('#6d7a90'))] + moved(lantern(orb), (.18, 0, length - .14))
    return parts


def lantern(light='#ffd25e', frame='#6d7a90'):
    return [
        lathe((0, 0, 0), [(.085, -.1), (.095, 0), (.085, .1)], mat(light, .3, 0, 2.2)),
        lathe((0, 0, -.12), [(.12, -.025), (.12, .025)], steel(frame)),
        lathe((0, 0, .11), [(.125, -.02), (.09, .04), (.03, .09), (0, .095)], steel(frame)),
        *[limb((math.cos(a) * .1, math.sin(a) * .1, -.1), (math.cos(a) * .1, math.sin(a) * .1, .1), .013, .013, steel(frame)) for a in (0.78, 2.35, 3.93, 5.5)],
    ]


def bow(wood=WOOD, trim=GOLD, size=1.0):
    s = size
    return [
        tube([(-.2 * s, 0, .62 * s), (-.06 * s, 0, .56 * s), (.08 * s, 0, .32 * s), (.03 * s, 0, 0), (.08 * s, 0, -.32 * s), (-.06 * s, 0, -.56 * s), (-.2 * s, 0, -.62 * s)], .042 * s, mat(wood, .5), [.5, .8, 1.1, 1.2, 1.1, .8, .5]),
        limb((-.18 * s, 0, .6 * s), (-.18 * s, 0, -.6 * s), .009, .009, mat('#fff6df')),
        limb((.045 * s, 0, -.08), (.045 * s, 0, .08), .056, .056, gilt(trim)),
    ]


def crossbow(wood=WOOD, metal=STEEL):
    return [
        box((0, -.18, 0), (.1, .72, .1), mat(wood, .6), bevel=.03),
        tube([(-.36, -.34, 0), (-.2, -.48, 0), (0, -.52, 0), (.2, -.48, 0), (.36, -.34, 0)], .038, steel(metal), [.6, 1, 1.2, 1, .6]),
        limb((-.35, -.34, 0), (0, -.1, .04), .008, .008, mat('#fff6df')), limb((.35, -.34, 0), (0, -.1, .04), .008, .008, mat('#fff6df')),
        limb((0, -.1, .06), (0, -.66, .06), .018, .018, mat('#ffe0a0')),
    ]


def torch(wood=WOOD, length=0.55):
    return [
        pole(-.25, length, .045, wood), lathe((0, 0, length), [(.07, -.08), (.095, .05), (.07, .07)], steel('#5f6b80')),
        lathe((0, 0, length + .03), [(.0, 0), (.1, .06), (.12, .14), (.07, .27), (0, .42)], mat('#ff8a1f', .5, 0, 2.2)),
        lathe((0, -.03, length + .04), [(.0, 0), (.06, .05), (.07, .1), (.035, .19), (0, .28)], mat('#ffe066', .5, 0, 3)),
    ]


def pickaxe(head=STEEL, wood=WOOD, length=0.8):
    return [pole(-.25, length, .042, wood), tube([(-.42, 0, length - .14), (-.2, 0, length + .03), (0, 0, length + .06), (.2, 0, length + .03), (.42, 0, length - .14)], .062, steel(head), [.25, .9, 1.15, .9, .25]), box((0, 0, length + .03), (.13, .14, .14), gilt(), bevel=.03)]


def sickle(blade=STEEL, wood=WOOD):
    return [pole(-.18, .2, .045, wood), tube([(0, 0, .2), (-.16, 0, .36), (-.05, 0, .62), (.2, 0, .66), (.34, 0, .5)], .06, steel(blade), [.9, 1.1, 1.1, .8, .1])]


def broom(wood=WOOD):
    return [pole(-.5, .55, .035, wood), lathe((0, 0, .7), [(.17, .26), (.16, .1), (.07, -.1), (.05, -.14)][::-1], mat('#f2c55c', .8)), lathe((0, 0, .6), [(.08, -.03), (.09, .03)], mat('#e5483c'))]


def banner(cloth='#e5483c', mark=GOLD, wood=WOOD, length=1.45):
    return [
        pole(-.65, length, .036, wood), ball((0, 0, length + .04), .065, gilt()), limb((0, 0, length - .1), (.55, 0, length - .1), .026, .026, mat(wood, .6)),
        slab((.29, 0, length - .42), [(-.24, .3), (-.24, -.3), (0, -.17), (.24, -.3), (.24, .3)], .045, mat(cloth, .75), bevel=.015),
        slab((.29, -.03, length - .37), [(0, .13), (.11, 0), (0, -.13), (-.11, 0)], .03, gilt(mark), bevel=.01),
    ]


def shield(face='#3f8cff', rim=GOLD, mark='#ffffff', style='kite'):
    """Held in front: faces -Y."""
    if style == 'round':
        return [
            lathe((0, 0, 0), [(.0, -.05), (.36, -.03), (.36, .03), (.2, .07), (0, .09)], mat(face, .5), (90, 0, 0)),
            lathe((0, 0, 0), [(.33, -.05), (.4, -.05), (.4, .05), (.33, .05)], steel(rim) if rim != GOLD else gilt(rim), (90, 0, 0)),
            ball((0, -.09, 0), (.11, .07, .11), gilt(rim)),
        ]
    shape = {
        'kite': [(-.31, .36), (0, .43), (.31, .36), (.33, .02), (.2, -.28), (0, -.47), (-.2, -.28), (-.33, .02)],
        'tower': [(-.29, .5), (0, .56), (.29, .5), (.29, -.44), (0, -.52), (-.29, -.44)],
    }[style]
    inner = [(x * .8, z * .82) for x, z in shape]
    return [
        slab((0, .02, 0), shape, .09, gilt(rim) if rim == GOLD else steel(rim), bevel=.03), slab((0, -.035, 0), inner, .07, mat(face, .45), bevel=.025),
        slab((0, -.08, .02), [(0, .22), (.055, .06), (.17, .0), (.055, -.06), (0, -.22), (-.055, -.06), (-.17, 0), (-.055, .06)], .04, mat(mark, .4), bevel=.015),
    ]


def book(cover='#7b4dd8', trim=GOLD):
    return [box((0, 0, 0), (.36, .1, .46), mat(cover, .5), bevel=.03), box((.02, 0, 0), (.33, .075, .42), mat('#fff3d6', .8), bevel=.01), box((.0, -.055, 0), (.13, .02, .16), gilt(trim), bevel=.01), box((-.165, 0, 0), (.045, .125, .47), gilt(trim), bevel=.02)]


def flask(liquid='#ff4d5e', size=1.0, glass='#dff4ff', cork=WOOD):
    s = size
    return [
        lathe((0, 0, 0), [(0, -.2 * s), (.13 * s, -.19 * s), (.2 * s, -.08 * s), (.19 * s, .04 * s), (.09 * s, .14 * s), (.07 * s, .17 * s)], mat(liquid, .12, 0, .25)),
        lathe((0, 0, 0), [(.07 * s, .15 * s), (.07 * s, .25 * s), (.095 * s, .26 * s), (.095 * s, .3 * s)], mat(glass, .1)),
        lathe((0, 0, 0), [(.06 * s, .28 * s), (.07 * s, .38 * s)], mat(cork, .8)),
        ball((-.08 * s, -.155 * s, .01 * s), (.03 * s, .02 * s, .06 * s), mat('#ffffff', .1, 0, 1), (0, 25, 0)),
    ]


def bag(cloth='#c98a4b', strap=LEATHER):
    return [ball((0, 0, 0), (.24, .17, .23), mat(cloth, .8)), lathe((0, 0, .18), [(.1, 0), (.07, .05), (.12, .13)], mat(cloth, .8)), lathe((0, 0, .22), [(.085, -.02), (.085, .02)], mat(strap, .7))]


def pack(cloth='#b9713a', roll='#5fa36a'):
    return [box((0, 0, 0), (.44, .24, .48), mat(cloth, .75), bevel=.09), box((0, .13, -.08), (.28, .08, .22), mat(LEATHER, .75), bevel=.04), limb((-.24, .02, .3), (.24, .02, .3), .1, .1, mat(roll, .8))]


def quiver(leather=LEATHER, feather='#e5483c'):
    return [lathe((0, 0, 0), [(.08, -.3), (.11, .22), (.12, .24)], mat(leather, .7))] + [item for x in (-.05, .05) for item in (limb((x, 0, .2), (x, 0, .4), .012, .012, mat(WOOD)), slab((x, 0, .4), [(-.035, -.07), (-.035, .06), (0, .09), (.035, .06), (.035, -.07)], .02, mat(feather), bevel=0))]
