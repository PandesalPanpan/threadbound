"""Everybody on two legs, built from one description each."""
from gear import *

SKIN = {'fair': '#ffc79a', 'tan': '#e8a06a', 'brown': '#a86a42', 'deep': '#7a4a30', 'pale': '#ffdcc2', 'green': '#8ccf5a', 'grey': '#b9c3d4', 'bone': '#fff1d2'}


def person(skin='fair', hair='#6b3f22', style='short', beard=None, hat=None, hat_color='#3f8cff', top='#3f8cff', trim=GOLD, legs='#5b4a7a', boots=LEATHER,
           outfit='tunic', cape=None, right=None, left=None, back=None, build='normal', iris='#2a2020', brow=None, lashes=False, mask=None, scarf=None, glove=None, arms=None, right_turn=(0, 0, 0), left_turn=(0, 0, 0)):
    """right / left / back: finished gear parts. Right is the hand nearer the viewer."""
    rig = Rig()
    wide = {'slim': .88, 'normal': 1.0, 'big': 1.24}[build]
    flesh = mat(SKIN.get(skin, skin), .5)
    skin_dark = SKIN.get(skin, skin)
    cloth, trimmed = mat(top, .65), gilt(trim) if trim == GOLD else mat(trim, .55)
    metal = outfit == 'plate'
    chest = steel(top) if metal else cloth
    sleeve = steel(top) if metal else mat(arms, .65) if arms else flesh if outfit in ('vest', 'bare') else cloth
    hand = mat(glove, .65) if glove else flesh

    rig.bone('hips', 'root', (0, 0, .52))
    rig.bone('chest', 'hips', (0, 0, .62))
    rig.bone('head', 'chest', (0, 0, 1.2))
    for name, side in (('R', -1), ('L', 1)):
        rig.bone(f'leg{name}', 'hips', (side * .17 * wide, 0, .5))
        rig.bone(f'arm{name}', 'chest', (side * .36 * wide, 0, 1.08))
        rig.bone(f'hand{name}', f'arm{name}', (side * .57 * wide, -.12, .84))

    # Legs: short and sturdy, with big boots.
    for name, side in (('R', -1), ('L', 1)):
        x = side * (.12 if outfit == 'robe' else .175) * wide
        group(rig, f'leg{name}', limb((x * .8, 0, .42 if outfit == 'robe' else .46), (x * 1.08, 0, .24), (.09 if outfit == 'robe' else .135) * wide, (.09 if outfit == 'robe' else .115) * wide, steel(top) if metal else mat(legs, .7)),
              melt([ball((x * 1.12, .0, .13), (.13, .14, .13)
, mat(boots)), ball((x * 1.15, -.1, .085), (.13, .17, .085), mat(boots))], mat(boots, .6)),
              lathe((x * 1.1, 0, .2), [(.135, 0), (.155, .03), (.155, .08), (.135, .1)], trimmed if metal else mat(boots, .6)))

    # Body.
    w = wide
    if outfit == 'robe':
        group(rig, 'hips', lathe((0, 0, 0), [(.0, .1), (.38 * w, .1), (.36 * w, .16), (.29 * w, .42), (.25 * w, .62)], cloth, squash=(1, .85)),
              lathe((0, 0, 0), [(.375 * w, .09), (.4 * w, .1), (.39 * w, .17), (.365 * w, .18)], trimmed, squash=(1, .85)),
              slab((0, -.3 * w, .37), [(-.05, -.23), (-.04, .22), (.04, .22), (.05, -.23)], .05, trimmed, (-13, 0, 0), bevel=.015))
    elif outfit in ('plate', 'tunic', 'coat', 'leather'):
        flare = .33 if outfit != 'coat' else .37
        low = .4 if outfit != 'coat' else .27
        group(rig, 'hips', lathe((0, 0, 0), [(.0, low + .04), (flare * w, low), (flare * w, low + .05), (.27 * w, .62)], mat(trim if metal and trim != GOLD else top, .65) if not metal else mat(cape or '#d9483b', .7), squash=(1, .82)))
    else:
        group(rig, 'hips', lathe((0, 0, 0), [(.0, .42), (.27 * w, .44), (.27 * w, .62)], mat(legs, .7), squash=(1, .82)))
    body = flesh if outfit == 'bare' else chest
    group(rig, 'chest', lathe((0, 0, 0), [(.24 * w, .58), (.27 * w, .66), (.33 * w, .9), (.31 * w, 1.06), (.2 * w, 1.17), (.1, 1.22)], body, squash=(1, .78)),
          lathe((0, 0, 0), [(.27 * w, .575), (.295 * w, .59), (.295 * w, .66), (.27 * w, .675)], mat(LEATHER, .6), squash=(1, .82)),
          box((0, -.245 * w, .62), (.13, .05, .11), gilt(), bevel=.025))
    front = -.27 * w
    if metal:
        group(rig, 'chest', slab((0, front + .03, .9), [(0, .15), (.19 * w, .1), (.15 * w, -.12), (0, -.2), (-.15 * w, -.12), (-.19 * w, .1)], .1, steel(top), bevel=.04),
              slab((0, front - .025, .9), [(0, .09), (.075, 0), (0, -.1), (-.075, 0)], .04, gilt(trim), bevel=.015))
    elif outfit == 'leather':
        group(rig, 'chest', box((0, front + .06, .9), (.09, .09, .58), mat(LEATHER, .6), (-4, 34, 0), bevel=.025), ball((.03, front, .94), .045, gilt()))
    elif outfit == 'vest':
        group(rig, 'chest', slab((0, front + .05, .9), [(-.07, .2), (.07, .2), (.045, -.24), (-.045, -.24)], .08, flesh, (-4, 0, 0), bevel=.02))
    elif outfit in ('tunic', 'coat', 'robe'):
        group(rig, 'chest', slab((0, front + .035, .92), [(-.11, .2), (0, .04), (.11, .2), (.14, .17), (0, -.04), (-.14, .17)], .07, trimmed, (-5, 0, 0), bevel=.015))
    elif outfit == 'bare':
        group(rig, 'chest', ball((-.12 * w, front + .09, .95), (.13, .08, .11), flesh), ball((.12 * w, front + .09, .95), (.13, .08, .11), flesh),
              box((0, front + .06, .92), (.085, .09, .62), mat(LEATHER, .6), (-4, -36, 0), bevel=.025))

    # Arms swing from the shoulder; fists are big.
    for name, side in (('R', -1), ('L', 1)):
        shoulder, elbow, fist = Vector((side * .36 * w, 0, 1.06)), Vector((side * .52 * w, -.02, .88)), Vector((side * .585 * w, -.17, .78))
        r = .105 * w
        group(rig, f'arm{name}', limb(shoulder, elbow, r * 1.08, r * .95, sleeve), limb(elbow, fist + Vector((0, .05, .02)), r * .95, r * .82, sleeve if outfit not in ('leather',) else mat(LEATHER, .6)))
        if metal:
            group(rig, f'arm{name}', lathe((side * .4 * w, 0, 1.06), [(.2, -.06), (.205, 0), (.16, .11), (.07, .165), (0, .175)], steel(top), (0, side * 28, 0)), lathe((side * .4 * w, 0, 1.06), [(.2, -.085), (.222, -.07), (.222, -.03), (.2, -.015)], gilt(trim), (0, side * 28, 0)))
        elif outfit in ('robe', 'coat'):
            group(rig, f'arm{name}', lathe(tuple(elbow), [(r * .95, 0), (r * 1.55, .2), (r * 1.3, .2)], cloth, (68, 0, side * 25)))
        cuff = limb(fist + Vector((-side * .02, .1, .03)), fist + Vector((-side * .005, .035, .01)), r * 1.12, r * 1.12, gilt(trim) if metal else mat(glove or LEATHER, .6))
        group(rig, f'arm{name}', cuff)
        group(rig, f'hand{name}', ball(tuple(fist), (.125, .13, .125), hand), limb(fist + Vector((-side * .05, -.09, .05)), fist + Vector((-side * .1, -.1, -.01)), .045, .04, hand))

    # Head: big, friendly, with a strong nose and brows.
    z = 1.5
    rough = hair if hair != 'none' else '#5a3a24'
    group(rig, 'head', limb((0, 0, 1.1), (0, 0, 1.28), .12, .12, flesh), melt([ball((0, 0, z + .03), (.335, .315, .33), flesh), ball((0, -.05, z - .15), (.265, .25, .2), flesh)], flesh, .03, 6),
          ball((-.335, .02, z - .02), (.06, .075, .1), flesh), ball((.335, .02, z - .02), (.06, .075, .1), flesh),
          ball((0, -.345, z - .045), (.062, .075, .055), flesh), eyes((0, -.288, z + .045), .122, .07, iris, lid=skin_dark))
    if mask:
        group(rig, 'head', lathe((0, -.02, z), [(.2, -.32), (.3, -.24), (.345, -.08), (.35, -.03), (.32, -.01)], mat(mask, .75), squash=(1, .98)))
    else:
        group(rig, 'head', tube([(-.095, -.29, z - .145), (-.03, -.318, z - .178), (.05, -.316, z - .175), (.12, -.285, z - .125)], .014, mat('#8a3b35')) if not beard else None)
    for side in (-1, 1):
        group(rig, 'head', limb((side * .05, -.335, z + (.142 if lashes else .125)), (side * .2, -.285, z + (.182 if lashes else .175)), .018 if lashes else .034, .01 if lashes else .02, mat(brow or beard or rough, .8)))
        if lashes:
            group(rig, 'head', limb((side * .17, -.3, z + .1), (side * .235, -.275, z + .14), .017, .006, mat('#33231f')))
    if hair != 'none':
        _hair(rig, style, rough, z, covered=hat not in (None, 'band', 'circlet', 'crown'))
    if beard:
        _beard(rig, beard, z, 'long' if build == 'big' else 'short')
    if scarf:
        group(rig, 'chest', lathe((0, 0, 1.19), [(.2, -.06), (.26, -.02), (.25, .06), (.18, .09)], mat(scarf, .8)), slab((.16, -.24, 1.05), [(-.07, .1), (.07, .1), (.1, -.2), (-.03, -.23)], .06, mat(scarf, .8), (0, -12, 0), bevel=.025))
    _hat(rig, hat, hat_color, trim, z)

    if cape:
        rig.bone('cape', 'chest', (0, .2, 1.12))
        group(rig, 'cape', slab((0, .27, .68), [(-.22, .46), (.22, .46), (.36, .1), (.45, -.42), (.2, -.36), (0, -.45), (-.2, -.36), (-.45, -.42), (-.36, .1)], .07, mat(cape, .75), (9, 0, 0), bevel=.03),
              lathe((0, .02, 1.13), [(.2, -.05), (.27, -.02), (.25, .05), (.19, .07)], mat(cape, .75)))
    if back:
        group(rig, 'chest', back)
    rx, lx = -.585 * w, .585 * w
    if right:
        group(rig, 'handR', moved([p for p in right if p], (rx - .02, -.2, .78), right_turn, 1.16))
    if left:
        group(rig, 'handL', moved([p for p in left if p], (lx + .02, -.24, .8), left_turn, 1.08))
    return rig


def _hair(rig, style, color, z, covered=False):
    tone = mat(color, .6)
    if covered:
        # Under a hat only the sides, the fringe's edge and the back show.
        group(rig, 'head', melt([ball((0, .12, z - .02), (.335, .24, .2), tone), ball((-.3, -.05, z + .0), (.06, .12, .17), tone), ball((.3, -.05, z + .0), (.06, .12, .17), tone)], tone, .028, 6))
        if style in ('short', 'spiky', 'mohawk'):
            return
    if not covered and style in ('short', 'spiky', 'long', 'tail', 'bun', 'bob'):
        group(rig, 'head', melt([ball((0, .045, z + .12), (.36, .33, .29), tone), ball((-.14, -.2, z + .27), (.19, .13, .1), tone, (24, -20, 0)), ball((.15, -.2, z + .26), (.2, .13, .1), tone, (24, 24, 0)),
                                 ball((-.3, -.03, z + .06), (.07, .15, .17), tone), ball((.3, -.03, z + .06), (.07, .15, .17), tone)], tone, .028, 6))
    if style == 'spiky':
        group(rig, 'head', *[limb((x, y, z + .28), (x * 1.5, y * 1.5 - .02, z + h), .13, .02, tone) for x, y, h in ((0, -.1, .56), (-.17, -.03, .5), (.17, -.03, .53), (-.12, .15, .5), (.13, .15, .48), (-.27, .06, .36), (.27, .06, .38))])
    if style == 'long':
        group(rig, 'head', melt([ball((0, .2, z - .1), (.33, .16, .36), tone), ball((-.29, .05, z - .18), (.1, .13, .3), tone), ball((.29, .05, z - .18), (.1, .13, .3), tone)], tone, .03, 6))
    if style == 'bob':
        group(rig, 'head', melt([ball((0, .14, z - .05), (.35, .2, .25), tone), ball((-.31, -.03, z - .08), (.09, .15, .2), tone), ball((.31, -.03, z - .08), (.09, .15, .2), tone)], tone, .03, 6))
    if style == 'tail' and covered:
        rig.bone('tail', 'head', (0, .3, z - .05))
        group(rig, 'tail', tube([(0, .28, z), (.03, .45, z - .02), (.08, .5, z - .25), (.05, .42, z - .5)], .1, tone, [.8, 1.1, 1, .15]))
    elif style == 'tail':
        rig.bone('tail', 'head', (0, .28, z + .24))
        group(rig, 'tail', ball((0, .33, z + .26), .075, mat('#e5483c', .6)), tube([(0, .33, z + .28), (.03, .5, z + .33), (.08, .55, z + .05), (.05, .47, z - .25)], .115, tone, [.8, 1.1, 1, .15]))
    if style == 'bun' and not covered:
        group(rig, 'head', ball((0, .12, z + .45), .14, tone), lathe((0, .1, z + .36), [(.11, -.02), (.11, .03)], mat('#e5483c')))
    if style == 'mohawk':
        group(rig, 'head', *[limb((0, y, z + .27), (0, y * 1.35, z + h), .07, .035, tone) for y, h in ((-.2, .46), (-.08, .56), (.06, .58), (.19, .5), (.29, .36))])


def _beard(rig, color, z, length):
    tone = mat(color, .7)
    low = -.36 if length == 'long' else -.27
    group(rig, 'head', melt([ball((0, -.12, z - .2), (.27, .22, .15), tone), ball((0, -.2, z + low), (.17, .13, .15), tone), ball((-.25, -.03, z - .1), (.075, .14, .15), tone), ball((.25, -.03, z - .1), (.075, .14, .15), tone)], tone, .028, 5),
          limb((-.02, -.36, z - .105), (-.17, -.32, z - .15), .05, .015, tone), limb((.02, -.36, z - .105), (.17, -.32, z - .15), .05, .015, tone))


def _hat(rig, hat, color, trim, z):
    if not hat:
        return
    soft, hard = mat(color, .7), steel(color)
    edge = gilt(trim) if trim == GOLD else mat(trim, .6)
    if hat == 'helm':
        parts = [lathe((0, .02, z), [(.375, .1), (.385, .16), (.35, .3), (.23, .42), (0, .47)], hard), lathe((0, .02, z), [(.38, .07), (.405, .08), (.405, .15), (.38, .16)], edge), box((0, -.36, z + .02), (.07, .07, .24), edge, (-6, 0, 0), bevel=.02),
                 box((-.35, -.06, z - .06), (.05, .22, .28), hard, bevel=.02), box((.35, -.06, z - .06), (.05, .22, .28), hard, bevel=.02)]
    elif hat == 'plume':
        parts = [lathe((0, .02, z), [(.375, .1), (.385, .16), (.35, .3), (.23, .42), (0, .47)], hard), lathe((0, .02, z), [(.38, .07), (.405, .08), (.405, .15), (.38, .16)], edge),
                 box((-.35, -.06, z - .06), (.05, .22, .28), hard, bevel=.02), box((.35, -.06, z - .06), (.05, .22, .28), hard, bevel=.02),
                 tube([(0, .0, z + .42), (0, .0, z + .62), (0, .22, z + .72), (0, .46, z + .5), (0, .5, z + .25)], .1, mat('#e5483c', .8), [.5, 1.1, 1.3, 1, .2])]
    elif hat == 'horned':
        parts = [lathe((0, .02, z), [(.375, .1), (.385, .16), (.35, .3), (.23, .42), (0, .47)], hard), lathe((0, .02, z), [(.38, .07), (.405, .08), (.405, .15), (.38, .16)], edge)]
        parts += [tube([(s * .3, .02, z + .24), (s * .5, .02, z + .27), (s * .6, .0, z + .45), (s * .54, -.02, z + .62)], .085, mat('#fff0cf', .5), [1.1, 1, .7, .1]) for s in (-1, 1)]
    elif hat == 'hood':
        parts = [melt([ball((0, .07, z + .06), (.41, .36, .4), soft), limb((0, .12, z + .3), (0, .34, z + .42), .15, .04, soft)], soft, .03, 6), lathe((0, .06, z - .33), [(.24, -.05), (.33, .0), (.34, .1), (.28, .17)], soft)]
        parts += [tube([(-.24, -.22, z - .26), (-.36, -.2, z + .02), (-.27, -.25, z + .3), (0, -.29, z + .42), (.27, -.25, z + .3), (.36, -.2, z + .02), (.24, -.22, z - .26)], .055, soft)]
    elif hat == 'wizard':
        parts = [lathe((0, .02, z + .2), [(0, -.02), (.56, -.03), (.58, .0), (.36, .07), (.31, .1), (.24, .3), (.14, .5), (.06, .62)], soft), limb((0, .02, z + .8), (.12, .12, z + .92), .062, .03, soft), lathe((0, .02, z + .2), [(.335, .07), (.345, .09), (.325, .16), (.3, .17)], edge)]
    elif hat == 'cap':
        parts = [melt([ball((0, .03, z + .17), (.39, .37, .23), soft), ball((.1, .1, z + .28), (.26, .26, .15), soft)], soft, .03, 6), lathe((0, .0, z + .14), [(.365, -.03), (.385, 0), (.37, .05)], edge)]
    elif hat == 'brim':
        parts = [lathe((0, .02, z + .19), [(0, -.02), (.56, .0), (.58, .03), (.34, .06), (.31, .1), (.27, .28), (.2, .32), (0, .29)], soft), lathe((0, .02, z + .19), [(.325, .055), (.34, .07), (.325, .125), (.3, .13)], edge)]
    elif hat == 'band':
        parts = [lathe((0, .02, z + .15), [(.345, -.045), (.365, -.03), (.365, .04), (.345, .05)], soft), slab((.06, .4, z + .08), [(-.05, .1), (.05, .1), (.12, -.2), (.0, -.14), (-.08, -.22)], .04, soft, bevel=.01)]
    elif hat == 'crown':
        parts = [lathe((0, .02, z + .27), [(.3, -.05), (.33, -.04), (.34, .06), (.31, .07)], edge)] + [slab((math.cos(a) * .32, .02 + math.sin(a) * .32, z + .36), [(-.06, -.04), (0, .14), (.06, -.04)], .05, edge, (0, 0, math.degrees(a) + 90), bevel=.015) for a in [i / 7 * TAU for i in range(7)]]
    elif hat == 'circlet':
        parts = [lathe((0, .0, z + .2), [(.35, -.02), (.37, 0), (.35, .02)], edge), ball((0, -.35, z + .23), .05, mat(color, .15, 0, .8))]
    elif hat == 'skullcap':
        parts = [lathe((0, .02, z + .02), [(.37, .05), (.385, .12), (.35, .28), (.23, .4), (0, .44)], soft), tube([(0, .02, z + .42), (0, .05, z + .52)], .03, edge)]
    group(rig, 'head', parts)


# --- Movement. Each takes t from 0 to 1 and returns a pose. -----------------------------------

def _wave(t, shift=0.0):
    return math.sin((t + shift) * TAU)


def person_idle(t):
    up = _wave(t)
    return {
        'hips': {'loc': (0, 0, .012 * up), 'scale': (1 + .008 * up, 1, 1 + .014 * up)}, 'chest': {'rot': (1.2 * up, 0, 0)}, 'head': {'rot': (-1.5 * _wave(t, -.12), 0, 2.2 * up), 'loc': (0, 0, .01 * _wave(t, -.1))},
        'armR': {'rot': (3.5 * _wave(t, -.12), 0, 0)}, 'armL': {'rot': (-3 * _wave(t, -.12), 0, 0)}, 'cape': {'rot': (3.5 * _wave(t, -.25) + 2, 0, 0)}, 'tail': {'rot': (5 * _wave(t, -.25), 0, 4 * up)},
    }


def person_walk(t):
    step = _wave(t)
    lift = abs(math.cos(t * TAU))
    return {
        'hips': {'loc': (0, 0, .05 * lift), 'rot': (5, 0, 5 * step)}, 'chest': {'rot': (0, 0, -9 * step)}, 'head': {'rot': (-4, 0, 4 * step)},
        'legR': {'rot': (36 * step, 0, 0)}, 'legL': {'rot': (-36 * step, 0, 0)}, 'armR': {'rot': (-24 * step, 0, 0)}, 'armL': {'rot': (24 * step, 0, 0)},
        'cape': {'rot': (22 + 7 * _wave(t * 2), 0, 0)}, 'tail': {'rot': (16 + 10 * _wave(t * 2), 0, 6 * step)},
    }


def _keys(t, stops):
    """Eased values between (time, value) stops."""
    for (t0, a), (t1, b) in zip(stops, stops[1:]):
        if t <= t1:
            k = (t - t0) / max(1e-6, t1 - t0)
            k = k * k * (3 - 2 * k)
            return a + (b - a) * k
    return stops[-1][1]


def person_attack(t):
    """Wind up, strike, settle. Starts and ends in the resting pose."""
    arm = _keys(t, [(0, 0), (.32, 128), (.55, -42), (.72, -30), (1, 0)])
    lean = _keys(t, [(0, 0), (.32, -11), (.55, 20), (.72, 14), (1, 0)])
    turn = _keys(t, [(0, 0), (.32, -22), (.55, 30), (.72, 20), (1, 0)])
    step = _keys(t, [(0, 0), (.32, .05), (.55, -.17), (.72, -.13), (1, 0)])
    return {
        'hips': {'loc': (0, step, -.02 * abs(lean) / 20), 'rot': (lean * .55, 0, turn * .4)}, 'chest': {'rot': (lean * .6, 0, turn)}, 'head': {'rot': (-lean * .7, 0, -turn * .8)},
        'armR': {'rot': (-arm, 0, 0)}, 'armL': {'rot': (arm * .16, 0, 0)}, 'legR': {'rot': (-lean * 1.1, 0, 0)}, 'legL': {'rot': (lean * 1.0, 0, 0)}, 'cape': {'rot': (6 + abs(lean) * 1.4, 0, 0)}, 'tail': {'rot': (lean, 0, -turn * .5)},
    }


PEOPLE_MOVES = {'idle': person_idle, 'walk': person_walk, 'attack': person_attack}
