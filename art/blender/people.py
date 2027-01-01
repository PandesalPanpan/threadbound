"""Everybody on two legs, built from one description each.

person(...) returns a Person: bones, a resting stance for both hands, and hidden
effects (slash, spark, arrow) that the attacks in this file switch on.
"""
from mathutils import Euler, Quaternion

import heads
from heads import *
from heads import _fluff, _loop, _ring, _spline
from kit import _object, _turned

SKIN = {'fair': '#ffc79a', 'tan': '#e8a06a', 'brown': '#a86a42', 'deep': '#7a4a30', 'pale': '#ffdcc2', 'green': '#8ccf5a', 'grey': '#b9c3d4', 'bone': '#fff1d2', 'olive': '#d9a066', 'gold': '#f2b37c'}

# sh: shoulder width, r: arm thickness, leg: leg thickness; trunk: (radius, height) from the hips up.
BUILDS = {
    'slim': dict(sh=.90, r=.090, leg=.108, trunk=[(.235, .55), (.222, .66), (.238, .78), (.285, .94), (.280, 1.04), (.19, 1.14), (.10, 1.2)]),
    'normal': dict(sh=1.0, r=.105, leg=.122, trunk=[(.265, .55), (.262, .66), (.285, .78), (.335, .94), (.322, 1.05), (.21, 1.15), (.11, 1.21)]),
    'big': dict(sh=1.24, r=.142, leg=.150, trunk=[(.305, .55), (.310, .66), (.355, .79), (.432, .96), (.415, 1.07), (.27, 1.18), (.13, 1.24)]),
    'stout': dict(sh=1.12, r=.124, leg=.142, trunk=[(.335, .54), (.395, .64), (.420, .76), (.390, .92), (.352, 1.05), (.23, 1.15), (.12, 1.21)]),
}


def _euler(turn):
    return Euler([math.radians(a) for a in turn]).to_quaternion()


class Person(Rig):
    """Bones plus a stance. Hands are placed by where they are and how they turn; elbows follow."""

    def __init__(self):
        super().__init__()
        self.size, self.stance, self.grip, self.effects, self.base = 1.0, {}, None, {}, {}
        self.string, self.both, self.head_size = None, 1, 1

    def effect(self, name, bone, at, *parts):
        self.bone(name, bone, at)
        group(self, name, *parts)
        self.effects[name] = True

    def _hand(self, side, moves):
        """Where this fist goes, and how what it holds is turned, in the chest's resting space."""
        rest = self.rest[f'hand{side}']
        at, turn = self.stance.get(side, (rest, (0, 0, 0)))
        at, spin = Vector(at), _euler(turn)
        want = moves.get(side)
        if want:
            mix = want.get('mix', 1)
            at = at.lerp(Vector(want['at']) if 'at' in want else at, mix) + Vector(want.get('by', (0, 0, 0)))
            goal = want.get('spin') or (_euler(want['turn']) if 'turn' in want else spin)
            spin = spin.slerp(goal, mix)
        swing = moves.get(f'arm{side}', {}).get('rot')
        if swing:
            whole, joint = _euler(swing), self.rest[f'arm{side}']
            at, spin = joint + whole @ (at - joint), whole @ spin
        return at, spin

    def _reach(self, side, at, spin):
        shoulder, elbow, fist = (self.rest[f'{part}{side}'] for part in ('arm', 'fore', 'hand'))
        upper, lower = (elbow - shoulder), (fist - elbow)
        line = at - shoulder
        far = min(max(line.length, abs(upper.length - lower.length) + .03), upper.length + lower.length - .004)
        line = line.normalized() if line.length > 1e-5 else Vector((0, -1, 0))
        out = 1 if side == 'L' else -1
        pole = Vector((out * .75, .45, -.75))
        pole = (pole - line * pole.dot(line)).normalized()
        along = (upper.length ** 2 - lower.length ** 2 + far ** 2) / (2 * far)
        bend = math.sqrt(max(0.0, upper.length ** 2 - along ** 2))
        joint = line * along + pole * bend
        first = upper.rotation_difference(joint)
        second = lower.rotation_difference(line * far - joint)
        for bone, turn in ((f'arm{side}', first), (f'fore{side}', first.inverted() @ second), (f'hand{side}', second.inverted() @ spin)):
            self.bones[bone].rotation_mode, self.bones[bone].rotation_quaternion = 'QUATERNION', turn

    def pose(self, moves):
        moves = dict(moves)
        for bone, turn in self.base.items():
            own = dict(moves.get(bone, {}))
            own['rot'] = tuple(a + b for a, b in zip(own.get('rot', (0, 0, 0)), turn))
            moves[bone] = own
        for name in self.effects:
            moves.setdefault(name, {'scale': .0001})
        draw = moves.pop('draw', {}).get('by', 0) if 'draw' in moves else 0
        super().pose(moves)
        root = self.bones['root']
        root.scale = [axis * self.size for axis in root.scale]
        self.bones['head'].scale = [axis * self.head_size for axis in self.bones['head'].scale]
        right, turn_r = self._hand('R', moves)
        left, turn_l = self._hand('L', moves)
        hold = max(self.both, moves.pop('both', {}).get('by', 0)) if self.grip is not None else 0
        if hold:
            # The other hand slides along whatever the first one holds.
            other = right + turn_r @ Vector((0, 0, self.grip))
            left, turn_l = left.lerp(other, hold), turn_l.slerp(turn_r, hold)
        if self.string is not None:
            nock = Vector((self.string['x'] - draw, 0, 0))
            for bone, s in (('stringA', 1), ('stringB', -1)):
                self.bones[bone].rotation_euler = (0, s * math.atan2(draw, self.string['z']), 0)
                self.bones[bone].scale = (1, 1, math.hypot(draw, self.string['z']) / self.string['z'])
            if draw > .02:
                pull = moves.get('R', {}).get('mix', 1)
                right = right.lerp(left + turn_l @ nock, pull)
                turn_r = turn_l
        self._reach('R', right, turn_r)
        self._reach('L', left, turn_l)


# --- Hands and feet ------------------------------------------------------------------------------

def fist(at, side, material, size=1.0):
    """A closed hand around a shaft that stands along Z."""
    parts = [ball((side * .018, .012, 0), (.098, .098, .108), material)]
    for i, h in enumerate((.066, .022, -.022, -.064)):
        parts.append(tube([(side * .085, -.03, h), (side * .045, -.112, h), (-side * .045, -.108, h), (-side * .078, -.045, h)], .033 - .002 * abs(i - 1), material, [.9, 1.1, 1.05, .8]))
    parts.append(tube([(-side * .05, .03, .085), (-side * .085, -.045, .100), (-side * .035, -.108, .092)], .036, material, [.9, 1.1, .85]))
    return moved(parts, at, size=size)


def open_hand(at, side, material, size=1.0, claws=None):
    """A spread hand: palm towards -Y, fingers up."""
    parts = [ball((0, 0, .02), (.088, .052, .092), material)]
    for i, (x, tall) in enumerate(((-.066, .16), (-.022, .19), (.022, .185), (.064, .15))):
        parts.append(tube([(x * .8, 0, .06), (x * 1.15, -.012, .12), (x * 1.35, -.045, tall + .01)], .030, material, [1, 1.05, .75]))
        if claws:
            parts.append(limb((x * 1.35, -.045, tall + .01), (x * 1.55, -.10, tall + .075), .024, .004, mat(claws, .4)))
    parts.append(tube([(-side * .05, -.01, -.02), (-side * .115, -.03, .03), (-side * .135, -.05, .085)], .033, material, [1, 1.05, .75]))
    if claws:
        parts.append(limb((-side * .135, -.05, .085), (-side * .15, -.09, .15), .024, .004, mat(claws, .4)))
    return moved(parts, at, size=size)


def boot(x, side, color, sole='#4a2f22', cuff=None, tall=.30, wide=1.0):
    leather, w = cloth(color, .55, .86, 1.12), wide
    shaft = melt([limb((x, .01, tall), (x, .015, .12), .118 * w, .112 * w, leather), ball((x + side * .012, -.075, .098), (.122 * w, .175, .088), leather, (0, 0, side * 8)), ball((x, .05, .09), (.108 * w, .105, .085), leather)], leather, .022, 4)
    base = melt([ball((x + side * .012, -.075, .035), (.130 * w, .186, .034), mat(sole)), ball((x, .06, .035), (.115 * w, .112, .034), mat(sole))], mat(sole, .8), .02, 2)
    parts = [shaft, base]
    if cuff is not False:
        parts.append(lathe((x, .01, tall), [(.112 * w, -.065), (.146 * w, -.055), (.150 * w, .02), (.118 * w, .035)], cloth(cuff or color, .6), segments=32))
    return parts


# --- The body ------------------------------------------------------------------------------------

def person(skin='fair', hair='#6b3f22', style='short', beard=None, hat=None, hat_color='#3f8cff', top='#3f8cff', trim=GOLD, legs='#5b4a7a', boots=LEATHER,
           outfit='tunic', cape=None, right=None, left=None, back=None, build='normal', iris='#5a3a22', brow=None, lashes=False, mask=None, scarf=None, glove=None, arms=None, right_turn=(0, 0, 0), left_turn=(0, 0, 0),
           fem=None, mood=None, beard_style=None, second='#e5483c', tie='#e5483c', belt=LEATHER, buckle=GOLD, hem=None, size=1.0, head_size=1.0, hold=None, off=None, grip=None, both=1, open_right=False, open_left=False, claws=None,
           extras=(), hands=1.0, jaw=None, lips=None, stubble=None, freckles=False, paint=None, glasses=None, patch=None, eye_white='#ffffff', nose=1.0, glow_eyes=0.0, brow_thick=1.0, lean=None, right_size=1.12, left_size=1.08, cape_len=1.0, missile=False,
           shoulder=None, undershirt=None, boot_cuff=None, flush=.34, skirt_folds=9):
    """right / left / back: finished gear parts, gripped at their origin. Right is the hand nearer the viewer.

    hold / off: ((x, y, z), (turn x, y, z)) for the right and left hand at rest. grip: how far along the
    right hand's weapon the left hand holds on (both=0: only while striking). extras: [(bone, parts)] placed in rest-pose space.
    """
    rig, form = Person(), BUILDS[build]
    rig.size, rig.head_size, rig.grip, rig.both = size, head_size, grip, both
    fem = lashes if fem is None else fem
    mood = mood or ('smirk' if fem else 'smile')
    tone = SKIN.get(skin, skin)
    sh, r, leg = form['sh'] * (.94 if fem else 1), form['r'] * (.9 if fem else 1), form['leg'] * (.94 if fem else 1)
    trunk = [(radius * (.95 if fem else 1) * (.92 if fem and .6 < z < .8 else 1), z) for radius, z in form['trunk']]
    flesh, fabric = skin_paint(tone), cloth(top)
    metal, robe = outfit == 'plate', outfit == 'robe'
    shell = steel(top) if metal else fabric
    edge = gilt(trim) if trim == GOLD else cloth(trim)
    bare_arms = outfit in ('vest', 'bare', 'overalls')
    sleeve = steel(top) if metal else flesh if arms == 'skin' else cloth(arms) if arms else cloth(undershirt) if undershirt else flesh if bare_arms else fabric
    fingers = cloth(glove, .6) if glove else flesh
    flat = .82 if build != 'stout' else .92

    rig.bone('hips', 'root', (0, 0, .52))
    rig.bone('chest', 'hips', (0, 0, .62))
    rig.bone('head', 'chest', (0, 0, 1.2))
    for name, side in (('R', -1), ('L', 1)):
        rig.bone(f'leg{name}', 'hips', (side * .15 * form['sh'], 0, .5))
        rig.bone(f'arm{name}', 'chest', (side * .345 * sh, 0, 1.065))
        rig.bone(f'fore{name}', f'arm{name}', (side * (.345 * sh + .155), .035, .855))
        rig.bone(f'hand{name}', f'fore{name}', (side * (.345 * sh + .205), -.165, .715))
    fists = {name: rig.rest[f'hand{name}'] for name in 'RL'}
    rig.stance['R'] = hold or (tuple(fists['R']), right_turn)
    rig.stance['L'] = off or (tuple(fists['L']), left_turn)
    if lean:
        rig.base.update(lean)

    # Legs: short, sturdy, a little apart.
    for name, side in (('R', -1), ('L', 1)):
        x = side * .165 * (form['sh'] ** .6)
        trouser = steel(top) if metal else cloth(legs, .75)
        group(rig, f'leg{name}', limb((x * .82, 0, .50), (x, .0, .27), leg * 1.16, leg * .96, trouser), boot(x * 1.03, side, boots, cuff=boot_cuff or (trim if metal and trim != GOLD else None), wide=leg / .122))
        if metal:
            group(rig, f'leg{name}', ball((x * 1.0, -.075, .36), (.098, .07, .085), steel(top)), lathe((x * 1.03, .01, .30), [(.13, -.03), (.158, -.02), (.158, .03), (.13, .04)], edge))

    # Trunk.
    body = flesh if outfit == 'bare' else cloth(undershirt) if undershirt else shell
    smooth = _spline(trunk, 5)
    group(rig, 'chest', lathe((0, 0, 0), smooth, body, squash=(1, flat), smooth=0, segments=48))

    def at_front(z, out=0.0, x=0.0):
        """The point on the chest's surface at this height."""
        radius = next((a[0] + (b[0] - a[0]) * (z - a[1]) / max(1e-6, b[1] - a[1]) for a, b in zip(smooth, smooth[1:]) if a[1] <= z <= b[1]), .1) + out
        return -math.sqrt(max(0.0, radius ** 2 - x ** 2)) * flat

    rig.front, rig.trunk, rig.sh, rig.arm = at_front, smooth, sh, r
    waist = max(radius for radius, z in smooth if z < .70)
    hip = waist
    bottom = hem or trim
    line = gilt() if bottom == GOLD else cloth(bottom)
    if robe:
        group(rig, 'hips', drape((0, 0, 0), [(hip * 1.62, .10), (hip * 1.50, .20), (hip * 1.28, .40), (hip * 1.05, .62)], cloth(top, .75, .74, 1.1), skirt_folds, .022, (1, .88), hem=line),
              slab((0, -hip * 1.16, .38), [(-.10, -.25), (-.075, .24), (.075, .24), (.10, -.25)], .05, edge, (-19, 0, 0), bevel=.018))
    elif outfit == 'coat':
        group(rig, 'hips', drape((0, .0, 0), [(hip * 1.42, .26), (hip * 1.30, .38), (hip * 1.12, .50), (hip * 1.03, .64)], cloth(top, .75, .78, 1.1), skirt_folds, .022, (1, .9), hem=line))
    elif outfit in ('tunic', 'leather', 'plate', 'gambeson'):
        group(rig, 'hips', drape((0, .0, 0), [(hip * 1.34, .375), (hip * 1.22, .47), (hip * 1.04, .62)], cloth(cape or '#d9483b' if metal else top, .75, .82, 1.08), skirt_folds, .018, (1, .9), hem=line))
        if metal:
            group(rig, 'hips', *[slab((s * hip * .92, -hip * .62, .50), [(-.12, .12), (.12, .12), (.13, -.06), (0, -.15), (-.13, -.06)], .07, steel(top), (-14, 0, s * 48), bevel=.03) for s in (-1, 1)])
    else:
        group(rig, 'hips', lathe((0, 0, 0), _spline([(hip * .75, .40), (hip * 1.03, .47), (hip * 1.02, .62)], 4), cloth(legs, .75), squash=(1, .92), smooth=0))
    if belt:
        group(rig, 'hips', lathe((0, 0, 0), [(hip * .97, .575), (hip * 1.075, .585), (hip * 1.075, .665), (hip * .97, .675)], cloth(belt, .55), segments=48, squash=(1, flat + .03)))
        if buckle:
            group(rig, 'hips', box((0, -hip * 1.075 * (flat + .03) - .008, .625), (.135, .045, .115), gilt(buckle), bevel=.022), box((0, -hip * 1.075 * (flat + .03) - .026, .625), (.065, .03, .05), cloth(belt, .55), bevel=.01))

    front = at_front(.92)
    if metal:
        group(rig, 'chest', melt([slab((0, front + .055, .92), [(0, .17), (.20 * sh, .13), (.235 * sh, .0), (.15 * sh, -.16), (0, -.22), (-.15 * sh, -.16), (-.235 * sh, .0), (-.20 * sh, .13)], .14, steel(top), (-3, 0, 0), bevel=.05)], steel(top), .022, 5),
              slab((0, front - .035, .93), [(0, .10), (.075, 0), (0, -.11), (-.075, 0)], .045, edge, bevel=.018),
              lathe((0, 0, 0), [(.17, 1.13), (.205, 1.14), (.20, 1.20), (.16, 1.21)], edge, squash=(1, .95)))
    elif outfit == 'leather':
        group(rig, 'chest', _strap(at_front, sh, cloth(LEATHER, .55), 1), ball((.035, at_front(.93, .035), .93), (.045, .025, .045), gilt()), _collar(edge))
    elif outfit in ('tunic', 'coat', 'robe'):
        group(rig, 'chest', *[tube([(s * .145, -.10, 1.185), (s * .125, at_front(1.09, .012, s * .125), 1.09), (0, at_front(.93, .018), .925)], .036, edge, [1, 1, .9]) for s in (-1, 1)], _collar(edge))
        if outfit == 'coat':
            group(rig, 'chest', *[ball((.0, at_front(h, .012), h), (.028, .018, .028), gilt(buckle or GOLD)) for h in (.86, .755)])
    elif outfit == 'gambeson':
        for a in range(-3, 4):
            group(rig, 'chest', tube([(a * .075, at_front(h, .006, a * .075), h) for h in (.70, .80, .90, 1.0, 1.06)], .010, cloth(trim if trim != GOLD else '#ffffff'), [1, 1, 1, 1, 1]))
        group(rig, 'chest', _collar(edge))
    elif outfit in ('vest', 'jacket'):
        for s in (-1, 1):
            group(rig, 'chest', _panel(smooth, flat, s, cloth(top), .10 if outfit == 'vest' else .07), tube([(s * .10, at_front(h, .03, .10), h) for h in (.60, .72, .84, .96, 1.05)] + [(s * .13, -.13, 1.16)], .02, edge))
    elif outfit == 'overalls':
        group(rig, 'chest', slab((0, at_front(.88, .005) + .005, .84), [(-.155, .16), (.155, .16), (.20, -.2), (-.20, -.2)], .075, cloth(legs, .75), (-7, 0, 0), bevel=.025),
              slab((0, at_front(.86, .055), .82), [(-.075, .06), (.075, .06), (.07, -.05), (0, -.075), (-.07, -.05)], .03, cloth(legs, .75, .95, 1.25), (-7, 0, 0), bevel=.012))
        for s in (-1, 1):
            group(rig, 'chest', tube([(s * .125, at_front(.97, .03, .125), .97), (s * .165, at_front(1.07, .03, .165), 1.07), (s * .18, -.02, 1.175), (s * .15, .17, 1.10), (s * .10, .26, .90)], .036, cloth(legs, .75)), ball((s * .125, at_front(.98, .055, .125), .985), (.034, .022, .034), gilt()))

    # Arms: shoulder, elbow, big hands.
    for name, side in (('R', -1), ('L', 1)):
        shoulder_at, elbow, hand_at = (rig.rest[f'{part}{name}'] for part in ('arm', 'fore', 'hand'))
        wrist = hand_at.lerp(elbow, .42)
        lower = fabric if robe or outfit in ('coat', 'tunic', 'gambeson') and not undershirt else cloth(LEATHER, .6) if outfit == 'leather' and not arms else sleeve
        group(rig, f'arm{name}', ball(tuple(shoulder_at + Vector((-side * .012, 0, -.01))), r * 1.22, sleeve), limb(shoulder_at, elbow, r * 1.10, r * .98, sleeve))
        group(rig, f'fore{name}', limb(elbow, wrist, r * 1.0, r * .84, lower))
        if arms != 'skin' and (undershirt or arms and not metal):
            group(rig, f'fore{name}', _cuff(elbow, hand_at, .52, r * 1.12, .05, sleeve))
        if metal:
            group(rig, f'arm{name}', melt([cut_ball(tuple(shoulder_at + Vector((side * .035, 0, .015))), (r * 1.9, r * 1.85, r * 1.75), steel(top), -.18, 0, 'above', (0, side * 24, 0))], steel(top), .02, 2),
                  _turned(_ring(r * 1.78, .022, trim), tuple(shoulder_at + Vector((side * .035 - side * .012, 0, -.012))), (0, side * 24, 0)))
            group(rig, f'fore{name}', _cuff(elbow, hand_at, .45, r * 1.22, .11, steel(top)), _cuff(elbow, hand_at, .68, r * 1.34, .035, edge))
        elif robe or outfit == 'coat':
            group(rig, f'fore{name}', _bell(elbow, hand_at, r * (1.0 if robe else .98), r * (1.72 if robe else 1.45), fabric, line))
        elif glove or outfit in ('leather', 'tunic', 'gambeson') or bare_arms:
            group(rig, f'fore{name}', _cuff(elbow, hand_at, .56, r * 1.16, .10, cloth(glove or LEATHER, .55)))
        spread = open_right if name == 'R' else open_left
        big = (.92 if fem else 1.0) * hands * (1.1 if build == 'big' else 1)
        group(rig, f'hand{name}', open_hand(tuple(hand_at), side, fingers, big, claws) if spread or claws else fist(tuple(hand_at), side, fingers, big))
    if shoulder:
        group(rig, 'armR', melt([cut_ball(tuple(rig.rest['armR'] + Vector((-.03, 0, .015))), (r * 1.85, r * 1.8, r * 1.65), steel(shoulder), -.15, 0, 'above', (0, -24, 0))], steel(shoulder), .02, 2), _turned(_ring(r * 1.70, .022, GOLD), tuple(rig.rest['armR'] + Vector((-.02, 0, -.012))), (0, -24, 0)),
              ball(tuple(rig.rest['armR'] + Vector((-.13, -.10, .13))), .035, gilt()))

    # Head.
    rough = hair if hair != 'none' else '#5a3a24'
    beard_look = beard_style or ('long' if build == 'big' else 'short')
    covered = hat in heads.COVERS
    shown = mask is None
    heads.face(rig, tone, iris, mood, fem, brow or beard or rough, lips, jaw or ('soft' if fem else 'square' if build == 'big' else 'normal'), stubble, freckles, paint, glasses, patch, eye_white, nose, mouth=shown, glow_eyes=glow_eyes, brow_thick=brow_thick, flush=flush, ears=hat not in ('hood', 'cowl', 'veil'))
    if mask:
        group(rig, 'head', _face_cloth(mask))
    if hair != 'none' and style != 'none':
        heads.hair(rig, style, rough, covered, tie, hat in ('hood', 'cowl'))
    if beard:
        heads.beard(rig, beard, beard_look)
    heads.hat(rig, hat, hat_color, trim, second)
    if scarf:
        wool = cloth(scarf, .85)
        group(rig, 'chest', melt([_spun([(.20, 1.115), (.265, 1.135), (.285, 1.18), (.25, 1.225), (.18, 1.24)], wool), tube([(-.24, -.10, 1.15), (0, -.30, 1.09), (.23, -.12, 1.17)], .062, wool)], wool, .022, 2))
        rig.bone('scarf', 'chest', (.17, -.24, 1.12))
        group(rig, 'scarf', melt([tube([(.15, -.24, 1.13), (.185, -.325, 1.0), (.17, -.33, .86)], .07, wool, [.8, 1.05, 1.0]), tube([(.13, -.25, 1.12), (.10, -.33, 1.02), (.075, -.33, .93)], .055, wool, [.8, 1.1, .9])], wool, .02, 2))

    if cape:
        rig.bone('cape', 'chest', (0, .2, 1.12))
        group(rig, 'cape', _cape(cloth(cape, .78, .78, 1.12), line, sh, cape_len))
        if hat not in ('hood', 'cowl'):
            group(rig, 'chest', melt([_spun([(.23 * sh, 1.08), (.285 * sh, 1.10), (.27 * sh, 1.16), (.185, 1.20)], cloth(cape, .78))], cloth(cape, .78), .024, 2), *[ball((s * .16 * sh, at_front(1.07, .05, .16 * sh), 1.09), (.045, .03, .045), gilt()) for s in (-1, 1)])
    if back:
        group(rig, 'chest', back)
    if right:
        if missile:
            rig.bone('missile', 'handR', tuple(fists['R']))
        group(rig, 'missile' if missile else 'handR', moved([p for p in right if p], tuple(fists['R']), size=right_size))
    if left:
        group(rig, 'handL', moved([p for p in left if p], tuple(fists['L']), size=left_size))
    for bone, parts in extras:
        group(rig, bone, parts)
    return rig


def _spun(profile, material):
    return lathe((0, 0, 0), _spline(profile, 4), material, squash=(1, .9), smooth=0)


def _collar(material):
    return lathe((0, 0, 0), [(.155, 1.145), (.185, 1.15), (.178, 1.205), (.145, 1.21)], material, squash=(1, .95))


def _strap(at_front, sh, material, side=1):
    """A belt across the chest, over one shoulder and round the back."""
    points = [(-side * .24 * sh, .05, 1.155), (-side * .20 * sh, at_front(1.06, .02, .20 * sh), 1.06), (-side * .06, at_front(.95, .03, .06), .95), (side * .10, at_front(.83, .03, .10), .83), (side * .22 * sh, at_front(.70, .02, .2 * sh) * .8, .69), (side * .20, .18, .68), (0, .30, .86), (-side * .2 * sh, .22, 1.08), (-side * .24 * sh, .05, 1.155)]
    obj = tube(points, .034, material)
    return obj


def _panel(profile, flat, side, material, gap):
    """One half of an open waistcoat, following the chest."""
    mesh, form, rows = bpy.data.meshes.new('panel'), bmesh.new(), []
    span = [(radius + .022, z) for radius, z in profile if .56 <= z <= 1.15]
    for radius, z in span:
        begin = math.asin(min(.95, gap / radius))
        rows.append([form.verts.new((side * math.sin(a) * radius, -math.cos(a) * radius * flat, z)) for a in [begin + (math.pi - begin) * i / 24 for i in range(25)]])
    for low, high in zip(rows, rows[1:]):
        for i in range(24):
            form.faces.new((low[i], low[i + 1], high[i + 1], high[i]))
    bmesh.ops.recalc_face_normals(form, faces=form.faces)
    form.to_mesh(mesh)
    form.free()
    obj = _object('panel', mesh, material)
    solid = obj.modifiers.new('thick', 'SOLIDIFY')
    solid.thickness, solid.offset = .03, 0
    return obj


def _cuff(elbow, hand_at, along, radius, long, material):
    axis = (hand_at - elbow).normalized()
    start = elbow.lerp(hand_at, along) - axis * long / 2
    obj = lathe((0, 0, 0), [(radius * .84, 0), (radius, .01), (radius * 1.04, long * .9), (radius * .84, long)], material, segments=28)
    obj.location, obj.rotation_mode, obj.rotation_quaternion = start, 'QUATERNION', axis.to_track_quat('Z', 'Y')
    return obj


def _bell(elbow, hand_at, small, wide, material, edge):
    """A sleeve that opens towards the hand."""
    axis = (hand_at - elbow).normalized()
    turn = axis.to_track_quat('Z', 'Y')
    long = (hand_at - elbow).length
    sleeve = lathe((0, 0, 0), _spline([(small, -.02), (small * 1.12, long * .3), (wide * .92, long * .62), (wide, long * .80), (wide * .7, long * .78), (small * .6, long * .6)], 4), material, segments=32, smooth=0)
    ring = _loop([(math.cos(a) * wide, math.sin(a) * wide, long * .80) for a in [i / 32 * TAU for i in range(33)]], .018, edge)
    for obj in (sleeve, ring):
        obj.location, obj.rotation_mode, obj.rotation_quaternion = elbow, 'QUATERNION', turn
    return [sleeve, ring]


def _face_cloth(color):
    """A cloth over nose and mouth."""
    soft, z = cloth(color, .8), Z
    return melt([cut_ball((0, -.02, z - .075), (.350, .368, .30), soft, .34, 0, 'below'), ball((0, -.355, z - .065), (.085, .075, .075), soft)], soft, .02, 3)


def _cape(material, edge, sh, long):
    """A cloak that wraps the shoulders and falls in folds."""
    mesh, form, rows = bpy.data.meshes.new('cape'), bmesh.new(), []
    across, down = 48, 14
    for j in range(down + 1):
        v = j / down
        row = []
        for i in range(across + 1):
            u = i / across * 2 - 1
            half = (.29 + .23 * v ** .8) * sh
            fold = .030 * v * math.cos(u * 13)
            x = u * half
            y = .22 + .20 * v - (.17 + .02 * v) * u * u * (1.0 - .35 * v) + fold
            z = 1.15 - v * .88 * long + .03 * v * math.cos(u * 6.5) - .05 * (1 - v) * u * u
            row.append(form.verts.new((x, y, z)))
        rows.append(row)
    for low, high in zip(rows, rows[1:]):
        for i in range(across):
            form.faces.new((low[i], low[i + 1], high[i + 1], high[i]))
    bmesh.ops.recalc_face_normals(form, faces=form.faces)
    trim_line = [tuple(vertex.co) for vertex in rows[-1]]
    form.to_mesh(mesh)
    form.free()
    obj = _object('cape', mesh, material)
    solid = obj.modifiers.new('thick', 'SOLIDIFY')
    solid.thickness, solid.offset = .035, 0
    return [obj, _loop(trim_line, .026, edge)]


# --- Things to carry that move ----------------------------------------------------------------------

def longbow(rig, wood=WOOD, trim=GOLD, size=1.0, arrow='#ffe0a0', feather='#e5483c', tip=STEEL):
    """A bow in the left hand whose string follows the right one. It shoots along its own +X."""
    at, s = rig.rest['handL'], size
    lift = lambda parts: moved(parts, tuple(at))
    group(rig, 'handL', lift([tube([(-.24 * s, 0, .66 * s), (-.10 * s, 0, .62 * s), (.075 * s, 0, .36 * s), (.0, 0, .10 * s), (.0, 0, -.10 * s), (.075 * s, 0, -.36 * s), (-.10 * s, 0, -.62 * s), (-.24 * s, 0, -.66 * s)], .044 * s, mat(wood, .5), [.45, .8, 1.15, 1.25, 1.25, 1.15, .8, .45]),
                                limb((.005, 0, -.12), (.005, 0, .12), .052, .052, cloth(LEATHER, .6)),
                                *[lathe((.045 * s, 0, z), [(.050, -.02), (.060, 0), (.050, .02)], gilt(trim)) for z in (-.19 * s, .19 * s)]]))
    x, z = -.20 * s, .635 * s
    for name, side in (('stringA', 1), ('stringB', -1)):
        rig.bone(name, 'handL', tuple(at + Vector((x, 0, side * z))))
        group(rig, name, limb(tuple(at + Vector((x, 0, side * z))), tuple(at + Vector((x, 0, 0))), .0085, .0085, clean('#fff6df', .6)))
    rig.string = {'x': x, 'z': z}
    shaft = [limb((0, 0, 0), (.66, 0, 0), .014, .014, clean(arrow, .6)), lathe((.66, 0, 0), [(.042, 0), (.03, .05), (0, .13)], steel(tip), (0, 90, 0)),
             *[slab((.09, 0, 0), [(-.08, .0), (-.10, .055), (.04, .05), (.08, 0)], .014, clean(feather, .7), (a, 0, 0), bevel=0) for a in (0, 120, 240)]]
    rig.effect('arrow', 'handL', tuple(at + Vector((x, 0, 0))), moved(shaft, tuple(at + Vector((x, 0, 0)))))
    return rig


# --- Movement ------------------------------------------------------------------------------------

def _wave(t, shift=0.0):
    return math.sin((t + shift) * TAU)


def person_idle(t):
    up = _wave(t)
    return {
        'hips': {'loc': (0, 0, .012 * up), 'scale': (1 + .008 * up, 1, 1 + .014 * up)}, 'chest': {'rot': (1.2 * up, 0, 0)}, 'head': {'rot': (-1.5 * _wave(t, -.12), 0, 2.2 * up), 'loc': (0, 0, .01 * _wave(t, -.1))},
        'armR': {'rot': (3.5 * _wave(t, -.12), 0, 0)}, 'armL': {'rot': (-3 * _wave(t, -.12), 0, 0)}, 'cape': {'rot': (3.5 * _wave(t, -.25) + 2, 0, 0)}, 'tail': {'rot': (5 * _wave(t, -.25), 0, 4 * up)},
        'scarf': {'rot': (3 * _wave(t, -.2), 0, 3 * up)}, 'float': {'loc': (0, 0, .035 * _wave(t, -.15)), 'rot': (0, 0, 9 * up)}, 'dangle': {'rot': (0, 5 * _wave(t, -.2), 0)},
    }


def person_walk(t):
    step = _wave(t)
    lift = abs(math.cos(t * TAU))
    return {
        'hips': {'loc': (0, 0, .05 * lift), 'rot': (5, 0, 5 * step)}, 'chest': {'rot': (0, 0, -9 * step)}, 'head': {'rot': (-4, 0, 4 * step)},
        'legR': {'rot': (36 * step, 0, 0)}, 'legL': {'rot': (-36 * step, 0, 0)}, 'armR': {'rot': (-20 * step, 0, 0)}, 'armL': {'rot': (20 * step, 0, 0)},
        'cape': {'rot': (20 + 7 * _wave(t * 2), 0, 0)}, 'tail': {'rot': (16 + 10 * _wave(t * 2), 0, 6 * step)}, 'scarf': {'rot': (-10 + 8 * _wave(t * 2), 0, 5 * step)},
        'float': {'loc': (0, 0, .035 * _wave(t * 2)), 'rot': (0, 0, 12 * step)}, 'dangle': {'rot': (0, 12 * step, 0)},
    }


def _keys(t, stops):
    """Eased values between (time, value) stops."""
    for (t0, a), (t1, b) in zip(stops, stops[1:]):
        if t <= t1:
            k = (t - t0) / max(1e-6, t1 - t0)
            k = k * k * (3 - 2 * k)
            return a + (b - a) * k
    return stops[-1][1]


def act(*stops):
    """An attack from (time, pose) stops. Between them everything eases; it starts and ends at rest.

    A hand is {'at': place, 'turn': angles}; anything a stop leaves out is at rest there.
    """
    stops = [(0, {}), *stops, (1, {})]

    def blend(a, b, k):
        pose = {}
        for name in {*a, *b}:
            one, two = a.get(name, {}), b.get(name, {})
            if name in ('R', 'L'):
                known = {key: value for part in (two, one) for key, value in part.items()}
                start, end = one or known, two or known
                hand = {'mix': (1 if one else 0) + ((1 if two else 0) - (1 if one else 0)) * k}
                if 'at' in known:
                    hand['at'] = Vector(start['at']).lerp(Vector(end['at']), k)
                if 'turn' in known:
                    hand['spin'] = _euler(start['turn']).slerp(_euler(end['turn']), k)
                pose[name] = hand
            elif name in ('both', 'draw'):
                pose[name] = {'by': one.get('by', 0) + (two.get('by', 0) - one.get('by', 0)) * k}
            elif name.startswith('fx-'):
                # Effects switch on for their own stop only: no half-grown flashes.
                near = a if k < .75 else b
                if name in near:
                    pose[name[3:]] = near[name]
            else:
                move = {}
                for key, rest in (('rot', (0, 0, 0)), ('loc', (0, 0, 0))):
                    if key in one or key in two:
                        p, q = one.get(key, rest), two.get(key, rest)
                        move[key] = tuple(m + (n - m) * k for m, n in zip(p, q))
                if 'scale' in one or 'scale' in two:
                    move['scale'] = one.get('scale', 1) + (two.get('scale', 1) - one.get('scale', 1)) * k
                pose[name] = move
        return pose

    def attack(t):
        for (t0, a), (t1, b) in zip(stops, stops[1:]):
            if t <= t1 + 1e-6:
                k = (t - t0) / max(1e-6, t1 - t0)
                return blend(a, b, k * k * (3 - 2 * k))
        return {}
    return attack


def _body(lean=0, turn=0, step=0, tilt=0, drop=0.0, cape=None, head=None):
    """Legs, hips, chest and head for a strike: lean forwards, turn to the figure's own left (+)."""
    return {
        'hips': {'loc': (0, step, -.02 * abs(lean) / 20 - drop), 'rot': (lean * .5, 0, turn * .45)}, 'chest': {'rot': (lean * .6, tilt, turn * .65)}, 'head': {'rot': (-lean * .75, -tilt * .7, -turn * .85 if head is None else head)},
        'legR': {'rot': (-lean * 1.1, 0, 0)}, 'legL': {'rot': (lean, 0, 0)}, 'cape': {'rot': (6 + abs(lean) * 1.3 if cape is None else cape, 0, 0)}, 'tail': {'rot': (lean, 0, -turn * .5)}, 'scarf': {'rot': (-abs(lean) * .8, 0, 0)}, 'brows': {'loc': (0, 0, -.012)},
    }


# Stops land on the sheet's own frames: 2 of 7 is the wind-up, 4 of 7 the blow.
WIND, CUT, BLOW, HOLD = 2 / 7, 3 / 7, 4 / 7, 5 / 7

person_attack = slash = act(
    (WIND, {**_body(-10, -26, .05), 'R': {'at': (-.50, .10, 1.42), 'turn': (-38, -28, 0)}, 'L': {'at': (.46, -.30, .86), 'turn': (0, 0, 0)}}),
    (BLOW, {**_body(18, 14, -.12), 'R': {'at': (-.06, -.50, .88), 'turn': (66, 48, 0)}, 'L': {'at': (.56, .02, .78), 'turn': (0, 0, 20)}, 'fx-slash': {}}),
    (HOLD, {**_body(14, 16, -.10), 'R': {'at': (.02, -.44, .76), 'turn': (80, 58, 0)}, 'L': {'at': (.56, .02, .78), 'turn': (0, 0, 20)}}),
)

# Shield held steady in front while the right hand strikes over it.
guard_slash = act(
    (WIND, {**_body(-10, -24, .05), 'R': {'at': (-.52, .08, 1.40), 'turn': (-38, -28, 0)}}),
    (BLOW, {**_body(18, 16, -.16), 'R': {'at': (-.08, -.52, .98), 'turn': (66, 48, 0)}, 'fx-slash': {}}),
    (HOLD, {**_body(14, 18, -.13), 'R': {'at': (-.02, -.46, .82), 'turn': (80, 66, 0)}}),
)

# Both hands overhead, straight down: hammers, great axes, picks.
chop = act(
    (WIND, {**_body(-14, -10, .06), 'R': {'at': (-.24, -.06, 1.56), 'turn': (-52, -8, 0)}}),
    (BLOW, {**_body(22, 4, -.10, drop=.03), 'R': {'at': (-.12, -.50, .90), 'turn': (66, 24, 0)}, 'fx-slam': {}}),
    (HOLD, {**_body(20, 4, -.10, drop=.03), 'R': {'at': (-.12, -.48, .86), 'turn': (70, 24, 0)}}),
)

# Pull back level, then thrust: spears, pikes, forks, banners.
stab = act(
    (WIND, {**_body(-6, -30, .07), 'both': {'by': 1}, 'R': {'at': (-.46, .16, .86), 'turn': (72, 18, 0)}}),
    (BLOW, {**_body(16, 6, -.16), 'both': {'by': 1}, 'R': {'at': (-.32, -.34, .92), 'turn': (80, 16, 0)}, 'fx-spark': {}}),
    (HOLD, {**_body(13, 5, -.13), 'both': {'by': 1}, 'R': {'at': (-.34, -.30, .90), 'turn': (80, 15, 0)}}),
)

# A straight right, then the left comes back to guard.
punch = act(
    (WIND, {**_body(-8, -38, .06), 'R': {'at': (-.52, .12, 1.04), 'turn': (40, 0, 0)}, 'L': {'at': (.26, -.42, 1.06), 'turn': (20, 0, 0)}}),
    (BLOW, {**_body(16, 38, -.20), 'R': {'at': (-.16, -.56, 1.08), 'turn': (70, 0, 0)}, 'L': {'at': (.46, .04, .92), 'turn': (20, 0, 0)}, 'fx-slam': {}}),
    (HOLD, {**_body(12, 30, -.16), 'R': {'at': (-.20, -.52, 1.04), 'turn': (66, 0, 0)}, 'L': {'at': (.44, -.02, .94), 'turn': (20, 0, 0)}}),
)

# Two blades crossing.
twin = act(
    (WIND, {**_body(-8, -14, .05), 'R': {'at': (-.54, .0, 1.34), 'turn': (-34, -30, 0)}, 'L': {'at': (.54, -.02, 1.28), 'turn': (-30, 30, 0)}}),
    (BLOW, {**_body(20, 10, -.18), 'R': {'at': (.06, -.50, .88), 'turn': (64, 58, 0)}, 'L': {'at': (-.06, -.44, 1.0), 'turn': (64, -58, 0)}, 'fx-slash': {}}),
    (HOLD, {**_body(16, 10, -.15), 'R': {'at': (.14, -.42, .78), 'turn': (74, 76, 0)}, 'L': {'at': (-.14, -.38, .90), 'turn': (74, -76, 0)}}),
)

_AIM = {'hips': {'rot': (0, 0, -20)}, 'chest': {'rot': (-3, 0, -34)}, 'head': {'rot': (3, 0, 44)}, 'legR': {'rot': (12, 0, 0)}, 'legL': {'rot': (-12, 0, 0)}, 'cape': {'rot': (8, 0, 0)}}
_BOW = {'at': (.62, -.42, 1.13), 'turn': (0, 0, -8)}

# Raise, draw to the cheek, loose.
shoot = act(
    (1 / 7, {**_AIM, 'L': _BOW, 'R': {'at': (.20, -.42, 1.10), 'turn': (0, 0, -8)}, 'draw': {'by': .10}, 'fx-arrow': {}}),
    (CUT, {**_AIM, 'L': _BOW, 'R': {'at': (-.12, -.38, 1.13), 'turn': (0, 0, -8)}, 'draw': {'by': .50}, 'fx-arrow': {'loc': (-.50, 0, 0)}}),
    (BLOW, {**_AIM, 'chest': {'rot': (-7, 0, -30)}, 'L': _BOW, 'R': {'at': (-.40, -.22, 1.14), 'turn': (0, 0, -8)}, 'fx-arrow': {'loc': (.36, 0, 0)}, 'fx-streak': {}}),
    (HOLD, {**_AIM, 'chest': {'rot': (-4, 0, -30)}, 'L': _BOW, 'R': {'at': (-.44, -.14, 1.10), 'turn': (0, 0, -8)}}),
)

# A crossbow, both hands: up to the shoulder, kick.
snap = act(
    (WIND, {**_body(4, -16, .0), 'R': {'at': (-.16, -.32, 1.06), 'turn': (4, 26, 34)}, 'L': {'at': (.14, -.50, 1.08), 'turn': (0, 0, 0)}}),
    (CUT, {**_body(6, -14, -.02), 'R': {'at': (-.16, -.34, 1.08), 'turn': (4, 26, 36)}, 'L': {'at': (.14, -.52, 1.10), 'turn': (0, 0, 0)}}),
    (BLOW, {**_body(-10, -10, .08), 'R': {'at': (-.18, -.20, 1.14), 'turn': (-10, 26, 38)}, 'L': {'at': (.12, -.42, 1.18), 'turn': (0, 0, 0)}, 'fx-flash': {}}),
    (HOLD, {**_body(-4, -12, .05), 'R': {'at': (-.17, -.26, 1.10), 'turn': (-4, 26, 36)}, 'L': {'at': (.13, -.46, 1.12), 'turn': (0, 0, 0)}}),
)

# Staff up, then thrust at the target; the free hand opens forwards.
cast = act(
    (WIND, {**_body(-8, -18, .04), 'R': {'at': (-.48, -.06, .98), 'turn': (-10, -4, 0)}, 'L': {'at': (.42, -.32, .92), 'turn': (10, 0, 0)}, 'fx-charge': {}}),
    (BLOW, {**_body(12, 8, -.12), 'R': {'at': (-.28, -.46, .94), 'turn': (40, 6, 0)}, 'L': {'at': (.50, -.30, 1.16), 'turn': (12, 14, 0)}, 'fx-burst': {}}),
    (HOLD, {**_body(9, 7, -.10), 'R': {'at': (-.30, -.44, .93), 'turn': (36, 6, 0)}, 'L': {'at': (.50, -.30, 1.14), 'turn': (12, 14, 0)}, 'fx-burst': {'scale': .6}}),
)

# Healing: staff and open hand lifted, light above.
bless = act(
    (WIND, {**_body(4, -8, .0), 'R': {'at': (-.42, -.28, .84), 'turn': (8, 6, 0)}, 'L': {'at': (.30, -.42, .90), 'turn': (30, 0, 0)}, 'fx-charge': {}}),
    (BLOW, {**_body(-8, 8, -.05), 'R': {'at': (-.42, -.36, .94), 'turn': (22, 4, 0)}, 'L': {'at': (.52, -.26, 1.34), 'turn': (-8, 18, 0)}, 'fx-burst': {}}),
    (HOLD, {**_body(-6, 7, -.04), 'R': {'at': (-.42, -.36, .92), 'turn': (20, 4, 0)}, 'L': {'at': (.52, -.26, 1.32), 'turn': (-8, 18, 0)}, 'fx-burst': {'scale': .7}}),
)

# Something thrown overarm from the right hand (its bone is 'missile').
throw = act(
    (WIND, {**_body(-12, -34, .06), 'R': {'at': (-.50, .16, 1.44), 'turn': (-30, 0, 0)}, 'L': {'at': (.40, -.40, 1.08), 'turn': (20, 0, 0)}}),
    (BLOW, {**_body(18, 30, -.17), 'R': {'at': (-.06, -.52, 1.06), 'turn': (60, 20, 0)}, 'missile': {'scale': .001}, 'fx-burst': {}}),
    (HOLD, {**_body(14, 26, -.13), 'R': {'at': (.02, -.46, .84), 'turn': (80, 20, 0)}, 'missile': {'scale': .001}, 'fx-burst': {'scale': .7}}),
    (6 / 7, {**_body(6, 12, -.05), 'R': {'at': (-.36, -.24, .74), 'turn': (20, 0, 0)}, 'missile': {'scale': .85}}),
)

# Both hands raking down.
claw = act(
    (WIND, {**_body(-14, -12, .06), 'R': {'at': (-.50, -.10, 1.46), 'turn': (-10, -20, 0)}, 'L': {'at': (.50, -.10, 1.42), 'turn': (-10, 20, 0)}}),
    (BLOW, {**_body(24, 12, -.18), 'R': {'at': (-.10, -.55, .92), 'turn': (86, 16, 0)}, 'L': {'at': (.22, -.52, .98), 'turn': (86, -10, 0)}, 'fx-slash': {}}),
    (HOLD, {**_body(20, 12, -.15), 'R': {'at': (-.06, -.50, .80), 'turn': (104, 16, 0)}, 'L': {'at': (.20, -.48, .86), 'turn': (104, -10, 0)}}),
)


# --- Skill poses: bigger wind-up and finish fitting each fighting style -------------------------

skill_slash = act(
    (WIND, {**_body(-16, -38, .08, drop=-.04), 'R': {'at': (-.50, .14, 1.46), 'turn': (-54, -36, 0)}, 'L': {'at': (.48, -.28, .92), 'turn': (-10, 0, -10)}}),
    (BLOW, {**_body(18, 20, -.02, drop=.02), 'R': {'at': (-.14, -.42, .88), 'turn': (60, 40, 0)}, 'L': {'at': (.56, .06, .78), 'turn': (0, 0, 26)}, 'fx-slash': {'scale': .96}}),
    (HOLD, {**_body(15, 22, -.02, drop=.01), 'R': {'at': (-.08, -.38, .78), 'turn': (72, 48, 0)}, 'L': {'at': (.56, .06, .78), 'turn': (0, 0, 26)}}),
)

skill_guard_slash = act(
    (WIND, {**_body(-14, -34, .07, drop=.03), 'R': {'at': (-.52, .14, 1.44), 'turn': (-52, -36, 0)}, 'L': {'at': (.36, -.44, .92), 'turn': (0, 0, 4)}}),
    (BLOW, {**_body(20, 22, -.06, drop=.02), 'R': {'at': (-.10, -.44, .96), 'turn': (64, 44, 0)}, 'L': {'at': (.42, -.44, .94), 'turn': (0, 0, 18)}, 'fx-slash': {'scale': 1.0}}),
    (HOLD, {**_body(16, 22, -.05), 'R': {'at': (-.04, -.40, .84), 'turn': (76, 56, 0)}, 'L': {'at': (.42, -.42, .92), 'turn': (0, 0, 16)}}),
)

skill_chop = act(
    (1 / 7, {**_body(6, -6, .04, drop=.05), 'R': {'at': (-.34, -.16, 1.10), 'turn': (-12, -6, 0)}}),
    (WIND, {**_body(-18, -14, .08, drop=-.04), 'R': {'at': (-.20, -.04, 1.52), 'turn': (-60, -10, 0)}}),
    (BLOW, {**_body(20, 8, -.01, drop=.02), 'R': {'at': (-.16, -.42, .94), 'turn': (60, 22, 0)}, 'fx-slam': {'scale': .96}}),
    (HOLD, {**_body(18, 8, -.01, drop=.02), 'R': {'at': (-.16, -.40, .90), 'turn': (64, 22, 0)}}),
)

skill_stab = act(
    (WIND, {**_body(-12, -40, .10, drop=.03), 'both': {'by': 1}, 'R': {'at': (-.48, .20, .88), 'turn': (68, 22, 0)}}),
    (BLOW, {**_body(14, 10, -.05), 'both': {'by': 1}, 'R': {'at': (-.36, -.28, .98), 'turn': (72, 14, 0)}, 'fx-spark': {'scale': 1.02}}),
    (HOLD, {**_body(12, 8, -.04), 'both': {'by': 1}, 'R': {'at': (-.36, -.26, .96), 'turn': (72, 12, 0)}}),
)

skill_punch = act(
    (WIND, {**_body(-14, -46, .09, drop=.03), 'R': {'at': (-.54, .18, 1.06), 'turn': (36, 0, 0)}, 'L': {'at': (.22, -.46, 1.14), 'turn': (16, 0, 0)}}),
    (BLOW, {**_body(20, 44, -.14), 'R': {'at': (-.16, -.52, 1.10), 'turn': (74, 0, 0)}, 'L': {'at': (.50, .10, .88), 'turn': (24, 0, 0)}, 'fx-slam': {'scale': 1.08}}),
    (HOLD, {**_body(16, 34, -.12), 'R': {'at': (-.20, -.48, 1.06), 'turn': (70, 0, 0)}, 'L': {'at': (.48, .06, .90), 'turn': (22, 0, 0)}}),
)

skill_twin = act(
    (WIND, {**_body(-14, -20, .08, drop=.05), 'R': {'at': (-.56, .06, 1.40), 'turn': (-46, -38, 0)}, 'L': {'at': (.56, .04, 1.36), 'turn': (-42, 38, 0)}}),
    (BLOW, {**_body(22, 16, -.12), 'R': {'at': (.08, -.46, .88), 'turn': (70, 62, 0)}, 'L': {'at': (-.08, -.42, .98), 'turn': (70, -62, 0)}, 'fx-slash': {'scale': 1.05}}),
    (HOLD, {**_body(18, 16, -.10), 'R': {'at': (.14, -.40, .78), 'turn': (80, 76, 0)}, 'L': {'at': (-.14, -.36, .88), 'turn': (80, -76, 0)}}),
)

_AIM_DEEP = {'hips': {'rot': (-4, 0, -24)}, 'chest': {'rot': (-8, 0, -40)}, 'head': {'rot': (6, 0, 48)}, 'legR': {'rot': (18, 0, 0)}, 'legL': {'rot': (-16, 0, 0)}, 'cape': {'rot': (14, 0, 0)}}

skill_shoot = act(
    (1 / 7, {**_AIM_DEEP, 'L': _BOW, 'R': {'at': (.18, -.42, 1.12), 'turn': (0, 0, -8)}, 'draw': {'by': .22}, 'fx-arrow': {}}),
    (CUT, {**_AIM_DEEP, 'L': _BOW, 'R': {'at': (-.18, -.36, 1.15), 'turn': (0, 0, -8)}, 'draw': {'by': .68}, 'fx-arrow': {'loc': (-.54, 0, 0)}}),
    (BLOW, {**_AIM_DEEP, 'chest': {'rot': (-14, 0, -26)}, 'L': _BOW, 'R': {'at': (-.46, -.16, 1.16), 'turn': (0, 0, -8)}, 'fx-arrow': {'loc': (.34, 0, 0)}, 'fx-streak': {'scale': 1.08}}),
    (HOLD, {**_AIM_DEEP, 'chest': {'rot': (-9, 0, -28)}, 'L': _BOW, 'R': {'at': (-.48, -.10, 1.12), 'turn': (0, 0, -8)}}),
)

skill_snap = act(
    (WIND, {**_body(10, -20, .02, drop=.05), 'R': {'at': (-.16, -.34, 1.04), 'turn': (4, 26, 36)}, 'L': {'at': (.14, -.52, 1.06), 'turn': (0, 0, 0)}}),
    (CUT, {**_body(12, -18, .0, drop=.06), 'R': {'at': (-.16, -.36, 1.04), 'turn': (4, 26, 38)}, 'L': {'at': (.14, -.54, 1.06), 'turn': (0, 0, 0)}}),
    (BLOW, {**_body(-16, -10, .10, drop=-.02), 'R': {'at': (-.20, -.18, 1.18), 'turn': (-16, 26, 40)}, 'L': {'at': (.10, -.40, 1.22), 'turn': (0, 0, 0)}, 'fx-flash': {'scale': 1.10}}),
    (HOLD, {**_body(-8, -12, .07), 'R': {'at': (-.18, -.24, 1.12), 'turn': (-8, 26, 38)}, 'L': {'at': (.12, -.44, 1.14), 'turn': (0, 0, 0)}}),
)

skill_cast = act(
    (WIND, {**_body(-14, -24, .06, drop=-.03), 'R': {'at': (-.46, -.02, 1.04), 'turn': (-18, -6, 0)}, 'L': {'at': (.38, -.30, 1.04), 'turn': (-4, 8, 0)}, 'fx-charge': {'scale': 1.06}}),
    (BLOW, {**_body(11, 10, -.02), 'R': {'at': (-.36, -.38, .98), 'turn': (32, 6, 0)}, 'L': {'at': (.50, -.28, 1.20), 'turn': (8, 16, 0)}, 'fx-burst': {'scale': .92}}),
    (HOLD, {**_body(9, 8, -.02), 'R': {'at': (-.36, -.36, .96), 'turn': (28, 6, 0)}, 'L': {'at': (.48, -.26, 1.16), 'turn': (10, 14, 0)}, 'fx-burst': {'scale': .64}}),
)

skill_bless = act(
    (WIND, {**_body(12, -14, .02, drop=.06), 'R': {'at': (-.42, -.30, .82), 'turn': (12, 8, 0)}, 'L': {'at': (.24, -.44, .88), 'turn': (36, 0, 0)}, 'fx-charge': {'scale': 1.06}}),
    (BLOW, {**_body(-6, 10, -.04, drop=.02), 'R': {'at': (-.44, -.36, .92), 'turn': (18, 4, 0)}, 'L': {'at': (.50, -.26, 1.22), 'turn': (-4, 16, 0)}, 'fx-burst': {'scale': .92}}),
    (HOLD, {**_body(-5, 8, -.03, drop=.02), 'R': {'at': (-.44, -.36, .90), 'turn': (16, 4, 0)}, 'L': {'at': (.50, -.26, 1.20), 'turn': (-4, 14, 0)}, 'fx-burst': {'scale': .64}}),
)

skill_throw = act(
    (WIND, {**_body(-16, -44, .08, drop=-.03), 'R': {'at': (-.52, .20, 1.44), 'turn': (-42, 0, 0)}, 'L': {'at': (.38, -.42, 1.14), 'turn': (24, 0, 0)}}),
    (BLOW, {**_body(20, 32, -.10), 'R': {'at': (-.06, -.46, 1.06), 'turn': (60, 20, 0)}, 'missile': {'scale': .001}, 'fx-burst': {'scale': 1.0}}),
    (HOLD, {**_body(16, 28, -.08), 'R': {'at': (.02, -.42, .84), 'turn': (80, 20, 0)}, 'missile': {'scale': .001}, 'fx-burst': {'scale': .72}}),
    (6 / 7, {**_body(8, 16, -.04), 'R': {'at': (-.34, -.24, .74), 'turn': (24, 0, 0)}, 'missile': {'scale': .85}}),
)

skill_claw = act(
    (WIND, {**_body(-18, -16, .08, drop=-.04), 'R': {'at': (-.52, -.06, 1.46), 'turn': (-20, -24, 0)}, 'L': {'at': (.52, -.06, 1.42), 'turn': (-20, 24, 0)}}),
    (BLOW, {**_body(22, 14, -.10, drop=.03), 'R': {'at': (-.12, -.48, .92), 'turn': (86, 16, 0)}, 'L': {'at': (.18, -.46, .98), 'turn': (86, -10, 0)}, 'fx-slash': {'scale': 1.02}}),
    (HOLD, {**_body(18, 14, -.08, drop=.02), 'R': {'at': (-.06, -.44, .80), 'turn': (100, 16, 0)}, 'L': {'at': (.16, -.44, .86), 'turn': (100, -10, 0)}}),
)

SKILL_FOR_ATTACK = {
    slash: skill_slash,
    guard_slash: skill_guard_slash,
    chop: skill_chop,
    stab: skill_stab,
    punch: skill_punch,
    twin: skill_twin,
    shoot: skill_shoot,
    snap: skill_snap,
    cast: skill_cast,
    bless: skill_bless,
    throw: skill_throw,
    claw: skill_claw,
}


# --- Effects the attacks switch on ---------------------------------------------------------------

def _crescent(radius, wide, start, end, material):
    """A flat blade trail in the XZ plane, thin at the tail and full at the head."""
    mesh, form, rows = bpy.data.meshes.new('trail'), bmesh.new(), []
    count = 28
    for i in range(count + 1):
        k = i / count
        a = math.radians(start + (end - start) * k)
        half = wide * math.sin(math.pi * min(1, .06 + k * .90)) ** .7 * (.35 + .65 * k)
        rows.append([form.verts.new((math.cos(a) * (radius + s * half), 0, math.sin(a) * (radius + s * half))) for s in (-1, 1)])
    for low, high in zip(rows, rows[1:]):
        form.faces.new((low[0], low[1], high[1], high[0]))
    form.to_mesh(mesh)
    form.free()
    return _object('trail', mesh, material)


def _light(color, glow=1.0, alpha=1.0):
    """Pure light: no shading, so it stays clean at any size."""
    material = bpy.data.materials.new('light')
    material.use_nodes = True
    nodes, links = material.node_tree.nodes, material.node_tree.links
    nodes.remove(nodes['Principled BSDF'])
    shine, clear, mixed = nodes.new('ShaderNodeEmission'), nodes.new('ShaderNodeBsdfTransparent'), nodes.new('ShaderNodeMixShader')
    shine.inputs[0].default_value, shine.inputs[1].default_value = (*rgb(color), 1), glow
    mixed.inputs[0].default_value = alpha
    links.new(clear.outputs[0], mixed.inputs[1])
    links.new(shine.outputs[0], mixed.inputs[2])
    links.new(mixed.outputs[0], nodes['Material Output'].inputs[0])
    return material


def add_slash(rig, color='#ffffff', edge='#bfe6ff', wide=.13, radius=.72):
    at = (-.08, -.60, .98)
    rig.effect('slash', 'chest', at, moved([_crescent(radius, wide, 158, -18, _light(edge, 1, .55)), moved([_crescent(radius + .02, wide * .5, 150, -16, _light(color, 1, .92))], (0, -.01, 0))[0]], at, (0, 22, 0)))
    return rig


def _star(at, size, color, points=4, inner=.30, alpha=1.0):
    outline = [(math.cos(i / (points * 2) * TAU + math.pi / 2) * (1 if i % 2 == 0 else inner) * size, math.sin(i / (points * 2) * TAU + math.pi / 2) * (1 if i % 2 == 0 else inner) * size) for i in range(points * 2)]
    return slab(at, outline, .012, _light(color, 1, alpha), bevel=0)


def _spark(at, size, color, points=4, inner=.30, alpha=1.0):
    """A star that reads from every side: three crossed cut-outs."""
    return moved([_star((0, 0, 0), size, color, points, inner, alpha), *moved([_star((0, 0, 0), size, color, points, inner, alpha)], rot=(0, 0, 90)), *moved([_star((0, 0, 0), size, color, points, inner, alpha)], rot=(90, 0, 0))], at)


def add_slam(rig, length, color='#fff3b0', outer='#ffb43d', size=1.0, bone='handR', name='slam', off=(0, 0, 0)):
    """An impact star, this far up whatever the hand holds."""
    at = tuple(rig.rest[bone] + Vector(off) + Vector((0, 0, length)))
    rig.effect(name, bone, at, _spark(at, .32 * size, outer, 8, .5, .85), ball(at, .15 * size, _light(color, 1, .95)))
    return rig


def add_burst(rig, length, color='#8be6ff', core='#ffffff', name='burst', size=1.0, bone='handR', off=(0, 0, 0)):
    """A flash of magic at the staff's head or over the palm."""
    at, s = tuple(rig.rest[bone] + Vector(off) + Vector((0, 0, length))), size * .86
    rig.effect(name, bone, at, ball(at, .27 * s, _light(color, 1, .34)), ball(at, .18 * s, _light(color, 1, .60)), _spark(at, .40 * s, core, 4, .16),
               *[ball(tuple(Vector(at) + Vector(way).normalized() * .36 * s), .034 * s, _light(core, 1, .95)) for way in ((1, -1, .6), (-1, -.6, .9), (.8, .6, -1), (-.7, -1, -.8), (.1, .9, 1), (1, .2, -.1))])
    return rig


PEOPLE_MOVES = {'idle': person_idle, 'walk': person_walk, 'attack': person_attack, 'skill': skill_slash}
