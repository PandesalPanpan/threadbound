"""Every person in the game. One entry per name in the character library.

Each is told apart by outline first (hat, build, what they carry), then by colour.
"""
from people import *
from people import _body, _light, _spark
from heads import _fluff, _loop, _ring
from kit import _turned

MODELS, MOVES_BY_NAME, FRAME = {}, {}, {}
MOVES = PEOPLE_MOVES
NAVY, SKY, TEAL, GRASS, LEAF, SUN, AMBER, RUST, ROSE, WINE, PLUM, LILAC, CREAM, WHITE, SAND, SLATE, COAL = (
    '#2f55b8', '#4aa8f5', '#1fa39a', '#5cb947', '#2f8f4d', '#ffcb3d', '#f79a2b', '#c9552b', '#e84a54', '#a32f4a', '#7a46c4', '#b08cf0', '#fff0d2', '#ffffff', '#e3b878', '#5a6a86', '#3a3f55')


def model(name, attack=slash, tall=None):
    def keep(build):
        def tidy():
            # Shapes tried and not used would stand still in the picture while the figure moves.
            rig = build()
            for spare in [obj for obj in bpy.data.objects if obj.type != 'EMPTY' and obj.parent is None]:
                bpy.data.objects.remove(spare)
            return rig
        MODELS[name] = tidy
        MOVES_BY_NAME[name] = {'idle': person_idle, 'walk': person_walk, 'attack': attack}
        if tall:
            FRAME[name] = tall
        return build
    return keep


# --- Small things people wear, placed on a finished figure ------------------------------------

BLADE = ((-.55, -.22, .74), (34, -22, 0))          # A one-handed weapon at rest.
STAFF = ((-.54, -.27, .80), (4, -5, 0))            # A staff standing beside its owner.
CARRY = ((-.42, -.32, .70), (10, 56, 0))           # A long weapon across the body, both hands.
READY = ((-.50, -.28, .78), (-80, 0, 10))         # A crossbow against the shoulder, pointing up.
GUARD = ((.50, -.34, .86), (0, 0, 14))             # A shield, or an open palm, in front.


def pouch(rig, x, color=LEATHER, z=.555, size=1.0, flap=GOLD):
    y = rig.front(.62, .055, x)
    s = size
    group(rig, 'hips', *moved([box((0, 0, 0), (.15 * s, .10 * s, .14 * s), cloth(color, .6), bevel=.03 * s), box((0, -.012 * s, .035 * s), (.16 * s, .105 * s, .07 * s), cloth(color, .55, .7, .95), bevel=.025 * s), ball((0, -.066 * s, .012 * s), .02 * s, gilt(flap))], (x, y, z), (0, 0, math.degrees(math.atan2(x, -y)))))


def satchel(rig, color=LEATHER, side=1, size=1.0, mark=None, strap=None):
    """A shoulder bag resting on one hip."""
    x = side * (rig.trunk[0][0] + .10)
    group(rig, 'chest', tube([(-side * .20 * rig.sh, .05, 1.165), (-side * .17 * rig.sh, rig.front(1.06, .02, .17 * rig.sh), 1.06), (0, rig.front(.92, .03), .92), (side * .17, rig.front(.78, .03, .17), .78), (x * .98, -.10, .66)], .026, cloth(strap or color, .6)))
    bag = [box((0, 0, 0), (.30 * size, .16, .26 * size), cloth(color, .7), bevel=.05), box((0, -.03, .05 * size), (.31 * size, .14, .17 * size), cloth(color, .6, .7, .98), bevel=.045)]
    bag += [slab((0, -.115, .03), mark[1], .03, clean(mark[0], .6), bevel=.008)] if mark else [ball((0, -.105, -.02), .026, gilt())]
    group(rig, 'hips', *moved(bag, (x, -.12, .56), (0, side * -4, side * 40)))


HEART = [(0, -.075), (.075, .005), (.068, .05), (.036, .066), (0, .04), (-.036, .066), (-.068, .05), (-.075, .005)]
LEAF_MARK = [(0, -.085), (.05, -.02), (.045, .04), (0, .09), (-.045, .04), (-.05, -.02)]
DIAMOND = [(0, -.09), (.065, 0), (0, .09), (-.065, 0)]
SUNNY = [(math.sin(i / 16 * TAU) * (.085 if i % 2 == 0 else .05), math.cos(i / 16 * TAU) * (.085 if i % 2 == 0 else .05)) for i in range(16)]


def emblem(rig, shape, color, z=.90, size=1.0, bone='chest', out=.035):
    group(rig, bone, slab((0, rig.front(z, out), z), [(x * size, h * size) for x, h in shape], .035, gilt(color) if color == GOLD else clean(color, .5), (-4, 0, 0), bevel=.012))


def tabard(rig, color, edge=GOLD, low=.30, wide=.17):
    """A long cloth front with a coloured edge."""
    hips = rig.trunk[0][0]
    for bone, points in (('chest', [(wide * 1.12, 1.07), (wide * 1.1, .84), (wide, .66)]), ('hips', [(wide * 1.0, .60), (wide * 1.25, low)])):
        low_y = -hips * 1.40 if bone == 'hips' else None
        mesh_points = [(x, h) for x, h in points]
        outline = mesh_points + [(-x, h) for x, h in reversed(mesh_points)]
        top_h, bottom_h = points[0][1], points[-1][1]
        middle = (top_h + bottom_h) / 2
        y0, y1 = (rig.front(top_h - .02, .03), rig.front(bottom_h + .01, .035)) if bone == 'chest' else (-hips * 1.02, low_y)
        slope = math.degrees(math.atan2(y1 - y0, top_h - bottom_h))
        for grow, color_, out in ((1.13, edge, .0), (1.0, color, -.018)):
            group(rig, bone, slab((0, (y0 + y1) / 2 + out, middle), [(x * grow, (h - middle) * (1.03 if grow > 1 and bone == 'hips' else 1)) for x, h in outline], .05, (gilt() if color_ == GOLD else cloth(color_)), (slope, 0, 0), bevel=.015))


def apron(rig, color, pocket=None, low=.34):
    hips = rig.trunk[0][0]
    group(rig, 'chest', slab((0, rig.front(.86, .02), .85), [(-.13, .17), (.13, .17), (.19, -.20), (-.19, -.20)], .06, cloth(color), (-6, 0, 0), bevel=.022))
    group(rig, 'hips', slab((0, -hips * 1.24, .46), [(-.19, .16), (.19, .16), (.25, -.15), (-.25, -.15)], .055, cloth(color), (-20, 0, 0), bevel=.022))
    if pocket:
        group(rig, 'hips', slab((0, -hips * 1.24 - .035, .44), [(-.09, .055), (.09, .055), (.08, -.06), (-.08, -.06)], .04, cloth(pocket), (-20, 0, 0), bevel=.015))


def sash(rig, color, tails=True):
    r = max(radius for radius, z in rig.trunk if z < .70)
    group(rig, 'hips', lathe((0, 0, 0), [(r * .98, .57), (r * 1.09, .585), (r * 1.10, .67), (r * .98, .685)], cloth(color, .8), segments=48, squash=(1, .88)))
    if tails:
        y = rig.front(.60, .09, .16)
        group(rig, 'hips', ball((.16, y, .62), .055, cloth(color, .8)), slab((.18, y - .02, .47), [(-.05, .13), (.04, .13), (.075, -.13), (-.03, -.16)], .04, cloth(color, .8), (-8, -8, 14), bevel=.015), slab((.11, y - .03, .50), [(-.04, .10), (.04, .10), (.03, -.10), (-.05, -.08)], .04, cloth(color, .8), (-10, 6, 14), bevel=.015))


def beads(rig, color, count=11, big=None, r=.034):
    points = []
    for i in range(count):
        a = (i / (count - 1) - .5) * 2.5
        x, z = math.sin(a) * .21, 1.15 - .24 * math.cos(a) ** 1.0 * (1 if abs(a) < 1.57 else 0) if abs(a) < 1.57 else 1.15
        points.append((x, rig.front(min(1.12, z), .035, min(abs(x), .19)), z))
    group(rig, 'chest', *[ball(point, r, clean(color, .35)) for point in points])
    if big:
        x, y, z = points[count // 2]
        group(rig, 'chest', ball((0, y - .02, z - .07), .06, clean(big, .15, .5)), *moved([_ring(.062, .014, GOLD)], (0, y - .02, z - .07), (90, 0, 0)))


def backpack(rig, color='#b9713a', roll=GRASS, size=1.0, y=.40, z=.93):
    s = size
    parts = [box((0, 0, 0), (.50 * s, .26 * s, .50 * s), cloth(color), bevel=.10 * s), box((0, .10 * s, -.07 * s), (.34 * s, .14 * s, .24 * s), cloth(color, .7, .7, .95), bevel=.05 * s), box((0, .02, .17 * s), (.52 * s, .27 * s, .16 * s), cloth(color, .6, .68, .92), bevel=.06 * s),
             limb((-.29 * s, .0, .34 * s), (.29 * s, .0, .34 * s), .11 * s, .11 * s, cloth(roll, .85))] + [_turned(_ring(.112 * s, .018, LEATHER, False), (x * s, 0, .34 * s), (0, 90, 0)) for x in (-.17, .17)]
    group(rig, 'chest', *moved(parts, (0, y, z)))
    for side in (-1, 1):
        x = side * .175 * rig.sh
        group(rig, 'chest', tube([(x, .20, 1.10), (x, .02, 1.185), (x, rig.front(1.08, .02, abs(x)), 1.08), (x * 1.04, rig.front(.92, .025, abs(x)), .92), (x * 1.15, rig.front(.78, .02, abs(x)) * .8, .76)], .032, cloth(LEATHER, .6)))


def quiver_back(rig, leather=LEATHER, feather='#e5483c', x=-.08):
    arrows = [item for i, (a, b) in enumerate(((-.05, .02), (.04, -.03), (.0, .05), (.06, .04))) for item in (limb((a, b, .2), (a * 1.3, b * 1.3, .46), .013, .013, mat(WOOD)), *[slab((a * 1.3, b * 1.3, .44), [(-.045, -.08), (-.045, .05), (0, .09), (.045, .05), (.045, -.08)], .014, clean(feather, .7), (0, 0, turn), bevel=0) for turn in (0, 90)])]
    group(rig, 'chest', *moved([lathe((0, 0, 0), [(.085, -.34), (.10, -.30), (.125, .22), (.14, .24), (.14, .30), (.11, .30)], cloth(leather, .6)), lathe((0, 0, -.20), [(.105, -.02), (.118, 0), (.105, .02)], gilt()), *arrows], (x, .33, .96), (6, -26, 0)))


def fur(rig, color, both=True):
    around = [(math.cos(a) * .30 * rig.sh, math.sin(a) * .235 + .01, 1.13 + .02 * math.sin(a)) for a in [i / 15 * TAU for i in range(15)]]
    group(rig, 'chest', _fluff(around, .085, color))


def tooth_belt(rig):
    for x in (-.17, -.08, .08, .17):
        group(rig, 'hips', limb((x, rig.front(.60, .06, x), .60), (x, rig.front(.60, .09, x), .50), .026, .005, clean('#fff3da', .5)))


def earrings(rig, color=GOLD):
    group(rig, 'head', *[item for s in (-1, 1) for item in moved([_ring(.042, .012, color)], (s * .372, -.01, Z - .125), (90, 0, 60))])


def flame(size=1.0, at=(0, 0, 0)):
    """Three clean tongues of light, the brighter ones nearer the viewer."""
    s, parts = size, []
    for scale, near, low, tone in ((1, 0, 0, '#ff7a1a'), (.68, .085, .01, '#ffb52e'), (.38, .150, .03, '#fff2a8')):
        k, x, y = s * scale, -.47 * near * s, -.88 * near * s
        parts.append(lathe((x, y, low * s), _soft([(0, 0), (.12 * k, .05 * k), (.145 * k, .14 * k), (.095 * k, .28 * k), (.035 * k, .41 * k), (0, .48 * k)]), _light(tone), smooth=0))
        if scale > .5:
            parts += [tube([(x + side * .06 * k, y, (low + .10 * scale) * s), (x + side * .13 * k, y, (low + .20 * scale) * s), (x + side * .15 * k, y, (low + tall * scale) * s)], .055 * k, _light(tone), [1, .9, .05]) for side, tall in ((1, .36), (-1, .30))]
    return moved(parts, at)


def leaf_staff(glow='#7ff0b8', leaf='#4fb85a', wood='#a9683a', length=.98):
    """A crook with leaves grown round a small light."""
    parts = [pole(-.65, length, .040, wood), tube([(0, 0, length - .08), (-.03, 0, length + .06), (-.15, 0, length + .20), (-.06, 0, length + .38), (.12, 0, length + .36), (.16, 0, length + .20)], .044, mat(wood, .6), [1, 1.1, 1, .9, .7, .35]),
             ball((.01, 0, length + .20), .085, clean(glow, .15, .9))]
    shape = [(0, 0), (.055, .06), (.06, .13), (0, .24), (-.06, .13), (-.055, .06)]
    for x, z, turn, size in ((-.15, .20, -72, 1.0), (-.09, .37, -28, 1.1), (.10, .38, 32, 1.0), (-.01, .05, 78, .9), (-.05, .08, -100, .75)):
        parts += moved([slab((0, 0, 0), shape, .04, cloth(leaf), bevel=.012), slab((0, -.02, .02), [(0, 0), (.009, .10), (0, .17), (-.009, .10)], .012, clean('#c8f59a'), bevel=0)], (x, -.02, length + z), (0, turn, 0), size)
    return parts


def _soft(points):
    from heads import _spline
    return [(max(0, r), z) for r, z in _spline(points, 5)]


def held_shield(*args, **kw):
    return moved(shield(*args, **kw), (0, -.17, 0))


def tilt_down(parts, low):
    """Slides a pole weapon so it does not dig into the ground."""
    return moved(parts, (0, 0, low))


def flat_top(parts, turn):
    return moved(parts, rot=(0, 0, turn))


# --- Hired friends and Hero looks --------------------------------------------------------------

@model('road-sellsword')
def road_sellsword():
    rig = person(skin='fair', hair='#7a4524', style='swept', mood='smirk', top='#2f7fd6', outfit='leather', trim='#ffffff', hem='#ffffff', legs='#4b4f73', scarf=ROSE, shoulder=STEEL, glove='#7a4a2c', right=sword(length=1.02, width=.105), hold=BLADE, iris='#3f7fbf', stubble='#b07a55')
    pouch(rig, .20)
    return add_slash(rig)


@model('pike-recruit', stab)
def pike_recruit():
    rig = person(skin='fair', hair='#e8762c', style='braid', fem=True, mood='eager', hat='kettle', hat_color='#cfdbea', top='#3f8cf0', outfit='gambeson', trim=SUN, hem=SUN, legs='#f3ead6', freckles=True, iris='#3f9a5a', tie=SUN, right=spear(ribbon='#ffcb3d', length=1.12), hold=((-.52, -.27, .80), (4, -5, 0)), grip=.42, both=0)
    return add_slam(rig, 1.62, '#ffffff', '#ffe27a', .85, name='spark')


@model('trail-hunter', shoot)
def trail_hunter():
    rig = person(skin='fair', hair='#f08a2e', style='short', fem=True, mood='smirk', hat='hood', hat_color='#43a84a', top='#67bd4d', outfit='leather', legs='#6b4a34', cape='#2f8f46', trim=GOLD, build='slim', iris='#3f9a5a', off=((.50, -.30, .80), (0, 0, -14)))
    longbow(rig)
    quiver_back(rig)
    return rig


@model('cutpurse-scout', twin)
def cutpurse_scout():
    rig = person(skin='olive', hair='#2c2a3a', style='bob', fem=True, mood='smirk', hat='bandana', hat_color=ROSE, top='#3c4a66', outfit='vest', undershirt='#f4ead8', legs='#2f3b55', trim=SUN, build='slim', iris='#8a5a2a', right_size=1.35, left_size=1.35, right=dagger(), left=dagger(), hold=((-.54, -.24, .78), (46, -18, 0)), off=((.54, -.24, .78), (46, 18, 0)), scarf=TEAL)
    pouch(rig, .19, SAND, size=1.15)
    earrings(rig)
    return add_slash(rig, wide=.10, radius=.58)


@model('stable-runner', guard_slash)
def stable_runner():
    lid = [lathe((0, -.19, 0), [(0, -.04), (.33, -.03), (.33, .03), (0, .05)], cloth('#c98645', .7), (90, 0, 0), segments=40), *[box((x, -.235, 0), (.012, .02, .60 - abs(x) * .8), cloth('#8a5230'), bevel=.004) for x in (-.18, -.06, .06, .18)], *moved([_ring(.33, .035, STEEL)], (0, -.19, 0), (90, 0, 0)), *moved([tube([(-.09, 0, -.12), (-.13, 0, .02), (-.08, 0, .12), (.08, 0, .12), (.13, 0, .02), (.09, 0, -.12)], .034, gilt())], (0, -.26, 0))]
    rig = person(skin='gold', hair='#ffd45a', style='spiky', mood='eager', top='#f4ead8', undershirt='#f7f0e0', outfit='overalls', legs='#3f76c9', scarf=ROSE, build='slim', freckles=True, iris='#4a8fd0', right=hammer(length=.62, size=.72), left=lid, hold=BLADE, off=GUARD, size=.95, boots='#9a5b33')
    return add_slash(rig)


@model('apprentice-alchemist', throw)
def apprentice_alchemist():
    rig = person(skin='brown', hair='#3a2430', style='curly', fem=True, mood='grin', hat='goggles', hat_color='#7a4a2c', second='#7fe0ff', top=TEAL, outfit='coat', trim=SUN, legs='#5a3f86', iris='#7a4a24', right=flask('#ff4d6a', 1.05), left=flask('#8be04a', .95), hold=((-.50, -.34, .84), (6, -8, 0)), off=((.50, -.34, .84), (6, 8, 0)), missile=True, glove='#ffcf5a', right_size=1.0, left_size=1.0)
    apron(rig, CREAM)
    r = rig.trunk[0][0]
    for x, tone in ((-.19, '#4aa8f5'), (.19, '#ff9a2b')):
        group(rig, 'hips', *moved(flask(tone, .42), (x, rig.front(.60, .10, x), .57)))
    return add_burst(rig, .40, '#ff6a86', '#ffe0ea', size=1.25, bone='chest', off=(.42, -.70, 0))


@model('ruin-delver', chop)
def ruin_delver():
    rig = person(skin='deep', hair='#2f2230', style='locs', fem=True, mood='bold', hat='brim', hat_color='#b9753a', trim='#e84a54', top='#e8c07a', outfit='leather', hem='#a8622f', legs='#6b7a45', boots='#7a4628', glove='#7a4628', iris='#6a3f1f', right=pickaxe(length=.86), hold=((-.52, -.24, .74), (30, -26, 0)), left=lantern(), off=((.52, -.30, .74), (0, 0, 0)), left_size=.0001)
    backpack(rig, '#a8622f', TEAL, .92)
    at = rig.rest['handL']
    rig.bone('dangle', 'handL', tuple(at))
    group(rig, 'dangle', _turned(_ring(.055, .014, '#8b97ab'), tuple(at + Vector((0, -.02, -.10))), (90, 0, 0)), *moved(lantern(), tuple(at + Vector((0, -.02, -.27))), size=1.12))
    return add_slam(rig, .92)


@model('barracks-trainee', guard_slash)
def barracks_trainee():
    rig = person(skin='deep', hair='#2a2026', style='crop', mood='eager', hat='pot', hat_color='#bccbdd', top='#e84a54', outfit='gambeson', trim='#ffd9a0', hem=GOLD, legs='#45537d', iris='#5a3418', right=sword(length=.80, width=.10), left=held_shield('#e84a54', GOLD, '#ffffff', 'round'), hold=BLADE, off=GUARD, size=.97)
    return add_slash(rig)


@model('bog-hunter', snap)
def bog_hunter():
    rig = person(skin='olive', hair='#2b2a33', style='tail', beard='#2b2a33', beard_style='curl', mood='stern', hat='straw', hat_color='#e6bf5a', second='#c94a3a', top='#4e9c7a', outfit='tunic', trim='#e6d27a', legs='#4d5b4a', arms='#7a5a3a', iris='#4a3018', right=crossbow(), hold=READY, tie='#c94a3a', paint='#2f7a5a', cape='#3d7f63', cape_len=.72)
    tooth_belt(rig)
    at = rig.rest['handR'] + Vector((0, -.80, .06))
    rig.effect('flash', 'handR', tuple(at), *_spark(tuple(at), .26, '#ffe27a', 6, .4), limb(tuple(at + Vector((0, -.1, 0))), tuple(at + Vector((0, .3, 0))), .02, .05, _light('#ffffff', 1, .8)))
    return rig


palm = act(
    (2 / 7, {**_body(-8, -20, .05), 'R': {'at': (-.52, -.10, 1.06), 'turn': (-64, 0, 0)}}),
    (4 / 7, {**_body(12, 14, -.13), 'R': {'at': (-.10, -.52, 1.06), 'turn': (4, 0, 16)}, 'float': {'scale': .001}, 'fx-burst': {}}),
    (5 / 7, {**_body(9, 12, -.10), 'R': {'at': (-.13, -.50, 1.05), 'turn': (0, 0, 14)}, 'float': {'scale': .001}, 'fx-burst': {'scale': .75}}),
    (6 / 7, {**_body(4, 5, -.04), 'R': {'at': (-.42, -.38, .88), 'turn': (-50, 0, 0)}, 'float': {'scale': .7}}),
)


@model('ash-reader', palm)
def ash_reader():
    rig = person(skin='tan', hair='#4a4a58', style='slick', beard='#4a4a58', beard_style='goatee', mood='smirk', top='#d8432f', outfit='robe', trim=SUN, legs='#5a2f3a', iris='#c9641e', open_right=True, left=[], hold=((-.56, -.34, .80), (-64, 0, 0)), off=((.42, -.40, .82), (-34, 0, 6)), right_size=1.0)
    group(rig, 'handL', *moved([box((-.13, .02, 0), (.27, .05, .36), cloth('#8c2f3f'), (0, 0, 14), bevel=.02), box((.13, .02, 0), (.27, .05, .36), cloth('#8c2f3f'), (0, 0, -14), bevel=.02), box((-.125, -.02, 0), (.24, .04, .32), clean('#fff6df', .8), (0, 0, 14), bevel=.015), box((.125, -.02, 0), (.24, .04, .32), clean('#fff6df', .8), (0, 0, -14), bevel=.015),
                                *[box((s * .125, -.045 + .0, h), (.15, .008, .022), clean('#e08a4a', .7), (0, 0, -s * 14), bevel=.003) for s in (-1, 1) for h in (.08, .02, -.04, -.10)]], tuple(rig.rest['handL'] + Vector((0, -.06, .08)))))
    hand = rig.rest['handR']
    rig.bone('float', 'handR', tuple(hand + Vector((0, -.18, .10))))
    group(rig, 'float', *moved(flame(1.1), tuple(hand + Vector((0, -.16, .07))), (64, 0, 0)))
    sash(rig, '#7a2a3a', False)
    return add_burst(rig, .06, '#ff8a2a', '#fff0a0', size=1.45, off=(.06, -.34, 0))


@model('brush-raider', twin)
def brush_raider():
    rig = person(skin='tan', hair='#d8402f', style='mohawk', fem=True, mood='bold', top='#8a5a34', outfit='vest', undershirt='#69b14a', legs='#7a4a30', trim='#d9a441', boots='#6b4028', iris='#3f9a4a', paint='#ffffff', right=axe(length=.62), left=flat_top(axe(length=.62), 180), hold=((-.56, -.22, .76), (36, -20, 0)), off=((.56, -.22, .76), (36, 20, 0)), belt='#5a3420')
    fur(rig, '#e8cfa0')
    tooth_belt(rig)
    return add_slash(rig, '#ffffff', '#ffd0b0', .11, .64)


@model('fence-runner', snap)
def fence_runner():
    rig = person(skin='pale', hair='#8a4a2a', style='braids', fem=True, mood='smirk', hat='flatcap', hat_color='#8a5a86', trim='#6a3f66', top='#b13f5a', outfit='vest', undershirt=CREAM, legs='#46587a', iris='#4a7fc0', tie=SUN, build='slim', right=crossbow('#8a5230', '#d6e0ee'), hold=READY, right_size=.98, size=.97)
    pouch(rig, .20, SAND)
    at = rig.rest['handR'] + Vector((0, -.70, .06))
    rig.effect('flash', 'handR', tuple(at), *_spark(tuple(at), .24, '#ffe27a', 6, .4), limb(tuple(at + Vector((0, -.1, 0))), tuple(at + Vector((0, .3, 0))), .02, .05, _light('#ffffff', 1, .8)))
    return rig


@model('crossroad-warden', stab)
def crossroad_warden():
    rig = person(skin='tan', hair='#8d95a6', style='long', beard='#a9b1c0', beard_style='full', mood='stern', hat='brim', hat_color='#3f6f56', trim=GOLD, top='#4d8a63', outfit='coat', legs='#5a4a3a', cape='#c9552b', build='big', iris='#5a7a8a', right=spear(ribbon=None, length=1.10), left=held_shield('#3f8a5a', GOLD, '#fff0c0', 'tower'), hold=((-.60, -.26, .80), (4, -6, 0)), off=((.58, -.34, .84), (0, 0, 14)), size=.98)
    emblem(rig, DIAMOND, GOLD, .97)
    return add_slam(rig, 1.55, '#ffffff', '#ffe27a', .85, name='spark')


@model('shrine-keeper', bless)
def shrine_keeper():
    rig = person(skin='gold', hair='none', beard='#f3f5f8', beard_style='long', mood='calm', brow='#f3f5f8', top='#fff3e0', outfit='robe', trim='#f08a2c', hem='#f08a2c', arms=None, legs='#d9772a', iris='#6a4524', right=flat_top(staff('#ffd96a', '#c98645', GOLD, 1.0, 'lantern'), 180), hold=STAFF, open_left=True, off=((.50, -.36, .92), (-30, 0, 0)))
    group(rig, 'chest', tube([(-.24, .0, 1.16), (-.20, rig.front(1.0, .03, .2), 1.0), (.04, rig.front(.84, .04, .04), .84), (.24, rig.front(.68, .03, .24), .67)], .085, cloth('#f08a2c'), [.8, 1, 1.1, 1]), tube([(-.24, .0, 1.16), (-.15, .25, 1.0), (.05, .30, .82), (.24, .12, .67)], .08, cloth('#f08a2c')))
    beads(rig, '#8c3f2a', 11, None, .042)
    return add_burst(rig, 1.02, '#ffe27a', '#ffffff', size=1.1, off=(-.20, 0, 0))


@model('hood-stalker', twin)
def hood_stalker():
    rig = person(skin='brown', hair='#241f33', style='short', mood='fierce', hat='hood', hat_color='#5b3fb0', trim='#29d3d8', mask='#33295e', top='#4a3a8c', outfit='leather', legs='#33295e', boots='#3b3156', cape='#43318f', glove='#33295e', iris='#24d6e6', glow_eyes=.25, build='slim', right=dagger('#d8f6ff', '#29d3d8', '#33295e'), left=dagger('#d8f6ff', '#29d3d8', '#33295e'), hold=((-.55, -.26, .80), (24, -34, 0)), off=((.55, -.26, .80), (24, 34, 0)), right_size=1.35, left_size=1.35)
    return add_slash(rig, '#e8ffff', '#6fe6f0', .11, .62)


@model('bell-seer', cast)
def bell_seer():
    rig = person(skin='pale', hair='#e4e2f5', style='long', fem=True, mood='calm', hat='circlet', hat_color='#c06cff', top='#8a55d8', outfit='robe', trim=GOLD, iris='#a05ae0', legs='#5a3f86', right=flat_top(staff(style='bell', trim=GOLD, wood='#7a4a86', length=1.0), 180), hold=STAFF, open_left=True, off=((.50, -.36, .94), (-24, 0, 0)), cape='#5f3aa8', belt='#5f3aa8')
    beads(rig, '#ffd96a', 9, '#c06cff', .03)
    return add_burst(rig, 1.12, '#c890ff', '#ffffff', size=1.1, off=(-.2, 0, 0))


@model('night-mugger')
def night_mugger():
    rig = person(skin='fair', hair='#2b2f45', style='tail', mood='smirk', hat='tricorn', hat_color='#33467f', trim='#c9d6e6', second='#6fa8ff', top='#3c549c', outfit='coat', legs='#2b3354', boots='#2f3550', cape='#28376b', belt='#20283f', buckle='#c9d6e6', iris='#4a8fe0', tie='#6fa8ff', right=[slab((0, 0, 0), [(-.05, .14), (-.06, .45), (.02, .74), (.19, .96), (.135, .66), (.085, .42), (.075, .14)], .06, steel('#dfeaff'), bevel=.026), box((0, 0, .13), (.28, .10, .07), steel('#8fa4c8'), bevel=.03), limb((0, 0, -.12), (0, 0, .12), .042, .042, cloth('#20283f')), ball((0, 0, -.17), .06, steel('#8fa4c8'))], hold=BLADE)
    for s in (-1, 1):
        group(rig, 'head', *moved([ball((0, .022, .004), (.128, .056, .122), cloth('#26305a', .7)), tube([(s * .09, .02, .03), (s * .20, .10, .05), (s * .24, .22, .03)], .045, cloth('#26305a', .7), [1.2, 1, .9])], (s * .125, -.262, Z + .015), (4, 0, s * 17)))
    return add_slash(rig, '#f2f7ff', '#8fb4ff')


@model('torch-zealot', slash)
def torch_zealot():
    rig = person(skin='tan', hair='#ff6a1f', style='mohawk', beard='#ff6a1f', beard_style='short', mood='bold', top='#ff9d2b', outfit='vest', undershirt='#a83a2f', arms='skin', legs='#a83a2f', trim='#fff0c8', boots='#7a3a28', belt='#7a2f28', iris='#d8541a', build='normal', right=[pole(-.25, .50, .05, '#8a5230'), lathe((0, 0, .52), [(.075, -.10), (.12, .04), (.10, .07)], steel('#7a869c')), *flame(1.15, (0, 0, .55))], hold=((-.56, -.24, .80), (18, -14, 0)), paint='#fff0c8', cape='#c8372d', cape_len=.8)
    sash(rig, '#fff0c8')
    beads(rig, '#ffd96a', 9, '#ff6a1f', .032)
    return add_slash(rig, '#fff0a0', '#ff9a2b', .17)


@model('wayfarer-healer', bless)
def wayfarer_healer():
    rig = person(skin='fair', hair='#f08fa0', style='braid', fem=True, mood='smile', top='#ffffff', outfit='coat', trim='#3fae8a', hem='#3fae8a', legs='#7a5a4a', iris='#2f9a7a', tie='#3fae8a', cape='#3fae8a', cape_len=.75, right=leaf_staff('#aef7d8', '#3fae8a', '#c98645'), hold=STAFF, open_left=True, off=((.50, -.36, .92), (-30, 0, 0)), hat='band', hat_color='#3fae8a')
    satchel(rig, '#c98645', 1, 1.05, ('#e84a6a', HEART), '#8a5230')
    return add_burst(rig, 1.24, '#8ff0b0', '#ffffff', size=1.1)


@model('mine-breaker', chop)
def mine_breaker():
    rig = person(skin='fair', hair='#c8562a', style='short', beard='#d8622c', beard_style='braided', mood='grin', hat='miner', hat_color='#ffcb3d', trim=GOLD, top='#4a7fc0', outfit='overalls', undershirt='#e8503f', legs='#3f5f9a', build='stout', glove='#8a5230', iris='#3f7fbf', right=hammer(length=.92, size=1.12), hold=((-.60, -.24, .74), (14, -16, 0)), grip=.42, both=0, boots='#6b4028', size=.97)
    return add_slam(rig, 1.04, size=1.25)


@model('farm-defender', stab)
def farm_defender():
    rig = person(skin='tan', hair='#a86a35', style='short', beard='#a86a35', beard_style='moustache', mood='smile', hat='straw', hat_color='#f5cf62', second='#d8432f', top='#e84a3f', outfit='overalls', undershirt='#f07a3a', legs='#4c7a48', build='stout', iris='#5a7a3a', right=pitchfork(length=1.05), hold=CARRY, grip=.46, boots='#7a5030')
    group(rig, 'head', limb((.07, -.31, Z - .16), (.25, -.46, Z - .10), .010, .008, clean('#c9d45a')), ball((.27, -.475, Z - .09), (.032, .018, .018), clean('#e8d86a'), (0, -30, 0)))
    return add_slam(rig, 1.45, '#ffffff', '#ffe27a', .85, name='spark')


@model('tower-guard', guard_slash)
def tower_guard():
    rig = person(skin='fair', hair='#6b3f22', style='short', mood='smile', top='#dbe6f5', outfit='plate', hat='plume', hat_color='#dbe6f5', second='#ef4a45', cape='#2f6fe0', iris='#3f7fd0', right=sword(length=.90), left=held_shield('#2f7bf0'), hold=BLADE, off=GUARD, build='normal')
    return add_slash(rig)


@model('chain-brawler', punch)
def chain_brawler():
    rig = person(skin='brown', hair='#b8332a', style='highbun', fem=True, mood='bold', top='#f2a531', outfit='vest', undershirt='#fff0d2', arms='skin', legs='#4a4a6a', build='big', trim='#7a3a28', hem=GOLD, belt='#7a3a28', iris='#8a4f1f', boots='#5a3a30', hands=1.32, glove=None, tie=SUN, hold=((-.62, -.32, .84), (24, 0, 0)), off=((.62, -.34, .88), (24, 0, 0)))
    for side in 'RL':
        chain(rig, side)
    earrings(rig)
    return add_slam(rig, .02, size=1.35, off=(0, -.20, 0))


def chain(rig, side, metal='#c3cfe0'):
    """A chain wound round one forearm, with a loose end that swings."""
    elbow, hand = rig.rest[f'fore{side}'], rig.rest[f'hand{side}']
    axis = (hand - elbow).normalized()
    for along in (.28, .44, .60):
        ring = _ring(rig.arm * 1.16, .026, metal)
        ring.location, ring.rotation_mode, ring.rotation_quaternion = elbow.lerp(hand, along), 'QUATERNION', axis.to_track_quat('Z', 'Y')
        group(rig, f'fore{side}', ring)
    rig.bone('dangle' if side == 'R' else 'dangleL', f'fore{side}', tuple(hand))
    at = elbow.lerp(hand, .55) + Vector((0, 0, -rig.arm))
    for i in range(4):
        link = _ring(.034, .014, metal)
        link.scale = (1, 1.45, 1)
        group(rig, 'dangle' if side == 'R' else 'dangleL', *moved([link], tuple(at + Vector((0, 0, -.045 - i * .072))), (90, 0, 90 * (i % 2))))


@model('wall-archer', shoot)
def wall_archer():
    rig = person(skin='brown', hair='#2f2430', style='crop', stubble='#5a3a30', mood='calm', hat='cone', hat_color='#cfdbea', trim='#e84a54', top='#e84a54', outfit='gambeson', hem=GOLD, legs='#5a4f6a', iris='#6a4524', off=((.52, -.30, .80), (0, 0, -14)), glove='#7a4a2c')
    longbow(rig, '#b9753a', STEEL, 1.08, feather='#ffcb3d')
    quiver_back(rig, '#7a4a2c', '#ffcb3d')
    tabard(rig, '#ffcb3d', '#ffffff', .34, .15)
    emblem(rig, DIAMOND, '#e84a54', .90, .9, out=.075)
    return rig


@model('herb-mystic', bless)
def herb_mystic():
    rig = person(skin='brown', hair='#4f8f3a', style='wavy', fem=True, mood='smile', hat='flowers', hat_color='#ff8ab0', second='#ffd04a', top='#8fcf5a', outfit='robe', trim='#fff0c8', hem='#4f8f3a', iris='#3f8f3a', legs='#5a7a3a', belt='#8a5230', right=leaf_staff('#ffe27a', '#4fa344', '#9a6236'), hold=STAFF, open_left=True, off=((.50, -.36, .92), (-30, 0, 0)))
    for i in range(9):
        a = math.pi * (i / 8 * 1.5 - .25) + math.pi
        group(rig, 'chest', slab((math.cos(a) * .30, math.sin(a) * .235, 1.07), [(0, .10), (.07, .03), (.065, -.08), (0, -.17), (-.065, -.08), (-.07, .03)], .035, cloth('#4fa344' if i % 2 else '#6cbd4c'), (-24, 0, math.degrees(a) + 90), bevel=.012))
    satchel(rig, '#b9753a', 1, .95, ('#7ddc5a', LEAF_MARK))
    return add_burst(rig, 1.20, '#9cf07a', '#ffffff', size=1.1)


@model('rune-novice', cast)
def rune_novice():
    rig = person(skin='gold', hair='#26222e', style='short', mood='eager', hat='wizard', hat_color='#3f6fe0', trim=GOLD, top='#4a86f0', outfit='robe', legs='#33406b', iris='#4a3018', glasses=GOLD, right=staff('#5fe0ff', '#b9753a', GOLD, .95, 'orb'), hold=STAFF, open_left=True, off=((.50, -.38, .92), (-20, 0, 0)), size=.96)
    at = rig.rest['handL'] + Vector((0, -.12, .34))
    rig.bone('float', 'handL', tuple(at))
    group(rig, 'float', *moved([box((0, 0, 0), (.20, .06, .27), mat('#9fb4d8', .6), bevel=.035), *[slab((0, -.035, 0), shape, .02, _light('#5fe8ff'), bevel=.004) for shape in ([(-.013, .09), (.013, .09), (.013, -.09), (-.013, -.09)], [(0, .0), (.055, .06), (.055, .095), (0, .035)], [(0, .0), (-.055, .06), (-.055, .095), (0, .035)], [(0, -.075), (.035, -.045), (0, -.015), (-.035, -.045)])]], tuple(at), (20, 0, 0)))
    return add_burst(rig, 1.24, '#7fe4ff', '#ffffff', size=1.1)



# --- People in the towns -----------------------------------------------------------------------

@model('tinker-courier', slash)
def tinker_courier():
    rig = person(skin='fair', hair='#f07a2c', style='twin', fem=True, mood='grin', hat='goggles', hat_color='#6b4028', second='#7fe0ff', top='#3fb0a5', outfit='overalls', undershirt='#fff0d2', legs='#2f8f95', freckles=True, iris='#3f8f5a', tie=SUN, scarf=SUN, build='slim', boots='#a8622f', glove='#a8622f', right=wrench(), hold=BLADE, size=.97)
    metal, brass = steel('#8b97ab'), gilt()
    group(rig, 'chest', *moved([box((0, 0, 0), (.74, .30, .62), cloth('#b9713a'), bevel=.10), box((0, 0, .20), (.77, .32, .12), cloth('#8a5230'), bevel=.05), limb((-.40, 0, .43), (.32, 0, .43), .10, .10, clean('#fff0d2', .8)), limb((-.30, .02, .60), (.36, .02, .60), .085, .085, cloth('#4aa8f5')),
                                *moved([_ring(.102, .020, '#e5483c', False)], (-.15, 0, .43), (0, 90, 0)), *moved([lathe((0, 0, 0), [(.075, 0), (.095, .02), (.095, .30), (.065, .35), (.035, .38), (.035, .46)], brass)], (-.44, -.02, -.20)), tube([(-.44, -.02, .24), (-.44, -.02, .62), (-.32, .0, .82), (-.42, .0, .96)], .026, metal), ball((-.42, .0, .99), .058, clean('#ff6a5a', .2, .4)),
                                *gear_wheel(.13, SUN, (.0, .17, .0), (0, 0, 0)), *moved([lathe((0, 0, 0), [(.07, 0), (.085, .05), (.05, .11), (.05, .30), (.085, .36)], metal)], (.42, 0, .10), (0, 14, 0))], (0, .42, 1.0)))
    for side in (-1, 1):
        group(rig, 'chest', tube([(side * .15, .24, 1.08), (side * .16, .02, 1.17)], .035, cloth('#8a5230')))
    satchel(rig, '#c98645', 1, .95, ('#ffffff', [(-.075, .045), (.075, .045), (.075, -.05), (-.075, -.05)]))
    return add_slash(rig)


def wrench():
    jaw = [(-.075, 0), (-.15, .07), (-.15, .20), (-.085, .265), (-.055, .245), (-.055, .13), (.055, .13), (.055, .245), (.085, .265), (.15, .20), (.15, .07), (.075, 0)]
    return [limb((0, 0, -.22), (0, 0, .56), .046, .042, steel('#b8c6da')), slab((0, 0, .50), jaw, .10, steel('#dfe9f5'), bevel=.028), limb((0, 0, -.16), (0, 0, .13), .058, .058, cloth('#e5483c')), *moved([_ring(.05, .022, STEEL)], (0, 0, -.27), (90, 0, 0))]


def gear_wheel(radius, color, at, rot):
    teeth = [(math.cos(i / 32 * TAU) * radius * (1.18 if i % 4 < 2 else .92), math.sin(i / 32 * TAU) * radius * (1.18 if i % 4 < 2 else .92)) for i in range(32)]
    return moved([slab((0, 0, 0), teeth, .05, gilt(color), bevel=.01), ball((0, 0, 0), (radius * .42, .045, radius * .42), steel('#6d7a90'))], at, (rot[0], rot[1], 90))


@model('market-guard', guard_slash)
def market_guard():
    rig = person(skin='tan', hair='#8a3f2a', style='bun', fem=True, mood='smile', top='#f2a531', outfit='gambeson', trim='#ffffff', hem='#ffffff', legs='#7a3a4a', iris='#6a3f1f', scarf='#ffffff', tie=SUN, shoulder=STEEL, right=mace(length=.58), left=held_shield('#ef5a45', GOLD, '#ffffff', 'round'), hold=BLADE, off=GUARD, hat='circlet', hat_color='#ef5a45')
    apron(rig, '#ef5a45', '#c9402f')
    pouch(rig, -.25, SAND, size=1.1)
    return add_slash(rig)


@model('noble-retainer', stab)
def noble_retainer():
    rapier = [slab((0, 0, 0), [(-.032, .14), (-.024, .95), (0, 1.10), (.024, .95), (.032, .14)], .05, steel('#eef5ff'), bevel=.018), *moved([_ring(.10, .020, GOLD)], (0, 0, .10), (0, 0, 0)), tube([(.10, 0, .10), (.12, 0, -.02), (.02, 0, -.14)], .02, gilt()), limb((0, 0, -.13), (0, 0, .12), .040, .040, cloth('#5a2030')), ball((0, 0, -.17), .052, gilt())]
    rig = person(skin='pale', hair='#d9dfec', style='queue', beard='#c3cad9', beard_style='curl', mood='smirk', top='#a83252', outfit='coat', trim=GOLD, legs='#fff0d2', boots='#4a3040', belt='#5a2030', iris='#5a7a9a', tie='#a83252', right=rapier, hold=((-.55, -.22, .74), (28, -24, 0)), glove='#ffffff', arms=None)
    ruffle = [(math.cos(a) * (.215 + .022 * (i % 2)), math.sin(a) * (.205 + .022 * (i % 2)), 1.175 + .02 * (i % 2)) for i, a in enumerate([i / 22 * TAU for i in range(22)])]
    group(rig, 'chest', *[ball(point, (.052, .052, .036), cloth('#ffffff', .8)) for point in ruffle], ball((0, rig.front(1.05, .05), 1.07), (.075, .04, .085), cloth('#ffffff', .8)), ball((0, rig.front(1.07, .09), 1.115), .034, clean('#4aa8f5', .15, .4)))
    group(rig, 'head', *moved([_ring(.098, .013, GOLD)], (-.125, -.34, Z + .01), (90, 0, -12)), tube([(-.215, -.31, Z - .01), (-.26, -.29, Z - .16), (-.20, -.25, Z - .32)], .007, gilt()))
    return add_slam(rig, 1.18, '#ffffff', '#ffe27a', .8, name='spark')


@model('caravan-archer', shoot)
def caravan_archer():
    rig = person(skin='brown', hair='#2a2030', style='wavy', fem=True, mood='smile', hat='turban', hat_color='#f2742e', second='#3fd0c0', trim=GOLD, top='#fff0d2', outfit='tunic', hem='#f2742e', legs='#c9402f', boots='#a8622f', iris='#7a4a1f', off=((.52, -.30, .80), (0, 0, -14)), glove='#a8622f', build='normal')
    longbow(rig, '#c9402f', GOLD, 1.0, feather='#3fd0c0')
    quiver_back(rig, '#a8622f', '#3fd0c0')
    sash(rig, '#3fd0c0')
    earrings(rig)
    beads(rig, '#3fd0c0', 9, None, .03)
    return rig


@model('guild-recruit', slash)
def guild_recruit():
    rig = person(skin='fair', hair='#c98a3a', style='curly', mood='grin', top='#4fae5a', outfit='leather', hem='#f4ead8', legs='#6b5a8a', scarf='#4a8ff0', iris='#4a8f5a', freckles=True, right=sword(length=.82, width=.10, grip='#4a8ff0'), hold=BLADE, build='slim')
    backpack(rig, '#c98645', '#e84a54', 1.0)
    pouch(rig, .19, '#8a5230')
    return add_slash(rig)


@model('courier-lancer', stab)
def courier_lancer():
    lance = [pole(-.55, .40, .038, WHITE), lathe((0, 0, .30), [(.05, -.02), (.15, .02), (.10, .10), (.06, .14)], gilt()), lathe((0, 0, .42), [(.075, 0), (.06, .30), (.04, .62), (.012, .92), (0, .94)], cloth('#4aa8f5', .5)), *[_turned(_ring(r, .016, '#ffffff', False), (0, 0, z), (0, 0, 0)) for r, z in ((.068, .62), (.050, .86), (.034, 1.10))], slab((.0, -.02, .28), [(.02, 0), (.34, -.06), (.24, -.13), (.36, -.24), (.02, -.14)], .03, cloth('#ff6a86'), bevel=.01)]
    rig = person(skin='deep', hair='#f6f2ff', style='tail', fem=True, mood='bold', hat='winged', hat_color='#4aa8f5', trim=GOLD, top='#4aa8f5', outfit='tunic', hem=WHITE, legs='#ffffff', boots='#f2a531', scarf='#ffffff', iris='#4a6fd0', tie='#4aa8f5', build='slim', right=lance, hold=((-.54, -.27, .80), (8, -8, 0)), grip=-.34, both=0, belt='#c98645')
    satchel(rig, '#f2a531', 1, .95, ('#ffffff', [(-.075, .045), (.075, .045), (.075, -.05), (-.075, -.05)]))
    return add_slam(rig, 1.55, '#ffffff', '#9fe0ff', .85, name='spark')


@model('banner-guard', stab)
def banner_guard():
    rig = person(skin='fair', hair='#e0b050', style='short', beard='#e0b050', beard_style='moustache', mood='bold', hat='kettle', hat_color='#dbe6f5', trim=GOLD, top='#dbe6f5', outfit='plate', cape='#f2b52b', legs='#f2b52b', iris='#3f7fbf', right=standard('#2f7bf0', GOLD), hold=((-.62, -.27, .80), (3, -5, 0)), grip=.38, both=0)
    return add_slam(rig, 1.30, '#ffffff', '#ffe27a', .8, name='spark')


def standard(color, mark, wood='#b9753a'):
    """A banner hung square from a cross-bar, clear of its bearer's face."""
    return [pole(-.62, 1.28, .036, wood), lathe((0, 0, 1.28), [(.03, 0), (.075, .05), (.045, .10), (.02, .20), (0, .22)], gilt()), limb((-.27, 0, 1.18), (.27, 0, 1.18), .028, .028, gilt()), *[ball((x, 0, 1.18), .042, gilt()) for x in (-.29, .29)],
            slab((0, -.015, .86), [(-.23, .30), (-.23, -.26), (-.115, -.17), (0, -.30), (.115, -.17), (.23, -.26), (.23, .30)], .05, cloth(color), bevel=.015), slab((0, -.05, .92), [(x * 1.55, z * 1.55) for x, z in SUNNY], .03, gilt(mark), bevel=.01)]


@model('worn-pilgrim', cast)
def worn_pilgrim():
    walking = [tube([(0, 0, -.66), (.02, 0, -.2), (-.015, 0, .3), (.02, 0, .8), (-.02, 0, 1.06)], .046, mat('#a9683a', .7), [1, .9, 1, 1.1, 1.3]), ball((-.02, 0, 1.08), .072, mat('#a9683a', .7)), *moved([_ring(.052, .016, '#e84a54', False)], (.02, 0, .84)), tube([(.05, -.02, .84), (.12, -.03, .72), (.09, -.04, .58)], .028, cloth('#e84a54'), [.7, 1.2, .5]), *moved(lantern(), (.16, -.03, .52), size=.0001)]
    rig = person(skin='tan', hair='#b7bcc8', style='long', beard='#dfe4ec', beard_style='long', mood='smile', hat='straw', hat_color='#d9a94a', second='#6a8f4a', top='#c9a36a', outfit='robe', trim='#6a8f4a', hem='#a87f45', legs='#6b5a45', cape='#7a9a55', cape_len=.75, iris='#5a7a4a', right=walking, hold=STAFF, build='normal', off=((.46, -.36, .86), (-10, 0, 0)), open_left=True)
    backpack(rig, '#a8622f', '#4aa8f5', 1.15, .46, .98)
    group(rig, 'chest', *moved([limb((-.02, 0, 0), (-.02, 0, .10), .10, .115, steel('#c98a4b')), *moved([_ring(.11, .018, '#a8622f', False)], (-.02, 0, .13))], (.40, .42, .88)))
    group(rig, 'cape', *[slab((x, y, z), [(-.07, .07), (.07, .06), (.06, -.07), (-.065, -.06)], .03, cloth(tone), (12, 0, 8), bevel=.01) for x, y, z, tone in ((-.30, .20, .62, '#e8c07a'),)])
    return add_burst(rig, 1.18, '#ffe7a0', '#ffffff', size=.9)


@model('temple-acolyte', bless)
def temple_acolyte():
    rig = person(skin='pale', hair='#f2cf73', style='long', fem=True, mood='calm', hat='veil', hat_color='#ffffff', second='#4ac0ff', trim=GOLD, top='#ffffff', outfit='robe', legs='#e8d9b0', belt='#4aa8f5', iris='#4a8fe0', right=halo_staff(), hold=STAFF, open_left=True, off=((.50, -.36, .92), (-30, 0, 0)))
    emblem(rig, SUNNY, GOLD, .84, .9, out=.05)
    return add_burst(rig, 1.32, '#bfeaff', '#ffffff', size=1.1)


def halo_staff(glow='#7fd8ff', wood='#e8c27a', length=1.0):
    rays = [_turned(lathe((0, 0, 0), [(.030, 0), (.022, .05), (0, .12)], gilt(), segments=16), (math.sin(a) * .19, 0, length + .20 + math.cos(a) * .19), (0, math.degrees(a), 0)) for a in [i / 8 * TAU for i in range(8)]]
    return [pole(-.65, length, .038, wood), lathe((0, 0, length - .02), [(.045, -.05), (.07, 0), (.045, .05)], gilt()), *moved([_ring(.17, .032, GOLD)], (0, 0, length + .20), (90, 0, 0)), ball((0, 0, length + .20), .105, clean(glow, .12, .7)), ball((-.03, -.085, length + .24), .024, clean('#ffffff', .1, 1)), *rays]


@model('camp-ranger', shoot)
def camp_ranger():
    rig = person(skin='gold', hair='#f2cf5a', style='braid', fem=True, mood='bold', hat='feather', hat_color='#2f8fa5', second='#ffcb3d', trim='#1f6a80', top='#e3b878', outfit='leather', hem='#2f8fa5', legs='#4d6b5a', cape='#2f8fa5', cape_len=.85, iris='#2f8f7a', tie='#2f8fa5', glove='#7a4a2c', off=((.52, -.30, .80), (0, 0, -14)), size=.99)
    longbow(rig, '#8a5230', GOLD, 1.0, feather='#ffcb3d')
    quiver_back(rig, '#7a4a2c', '#ffcb3d')
    pouch(rig, .20, '#7a4a2c')
    return rig


@model('dust-marauder')
def dust_marauder():
    scimitar = [slab((0, 0, 0), [(-.055, .14), (-.10, .40), (-.085, .66), (.0, .90), (.17, 1.06), (.145, .80), (.12, .60), (.085, .38), (.06, .14)], .065, steel('#f2e6cf'), bevel=.028), box((0, 0, .13), (.32, .10, .075), gilt(), bevel=.03), limb((0, 0, -.12), (0, 0, .12), .044, .044, cloth('#8c2f3f')), ball((0, 0, -.17), .062, gilt())]
    rig = person(skin='brown', hair='#2a2028', style='short', beard='#2a2028', beard_style='full', mood='smirk', hat='turban', hat_color='#fff0d2', second='#e84a54', trim=GOLD, top='#e0a03c', outfit='coat', hem='#8c2f3f', legs='#fff0d2', boots='#8c5a34', belt=None, iris='#8a5a1f', cape='#c9552b', cape_len=.8, right=scimitar, right_size=1.04, hold=BLADE)
    sash(rig, '#8c2f3f')
    earrings(rig)
    return add_slash(rig, '#fff6e0', '#ffd98a', radius=.68)


@model('dock-bruiser', chop)
def dock_bruiser():
    anchor = [pole(-.30, .62, .055, '#8a5230'), limb((0, 0, .55), (0, 0, 1.02), .062, .062, steel('#8fa0b8')), tube([(-.30, 0, .74), (-.25, 0, .96), (0, 0, 1.08), (.25, 0, .96), (.30, 0, .74)], .066, steel('#8fa0b8'), [.35, 1.1, 1.3, 1.1, .35]), limb((-.17, 0, .62), (.17, 0, .62), .040, .040, steel('#8fa0b8')), *[slab((s * .29, 0, .78), [(-.09, 0), (0, -.13), (.09, 0), (0, .08)], .08, steel('#8fa0b8'), (0, s * -18, 0), bevel=.02) for s in (-1, 1)], *moved([_ring(.055, .020, '#f0d9a0', False)], (0, 0, .48)), *moved([_ring(.055, .020, '#f0d9a0', False)], (0, 0, .44))]
    rig = person(skin='olive', hair='#2b3040', style='short', fem=True, mood='bold', hat='bandana', hat_color='#e84a54', top='#2f5a9a', outfit='vest', undershirt='#ffffff', legs='#2f4a7a', build='big', trim=SUN, belt='#7a4628', iris='#3f6a8f', boots='#3b4a63', arms=None, right=anchor, hold=((-.70, -.24, .74), (10, -16, 0)), grip=.40, both=0, glove='#7a4628')
    for z in (.72, .82, .92, 1.02):
        radius = next(a[0] for a in rig.trunk if a[1] >= z)
        group(rig, 'chest', lathe((0, 0, 0), [(radius - .02, z - .022), (radius + .008, z - .018), (radius + .008, z + .018), (radius - .02, z + .022)], cloth('#3f76c9'), squash=(1, .82), smooth=0, segments=48))
    earrings(rig)
    return add_slam(rig, 1.10, size=1.25)


# --- Trouble on the road --------------------------------------------------------------------------

@model('ragged-thief')
def ragged_thief():
    rig = person(skin='pale', hair='#5a4a3a', style='spiky', mood='smirk', top='#8fa05a', outfit='tunic', trim='#c9a36a', hem='#7a6a45', legs='#8a6a4a', scarf='#c9704a', build='slim', iris='#5a7a3a', stubble='#a08a70', boots='#8a6a4a', belt='#c9a36a', buckle=None, right=dagger('#d6dde8', '#8a97ab'), right_size=1.35, hold=BLADE, left=[ball((.0, .0, -.22), (.23, .20, .24), cloth('#d9b06a', .85)), lathe((0, 0, -.02), [(.075, -.05), (.06, .0), (.10, .10)], cloth('#d9b06a', .85)), *moved([_ring(.068, .020, '#8a5230', False)], (0, 0, 0)), *moved([lathe((0, 0, 0), [(.07, -.012), (.07, .012)], gilt())], (.0, -.18, -.20), (78, 0, 0))], off=((.56, -.24, .84), (0, 0, 0)), size=.96)
    group(rig, 'hips', slab((-.16, -.335, .46), [(-.06, .06), (.06, .05), (.055, -.06), (-.055, -.05)], .03, cloth('#c9704a'), (-22, 0, -24), bevel=.01))
    return add_slash(rig, wide=.10, radius=.58)


@model('town-watcher', stab)
def town_watcher():
    rig = person(skin='tan', hair='#5a4a45', style='short', beard='#5a4a45', beard_style='horseshoe', mood='stern', hat='cone', hat_color='#8fa8d8', trim=GOLD, top='#4a63b8', outfit='coat', legs='#39457a', cape='#33479a', iris='#4a5a7a', right=halberd(), hold=((-.62, -.27, .80), (4, -8, 0)), left=[], off=((.54, -.36, .84), (0, 0, 0)), build='normal', nose=1.15)
    at = rig.rest['handL']
    rig.bone('dangle', 'handL', tuple(at))
    group(rig, 'dangle', _turned(_ring(.055, .014, '#8b97ab'), tuple(at + Vector((0, -.02, -.10))), (90, 0, 0)), *moved(lantern('#ffe27a'), tuple(at + Vector((0, -.02, -.28))), size=1.25))
    emblem(rig, SUNNY, GOLD, .98, .9)
    return add_slam(rig, 1.50, '#ffffff', '#ffe27a', .85, name='spark')


def halberd(length=1.08, blade=STEEL):
    return [pole(-.62, length, .038, '#a9683a'), slab((0, 0, length), [(-.05, -.02), (-.075, .10), (0, .32), (.075, .10), (.05, -.02)], .06, steel(blade), bevel=.024), slab((0, 0, length - .10), [(.02, -.09), (.13, -.17), (.27, -.16), (.30, .0), (.27, .16), (.13, .12), (.02, .09)], .075, steel(blade), bevel=.028),
            slab((0, 0, length - .08), [(-.02, .07), (-.20, .0), (-.02, -.07)], .06, steel(blade), bevel=.02), box((0, 0, length - .09), (.115, .115, .22), gilt(), bevel=.03)]


@model('ridge-spearman', stab)
def ridge_spearman():
    rig = person(skin='fair', hair='#e2562a', style='wavy', beard='#e2562a', beard_style='full', mood='fierce', top='#f4ead8', outfit='leather', hem='#ffcb3d', legs='#ffc79a', build='big', boots='#8a5230', iris='#3f7f9f', paint='#3f8cf0', belt='#6b4028', right=spear(ribbon='#3f8cf0', length=1.08), left=held_shield('#c9402f', GOLD, '#ffffff', 'round'), hold=((-.68, -.26, .80), (4, -6, 0)), off=((.64, -.34, .84), (0, 0, 14)), glove='#6b4028', size=.98)
    kilt(rig, '#d8432f', '#2f6f4a', '#ffcb3d')
    fur(rig, '#d9b98a')
    return add_slam(rig, 1.50, '#ffffff', '#ffe27a', .85, name='spark')


def kilt(rig, color, line, bright):
    r = max(radius for radius, z in rig.trunk if z < .70)
    group(rig, 'hips', drape((0, 0, 0), [(r * 1.38, .34), (r * 1.24, .47), (r * 1.07, .62)], cloth(color), 16, 0, (1, .9)))
    for z, grow, tone in ((.385, 1.330, line), (.495, 1.212, line), (.44, 1.272, bright)):
        points = [(math.cos(a) * (r * grow), math.sin(a) * (r * grow) * .9, z) for a in [i / 96 * TAU for i in range(97)]]
        group(rig, 'hips', _loop(points, .016 if tone == line else .008, cloth(tone)))


@model('mask-cultist', cast)
def mask_cultist():
    rig = person(skin='pale', hair='none', mood='calm', hat='hood', hat_color='#c2408f', trim=GOLD, top='#a8357f', outfit='robe', legs='#5a2f5a', belt='#5a2450', hem=GOLD, right=crystal_staff(), hold=STAFF, open_left=True, off=((.50, -.36, .94), (-24, 0, 0)), glove='#5a2450')
    # A smooth white mask with one bright mark.
    group(rig, 'head', melt([ball((0, -.13, Z + .02), (.285, .245, .33), clean('#ffffff')), ball((0, -.19, Z - .18), (.18, .19, .16), clean('#ffffff'))], cloth('#fffaf0', .35, .9, 1.05), .02, 4),
          *[item for s in (-1, 1) for item in moved([ball((0, 0, 0), (.080, .030, .052), clean('#2f1f3f', .3), (0, s * -16, 0)), ball((s * -.01, -.022, -.002), (.030, .016, .034), clean('#ff7ae0', .2, 1.4))], (s * .118, -.350, Z + .035), (0, 0, s * 20))],
          slab((0, -.388, Z + .20), [(0, .10), (.042, 0), (0, -.10), (-.042, 0)], .03, clean('#f0408f', .4), (-22, 0, 0), bevel=.01), *[tube([(s * .10, -.352, Z - .06), (s * .115, -.335, Z - .14), (s * .10, -.318, Z - .21)], .016, clean('#f0408f', .4), [.5, 1.2, .2]) for s in (-1, 1)],
          tube([(-.06, -.372, Z - .175), (0, -.386, Z - .19), (.06, -.372, Z - .175)], .011, clean('#5a2f5a', .4), [.5, 1, .5]))
    beads(rig, '#ffd96a', 9, '#ff7ae0', .03)
    return add_burst(rig, 1.24, '#ff8ae6', '#ffffff', size=1.1)


def crystal_staff(glow='#ff8ae6', wood='#7a3f7a', length=1.0):
    gem = [(0, -.20), (.095, -.05), (.095, .10), (0, .26)]
    return [pole(-.65, length, .038, wood), lathe((0, 0, length + .20), [(0, -.20), (.10, -.05), (.10, .09), (0, .25)], clean(glow, .12, .55), segments=6, smooth=0), *[tube([(s * .0, 0, length - .08), (s * .13, 0, length - .02), (s * .19, 0, length + .12), (s * .15, 0, length + .27)], .030, gilt(), [1.1, 1, .9, .15]) for s in (-1, 1)], lathe((0, 0, length - .06), [(.045, -.05), (.07, 0), (.045, .05)], gilt())]


# --- The dead who will not lie down ----------------------------------------------------------------

def bone_hand(rig, side, tone, open_=False):
    at = rig.rest[f'hand{side}']
    s = -1 if side == 'R' else 1
    return open_hand(tuple(at), s, tone, .95) if open_ else fist(tuple(at), s, tone, .92)


@model('loose-bones', guard_slash)
def loose_bones():
    """A skeleton with a pot for a helmet: more scamp than horror."""
    rig, tone, dark = Person(), cloth('#fff4dc', .5, .84, 1.06), clean('#4a3a55', .5)
    rig.arm = .05
    rig.bone('hips', 'root', (0, 0, .52))
    rig.bone('chest', 'hips', (0, 0, .62))
    rig.bone('head', 'chest', (0, 0, 1.2))
    for name, side in (('R', -1), ('L', 1)):
        rig.bone(f'leg{name}', 'hips', (side * .15, 0, .5))
        rig.bone(f'arm{name}', 'chest', (side * .33, 0, 1.065))
        rig.bone(f'fore{name}', f'arm{name}', (side * .485, .035, .855))
        rig.bone(f'hand{name}', f'fore{name}', (side * .535, -.165, .715))
        shoulder, elbow, hand = (rig.rest[f'{part}{name}'] for part in ('arm', 'fore', 'hand'))
        x = side * .15
        group(rig, f'leg{name}', limb((x, 0, .47), (x * 1.05, 0, .31), .045, .040, tone), ball((x * 1.05, -.01, .29), .062, tone), limb((x * 1.05, 0, .27), (x * 1.08, 0, .11), .040, .040, tone),
              melt([ball((x * 1.1, .03, .055), (.075, .08, .052), tone), *[limb((x * 1.1 + t, -.02, .055), (x * 1.1 + t * 1.6, -.19, .04), .040, .032, tone) for t in (-.045, 0, .045)]], tone, .02, 1))
        group(rig, f'arm{name}', ball(tuple(shoulder), .072, tone), limb(shoulder, elbow, .044, .040, tone))
        group(rig, f'fore{name}', ball(tuple(elbow), .058, tone), limb(elbow, hand, .042, .040, tone))
        group(rig, f'hand{name}', bone_hand(rig, name, tone))
    group(rig, 'hips', melt([ball((s * .10, 0, .53), (.11, .085, .085), tone, (0, s * 25, 0)) for s in (-1, 1)] + [ball((0, .02, .51), (.07, .07, .07), tone)], tone, .02, 2), *[ball((s * .10, -.075, .53), (.035, .03, .035), dark) for s in (-1, 1)])
    cloth_ = '#e0563f'
    group(rig, 'hips', _turned(_ring(.175, .030, cloth_, False), (0, 0, .585), (0, 0, 0)), slab((.02, -.18, .44), [(-.10, .14), (.10, .14), (.12, -.10), (.05, -.05), (.0, -.15), (-.06, -.06), (-.13, -.12)], .04, cloth(cloth_), (-12, 0, 0), bevel=.012))
    group(rig, 'chest', *[ball((0, .05, z), (.055, .06, .036), tone) for z in (.64, .71, .78, .85, .92, .99, 1.06, 1.13, 1.20)], limb((-.32, 0, 1.075), (.32, 0, 1.075), .040, .040, tone), box((0, -.185, .96), (.085, .05, .26), tone, bevel=.022))
    for z, r in ((1.0, .235), (.92, .255), (.84, .245), (.765, .205)):
        for s in (-1, 1):
            group(rig, 'chest', tube([(s * .02, .07, z + .03), (s * r * .85, .06, z + .03), (s * r * 1.05, -.06, z), (s * r * .65, -.175, z - .015), (s * .03, -.195, z + .0)], .031, tone))
    # Skull: big sockets with a friendly light in them, and a loose jaw.
    z = Z
    group(rig, 'head', melt([ball((0, .02, z + .07), (.325, .325, .30), tone), ball((0, -.13, z - .10), (.215, .18, .15), tone), *[ball((s * .185, -.17, z - .075), (.10, .10, .075), tone) for s in (-1, 1)]], tone, .02, 4))
    for s in (-1, 1):
        group(rig, 'head', *moved([ball((0, 0, 0), (.105, .055, .112), dark, (0, s * 10, 0)), ball((-.012, -.038, .0), (.042, .022, .046), clean('#7fe9ff', .2, 1.3)), ball((-.026, -.058, .018), (.014, .008, .014), clean('#ffffff', .2, 1))], (s * .130, -.262, z + .03), (4, 0, s * 17)))
        group(rig, 'head', tube([(s * .05, -.325, z + .150), (s * .14, -.315, z + .165), (s * .23, -.245, z + .185)], .030, tone, [1.1, 1, .5]))
    group(rig, 'head', slab((0, -.318, z - .055), [(0, .045), (.040, -.03), (.012, -.02), (0, -.035), (-.012, -.02), (-.040, -.03)], .03, dark, bevel=.006), tube([(-.145, -.26, z - .165), (0, -.325, z - .175), (.145, -.26, z - .165)], .014, dark))
    rig.bone('jaw', 'head', (0, 0, z - .1))
    group(rig, 'jaw', melt([ball((0, -.13, z - .235), (.175, .165, .065), tone), ball((0, -.19, z - .245), (.11, .11, .065), tone)], tone, .02, 3), *[box((x, -.29 + abs(x) * .28, z - .188), (.040, .03, .046), clean('#ffffff', .4), (0, 0, x * 160), bevel=.012) for x in (-.10, -.05, 0, .05, .10)])
    group(rig, 'head', *[box((x, -.312 + abs(x) * .30, z - .150), (.040, .03, .042), clean('#ffffff', .4), (0, 0, x * 160), bevel=.012) for x in (-.10, -.05, 0, .05, .10)], limb((0, .02, 1.15), (0, .02, 1.32), .055, .06, tone))
    heads.hat(rig, 'pot', '#a8b7cc', '#d9853a')
    rig.stance = {'R': BLADE, 'L': GUARD}
    rig.sh, rig.trunk = 1.0, [(.2, .6)]
    lid = [lathe((0, -.19, 0), [(0, -.04), (.30, -.03), (.30, .03), (0, .05)], cloth('#c98645', .7), (90, 0, 0), segments=40), *[box((x, -.235, 0), (.012, .02, .54 - abs(x) * .8), cloth('#8a5230'), bevel=.004) for x in (-.17, -.06, .06, .17)], *moved([_ring(.30, .035, '#a8b7cc')], (0, -.19, 0), (90, 0, 0)), ball((0, -.25, 0), (.085, .05, .085), steel('#a8b7cc'))]
    group(rig, 'handR', moved(sword('#c9d6e6', '#d9853a', '#8a5230', .84, .10), tuple(rig.rest['handR']), size=1.12))
    group(rig, 'handL', moved(lid, tuple(rig.rest['handL']), size=1.08))
    return add_slash(rig)


@model('dust-ghoul', claw)
def dust_ghoul():
    rig = person(skin='#a9c48a', hair='none', mood='fierce', top='#c98f4a', outfit='vest', undershirt='#efdcae', arms='skin', legs='#8a6238', trim='#e8d2a0', belt='#e8d2a0', buckle=None, boots='#a9c48a', boot_cuff='#e8d2a0', iris='#ff7a2a', eye_white='#fff3a8', glow_eyes=.5, claws='#fff3da', hands=1.18, jaw='thin', nose=.75, brow='#5f7a4a', build='slim', hold=((-.56, -.36, .86), (34, -10, 0)), off=((.56, -.38, .92), (30, 10, 0)), lean={'chest': (15, 0, 0), 'head': (-14, 0, 0)}, flush=.12, mask=None, lips='#5f7a4a')
    wrap = cloth('#efdcae', .9)
    for side in 'RL':
        elbow, hand = rig.rest[f'fore{side}'], rig.rest[f'hand{side}']
        axis = (hand - elbow).normalized()
        for along, wide in ((.15, 1.12), (.32, 1.10), (.50, 1.05), (.66, 1.0)):
            ring = _ring(rig.arm * wide * .92, .034, '#efdcae', False)
            ring.location, ring.rotation_mode, ring.rotation_quaternion = elbow.lerp(hand, along), 'QUATERNION', axis.to_track_quat('Z', 'Y')
            group(rig, f'fore{side}', ring)
        s = -1 if side == 'R' else 1
        group(rig, 'head', tube([(s * .32, .03, Z - .0), (s * .47, .06, Z + .10), (s * .58, .10, Z + .24)], .075, skin_paint('#a9c48a', flush=.12), [1.1, .9, .1]))
        group(rig, 'head', limb((s * .055, -.312, Z - .165), (s * .058, -.325, Z - .235), .018, .003, clean('#ffffff', .3)))
    group(rig, 'head', melt([tube([(math.cos(a) * .345 * f, math.sin(a) * .335 * f + .02, Z + .20 + tilt * math.cos(a) + off) for a in [i / 12 * TAU for i in range(13)]], .058, wrap) for tilt, off, f in ((.05, .0, 1.02), (-.05, .09, .93), (.04, .17, .74))] + [ball((0, .03, Z + .25), (.30, .30, .16), wrap), tube([(.27, .22, Z + .2), (.40, .34, Z + .06), (.38, .36, Z - .18)], .05, wrap, [1, 1.1, .3])], wrap, .021, 1))
    for z, tilt in ((.74, .03), (.86, -.04)):
        group(rig, 'chest', _loop([(math.cos(a) * .272, math.sin(a) * .235, z + tilt * math.cos(a)) for a in [i / 32 * TAU for i in range(33)]], .036, wrap))
    return add_slash(rig, '#fff6c8', '#ffd27a', .16)


# --- Elites and bosses ------------------------------------------------------------------------------

@model('black-banner-captain', slash, 3.05)
def black_banner_captain():
    rig = person(skin='tan', hair='#2a2634', style='long', beard='#2a2634', beard_style='full', mood='fierce', top='#4a5578', outfit='plate', trim=GOLD, cape='#d8323f', legs='#33394f', boots='#3a3048', hat='horned', hat_color='#4a5578', build='big', iris='#d8502a', brow='#2a2634', right=sword('#dfe9f5', GOLD, '#8c2f3f', 1.04, .135), hold=((-.72, -.24, .76), (30, -22, 0)), off=((.68, -.20, .74), (0, 0, 0)), size=1.08)
    flag = [pole(-.55, 1.42, .036, '#5a3a3a'), ball((0, 0, 1.46), .06, gilt()), limb((-.05, 0, 1.32), (.62, 0, 1.32), .026, .026, gilt()), slab((.31, 0, .98), [(-.28, .32), (-.28, -.30), (-.14, -.20), (0, -.34), (.14, -.20), (.28, -.30), (.28, .32)], .045, cloth('#33394f'), bevel=.015), slab((.31, -.03, 1.02), [(0, .17), (.12, 0), (0, -.17), (-.12, 0)], .03, clean('#ff4a4a', .4), bevel=.01)]
    group(rig, 'chest', *moved(flag, (.30, .42, .82), (-4, 10, 0)))
    return add_slash(rig, '#ffffff', '#ffb0a0', .15, .70)


@model('pit-champion', punch, 3.05)
def pit_champion():
    rig = person(skin='brown', hair='none', beard='#2a2028', beard_style='horseshoe', mood='fierce', top='#d8432f', outfit='vest', undershirt='#ffd9a0', arms='skin', legs='#4a5590', build='big', trim=GOLD, belt=None, boots='#7a4628', iris='#6a3418', hands=1.0, glove='#d8432f', size=1.14, hold=((-.70, -.36, .90), (24, 0, 0)), off=((.70, -.38, .94), (24, 0, 0)), head_size=.95, paint='#ffffff', jaw='square')
    r = max(radius for radius, z in rig.trunk if z < .70)
    group(rig, 'hips', lathe((0, 0, 0), [(r * .96, .55), (r * 1.09, .565), (r * 1.10, .71), (r * .96, .725)], cloth('#7a4628', .55), segments=48, squash=(1, .86)), ball((0, -r * .96, .635), (.135, .05, .115), gilt()), slab((0, -r * .96 - .05, .635), SUNNY, .03, clean('#e84a54', .4), bevel=.008), *[ball((s * .235, -r * .80, .635), .03, gilt()) for s in (-1, 1)])
    # Iron fists: a round gauntlet with studs over each hand.
    for side in 'RL':
        at = rig.rest[f'hand{side}']
        studs = [ball(tuple(at + Vector((x, -.20 + abs(x) * .25, z))), .040, gilt()) for x in (-.10, 0, .10) for z in (-.055, .055)]
        elbow = rig.rest[f'fore{side}']
        group(rig, f'hand{side}', melt([ball(tuple(at + Vector((0, -.02, 0))), (.205, .19, .185), steel('#b8c6da')), ball(tuple(at + Vector((0, -.12, 0))), (.17, .11, .15), steel('#b8c6da'))], steel('#b8c6da'), .024, 4), *studs)
        ring = _ring(rig.arm * 1.02, .042, GOLD)
        ring.location, ring.rotation_mode, ring.rotation_quaternion = elbow.lerp(at, .42), 'QUATERNION', (at - elbow).normalized().to_track_quat('Z', 'Y')
        group(rig, f'fore{side}', ring)
    group(rig, 'armR', *[limb(tuple(rig.rest['armR'] + Vector(a)), tuple(rig.rest['armR'] + Vector(a) * 1.9), .05, .005, clean('#fff3da', .4)) for a in ((-.13, 0, .10), (-.05, 0, .16), (-.17, 0, .0))])
    return add_slam(rig, .0, size=1.5, off=(0, -.24, 0))


@model('veil-executioner', chop, 3.05)
def veil_executioner():
    rig = person(skin='grey', hair='none', mood='fierce', hat='cowl', hat_color='#c83a5a', trim='#ffd9a0', mask='#7a2f58', top='#8a4a8a', outfit='leather', legs='#6a4a7a', boots='#6a4a7a', cape='#c83a5a', build='big', iris='#ff5a8a', glow_eyes=.3, glove='#6a4a7a', belt='#4a2f55', hem='#ffd9a0', right=great_axe(), right_size=1.12, hold=((-.72, -.26, .78), (12, -14, 0)), grip=.44, both=0, size=1.08)
    fall = slab((0, -.335, Z - .30), [(-.20, .16), (.20, .16), (.17, -.12), (.06, -.05), (0, -.17), (-.06, -.05), (-.17, -.12)], .045, cloth('#7a2f58'), (-6, 0, 0), bevel=.014)
    group(rig, 'head', fall)
    return add_slam(rig, 1.12, '#ffe0f0', '#ff8ac0', 1.35)


def great_axe(blade='#e6ecf8', wood='#8a5a4a'):
    half = [(.03, .10), (.16, .13), (.30, .30), (.39, .16), (.42, 0), (.39, -.16), (.30, -.30), (.16, -.13), (.03, -.10)]
    parts = [pole(-.40, 1.22, .048, wood), box((0, 0, 1.0), (.15, .15, .28), gilt(), bevel=.035), lathe((0, 0, 1.22), [(.06, -.03), (.05, .04), (0, .20)], steel(blade))]
    for side in (-1, 1):
        parts += [slab((0, 0, 1.0), [(side * x, z) for x, z in half], .075, steel(blade), bevel=.03), slab((0, 0, 1.0), [(side * x * .62, z * .55) for x, z in half], .10, steel('#c83a5a'), bevel=.02)]
    return parts + [ring for z in (-.3, .1, .3) for ring in moved([_ring(.052, .016, GOLD)], (0, 0, z))]


@model('ruin-magister', cast, 3.2)
def ruin_magister():
    rig = person(skin='pale', hair='#efeaff', style='highbun', fem=True, mood='smirk', hat='crown', hat_color=GOLD, second='#ff6ad0', top='#6a3fc0', outfit='robe', trim=GOLD, legs='#3f2a78', belt='#3f2a78', iris='#b04af0', tie=GOLD, cape='#4a2f96', right=orb_staff(), hold=((-.58, -.27, .80), (4, -6, 0)), open_left=True, off=((.56, -.36, 1.0), (-24, 0, 0)), size=1.10, skirt_folds=11)
    # A high collar like a fan of feathers, and three crystals that circle her.
    for i in range(9):
        a = math.pi * (i / 8 * .92 + .04)
        x, y = math.cos(a) * .30, math.sin(a) * .20 + .10
        group(rig, 'chest', *moved([slab((0, 0, .13), [(-.06, -.16), (.06, -.16), (.085, .06), (0, .22), (-.085, .06)], .035, cloth('#8a5ae8' if i % 2 else '#ff7ad0'), bevel=.012), ball((0, -.02, .24), .028, gilt())], (x, y, 1.12), (0, math.degrees(math.atan2(x, .34)), 0)))
    beads(rig, '#ffd96a', 9, '#ff6ad0', .034)
    rig.bone('float', 'chest', (0, 0, 1.2))
    for x, y, z, size in ((-.62, .30, 1.72, 1.0), (.70, .22, 1.62, 1.1), (.60, .34, 1.98, .75)):
        group(rig, 'float', *moved([lathe((0, 0, 0), [(0, -.16), (.075, -.02), (.075, .04), (0, .16)], clean('#8af0ff', .12, .55), segments=6, smooth=0)], (x, y, z), (8, 12, 0), size))
    return add_burst(rig, 1.30, '#e08aff', '#ffffff', size=1.25)


def orb_staff(length=1.02):
    parts = [pole(-.65, length, .042, '#4a2f78'), ball((0, 0, length + .22), .15, clean('#ff8ae6', .12, .6)), ball((-.05, -.10, length + .28), .035, clean('#ffffff', .1, 1)), lathe((0, 0, length - .02), [(.05, -.06), (.10, .02), (.12, .07), (.06, .08)], gilt())]
    parts += [tube([(s * .06, 0, length + .02), (s * .20, 0, length + .10), (s * .25, 0, length + .28), (s * .17, 0, length + .46)], .034, gilt(), [1.1, 1.1, .9, .1]) for s in (-1, 1)]
    return parts
