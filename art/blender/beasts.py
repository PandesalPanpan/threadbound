"""Everything on four legs, on wings, or on its belly.

A Beast is a Rig with three extras: painted coats (colour patches on one smooth
body), feet that stay where they are put while the body moves, and noodles
(tails, snakes) that really bend. Moves name bones like any Rig, and also:
    'FR' / 'FL' / 'HR' / 'HL': {'foot': (forward, up)}   where that foot is
    a noodle's name:           {'yaw', 'pitch', 'wave': (degrees, phase, waves)} or {'points': [...]}
"""
import math

import bpy
from mathutils import Matrix, Quaternion, Vector

from kit import TAU, Rig, _object, ball, box, group, lathe, limb, mat, melt, moved, rgb, slab, tube

INK = '#2b2233'
BONE = '#fff0cf'
ROSE = '#ff8f8a'


# --- Paint --------------------------------------------------------------------------------------

def _painted(material, colour, rough):
    """The kit's finish (rich folds, light rim) over any colour the nodes work out."""
    nodes, links = material.node_tree.nodes, material.node_tree.links
    base = nodes['Principled BSDF']
    shade = nodes.new('ShaderNodeAmbientOcclusion')
    shade.inputs['Distance'].default_value = 0.3
    shade.samples = 6
    deep = nodes.new('ShaderNodeVectorMath')
    deep.operation = 'MULTIPLY'
    deep.inputs[1].default_value = (0.42, 0.34, 0.48)
    links.new(colour, deep.inputs[0])
    blend = nodes.new('ShaderNodeMix')
    blend.data_type = 'RGBA'
    links.new(shade.outputs['AO'], blend.inputs[0])
    links.new(deep.outputs[0], blend.inputs[6])
    links.new(colour, blend.inputs[7])
    links.new(blend.outputs[2], base.inputs['Base Color'])
    base.inputs['Roughness'].default_value = rough
    rim = nodes.new('ShaderNodeLayerWeight')
    rim.inputs['Blend'].default_value = 0.22
    power = nodes.new('ShaderNodeMath')
    power.operation = 'MULTIPLY'
    power.inputs[1].default_value = 0.35
    links.new(rim.outputs['Fresnel'], power.inputs[0])
    links.new(colour, base.inputs['Emission Color'])
    links.new(power.outputs[0], base.inputs['Emission Strength'])
    return material


def coat(base, *patches, rough=0.62):
    """One coat with soft-edged patches: (colour, centre, radii, softness). Both sides match.

    Only for melted parts, whose own coordinates are the resting pose's.
    """
    material = bpy.data.materials.new('coat')
    material.use_nodes = True
    nodes, links = material.node_tree.nodes, material.node_tree.links
    place = nodes.new('ShaderNodeTexCoord')
    split, join, fold = nodes.new('ShaderNodeSeparateXYZ'), nodes.new('ShaderNodeCombineXYZ'), nodes.new('ShaderNodeMath')
    fold.operation = 'ABSOLUTE'
    links.new(place.outputs['Object'], split.inputs[0])
    links.new(split.outputs[0], fold.inputs[0])
    links.new(fold.outputs[0], join.inputs[0])
    links.new(split.outputs[1], join.inputs[1])
    links.new(split.outputs[2], join.inputs[2])
    start = nodes.new('ShaderNodeRGB')
    start.outputs[0].default_value = (*rgb(base), 1)
    colour = start.outputs[0]
    for patch in patches:
        tone, centre, radii = patch[:3]
        soft = patch[3] if len(patch) > 3 else 0.09
        away, scaled, far, edge, over = (nodes.new(kind) for kind in ('ShaderNodeVectorMath', 'ShaderNodeVectorMath', 'ShaderNodeVectorMath', 'ShaderNodeMapRange', 'ShaderNodeMix'))
        away.operation, scaled.operation, far.operation = 'SUBTRACT', 'DIVIDE', 'LENGTH'
        away.inputs[1].default_value = centre
        scaled.inputs[1].default_value = (radii,) * 3 if isinstance(radii, (int, float)) else radii
        links.new(join.outputs[0], away.inputs[0])
        links.new(away.outputs[0], scaled.inputs[0])
        links.new(scaled.outputs[0], far.inputs[0])
        edge.interpolation_type = 'SMOOTHSTEP'
        edge.inputs[1].default_value, edge.inputs[2].default_value = 1 - soft, 1 + soft
        edge.inputs[3].default_value, edge.inputs[4].default_value = 1, 0
        links.new(far.outputs['Value'], edge.inputs[0])
        over.data_type = 'RGBA'
        links.new(edge.outputs[0], over.inputs[0])
        links.new(colour, over.inputs[6])
        over.inputs[7].default_value = (*rgb(tone), 1)
        colour = over.outputs[2]
    return _painted(material, colour, rough)


def _stained(rough=0.6):
    """The coat of a noodle, which carries its colours on its points."""
    material = bpy.data.materials.new('stained')
    material.use_nodes = True
    stain = material.node_tree.nodes.new('ShaderNodeVertexColor')
    stain.layer_name = 'stain'
    return _painted(material, stain.outputs[0], rough)


def _paint(material):
    return mat(material, .62) if isinstance(material, str) else material


# --- Skeleton -----------------------------------------------------------------------------------

def _along(stops, s):
    """A value at s (0 to 1) between evenly spaced stops, smooth through every stop."""
    spot = min(max(s, 0), 1) * (len(stops) - 1)
    i = min(int(spot), len(stops) - 2)
    k = spot - i
    a, b, c, d = stops[max(i - 1, 0)], stops[i], stops[i + 1], stops[min(i + 2, len(stops) - 1)]
    return (b * 2 + (c - a) * k + (a * 2 - b * 5 + c * 4 - d) * k ** 2 + (b * 3 - a - c * 3 + d) * k ** 3) * .5


class Noodle:
    """A tail or a snake: a tube through points that is bent again for every pose."""
    ROUND = 18

    def __init__(self, points, radii, stain, up=(0, 0, 1), rings=36, blunt=.06, rough=.55, flat=1.0, relax=0):
        self.rings, self.radii, self.up, self.blunt, self.relax = rings, radii, Vector(up), blunt, relax
        self.flat = flat if callable(flat) else lambda s: flat
        self.rest = self._spaced(points)
        self.mesh = bpy.data.meshes.new('noodle')
        count = self.ROUND
        faces = [(r * count + i, r * count + (i + 1) % count, (r + 1) * count + (i + 1) % count, (r + 1) * count + i) for r in range(rings - 1) for i in range(count)]
        faces += [tuple(range(count))[::-1], tuple((rings - 1) * count + i for i in range(count))]
        self.mesh.from_pydata(self._skin(self.rest), [], faces)
        paint = self.mesh.color_attributes.new('stain', 'FLOAT_COLOR', 'POINT')
        for r in range(rings):
            for i in range(count):
                # 0 is the back, 1 the belly.
                under = abs(((i / count + .5) % 1) - .5) * 2
                paint.data[r * count + i].color = (*rgb(stain(r / (rings - 1), under)), 1)
        self.obj = _object('noodle', self.mesh, _stained(rough))

    def _spaced(self, points):
        points = [Vector(p) for p in points]
        fine = [_along(points, i / 200) for i in range(201)]
        lengths = [0]
        for a, b in zip(fine, fine[1:]):
            lengths.append(lengths[-1] + (b - a).length)
        out, spot = [], 0
        for r in range(self.rings):
            want = lengths[-1] * r / (self.rings - 1)
            while spot < 199 and lengths[spot + 1] < want:
                spot += 1
            part = (want - lengths[spot]) / max(1e-6, lengths[spot + 1] - lengths[spot])
            out.append(fine[spot].lerp(fine[spot + 1], min(1, part)))
        for _ in range(self.relax):
            out = [out[0]] + [a * .25 + b * .5 + c * .25 for a, b, c in zip(out, out[1:], out[2:])] + [out[-1]]
        return out

    def _skin(self, centres):
        verts, last = [], self.up
        for r, centre in enumerate(centres):
            ahead = (centres[min(r + 1, len(centres) - 1)] - centres[max(r - 1, 0)]).normalized()
            last = (last - ahead * last.dot(ahead)).normalized()
            side = ahead.cross(last)
            s = r / (len(centres) - 1)
            radius = max(.002, _along(self.radii, s))
            if self.blunt and s > 1 - self.blunt:
                radius *= math.sqrt(max(.0004, 1 - ((s - 1 + self.blunt) / self.blunt) ** 2))
            for i in range(self.ROUND):
                a = i / self.ROUND * TAU
                verts.append(tuple(centre + last * math.cos(a) * radius + side * math.sin(a) * radius * self.flat(s)))
        return verts

    def pose(self, move):
        if 'points' in move:
            centres = self._spaced(move['points'])
        else:
            yaw, pitch, (wide, phase, waves) = move.get('yaw', 0), move.get('pitch', 0), move.get('wave', (0, 0, 1))
            centres = [self.rest[0]]
            for r, (a, b) in enumerate(zip(self.rest, self.rest[1:])):
                s = (r + 1) / (self.rings - 1)
                swing = yaw * s + wide * math.sin((phase - s * waves) * TAU) * min(1, s * 2)
                step = Matrix.Rotation(math.radians(swing), 3, 'Z') @ Matrix.Rotation(math.radians(pitch * s), 3, 'X') @ (b - a)
                centres.append(centres[-1] + step)
        for vertex, spot in zip(self.mesh.vertices, self._skin(centres)):
            vertex.co = spot
        self.mesh.update()


class Beast(Rig):
    def __init__(self, body=(0, 0, .6)):
        super().__init__()
        self.legs, self.shanks, self.noodles = {}, {}, {}
        self.bone('stance', 'root', (0, 0, 0))
        self.bone('body', 'stance', body)

    def noodle(self, name, bone, *args, **options):
        self.noodles[name] = Noodle(*args, **options)
        self.attach(self.noodles[name].obj, bone)

    def leg(self, name, hip, knee, ankle, stain, radii=(.17, .13, .1, .088), paw=None):
        """A leg that bends without a seam, and a paw. Points are (x, y, z); the left mirrors the right.

        stain: one colour, or a function of (0 at the hip to 1 at the ankle, 0 front to 1 back).
        """
        side = 1 if name.endswith('L') else -1
        hip, knee, ankle = (Vector((side * abs(p[0]), p[1], p[2])) for p in (hip, knee, ankle))
        self.bone(name, 'body', hip)
        self.bone(f'{name}.low', name, knee)
        self.bone(f'{name}.paw', f'{name}.low', ankle)
        self.legs[name] = (hip, knee, ankle)
        shank = self.shanks[name] = Noodle(self._shape(hip, knee, ankle), radii, stain if callable(stain) else lambda s, under: stain, up=(0, -1, 0), rings=22, blunt=0, relax=5)
        self.attach(shank.obj, 'body')
        if paw:
            group(self, f'{name}.paw', paw(ankle, side))

    @staticmethod
    def _shape(hip, knee, ankle):
        return [hip, hip.lerp(knee, .55), knee * .8 + hip * .1 + ankle * .1, knee.lerp(ankle, .5), ankle]

    def pose(self, moves):
        moves = dict(moves)
        body = moves.get('body', {})
        pivot, shift, tip = self.rest['body'], Vector(body.get('loc', (0, 0, 0))), math.radians(body.get('rot', (0, 0, 0))[0])
        for name, (hip, knee, ankle) in self.legs.items():
            put = moves.get(name, {})
            forward, up = put.get('foot', (0, 0))
            arm = Matrix.Rotation(tip, 3, 'X') @ (hip - pivot)
            top = pivot + shift + arm
            aim = Vector((ankle.y - forward - top.y, ankle.z + up - top.z))
            first, second = Vector((knee.y - hip.y, knee.z - hip.z)), Vector((ankle.y - knee.y, ankle.z - knee.z))
            l1, l2 = first.length, second.length
            reach = min(max(aim.length, abs(l1 - l2) + .02), l1 + l2 - .002)
            bend = math.acos(max(-1, min(1, (l1 * l1 + reach * reach - l2 * l2) / (2 * l1 * reach))))
            # Keep the joint on the side it rests on.
            sign = 1 if first.x * (ankle.z - hip.z) - first.y * (ankle.y - hip.y) >= 0 else -1
            line = math.atan2(aim.y, aim.x)
            a1 = line - sign * bend
            end = Vector((math.cos(line), math.sin(line))) * reach - Vector((math.cos(a1), math.sin(a1))) * l1
            a2 = math.atan2(end.y, end.x)
            r1 = a1 - math.atan2(first.y, first.x)
            r2 = a2 - math.atan2(second.y, second.x)
            deg = lambda r: math.degrees((r + math.pi) % TAU - math.pi)
            moves[name] = {'rot': (deg(r1 - tip), 0, 0)}
            joint = hip + Matrix.Rotation(r1 - tip, 3, 'X') @ (knee - hip)
            self.shanks[name].pose({'points': self._shape(hip, joint, joint + Matrix.Rotation(r2 - tip, 3, 'X') @ (ankle - knee))})
            moves[f'{name}.low'] = {'rot': (deg(r2 - r1), 0, 0)}
            moves[f'{name}.paw'] = {'rot': (deg(-r2) + put.get('roll', 0), 0, 0)}
        super().pose(moves)
        for name, noodle in self.noodles.items():
            noodle.pose(moves.get(name, {}))


# --- Small parts --------------------------------------------------------------------------------

def spike(base, tip, r, material, bend=None):
    """A horn, claw, tooth or tuft; `bend` is a point it curves through."""
    if bend is None:
        return limb(base, tip, r, r * .12, _paint(material))
    return tube([base, bend, tip], r, _paint(material), [1, .74, .06])


def eye(at, size, side, yaw=26, pitch=0, iris='#33262c', white='#ffffff', lid='#888888', slant=20, droop=.5, brow=None, slit=False, rim=True):
    """One lively eye with a heavy, slanted lid, so everybody here means business."""
    s = size
    parts = [ball((0, .1 * s, 0), (1.16 * s, .5 * s, 1.2 * s), mat(INK, .5))] if rim else []
    parts += [
        ball((0, 0, 0), (s, .55 * s, 1.05 * s), mat(white, .22)),
        ball((-side * .1 * s, -.3 * s, -.04 * s), (.62 * s, .3 * s, .7 * s), mat(iris, .2)),
        ball((-side * .1 * s, -.5 * s, -.04 * s), ((.17 if slit else .36) * s, .14 * s, .5 * s), mat('#1d1622', .2)),
        ball((.16 * s, -.64 * s, .24 * s), .17 * s, mat('#ffffff', .2, 0, .8)),
        ball((0, .05 * s, (1.05 - .55 * droop) * s), (1.3 * s, .72 * s, .72 * s), _paint(lid), (0, -side * slant, 0)),
    ]
    if brow:
        low, high = (1.15 - .9 * droop) * s, (1.62 - .5 * droop) * s
        inner, middle, outer = (-side * 1.0 * s, -.45 * s, low), (-side * .1 * s, -.62 * s, low * .4 + high * .6), (side * .85 * s, -.27 * s, high)
        parts += [limb(inner, middle, .29 * s, .26 * s, _paint(brow)), limb(middle, outer, .26 * s, .15 * s, _paint(brow))]
    return moved(parts, at, (pitch, 0, side * yaw))


def cone_ear(at, length, width, skin, inner, rot=(0, 0, 0), flat=.5):
    """A pointed ear, open towards the front."""
    w, n = width, length
    return moved([
        lathe((0, 0, 0), [(0, -.02), (w * .8, 0), (w, n * .22), (w * .78, n * .55), (w * .36, n * .86), (0, n)], _paint(skin), squash=(1, flat), smooth=0),
        lathe((0, -w * flat * .36, .01), [(0, 0), (w * .6, .02), (w * .72, n * .22), (w * .52, n * .52), (w * .2, n * .76), (0, n * .84)], _paint(inner), squash=(1, flat * .95), smooth=0),
    ], at, rot)


def round_ear(at, size, skin, inner, rot=(0, 0, 0)):
    return moved([ball((0, 0, size * .8), (size, size * .32, size), _paint(skin)), ball((0, -size * .2, size * .78), (size * .72, size * .2, size * .72), _paint(inner))], at, rot)


def paws(skin, claws=BONE, size=.12, toes=3, long=1.2):
    """A chunky paw with toes; pass the result to Beast.leg."""
    def build(ankle, side):
        x, y, s = ankle.x, ankle.y, size
        lumps = [ball((x, y - s * .15, s * .62), (s, s * long, s * .62), _paint(skin)), ball((x, y, ankle.z + s * .12), s * .9, _paint(skin))]
        nails = []
        for i in range(toes):
            spot = (i - (toes - 1) / 2) * 1.25 * s / max(1, toes - 1) * 1.25
            front = y - s * (long + .1) + abs(spot) * .5
            lumps.append(ball((x + spot, front, s * .42), (s * .42, s * .55, s * .42), _paint(skin)))
            if claws:
                nails.append(limb((x + spot, front - s * .4, s * .4), (x + spot, front - s * .85, s * .14), s * .17, s * .04, mat(claws, .4)))
        return [melt(lumps, _paint(skin), .02, 5), nails]
    return build


def hooves(skin, horn, size=.13):
    def build(ankle, side):
        x, y, s = ankle.x, ankle.y, size
        return [lathe((x, y - s * .1, 0), [(0, 0), (s * 1.12, 0), (s * 1.16, s * .2), (s * .92, s * 1.0), (0, s * 1.05)], mat(horn, .4), squash=(1, 1.1)),
                lathe((x, y, s * .85), [(s * .8, 0), (s * 1.12, s * .1), (s * 1.0, s * .55), (s * .6, s * .8)], _paint(skin)),
                box((x, y - s * 1.16, s * .4), (s * .12, s * .3, s * .8), mat(INK, .6), (-14, 0, 0), bevel=.01)]
    return build


def crown_of(points, r, skin, detail=.024, soften=3):
    """Tufts of fur, melted together so they read as one shaggy shape."""
    return melt([limb(a, b, r if len(p) == 0 else p[0], .02, _paint(skin)) for a, b, *p in points], _paint(skin), detail, soften)


# --- Moves --------------------------------------------------------------------------------------

def wave(t, shift=0.0):
    return math.sin((t + shift) * TAU)


def keys(t, *stops):
    """Eased values between (time, value) stops, starting and ending at rest."""
    stops = ((0, 0),) + stops + ((1, 0),)
    for (t0, a), (t1, b) in zip(stops, stops[1:]):
        if t <= t1:
            k = (t - t0) / max(1e-6, t1 - t0)
            return a + (b - a) * k * k * (3 - 2 * k)
    return stops[-1][1]


def _add(pose, base):
    """Lays a move over the stance the beast always keeps."""
    out = {name: dict(move) for name, move in pose.items()}
    for name, move in base.items():
        mine = out.setdefault(name, {})
        for key, value in move.items():
            if key == 'scale' and key in mine:
                continue
            mine[key] = tuple(a + b for a, b in zip(mine.get(key, (0,) * len(value)), value)) if isinstance(value, tuple) else mine.get(key, 0) + value
    return out


def staged(moves, turn=22, look=-27, shift=(0, 0), nod=0, tilt=0, head=1.0, rear=0, base=None):
    """Turns a beast side-on enough to show its body, with its face kept towards the viewer.

    shift moves it (right, up) in the picture, head enlarges the head, rear lifts the chest.
    """
    a = math.radians(28)
    keep = {'stance': {'rot': (0, 0, turn), 'loc': (shift[0] * math.cos(a), -shift[0] * math.sin(a), shift[1])}, 'head': {'rot': (nod + rear, tilt, look), 'scale': head}, 'body': {'rot': (-rear, 0, 0)}}
    for name, move in (base or {}).items():
        keep.setdefault(name, {}).update(move)
    return {name: (lambda t, move=move: _add(move(t), keep)) for name, move in moves.items()}


def _step(t, phase, stride, lift, down=.5):
    """One foot's (forward, up): pushing back on the ground, then swinging ahead."""
    p = (t + phase) % 1
    if p < down:
        return (stride * (1 - 2 * p / down), 0)
    k = (p - down) / (1 - down)
    return (-stride * math.cos(k * math.pi), lift * math.sin(k * math.pi))


def prowl(breath=1.0, wag=9, ear=6, sway=1.0):
    def idle(t):
        up = wave(t)
        return {
            'body': {'loc': (0, 0, -.014 * breath + .016 * breath * up), 'scale': (1 + .012 * breath * up, 1, 1 + .014 * breath * up)},
            'head': {'rot': (2.4 * wave(t, -.14), 1.5 * sway * wave(t, .2), 2 * sway * wave(t, .1)), 'loc': (0, 0, .018 * wave(t, -.12))},
            'jaw': {'rot': (3 + 3 * wave(t, -.1), 0, 0)},
            'earR': {'rot': (ear * wave(t, .3), 0, ear * .8 * wave(t * 2))}, 'earL': {'rot': (ear * wave(t, .1), 0, ear * .5 * wave(t * 2, .3))},
            'tail': {'yaw': 0, 'pitch': 4 * wave(t, -.2), 'wave': (wag * 1.5, t, .45)}, 'mane': {'rot': (1.5 * wave(t, -.2), 0, 0)},
        }
    return idle


def trot(stride=.17, lift=.13, bob=.045, wag=10, heavy=False, roll=2.5, ear=8, twist=0):
    """Diagonal pairs for light beasts; a rolling four-beat walk for heavy ones."""
    phases = {'HR': 0, 'FR': .28, 'HL': .5, 'FL': .78} if heavy else {'FR': 0, 'HL': 0, 'FL': .5, 'HR': .5}
    down = .6 if heavy else .5

    def walk(t):
        hop = math.cos((2 * t + (.0 if heavy else .5)) * TAU)
        move = {name: {'foot': _step(t, phase, stride, lift, down), 'roll': 34 * max(0, math.sin((((t + phase) % 1) - down) / (1 - down) * math.pi)) if (t + phase) % 1 > down else 0} for name, phase in phases.items()}
        move.update({
            'body': {'loc': (0, 0, bob * hop - .02), 'rot': (1.6 * wave(t * 2), roll * wave(t), twist * wave(t))},
            'head': {'rot': (-2 * wave(t * 2, -.1) + 3, -roll * .7 * wave(t), -twist * wave(t)), 'loc': (0, 0, bob * .4 * math.cos((2 * t + .3) * TAU))},
            'jaw': {'rot': (6 + 4 * wave(t * 2), 0, 0)},
            'earR': {'rot': (-ear + ear * wave(t * 2, -.2), 0, 0)}, 'earL': {'rot': (-ear + ear * wave(t * 2, -.2), 0, 0)},
            'tail': {'pitch': 6 + 5 * wave(t * 2, -.2), 'wave': (wag * 1.3, t, .6)}, 'mane': {'rot': (3 * wave(t * 2, -.2), 0, 0)},
        })
        return move
    return walk


def bite(reach=.26, crouch=.1, gape=36, rear=13, paw=.16, wag=16):
    """Sinks back, springs, snaps the jaws shut, settles."""
    def attack(t):
        go = keys(t, (.28, -reach * .5), (.5, reach), (.64, reach * .8))
        up = keys(t, (.28, -crouch), (.43, .06), (.57, -crouch * .3), (.75, -.02))
        lean = keys(t, (.28, rear * .55), (.46, -rear), (.6, rear * .3))
        fore = keys(t, (.28, 0), (.43, 1), (.57, .85), (.8, .2))
        lifted = keys(t, (.28, 0), (.4, 1), (.56, 0))
        return {
            'body': {'loc': (0, -go, up), 'rot': (lean, 0, 0)},
            'head': {'rot': (keys(t, (.28, 10), (.43, 3), (.57, 14), (.75, 4)), 0, 0), 'loc': (0, keys(t, (.28, .04), (.43, -.07), (.57, -.07)), 0)},
            'jaw': {'rot': (keys(t, (.28, 8), (.43, gape), (.57, 0), (.75, 4)) + 0, 0, 0)},
            'FR': {'foot': (fore * (reach + .06), lifted * paw), 'roll': -30 * lifted}, 'FL': {'foot': (fore * (reach + .02), lifted * paw * .75), 'roll': -30 * lifted},
            'HR': {'foot': (keys(t, (.5, 0), (.64, .02)), 0), 'roll': 24 * fore}, 'HL': {'foot': (0, 0), 'roll': 24 * fore},
            'earR': {'rot': (keys(t, (.28, -26), (.5, -34)), 0, 0)}, 'earL': {'rot': (keys(t, (.28, -26), (.5, -34)), 0, 0)},
            'tail': {'pitch': keys(t, (.28, 26), (.5, -16), (.7, 10)), 'yaw': keys(t, (.28, wag), (.5, -wag))},
            'mane': {'rot': (keys(t, (.28, -6), (.5, 6)), 0, 0)},
        }
    return attack


# --- Four-legged hunters ------------------------------------------------------------------------


def canine(fur='#6f8fb8', pale='#eef3fa', dark='#3c5579', iris='#ffb52e', nose=INK, ears=(.42, .15), ear_turn=(-8, 18), inner=ROSE, snout=.3, jowl=1.0, build=1.0, legs=1.0,
           socks=None, saddle=None, big_eyes=.092, mane=1.0, bushy=.15, tail_tip=None, patches=(), face=(), scruff=None, fang=1.0, slant=22, tongue=False, flop=(0, 0), tail=None, extra=None):
    """Wolves, hounds, foxes, jackals and pups."""
    low = (legs - 1) * .3
    b = build
    rig = Beast((0, .05, .62 + low))
    top = coat(fur, (saddle or dark, (0, .15, 1.0 + low), (.17, .75, .17), .35), (pale, (0, -.3, .5 + low), (.2, .5, .2), .2), *patches)
    body = [ball((0, -.2, .68 + low), (.28 * b, .31, .3 * b), top), ball((0, .1, .65 + low), (.235 * b, .34, .25 * b), top), ball((0, .33, .67 + low), (.24 * b, .22, .24 * b), top), limb((0, -.26, .78 + low), (0, -.46, 1.02 + low), .23, .19, top)]
    body += [ball((s * .15 * b, y, z + low), size, top, (tilt, 0, 0)) for s in (-1, 1) for y, z, size, tilt in ((-.22, .62, (.13 * b, .17, .21), 0), (.31, .59, (.14 * b, .2, .23), 14))]
    group(rig, 'body', melt(body, top, .03, 6))

    # Legs: big forearms and haunches, bigger paws.
    foot = socks or fur
    shin = lambda s, front: foot if s > .72 else fur
    pad = paws(coat(foot), size=.115 * b)
    for side in 'RL':
        rig.leg(f'F{side}', (.17 * b, -.26, .6 + low), (.185 * b, -.2, .35 + low * .5), (.19 * b, -.27, .1), shin, (.13 * b, .13 * b, .11, .1, .1), pad)
        rig.leg(f'H{side}', (.17 * b, .3, .62 + low), (.19 * b, .42, .33 + low * .5), (.19 * b, .33, .1), shin, (.14 * b, .15 * b, .105, .09, .095), pad)

    # A ruff of big tufts behind the head and a pale bib on the chest.
    if mane:
        rig.bone('mane', 'body', (0, -.2, .85 + low))
        m = mane
        ruff, bib = [], []
        for a, out, back in ((90, .5, .2), (62, .5, .15), (118, .5, .15), (34, .53, .08), (146, .53, .08), (6, .52, .02), (174, .52, .02), (-22, .47, -.03), (202, .47, -.03), (-48, .42, -.06), (228, .42, -.06)):
            c, s = math.cos(math.radians(a)), math.sin(math.radians(a))
            ruff.append(((c * .2, -.34, .92 + low + s * .17), (c * out * m, -.24 + back * m, .93 + low + s * out * m), .15))
        for x, zz, r in ((0, .5, .13), (.13, .58, .12), (-.13, .58, .12), (.24, .7, .11), (-.24, .7, .11)):
            bib.append(((x * .7, -.42, .9 + low), (x * 1.25, -.53 + abs(x) * .3, zz + low), r))
        group(rig, 'mane', crown_of(ruff, .13, coat(scruff or dark), .028, 4), crown_of(bib, .12, coat(pale), .026, 4))

    # Head.
    z = 1.12 + low
    rig.bone('head', 'body', (0, -.36, .96 + low))
    front = -.76 - snout
    skin = coat(fur, (pale, (.13, -.86, z - .13), (.19, .3, .15), .12), (pale, (0, front, z - .1), (.2, snout * .95, .09), .12), *face)
    skull = [ball((0, -.5, z), (.31, .28, .275), skin), ball((.15, -.6, z - .1), (.16 * jowl, .17, .14), skin), ball((-.15, -.6, z - .1), (.16 * jowl, .17, .14), skin),
             limb((0, -.66, z - .06), (0, front + .1, z - .1), .165, .108, skin), ball((0, front + .09, z - .1), (.125, .1, .1), skin)]
    for side in (-1, 1):
        skull += [limb((side * .2, -.5, z - .08), (side * .42 * jowl, -.4, z - .16), .11, .02, skin), limb((side * .18, -.52, z - .15), (side * .33 * jowl, -.42, z - .3), .1, .02, skin)]
    skull.append(limb((0, -.55, z + .2), (.02, -.6, z + .36), .08, .015, skin))
    group(rig, 'head', melt(skull, skin, .024, 4), ball((0, front + .0, z - .035), (.07, .055, .052), mat(nose, .25)))
    for side in (-1, 1):
        group(rig, 'head', eye((side * .15, -.735, z + .04), big_eyes, side, 27, -4, iris, lid=fur, slant=slant, droop=.55, brow=dark),
              spike((side * .085, front + .13, z - .165), (side * .09, front + .115, z - .165 - .1 * fang), .034, '#ffffff'))
        name = 'earR' if side < 0 else 'earL'
        rig.bone(name, 'head', (side * .17, -.47, z + .17))
        group(rig, name, cone_ear((side * .175, -.47, z + .15), ears[0], ears[1], coat(fur, (dark, (.3, -.47, z + .15 + ears[0]), (.4, .5, ears[0] * .42), .1)), inner, (ear_turn[0] + (flop[0] if side > 0 else flop[1]), side * ear_turn[1], side * 12)))
    rig.bone('jaw', 'head', (0, -.62, z - .16))
    chin = coat(pale)
    group(rig, 'jaw', melt([limb((0, -.62, z - .19), (0, front + .14, z - .215), .115, .078, chin)], chin, .022, 3), box((0, (-.66 + front) / 2, z - .13), (.13, snout * .9, .05), mat('#a8344a', .5), bevel=.02))
    for side in (-1, 1):
        group(rig, 'jaw', spike((side * .06, front + .15, z - .17), (side * .063, front + .14, z - .17 + .065 * fang), .024, '#ffffff'))
    if tongue:
        group(rig, 'jaw', tube([(.03, -.75, z - .12), (.05, front + .13, z - .115), (.075, front + .04, z - .2), (.08, front + .06, z - .3)], .05, mat(ROSE, .35), [1, 1, 1, .7]))

    # Tail.
    tip = tail_tip or pale
    rig.bone('tailbase', 'body', (0, .48, .76 + low))
    rig.noodle('tail', 'tailbase', [(x, y, h + low) for x, y, h in tail or ((0, .42, .74), (0, .62, .82), (0, .8, 1.0), (0, .84, 1.22), (0, .74, 1.38))], [.07, bushy * .8, bushy * 1.15, bushy * .95, .015],
               lambda s, under: tip if s + .06 * math.sin(under * 9) > .66 else fur, rings=34, blunt=0)
    if extra:
        extra(rig, z, low)
    return rig


# --- The heavy ones -----------------------------------------------------------------------------

def horn(rig, bone, points, r, root, tip, turn=.62, radii=(1, .92, .72, .42, .06), soft=.12):
    """A big curved horn that changes colour towards its point."""
    name = f'horn{len(rig.noodles)}'
    a, b = rgb(root), rgb(tip)

    def stain(s, under):
        k = min(1, max(0, (s - turn + soft) / (2 * soft)))
        mixed = [x + (y - x) * k for x, y in zip(a, b)]
        return '#' + ''.join(f'{round(255 * (12.92 * c if c <= .0031308 else 1.055 * c ** (1 / 2.4) - .055)):02x}' for c in mixed)
    rig.noodle(name, bone, points, [r * k for k in radii], stain, up=(0, -1, .3), rings=26, blunt=0, rough=.38)


def brute(hide='#cf5a33', pale='#ffb27a', dark='#5a2f3a', ember='#ffb02e', bone=BONE, snout=ROSE):
    """A boar with the shoulders and horns of a bull."""
    rig = Beast((0, .05, .8))
    top = coat(hide, (dark, (0, .1, 1.45), (.3, 1.1, .3), .3), (pale, (0, -.1, .38), (.34, .8, .25), .25))
    lumps = [ball((0, -.2, .93), (.47, .44, .47), top), ball((0, .16, .85), (.4, .42, .38), top), ball((0, .48, .8), (.35, .32, .36), top), limb((0, -.3, 1.0), (0, -.62, .98), .38, .3, top)]
    lumps += [ball((s * .28, y, z), size, top) for s in (-1, 1) for y, z, size in ((-.26, .72, (.2, .26, .3)), (.46, .68, (.19, .25, .28)))]
    group(rig, 'body', melt(lumps, top, .034, 6))
    shin = lambda s, front: dark if s > .5 else hide
    for side in 'RL':
        rig.leg(f'F{side}', (.3, -.28, .72), (.31, -.22, .4), (.32, -.28, .14), shin, (.2, .19, .15, .125, .12), hooves(coat(dark), '#3a2a35', .145))
        rig.leg(f'H{side}', (.28, .46, .7), (.3, .58, .38), (.3, .48, .14), shin, (.19, .19, .135, .12, .12), hooves(coat(dark), '#3a2a35', .14))
    # A crest of stiff bristles from the brow to the rump, tipped with embers.
    rig.bone('mane', 'body', (0, 0, 1.2))
    for i, (y, z, size, back) in enumerate(((-.5, 1.22, .3, .1), (-.3, 1.32, .38, .14), (-.08, 1.32, .4, .18), (.14, 1.22, .36, .2), (.34, 1.12, .3, .2), (.52, 1.04, .22, .18))):
        for x, out in ((-.12, -.14), (.12, .14), (0, 0)):
            tall = size * (1.12 if x == 0 else .8)
            horn(rig, 'mane', [(x, y, z - .14), (x + out * .5, y + back * .3, z + tall * .45), (x + out, y + back, z + tall)], .105 if x == 0 else .09, dark, ember, .6, (1, .95, .55, .04))

    rig.bone('head', 'body', (0, -.5, 1.0))
    face = coat(hide, (dark, (0, -.78, 1.42), (.2, .5, .26), .2), (pale, (.12, -1.05, .72), (.24, .25, .2), .16))
    group(rig, 'head', melt([ball((0, -.74, 1.0), (.36, .34, .35), face), ball((.17, -.82, .86), (.2, .23, .2), face), ball((-.17, -.82, .86), (.2, .23, .2), face), limb((0, -.86, .94), (0, -1.14, .84), .25, .195, face),
                             limb((.05, -1.0, 1.16), (.26, -.88, 1.24), .1, .07, face), limb((-.05, -1.0, 1.16), (-.26, -.88, 1.24), .1, .07, face)], face, .028, 4))
    disc = coat(snout)
    group(rig, 'head', melt([ball((0, -1.3, .84), (.19, .085, .155), disc)], disc, .02, 2), [ball((s * .075, -1.372, .85), (.036, .03, .056), mat(INK, .5), (0, s * 14, 0)) for s in (-1, 1)],
          tube([(.05, -1.36, .74), (.1, -1.42, .66), (0, -1.45, .58), (-.1, -1.42, .66), (-.05, -1.36, .74)], .026, mat('#ffc53d', .25, .4)))
    for side in (-1, 1):
        group(rig, 'head', eye((side * .19, -1.02, 1.05), .085, side, 30, -6, '#e8402c', '#fff3c4', lid=hide, slant=26, droop=.62, brow=dark))
        horn(rig, 'head', [(side * .2, -.72, 1.2), (side * .5, -.72, 1.26), (side * .76, -.8, 1.36), (side * .82, -.94, 1.62), (side * .68, -1.04, 1.86)], .155, bone, ember, .7)
        group(rig, 'head', lathe((side * .27, -.72, 1.215), [(.16, -.05), (.185, -.03), (.185, .05), (.15, .07)], _paint(coat(dark)), (0, side * 78, 0)))
        horn(rig, 'head', [(side * .16, -1.08, .72), (side * .3, -1.2, .72), (side * .36, -1.27, .86), (side * .33, -1.27, 1.04)], .075, '#ffffff', '#fff0cf', .5)
        name = 'earR' if side < 0 else 'earL'
        rig.bone(name, 'head', (side * .32, -.62, 1.05))
        group(rig, name, cone_ear((side * .3, -.62, 1.06), .34, .11, coat(hide), snout, (-10, side * 104, side * 10)))
    rig.bone('jaw', 'head', (0, -.86, .74))
    chin = coat(pale)
    group(rig, 'jaw', melt([limb((0, -.86, .72), (0, -1.13, .69), .16, .12, chin)], chin, .026, 3))
    rig.bone('tailbase', 'body', (0, .78, .9))
    rig.noodle('tail', 'tailbase', [(0, .74, .92), (0, .92, .98), (0, 1.02, .86), (0, 1.04, .66), (0, 1.08, .46)], [.06, .05, .045, .09, .12, .01], lambda s, under: ember if s > .86 else dark if s > .55 else hide, blunt=0)
    return rig


def thornbeast(hide='#2f93a3', pale='#ffe3ad', dark='#1f5a78', thorn='#fff0cf', point='#ff5a3c', moss='#7ccf4a', iris='#ff8a1e'):
    """Old Thornback: a mountain of shoulder, jaw and thorn."""
    rig = Beast((0, .1, .95))
    top = coat(hide, (dark, (0, .15, 1.75), (.56, 1.3, .62), .35), (pale, (0, -.35, .55), (.36, .8, .42), .16))
    lumps = [ball((0, -.24, 1.12), (.62, .54, .6), top), ball((0, .24, .98), (.47, .5, .46), top), ball((0, .6, .84), (.4, .36, .4), top), limb((0, -.4, 1.2), (0, -.75, 1.24), .46, .38, top)]
    lumps += [ball((s * x, y, z), size, top) for s in (-1, 1) for x, y, z, size in ((.42, -.3, 1.02, (.3, .34, .42)), (.34, .56, .7, (.23, .3, .32)))]
    group(rig, 'body', melt(lumps, top, .04, 6))
    shin = lambda s, front: dark if s > .74 else hide
    for side in 'RL':
        rig.leg(f'F{side}', (.48, -.32, .95), (.54, -.26, .52), (.55, -.38, .18), shin, (.27, .26, .21, .21, .2), paws(coat(dark), thorn, .235, 3, 1.15))
        rig.leg(f'H{side}', (.35, .58, .72), (.4, .74, .42), (.4, .58, .16), shin, (.22, .22, .16, .15, .15), paws(coat(dark), thorn, .18, 3, 1.2))
    rig.bone('mane', 'body', (0, 0, 1.4))
    # Thorns in three rows, tallest over the shoulders.
    for y, z, tall, back in ((-.5, 1.6, .62, .06), (-.2, 1.66, .95, .2), (.14, 1.5, .88, .34), (.46, 1.26, .66, .38), (.72, 1.08, .42, .32)):
        horn(rig, 'mane', [(0, y, z - .2), (0, y - .04, z + tall * .4), (0, y + back, z + tall)], .17 * (.6 + tall * .55), thorn, point, .58, (1.05, .95, .6, .05))
    for y, z, x, tall, back in ((-.42, 1.48, .36, .5, .12), (-.08, 1.42, .4, .66, .22), (.28, 1.2, .36, .54, .3), (.58, 1.0, .3, .36, .26)):
        for s in (-1, 1):
            horn(rig, 'mane', [(s * x * .8, y, z - .14), (s * (x + tall * .32), y - .02, z + tall * .3), (s * (x + tall * .75), y + back, z + tall * .78)], .14 * (.6 + tall * .6), thorn, point, .58, (1.05, .95, .6, .05))
    leaf = coat(moss)
    ruff = []
    for a, out in ((90, .62), (64, .64), (116, .64), (38, .68), (142, .68), (12, .68), (168, .68), (-14, .62), (194, .62), (-40, .55), (220, .55)):
        c, s = math.cos(math.radians(a)), math.sin(math.radians(a))
        ruff.append(((c * .32, -.7, 1.22 + s * .28), (c * out, -.5, 1.2 + s * out), .17))
    group(rig, 'mane', crown_of(ruff, .16, leaf, .032, 3))

    z = 1.26
    rig.bone('head', 'body', (0, -.72, z - .06))
    face = coat(hide, (dark, (0, -1.0, z + .46), (.3, .6, .3), .2), (pale, (.17, -1.32, z - .2), (.27, .34, .2), .12))
    group(rig, 'head', melt([ball((0, -1.0, z), (.43, .37, .36), face), ball((.23, -1.08, z - .13), (.23, .25, .2), face), ball((-.23, -1.08, z - .13), (.23, .25, .2), face), limb((-.1, -1.2, z - .08), (-.1, -1.42, z - .13), .2, .17, face), limb((.1, -1.2, z - .08), (.1, -1.42, z - .13), .2, .17, face),
                             limb((.06, -1.3, z + .17), (.35, -1.16, z + .27), .12, .08, face), limb((-.06, -1.3, z + .17), (-.35, -1.16, z + .27), .12, .08, face)], face, .03, 4),
          ball((0, -1.58, z - .03), (.12, .075, .08), mat(INK, .25)))
    for side in (-1, 1):
        group(rig, 'head', eye((side * .21, -1.31, z + .08), .1, side, 26, -6, iris, '#fff6cf', lid=hide, slant=26, droop=.62, brow=dark))
        horn(rig, 'head', [(side * .24, -1.0, z + .2), (side * .5, -1.0, z + .3), (side * .72, -1.1, z + .44), (side * .72, -1.28, z + .66)], .14, thorn, point, .66)
        group(rig, 'head', spike((side * .15, -1.5, z - .23), (side * .16, -1.5, z - .39), .048, '#ffffff'))
        name = 'earR' if side < 0 else 'earL'
        rig.bone(name, 'head', (side * .38, -.92, z))
        group(rig, name, cone_ear((side * .37, -.92, z + .02), .34, .12, coat(hide), ROSE, (-14, side * 82, side * 14)))
    horn(rig, 'head', [(0, -1.2, z + .24), (0, -1.36, z + .4), (0, -1.38, z + .66)], .11, thorn, point, .6, (1, .85, .5, .05))
    rig.bone('jaw', 'head', (0, -1.02, z - .26))
    chin = coat(pale)
    group(rig, 'jaw', melt([limb((-.12, -1.02, z - .32), (-.12, -1.42, z - .33), .18, .15, chin), limb((.12, -1.02, z - .32), (.12, -1.42, z - .33), .18, .15, chin)], chin, .028, 4), box((0, -1.24, z - .2), (.4, .52, .06), mat('#b0344a', .5), bevel=.025),
          tube([(0, -1.1, z - .17), (0, -1.35, z - .16), (0, -1.5, z - .19)], .085, mat(ROSE, .35), [1, 1, .6]))
    for side in (-1, 1):
        horn(rig, 'jaw', [(side * .22, -1.4, z - .26), (side * .27, -1.49, z - .16), (side * .26, -1.5, z + .04)], .07, '#ffffff', thorn, .5, (1, .9, .6, .05))
        group(rig, 'jaw', [spike((side * x, -1.53, z - .22), (side * x, -1.54, z - .11), .034, '#ffffff') for x in (.055, .14)])
    rig.bone('tailbase', 'body', (0, .85, .9))
    rig.noodle('tail', 'tailbase', [(0, .82, .86), (0, 1.1, .86), (0, 1.34, 1.06), (0, 1.4, 1.4), (0, 1.28, 1.72), (0, 1.12, 1.94)], [.21, .18, .14, .11, .09, .19, .1, .01], lambda s, under: point if s > .86 else thorn if s > .72 else hide, blunt=0, rings=44)
    return rig


# --- Small and quick ----------------------------------------------------------------------------

def hare(fur='#c98d55', pale='#fff0d8', dark='#8a5230', inner=ROSE, iris='#4fa83a', antler='#ffd257', tine='#ff8f3a', leaf='#5fbf45'):
    """A hare with a briar collar and a set of antlers it is very proud of."""
    rig = Beast((0, .12, .45))
    top = coat(fur, (pale, (0, -.22, .4), (.17, .3, .26), .16))
    group(rig, 'body', melt([ball((0, .2, .5), (.3, .33, .33), top), ball((0, -.08, .56), (.24, .28, .28), top), limb((0, -.12, .7), (0, -.26, .92), .2, .17, top)] + [ball((s * .2, .24, .42), (.15, .25, .25), top) for s in (-1, 1)], top, .028, 6))
    group(rig, 'body', crown_of([((0, .46, .56), (0, .74, .74), .15), ((.05, .46, .56), (.16, .7, .64), .13), ((-.05, .46, .56), (-.16, .7, .64), .13), ((0, .46, .5), (0, .72, .5), .13)], .14, coat(pale), .026, 5))
    long = lambda ankle, side: [melt([ball((ankle.x, ankle.y - .06, .07), (.095, .24, .07), coat(fur)), ball((ankle.x - .035, ankle.y - .26, .065), (.052, .07, .06), coat(pale)), ball((ankle.x + .035, ankle.y - .26, .065), (.052, .07, .06), coat(pale))], coat(fur, (pale, (ankle.x if side > 0 else -ankle.x, ankle.y - .3, .06), (.14, .13, .14), .12)), .02, 5)]
    for side in 'RL':
        rig.leg(f'F{side}', (.13, -.16, .48), (.145, -.1, .28), (.15, -.2, .09), fur, (.1, .095, .08, .07, .07), paws(coat(pale), None, .085, 3, 1.2))
        rig.leg(f'H{side}', (.22, .22, .42), (.25, .06, .26), (.25, .24, .09), fur, (.17, .17, .12, .08, .07), long)
    z = 1.08
    rig.bone('head', 'body', (0, -.2, .9))
    face = coat(fur, (pale, (.1, -.56, z - .13), (.15, .2, .12), .12), (pale, (.14, -.5, z + .03), (.16, .3, .16), .1))
    group(rig, 'head', melt([ball((0, -.28, z), (.27, .27, .26), face), ball((.1, -.46, z - .1), (.13, .13, .11), face), ball((-.1, -.46, z - .1), (.13, .13, .11), face), limb((0, -.38, z - .0), (0, -.56, z - .04), .13, .07, face)]
                             + [limb((s * .18, -.3, z - .08), (s * .37, -.2, z - .14), .1, .02, face) for s in (-1, 1)] + [limb((0, -.34, z + .2), (.03, -.44, z + .34), .07, .015, face)], face, .022, 4),
          ball((0, -.628, z - .035), (.045, .035, .034), mat('#e2566a', .3)))
    for side in (-1, 1):
        group(rig, 'head', eye((side * .15, -.475, z + .045), .085, side, 30, -4, iris, lid=fur, slant=24, droop=.58, brow=dark),
              box((side * .032, -.575, z - .155), (.056, .035, .1), mat('#ffffff', .3), (6, 0, 0), bevel=.014))
        name = 'earR' if side < 0 else 'earL'
        rig.bone(name, 'head', (side * .11, -.2, z + .2))
        group(rig, name, cone_ear((side * .11, -.2, z + .16), .78, .125, coat(fur, (dark, (.3, 0, z + 1.0), (.5, 1, .22), .1)), inner, (-20 if side < 0 else -34, side * 16, side * 10)))
        horn(rig, 'head', [(side * .1, -.32, z + .2), (side * .22, -.36, z + .38), (side * .42, -.4, z + .48), (side * .5, -.44, z + .74)], .055, antler, tine, .8, (1, .95, .85, .7, .08))
        horn(rig, 'head', [(side * .2, -.35, z + .36), (side * .2, -.42, z + .5), (side * .15, -.44, z + .62)], .042, antler, tine, .6, (1, .8, .1))
        horn(rig, 'head', [(side * .4, -.4, z + .46), (side * .52, -.44, z + .47), (side * .64, -.46, z + .56)], .042, antler, tine, .6, (1, .8, .1))
    green = coat(leaf)
    leaves = []
    for i in range(9):
        a = math.radians(-200 + i * 27.5)
        c, s = math.cos(a), math.sin(a)
        leaves.append(((c * .14, -.2 + s * .12, .82), (c * .37, -.21 + s * .32, .68 + .05 * (i % 2)), .1))
    group(rig, 'body', crown_of(leaves, .1, green, .022, 3), [ball((x, y, .74), .045, mat('#e8483c', .3)) for x, y in ((-.16, -.4), (.12, -.44))])
    return rig


def rodent(fur='#8d86b8', pale='#e6def5', dark='#5d5488', pink='#ff9f9f', iris='#d8342c', ear=.2, scarf=None, tooth='#ffe9a0', snout=.0, white='#fff3c4'):
    """Rats and mice: all ears, teeth and nerve."""
    rig = Beast((0, .1, .42))
    top = coat(fur, (dark, (0, .3, .98), (.16, .8, .22), .35), (pale, (0, -.25, .2), (.24, .6, .22), .2))
    group(rig, 'body', melt([ball((0, .22, .48), (.34, .36, .36), top), ball((0, -.1, .44), (.26, .3, .28), top), limb((0, -.15, .5), (0, -.35, .62), .24, .22, top)] + [ball((s * .22, .26, .36), (.16, .22, .24), top) for s in (-1, 1)]
                            , top, .028, 5))
    hand = paws(coat(pink), '#fff3dc', .085, 3, 1.25)
    for side in 'RL':
        rig.leg(f'F{side}', (.18, -.2, .38), (.21, -.14, .24), (.21, -.26, .08), lambda s, f: pink if s > .8 else fur, (.11, .1, .075, .06, .055), hand)
        rig.leg(f'H{side}', (.24, .24, .32), (.28, .12, .22), (.28, .26, .08), lambda s, f: pink if s > .8 else fur, (.15, .14, .1, .065, .055), paws(coat(pink), '#fff3dc', .09, 3, 1.5))
    z = .82
    nose = -.98 - snout
    rig.bone('head', 'body', (0, -.26, .66))
    face = coat(fur, (pale, (0, nose + .08, z - .14), (.2, .32, .12), .16), (pale, (.15, -.6, z - .15), (.12, .2, .12), .16))
    group(rig, 'head', melt([ball((0, -.42, z), (.31, .3, .28), face), limb((0, -.58, z - .05), (0, nose + .06, z - .1), .2, .085, face), ball((.13, -.6, z - .1), (.16, .17, .13), face), ball((-.13, -.6, z - .1), (.16, .17, .13), face)]
                             + [limb((x, -.44, z + .2), (x * 1.6, -.46, z + .38), .07, .012, face) for x in (-.05, .04)] + [limb((s * .2, -.42, z - .1), (s * .4, -.32, z - .18), .1, .02, face) for s in (-1, 1)], face, .024, 4), ball((0, nose, z - .08), (.066, .06, .058), mat('#ff6f7d', .25)))
    rig.bone('jaw', 'head', (0, -.6, z - .18))
    chin = coat(pale)
    group(rig, 'jaw', melt([limb((0, -.6, z - .2), (0, nose + .16, z - .2), .11, .06, chin)], chin, .02, 3), box((0, (nose - .5) / 2, z - .165), (.12, .24, .04), mat('#a8344a', .5), bevel=.015))
    for side in (-1, 1):
        group(rig, 'head', eye((side * .165, -.665, z + .06), .09, side, 28, -6, iris, white, lid=fur, slant=24, droop=.56, brow=dark),
              box((side * .034, nose + .105, z - .225), (.06, .036, .13), mat(tooth, .3), (8, 0, 0), bevel=.014),
              [tube([(side * .1, nose + .12, z - .1 + dz), (side * .28, nose + .1, z - .08 + dz * 2), (side * .4, nose + .16, z - .1 + dz * 4)], .009, mat('#fff6e6', .5), [1, .8, .3]) for dz in (-.02, .035)])
        name = 'earR' if side < 0 else 'earL'
        rig.bone(name, 'head', (side * .2, -.36, z + .18))
        parts = round_ear((side * .21, -.36, z + .13), ear, coat(fur), pink, (-6, side * 38, side * 14))
        group(rig, name, parts)
    if scarf:
        band = coat(scarf)
        group(rig, 'body', lathe((0, -.24, .58), [(.2, -.07), (.275, -.04), (.275, .05), (.2, .08)], band, (34, 0, 0)), crown_of([((0, -.46, .5), (-.1, -.62, .28), .1), ((0, -.46, .5), (.09, -.6, .26), .09)], .1, band, .022, 3))
    rig.bone('tailbase', 'body', (0, .54, .44))
    rig.noodle('tail', 'tailbase', [(0, .5, .4), (0, .74, .3), (-.06, .98, .36), (-.12, 1.04, .7), (-.08, .88, 1.0), (.0, .86, 1.24)], [.085, .075, .062, .05, .035, .012], lambda s, under: pink if int(s * 22) % 2 else '#f58a92', blunt=.02)
    return rig


# --- Cold blood ---------------------------------------------------------------------------------

def lizard(skin='#5cb84a', belly='#fff0b0', dark='#2f7f45', iris='#ff9c1c', crest=None, frill=None, tail=None, tail_stain=None, fin=None, stripe=None, spots=None, wide=1.0, claws=BONE, tongue=None, slit=True, patches=()):
    """Lizards, skinks and newts: a broad head, a bent body, legs out to the sides."""
    w = wide
    rig = Beast((0, .1, .4))
    marks = list(patches)
    if stripe:
        marks += [(stripe, (0, 0, .78), (.09, 2, .16), .16), (stripe, (.27, 0, .5), (.05, .5, .05), .2)]
    if spots:
        marks += [(spots, (x, y, z), r, .12) for x, y, z, r in ((.12, .3, .68, .085), (.2, .08, .62, .1), (.06, -.05, .76, .07), (.26, .3, .46, .07), (.16, -.2, .72, .06))]
    top = coat(skin, *marks, (belly, (0, -.2, .2), (.2 * w, .75, .24), .14))
    group(rig, 'body', melt([ball((0, .26, .42), (.25 * w, .32, .22), top), ball((0, -.04, .47), (.27 * w, .32, .25), top), limb((0, -.14, .54), (0, -.42, .74), .22 * w, .18 * w, top)], top, .026, 6))
    tint = lambda s, f: dark if s > .8 else skin
    for side in 'RL':
        rig.leg(f'F{side}', (.2 * w, -.18, .46), (.37 * w, -.1, .34), (.37 * w, -.24, .09), tint, (.11, .11, .09, .075, .07), paws(coat(dark), claws, .095, 3, 1.3))
        rig.leg(f'H{side}', (.2 * w, .3, .42), (.38 * w, .2, .33), (.38 * w, .34, .09), tint, (.13, .13, .1, .075, .07), paws(coat(dark), claws, .095, 3, 1.3))
    z = .92
    rig.bone('head', 'body', (0, -.4, .74))
    face = coat(skin, *([(stripe, (0, -.5, z + .24), (.08, .5, .12), .2)] if stripe else []), *([(spots, (.1, -.45, z + .24), (.07, .07, .07), .12)] if spots else []), (belly, (0, -.86, z - .2), (.4, .5, .13), .12))
    group(rig, 'head', melt([ball((0, -.5, z), (.31, .29, .24), face), limb((.09, -.62, z - .05), (.07, -.92, z - .08), .185, .125, face), limb((-.09, -.62, z - .05), (-.07, -.92, z - .08), .185, .125, face)]
                             + [limb((s * .06, -.76, z + .14), (s * .26, -.6, z + .2), .085, .07, face) for s in (-1, 1)], face, .024, 5), [ball((s * .055, -1.035, z + .0), (.02, .016, .018), mat(INK, .4)) for s in (-1, 1)])
    rig.bone('jaw', 'head', (0, -.56, z - .15))
    chin = coat(belly)
    group(rig, 'jaw', melt([limb((.08, -.56, z - .19), (.06, -.88, z - .19), .14, .1, chin), limb((-.08, -.56, z - .19), (-.06, -.88, z - .19), .14, .1, chin)], chin, .022, 4), box((0, -.74, z - .115), (.24, .4, .04), mat('#b0344a', .5), bevel=.018))
    if tongue:
        group(rig, 'jaw', tube([(0, -.8, z - .1), (0, -1.02, z - .1), (.02, -1.14, z - .16)], .045, mat(tongue, .35), [1, 1, .7]))
    for side in (-1, 1):
        group(rig, 'head', eye((side * .185, -.7, z + .1), .095, side, 34, -6, iris, '#fff6cf', lid=skin, slant=22, droop=.55, slit=slit, brow=dark))
        group(rig, 'head', [spike((side * x, y, z - .13), (side * x, y - .01, z - .215), .026, '#ffffff') for x, y in ((.09, -1.0), (.165, -.88))])
    if crest:
        rig.bone('mane', 'body', (0, 0, .6))
        root, point = crest
        for bone, spots_ in (('head', ((-.62, z + .18, .2, .14), (-.42, z + .2, .28, .16))), ('mane', ((-.26, .82, .3, .14), (-.06, .7, .3, .16), (.14, .64, .26, .16), (.34, .58, .2, .14)))):
            for y, h, tall, back in spots_:
                horn(rig, bone, [(0, y, h - .08), (0, y + back * .2, h + tall * .45), (0, y + back, h + tall)], .085, root, point, .5, (1.05, .95, .6, .05))
    if frill:
        for side in (-1, 1):
            name = 'earR' if side < 0 else 'earL'
            rig.bone(name, 'head', (side * .26, -.42, z))
            for a, long in ((58, .3), (18, .36), (-22, .3)):
                c, s = math.cos(math.radians(a)), math.sin(math.radians(a))
                root = (side * .24, -.44, z + .02 + s * .08)
                end = (side * (.26 + c * long), -.36, z + s * long + .02)
                group(rig, name, limb(root, end, .05, .035, mat(frill, .5)), [ball(tuple(Vector(root).lerp(Vector(end), k)), (.075 * (1.2 - k * .4),) * 3, mat(frill, .5)) for k in (.62, 1.0)])
    rig.bone('tailbase', 'body', (0, .42, .42))
    stain = tail_stain or (lambda s, under: belly if under > .72 else skin)
    shape = tail or [(0, .2, .42), (0, .5, .38), (0, .8, .24), (-.08, 1.02, .34), (-.14, 1.06, .68), (-.06, .92, .96)]
    rig.noodle('tail', 'tailbase', shape, [.21 * w, .2 * w, .15 * w, .11, .07, .02], stain, blunt=.03, rings=44, flat=(lambda s: 1 - .5 * s) if fin else 1.0)
    return rig


class Serpent(Beast):
    """A snake: one long noodle on the ground, rising into a neck that carries the head."""

    def __init__(self, neck):
        super().__init__(neck)
        self.neck = Vector(neck)

    def pose(self, moves):
        moves = dict(moves)
        points = moves['spine']['points']
        body = dict(moves.get('body', {}))
        body['loc'] = tuple(Vector(points[-1]) - self.neck)
        moves['body'] = body
        super().pose(moves)


def coil(t=0.0, turn=0.0, reach=(0, 0, 0), swell=0.0, slide=0.0):
    """The snake's line from tail tip to neck: a loop and a half, then an S that rises."""
    points = [(.2 + .05 * wave(t), .95, .16 + .05 * wave(t, .2)), (-.12, .86, .1), (-.42, .62, .1)]
    for i in range(9):
        a = math.radians(160 + i * 50 + turn)
        r = .47 + .02 * wave(t, i * .2) + slide * math.sin((t + i * .22) * TAU)
        points.append((math.cos(a) * r, .12 + math.sin(a) * r * .86, .13 + .022 * i * (1 + swell)))
    rx, ry, rz = reach
    points += [(-.18 + rx * .15, -.02 + ry * .1, .44 + rz * .15), (-.02 + rx * .35, .14 + ry * .3, .66 + rz * .4), (.0 + rx * .7, .08 + ry * .7, .94 + rz * .8), (0 + rx, -.14 + ry, 1.18 + rz)]
    return points


def serpent(skin='#5fc04a', belly='#ffe98a', band='#2f8a4a', iris='#ff5a2c', horned='#ffc53d', tongue='#e8364a'):
    line = coil()
    rig = Serpent(line[-1])

    def stain(s, under):
        if under > .66:
            return belly
        return band if (s * 15) % 1 < .34 and under < .5 else skin
    rig.noodle('spine', 'stance', line, [.012, .05, .085, .12, .14, .15, .155, .155, .15, .145, .14, .145, .17, .15], stain, up=(0, 0, 1), rings=110, blunt=0, relax=6, rough=.42, flat=lambda s: 1 + .8 * max(0, 1 - ((s - .88) / .1) ** 2))
    x, y, z = line[-1]
    z += .1
    rig.bone('head', 'body', (x, y, z - .06))
    face = coat(skin, (band, (0, y - .05, z + .24), (.13, .3, .12), .14), (belly, (0, y - .4, z - .15), (.42, .5, .11), .12))
    group(rig, 'head', melt([ball((0, y - .06, z), (.27, .28, .22), face), ball((.17, y - .06, z - .06), (.17, .2, .14), face), ball((-.17, y - .06, z - .06), (.17, .2, .14), face), limb((.06, y - .2, z - .02), (.05, y - .5, z - .05), .165, .115, face), limb((-.06, y - .2, z - .02), (-.05, y - .5, z - .05), .165, .115, face)], face, .022, 5),
          [ball((s * .05, y - .615, z + .0), (.018, .014, .02), mat(INK, .4)) for s in (-1, 1)])
    for side in (-1, 1):
        group(rig, 'head', eye((side * .16, y - .3, z + .085), .085, side, 34, -6, iris, '#fff6cf', lid=skin, slant=26, droop=.6, slit=True, brow=band), spike((side * .085, y - .54, z - .1), (side * .085, y - .53, z - .27), .034, '#ffffff'))
        horn(rig, 'head', [(side * .15, y - .12, z + .16), (side * .22, y - .04, z + .28), (side * .24, y + .12, z + .38)], .055, horned, '#fff0a8', .7, (1, .8, .1))
    rig.bone('jaw', 'head', (0, y - .14, z - .13))
    chin = coat(belly)
    group(rig, 'jaw', melt([limb((.07, y - .14, z - .17), (.04, y - .46, z - .17), .12, .085, chin), limb((-.07, y - .14, z - .17), (-.04, y - .46, z - .17), .12, .085, chin)], chin, .02, 4), box((0, y - .32, z - .1), (.2, .36, .04), mat('#b0344a', .5), bevel=.018))
    rig.bone('tongue', 'jaw', (0, y - .46, z - .09))
    group(rig, 'tongue', tube([(0, y - .42, z - .09), (0, y - .66, z - .08), (0, y - .76, z - .12)], .024, mat(tongue, .35)), [tube([(0, y - .74, z - .11), (s * .03, y - .82, z - .13), (s * .07, y - .9, z - .11)], .019, mat(tongue, .35), [1, .9, .3]) for s in (-1, 1)])
    return rig


def turtle(skin='#8fc24f', pale='#fff0b0', dark='#4f8a3c', shell='#b8683a', plate='#e39a4c', rim='#ffcf6a', iris='#e8402c', spike_tone=BONE, moss=None):
    """A snapper: mostly shell, entirely beak."""
    rig = Beast((0, .14, .5))
    under = coat(pale)
    group(rig, 'body', melt([ball((0, .14, .42), (.5, .58, .22), under)], under, .034, 4))
    bone = rig.bone('shell', 'body', (0, .16, .5))
    dome = lambda x, y: .52 + .5 * math.sqrt(max(0, 1 - (x / .62) ** 2 - ((y - .16) / .7) ** 2))
    group(rig, bone, lathe((0, .16, .5), [(0, 0), (.6, 0), (.61, .06), (.56, .24), (.42, .4), (.22, .49), (0, .52)], mat(shell, .5), squash=(1, 1.13)),
          lathe((0, .16, .46), [(.52, -.02), (.66, -.02), (.7, .04), (.67, .11), (.56, .12)], mat(rim, .5), squash=(1, 1.13)))
    for x, y, r in ((0, .16, .21), (0, -.22, .17), (0, .54, .17), (.33, -.04, .17), (-.33, -.04, .17), (.33, .36, .17), (-.33, .36, .17)):
        z = dome(x, y)
        tip = (math.degrees(math.atan2((y - .16) * .75, .52)) * -1, math.degrees(math.atan2(x * .9, .52)), 0)
        plates = lathe((x, y, z - .045), [(r * 1.0, -.03), (r, .035), (r * .78, .085), (0, .1)], mat(plate, .5), tip, segments=6)
        out = Vector((x * 1.0, (y - .16) * .8, .55)).normalized()
        base = Vector((x, y, z)) + out * .02
        group(rig, bone, plates, spike(tuple(base), tuple(base + out * (.2 + r * .35)), .075, spike_tone))
    if moss:
        group(rig, bone, melt([ball((x, y, dome(x, y) - .0), (rr, rr, .07), coat(moss)) for x, y, rr in ((-.18, .36, .13), (-.28, .5, .1), (.16, -.06, .1), (-.44, .2, .1))], coat(moss), .024, 4))
    for side in 'RL':
        rig.leg(f'F{side}', (.36, -.24, .42), (.46, -.24, .27), (.46, -.32, .1), lambda s, f: dark if s > .8 else skin, (.15, .15, .13, .12, .115), paws(coat(dark), spike_tone, .135, 3, 1.2))
        rig.leg(f'H{side}', (.36, .5, .4), (.44, .54, .26), (.44, .5, .1), lambda s, f: dark if s > .8 else skin, (.15, .15, .13, .12, .115), paws(coat(dark), spike_tone, .125, 3, 1.2))
    z = .82
    rig.bone('neck', 'body', (0, -.3, .5))
    rig.bone('head', 'neck', (0, -.56, .7))
    necked = coat(skin, (pale, (0, -.7, .38), (.2, .5, .2), .2))
    group(rig, 'neck', melt([limb((0, -.14, .5), (0, -.58, .72), .2, .19, necked)], necked, .03, 4))
    face = coat(skin, (dark, (0, -.62, z + .33), (.2, .4, .14), .2))
    beak = coat(rim)
    group(rig, 'head', melt([ball((0, -.72, z), (.32, .3, .27), face), ball((.16, -.8, z - .08), (.18, .18, .15), face), ball((-.16, -.8, z - .08), (.18, .18, .15), face)] + [limb((s * .05, -.98, z + .14), (s * .3, -.84, z + .22), .09, .07, face) for s in (-1, 1)], face, .026, 4),
          melt([ball((0, -.93, z - .05), (.27, .2, .13), beak), limb((-.08, -.98, z - .02), (0, -1.12, z - .06), .12, .1, beak), limb((.08, -.98, z - .02), (0, -1.12, z - .06), .12, .1, beak), limb((0, -1.13, z - .09), (0, -1.17, z - .2), .075, .02, beak)], beak, .022, 4),
          [ball((s * .045, -1.205, z - .02), (.018, .016, .02), mat(INK, .4)) for s in (-1, 1)])
    for side in (-1, 1):
        group(rig, 'head', eye((side * .175, -.955, z + .1), .085, side, 28, -6, iris, '#fff6cf', lid=skin, slant=26, droop=.62, brow=dark))
    rig.bone('jaw', 'head', (0, -.76, z - .15))
    group(rig, 'jaw', melt([ball((0, -.86, z - .2), (.24, .23, .095), beak), limb((0, -.98, z - .18), (0, -1.04, z - .13), .06, .02, beak)], beak, .022, 3), box((0, -.84, z - .13), (.24, .26, .04), mat('#b0344a', .5), bevel=.018))
    rig.bone('tailbase', 'body', (0, .72, .42))
    rig.noodle('tail', 'tailbase', [(0, .66, .42), (0, .88, .36), (0, 1.06, .42), (0, 1.18, .58)], [.12, .1, .07, .01], lambda s, under: pale if under > .7 else skin, blunt=0)
    return rig


# --- On the wing --------------------------------------------------------------------------------

_plumes = {}


def plume(at, angle, length, width, colour, tip=None, y=0.0, lean=0):
    """One rounded feather from `at`, pointing `angle` degrees above the +X side."""
    key = (colour, tip)
    if key not in _plumes or _plumes[key].name not in bpy.data.materials:
        _plumes[key] = coat(colour, (tip, (0, 0, 1.05), (2, 2, .4), .05)) if tip else coat(colour)
    obj = lathe((0, 0, 0), [(0, 0), (.24, .02), (.36, .15), (.44, .32), (.49, .5), (.5, .64), (.48, .76), (.42, .86), (.32, .935), (.18, .985), (0, 1)], _plumes[key], segments=24, smooth=0)
    obj.scale = (width, .055, length)
    obj.location = (at[0], at[1] + y, at[2])
    obj.rotation_euler = (math.radians(lean), math.radians(90 - angle), 0)
    return obj


def feathered_wing(rig, side, at, colours, span=1.0, tips=None, long=1.0, slim=1.0):
    """Two bones a wing: the arm with its coverts, and the hand with the long feathers."""
    main, light = colours
    name = 'wingR' if side < 0 else 'wingL'
    x, y, z = at
    wrist = (side * (abs(x) + .4 * span), y, z + .1 * span)
    root = (side * abs(x), y, z)
    rig.bone(name, 'body', root)
    rig.bone(name + '.tip', name, wrist)
    mirror = lambda a: a if side > 0 else 180 - a
    skin = coat(light)
    group(rig, name, melt([limb((side * (abs(x) - .1), y, z - .02), wrist, .125 * span, .1 * span, skin)], skin, .024, 4))
    for i in range(4):
        k = i / 3
        spot = (root[0] + (wrist[0] - root[0]) * k, y, root[2] + (wrist[2] - root[2]) * k)
        group(rig, name, plume(spot, mirror(-68 + 22 * k), (.44 + .1 * k) * span, .2 * span, main, tips, .03 + .012 * i), plume(spot, mirror(-66 + 22 * k), (.26 + .05 * k) * span, .18 * span, light, None, -.045 + .01 * i))
    for i, (angle, length) in enumerate(((-52, .56), (-33, .66), (-14, .76), (4, .8), (20, .72))):
        group(rig, name + '.tip', plume(wrist, mirror(angle), length * span * long, .2 * span * slim, main, tips, .035 - .014 * i))
    for i, (angle, length) in enumerate(((-40, .34), (-16, .38), (8, .36))):
        group(rig, name + '.tip', plume(wrist, mirror(angle), length * span, .19 * span, light, None, -.05 - .008 * i))


def talons(rig, colour, z, spread=.13, size=1.0, claws=INK, web=False):
    for name, side in (('footR', -1), ('footL', 1)):
        s = size
        rig.bone(name, 'body', (side * spread, .02, z))
        ankle = Vector((side * spread, -.05, z - .13 * s))
        group(rig, name, limb((side * spread, .02, z + .05), tuple(ankle), .05 * s, .035 * s, mat(colour, .5)))
        if web:
            group(rig, name, melt([limb(tuple(ankle), tuple(ankle + Vector((dx, -.2, -.05)) * s), .05 * s, .045 * s, mat(colour, .5)) for dx in (-.11, -.05, 0, .05, .11)], mat(colour, .5), .018, 4))
            continue
        for dx, dy, dz in ((-.08, -.13, -.05), (0, -.16, -.04), (.08, -.13, -.05), (0, .09, -.06)):
            toe = ankle + Vector((dx, dy, dz)) * s
            group(rig, name, limb(tuple(ankle), tuple(toe), .036 * s, .03 * s, mat(colour, .5)), limb(tuple(toe), tuple(toe + Vector((dx * .25, dy * .35, -.075)) * s), .026 * s, .006, mat(claws, .4)))


def bird(main='#4a5a86', light='#7d92c4', belly='#c9d6f2', beak='#ffb02e', iris='#ff6a2c', tips=None, crest=None, disc=None, mask=None, hook=.1, beak_long=.3, beak_deep=.12, head=1.0, body=1.0, feet='#ff9c3a',
         tail=4, tufts=None, span=.88, long=1.0, slim=1.0, claw=.95, web=False, dark=None, bib=None, white='#fff6dc', big_eyes=.095, slant=24, droop=.58, patches=(), face=(), extra=None, rim=True):
    """Birds of every temper, always on the wing."""
    rig = Beast((0, 0, .95))
    dark = dark or main
    b, h = body, head
    top = coat(main, (belly, (0, -.32, .82), (.23 * b, .3, .34), .13), *patches)
    z = 1.38 + .05 * h
    group(rig, 'body', melt([ball((0, .02, .88), (.33 * b, .35, .37), top, (14, 0, 0)), limb((0, -.02, 1.05), (0, -.08, 1.3), .27 * b, .24 * h, top), limb((0, .22, .72), (0, .46, .56), .2, .1, top)] + [limb((x, -.24, .95 - abs(x) * .3), (x * 1.3, -.43, .8 - abs(x) * .4), .1, .03, top) for x in (-.14, 0, .14)], top, .028, 5))
    if bib:
        group(rig, 'body', crown_of([((x * .6, -.2, 1.16), (x * 1.25, -.4 + abs(x) * .5, .9 + abs(x) * .3), .12) for x in (-.3, -.16, 0, .16, .3)], .12, coat(bib), .024, 3))
    rig.bone('tail', 'body', (0, .4, .62))
    for i in range(tail):
        a = (i - (tail - 1) / 2) * 17
        feather = plume((0, 0, 0), 90 + a, .6, .2, main, tips)
        group(rig, 'tail', moved([feather], (0, .34, .66 - .006 * abs(a)), (-122, 0, 0)))
    for side in (-1, 1):
        feathered_wing(rig, side, (side * .24 * b, .06, 1.08), (main, light), span, tips, long, slim)
    talons(rig, feet, .6, size=claw, claws=INK if not web else feet, web=web)

    rig.bone('head', 'body', (0, -.04, 1.24))
    front = -.1 - .3 * h
    face_coat = coat(main, *([(belly, (.13, -.42, z - .1), (.15 * h, .3, .13 * h), .14)] if disc is None and mask is None else []), *face)
    skull = [ball((0, -.1, z), (.33 * h, .32 * h, .31 * h), face_coat)]
    if crest:
        skull += [limb((x, -.12 + dy, z + .22 * h), (x * 1.5, -.02 + dy + back, z + tall * h), .1, .015, face_coat) for x, dy, back, tall in crest]
    group(rig, 'head', melt(skull, face_coat, .024, 3))
    if disc:
        for side in (-1, 1):
            group(rig, 'head', ball((side * .14 * h, front + .07, z + .02), (.205 * h, .1, .225 * h), mat(disc, .7), (0, 0, side * 22)))
    if mask:
        bone_mask = coat(mask, (INK, (.155 * h, front, z + .055), (big_eyes * 1.5, .3, big_eyes * 1.5), .08), (INK, (.05, front - .16, z - .015), (.022, .1, .03), .15))
        group(rig, 'head', melt([ball((0, -.17, z + .03), (.325 * h, .3 * h, .27 * h), bone_mask), limb((0, front, z - .02), (0, front - .14, z - .05), .16, .12, bone_mask)], bone_mask, .024, 3))
    for side in (-1, 1):
        group(rig, 'head', eye((side * .155 * h, front + (.0 if disc else .035) - (.03 if mask else 0), z + .055), big_eyes, side, 27, -4, iris, white, lid=mask or main, slant=slant, droop=droop, brow=None if mask else dark, rim=rim))
        if tufts:
            group(rig, 'head', crown_of([((side * .15 * h, -.2, z + .2 * h), (side * .4 * h, -.12, z + .46 * h), .11), ((side * .19 * h, -.14, z + .16 * h), (side * .44 * h, -.04, z + .3 * h), .1)], .1, coat(tufts), .022, 4))
    bill = coat(beak)
    tip = front - beak_long
    group(rig, 'head', melt([limb((0, front + .04, z - .05), (0, tip + .06, z - .07 - hook * .2), beak_deep, beak_deep * .55, bill), limb((0, tip + .07, z - .07 - hook * .2), (0, tip, z - .1 - hook), beak_deep * .56, .014, bill)], bill, .018, 3))
    rig.bone('jaw', 'head', (0, front, z - .12))
    group(rig, 'jaw', spike((0, front + .03, z - .125), (0, tip + .1, z - .135 - hook * .3), beak_deep * .68, coat(beak, (INK, (0, 0, 0), .01))))
    if extra:
        extra(rig, z, front)
    return rig


def bat(fur='#8a5fd0', pale='#d9c2ff', membrane='#ff7fa8', dark='#4b2f86', iris='#ffcf2e', inner='#ff9fb8', fang=.2):
    """All ears, wings and two very long needles."""
    rig = Beast((0, 0, .95))
    z = 1.1
    top = coat(fur, (pale, (0, -.3, .74), (.24, .34, .26), .14))
    group(rig, 'body', melt([ball((0, .04, .82), (.27, .26, .3), top)] + [limb((x, -.12, .84), (x * 1.3, -.32, .62 - abs(x) * .2), .11, .02, top) for x in (-.13, 0, .13)], top, .026, 4))
    rig.bone('head', 'body', (0, -.02, 1.02))
    face = coat(fur, (pale, (.12, -.36, z - .12), (.17, .24, .13), .14))
    group(rig, 'head', melt([ball((0, -.06, z + .02), (.34, .31, .3), face), ball((.12, -.28, z - .08), (.13, .13, .1), face), ball((-.12, -.28, z - .08), (.13, .13, .1), face)] + [limb((s * .24, -.06, z - .08), (s * .46, .0, z - .16), .11, .02, face) for s in (-1, 1)] + [limb((x, -.14, z + .24), (x * 2, -.18, z + .44), .08, .015, face) for x in (-.05, .06)], face, .024, 4),
          melt([ball((0, -.4, z - .015), (.075, .05, .05), coat(inner)), ball((.035, -.4, z + .035), (.03, .03, .035), coat(inner)), ball((-.035, -.4, z + .035), (.03, .03, .035), coat(inner))], coat(inner), .014, 2))
    for side in (-1, 1):
        group(rig, 'head', eye((side * .16, -.315, z + .09), .098, side, 28, -4, iris, '#fff6dc', lid=fur, slant=24, droop=.56, brow=dark), spike((side * .085, -.375, z - .12), (side * .09, -.38, z - .12 - fang), .036, '#ffffff'))
        name = 'earR' if side < 0 else 'earL'
        rig.bone(name, 'head', (side * .2, -.04, z + .2))
        group(rig, name, cone_ear((side * .19, -.04, z + .16), .56, .2, coat(fur, (dark, (0, 0, .62), (1, 1, .2), .1)), inner, (-4, side * 28, side * 14)))
    rig.bone('jaw', 'head', (0, -.24, z - .17))
    group(rig, 'jaw', melt([ball((0, -.28, z - .2), (.13, .13, .06), coat(pale))], coat(pale), .02, 2), box((0, -.3, z - .16), (.16, .16, .03), mat('#a8344a', .5), bevel=.012))
    for side in (-1, 1):
        name = 'wingR' if side < 0 else 'wingL'
        root, wrist = (side * .22, .08, .98), (side * .64, .08, 1.3)
        rig.bone(name, 'body', root)
        rig.bone(name + '.tip', name, wrist)
        web = mat(membrane, .6)
        m = lambda pts: [(side * x, zz) for x, zz in pts]

        def scallop(a, b, sag, n=6):
            """Points along the hem from a to b, pulled up towards the middle."""
            return [(a[0] + (b[0] - a[0]) * k / n + sag[0] * math.sin(k / n * math.pi), a[1] + (b[1] - a[1]) * k / n + sag[1] * math.sin(k / n * math.pi)) for k in range(1, n + 1)]
        inner_web = [(.18, 1.0), (.64, 1.3), (.72, .56)] + scallop((.72, .56), (.44, .6), (0, .1)) + scallop((.44, .6), (.16, .66), (0, .09))
        outer_web = [(.62, 1.3), (1.26, 1.36)] + scallop((1.26, 1.36), (1.1, .82), (-.13, .04)) + scallop((1.1, .82), (.72, .56), (-.06, .13))
        group(rig, name, slab((0, .09, 0), m(inner_web), .035, web, bevel=.012), limb(root, wrist, .07, .055, mat(dark, .6)), limb(wrist, (side * .72, .07, .57), .034, .016, mat(dark, .6)), limb((side * .3, .07, 1.04), (side * .44, .07, .61), .03, .014, mat(dark, .6)))
        group(rig, name + '.tip', slab((0, .09, 0), m(outer_web), .035, web, bevel=.012), ball(wrist, .065, mat(dark, .6)), limb(wrist, (side * 1.26, .07, 1.36), .045, .018, mat(dark, .6)), limb(wrist, (side * 1.1, .07, .83), .036, .015, mat(dark, .6)),
              spike((side * .64, .06, 1.33), (side * .6, .0, 1.47), .035, BONE))
    talons(rig, dark, .56, .1, .7, BONE)
    return rig


def griffin(feather='#3d8ff0', white='#ffffff', deep='#1f52b8', fur='#f2b14e', tawny='#c97f2c', gold='#ffc227', iris='#ff8a1e', band='#e5483c'):
    """An eagle to the shoulders, a lion behind them, and a golden bell nobody dares to ring."""
    rig = Beast((0, .1, .9))
    top = coat(fur, (tawny, (0, .4, 1.3), (.2, .7, .22), .3), ('#fff0cf', (0, .2, .42), (.26, .7, .2), .2), (feather, (0, -.5, 1.12), (.9, .52, .95), .05), (white, (0, -.86, 1.0), (.3, .5, .46), .1))
    lumps = [ball((0, -.3, 1.0), (.43, .44, .48), top), ball((0, .14, .88), (.35, .46, .35), top), ball((0, .54, .86), (.35, .34, .36), top), limb((0, -.38, 1.15), (0, -.56, 1.62), .34, .25, top)]
    lumps += [ball((s * x, y, h), size, top) for s in (-1, 1) for x, y, h, size in ((.26, -.32, .9, (.2, .25, .32)), (.24, .54, .72, (.18, .28, .32)))]
    group(rig, 'body', melt(lumps, top, .034, 6))
    # Feathers lap over the fur where eagle turns into lion, and over the chest in white.
    lap = []
    for a in range(-60, 241, 25):
        c, s = math.cos(math.radians(a)), math.sin(math.radians(a))
        lap.append(((c * .3, -.16, 1.02 + s * .32), (c * .47, .2 + .07 * s, 1.0 + s * .44), .13))
    group(rig, 'body', crown_of(lap, .13, coat(feather), .03, 3))
    group(rig, 'body', crown_of([((x * .7, -.6, h + .16), (x * 1.2, -.83 + abs(x) * .75, h - .17), .13) for h, xs in ((1.22, (-.26, -.09, .09, .26)), (1.02, (-.34, -.17, 0, .17, .34)), (.84, (-.22, 0, .22))) for x in xs], .13, coat(white), .026, 3))

    def claw(ankle, side):
        toes = []
        for dx, dy in ((-.13, -.2), (0, -.27), (.13, -.2), (0, .17)):
            knuckle, tip = Vector((ankle.x + dx * .6, ankle.y + dy * .6, .1)), Vector((ankle.x + dx, ankle.y + dy, .06))
            toes += [limb((ankle.x, ankle.y, .13), knuckle, .085, .075, mat(gold, .4)), limb(knuckle, tip, .075, .06, mat(gold, .4)), limb(tip, tip + Vector((dx * .25, dy * .4, -.035)), .05, .01, mat(INK, .35))]
        return toes
    for side in 'RL':
        rig.leg(f'F{side}', (.3, -.34, .9), (.32, -.24, .5), (.33, -.38, .15), lambda s, f: gold if s > .6 else feather, (.2, .2, .15, .085, .085), claw)
        rig.leg(f'H{side}', (.26, .54, .76), (.3, .68, .4), (.3, .54, .14), fur, (.2, .2, .135, .12, .12), paws(coat(fur), BONE, .155, 3, 1.25))
        x = .33 if side == 'L' else -.33
        group(rig, f'F{side}', crown_of([((x + math.cos(a) * .08, -.27 + math.sin(a) * .08, .64), (x + math.cos(a) * .2, -.27 + math.sin(a) * .2, .4), .09) for a in [k / 7 * TAU for k in range(7)]], .09, coat(feather), .024, 3))
        feathered_wing(rig, 1 if side == 'L' else -1, (.3, -.08, 1.3), (feather, white), 1.42, deep, long=1.12)

    z = 1.88
    rig.bone('head', 'body', (0, -.54, 1.58))
    face = coat(white, (feather, (0, -.42, z + .1), (.7, .2, .7), .14))
    skull = [ball((0, -.62, z), (.34, .33, .31), face)] + [limb((s * .2, -.56, z - .08), (s * .44, -.38, z - .24), .13, .02, face) for s in (-1, 1)] + [limb((s * .1, -.56, z - .16), (s * .22, -.42, z - .42), .13, .02, face) for s in (-1, 1)]
    group(rig, 'head', melt(skull, face, .026, 4), crown_of([((x, -.56 + abs(x) * .4, z + .2), (x * 2.3, -.16 + abs(x) * .6, z + tall), .12) for x, tall in ((0, .66), (-.1, .56), (.1, .56), (-.18, .4), (.18, .4))], .12, coat(feather, (deep, (0, -.16, z + .75), (.6, .4, .3), .1)), .026, 3))
    bill = mat(gold, .3)
    group(rig, 'head', melt([limb((0, -.88, z - .03), (0, -1.14, z - .05), .165, .12, bill), limb((0, -1.12, z - .04), (0, -1.27, z - .16), .118, .07, bill), limb((0, -1.26, z - .15), (0, -1.27, z - .31), .072, .015, bill)], bill, .02, 4),
          [ball((s * .095, -1.1, z + .015), (.022, .035, .02), mat(INK, .4)) for s in (-1, 1)])
    for side in (-1, 1):
        group(rig, 'head', eye((side * .175, -.885, z + .07), .095, side, 28, -5, iris, '#fff3c4', lid=white, slant=26, droop=.6, brow=deep))
        name = 'earR' if side < 0 else 'earL'
        rig.bone(name, 'head', (side * .24, -.52, z + .2))
        group(rig, name, cone_ear((side * .24, -.52, z + .16), .44, .12, coat(feather), white, (-20, side * 34, side * 12)))
    rig.bone('jaw', 'head', (0, -.82, z - .14))
    group(rig, 'jaw', melt([limb((0, -.84, z - .17), (0, -1.12, z - .19), .11, .06, bill)], bill, .02, 3), box((0, -.98, z - .115), (.13, .26, .03), mat('#b0344a', .5), bevel=.012))

    # The collar and its bell.
    rig.bone('bell', 'body', (0, -.8, 1.36))
    group(rig, 'body', lathe((0, -.5, 1.42), [(.27, -.06), (.315, -.045), (.315, .045), (.27, .06)], mat(band, .5), (20, 0, 0)))
    shine = mat(gold, .2, .45)
    group(rig, 'bell', lathe((0, -.86, 1.1), [(0, .01), (.13, 0), (.15, .03), (.115, .09), (.1, .18), (.05, .235), (0, .24)], shine), ball((0, -.86, 1.09), .045, mat(INK, .4)), ball((0, -.85, 1.36), .045, shine))
    rig.bone('tailbase', 'body', (0, .82, .95))
    rig.noodle('tail', 'tailbase', [(0, .78, .96), (0, 1.06, .92), (0, 1.34, .96), (0, 1.5, 1.2), (0, 1.46, 1.5), (0, 1.5, 1.8)], [.085, .075, .068, .062, .06, .15, .13, .01], lambda s, under: feather if s > .7 else fur, blunt=0, rings=44)
    return rig


def griffin_moves():
    """The brute's gait under half-open wings; the attack rears up with them spread wide, then pounces."""
    stand, walk, pounce = prowl(ear=5), trot(heavy=True, stride=.2, lift=.16), bite(reach=.2, crouch=.08, gape=30, rear=20, paw=.4)
    super_pounce = bite(reach=.20, crouch=.12, gape=44, rear=26, paw=.50, wag=22)

    def idle(t):
        up = wave(t, -.08)
        return {**stand(t), **_wings(34 + 7 * up, -8 + 7 * wave(t, -.22), 26), 'bell': {'rot': (3 * wave(t, .2), 0, 5 * wave(t))}}

    def march(t):
        up = wave(t * 2, -.1)
        return {**walk(t), **_wings(32 + 6 * up, -8 + 7 * wave(t * 2, -.25), 30), 'bell': {'rot': (8 * wave(t * 2, .2), 0, 7 * wave(t))}}

    def attack(t):
        up = keys(t, (.28, 18), (.45, 14), (.6, -34), (.8, -6))
        return {**pounce(t), **_wings(30.6 + up, -14.9 + keys(t, (.28, 14), (.45, 12), (.6, -16)), 26 + keys(t, (.28, -6), (.45, -12), (.6, 10))), 'bell': {'rot': (keys(t, (.28, 16), (.45, -34), (.6, 24), (.8, -8)), 0, 0)}}

    def skill(t):
        up = keys(t, (.28, 21), (.44, 16), (.6, -40), (.82, -10))
        return {**super_pounce(t), **_wings(30.6 + up, -14.9 + keys(t, (.28, 15), (.44, 12), (.6, -20)), 26 + keys(t, (.28, -10), (.44, -14), (.6, 14))), 'bell': {'rot': (keys(t, (.28, 24), (.44, -46), (.6, 36), (.8, -12)), 0, 0)}}
    return {'idle': idle, 'walk': march, 'attack': attack, 'skill': skill}


# --- Moves for wings, bellies and hops ----------------------------------------------------------

def _wings(up, tip, sweep=8):
    return {'wingR': {'rot': (0, up, -sweep)}, 'wingL': {'rot': (0, -up, sweep)}, 'wingR.tip': {'rot': (0, tip, 0)}, 'wingL.tip': {'rot': (0, -tip, 0)}}


def hover(high=36, low=-26, bob=.05, beats=1, sweep=6):
    """Wings up at the start: that is also the resting picture."""
    middle, wide = (high + low) / 2, (high - low) / 2

    def idle(t):
        beat = math.cos(t * beats * TAU)
        late = math.cos((t * beats - .16) * TAU)
        return {
            **_wings(middle + wide * beat, -4 + 20 * late, sweep),
            'body': {'loc': (0, 0, -bob * math.cos((t * beats - .1) * TAU)), 'rot': (1.5 * wave(t), 0, 0)}, 'head': {'rot': (-2 * wave(t, -.1), 2 * wave(t, .1), 2.5 * wave(t))},
            'tail': {'rot': (6 * wave(t * beats, .1), 0, 0)}, 'footR': {'rot': (8 * wave(t, .1), 0, 0)}, 'footL': {'rot': (8 * wave(t, .3), 0, 0)}, 'jaw': {'rot': (3 + 3 * wave(t), 0, 0)},
            'earR': {'rot': (5 * wave(t, .3), 0, 6 * wave(t * 2))}, 'earL': {'rot': (5 * wave(t, .1), 0, 5 * wave(t * 2, .3))},
        }
    return idle


def fly(high=52, low=-34, bob=.07, lean=20, sweep=16):
    """Flying ahead: leaning in, feet tucked, longer strokes."""
    middle, wide = (high + low) / 2, (high - low) / 2

    def walk(t):
        beat, late = math.cos(t * TAU), math.cos((t - .17) * TAU)
        return {
            **_wings(middle + wide * beat, 4 + 30 * late, sweep),
            'body': {'loc': (0, .03, -bob * math.cos((t - .1) * TAU)), 'rot': (lean + 3 * late, 0, 0)}, 'head': {'rot': (-lean * .8 - 3 * late, 0, 0)},
            'tail': {'rot': (8 * late, 0, 0)}, 'footR': {'rot': (48 + 5 * late, 0, 0)}, 'footL': {'rot': (42 + 5 * late, 0, 0)}, 'jaw': {'rot': (4, 0, 0)},
            'earR': {'rot': (-20 + 6 * late, 0, 0)}, 'earL': {'rot': (-20 + 6 * late, 0, 0)},
        }
    return walk


def swoop(reach=.3, rise=.14, high=36, claws=0, gape=26):
    """Rears back with wings high, dives in beak or claws first, and flutters home. Starts and ends as `hover` starts."""
    def attack(t):
        up = high + keys(t, (.28, 8), (.46, -high - 22), (.6, -high + 6), (.8, -10))
        go = keys(t, (.28, -reach * .45), (.5, reach), (.62, reach * .85))
        lean = keys(t, (.28, -22), (.5, 34 - claws * .7), (.64, 22 - claws * .4))
        return {
            **_wings(up, 6.7 * (up / high) if up > 0 else up * .4, 6 + keys(t, (.28, -10), (.5, 26))),
            'body': {'loc': (0, -go, -.05 + keys(t, (.28, rise * .7), (.5, -rise * 1.1), (.64, -rise * .7))), 'rot': (lean, 0, 0)}, 'head': {'rot': (keys(t, (.28, 6), (.5, -8 + claws * .3), (.62, 10)), 0, 0)},
            'jaw': {'rot': (3 + keys(t, (.28, 4), (.43, gape), (.57, -3)), 0, 0)}, 'tail': {'rot': (keys(t, (.28, -20), (.5, 26)), 0, 0)},
            'footR': {'rot': (keys(t, (.28, 24), (.5, -claws)), 0, 0)}, 'footL': {'rot': (keys(t, (.28, 24), (.5, -claws)), 0, 0)},
            'earR': {'rot': (keys(t, (.28, 10), (.5, -30)), 0, 0)}, 'earL': {'rot': (keys(t, (.28, 10), (.5, -30)), 0, 0)},
        }
    return attack


def skill_swoop(reach=.30, rise=.13, high=36, claws=0, gape=42):
    """Coils back with wings swept wide, then plunges steeply beak or talons first."""
    def skill(t):
        up = high + keys(t, (.28, 8), (.46, -high - 34), (.62, -high + 4), (.82, -12))
        go = keys(t, (.28, -reach * .45), (.5, reach), (.64, reach * .85))
        lean = keys(t, (.28, -32), (.5, 44 - claws * .72), (.66, 28 - claws * .4))
        return {
            **_wings(up, 6.7 * (up / high) if up > 0 else up * .45, 6 + keys(t, (.28, -18), (.5, 34))),
            'body': {'loc': (0, -go, -.05 + keys(t, (.28, rise * .42), (.5, -rise * 1.15), (.66, -rise * .75))), 'rot': (lean, 0, 0)}, 'head': {'rot': (keys(t, (.28, 10), (.5, -12 + claws * .35), (.64, 14)), 0, 0)},
            'jaw': {'rot': (3 + keys(t, (.28, 8), (.43, gape), (.57, -3)), 0, 0)}, 'tail': {'rot': (keys(t, (.28, -28), (.5, 34)), 0, 0)},
            'footR': {'rot': (keys(t, (.28, 32), (.5, -max(claws, 34))), 0, 0)}, 'footL': {'rot': (keys(t, (.28, 32), (.5, -max(claws, 34))), 0, 0)},
            'earR': {'rot': (keys(t, (.28, 16), (.5, -36)), 0, 0)}, 'earL': {'rot': (keys(t, (.28, 16), (.5, -36)), 0, 0)},
        }
    return skill


def hop(reach=.2, high=.3):
    """A hare's bound: gather, spring off both hind legs, land on the front."""
    def walk(t):
        air = max(0, math.sin((t - .15) / .6 * math.pi)) if .15 < t < .75 else 0
        nose = 15 * math.sin((t - .1) * TAU)
        front, back = math.cos((t - .5) * TAU), math.cos((t - .66) * TAU)
        return {
            'body': {'loc': (0, 0, high * air - .07 * (1 - air) * (.5 + .5 * math.cos(t * TAU))), 'rot': (-nose, 0, 0)}, 'head': {'rot': (nose * .6, 0, 0)},
            'FR': {'foot': (reach * front, high * .95 * air)}, 'FL': {'foot': (reach * math.cos((t - .56) * TAU), high * .9 * air)},
            'HR': {'foot': (reach * back, high * .85 * max(0, math.sin((t - .24) / .6 * math.pi)) if .24 < t < .84 else 0), 'roll': 40 * air}, 'HL': {'foot': (reach * back, high * .85 * max(0, math.sin((t - .24) / .6 * math.pi)) if .24 < t < .84 else 0), 'roll': 40 * air},
            'earR': {'rot': (-28 * air + 14 * wave(t, .1), 0, 0)}, 'earL': {'rot': (-24 * air + 14 * wave(t, .1), 0, 0)}, 'jaw': {'rot': (3, 0, 0)},
        }
    return walk


def gore(reach=.3, toss=26, paw=.12):
    """Drops the horns, paws the ground, charges and throws the head up."""
    def attack(t):
        go = keys(t, (.3, -reach * .5), (.5, reach), (.66, reach * .85))
        fore = keys(t, (.3, 0), (.46, 1), (.62, .9), (.85, .15))
        return {
            'body': {'loc': (0, -go, keys(t, (.3, -.08), (.46, .02), (.6, .07), (.8, 0)) - .0), 'rot': (keys(t, (.3, 8), (.46, 7), (.6, -9)), 0, 0)},
            'head': {'rot': (keys(t, (.3, 22), (.46, 26), (.6, -toss), (.8, -toss * .3)), keys(t, (.46, 0), (.6, 5)), 0)},
            'FR': {'foot': (keys(t, (.16, .08), (.3, -.16), (.46, reach + .04), (.7, reach * .7)), paw * keys(t, (.16, 1), (.3, 0), (.4, 1), (.5, 0)))}, 'FL': {'foot': (fore * reach, paw * keys(t, (.3, 0), (.42, 1), (.5, 0)))},
            'HR': {'foot': (keys(t, (.5, reach * .5), (.66, reach * .5)), paw * keys(t, (.4, 0), (.46, .8), (.54, 0))), 'roll': 14 * fore}, 'HL': {'foot': (keys(t, (.56, reach * .4), (.7, reach * .3)), 0), 'roll': 20 * fore},
            'jaw': {'rot': (keys(t, (.3, 4), (.5, 18), (.7, 8)), 0, 0)}, 'earR': {'rot': (keys(t, (.3, -20), (.6, 20)), 0, 0)}, 'earL': {'rot': (keys(t, (.3, -20), (.6, 20)), 0, 0)},
            'tail': {'pitch': keys(t, (.3, 40), (.6, 70)), 'yaw': keys(t, (.3, 14), (.6, -14))},
        }
    return attack


def slither():
    def idle(t):
        return {'spine': {'points': coil(t, 0, (.025 * wave(t), .015 * wave(t, .25), .025 * wave(t, .1)))}, 'head': {'rot': (3 * wave(t, -.1), 2 * wave(t, .2), 5 * wave(t))}, 'jaw': {'rot': (4, 0, 0)},
                'tongue': {'scale': (1, max(.05, .55 + .5 * math.sin(t * 2 * TAU)), 1), 'rot': (6 * wave(t * 4), 0, 0)}}

    def walk(t):
        return {'spine': {'points': coil(t, 0, (.12 * wave(t), -.1 + .04 * wave(t * 2), -.12 + .03 * wave(t * 2, .2)), 0, .055)}, 'head': {'rot': (4, 3 * wave(t), -8 * wave(t))}, 'jaw': {'rot': (4, 0, 0)}, 'tongue': {'scale': (1, max(.05, .5 + .6 * wave(t * 2)), 1)}}

    def attack(t):
        go = keys(t, (.3, -.26), (.48, .52), (.6, .46), (.8, .08))
        return {'spine': {'points': coil(0, 0, (0, -go, keys(t, (.3, .16), (.48, -.2), (.6, -.22), (.8, 0))), .15 * keys(t, (.3, 1), (.5, 0)))},
                'head': {'rot': (keys(t, (.3, -14), (.44, -16), (.58, 12), (.8, 2)), 0, 0)}, 'jaw': {'rot': (4 + keys(t, (.3, 16), (.44, 52), (.58, -2)), 0, 0)}, 'tongue': {'scale': (1, max(.05, .55 + keys(t, (.3, -.5), (.6, -.5))), 1)}}

    def skill(t):
        go = keys(t, (.28, -.28), (.48, .54), (.62, .48), (.82, .08))
        return {'spine': {'points': coil(0, 0, (0, -go, keys(t, (.28, .14), (.48, -.24), (.62, -.26), (.82, 0))), .22 * keys(t, (.28, 1), (.5, 0)))},
                'head': {'rot': (keys(t, (.28, -24), (.44, -22), (.58, 18), (.82, 4)), 0, 0)}, 'jaw': {'rot': (4 + keys(t, (.28, 28), (.44, 64), (.58, -2)), 0, 0)}, 'tongue': {'scale': (1, max(.05, .55 + keys(t, (.28, -.5), (.6, -.5))), 1)}}
    return {'idle': idle, 'walk': walk, 'attack': attack, 'skill': skill}


def snap(reach=.2, gape=40):
    """A turtle's strike: draws the head in, then shoots it out."""
    def attack(t):
        out = keys(t, (.3, -.8), (.46, 1), (.58, .9), (.8, .1))
        return {
            'body': {'loc': (0, -reach * .5 * out, keys(t, (.3, -.07), (.46, .05), (.6, 0))), 'rot': (keys(t, (.3, 3), (.46, -8), (.6, 2)), 0, 0)}, 'shell': {'rot': (keys(t, (.3, 5), (.46, -4)), 0, 0)},
            'neck': {'loc': (0, -reach * out, .03 * out)}, 'head': {'rot': (keys(t, (.3, 10), (.43, -16), (.57, 14), (.8, 2)), 0, 0)}, 'jaw': {'rot': (keys(t, (.3, 6), (.43, gape), (.57, -2)), 0, 0)},
            'FR': {'foot': (keys(t, (.46, .1), (.6, .1)), .08 * keys(t, (.3, 0), (.4, 1), (.5, 0)))}, 'FL': {'foot': (keys(t, (.46, .08), (.6, .08)), 0)}, 'HR': {'foot': (0, 0)}, 'HL': {'foot': (0, 0)}, 'tail': {'pitch': keys(t, (.3, 20), (.5, -10)), 'yaw': keys(t, (.3, 16), (.5, -16))},
        }
    return attack

