"""Slimes, toads, bugs, plants, ghosts and golems: everything that is not on two human legs.

Critter is a Rig with four extras a soft monster needs: a slant for wobbling
bodies, tentacles that wave, a lunge towards the viewer's right, and an extra turn.
Faces are projected onto the body, so mouths and spots always follow its curve.
"""
from mathutils.bvhtree import BVHTree
from gear import *
from kit import _object, _turned

STAND_TURN = 28  # render.py turns every figure this far.
INK, MOUTH, TONGUE, IVORY = '#2b2140', '#6b1535', '#ff7d92', '#fffbea'


class Critter(Rig):
    def __init__(self, yaw=0, shift=0, rise=0):
        super().__init__()
        self.yaw, self.shift, self.rise, self.vines = yaw, shift, rise, {}

    def vine(self, name, bone, points, radius, material, taper=None):
        """A tube that can wave: pose it with {'~name': {'sway': (x, y, z), 'phase': turns, 'curl': turns along it}}."""
        obj = tube(points, radius, material, taper)
        self.attach(obj, bone)
        self.vines[name] = (obj, [Vector(p) for p in points])
        return obj

    def pose(self, moves):
        """Besides bones: '>' lunges to the viewer's right, 'slant' on a bone leans it with its foot staying flat."""
        moves = dict(moves)
        root = dict(moves.get('root', {}))
        turn, reach = math.radians(STAND_TURN), moves.get('>', 0) + self.shift
        at, rot = root.get('loc', (0, 0, 0)), root.get('rot', (0, 0, 0))
        root['loc'] = (at[0] + reach * math.cos(turn), at[1] - reach * math.sin(turn), at[2] + self.rise)
        root['rot'] = (rot[0], rot[1], rot[2] + self.yaw)
        moves['root'] = root
        super().pose(moves)
        for name, empty in self.bones.items():
            slant = moves.get(name, {}).get('slant', (0, 0))
            shear = Matrix.Identity(4)
            shear[0][2], shear[1][2] = slant
            empty.matrix_parent_inverse = shear
        for name, (obj, rest) in self.vines.items():
            move = moves.get('~' + name, moves.get('~', {}))
            sway, phase, curl = Vector(move.get('sway', (0, 0, 0))), move.get('phase', 0), move.get('curl', .5)
            lift = Vector(move.get('pull', (0, 0, 0)))
            for index, point in enumerate(rest):
                along = index / (len(rest) - 1)
                spot = point + sway * (along ** 1.2) * math.sin((phase - along * curl) * TAU) + lift * along ** 1.4
                obj.data.splines[0].points[index].co = (*spot, 1)


# --- Paint -----------------------------------------------------------------------------------

def _node(material, kind, **values):
    node = material.node_tree.nodes.new(kind)
    for key, value in values.items():
        setattr(node, key, value)
    return node


_paints = {}


def fade(low, high, z0=0.0, z1=1.0, rough=.5, glow=0.0, rim=.35, alpha=1.0, deep=.55, metal=0.0, spec=.5):
    """Two colours, one at height z0 and one at z1 of the part itself, with soft dark folds and a bright rim."""
    key = (low, high, z0, z1, rough, glow, rim, alpha, deep, metal, spec)
    try:
        if _paints[key].name:
            return _paints[key]
    except (KeyError, ReferenceError):
        pass
    material = bpy.data.materials.new('fade')
    material.use_nodes = True
    links, base = material.node_tree.links, material.node_tree.nodes['Principled BSDF']
    place = _node(material, 'ShaderNodeTexCoord')
    split = _node(material, 'ShaderNodeSeparateXYZ')
    links.new(place.outputs['Object'], split.inputs[0])
    height = _node(material, 'ShaderNodeMapRange', interpolation_type='SMOOTHSTEP')
    height.inputs['From Min'].default_value, height.inputs['From Max'].default_value = z0, z1
    links.new(split.outputs['Z'], height.inputs['Value'])
    tint = _node(material, 'ShaderNodeMix', data_type='RGBA')
    tint.inputs[6].default_value, tint.inputs[7].default_value = (*rgb(low), 1), (*rgb(high), 1)
    links.new(height.outputs[0], tint.inputs[0])
    fold = _node(material, 'ShaderNodeAmbientOcclusion', samples=6)
    fold.inputs['Distance'].default_value = .3
    dark = _node(material, 'ShaderNodeMix', data_type='RGBA', blend_type='MULTIPLY')
    dark.inputs[0].default_value = 1
    links.new(tint.outputs[2], dark.inputs[6])
    shade = _node(material, 'ShaderNodeMix', data_type='RGBA')
    shade.inputs[6].default_value, shade.inputs[7].default_value = (deep, deep * .82, deep * 1.08, 1), (1, 1, 1, 1)
    links.new(fold.outputs['AO'], shade.inputs[0])
    links.new(shade.outputs[2], dark.inputs[7])
    links.new(dark.outputs[2], base.inputs['Base Color'])
    links.new(tint.outputs[2], base.inputs['Emission Color'])
    edge = _node(material, 'ShaderNodeLayerWeight')
    edge.inputs['Blend'].default_value = .25
    power = _node(material, 'ShaderNodeMath', operation='MULTIPLY_ADD')
    power.inputs[1].default_value, power.inputs[2].default_value = rim, glow
    links.new(edge.outputs['Fresnel'], power.inputs[0])
    links.new(power.outputs[0], base.inputs['Emission Strength'])
    base.inputs['Roughness'].default_value, base.inputs['Metallic'].default_value = rough, metal
    base.inputs['Specular IOR Level'].default_value = spec
    if alpha < 1:
        # Clear in the middle, solid at the edge: glass and jelly.
        solid = _node(material, 'ShaderNodeMapRange')
        solid.inputs['To Min'].default_value, solid.inputs['To Max'].default_value = alpha, 1
        links.new(edge.outputs['Facing'], solid.inputs['Value'])
        links.new(solid.outputs[0], base.inputs['Alpha'])
    _paints[key] = material
    return material


def jelly(low, high, top=1.0, alpha=1.0):
    """Wet slime: light gathers near the ground, a hard shine sits on top."""
    return fade(low, high, 0, top, rough=.42, glow=.16, rim=.55, alpha=alpha, deep=.72, spec=.3)


def shiny(color, glow=0.0):
    return mat(color, .16, 0, glow)


# --- Shapes ----------------------------------------------------------------------------------

def _mesh(name, points, faces, material, smooth=True):
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata([tuple(p) for p in points], [], faces)
    form = bmesh.new()
    form.from_mesh(mesh)
    bmesh.ops.recalc_face_normals(form, faces=form.faces)
    form.to_mesh(mesh)
    form.free()
    return _object(name, mesh, material, smooth)


def spin(radius, height, material, at=(0, 0, 0), rot=(0, 0, 0), around=48, up=26, deep=1.0, ease=1.0):
    """A turned shape whose radius is a function of height (0 to 1) and angle: wavy skirts, petals, caps."""
    points, faces = [], []
    for j in range(up + 1):
        v = (j / up) ** ease
        for i in range(around):
            a = i / around * TAU
            r = max(radius(v, a), 1e-3)
            points.append((math.cos(a) * r, math.sin(a) * r * deep, v * height))
    for j in range(up):
        for i in range(around):
            k = (i + 1) % around
            faces.append((j * around + i, j * around + k, (j + 1) * around + k, (j + 1) * around + i))
    faces += [tuple(range(around))[::-1], tuple(range(up * around, (up + 1) * around))]
    return _turned(_mesh('spin', points, faces, material), at, rot)


def dome(wide, tall, material, at=(0, 0, 0), power=2.5, flare=.12, lobes=5, wave=.06, turn=.4, deep=.94, peak=0.0):
    """A slime: round on top, spreading into a wavy skirt on the ground."""
    def radius(v, a):
        w = math.sin(v * math.pi / 2)
        round_off = max(0, 1 - w ** power) ** (1 / 2.05)
        foot = math.exp(-w / .1)
        tip = peak * max(0, 1 - abs(w - .9) / .4) * (1 - w) if peak else 0
        return wide * (round_off * (1 + tip + .07 * math.sin(min(1, w * 1.25) * math.pi)) - .05 * math.exp(-((w - .1) / .07) ** 2) + foot * (flare + wave * math.sin(a * lobes + turn) + wave * .6 * math.sin(a * 3 + 1.3)) - .06 * math.exp(-w / .012))
    points = spin(radius, 1, material, around=72, up=40, deep=deep)
    for vertex in points.data.vertices:
        vertex.co.z = math.sin(min(1, vertex.co.z) * math.pi / 2) * tall
    points.location = at
    return points


def crystal(foot, tip, radius, material, sides=6, neck=.68):
    """A flat-sided crystal from foot to tip."""
    foot, tip = Vector(foot), Vector(tip)
    axis = tip - foot
    turn = axis.to_track_quat('Z', 'Y')
    points = [foot + turn @ Vector((math.cos(i / sides * TAU) * radius * r, math.sin(i / sides * TAU) * radius * r, axis.length * z)) for r, z in ((.72, 0), (1, neck)) for i in range(sides)] + [tip]
    faces = [(i, (i + 1) % sides, sides + (i + 1) % sides, sides + i) for i in range(sides)] + [(sides + i, sides + (i + 1) % sides, 2 * sides) for i in range(sides)] + [tuple(range(sides))[::-1]]
    obj = _mesh('crystal', points, faces, material, smooth=False)
    edge = obj.modifiers.new('edge', 'BEVEL')
    edge.width, edge.segments, edge.limit_method, edge.angle_limit = radius * .1, 2, 'ANGLE', math.radians(20)
    return obj


def leaf(foot, tip, wide, material, thick=.035, cup=.25, up=(0, -1, 0), notch=0.0, fat=.42):
    """A cupped leaf or petal from foot to tip. `up` is the side it shows."""
    foot, tip, up = Vector(foot), Vector(tip), Vector(up)
    axis = tip - foot
    side = axis.cross(up).normalized()
    face = side.cross(axis).normalized()
    points, faces, rows, cols = [], [], 12, 6
    for j in range(rows + 1):
        v = j / rows
        half = wide * (math.sin(math.pi * v ** (math.log(.5) / math.log(fat))) ** .75) * (1 - notch * max(0, v - .8)) + wide * .05 * (1 - v)
        bow = math.sin(v * math.pi) * cup * wide - v * v * cup * wide * .8
        for i in range(cols + 1):
            u = i / cols * 2 - 1
            points.append(foot + axis * v + side * u * half + face * (bow - (1 - u * u) * half * cup))
    for j in range(rows):
        for i in range(cols):
            a = j * (cols + 1) + i
            faces.append((a, a + 1, a + cols + 2, a + cols + 1))
    obj = _mesh('leaf', points, faces, material)
    body = obj.modifiers.new('body', 'SOLIDIFY')
    body.thickness, body.offset = thick, 0
    edge = obj.modifiers.new('edge', 'BEVEL')
    edge.width, edge.segments, edge.limit_method, edge.angle_limit = thick * .45, 3, 'ANGLE', math.radians(50)
    return obj


def spike(foot, tip, radius, material):
    """A blunt-tipped fang, thorn or claw."""
    return limb(foot, Vector(foot) + (Vector(tip) - Vector(foot)) * .9, radius, radius * .16, material)


# --- Faces, projected onto the body ----------------------------------------------------------

class Skin:
    """The outside of finished parts, to put mouths, eyes and spots on."""

    def __init__(self, *parts):
        bpy.context.view_layer.update()
        graph, points, faces = bpy.context.evaluated_depsgraph_get(), [], []
        for part in parts:
            shaped = part.evaluated_get(graph)
            mesh = shaped.to_mesh()
            start = len(points)
            points += [part.matrix_world @ v.co for v in mesh.vertices]
            faces += [[start + i for i in face.vertices] for face in mesh.polygons]
            shaped.to_mesh_clear()
        self.tree = BVHTree.FromPolygons(points, faces)

    def front(self, x, z):
        """The spot straight ahead at x, z, or the nearest one if that misses the body."""
        at, normal, _, _ = self.tree.ray_cast(Vector((x, -20, z)), Vector((0, 1, 0)))
        if at is None:
            at, normal, _, _ = self.tree.find_nearest(Vector((x, -1, z)))
        return at, normal

    def round(self, middle, side, up):
        """The spot seen from `middle`, `side` degrees to the figure's left and `up` degrees above."""
        a, b, middle = math.radians(side), math.radians(up), Vector(middle)
        way = Vector((math.sin(a) * math.cos(b), -math.cos(a) * math.cos(b), math.sin(b)))
        at, normal, _, _ = self.tree.ray_cast(middle + way * 20, -way)
        return at, normal

    def sheet(self, spot, outline, material, lift=.012, flat=False, turn=0, rings=7):
        """Lays an outline on the skin like a thick sticker. outline: [(across, up), ...] around (0, 0)."""
        at, normal = spot
        way = Vector((0, -1, 0)) if flat else normal.normalized()
        across = Vector((0, 0, 1)).cross(way)
        across = across.normalized() if across.length > .05 else Vector((1, 0, 0))
        up = way.cross(across)
        c, s = math.cos(math.radians(turn)), math.sin(math.radians(turn))
        across, up = across * c + up * s, up * c - across * s
        points, faces, n = [], [], len(outline)
        for ring in range(rings + 1):
            f = ring / rings
            for x, z in outline:
                spot = at + across * x * f + up * z * f
                hit = self.tree.ray_cast(spot + way * 5, -way)[0]
                hit = spot if hit is None or (hit - spot).length > 1.2 else hit
                points.append(hit + way * (lift * (1 - f ** 5) - .004 * f))
        for ring in range(rings):
            for i in range(n):
                j = (i + 1) % n
                a, b = ring * n, (ring + 1) * n
                faces.append((a + i, b + i, b + j, a + j) if ring else (a, b + i, b + j))
        return _mesh('sheet', points, faces, material)


def oval(wide, tall=None, n=28):
    tall = wide if tall is None else tall
    return [(math.cos(i / n * TAU) * wide, math.sin(i / n * TAU) * tall) for i in range(n)]


def grin(wide, tall, curve=.25, n=16, skew=0.0):
    """An open smile: the top edge sags or arches by `curve`, the bottom is round."""
    middle = -tall * .35
    top = [(wide * (1 - 2 * i / n), curve * wide * (1 - 2 * i / n) ** 2 - middle + skew * wide * (1 - 2 * i / n)) for i in range(n + 1)]
    low = []
    for i in range(1, n):
        x = -math.cos(i / n * math.pi)
        low.append((wide * x, curve * wide * x * x - tall * math.sin(i / n * math.pi) ** .85 - middle + skew * wide * x))
    return top + low


def mouth(skin, x, z, wide, tall, curve=.25, skew=0.0, fangs=(), tongue=TONGUE, inside=MOUTH, size=1.0, low=()):
    """An open mouth. fangs: places along the upper edge from -1 to 1. low: the same from below."""
    middle = -tall * .35
    hole = skin.front(x, z + middle)
    parts = [skin.sheet(hole, grin(wide, tall, curve, skew=skew), mat(inside, .5), .012, flat=True)]
    if tongue:
        spot = skin.front(x + wide * .08, z - tall * .74)
        parts.append(skin.sheet(spot, [(a, b if b > 0 else b * .75) for a, b in oval(wide * .5, tall * .3)], mat(tongue, .35), .03, flat=True))
    for place in fangs:
        px, pz = x + place * wide, z + curve * wide * place * place + skew * wide * place + .02
        at, _ = skin.front(px, pz)
        parts.append(spike(at + Vector((0, .02, .02)), at + Vector((0, -.04, -.125 * size)), .066 * size, mat(IVORY, .25)))
    for place in low:
        px, pz = x + place * wide, z + curve * wide * place * place + skew * wide * place - tall * math.sqrt(max(.05, 1 - place * place)) + .0
        at, _ = skin.front(px, pz)
        parts.append(spike(at + Vector((0, .02, -.02)), at + Vector((0, -.045, .125 * size)), .066 * size, mat(IVORY, .25)))
    return parts


def frown(skin, x, z, wide, curve=-.2, thick=.022, color=MOUTH):
    """A closed mouth line. curve > 0 smiles."""
    points = []
    for i in range(7):
        u = i / 6 * 2 - 1
        points.append(skin.front(x + u * wide, z + curve * wide * u * u)[0] + Vector((0, -.004, 0)))
    return tube(points, thick, mat(color, .5), [.5, 1, 1, 1, 1, 1, .5])


def eye(spot, size, iris='#3a2a6b', look=(.1, 0), lid=None, slant=0, shut=.35, white='#ffffff', pupil='#1d1430', tall=1.14, ahead=.55, slit=False, glow=0.0, ring=None):
    """One lively eye. slant: degrees, positive on the figure's left (+x) looks angry; shut: how far the lid comes down."""
    at, normal = spot
    way = (normal.normalized() * (1 - ahead) + Vector((0, -1, 0)) * ahead).normalized()
    across = Vector((0, 0, 1)).cross(way).normalized()
    up = way.cross(across)
    frame = Matrix((across, up, way)).transposed().to_4x4()
    frame.translation = at - way * size * .1

    def put(points, faces, material):
        return _mesh('eye', [frame @ Vector(p) for p in points], faces, material)

    def bulge(x, y, extra=1.0):
        return size * .55 * extra * math.sqrt(max(0, 1 - (x / size) ** 2 - (y / size / tall) ** 2))

    ball_ = bpy.data.meshes.new('white')
    form = bmesh.new()
    bmesh.ops.create_uvsphere(form, u_segments=28, v_segments=16, radius=1)
    form.to_mesh(ball_)
    form.free()
    white_ball = _object('white', ball_, mat(white, .22, 0, glow))
    white_ball.matrix_world = frame @ Matrix.Diagonal((size, size * tall, size * .55, 1))
    parts = [white_ball]

    def disc(cx, cy, rx, ry, material, lift, n=26, rings=5):
        points, faces = [], []
        for ring_ in range(rings + 1):
            f = ring_ / rings
            for i in range(n):
                a = i / n * TAU
                x, y = cx + math.cos(a) * rx * f, cy + math.sin(a) * ry * f
                k = math.hypot(x / size, y / size / tall)
                if k > .97:
                    x, y = x / k * .97, y / k * .97
                points.append((x, y, bulge(x, y) + size * lift * (1 - .9 * f ** 4)))
        for ring_ in range(rings):
            for i in range(n):
                j, a, b = (i + 1) % n, ring_ * n, (ring_ + 1) * n
                faces.append((a + i, b + i, b + j, a + j) if ring_ else (a, b + i, b + j))
        parts.append(put(points, faces, material))

    x, y = look[0] * size, look[1] * size
    disc(x, y, size * .62, size * .7, mat(ring or iris, .2, 0, glow), .035)
    if ring:
        disc(x, y, size * .5, size * .57, mat(iris, .2, 0, glow), .06)
    disc(x + size * .02, y, size * (.14 if slit else .37), size * (.56 if slit else .43), mat(pupil, .15), .085)
    disc(x - size * .2, y + size * .27, size * .19, size * .21, mat('#ffffff', .2, 0, .9), .12)
    disc(x + size * .22, y - size * .25, size * .09, size * .1, mat('#ffffff', .2, 0, .5), .11)
    if lid:
        cap = bpy.data.meshes.new('lid')
        form = bmesh.new()
        bmesh.ops.create_uvsphere(form, u_segments=36, v_segments=24, radius=1)
        a = math.radians(slant)
        edge = tall * (1 - 2 * shut)
        bmesh.ops.transform(form, matrix=Matrix.Diagonal((size * 1.09, size * tall * 1.09, size * .68, 1)), verts=form.verts)
        bmesh.ops.bisect_plane(form, geom=form.verts[:] + form.edges[:] + form.faces[:], plane_co=(0, edge * size, 0), plane_no=(math.sin(a), -math.cos(a), 0), clear_outer=True)
        form.to_mesh(cap)
        form.free()
        hood = _object('lid', cap, lid if not isinstance(lid, str) else mat(lid, .45))
        hood.matrix_world = frame
        body = hood.modifiers.new('body', 'SOLIDIFY')
        body.thickness, body.offset = size * .12, 1
        parts.append(hood)
    return parts


def pair(skin, x, z, size, middle=0.0, slant=18, **eye_args):
    """Two eyes looking the same way; the inner ends of the lids drop when slant is positive."""
    parts = []
    for side in (-1, 1):
        parts += eye(skin.front(middle + side * x, z), size, slant=side * slant, **eye_args)
    return parts


def brow(skin, x, z, wide, material, drop=.06, thick=.04, middle=0.0):
    """Heavy brows; drop > 0 pulls the inner ends down."""
    parts = []
    for side in (-1, 1):
        inner, outer = skin.front(middle + side * (x - wide), z - drop)[0], skin.front(middle + side * (x + wide), z + drop)[0]
        parts.append(limb(inner + Vector((0, -.035, 0)), outer + Vector((0, -.02, 0)), thick, thick * .55, material))
    return parts


def shine(skin, spot, size, turn=20):
    """The painted window of light every polished slime has."""
    glint = mat('#ffffff', .2, 0, .75, .82)
    return [skin.sheet(spot, oval(size * .42, size), glint, .008, turn=turn)]


# --- Movement --------------------------------------------------------------------------------

def wave(t, shift=0.0):
    return math.sin((t + shift) * TAU)


def keys(t, *stops):
    """Eased values between (time, value) stops; values may be tuples."""
    for (t0, a), (t1, b) in zip(stops, stops[1:]):
        if t <= t1:
            k = max(0, (t - t0) / max(1e-6, t1 - t0))
            k = k * k * (3 - 2 * k)
            return tuple(x + (y - x) * k for x, y in zip(a, b)) if isinstance(a, tuple) else a + (b - a) * k
    return stops[-1][1]


def squash(amount):
    """1 is rest; bigger is taller and thinner, smaller is flat and wide."""
    return (amount ** -.6, amount ** -.6, amount)


# An attack is eight frames, 0 to 7: rest, gather, gather most, strike, hit, spring back, settle, rest.
F = [i / 7 for i in range(8)]


# --- Slimes ----------------------------------------------------------------------------------

def slime(low, high, wide=.8, tall=1.25, power=2.5, peak=0.0, lobes=5, flare=.12, wave_=.06, alpha=1.0, bubbles=None, material=None):
    """The wobbling body, ready for a face. Bones: body (squash and slant), face, top (what sits on the head)."""
    rig = Critter(yaw=-12)
    rig.bone('body', 'root', (0, 0, 0))
    rig.bone('face', 'body', (0, -wide * .8, tall * .48))
    rig.bone('top', 'body', (0, 0, tall * .97))
    body = dome(wide, tall, material or jelly(low, high, .8, alpha), power=power, peak=peak, lobes=lobes, flare=flare, wave=wave_)
    group(rig, 'body', body)
    skin = Skin(body)
    middle = (0, 0, tall * .45)
    group(rig, 'body', shine(skin, skin.round(middle, -40, 47), .15 * wide / .8, 28), shine(skin, skin.round(middle, -52, 27), .055 * wide / .8, 20))
    for side, up, size in bubbles or ():
        group(rig, 'body', skin.sheet(skin.round((0, 0, tall * .3), side, up), oval(size), mat(low, .1, 0, .5, .75), .008))
    return rig, skin


def bud(rig, bone, at, petal, inside, green, size=1.0, open_=.35):
    """A flower about to open, on a short stem with two leaves."""
    x, y, z = at
    group(rig, bone, tube([(x, y, z - .1), (x + .01, y, z + .06 * size), (x, y - .02, z + .2 * size)], .05 * size, mat(green, .5)))
    for side in (-1, 1):
        group(rig, bone, leaf((x, y, z + .02), (x + side * .42 * size, y - .1, z + .13 * size), .14 * size, mat(green, .45), up=(0, -.5, 1)))
    foot = Vector((x, y - .02, z + .2 * size))
    group(rig, bone, ball(foot + Vector((0, 0, .17 * size)), (.14 * size, .14 * size, .2 * size), mat(inside, .4)))
    for i in range(5):
        a = i / 5 * TAU + .3
        out = Vector((math.cos(a), math.sin(a), 0))
        group(rig, bone, leaf(foot + out * .05 * size, foot + out * open_ * size * .62 + Vector((0, 0, .47 * size)), .19 * size, fade(inside, petal, foot.z + .05 * size, foot.z + .3 * size, .4), up=out, cup=.55, fat=.5))
    group(rig, bone, *[leaf(foot - Vector((0, 0, .03)), foot + Vector((math.cos(a) * .2, math.sin(a) * .2, .17)) * size, .08 * size, mat(green, .5), up=(math.cos(a), math.sin(a), 0)) for a in (.9, 2.2, 3.4, 4.7, 5.9)])


def marsh_blob():
    rig, skin = slime('#c8f54a', '#3fc62f', .8, 1.18, bubbles=((28, -4, .07), (44, 8, .045), (-26, -6, .05), (12, -10, .035)))
    group(rig, 'face', pair(skin, .27, .68, .2, iris='#2c7a1e', ring='#1e4d18', lid='#37b02a', shut=.17, slant=16, look=(.16, -.02)))
    group(rig, 'face', mouth(skin, .03, .42, .27, .23, .3, skew=.08, fangs=(-.55, .6)))
    group(rig, 'face', *[skin.sheet(skin.front(x, .44), oval(.085, .055), mat('#ff9d6b', .4, 0, .15), .008) for x in (-.5, .52)])
    bud(rig, 'top', (0, 0, 1.17), '#ff4f93', '#ffd0e0', '#2fa03a', 1.12)
    return rig


def frost_blob():
    rig, skin = slime('#b4ecff', '#3fa6f2', .78, 1.12, power=2.3, lobes=6, alpha=.86)
    rig.shift = .06
    ice = fade('#5cc0ff', '#f2fdff', .9, 1.7, .08, glow=.1, rim=.3)
    for foot, tip, r in (((0, .05, .98), (.02, .1, 1.78), .2), ((-.27, .08, .88), (-.52, .12, 1.5), .15), ((.28, .08, .88), (.56, .12, 1.42), .14), ((-.1, .3, .9), (-.2, .62, 1.45), .15), ((.5, .15, .62), (.86, .2, 1.16), .12), ((-.5, .15, .62), (-.86, .2, 1.22), .13)):
        group(rig, 'top' if tip[2] > 1.2 else 'body', crystal(foot, tip, r, ice))
    group(rig, 'face', pair(skin, .25, .62, .185, iris='#1f4fd0', ring='#152a78', lid='#3a93e6', shut=.4, slant=20, look=(.22, -.08), slit=True))
    group(rig, 'face', frown(skin, .05, .33, .2, .32, .024, '#1c3a86'))
    at = skin.front(.17, .335)[0]
    group(rig, 'face', spike(at + Vector((0, .01, .015)), at + Vector((.0, -.04, -.1)), .05, mat(IVORY, .2)))
    return rig


def slime_idle(t):
    up = wave(t)
    return {'body': {'scale': squash(1 + .055 * up), 'slant': (.05 * wave(t, .25), 0)}, 'face': {'loc': (0, 0, .012 * wave(t, -.1))}, 'top': {'rot': (0, 6 * wave(t, .1), 0), 'loc': (0, 0, .015 * wave(t, -.12))}}


def slime_walk(t):
    size = keys(t, (0, .74), (.18, 1.14), (.45, 1.0), (.7, 1.1), (.84, .76), (1, .74))
    high = keys(t, (0, 0), (.12, 0), (.42, .2), (.74, 0), (1, 0))
    lean = keys(t, (0, .06), (.18, .2), (.5, .0), (.72, -.14), (1, .06))
    return {'root': {'loc': (0, 0, high)}, 'body': {'scale': squash(size), 'slant': (lean * .88, -lean * .47)}, 'top': {'rot': (0, -lean * 45, 0)}}


def slime_attack(t):
    size = keys(t, (0, 1), (F[2], .77), (F[3], 1.12), (F[4], .78), (F[5], 1.1), (F[6], .96), (1, 1))
    lean = keys(t, (0, 0), (F[2], -.24), (F[3], .3), (F[4], .22), (F[5], -.08), (1, 0))
    reach = keys(t, (0, 0), (F[2], -.09), (F[3], .12), (F[4], .09), (F[6], .02), (1, 0))
    high = keys(t, (0, 0), (F[2], 0), (F[3], .1), (F[4], 0), (1, 0))
    return {'>': reach, 'root': {'loc': (0, 0, high)}, 'body': {'scale': squash(size), 'slant': (lean * .88, -lean * .47)}, 'top': {'rot': (0, -lean * 60, 0)}, 'face': {'scale': 1 + .25 * abs(lean)}}


SLIME = {'idle': slime_idle, 'walk': slime_walk, 'attack': slime_attack}


def glow_jelly():
    """A breeze in the shape of a jelly: a clear bell, curling ribbons and two whirls."""
    rig = Critter(yaw=-10)
    rig.bone('body', 'root', (0, 0, 1.15))
    rig.bone('face', 'body', (0, -.5, 1.4))
    rig.bone('whirl', 'body', (0, 0, 1.0))
    skinny = fade('#fff6a8', '#38cdbb', -.02, .5, .2, glow=.22, rim=.7, spec=.25)
    bell = spin(lambda v, a: .66 * (max(0, 1 - v ** 2.6) ** .5 * (1 + .1 * math.sin(v * math.pi)) + math.exp(-v / .09) * (.1 + .07 * math.cos(a * 8))), .92, skinny, (0, 0, 1.08), around=80, up=40, deep=.95)
    group(rig, 'body', bell, ball((0, 0, 1.12), (.52, .5, .12), mat('#ffe98a', .4, 0, .5)))
    skin = Skin(bell)
    middle = (0, 0, 1.45)
    group(rig, 'body', shine(skin, skin.round(middle, -38, 46), .13, 28), shine(skin, skin.round(middle, -52, 24), .05, 20))
    group(rig, 'face', pair(skin, .23, 1.45, .17, iris='#0f7f86', ring='#0a4c58', lid='#25b3a3', shut=.16, slant=12, look=(.16, 0)))
    group(rig, 'face', mouth(skin, .03, 1.24, .15, .12, .3, skew=.05, fangs=(-.5,), size=.7))
    for i, a in enumerate((-70, -25, 20, 65, 120, 180, 240)):
        x, y = math.sin(math.radians(a)) * .4, -math.cos(math.radians(a)) * .38
        long_ = (.8, 1.0, .84, 1.02, .75, .9, .75)[i]
        rig.vine(f't{i}', 'body', [(x, y, 1.14), (x * 1.15, y * 1.15, 1.14 - long_ * .3), (x * .8, y * .8, 1.14 - long_ * .62), (x * 1.3, y * 1.1, 1.14 - long_)], .06, fade('#ffffff', '#4fd9c6', .2, 1.1, .35, glow=.2, spec=.2), [1.15, 1, .75, .25])
    puff = mat('#fff3a0', .4, 0, .25)
    for side, z, r in ((-1, 1.62, .24), (1, 1.05, .2)):
        curl = [Vector((side * (.86 + math.cos(k * .62) * r * (1 - k * .085)), .05, z + math.sin(k * .62) * r * (1 - k * .085))) for k in range(10)]
        group(rig, 'whirl', tube([curl[0] - Vector((side * .1, -.1, r * 1.5)), *curl], .05, puff, [.15, .8, 1, 1, 1, .95, .9, .8, .65, .5, .3]))
    return rig


def jelly_idle(t):
    up = wave(t)
    return {'root': {'loc': (0, 0, .06 * up)}, 'body': {'scale': squash(1 + .05 * wave(t, .2))}, 'whirl': {'loc': (0, 0, .05 * wave(t, .4)), 'rot': (0, 4 * up, 0)}, '~': {'sway': (.1, 0, 0), 'phase': t, 'curl': .5}}


def jelly_walk(t):
    beat = keys(t, (0, .84), (.3, 1.13), (.7, .98), (1, .84))
    return {'root': {'loc': (0, 0, .07 * wave(t, -.1)), 'rot': (0, 0, 0)}, 'body': {'scale': squash(beat), 'rot': (10, 9, 0)}, 'whirl': {'loc': (-.05, 0, .05 * wave(t, .4))}, '~': {'sway': (.09, .03, 0), 'phase': t, 'curl': .5, 'pull': (-.2, .1, .06 * wave(t))}}


def jelly_attack(t):
    size = keys(t, (0, 1), (F[2], .8), (F[3], 1.1), (F[4], .94), (F[5], 1.04), (1, 1))
    tip = keys(t, (0, 0), (F[2], -11), (F[3], 17), (F[4], 13), (F[6], -3), (1, 0))
    reach = keys(t, (0, 0), (F[2], -.05), (F[3], .1), (F[4], .1), (1, 0))
    return {'>': reach, 'body': {'scale': squash(size), 'rot': (tip * .5, tip * .88, 0)}, 'whirl': {'rot': (0, tip * .6, 0), 'scale': 1 - abs(tip) * .012}, '~': {'sway': (.1, 0, 0), 'phase': t, 'pull': (tip * .013, -tip * .006, abs(tip) * .012)}}


JELLY = {'idle': jelly_idle, 'walk': jelly_walk, 'attack': jelly_attack}


def rot_pudding():
    """A plum pudding gone off: a moulded cone, green glaze running down, a gnawed bone on top."""
    def mould(v, a):
        w = math.sin(v * math.pi / 2)
        return .84 * ((1 - .42 * v) * (1 + .05 * math.cos(a * 9) * (1 - v)) * max(0, 1 - v ** 9) ** .5 + .13 * math.exp(-v / .05))
    rig, skin = slime('#f07ad0', '#8a3fb8')
    rig.rise = .08
    old = [part for part in rig.bones['body'].children if part.type == 'MESH']
    for part in old:
        bpy.data.objects.remove(part)
    plum = fade('#f07ad0', '#8a3fb8', 0, .9, .25, glow=.12, rim=.5, spec=.3)
    cake = spin(mould, 1.12, plum, around=90, up=44, deep=.94)
    drips = [(i / 9 * TAU, (.62, .38, .74, .45, .66, .5, .93, .9, .7)[i]) for i in range(9)]
    def glaze(v, a):
        return mould(.0 + v, a) + .05
    lime = fade('#7fe03a', '#c9ff62', .5, 1.2, .18, glow=.15, rim=.5, spec=.4)
    parts = [ball((0, 0, 1.1), (.52, .5, .12), lime)]
    for a, low in drips:
        x, y = math.cos(a), math.sin(a) * .94
        r0, r1 = mould(.93, 9) + .06, mould(low, 9) + .035
        parts += [limb((x * r0 * .85, y * r0 * .85, 1.08), (x * (r0 + .03), y * (r0 + .03), .98), .13, .13, lime), limb((x * (r0 + .03), y * (r0 + .03), .98), (x * r1, y * r1, low), .11, .085, lime), ball((x * r1, y * r1, low - .02), .105, lime)]
    sauce = melt(parts, lime, .03, 8)
    group(rig, 'body', cake, sauce)
    skin = Skin(cake, sauce)
    group(rig, 'face', pair(Skin(cake), .27, .62, .2, middle=-.02, iris='#d6f02c', ring='#7da812', lid='#6d2d98', shut=.3, slant=-12, look=(.16, -.06)))
    group(rig, 'face', frown(Skin(cake), .03, .36, .24, -.3, .03, '#4a1550'))
    group(rig, 'body', shine(skin, skin.round((0, 0, .6), -36, 62), .09, 60))
    at = Skin(cake).front(-.13, .345)[0]
    group(rig, 'face', spike(at + Vector((0, .02, -.03)), at + Vector((.01, -.05, .13)), .06, mat(IVORY, .25)))
    bone = mat('#fff4dc', .4)
    group(rig, 'top', limb((-.02, 0, 1.12), (.14, -.02, 1.52), .085, .085, bone), ball((.06, -.02, 1.6), .125, bone), ball((.25, -.02, 1.54), .125, bone))
    for x, y, z, r in ((-.3, -.12, 1.2, .1), (-.18, -.22, 1.2, .06), (.32, .1, 1.18, .08)):
        group(rig, 'top', ball((x, y, z), r, lime))
    return rig


def sap_ooze():
    """A drop of amber with an oak leaf for a hat."""
    rig, skin = slime('#ffe14d', '#ff9320', .72, 1.42, power=1.75, peak=0, lobes=4, bubbles=((26, 4, .08), (46, 18, .05), (-22, 0, .05), (8, -6, .04)))
    group(rig, 'face', pair(skin, .22, .74, .185, iris='#a8470c', ring='#6d2a08', lid='#f08a1c', shut=.44, slant=-6, look=(.18, -.12)))
    group(rig, 'face', mouth(skin, .06, .46, .2, .13, .35, skew=.12, fangs=(-.5,), size=.9))
    green = fade('#3da12f', '#8ed944', 1.2, 1.75, .45)
    group(rig, 'top', leaf((-.12, .06, 1.42), (.62, -.32, 1.42), .25, green, up=(-.1, -.4, 1), cup=.5), leaf((.05, .04, 1.42), (-.52, -.18, 1.55), .2, green, up=(.1, -.4, 1), cup=.5), tube([(-.02, .04, 1.36), (-.04, .04, 1.56), (.06, .04, 1.72)], .045, mat('#8a5230')), ball((.02, -.06, 1.44), (.1, .1, .1), mat('#e5483c', .3)), ball((-.13, -.02, 1.45), (.085, .085, .085), mat('#e5483c', .3)))
    return rig


def tar_slug():
    """A heavy, shining slug with stalk eyes and ember spots."""
    rig = Critter(yaw=2)
    rig.bone('body', 'root', (0, 0, 0))
    rig.bone('tail', 'body', (0, .45, .2))
    rig.bone('head', 'body', (0, -.35, .4))
    rig.bone('stalks', 'head', (0, -.55, .95))
    tar = fade('#7a5cff', '#3a2f86', 0, 1.0, .2, glow=.1, rim=.6, spec=.35)
    body = melt([ball((0, .1, .36), (.5, .72, .4), tar), ball((0, -.42, .56), (.4, .4, .52), tar), ball((0, -.55, .82), (.33, .3, .3), tar), ball((0, .75, .2), (.3, .5, .2), tar), ball((0, 1.1, .12), (.14, .35, .1), tar), ball((0, 0, .1), (.62, .95, .11), tar), limb((-.17, -.6, 1.0), (-.25, -.68, 1.36), .1, .08, tar), limb((.17, -.6, 1.0), (.25, -.68, 1.36), .1, .08, tar)], tar, .035, 8)
    group(rig, 'body', body)
    skin = Skin(body)
    for side in (-1, 1):
        ball_at = Vector((side * .27, -.7, 1.44))
        group(rig, 'body', eye((ball_at, Vector((side * .2, -1, 0))), .185, iris='#ff8a1f', ring='#c94a00', lid='#4a3aa0', shut=.36, slant=side * 14, look=(.12, -.05), tall=1.0), ball(ball_at + Vector((0, .07, 0)), (.18, .15, .18), tar))
    group(rig, 'body', mouth(skin, .0, .84, .23, .19, .2, fangs=(-.55, .55), size=.95))
    group(rig, 'body', *[skin.sheet(skin.round((0, .15, .35), s, u), oval(r), mat('#ff9a2e', .3, 0, .55), .03) for s, u, r in ((-75, 40, .12), (-100, 22, .09), (-55, 12, .075), (70, 35, .12), (-120, 48, .1), (52, 8, .07))])
    group(rig, 'body', shine(skin, skin.round((0, -.45, .7), -45, 40), .08, 25))
    return rig


def slug_idle(t):
    up = wave(t)
    return {'body': {'scale': squash(1 + .035 * up), 'slant': (.03 * wave(t, .25), .02 * up)}}


def slug_walk(t):
    ripple = wave(t)
    return {'body': {'scale': (1 - .05 * ripple, 1 + .13 * ripple, 1 - .06 * ripple), 'slant': (.0, -.09 * wave(t, .15))}, '>': .04 * wave(t, -.25)}


def slug_attack(t):
    rear = keys(t, (0, 0), (F[2], .3), (F[3], -.3), (F[4], -.24), (F[6], .04), (1, 0))
    size = keys(t, (0, 1), (F[2], 1.14), (F[3], .88), (F[4], .85), (F[5], 1.05), (1, 1))
    reach = keys(t, (0, 0), (F[2], -.05), (F[3], .05), (F[4], .05), (1, 0))
    return {'>': reach, 'body': {'scale': squash(size), 'slant': (0, rear)}}


SLUG = {'idle': slug_idle, 'walk': slug_walk, 'attack': slug_attack}


# --- Toads -----------------------------------------------------------------------------------

def toad(belly, back, warts, iris, wide=.62, tall=.95, eye_size=.17, legs=1.0, feet=None, sulk=-.12, slant=14, shut=.3, fangs=(), slit=True, wart_spots=(), rim='#8a3d10'):
    """A squat hopper. Bones: body, legL, legR (hind legs), tongue, gape."""
    rig = Critter(yaw=-8, shift=-0.1, rise=0.2)
    rig.bone('body', 'root', (0, 0, 0))
    rig.bone('face', 'body', (0, -.3, tall * .8))
    hide = fade(belly, back, tall * .28, tall * .72, .32, glow=.06, rim=.45, spec=.4)
    w, eye_x = wide, wide * .52
    body = melt([ball((0, .1, tall * .42), (w, w * .95, tall * .42), hide), ball((0, -w * .42, tall * .6), (w * .88, w * .62, tall * .33), hide), ball((-eye_x, -w * .5, tall * .92), eye_size * 1.12, hide), ball((eye_x, -w * .5, tall * .92), eye_size * 1.12, hide)], hide, .035, 7)
    group(rig, 'body', body)
    skin = Skin(body)
    limbs = mat(back, .4)
    for name, side in (('R', -1), ('L', 1)):
        rig.bone(f'leg{name}', 'root', (side * w * .8, .15, .2))
        group(rig, f'leg{name}', melt([ball((side * w * .95, .16, tall * .3), (w * .36, w * .55, tall * .3 * legs), limbs), limb((side * w * 1.0, .1, .1), (side * w * 1.12, -.36, .075), .1, .085, limbs)] + [limb((side * w * 1.1, -.3, .07), (side * w * (1.1 + t * .26), -.55 + abs(t) * .07, .055), .06, .065, limbs) for t in (-1, 0, 1)], limbs, .03, 5))
        rig.bone(f'arm{name}', 'root', (side * w * .55, -w * .6, .3))
        group(rig, f'arm{name}', limb((side * w * .6, -w * .7, tall * .38), (side * w * .72, -w * 1.02, .08), .1, .085, limbs), *[limb((side * w * .72, -w * 1.02, .065), (side * w * (.72 + t * .2), -w * 1.02 - .17 + abs(t) * .05, .05), .05, .055, limbs) for t in (-1, 0, 1)])
    for side in (-1, 1):
        spot = Vector((side * eye_x, -w * .5 - eye_size * .7, tall * .94))
        group(rig, 'face', eye((spot, Vector((side * .35, -1, .1))), eye_size, iris=iris, ring=rim, lid=back, shut=shut, slant=side * slant, look=(.14, -.02), slit=slit, tall=1.0, white='#fff6d8'))
    z = tall * .6
    group(rig, 'face', frown(skin, .02, z, w * .6, sulk, .026, '#4a2438'))
    for x in fangs:
        at = skin.front(x, z + sulk * x * x / w)[0]
        group(rig, 'face', spike(at + Vector((0, .02, -.02)), at + Vector((0, -.05, .14)), .055, mat(IVORY, .25)))
    group(rig, 'face', *[skin.sheet(skin.front(side * w * .1, tall * .8), oval(.02, .028), mat(INK, .5), .006) for side in (-1, 1)])
    for side, up, size in wart_spots:
        group(rig, 'body', skin.sheet(skin.round((0, .05, tall * .5), side, up), oval(size), mat(warts, .3, 0, .08), size * .4))
    group(rig, 'body', shine(skin, skin.round((0, -.1, tall * .55), -52, 38), .07, 28))
    # The tongue waits inside, too small to see, and shoots to the viewer's right.
    at = skin.front(.04, z - .02)[0]
    rig.bone('gape', 'face', at)
    group(rig, 'gape', skin.sheet((at, Vector((0, -1, 0))), oval(w * .36, tall * .13), mat(MOUTH, .5), .02, flat=True))
    rig.bone('tongue', 'face', at + Vector((0, .02, 0)))
    pink = mat('#ff6f8e', .3)
    group(rig, 'tongue', limb(at, at + Vector((.0, -.74, .0)), .06, .07, pink), ball(at + Vector((0, -.76, 0)), (.12, .13, .12), pink))
    return rig


def fen_toad():
    return toad('#fff0b0', '#7fc52e', '#a44fd6', '#ff9d1f', .64, .98, wart_spots=((-60, 30, .09), (-95, 44, .11), (-130, 30, .09), (60, 34, .1), (100, 40, .1), (-35, 62, .07), (30, 70, .08), (-78, 8, .07), (80, 12, .07), (180, 60, .1), (-22, 48, .06), (14, 54, .075), (44, 4, .06), (-46, -2, .06)), fangs=(-.26, .3))


def marsh_hopper():
    return toad('#fff3c4', '#18b7b0', '#ff8a3a', '#ffb52a', .5, .86, eye_size=.2, sulk=.22, slant=6, shut=.16, legs=1.25, slit=False, wart_spots=((-70, 40, .075), (-105, 30, .09), (70, 40, .075), (110, 30, .09), (0, 66, .07), (-140, 45, .08), (150, 50, .08), (-14, 46, .05), (16, 50, .06), (50, 6, .055), (-50, 4, .06)))


HIDDEN = {'tongue': {'scale': .02}, 'gape': {'scale': .02}}


def toad_idle(t):
    up = wave(t)
    return {**HIDDEN, 'body': {'scale': squash(1 + .035 * up)}, 'face': {'loc': (0, 0, .012 * wave(t, -.12))}, 'legL': {'rot': (0, 1.5 * up, 0)}, 'legR': {'rot': (0, -1.5 * up, 0)}}


def toad_walk(t):
    size = keys(t, (0, .8), (.16, 1.12), (.45, 1.0), (.72, 1.08), (.84, .8), (1, .8))
    high = keys(t, (0, 0), (.1, 0), (.42, .34), (.74, 0), (1, 0))
    tip = keys(t, (0, 0), (.18, -16), (.45, 0), (.7, 13), (1, 0))
    kick = keys(t, (0, 0), (.2, 55), (.5, 30), (.74, 0), (1, 0))
    return {**HIDDEN, 'root': {'loc': (0, 0, high), 'rot': (tip, 0, 0)}, 'body': {'scale': squash(size)}, 'legL': {'rot': (-kick, 0, 0)}, 'legR': {'rot': (-kick, 0, 0)}, 'armL': {'rot': (kick * .6, 0, 0)}, 'armR': {'rot': (kick * .6, 0, 0)}}


def toad_attack(t):
    size = keys(t, (0, 1), (F[2], .82), (F[3], 1.08), (F[4], 1.04), (F[5], .94), (1, 1))
    out = keys(t, (0, .02), (F[2], .02), (F[3], 1), (F[4], 1.0), (F[5], .3), (F[6], .02), (1, .02))
    gape = keys(t, (0, .02), (F[1], .02), (F[2], .8), (F[4], 1), (F[5], .6), (F[6], .02), (1, .02))
    tip = keys(t, (0, 0), (F[2], -9), (F[3], 9), (F[4], 8), (1, 0))
    reach = keys(t, (0, 0), (F[2], -.1), (F[3], .02), (F[4], .02), (1, 0))
    return {'>': reach, 'root': {'rot': (tip, 0, 0)}, 'body': {'scale': squash(size)}, 'gape': {'scale': gape}, 'tongue': {'scale': (.4 + .6 * out, out, .4 + .6 * out) if out > .03 else .02, 'rot': (4, 0, 48)}}


TOAD = {'idle': toad_idle, 'walk': toad_walk, 'attack': toad_attack}


def bog_titanling():
    """A toad as big as a hill: moss, reeds and mushrooms on its shoulders, fists like boulders."""
    rig = Critter(yaw=-8, shift=-0.17, rise=0.11)
    hide = fade('#ffeeb0', '#2f9d7c', .62, 1.2, .45, glow=.05, rim=.45)
    skin_color, stone, moss = mat('#2f9d7c', .45), mat('#8fa3b8', .6), fade('#4fb52f', '#a6e34a', 1.3, 2.2, .8)
    rig.bone('body', 'root', (0, 0, .35))
    rig.bone('face', 'body', (0, -.7, 1.4))
    body = melt([ball((0, .15, .95), (.92, .8, .82), hide), ball((0, -.22, 1.28), (.84, .66, .52), hide), ball((-.42, -.42, 1.72), .24, hide), ball((.42, -.42, 1.72), .24, hide), ball((0, .3, 1.4), (.8, .6, .5), hide)], hide, .045, 7)
    group(rig, 'body', body)
    skin = Skin(body)
    cloak = melt([ball((0, .38, 1.62), (.74, .55, .36), moss), ball((-.66, .1, 1.42), (.34, .42, .26), moss), ball((.66, .1, 1.42), (.34, .42, .26), moss), ball((0, .7, 1.2), (.7, .4, .5), moss)] + [ball((x, y, z), r, moss) for x, y, z, r in ((-.86, -.16, 1.24, .13), (-.62, -.3, 1.38, .1), (.86, -.16, 1.24, .13), (.64, -.3, 1.38, .1), (-.2, .02, 1.86, .15), (.18, .0, 1.88, .13), (0, .3, 1.98, .2))], moss, .04, 4)
    group(rig, 'body', cloak)
    for side in (-1, 1):
        group(rig, 'face', eye((Vector((side * .42, -.62, 1.74)), Vector((side * .3, -1, .1))), .205, iris='#ffb21c', ring='#b04a08', lid='#23806a', shut=.36, slant=side * 20, look=(.14, -.04), slit=True, tall=1.0, white='#fff6d8'))
    group(rig, 'face', mouth(skin, .02, 1.23, .5, .26, -.12, low=(-.62, -.2, .24, .66), fangs=(), size=1.35))
    group(rig, 'face', *[skin.sheet(skin.front(side * .09, 1.5), oval(.032, .042), mat(INK, .5), .006) for side in (-1, 1)])
    group(rig, 'body', *[skin.sheet(skin.round((0, 0, 1.1), a, u), oval(r), mat('#68cfa2', .4), r * .35) for a, u, r in ((-68, 4, .1), (-80, -14, .07), (66, 6, .1), (80, -12, .08), (-58, -18, .06), (58, -20, .06))])
    red, cream = mat('#f0503c', .35), mat('#fff1d6', .5)
    for x, y, z, r in ((-.52, .28, 1.68, .17), (-.74, .2, 1.55, .11), (.3, .3, 1.94, .13)):
        group(rig, 'body', limb((x, y, z), (x * 1.08, y, z + r * 1.3), r * .4, r * .36, cream), spin(lambda v, a, r=r: r * 1.15 * max(0, 1 - v ** 2) ** .5, r, red, (x * 1.08, y, z + r * 1.2), around=28, up=12), *[ball((x * 1.08 + r * a, y - r * b, z + r * c), r * .19, cream) for a, b, c in ((-.45, .72, 1.68), (.35, .55, 1.95), (.75, .4, 1.5))])
    for x, tall in ((.56, .55), (.7, .42), (.62, .3)):
        rig.vine(f'reed{tall}', 'body', [(x, .3, 1.55), (x + .02, .3, 1.55 + tall * .5), (x + .07, .3, 1.55 + tall)], .024, mat('#5fae35', .6))
    group(rig, 'body', limb((.6, .28, 1.98), (.62, .28, 2.18), .055, .055, mat('#9a5a30', .7)))
    for name, side in (('R', -1), ('L', 1)):
        rig.bone(f'leg{name}', 'root', (side * .55, .1, .4))
        group(rig, f'leg{name}', melt([ball((side * .72, .1, .36), (.36, .46, .36), skin_color), ball((side * .8, -.3, .1), (.27, .34, .11), skin_color)] + [ball((side * .8 + d * .17, -.56 + abs(d) * .06, .08), (.09, .12, .08), skin_color) for d in (-1, 0, 1)], skin_color, .035, 5))
        rig.bone(f'arm{name}', 'body', (side * .85, -.05, 1.3))
        group(rig, f'arm{name}', melt([limb((side * .84, -.05, 1.24), (side * 1.12, -.2, .92), .22, .2, skin_color), limb((side * 1.12, -.2, .92), (side * 1.1, -.48, .52), .2, .26, skin_color), ball((side * 1.08, -.55, .42), (.29, .29, .25), skin_color)] + [ball((side * 1.08 + d * .17, -.8, .36), (.095, .1, .13), skin_color) for d in (-1, 0, 1)], skin_color, .035, 5),
              *[crystal((side * (1.16 + d), -.3 + e, .86 + f), (side * (1.34 + d), -.36 + e, 1.0 + f), .13, stone, 6, .5) for d, e, f in ((.0, 0, 0), (.03, -.1, -.2))])
    return rig


def titan_idle(t):
    up = wave(t)
    return {'body': {'scale': (1 + .012 * up, 1 + .012 * up, 1 + .03 * up)}, 'face': {'loc': (0, 0, .012 * wave(t, -.12))}, 'armL': {'rot': (2 * wave(t, -.15), -2.5 * up, 0)}, 'armR': {'rot': (-2 * wave(t, -.15), 2.5 * up, 0)}, '~': {'sway': (.05, 0, 0), 'phase': t}}


def titan_walk(t):
    step, beat = wave(t), abs(math.cos(t * TAU))
    return {'root': {'loc': (0, 0, .03 * beat)}, 'body': {'rot': (3, 5 * step, 6 * step), 'scale': (1, 1, .97 + .04 * beat)}, 'legL': {'rot': (-22 * step, 0, 0), 'loc': (0, 0, .07 * max(0, step))}, 'legR': {'rot': (22 * step, 0, 0), 'loc': (0, 0, .07 * max(0, -step))}, 'armL': {'rot': (20 * step, 0, 0)}, 'armR': {'rot': (-20 * step, 0, 0)}, '~': {'sway': (.09, 0, 0), 'phase': t}}


def titan_attack(t):
    """Both fists up, then down on the ground."""
    arms = keys(t, (0, 0), (F[2], 100), (F[3], 8), (F[4], -10), (F[5], -4), (1, 0))
    lean = keys(t, (0, 0), (F[2], -10), (F[3], 15), (F[4], 13), (F[6], 2), (1, 0))
    size = keys(t, (0, 1), (F[2], 1.04), (F[3], .93), (F[4], .92), (F[5], 1.02), (1, 1))
    return {'>': keys(t, (0, 0), (F[2], -.05), (F[3], .05), (F[4], .05), (1, 0)), 'body': {'rot': (lean, lean * .3, 0), 'scale': (1 / size ** .5, 1 / size ** .5, size)}, 'armL': {'rot': (-arms, 0, -arms * .1)}, 'armR': {'rot': (-arms, 0, arms * .1)}, 'face': {'scale': 1 + .04 * max(0, lean) / 15}, '~': {'pull': (lean * .008, 0, 0)}}


TITAN = {'idle': titan_idle, 'walk': titan_walk, 'attack': titan_attack}


# --- Mushrooms and plants --------------------------------------------------------------------

def toadstool(cap_low, cap_high, gills, spots, stem_low='#ffd9a0', stem_high='#fff4dc', cap_wide=.82, cap_tall=.82, bell=.18, tall=.98, arms=True, frill=True, iris='#7a2a1c', feet='#d98c4a', slant=20, shut=.3, spot_list=()):
    """A walking mushroom. Bones: body, cap, face, armL/R, legL/R."""
    rig = Critter(yaw=-8, shift=-0.08)
    rig.bone('body', 'root', (0, 0, .16))
    rig.bone('face', 'body', (0, -.4, .6))
    rig.bone('cap', 'body', (0, 0, tall))
    flesh = fade(stem_low, stem_high, .1, .75, .55, glow=.05)
    stem = spin(lambda v, a: .5 * (max(0, 1 - (2 * v - 1) ** 8) ** .5) * (1.02 - .3 * v + .1 * math.sin(v * math.pi)), tall, flesh, (0, 0, .12), deep=.92)
    group(rig, 'body', stem)
    skin = Skin(stem)
    zf = .12 + tall * .5
    group(rig, 'face', pair(skin, .2, zf + .06, .155, iris=iris, ring=INK, lid=stem_low, shut=shut, slant=slant, look=(.16, 0)), brow(skin, .2, zf + .24, .11, mat('#a8603a', .6), .045, .035))
    group(rig, 'face', mouth(skin, .03, zf - .17, .17, .1, -.15, low=(-.5, .45), size=.75))
    # The cap: a bell with a rolled rim.
    red = fade(cap_low, cap_high, 0, cap_tall, .28, glow=.06, rim=.5, spec=.45)
    hood = spin(lambda v, a: cap_wide * max(0, 1 - v ** (2.2 - bell * 3)) ** .5 * (1 + bell * math.exp(-v / .14) - .1 * math.exp(-v / .03)), cap_tall, red, (0, 0, tall - .06), around=56, up=34, ease=1.35)
    group(rig, 'cap', hood, spin(lambda v, a: (.3 + .5 * v) * cap_wide * 1.18 * (1 + .025 * math.cos(a * 24)), .1, mat(gills, .6), (0, 0, tall - .13), around=96, up=6))
    top = Skin(hood)
    for a, u, r in spot_list:
        group(rig, 'cap', top.sheet(top.round((0, 0, tall + .1), a, u), oval(r), mat(spots, .45), .035))
    group(rig, 'cap', shine(top, top.round((0, 0, tall + .1), -48, 36), .09, 30))
    if frill:
        group(rig, 'body', spin(lambda v, a: .4 + .12 * (1 - v) * (1 + .3 * math.cos(a * 9)), .12, mat(stem_high, .5), (0, 0, tall - .16), around=72, up=8, deep=.92))
    for name, side in (('R', -1), ('L', 1)):
        rig.bone(f'leg{name}', 'root', (side * .2, 0, .2))
        group(rig, f'leg{name}', melt([ball((side * .23, 0, .12), (.16, .17, .13), mat(feet, .5)), ball((side * .25, -.13, .085), (.15, .17, .085), mat(feet, .5))], mat(feet, .5), .03, 4))
        rig.bone(f'arm{name}', 'body', (side * .42, 0, .72))
        if arms:
            group(rig, f'arm{name}', limb((side * .4, 0, .7), (side * .62, -.08, .52), .1, .1, mat(stem_low, .5)), melt([ball((side * .67, -.16, .44), (.155, .16, .145), mat(stem_low, .5)), limb((side * .6, -.27, .5), (side * .56, -.29, .43), .055, .05, mat(stem_low, .5))], mat(stem_low, .5), .025, 3))
    return rig


def cap_shambler():
    return toadstool('#ff5a3c', '#e01f35', '#ffd7a8', '#fff8e6', spot_list=((-25, 32, .13), (28, 22, .1), (2, 62, .14), (-72, 24, .12), (72, 38, .12), (-120, 40, .13), (-48, 4, .07), (5, 6, .07), (55, 4, .06), (150, 40, .14), (-150, 14, .1)))


def spore_bud():
    rig = toadstool('#ff8fe0', '#8a3fe0', '#ffc9f2', '#d8ff6a', '#e7c9ff', '#fff2ff', .66, .92, .06, .72, arms=False, frill=False, iris='#6a22b8', feet='#b07ae8', slant=14, shut=.22, spot_list=((-28, 30, .1), (26, 40, .12), (0, 8, .065), (-70, 45, .1), (70, 15, .08), (-60, 8, .06), (-120, 30, .1), (10, 74, .09), (130, 40, .1)))
    lime = mat('#d8ff6a', .3, 0, .35)
    for i, (x, y, z, r) in enumerate(((-.72, -.1, 1.3, .07), (.74, -.1, 1.05, .055), (.58, .1, 1.66, .065), (-.5, 0, 1.68, .045))):
        rig.bone(f'spore{i}', 'root', (x, y, z))
        group(rig, f'spore{i}', ball((x, y, z), r, lime))
    return rig


def shroom_idle(t):
    up = wave(t)
    drift = {f'spore{i}': {'loc': (.03 * wave(t, i * .3), 0, .06 * wave(t, i * .27))} for i in range(4)}
    return {'body': {'scale': squash(1 + .025 * up)}, 'cap': {'rot': (1.5 * wave(t, -.15), 3 * wave(t, .1), 0), 'scale': squash(1 + .03 * wave(t, -.12))}, 'armL': {'rot': (0, -5 * up, 0)}, 'armR': {'rot': (0, 5 * up, 0)}, **drift}


def shroom_walk(t):
    step, beat = wave(t), abs(math.cos(t * TAU))
    return {'root': {'loc': (0, 0, .05 * beat)}, 'body': {'rot': (4, 8 * step, 4 * step)}, 'cap': {'rot': (0, -10 * wave(t, -.08), 0), 'scale': squash(.96 + .06 * beat)}, 'legL': {'rot': (-34 * step, 0, 0), 'loc': (0, 0, .07 * max(0, step))}, 'legR': {'rot': (34 * step, 0, 0), 'loc': (0, 0, .07 * max(0, -step))}, 'armL': {'rot': (30 * step, 0, 0)}, 'armR': {'rot': (-30 * step, 0, 0)}}


def shroom_attack(t):
    """Rears back and butts with the heavy cap; loose spores burst out."""
    lean = keys(t, (0, 0), (F[2], -17), (F[3], 36), (F[4], 30), (F[5], 4), (F[6], -4), (1, 0))
    size = keys(t, (0, 1), (F[2], 1.08), (F[3], .9), (F[4], .9), (F[5], 1.05), (1, 1))
    burst = keys(t, (0, 0), (F[2], -.1), (F[3], .8), (F[4], 1), (F[6], .2), (1, 0))
    spores = {f'spore{i}': {'loc': (x * burst, 0, z * burst), 'scale': 1 + .8 * max(0, burst)} for i, (x, z) in enumerate(((-.05, .12), (.06, .1), (.12, .05), (-.1, .06)))}
    return {'>': keys(t, (0, 0), (F[2], -.06), (F[3], .0), (F[4], .0), (1, 0)), 'body': {'rot': (lean * .5, lean * .7, 0), 'scale': squash(size)}, 'cap': {'scale': squash(1 + (size - 1) * 1.4), 'rot': (0, lean * .2, 0)}, 'armL': {'rot': (lean * 1.6, 0, 0)}, 'armR': {'rot': (lean * 1.6, 0, 0)}, **spores}


SHROOM = {'idle': shroom_idle, 'walk': shroom_walk, 'attack': shroom_attack}


def bloom_leech():
    """An arched leech whose head is a flower: petals for a mane, good teeth, neat cream stitches."""
    rig = Critter(yaw=10, shift=-0.1)
    rig.bone('body', 'root', (0, .3, 0))
    rig.bone('head', 'body', (0, -.32, .92))
    skin_ = fade('#b9f5c0', '#1fb58d', .05, .95, .3, glow=.08, rim=.5, spec=.4)
    path = [((0, 1.18, .1), .1), ((0, 1.0, .14), .16), ((0, .8, .24), .22), ((0, .58, .42), .26), ((0, .32, .55), .29), ((0, .04, .5), .3), ((0, -.16, .36), .31), ((0, -.3, .3), .3)]
    rings = melt([ball(at, (r, r * .86, r), skin_) for at, r in path] + [ball((0, -.36, .5), (.27, .27, .3), skin_), ball((0, -.36, .75), (.24, .24, .3), skin_), ball((0, -.12, .1), (.42, .4, .1), skin_), ball((0, .95, .06), (.24, .34, .07), skin_)], skin_, .03, 3)
    group(rig, 'body', rings)
    skin = Skin(rings)
    thread = mat('#fff3d0', .5)
    for spot in ((-.9, .34, .62), (-.9, .62, .46), (-.9, .86, .27), (-.9, .06, .56), (.9, .3, .62), (.9, .6, .46)):
        side = 1 if spot[0] > 0 else -1
        at, normal, _, _ = skin.tree.ray_cast(Vector((side * 5, spot[1], spot[2])), Vector((-side, 0, 0)))
        if at is not None:
            for turn in (45, -45):
                group(rig, 'body', skin.sheet((at, normal), oval(.022, .1), thread, .022, turn=turn))
    face = Vector((0, -.5, 1.02))
    look = Vector((0, -1, .1)).normalized()
    pink = fade('#ff3f8d', '#ffb3d6', 0, 1, .4)
    up, side = Vector((0, .1, 1)).normalized(), Vector((1, 0, 0))
    for ring, (n, reach, wide_, color, back) in enumerate(((8, .62, .2, '#f0327f', .1), (8, .5, .17, '#ff86b8', .03))):
        for i in range(n):
            a = (i + ring * .5) / n * TAU
            out = side * math.cos(a) + up * math.sin(a)
            foot = face - look * back + out * .16
            group(rig, 'head', leaf(foot, foot + out * reach * .8 + look * (.02 + ring * .1), wide_, mat(color, .42), up=look, cup=.35, fat=.6, thick=.045))
    head = ball(face, (.37, .26, .36), fade('#ffb62e', '#ffe873', -.9, .5, .35, glow=.06))
    group(rig, 'head', head)
    skull = Skin(head)
    group(rig, 'head', pair(skull, .15, 1.15, .125, iris='#7a1650', ring='#c2185b', lid='#ffa51f', shut=.28, slant=22, look=(.12, -.02)))
    group(rig, 'head', mouth(skull, .02, .95, .17, .13, .16, fangs=(-.6, 0, .6), low=(-.3, .3), size=.62, inside='#7a1240'))
    leaves = mat('#2f9d3f', .5)
    group(rig, 'head', leaf((-.1, -.3, .8), (-.55, -.42, .62), .13, leaves, up=(0, -.6, 1)), leaf((.1, -.3, .8), (.55, -.42, .62), .13, leaves, up=(0, -.6, 1)))
    return rig


def leech_idle(t):
    up = wave(t)
    return {'body': {'scale': (1 - .02 * up, 1 - .03 * up, 1 + .05 * up)}, 'head': {'rot': (4 * wave(t, .1), 6 * wave(t, .25), 0), 'scale': 1 + .02 * wave(t, .3)}}


def leech_walk(t):
    bunch = wave(t)
    return {'>': .05 * wave(t, .25), 'body': {'scale': (1 - .04 * bunch, 1 - .16 * bunch, 1 + .13 * bunch)}, 'head': {'rot': (9 * wave(t, .2), 0, 0)}}


def leech_attack(t):
    rear = keys(t, (0, 0), (F[2], .26), (F[3], -.26), (F[4], -.21), (F[6], .04), (1, 0))
    size = keys(t, (0, 1), (F[2], 1.13), (F[3], .9), (F[4], .88), (F[5], 1.05), (1, 1))
    nod = keys(t, (0, 0), (F[2], -22), (F[3], 14), (F[4], 18), (1, 0))
    return {'>': keys(t, (0, 0), (F[2], -.1), (F[3], .06), (F[4], .08), (1, 0)), 'body': {'scale': squash(size), 'slant': (0, rear)}, 'head': {'rot': (nod, 0, 0), 'scale': keys(t, (0, 1), (F[2], .92), (F[3], 1.14), (F[4], 1.08), (1, 1))}}


LEECH = {'idle': leech_idle, 'walk': leech_walk, 'attack': leech_attack}


def root_creeper():
    """A knot of roots with a lit hollow for a face, walking on its own vines."""
    rig = Critter(yaw=-8, rise=0.04)
    rig.bone('body', 'root', (0, 0, .62))
    bark = fade('#8a4f2c', '#c98548', .3, 1.25, .6, rim=.4)
    knots = [ball((0, 0, .86), (.44, .4, .46), bark), ball((-.2, -.06, 1.14), (.24, .24, .22), bark), ball((.22, .02, 1.12), (.22, .22, .24), bark), limb((-.2, 0, 1.2), (-.34, .04, 1.52), .13, .05, bark), limb((.22, 0, 1.2), (.42, .04, 1.44), .12, .045, bark), limb((0, .05, 1.2), (.05, .1, 1.62), .13, .05, bark)]
    for a in (0, 1.2, 2.5, 3.7, 5):
        knots.append(limb((math.cos(a) * .4, math.sin(a) * .36, .6), (math.cos(a + .8) * .36, math.sin(a + .8) * .33, 1.12), .1, .08, bark))
    body = melt(knots, bark, .03, 5)
    group(rig, 'body', body)
    skin = Skin(body)
    group(rig, 'body', pair(skin, .18, .98, .165, iris='#3f8a1c', ring='#1f5212', white='#f6ff9e', lid='#a9683a', shut=.3, slant=24, look=(.14, 0), glow=.25), mouth(skin, .02, .74, .22, .13, .2, fangs=(-.55, 0, .55), size=.75, tongue=None, inside='#4a1a22'))
    for i, a in enumerate((-62, -22, 26, 66, 130, 230)):
        out = Vector((math.sin(math.radians(a)), -math.cos(math.radians(a)), 0))
        reach = .8 if abs(a) < 100 else .7
        rig.vine(f'leg{i}', 'body', [out * .24 + Vector((0, 0, .66)), out * .48 + Vector((0, 0, .72)), out * .66 + Vector((0, 0, .42)), out * .7 + Vector((0, 0, .1)), out * reach + Vector((0, 0, .055)), out * (reach + .16) + Vector((0, 0, .1))], .105, bark, [1.25, 1.15, 1, .85, .6, .25])
    green, light = fade('#2f9a35', '#8be04a', 1.2, 1.8, .45), mat('#6fcf3f', .45)
    for foot, tip, wide_, tone in (((-.34, .04, 1.5), (-.72, -.12, 1.72), .15, green), ((-.34, .04, 1.5), (-.3, -.05, 1.92), .13, light), ((.42, .04, 1.42), (.8, -.12, 1.56), .14, green), ((.42, .04, 1.42), (.5, -.04, 1.8), .12, light), ((.05, .1, 1.6), (-.12, -.06, 1.96), .14, green), ((.05, .1, 1.6), (.26, -.06, 1.94), .14, light)):
        rig.bone(f'leaf{tip[0]}', 'body', foot)
        group(rig, f'leaf{tip[0]}', leaf(foot, tip, wide_, tone, up=(0, -1, .4)))
    return rig


def creeper_idle(t):
    up = wave(t)
    return {'body': {'loc': (0, 0, .015 * up), 'scale': squash(1 + .02 * up)}, **{f'leaf{x}': {'rot': (0, 6 * wave(t, i * .13), 0)} for i, x in enumerate((-.72, -.3, .8, .5, -.12, .26))}}


def creeper_walk(t):
    legs = {f'~leg{i}': {'pull': (.0, -.16 * wave(t, (i % 2) * .5), .13 * max(0, wave(t, .25 + (i % 2) * .5)))} for i in range(6)}
    return {'body': {'loc': (0, 0, .03 * wave(t * 2)), 'rot': (3, 4 * wave(t), 0)}, **legs}


def creeper_attack(t):
    lean = keys(t, (0, 0), (F[2], -14), (F[3], 14), (F[4], 12), (1, 0))
    whip = keys(t, (0, 0), (F[2], -.7), (F[3], 1), (F[4], .8), (F[6], .1), (1, 0))
    high = max(0, 1 - abs(whip)) * (1 if .2 < t < .8 else 0)
    grab = {'pull': (.28 * whip, -.3 * max(0, whip), .75 * abs(min(0, whip)) + .42 * max(0, whip) + .5 * high)}
    return {'>': keys(t, (0, 0), (F[2], -.1), (F[3], .06), (F[4], .06), (1, 0)), 'body': {'rot': (lean, lean * .5, 0)}, '~leg1': grab, '~leg2': grab, **{f'leaf{x}': {'rot': (-lean, 0, 0)} for x in (-.72, -.3, .8, .5, -.12, .26)}}


CREEPER = {'idle': creeper_idle, 'walk': creeper_walk, 'attack': creeper_attack}


def thorn_sprout():
    """A seedling that picked a fight: two leaf blades, a crown of thorns."""
    rig = Critter(yaw=-10)
    rig.bone('body', 'root', (0, 0, .2))
    rig.bone('face', 'body', (0, -.4, .7))
    rig.bone('cap', 'body', (0, 0, 1.2))
    hide = fade('#e9f77c', '#4db534', .2, 1.05, .35, glow=.06, rim=.45)
    bulb = spin(lambda v, a: .52 * (math.sin(min(1, v * 1.12 + .06) ** .8 * math.pi) ** .62 if v < .85 else .52 * ((1 - v) / .15) ** .5 + .02) * (1 + .025 * math.cos(a * 8)), 1.16, hide, (0, 0, .14), around=64, up=36, deep=.94)
    body = melt([ball((0, 0, .58), (.52, .48, .44), hide), ball((0, 0, .9), (.36, .34, .34), hide), limb((0, 0, 1.1), (0, 0, 1.26), .16, .07, hide)], hide, .03, 7)
    bpy.data.objects.remove(bulb)
    group(rig, 'body', body)
    skin = Skin(body)
    group(rig, 'face', pair(skin, .2, .76, .17, iris='#9a3412', ring='#5e1c08', lid='#3f9f2c', shut=.26, slant=26, look=(.14, 0)), mouth(skin, .03, .5, .2, .13, .24, skew=.08, fangs=(-.5, .5), size=.8))
    red = fade('#7fcf3a', '#ff5a4a', 0, 1, .35)
    for a, u, long_ in ((-72, 14, .24), (74, 14, .24), (-100, 42, .24), (100, 42, .24), (-60, -20, .16), (62, -20, .16), (180, 20, .24), (-52, 58, .17), (52, 58, .17)):
        at, normal = skin.round((0, 0, .62), a, u)
        group(rig, 'body', spike(at - normal * .04, at + normal * long_, .075, mat('#ff6a4d', .35)))
    leaf_dark, leaf_light = mat('#2f9a35', .45), mat('#8be04a', .45)
    for tip, wide_, tone in (((-.36, -.06, 1.72), .15, leaf_dark), ((.36, -.04, 1.72), .15, leaf_dark), ((0, -.14, 1.88), .17, leaf_light), ((.05, .3, 1.7), .15, leaf_dark)):
        group(rig, 'cap', leaf((0, 0, 1.2), tip, wide_, tone, up=(0, -1, .3)))
    for name, side in (('R', -1), ('L', 1)):
        rig.bone(f'arm{name}', 'body', (side * .42, -.08, .74))
        hand = Vector((side * .72, -.24, .62))
        group(rig, f'arm{name}', tube([(side * .4, -.06, .74), (side * .56, -.1, .74), hand], .065, leaf_dark), leaf(hand - Vector((side * .04, 0, .06)), hand + Vector((side * .2, -.22, .62)), .15, fade('#2f9a35', '#b6f060', .6, 1.2, .35), up=(side * -.2, -1, -.2), cup=.2, fat=.55, thick=.05), ball(hand, .085, leaf_dark))
        rig.bone(f'leg{name}', 'root', (side * .2, 0, .24))
        root_ = mat('#a9683a', .6)
        group(rig, f'leg{name}', limb((side * .2, 0, .24), (side * .24, -.03, .1), .09, .1, root_), *[limb((side * .24, -.03, .08), (side * .24 + d * .16, -.2 + abs(d) * .05, .045), .07, .035, root_) for d in (-1, 0, 1)])
    return rig


def blade_attack(t):
    """Two quick cuts with the leaf blades."""
    lean = keys(t, (0, 0), (F[2], -12), (F[3], 14), (F[5], 13), (1, 0))
    first = keys(t, (0, 0), (F[2], -62), (F[3], 88), (F[4], 60), (F[6], 0), (1, 0))
    second = keys(t, (0, 0), (F[3], -58), (F[4], 40), (F[5], 86), (F[6], 20), (1, 0))
    return {'>': keys(t, (0, 0), (F[2], -.1), (F[3], .1), (F[5], .12), (1, 0)), 'body': {'rot': (lean, 0, keys(t, (0, 0), (F[2], -24), (F[3], 26), (F[5], -16), (1, 0)))}, 'cap': {'rot': (-lean, 0, 0)}, 'armR': {'rot': (first, 0, first * .4)}, 'armL': {'rot': (second, 0, -second * .4)}, 'legL': {'rot': (lean, 0, 0)}, 'legR': {'rot': (-lean, 0, 0)}}


SPROUT = {'idle': shroom_idle, 'walk': shroom_walk, 'attack': blade_attack}


# --- Great mouths ----------------------------------------------------------------------------

def great_maw(lower, upper, inside, wide=.92, high=.62, jaw=.46, teeth=9, tooth=.2, iris='#ffb21c', ring='#8a3d10', lid='#3f9f2c', eye_size=.18, slant=24, throat=None, tongue=TONGUE, gap=14):
    """A creature that is mostly jaws. Bones: body, jaw (lower), head (upper, hinged at the back)."""
    rig = Critter(yaw=-6, rise=0.05)
    base = .16
    hinge = base + jaw + .04
    rig.bone('body', 'root', (0, 0, 0))
    rig.bone('jaw', 'body', (0, .5, hinge - .1))
    rig.bone('head', 'body', (0, wide * .62, hinge))
    deep = .92
    bowl = spin(lambda v, a: wide * math.sin(min(1, .25 + v * .75) * math.pi / 2) ** .8 * (1 if v < .93 else 1 - (v - .93) * .9), jaw, lower, (0, 0, base), deep=deep)
    group(rig, 'jaw', bowl, ball((0, 0, base + jaw - .015), (wide * .86, wide * .86 * deep, .05), mat(inside, .5)))
    if tongue:
        group(rig, 'jaw', melt([ball((0, -.2, base + jaw + .02), (wide * .42, wide * .55, .1), mat(tongue, .35)), ball((0, -wide * .62, base + jaw + .045), (wide * .34, wide * .26, .08), mat(tongue, .35))], mat(tongue, .35), .03, 5))
    crown = spin(lambda v, a: wide * 1.03 * max(0, 1 - v ** 2.4) ** .5 * (1 if v > .06 else .95 + v * .8), high, upper, (0, 0, hinge), deep=deep, ease=1.2)
    group(rig, 'head', crown, ball((0, 0, hinge + .01), (wide * .9, wide * .9 * deep, .05), mat(inside, .5)))
    group(rig, 'body', ball((0, .16, hinge), (wide * .84, wide * .7, .3), mat(inside, .6)))
    if throat:
        group(rig, 'body', ball((0, .1, hinge + .12), (wide * .62, wide * .5, .34), mat(throat, .5, 0, .55)))
    ivory = fade('#ffd98a', IVORY, 0, .1, .3)
    for i in range(teeth):
        a = math.radians(-84 + 168 * i / (teeth - 1))
        big = tooth * (1.25 if i in (1, teeth - 2) else .72 if i % 2 == 0 else .95)
        x, y = math.sin(a) * wide * .93, -math.cos(a) * wide * .93 * deep
        group(rig, 'head', spike((x, y, hinge + .05), (x * 1.02, y * 1.02, hinge - big), tooth * .4, mat(IVORY, .28)))
        a += math.radians(84 / (teeth - 1))
        if i < teeth - 1:
            big = tooth * (1.35 if i in (1, teeth - 3) else .8)
            x, y = math.sin(a) * wide * .9, -math.cos(a) * wide * .9 * deep
            group(rig, 'jaw', spike((x, y, hinge - .09), (x * 1.02, y * 1.02, hinge - .04 + big), tooth * .42, mat(IVORY, .28)))
    skin = Skin(crown)
    z = hinge + high * .52
    group(rig, 'head', pair(skin, wide * .36, z, eye_size, iris=iris, ring=ring, lid=lid, shut=.34, slant=slant, look=(.12, -.06), white='#fff6d8'))
    rig.gap = gap
    return rig, skin, bowl, hinge


def moss_maw():
    """Old Mossjaw: a boulder with a garden on its back and a very good set of teeth."""
    stone = fade('#7f93a8', '#b9c8d6', .1, .6, .6)
    green = fade('#3da336', '#93dd48', .1, .6, .6)
    rig, skin, bowl, hinge = great_maw(stone, green, '#6b1535', .86, .66, .42, 9, .2, iris='#ffb21c', lid='#2f8a30', eye_size=.185)
    tones = [mat('#4db53a', .55), mat('#74cc3f', .55), mat('#9be04c', .55)]
    for row, (up, n, long_) in enumerate(((2, 15, .22), (24, 13, .24), (46, 10, .24), (68, 6, .22))):
        for i in range(n):
            a = -180 + 360 * (i + row * .5) / n
            shown = ((a + 180) % 360) - 180
            if abs(shown) < (72, 52, 46, 0)[row]:
                continue
            at, normal = skin.round((0, 0, hinge), a, up)
            down = (Vector((0, 0, -1)) + normal * (.55 + .2 * row)).normalized()
            group(rig, 'head', leaf(at + Vector((0, 0, .06)), at + down * long_ + normal * .02, .1, tones[(i + row) % 3], up=normal, cup=.4, thick=.05))
    petals = mat('#ffffff', .5)
    for a, u, color in ((-58, 52, '#ff7fb0'), (40, 62, '#ffffff'), (-10, 74, '#ffd23f')):
        at, normal = skin.round((0, 0, hinge), a, u)
        at += normal * .06
        side = normal.cross(Vector((0, 1, 0))).normalized()
        upward = side.cross(normal)
        for i in range(5):
            b = i / 5 * TAU
            group(rig, 'head', ball(at + (side * math.cos(b) + upward * math.sin(b)) * .075, .052, mat(color, .45)))
        group(rig, 'head', ball(at + normal * .035, .045, mat('#ffb62e' if color != '#ffd23f' else '#ff8a1f', .4)))
    low = Skin(bowl)
    for a, u, r in ((-50, -8, .12), (30, -14, .1), (62, -2, .09), (-8, -18, .08)):
        group(rig, 'jaw', low.sheet(low.round((0, 0, .5), a, u), oval(r, r * .6), mat('#6fc23c', .7), .04))
    for name, side in (('R', -1), ('L', 1)):
        rig.bone(f'leg{name}', 'root', (side * .4, 0, .25))
        group(rig, f'leg{name}', melt([ball((side * .44, -.1, .15), (.26, .32, .16), mat('#8c9fb3', .6))] + [ball((side * .44 + d * .15, -.38 + abs(d) * .05, .08), (.09, .1, .08), mat('#8c9fb3', .6)) for d in (-1, 0, 1)], mat('#8c9fb3', .6), .03, 4))
    return rig


def grave_maw():
    """The burrower that eats everything: horns, a ridge of crystal, cold light in its throat."""
    low = fade('#5a3fb0', '#8d6bf0', .1, .8, .45, glow=.06, rim=.45)
    high = fade('#7c56ea', '#4a349c', 0, .85, .42, glow=.06, rim=.5)
    rig, skin, bowl, hinge = great_maw(low, high, '#2a1a5e', 1.12, .86, .6, 9, .32, iris='#36f0d0', ring='#0f8f88', lid='#3f2c8c', eye_size=.21, throat='#2ff0d2', tongue='#ff6fae', slant=26)
    for side in (-1, 1):
        group(rig, 'head', tube([(side * .62, -.1, hinge + .6), (side * .98, -.12, hinge + .78), (side * 1.14, -.24, hinge + 1.06), (side * .98, -.42, hinge + 1.32)], .19, mat('#fff0cf', .4), [1.15, 1, .66, .12]),
              lathe((side * .7, -.1, hinge + .64), [(.2, -.05), (.235, 0), (.2, .06)], gilt(), (0, side * 62, 0)))
    # A ridge of glowing crystal down its back, the same cold light as in its throat.
    gem = fade('#139fc0', '#4fe8d8', hinge + .8, hinge + 1.7, .15, glow=.12, rim=.25)
    for foot, tip, r in (((0, .05, .72), (0, .1, 1.62), .2), ((-.24, .12, .7), (-.36, .2, 1.32), .15), ((.25, .12, .7), (.4, .2, 1.26), .15), ((-.5, .3, .58), (-.76, .42, 1.12), .15), ((.52, .3, .58), (.8, .42, 1.08), .14), ((.06, .45, .66), (.1, .7, 1.36), .17)):
        group(rig, 'head', crystal(Vector(foot) + Vector((0, 0, hinge)), Vector(tip) + Vector((0, 0, hinge)), r, gem))
    paw = mat('#7552e0', .45)
    rig.shift, rig.rise = -.16, .19
    for name, side in (('R', -1), ('L', 1)):
        rig.bone(f'arm{name}', 'root', (side * .95, .1, .7))
        group(rig, f'arm{name}', melt([limb((side * .92, .15, .62), (side * 1.3, -.12, .6), .2, .2, paw), limb((side * 1.3, -.12, .6), (side * 1.22, -.55, .2), .2, .23, paw), ball((side * 1.2, -.66, .17), (.29, .27, .17), paw)], paw, .035, 5), *[spike((side * 1.2 + d * .19, -.84 + abs(d) * .06, .16), (side * 1.2 + d * .23, -1.1 + abs(d) * .06, .04), .085, mat(IVORY, .3)) for d in (-1, 0, 1)])
    earth = fade('#8a5a38', '#c08a54', 0, .3, .8)
    group(rig, 'root', melt([ball((0, .05, .06), (1.0, .82, .17), earth)] + [ball((math.sin(a) * .92, -math.cos(a) * .74, .08), r, earth) for a, r in ((-1.5, .17), (-1, .14), (-.5, .18), (0, .13), (.45, .17), (.95, .14), (1.5, .18), (2.4, .17), (3.4, .15))], earth, .035, 4))
    return rig


def _bite(rest):
    def idle(t):
        up = wave(t)
        return {'body': {'scale': (1, 1, 1 + .02 * up)}, 'head': {'rot': (-rest - 2.5 * up, 0, 0)}, 'jaw': {'rot': (1.5 * up, 0, 0)}, 'armL': {'rot': (1.5 * up, 0, 0)}, 'armR': {'rot': (-1.5 * up, 0, 0)}}

    def walk(t):
        step, beat = wave(t), abs(math.cos(t * TAU))
        return {'root': {'loc': (0, 0, .05 * beat)}, 'body': {'rot': (0, 5 * step, 5 * step)}, 'head': {'rot': (-rest - 8 * (1 - beat), 0, 0)}, 'legL': {'rot': (-26 * step, 0, 0), 'loc': (0, 0, .07 * max(0, step))}, 'legR': {'rot': (26 * step, 0, 0), 'loc': (0, 0, .07 * max(0, -step))}, 'armL': {'rot': (-11 * step, 0, 0)}, 'armR': {'rot': (11 * step, 0, 0)}}

    def attack(t):
        open_ = keys(t, (0, rest), (F[2], 42), (F[3], 1), (F[4], 0), (F[5], rest + 5), (1, rest))
        reach = keys(t, (0, 0), (F[2], -.1), (F[3], .1), (F[4], .12), (1, 0))
        size = keys(t, (0, 1), (F[2], 1.03), (F[3], .95), (F[4], .9), (F[5], 1.03), (1, 1))
        arm = keys(t, (0, 0), (F[2], -26), (F[3], 14), (F[4], 12), (1, 0))
        return {'>': reach, 'body': {'scale': squash(size), 'rot': (keys(t, (0, 0), (F[2], -7), (F[3], 8), (F[4], 7), (1, 0)), 0, 0)}, 'head': {'rot': (-open_, 0, 0)}, 'jaw': {'rot': (open_ * .22 - rest * .22, 0, 0)}, 'armL': {'rot': (arm, 0, 0)}, 'armR': {'rot': (arm, 0, 0)}}

    def skill(t):
        open_ = keys(t, (0, rest), (F[2], 47), (F[3], 0), (F[4], -2), (F[5], rest + 7), (1, rest))
        reach = keys(t, (0, 0), (F[2], -.03), (F[3], .06), (F[4], .07), (1, 0))
        size = keys(t, (0, 1), (F[2], 1.05), (F[3], .94), (F[4], .90), (F[5], 1.04), (1, 1))
        arm = keys(t, (0, 0), (F[2], -36), (F[3], 18), (F[4], 15), (1, 0))
        return {'>': reach, 'body': {'scale': squash(size), 'rot': (keys(t, (0, 0), (F[2], -6), (F[3], 7), (F[4], 6), (1, 0)), 0, 0)}, 'head': {'rot': (-open_, 0, 0)}, 'jaw': {'rot': (open_ * .24 - rest * .24, 0, 0)}, 'armL': {'rot': (arm, 0, 0)}, 'armR': {'rot': (arm, 0, 0)}}
    return {'idle': idle, 'walk': walk, 'attack': attack, 'skill': skill}


MAW, GRAVE = _bite(15), _bite(21)


# --- Bugs ------------------------------------------------------------------------------------

def bug_legs(rig, material, foot, hips, reach=.5, knee=.16, thick=.055, lift=.3, parent='root'):
    """Six bent legs, one bone each: leg0..2 on the figure's right, leg3..5 on its left."""
    for s_, side in enumerate((-1, 1)):
        for i, (x, y, z) in enumerate(hips):
            name = f'leg{s_ * 3 + i}'
            rig.bone(name, parent, (side * x, y, z))
            sweep = (-.24, 0, .24)[i]
            bend = (side * (x + reach * .55), y + sweep * .5, z + knee)
            tip = (side * (x + reach), y + sweep, .035)
            group(rig, name, limb((side * x * .7, y, z), bend, thick * 1.15, thick, material), limb(bend, tip, thick, thick * .75, material), ball((tip[0], tip[1] - .03, .045), (thick * 1.2, thick * 1.5, .045), foot))


def feelers(rig, bone, at, tip, material, bulb=None, thick=.028, gap=.12):
    for side in (-1, 1):
        x, y, z = at
        end = (side * tip[0], tip[1], tip[2])
        rig.vine(f'feel{side}', bone, [(side * gap, y, z), (side * (gap + (tip[0] - gap) * .3), (y + tip[1]) / 2, z + (tip[2] - z) * .7), end], thick, material, [1.2, 1, .7])


def mandibles(rig, bone, at, material, size=.2, gap=.11):
    for name, side in (('R', -1), ('L', 1)):
        x, y, z = at[0] + side * gap, at[1], at[2]
        rig.bone(f'jaw{name}', bone, (x, y, z))
        group(rig, f'jaw{name}', tube([(x, y + .04, z), (x + side * size * .55, y - size * .5, z - .02), (x + side * size * .3, y - size * 1.1, z - .04), (x - side * size * .25, y - size * 1.3, z - .04)], size * .3, material, [1, 1.05, .7, .15]))


def pebble_beetle():
    """A beetle wearing a dry-stone wall."""
    rig = Critter(yaw=10, rise=0.05)
    rig.bone('body', 'root', (0, 0, .2))
    rig.bone('head', 'body', (0, -.45, .42))
    teal = fade('#ffcf7a', '#f08a2c', .15, .6, .35, glow=.06)
    face = melt([ball((0, -.5, .45), (.36, .3, .3), teal), ball((0, .05, .32), (.6, .66, .2), teal)], teal, .03, 5)
    group(rig, 'body', face)
    stones = [mat(c, .5) for c in ('#93a7c4', '#b7c6dc', '#7c90b0', '#a5b6cf')]
    core = ball((0, .12, .5), (.6, .6, .46), stones[2])
    group(rig, 'body', core)
    dome_ = Skin(core)
    for i, (a, u, r) in enumerate(((-28, 34, .22), (24, 38, .24), (-78, 22, .23), (-62, 58, .2), (78, 24, .23), (62, 60, .2), (0, 78, .24), (-125, 28, .24), (125, 28, .24), (180, 40, .26), (-112, 62, .19), (110, 62, .19), (-2, 12, .15), (-50, 2, .15), (50, 4, .15))):
        at, normal = dome_.round((0, .12, .42), a, u)
        stone = ball(at, (r, r * .92, r * .5), stones[i % 4])
        stone.rotation_mode = 'QUATERNION'
        stone.rotation_quaternion = normal.to_track_quat('Z', 'Y')
        group(rig, 'body', stone)
    for x, y, z, r in ((-.2, -.2, .98, .09), (.26, .0, 1.02, .08), (.05, .15, 1.06, .1)):
        group(rig, 'body', ball((x, y, z), (r * 1.3, r * 1.2, r * .6), mat('#7ccf3e', .7)))
    skin = Skin(face)
    group(rig, 'body', pair(skin, .16, .53, .135, iris='#5a2a10', ring='#8a3d10', lid='#d9701c', shut=.32, slant=20, look=(.14, 0)), frown(skin, .02, .34, .12, -.3, .02))
    for side in (-1, 1):
        at = skin.front(side * .07, .33)[0]
        group(rig, 'body', spike(at, at + Vector((0, -.04, .09)), .035, mat(IVORY, .3)))
    feelers(rig, 'body', (0, -.6, .7), (.36, -.72, 1.0), mat('#b85a1a', .5), gap=.12)
    bug_legs(rig, mat('#d9701c', .45), mat('#8a3d10', .5), ((.42, -.32, .26), (.5, .05, .26), (.46, .4, .26)), .27, .14, .062)
    return rig


def red_scarab():
    """Polished lacquer and gold, with a horn like a trident."""
    rig = Critter(yaw=14, rise=0.08)
    rig.bone('body', 'root', (0, 0, .2))
    rig.bone('head', 'body', (0, -.5, .5))
    red = fade('#ff7a3d', '#e3122f', .25, .9, .16, glow=.08, rim=.5, spec=.5)
    under = mat('#5a2147', .4)
    group(rig, 'body', ball((0, .1, .36), (.58, .68, .24), under))
    for name, side in (('R', -1), ('L', 1)):
        rig.bone(f'shell{name}', 'body', (side * .1, -.3, .7))
        half = melt([ball((side * .19, .16, .5), (.42, .62, .47), red)], red, .025, 2)
        group(rig, f'shell{name}', half)
        skin = Skin(half)
        group(rig, f'shell{name}', *[skin.sheet(skin.round((side * .1, .16, .45), side * a, u), oval(r), mat('#ffc53d', .3, .2), .025) for a, u, r in ((62, 40, .1), (105, 48, .075), (70, 12, .06))], shine(skin, skin.round((side * .19, .16, .5), side * 30 if side > 0 else -36, 44), .08, 24))
    group(rig, 'body', tube([(0, -.42, .8), (0, -.2, .98), (0, .2, 1.0), (0, .6, .72), (0, .76, .4)], .04, gilt()), lathe((0, -.4, .54), [(.33, -.05), (.37, 0), (.33, .05)], gilt(), (78, 0, 0)))
    skull = ball((0, -.56, .48), (.35, .28, .3), fade('#8a2f5f', '#6a2352', -1, 1, .3, glow=.08))
    group(rig, 'head', skull)
    skin = Skin(skull)
    group(rig, 'head', pair(skin, .165, .53, .135, iris='#ffb21c', ring='#b04a08', lid='#e3122f', shut=.34, slant=24, look=(.14, 0), slit=True, white='#fff6d8'))
    group(rig, 'head', tube([(0, -.72, .7), (0, -.9, .86), (0, -.92, 1.1)], .065, gilt(), [1.3, 1, .7]), *[tube([(0, -.92, 1.04), (side * .14, -.93, 1.1), (side * .19, -.93, 1.27)], .048, gilt(), [1, .9, .2]) for side in (-1, 1)], spike((0, -.92, 1.08), (0, -.92, 1.32), .045, gilt()))
    mandibles(rig, 'head', (0, -.78, .33), gilt(), .15, .09)
    bug_legs(rig, under, gilt(), ((.42, -.34, .3), (.5, .05, .3), (.46, .42, .3)), .3, .16, .06)
    return rig


def mold_mite():
    """A fuzzy ball of spores on six quick feet."""
    rig = Critter(yaw=-6, rise=0.04)
    rig.bone('body', 'root', (0, 0, .3))
    fur = fade('#ffd9f4', '#b579f2', .3, 1.05, .75, glow=.08, rim=.6)
    lumps = [ball((0, 0, .68), (.6, .56, .5), fur)]
    for i in range(46):
        u = math.asin(1 - 2 * (i + .5) / 46)
        a = i * 2.39996
        way = Vector((math.sin(a) * math.cos(u), -math.cos(a) * math.cos(u), math.sin(u)))
        if way.y < -.45 and -.62 < way.z < .62:
            continue
        lumps.append(ball(Vector((0, 0, .68)) + Vector((way.x * .56, way.y * .52, way.z * .46)), .125, fur))
    body = melt(lumps, fur, .028, 3)
    group(rig, 'body', body)
    skin = Skin(body)
    group(rig, 'body', pair(skin, .21, .78, .2, iris='#177f6e', ring='#0b4d48', lid='#9a5be0', shut=.2, slant=16, look=(.14, 0)), mouth(skin, .02, .5, .19, .13, .22, fangs=(-.6, .6), size=.85))
    mint, cream = fade('#17b89a', '#7af0c8', -.2, .16, .35, glow=.1, rim=.5), mat('#fff1d6', .5)
    for i, (x, y, z, r, lean) in enumerate(((-.3, .05, 1.08, .2, -20), (.12, .12, 1.14, .26, 6), (.44, .0, .98, .15, 34), (-.56, .1, .84, .13, -56))):
        tilt = math.radians(lean)
        up = Vector((math.sin(tilt), 0, math.cos(tilt)))
        rig.bone(f'cap{i}', 'body', (x, y, z))
        top = Vector((x, y, z)) + up * r * 1.25
        cap = spin(lambda v, a, r=r: r * 1.12 * max(0, 1 - v ** 2.2) ** .5 * (1 + .1 * math.exp(-v / .1)), r * 1.0, mint, top, (0, lean, 0), around=32, up=16)
        spots = Skin(cap)
        group(rig, f'cap{i}', limb((x, y, z - .06), top, r * .42, r * .34, cream), cap, *[spots.sheet(spots.round(top + up * r * .3, a + lean * .5, u), oval(r * .2), cream, .02) for a, u in ((-30, 30), (35, 44), (4, 74), (-85, 40), (80, 22))])
    bug_legs(rig, mat('#8a4fd0', .45), mat('#6a35ae', .5), ((.36, -.28, .4), (.44, .02, .4), (.38, .3, .4)), .3, .08, .065)
    return rig


def mud_tick():
    """Round, striped and full of itself, with pincers in front."""
    rig = Critter(yaw=-4, rise=0.05)
    rig.bone('body', 'root', (0, 0, .3))
    rig.bone('head', 'body', (0, -.5, .45))
    dark, light = fade('#8a4a26', '#a85c2e', .2, 1.0, .35, glow=.06), mat('#ffd08a', .4)
    body = spin(lambda v, a: .74 * math.sin(max(.02, min(.98, v)) * math.pi) ** .55, .92, dark, (0, .1, .2), around=60, up=40, deep=.92)
    group(rig, 'body', body)
    skin = Skin(body)
    for x in (-.5, -.24, .24, .5):
        band = []
        for u in range(-20, 201, 14):
            way = Vector((0, -math.cos(math.radians(u)), math.sin(math.radians(u))))
            at, normal, _, _ = skin.tree.ray_cast(Vector((x, .1, .62)) + way * 4, -way)
            if at is not None:
                band.append(at - normal * .02)
        group(rig, 'body', tube(band, .06, light, [.3] + [1] * (len(band) - 2) + [.3]))
    group(rig, 'body', shine(skin, skin.round((0, .1, .66), -30, 44), .08, 28))
    face = fade('#ffb85c', '#f07f2e', .25, .75, .4, glow=.06)
    skull = melt([ball((0, -.52, .5), (.36, .27, .28), face)], face, .025, 2)
    group(rig, 'head', skull)
    front = Skin(skull)
    group(rig, 'head', pair(front, .165, .57, .15, iris='#5a2a10', ring='#8a3d10', lid='#d9621c', shut=.36, slant=22, look=(.14, 0)), frown(front, .02, .37, .12, .35, .02))
    mandibles(rig, 'head', (0, -.66, .36), mat('#6b2f24', .35), .32, .24)
    bug_legs(rig, mat('#d9621c', .45), mat('#7a3a1c', .5), ((.5, -.3, .36), (.58, .05, .36), (.5, .4, .36)), .3, .16, .066)
    return rig


def root_ant():
    """A forager in a leaf cap, jaws first."""
    rig = Critter(yaw=12, shift=-0.16, rise=0.02)
    rig.bone('body', 'root', (0, 0, .45))
    rig.bone('head', 'body', (0, -.35, .62))
    rig.bone('tail', 'body', (0, .3, .55))
    clay = fade('#ff9f5a', '#c94a2c', .25, 1.0, .28, glow=.08, rim=.5, spec=.45)
    group(rig, 'body', melt([ball((0, 0, .52), (.23, .3, .23), clay), ball((0, .28, .52), .13, clay), ball((0, -.3, .6), .14, clay)], clay, .025, 4))
    abdomen = melt([ball((0, .72, .66), (.36, .48, .36), clay), ball((0, .38, .55), .14, clay)], clay, .03, 5)
    group(rig, 'tail', abdomen)
    back = Skin(abdomen)
    for y in (.6, .84, 1.04):
        ring = []
        for a in range(0, 361, 15):
            way = Vector((math.cos(math.radians(a)), 0, math.sin(math.radians(a))))
            at, normal, _, _ = back.tree.ray_cast(Vector((0, y, .66)) + way * 3, -way)
            ring.append(at - way * .01)
        group(rig, 'tail', tube(ring, .028, mat('#8f2e22', .4)))
    group(rig, 'tail', shine(back, back.round((0, .72, .66), -80, 46), .07, 70))
    skull = melt([ball((0, -.6, .82), (.38, .33, .34), clay), ball((0, -.72, .66), (.27, .24, .18), clay)], clay, .025, 5)
    group(rig, 'head', skull)
    skin = Skin(skull)
    group(rig, 'head', pair(skin, .19, .87, .155, iris='#2f5f1a', ring='#1f3d10', lid='#b03c22', shut=.28, slant=20, look=(.1, 0), white='#fffbe0'), frown(skin, .0, .64, .1, .3, .018))
    mandibles(rig, 'head', (0, -.9, .6), mat('#7a2a22', .35), .22, .13)
    green = fade('#2f9a35', '#8be04a', 1.0, 1.4, .45)
    group(rig, 'head', leaf((0, -.3, 1.08), (.0, -1.0, 1.16), .24, green, up=(0, -.1, 1), cup=.5), leaf((0, -.42, 1.12), (.0, .1, 1.42), .15, green, up=(0, .5, 1)), tube([(0, -.4, 1.1), (0, -.38, 1.24), (.05, -.42, 1.34)], .03, mat('#7a5a2a')))
    feelers(rig, 'head', (0, -.8, 1.05), (.42, -1.05, 1.42), mat('#8f2e22', .4), gap=.17, thick=.032)
    bug_legs(rig, mat('#a83a26', .4), mat('#7a2a22', .5), ((.16, -.2, .48), (.18, .0, .46), (.16, .2, .48)), .42, .22, .052)
    return rig


def scrap_roach():
    """Armour from the tip: brass plates, a cog and a bolt that will not come off."""
    rig = Critter(yaw=16, shift=-0.06, rise=0.05)
    rig.bone('body', 'root', (0, 0, .25))
    rig.bone('head', 'body', (0, -.55, .4))
    rig.bone('cog', 'body', (-.05, .1, .86))
    brown = fade('#f0a35a', '#a85a2a', .1, .6, .35, glow=.06)
    group(rig, 'body', melt([ball((0, .15, .36), (.5, .85, .22), brown), ball((0, .8, .3), (.3, .3, .14), brown)], brown, .03, 3))
    for i, (y, r, z, tone) in enumerate(((.72, .42, .36, '#7fb4c9'), (.38, .52, .42, '#e8b84a'), (.02, .56, .46, '#9fc6d6'), (-.3, .5, .47, '#e8b84a'))):
        plate = spin(lambda v, a, r=r: r * max(0, 1 - v ** 2.4) ** .5 * (1 + .05 * math.exp(-v / .08)), r * .78, mat(tone, .28, .35), (0, y, z - .12), (12, 0, 0), around=40, up=18, deep=.72)
        group(rig, 'body', plate)
        skin = Skin(plate)
        group(rig, 'body', *[ball(skin.round((0, y, z), a, 34)[0], .038, mat('#fff0c0', .3, .3)) for a in (-75, -38, 38, 75)])
    at = Vector((-.08, .06, .86))
    teeth = []
    for i in range(32):
        a = i / 32 * TAU
        r = .31 if i % 4 in (0, 1) else .235
        teeth.append((math.cos(a) * r, math.sin(a) * r))
    group(rig, 'cog', moved([slab((0, 0, 0), teeth, .09, mat('#ff9a3c', .3, .35), bevel=.02), ball((0, -.03, 0), (.09, .07, .09), steel()), limb((0, -.02, 0), (0, .3, 0), .06, .06, steel())], tuple(at + Vector((0, 0, .06))), (-62, -8, 0)))
    skull = melt([ball((0, -.68, .42), (.34, .26, .27), brown)], brown, .025, 2)
    group(rig, 'head', skull)
    skin = Skin(skull)
    group(rig, 'head', pair(skin, .16, .48, .145, iris='#13808a', ring='#0b4a55', lid='#8a4a22', shut=.34, slant=20, look=(.12, 0)), mouth(skin, .02, .3, .13, .07, .15, fangs=(-.5, .5), size=.55, tongue=None))
    group(rig, 'head', lathe((.0, -.6, .6), [(.3, -.05), (.31, .02), (.2, .13), (0, .17)], mat('#9fc6d6', .28, .35), (16, 0, 0)), ball((0, -.62, .78), .05, mat('#ff9a3c', .3, .3)))
    feelers(rig, 'head', (0, -.72, .68), (.5, -.8, 1.14), mat('#a85a2a', .4), gap=.15, thick=.03)
    bug_legs(rig, mat('#c97a3c', .4), mat('#7a4020', .5), ((.36, -.3, .32), (.44, .1, .32), (.4, .5, .32)), .34, .14, .056)
    return rig


def _legs(t, swing=20, lift=.08):
    out = {}
    for i in range(6):
        phase = (i % 2) * .5 + (0 if i < 3 else .5)
        side = -1 if i < 3 else 1
        out[f'leg{i}'] = {'rot': (0, 0, side * swing * wave(t, phase)), 'loc': (0, 0, lift * max(0, wave(t, phase + .25)))}
    return out


def _sway(t, size=.07):
    return {f'~feel{side}': {'sway': (.05 * side, .05, size), 'phase': t + side * .08, 'curl': .3} for side in (-1, 1)}


def bug_idle(t):
    up = wave(t)
    caps = {f'cap{i}': {'rot': (0, 5 * wave(t, i * .21), 0)} for i in range(4)}
    return {'body': {'loc': (0, 0, .018 * up), 'scale': (1 + .012 * up, 1, 1 + .022 * up)}, 'head': {'rot': (-3 * wave(t, .15), 0, 3 * wave(t, .3))}, 'tail': {'rot': (3 * up, 0, 0)}, 'jawL': {'rot': (0, 0, 7 * wave(t, .1))}, 'jawR': {'rot': (0, 0, -7 * wave(t, .1))}, 'cog': {'rot': (0, 0, 0)}, **caps, **_sway(t)}


def bug_walk(t):
    caps = {f'cap{i}': {'rot': (0, 9 * wave(t, i * .21), 0)} for i in range(4)}
    return {'body': {'loc': (0, 0, .025 * wave(t * 2)), 'rot': (0, 4 * wave(t), 2.5 * wave(t, .25))}, 'head': {'rot': (0, -3 * wave(t), 3 * wave(t, .1))}, 'tail': {'rot': (4 * wave(t * 2, .2), 0, 5 * wave(t))}, 'jawL': {'rot': (0, 0, 6 * wave(t * 2))}, 'jawR': {'rot': (0, 0, -6 * wave(t * 2))}, **caps, **_legs(t), **_sway(t, .1)}


def bug_attack(t):
    """Rears up on the back legs, then pounces and bites."""
    rear = keys(t, (0, 0), (F[2], -24), (F[3], 13), (F[4], 11), (F[6], -2), (1, 0))
    high = keys(t, (0, 0), (F[2], .1), (F[3], .03), (F[4], 0), (1, 0))
    reach = keys(t, (0, 0), (F[2], -.07), (F[3], .1), (F[4], .1), (1, 0))
    bite = keys(t, (0, 0), (F[2], 30), (F[3], -14), (F[4], -20), (F[5], 0), (1, 0))
    paws = keys(t, (0, 0), (F[2], -34), (F[3], 10), (F[4], 6), (1, 0))
    size = keys(t, (0, 1), (F[2], 1.05), (F[3], .95), (F[4], .9), (F[5], 1.04), (1, 1))
    shell = max(0, -rear) * .5
    return {'>': reach, 'body': {'rot': (rear, 0, 0), 'loc': (0, 0, high), 'scale': squash(size)}, 'head': {'rot': (rear * .2, 0, 0)}, 'jawL': {'rot': (0, 0, bite)}, 'jawR': {'rot': (0, 0, -bite)}, 'leg0': {'rot': (paws, 0, 0), 'loc': (0, 0, high)}, 'leg3': {'rot': (paws, 0, 0), 'loc': (0, 0, high)}, 'shellL': {'rot': (0, shell, shell)}, 'shellR': {'rot': (0, -shell, -shell)}, '~': {'pull': (0, -rear * .006, .1 if rear < 0 else 0)}}


BUG = {'idle': bug_idle, 'walk': bug_walk, 'attack': bug_attack}


# --- Wings -----------------------------------------------------------------------------------

def wings(rig, bone, at, color, vein, long_=.95, wide_=.34, second=.68, alpha=.88, lift=28, lower=-14):
    """Two pairs of glassy wings, a bone each: wingR0, wingL0 (upper) and wingR1, wingL1."""
    glass = mat(color, .25, 0, .18, alpha)
    for name, side in (('R', -1), ('L', 1)):
        for row, (size, tilt) in enumerate(((1, lift), (second, lower))):
            x, y, z = at[0] + side * .1, at[1] + row * .04, at[2] - row * .08
            rig.bone(f'wing{name}{row}', bone, (x, y, z))
            shape = [(math.cos(a) * long_ / 2 * size + long_ / 2 * size, math.sin(a) * wide_ * size * (.62 + .38 * math.cos(a + .35) ** 1)) for a in [i / 30 * TAU for i in range(30)]]
            parts = [slab((0, 0, 0), [(px * side, pz) for px, pz in shape], .035, glass, bevel=.012)]
            for bend in (.22, -.16):
                parts.append(tube([(0, -.02, 0), (side * long_ * size * .45, -.024, wide_ * size * bend), (side * long_ * size * .86, -.02, wide_ * size * bend * 1.6)], .016, mat(vein, .4), [1.6, 1, .3]))
            group(rig, f'wing{name}{row}', moved(parts, (x, y, z), (0, -side * tilt, side * 14)))


def _flap(t, wide_=24, beats=2):
    up = math.cos(t * TAU * beats)
    return {'wingR0': {'rot': (0, wide_ * up, -10 * up)}, 'wingL0': {'rot': (0, -wide_ * up, 10 * up)}, 'wingR1': {'rot': (0, -wide_ * .7 * up, -8 * up)}, 'wingL1': {'rot': (0, wide_ * .7 * up, 8 * up)}}


def needle_gnat():
    """Emberwing: a hornet with a lance for a tail."""
    rig = Critter(yaw=10, rise=-0.12, shift=0.06)
    rig.bone('body', 'root', (0, 0, 1.15))
    rig.bone('head', 'body', (0, -.2, 1.35))
    rig.bone('tail', 'body', (0, .14, 1.02))
    amber, night = fade('#ffd84a', '#ff9a1f', -1, 1, .28, glow=.1, rim=.5, spec=.45), mat('#3b2450', .35)
    ruff = fade('#ffe9a0', '#ffb63a', 1.0, 1.5, .8, glow=.08)
    fluff = [ball((0, .0, 1.2), (.27, .26, .27), ruff)] + [ball((math.cos(i / 9 * TAU) * .25, -.08 + .05 * math.sin(i * 2.1), 1.2 + math.sin(i / 9 * TAU) * .24), .1, ruff) for i in range(9)]
    group(rig, 'body', melt(fluff, ruff, .025, 2))
    # The striped tail curls down and forward.
    path = [((0, .2, .98), .24), ((0, .3, .82), .31), ((0, .3, .64), .32), ((0, .2, .47), .28), ((0, .06, .34), .21), ((0, -.08, .26), .13)]
    for i, (at, r) in enumerate(path):
        ahead = Vector(path[min(i + 1, 5)][0]) - Vector(path[max(i - 1, 0)][0])
        piece = ball(at, (r, r * .94, .17 if i < 5 else .15), night if i % 2 else amber)
        piece.rotation_mode, piece.rotation_quaternion = 'QUATERNION', ahead.to_track_quat('Z', 'Y')
        group(rig, 'tail', piece)
    group(rig, 'tail', limb((0, -.1, .25), (.0, -.5, .2), .075, .012, mat('#fff1d0', .2, .1)), lathe((0, -.13, .245), [(.1, -.03), (.11, 0), (.09, .04)], gilt(), (100, 0, 0)))
    skull = melt([ball((0, -.3, 1.46), (.38, .32, .34), ruff), ball((0, -.42, 1.3), (.25, .2, .18), ruff)], fade('#ffcf4a', '#ff9f1f', 1.15, 1.7, .32, glow=.1, rim=.5, spec=.4), .025, 5)
    group(rig, 'head', skull)
    skin = Skin(skull)
    group(rig, 'head', pair(skin, .19, 1.49, .185, iris='#d8261c', ring='#7a1018', lid=night, shut=.3, slant=26, look=(.12, -.02), white='#fff6d8'), mouth(skin, .02, 1.23, .12, .07, .2, fangs=(-.5, .5), size=.6, tongue=None))
    group(rig, 'head', *[skin.sheet(skin.round((0, -.3, 1.46), a, 62), oval(.05, .12), night, .018) for a in (-40, 40)])
    feelers(rig, 'head', (0, -.36, 1.76), (.36, -.62, 2.02), night, gap=.11, thick=.034)
    for i, (x, y) in enumerate(((.17, -.12), (.2, .04))):
        for side in (-1, 1):
            group(rig, 'body', tube([(side * x, y, 1.05), (side * (x + .16), y - .08, .92), (side * (x + .08), y - .16, .74)], .038, night, [1.2, 1, .5]))
    wings(rig, 'body', (0, .16, 1.34), '#ff7a3a', '#ffe08a', .98, .36, .66, .9, 30, -6)
    return rig


def glow_firefly():
    """The lantern is not carried: it is the firefly."""
    rig = Critter(yaw=-4, rise=-0.1, shift=0.06)
    rig.bone('body', 'root', (0, 0, 1.15))
    rig.bone('head', 'body', (0, -.12, 1.32))
    rig.bone('tail', 'body', (0, .04, 1.05))
    shell = fade('#4fc3d9', '#2a6fc4', 1.1, 1.75, .3, glow=.08, rim=.5, spec=.45)
    group(rig, 'body', melt([ball((0, 0, 1.14), (.24, .22, .22), shell)], shell, .025, 2), lathe((0, 0, 1.2), [(.22, -.05), (.3, 0), (.26, .06)], mat('#fff1d0', .8), squash=(1, .9)))
    skull = melt([ball((0, -.16, 1.5), (.38, .33, .33), shell), ball((0, -.28, 1.36), (.25, .2, .17), shell)], shell, .025, 5)
    group(rig, 'head', skull)
    skin = Skin(skull)
    group(rig, 'head', pair(skin, .19, 1.53, .175, iris='#c8720a', ring='#7a3a08', lid='#2459a8', shut=.2, slant=14, look=(.14, 0), white='#fff9dc'), mouth(skin, .03, 1.31, .14, .1, .3, skew=.06, fangs=(.5,), size=.6))
    feelers(rig, 'head', (0, -.2, 1.8), (.34, -.4, 2.04), mat('#2459a8', .4), gap=.1, thick=.032)
    spark = mat('#ffe14d', .3, 0, .9)
    for side in (-1, 1):
        rig.bone(f'spark{side}', 'head', (side * .34, -.4, 2.04))
        group(rig, f'spark{side}', ball((side * .34, -.4, 2.05), .07, spark))
    # The lantern: brass caps, four bars, a bright glass.
    brass = gilt()
    lamp = [lathe((0, .04, .42), [(.0, .56), (.1, .56), (.15, .52), (.34, .44), (.36, .4), (.3, .37), (0, .37)], brass), lathe((0, .04, .3), [(0, -.08), (.14, -.08), (.18, -.04), (.33, .0), (.34, .05), (.28, .08), (0, .08)], brass), ball((0, .04, .2), .065, brass)]
    group(rig, 'tail', *lamp, spin(lambda v, a: .27 + .07 * math.sin(v * math.pi), .42, fade('#ff9f1f', '#ffe95a', 0, .3, .2, glow=.75, rim=.3), (0, .04, .37), around=36, up=14), *[tube([(math.cos(a) * .29, .04 + math.sin(a) * .29, .36), (math.cos(a) * .385, .04 + math.sin(a) * .385, .58), (math.cos(a) * .3, .04 + math.sin(a) * .3, .81)], .032, brass) for a in [math.radians(d) for d in (-62, -118, -8, 188, 62, 118)]])
    rig.bone('flame', 'tail', (0, -.3, .5))
    for side in (-1, 1):
        group(rig, 'body', tube([(side * .2, -.08, 1.12), (side * .38, -.22, 1.02), (side * .3, -.36, .96)], .045, mat('#2459a8', .4), [1.2, 1, .8]))
    wings(rig, 'body', (0, .14, 1.3), '#d6fbff', '#7fd8ee', .92, .32, .66, .78, 32, 0)
    return rig


def fly_idle(t):
    return {'root': {'loc': (0, 0, .05 * wave(t))}, 'tail': {'rot': (4 * wave(t, .25), 3 * wave(t, .1), 0)}, 'head': {'rot': (2.5 * wave(t, -.15), 0, 0)}, **_flap(t), **_sway(t)}


def fly_walk(t):
    return {'root': {'loc': (0, 0, .06 * wave(t))}, 'body': {'rot': (15, 6, 3 * wave(t))}, 'head': {'rot': (-10, 0, 0)}, 'tail': {'rot': (-16 + 5 * wave(t, .2), 0, 0)}, **_flap(t, 30), **_sway(t, .1)}


def fly_attack(t):
    """Pulls back and up, then stings."""
    tail = keys(t, (0, 0), (F[2], 34), (F[3], -48), (F[4], -42), (F[6], 5), (1, 0))
    body = keys(t, (0, 0), (F[2], 16), (F[3], -22), (F[4], -18), (1, 0))
    reach = keys(t, (0, 0), (F[2], -.16), (F[3], .12), (F[4], .14), (1, 0))
    high = keys(t, (0, 0), (F[2], .08), (F[3], .06), (F[4], .04), (1, 0))
    glow = keys(t, (0, 1), (F[2], .92), (F[3], 1.16), (F[4], 1.1), (1, 1))
    return {'>': reach, 'root': {'loc': (0, 0, high)}, 'body': {'rot': (body, 0, 0)}, 'head': {'rot': (-body * .6, 0, 0)}, 'tail': {'rot': (tail, 0, 0), 'scale': glow}, **_flap(t, 26, 3), '~': {'pull': (0, body * .006, 0)}}


FLY = {'idle': fly_idle, 'walk': fly_walk, 'attack': fly_attack}


# --- Ghosts ----------------------------------------------------------------------------------

def grave_wisp():
    """A cold flame with opinions."""
    rig = Critter(yaw=-12, shift=-0.05)
    rig.bone('body', 'root', (0, 0, .5))
    rig.bone('crest', 'body', (0, 0, 1.3))
    fire = fade('#8df5ff', '#2577f0', .45, 1.7, .45, glow=.3, rim=.5)
    lumps = [ball((0, 0, .98), (.56, .52, .5), fire), ball((0, .02, 1.2), (.46, .42, .4), fire)]
    lumps += [limb((0, 0, .75), (-.08, .08, .4), .34, .17, fire), limb((-.08, .08, .4), (-.26, .1, .2), .17, .03, fire)]
    body = melt(lumps, fire, .032, 7)
    group(rig, 'body', body)
    for i, (a, b, c, r) in enumerate((((0, .04, 1.3), (-.1, .06, 1.66), (.1, .06, 2.05), .34), ((-.28, .04, 1.2), (-.5, .06, 1.46), (-.44, .06, 1.76), .22), ((.28, .04, 1.2), (.5, .06, 1.42), (.52, .06, 1.68), .2))):
        rig.vine(f'flame{i}', 'body', [a, tuple((Vector(a) + Vector(b)) / 2), b, c], r, fire, [1, .92, .62, .06])
    skin = Skin(body)
    group(rig, 'body', *[skin.sheet(skin.front(side * .2, 1.12), oval(.135, .185), mat('#1c2a78', .3), .012, turn=side * 14) for side in (-1, 1)])
    for side in (-1, 1):
        x = side * .2 + .035
        group(rig, 'body', skin.sheet(skin.front(x, 1.1), oval(.072, .1), mat('#ffe95a', .3, 0, 1.0), .035), limb(skin.front(side * .08, 1.25)[0] + Vector((0, -.03, 0)), skin.front(side * .35, 1.38)[0] + Vector((0, -.02, 0)), .042, .02, mat('#1f62d0', .5)))
    group(rig, 'body', skin.sheet(skin.front(.03, .8), grin(.24, .17, .3), mat('#1c2a78', .3), .012, flat=True))
    for x in (-.1, .13):
        at = skin.front(x, .87)[0]
        group(rig, 'body', spike(at + Vector((0, .02, .01)), at + Vector((0, -.035, -.1)), .045, mat('#ffffff', .3)))
    for name, side in (('R', -1), ('L', 1)):
        rig.bone(f'arm{name}', 'body', (side * .6, -.2, .88))
        at = Vector((side * .72, -.24, .86))
        group(rig, f'arm{name}', melt([ball(at, .125, fire), limb(at + Vector((side * .02, 0, .05)), at + Vector((side * .14, .06, .27)), .09, .015, fire), limb(at + Vector((-side * .04, -.06, .04)), at + Vector((-side * .12, -.12, .1)), .045, .035, fire)], mat('#4fc4ff', .45, 0, .35), .022, 4))
    return rig


def shade_drifter():
    """The Moon-Lantern Wraith: an empty hood, two steady eyes and a caught moon."""
    rig = Critter(yaw=-6, shift=-0.3)
    rig.bone('body', 'root', (0, 0, 1.0))
    rig.bone('head', 'body', (0, 0, 1.42))
    robe = fade('#a78bff', '#4a3bb5', .15, 1.15, .7, glow=.12, rim=.5)
    dark, gold = mat('#4a3bb5', .7), gilt()

    def hem(v, a):
        flow = 1 - v
        return (.3 + .4 * flow ** 1.15) * (1 + .11 * flow * math.sin(a * 5 + .6) + .05 * flow * math.sin(a * 9))
    skirt = spin(hem, 1.05, robe, (0, 0, .22), around=90, up=30, deep=.85)
    for vertex in skirt.data.vertices:
        low = max(0, 1 - vertex.co.z / .4)
        a = math.atan2(vertex.co.y, vertex.co.x)
        vertex.co.z += low * .17 * math.sin(a * 5 + 2.2)
    group(rig, 'body', skirt)
    group(rig, 'body', lathe((0, 0, 1.18), [(.3, -.06), (.43, -.02), (.42, .07), (.3, .12)], dark, squash=(1, .88)), lathe((0, 0, 1.17), [(.4, -.07), (.445, -.05), (.44, 0), (.4, .02)], gold, squash=(1, .88)))
    hood = melt([ball((0, .06, 1.62), (.45, .42, .46), dark), limb((0, .16, 1.9), (0, .46, 2.08), .2, .05, dark), ball((0, 0, 1.34), (.36, .34, .2), dark)], dark, .03, 6)
    group(rig, 'head', hood, ball((0, -.2, 1.56), (.31, .22, .34), mat('#1f1a4d', .8)))
    group(rig, 'head', tube([(-.18, -.33, 1.28), (-.36, -.27, 1.5), (-.31, -.28, 1.8), (0, -.27, 1.97), (.31, -.28, 1.8), (.36, -.27, 1.5), (.18, -.33, 1.28)], .065, robe), tube([(-.12, -.4, 1.29), (-.31, -.34, 1.5), (-.26, -.345, 1.77), (0, -.335, 1.92), (.26, -.345, 1.77), (.31, -.34, 1.5), (.12, -.4, 1.29)], .022, gold))
    void = Skin(ball((0, -.2, 1.56), (.31, .22, .34), mat('#1f1a4d', .8)))
    bpy.data.objects.remove(bpy.context.collection.objects[-1])
    for side in (-1, 1):
        slot = [(math.cos(a) * .088, math.sin(a) * .105 * (1 if math.sin(a) < 0 else .62) + (side * math.cos(a) * .035)) for a in [i / 26 * TAU for i in range(26)]]
        group(rig, 'head', void.sheet(void.front(side * .125 + .02, 1.6), slot, mat('#ffe14d', .4, 0, 1.0), .02), void.sheet(void.front(side * .125 + .035, 1.59), oval(.03, .042), mat('#fffbe0', .4, 0, 1.2), .035))
    for name, side in (('R', -1), ('L', 1)):
        rig.bone(f'arm{name}', 'body', (side * .36, 0, 1.18))
        end = Vector((side * .56, -.36, 1.06)) if side > 0 else Vector((side * .66, -.26, .88))
        start = Vector((side * .34, 0, 1.18))
        group(rig, f'arm{name}', limb(start, end, .13, .2, robe), ball(end + (end - start).normalized() * .13, (.15, .15, .15), mat('#1f1a4d', .8)), ball(end + (end - start).normalized() * .2, .105, mat('#8f7af0', .5)))
        if side > 0:
            hand = end + (end - start).normalized() * .22
    group(rig, 'armL', limb(hand - Vector((0, 0, .62)), hand + Vector((0, 0, .78)), .04, .04, mat(WOOD, .6)), tube([hand + Vector((0, 0, .74)), hand + Vector((0, 0, .98)), hand + Vector((.24, -.12, 1.0)), hand + Vector((.28, -.14, .82))], .04, gold))
    hook = hand + Vector((.28, -.14, .82))
    rig.bone('lamp', 'armL', hook)
    middle = hook - Vector((0, 0, .44))
    group(rig, 'lamp', limb(hook, hook - Vector((0, 0, .14)), .022, .022, gold), lathe(middle, [(.0, .34), (.07, .32), (.12, .26), (.29, .2), (.3, .15), (0, .15)], gold), lathe(middle, [(0, -.34), (.14, -.31), (.29, -.25), (.3, -.2), (0, -.19)], gold),
          spin(lambda v, a: .22 + .07 * math.sin(v * math.pi), .36, fade('#3b56d8', '#7fa0ff', 0, .36, .2, glow=.35, rim=.4), middle - Vector((0, 0, .2)), around=36, up=14), *[tube([middle + Vector((math.cos(a) * .26, math.sin(a) * .26, -.2)), middle + Vector((math.cos(a) * .325, math.sin(a) * .325, -.02)), middle + Vector((math.cos(a) * .26, math.sin(a) * .26, .16))], .024, gold) for a in [math.radians(d) for d in (0, 180, 60, 120)]])
    arc = [(math.cos(a) * .165, math.sin(a) * .165) for a in [math.radians(60 + i * 24) for i in range(11)]] + [(math.cos(a) * .135 + .072, math.sin(a) * .135) for a in [math.radians(286 - i * 21.5) for i in range(1, 10)]]
    group(rig, 'lamp', slab(middle + Vector((-.02, -.31, -.02)), arc, .05, mat('#ffe96b', .4, 0, .8), (0, 0, 0), bevel=.012))
    return rig


def hex_skull():
    """The Pale Cantor: a floating skull that sings curses, crowned with violet fire."""
    rig = Critter(yaw=-8)
    rig.bone('body', 'root', (0, 0, 1.1))
    rig.bone('jaw', 'body', (0, .05, .9))
    bone = fade('#ffe2b0', '#fffaea', .3, 1.0, .42, glow=.1, rim=.4)
    fire = fade('#ff8fe6', '#8a3ff0', 1.3, 2.05, .45, glow=.4, rim=.5)
    skull = melt([ball((0, .06, 1.24), (.6, .58, .52), bone), ball((0, -.24, .98), (.4, .3, .27), bone), ball((-.36, -.24, 1.02), (.17, .2, .14), bone), ball((.36, -.24, 1.02), (.17, .2, .14), bone), ball((-.24, -.42, 1.36), (.2, .12, .09), bone, (0, 14, 0)), ball((.24, -.42, 1.36), (.2, .12, .09), bone, (0, -14, 0))], bone, .03, 6)
    group(rig, 'body', skull)
    skin = Skin(skull)
    violet = mat('#4a1f7a', .6)
    for side in (-1, 1):
        socket = [(math.cos(a) * .165, math.sin(a) * (.165 if math.sin(a) < 0 else .125) + side * math.cos(a) * .05) for a in [i / 30 * TAU for i in range(30)]]
        group(rig, 'body', skin.sheet(skin.front(side * .22, 1.18), socket, violet, .01), skin.sheet(skin.front(side * .22 + .03, 1.165), oval(.078, .085), mat('#ff5fd0', .3, 0, .9), .045), skin.sheet(skin.front(side * .22 + .015, 1.19), oval(.028, .03), mat('#ffffff', .3, 0, 1.0), .07))
    group(rig, 'body', skin.sheet(skin.front(0, .985), [(0, .075), (-.035, .02), (-.06, -.045), (-.02, -.05), (0, -.03), (.02, -.05), (.06, -.045), (.035, .02)], violet, .012))
    tooth = mat('#ffffff', .3)
    for i in range(6):
        x = (i - 2.5) * .098
        at = skin.front(x, .8)[0]
        group(rig, 'body', box((x, at.y + .0, .755), (.088, .09, .14), tooth, bevel=.035))
    # The jaw swings open to sing.
    jaw = melt([tube([(-.4, -.02, .92), (-.41, -.12, .66), (-.27, -.42, .5), (0, -.52, .47), (.27, -.42, .5), (.41, -.12, .66), (.4, -.02, .92)], .095, bone)], bone, .026, 3)
    group(rig, 'jaw', jaw, ball((0, -.2, .56), (.3, .27, .07), violet), *[box(((i - 2) * .1, -.5 + abs(i - 2) ** 2 * .02, .6), (.086, .08, .12), tooth, bevel=.032) for i in range(5)])
    group(rig, 'body', ball((0, -.06, .74), (.37, .33, .2), violet))
    rune = mat('#c13df0', .3, 0, .7)
    group(rig, 'body', skin.sheet(skin.front(0, 1.53), [(0, .1), (.085, .05), (.085, -.05), (0, -.1), (-.085, -.05), (-.085, .05)], gilt(), .022), skin.sheet(skin.front(0, 1.53), [(0, .06), (.052, .03), (.052, -.03), (0, -.06), (-.052, -.03), (-.052, .03)], rune, .036))
    for i, (x, y, tip, r) in enumerate(((0, .06, (.1, .1, 2.24), .28), (-.3, .06, (-.42, .1, 2.0), .22), (.3, .06, (.5, .1, 1.94), .21), (-.5, .1, (-.76, .14, 1.68), .16), (.5, .1, (.8, .14, 1.64), .16))):
        foot = Vector((x, y, 1.52 - abs(x) * .5))
        end = Vector(tip)
        rig.vine(f'flame{i}', 'body', [foot, foot.lerp(end, .3), foot.lerp(end, .62) + Vector((-.08, 0, 0)), end], r, fire, [.9, 1, .62, .05])
    for i, (x, y, z) in enumerate(((-.92, -.1, 1.1), (.94, -.1, 1.16), (.66, -.2, .5))):
        rig.bone(f'gem{i}', 'root', (x, y, z))
        group(rig, f'gem{i}', crystal((x, y, z), (x, y, z + .15), .075, rune, 6, .25), crystal((x, y, z + .01), (x, y, z - .15), .075, rune, 6, .25))
    # A ring of sound, tiny until the attack.
    at = Vector((0, -.62, .66))
    rig.bone('shout', 'root', at)
    group(rig, 'shout', tube([at + Vector((math.cos(i / 24 * TAU) * .3, 0, math.sin(i / 24 * TAU) * .3)) for i in range(25)], .05, mat('#ff5fd0', .3, 0, .9)), tube([at + Vector((math.cos(i / 24 * TAU) * .16, -.12, math.sin(i / 24 * TAU) * .16)) for i in range(25)], .035, mat('#ffc4f2', .3, 0, .9)))
    return rig


def _flames(t, size=.1, pull=(0, 0, 0)):
    return {f'~flame{i}': {'sway': (size, 0, size * .35), 'phase': t + i * .23, 'curl': .45, 'pull': pull} for i in range(5)}


def ghost_idle(t):
    up = wave(t)
    bits = {f'spore{i}': {'loc': (.04 * wave(t, i * .3), 0, .07 * wave(t, i * .37))} for i in range(3)}
    gems = {f'gem{i}': {'loc': (.03 * wave(t, i / 3 + .25), 0, .07 * wave(t, i / 3))} for i in range(3)}
    return {'root': {'loc': (0, 0, .045 * up)}, 'body': {'rot': (0, 2 * wave(t, .25), 0), 'scale': (1 - .012 * up, 1, 1 + .02 * up)}, 'head': {'rot': (2 * wave(t, -.15), 0, 3 * wave(t, .2))}, 'armL': {'rot': (3 * wave(t, .1), 0, 0)}, 'armR': {'rot': (-4 * wave(t, .1), 4 * up, 0)}, 'lamp': {'rot': (6 * wave(t, .3), 7 * wave(t, .05), 0)}, 'jaw': {'rot': (4 + 4 * up, 0, 0)}, 'shout': {'scale': .02}, **bits, **gems, **_flames(t)}


def ghost_walk(t):
    up = wave(t)
    gems = {f'gem{i}': {'loc': (-.04, 0, .09 * wave(t, i / 3))} for i in range(3)}
    return {'root': {'loc': (0, 0, .06 * up)}, 'body': {'rot': (12, 7, 3 * up)}, 'head': {'rot': (-7, 0, 0)}, 'armL': {'rot': (8 * wave(t, .1), 0, 0)}, 'armR': {'rot': (-12 + 6 * wave(t, .3), 0, 0)}, 'lamp': {'rot': (-10 + 7 * wave(t, .3), 12 * wave(t, .1), 0)}, 'jaw': {'rot': (5 + 5 * up, 0, 0)}, 'shout': {'scale': .02}, **gems, **_flames(t, .12, (-.16, .12, -.03))}


def wisp_attack(t):
    """Shrinks into itself, then bursts forward, hands first."""
    size = keys(t, (0, 1), (F[2], .82), (F[3], 1.1), (F[4], 1.06), (1, 1))
    lean = keys(t, (0, 0), (F[2], -14), (F[3], 22), (F[4], 18), (1, 0))
    arms = keys(t, (0, 0), (F[2], 40), (F[3], -52), (F[4], -46), (1, 0))
    return {'>': keys(t, (0, 0), (F[2], -.12), (F[3], .12), (F[4], .14), (1, 0)), 'body': {'rot': (lean * .6, lean * .8, 0), 'scale': size}, 'armL': {'rot': (arms, 0, 0), 'loc': (0, arms * .004, 0)}, 'armR': {'rot': (arms, 0, 0), 'loc': (0, arms * .004, 0)}, **_flames(t, .08, (-lean * .012, 0, -abs(lean) * .006 + .06 * (size - 1)))}


def drifter_attack(t):
    """Lifts the lantern high and swings the moon down."""
    arm = keys(t, (0, 0), (F[2], -62), (F[3], 30), (F[4], 24), (F[6], -3), (1, 0))
    lean = keys(t, (0, 0), (F[2], -11), (F[3], 15), (F[4], 12), (1, 0))
    return {'>': keys(t, (0, 0), (F[2], -.14), (F[3], .06), (F[4], .07), (1, 0)), 'root': {'loc': (0, 0, keys(t, (0, 0), (F[2], .03), (F[3], .06), (1, 0)))}, 'body': {'rot': (lean, 0, lean * -.8)}, 'head': {'rot': (-lean * .6, 0, 0)}, 'armL': {'rot': (arm * .9, 0, 0)}, 'armR': {'rot': (-arm * .4, 0, 0)}, 'lamp': {'rot': (-arm * .55, 0, 0), 'scale': keys(t, (0, 1), (F[2], 1.0), (F[3], 1.28), (F[4], 1.22), (1, 1))}}


def skull_attack(t):
    """Draws breath, then a ringing note."""
    jaw = keys(t, (0, 4), (F[2], -2), (F[3], 34), (F[4], 36), (F[5], 26), (1, 4))
    lean = keys(t, (0, 0), (F[2], -14), (F[3], 9), (F[4], 8), (1, 0))
    ring = keys(t, (0, .02), (F[2], .02), (F[3], .6), (F[4], 1.05), (F[5], 1.45), (F[6], .02), (1, .02))
    gems = {f'gem{i}': {'loc': (0, 0, .08 * wave(t, i / 3) * math.sin(t * math.pi)), 'scale': 1 + .5 * math.sin(t * math.pi)} for i in range(3)}
    if t > .75:
        ring = .02
    return {'>': keys(t, (0, 0), (F[2], -.1), (F[3], .03), (1, 0)), 'body': {'rot': (lean, 0, 0), 'scale': squash(keys(t, (0, 1), (F[2], .93), (F[3], 1.06), (1, 1)))}, 'jaw': {'rot': (jaw, 0, 0)}, 'shout': {'scale': ring, 'loc': (.2 * ring, -.3 * ring, -.05), 'rot': (0, 0, 24)}, **gems, **_flames(t, .1, (0, .05, .16 * math.sin(t * math.pi)))}


WISP = {'idle': ghost_idle, 'walk': ghost_walk, 'attack': wisp_attack}
DRIFTER = {'idle': ghost_idle, 'walk': ghost_walk, 'attack': drifter_attack}
SKULL = {'idle': ghost_idle, 'walk': ghost_walk, 'attack': skull_attack}


# --- The Iron Husk ---------------------------------------------------------------------------

def iron_husk():
    """A walking suit of plate with a furnace for a heart."""
    rig = Critter(yaw=-6, shift=-0.12)
    plate, deep_, gold = fade('#7f9cc9', '#dbe7f8', -1, 1, .3, metal=.3, rim=.4), mat('#43517f', .45, .2), gilt()
    blue = mat('#8fa9d2', .3, .3)
    pale = mat('#cfdcf0', .28, .3)
    ember, hot = mat('#ff8a1f', .3, 0, .95), mat('#ffe27a', .3, 0, 1.0)
    rig.bone('hips', 'root', (0, 0, .72))
    rig.bone('chest', 'hips', (0, 0, .85))
    rig.bone('head', 'chest', (0, -.12, 1.78))
    rig.bone('core', 'chest', (0, -.62, 1.3))
    group(rig, 'hips', ball((0, 0, .8), (.42, .34, .22), deep_), lathe((0, 0, .72), [(.36, -.12), (.47, -.06), (.44, .08), (.34, .12)], blue, squash=(1, .82)), lathe((0, 0, .78), [(.42, -.04), (.475, -.02), (.475, .04), (.42, .06)], gold, squash=(1, .82)), slab((0, -.4, .6), [(-.17, .14), (.17, .14), (.14, -.1), (0, -.2), (-.14, -.1)], .09, pale, bevel=.03))
    torso = melt([ball((0, 0, 1.36), (.72, .54, .48), blue), ball((-.34, -.1, 1.5), (.36, .42, .3), blue), ball((.34, -.1, 1.5), (.36, .42, .3), blue), ball((0, 0, 1.0), (.46, .38, .22), blue)], blue, .035, 5)
    group(rig, 'chest', torso)
    skin = Skin(torso)
    group(rig, 'core', lathe((0, -.47, 1.3), [(.2, -.12), (.33, -.03), (.34, .07), (.29, .13), (.23, .14), (.21, .06)], gold, (90, 0, 0)), lathe((0, -.5, 1.3), [(0, -.1), (.24, -.1), (.24, .04), (.2, .09), (0, .12)], ember, (90, 0, 0)), ball((0, -.6, 1.3), (.115, .05, .115), hot))
    for a in range(0, 360, 60):
        x, z = math.cos(math.radians(a + 30)) * .285, 1.3 + math.sin(math.radians(a + 30)) * .285
        group(rig, 'core', ball((x, -.605, z), .035, pale))
    for side in (-1, 1):
        group(rig, 'chest', *[limb(skin.front(side * .42, z)[0] + Vector((0, -.0, 0)), skin.front(side * .58, z + .05)[0], .028, .024, ember) for z in (1.2, 1.3, 1.4)])
        for z in (1.62,):
            at, _ = skin.front(side * .4, z)
            group(rig, 'chest', ball(at, .045, gold))
    group(rig, 'chest', lathe((0, -.06, 1.72), [(.3, -.08), (.4, -.03), (.38, .06), (.28, .08)], gold, squash=(1, .88)), ball((0, -.05, 1.72), (.3, .27, .12), deep_))
    # A small visored head, sunk between the shoulders.
    group(rig, 'head', lathe((0, -.14, 1.72), [(.24, .0), (.32, .08), (.33, .24), (.28, .4), (.16, .5), (0, .53)], pale), slab((0, -.44, 1.9), [(-.25, .05), (0, .0), (.25, .05), (.24, -.07), (0, -.12), (-.24, -.07)], .08, mat('#2a2140', .6), bevel=.02))
    for side in (-1, 1):
        group(rig, 'head', slab((side * .115, -.485, 1.895), [(-.075, -.03 + (side < 0) * .045), (.075, -.03 + (side > 0) * .045), (.065, -.045), (-.065, -.045)] if False else [(-.07, .035 if side < 0 else -.005), (.07, .035 if side > 0 else -.005), (.06, -.04), (-.06, -.04)], .04, hot, bevel=.008))
        group(rig, 'head', tube([(side * .28, -.12, 2.02), (side * .46, -.12, 2.08), (side * .56, -.16, 2.26), (side * .52, -.2, 2.44)], .085, gold, [1.15, 1, .7, .12]))
    group(rig, 'head', slab((0, -.14, 2.2), [(-.05, .0), (.0, .0), (.05, 0), (.04, .16), (0, .2), (-.04, .16)], .42, gold, bevel=.03), box((0, -.45, 2.02), (.07, .09, .2), gold, (-14, 0, 0), bevel=.025), slab((0, -.44, 1.74), [(-.2, .07), (.2, .07), (.12, -.06), (-.12, -.06)], .08, blue, bevel=.025))
    for name, side in (('R', -1), ('L', 1)):
        rig.bone(f'arm{name}', 'chest', (side * .74, 0, 1.55))
        rig.bone(f'fist{name}', f'arm{name}', (side * .98, -.08, 1.12))
        pauldron = lathe((side * .8, 0, 1.52), [(.4, -.14), (.43, -.02), (.38, .16), (.24, .29), (0, .34)], pale, (0, side * 24, 0), squash=(1, 1.05))
        group(rig, f'arm{name}', pauldron, lathe((side * .8, 0, 1.52), [(.4, -.17), (.455, -.14), (.455, -.05), (.41, -.03)], gold, (0, side * 24, 0), squash=(1, 1.05)), limb((side * .82, 0, 1.42), (side * .98, -.06, 1.1), .19, .16, deep_))
        for turn in (-38, 8):
            tilt = Matrix.Rotation(math.radians(side * 24), 4, 'Y')
            way = tilt @ Vector((math.sin(math.radians(turn)) * .4, -math.cos(math.radians(turn)) * .42, .1))
            group(rig, f'arm{name}', ball(Vector((side * .8, 0, 1.52)) + way, .045, gold))
        fore = lathe((side * .98, -.08, 1.14), [(.17, -.05), (.24, .0), (.3, .3), (.31, .42), (.24, .47)], blue, (180 - 22, 0, 0))
        group(rig, f'fist{name}', fore, lathe((side * .98, -.08, 1.14), [(.29, .3), (.335, .32), (.335, .41), (.29, .43)], gold, (180 - 22, 0, 0)), ball((side * .98, -.08, 1.12), .18, gold))
        cx, cy, cz = side * 1.0, -.33, .54
        group(rig, f'fist{name}', box((cx, cy, cz), (.46, .44, .36), deep_, (-22, 0, 0), bevel=.12), *[box((cx + d * .15, cy - .2, cz + .01), (.135, .2, .3), pale, (-22, 0, 0), bevel=.05) for d in (-1, 0, 1)], box((cx - side * .25, cy - .1, cz + .02), (.13, .24, .16), pale, (-22, 0, side * 14), bevel=.05))
        rig.bone(f'leg{name}', 'root', (side * .3, 0, .68))
        group(rig, f'leg{name}', limb((side * .27, 0, .7), (side * .33, 0, .38), .17, .16, deep_), lathe((side * .35, .0, .1), [(.2, .0), (.25, .04), (.22, .26), (.26, .36), (.2, .4)], blue), ball((side * .345, -.19, .46), (.14, .1, .13), gold), melt([ball((side * .37, -.05, .1), (.26, .28, .13), pale), ball((side * .38, -.24, .08), (.23, .24, .11), pale), ball((side * .37, 0, .04), (.26, .28, .05), pale)], pale, .03, 4))
    return rig


def golem_idle(t):
    up = wave(t)
    return {'chest': {'loc': (0, 0, .018 * up), 'rot': (1.2 * up, 0, 0)}, 'head': {'rot': (-1.5 * wave(t, -.12), 0, 4 * wave(t, .2)), 'loc': (0, 0, .012 * wave(t, -.15))}, 'core': {'scale': 1 + .05 * wave(t, .1)}, 'armL': {'rot': (2 * wave(t, -.1), -2.5 * up, 0)}, 'armR': {'rot': (-2 * wave(t, -.1), 2.5 * up, 0)}}


def golem_walk(t):
    step, beat = wave(t), abs(math.cos(t * TAU))
    return {'root': {'loc': (0, 0, .035 * beat)}, 'hips': {'rot': (3, 4 * step, 6 * step)}, 'chest': {'rot': (3, 0, -10 * step)}, 'head': {'rot': (-4, 0, 6 * step)}, 'legL': {'rot': (-28 * step, 0, 0), 'loc': (0, 0, .06 * max(0, step))}, 'legR': {'rot': (28 * step, 0, 0), 'loc': (0, 0, .06 * max(0, -step))}, 'armL': {'rot': (22 * step, 0, 0)}, 'armR': {'rot': (-22 * step, 0, 0)}, 'core': {'scale': 1 + .04 * wave(t * 2)}}


def golem_attack(t):
    """Both fists overhead, then into the ground; the core flares."""
    arms = keys(t, (0, 0), (F[2], 94), (F[3], 30), (F[4], 12), (F[5], 8), (1, 0))
    lean = keys(t, (0, 0), (F[2], -11), (F[3], 17), (F[4], 15), (F[6], 1), (1, 0))
    drop = keys(t, (0, 0), (F[2], .02), (F[3], -.05), (F[4], -.06), (1, 0))
    return {'>': keys(t, (0, 0), (F[2], -.05), (F[3], .05), (F[4], .06), (1, 0)), 'hips': {'loc': (0, 0, drop), 'rot': (lean * .5, 0, 0)}, 'chest': {'rot': (lean * .8, 0, 0)}, 'head': {'rot': (-lean * .7, 0, 0)}, 'core': {'scale': keys(t, (0, 1), (F[2], 1.16), (F[3], 1.1), (1, 1))}, 'armL': {'rot': (-arms, 0, -arms * .06)}, 'armR': {'rot': (-arms, 0, arms * .06)}, 'fistL': {'rot': (keys(t, (0, 0), (F[2], -24), (F[3], 0), (1, 0)), 0, 0)}, 'fistR': {'rot': (keys(t, (0, 0), (F[2], -24), (F[3], 0), (1, 0)), 0, 0)}, 'legL': {'rot': (lean * .4, 0, 0)}, 'legR': {'rot': (-lean * .4, 0, 0)}}


GOLEM = {'idle': golem_idle, 'walk': golem_walk, 'attack': golem_attack}


# --- The Great Watcher -----------------------------------------------------------------------

def watcher_prime():
    """One vast eye, a crown of horns, a ring of broken mirrors and arms that see."""
    rig = Critter(yaw=-14, shift=0.05, rise=-0.1)
    rig.bone('body', 'root', (0, 0, 1.55))
    rig.bone('eye', 'body', (0, -.45, 1.55))
    rig.bone('lidT', 'body', (0, -.1, 1.55))
    rig.bone('lidB', 'body', (0, -.1, 1.55))
    rig.bone('halo', 'body', (0, .3, 1.6))
    hide = fade('#ff7fc4', '#5a35cc', .5, 1.5, .4, glow=.1, rim=.5)
    lid_, gold = mat('#6a3fd8', .4), gilt()
    centre = Vector((0, 0, 1.55))
    lumps = [ball(centre + Vector((0, .16, 0)), (.86, .72, .8), hide)]
    for a in range(0, 360, 45):
        lumps.append(ball(centre + Vector((math.cos(math.radians(a)) * .62, .1, math.sin(math.radians(a)) * .58)), .24, hide))
    flesh = melt(lumps, hide, .04, 6)
    group(rig, 'body', flesh)
    skin = Skin(flesh)
    # The eye: cream white, gold rim, turquoise well with rays.
    white = ball(centre + Vector((0, -.24, 0)), (.71, .64, .69), mat('#fff8e6', .2))
    group(rig, 'eye', white)
    globe = Skin(white)
    front = globe.front(.05, 1.53)
    rays = [((.42 + .02 * math.cos(i * math.pi)) * math.cos(i / 48 * TAU), (.42 + .02 * math.cos(i * math.pi)) * math.sin(i / 48 * TAU)) for i in range(48)]
    group(rig, 'eye', globe.sheet(front, rays, mat('#0c5f86', .25), .012, flat=True), globe.sheet(front, oval(.38), mat('#17b8d0', .2, 0, .25), .024, flat=True), globe.sheet(front, [((.26 + .07 * (i % 2)) * math.cos(i / 32 * TAU), (.26 + .07 * (i % 2)) * math.sin(i / 32 * TAU)) for i in range(32)], mat('#7dfbe0', .2, 0, .5), .036, flat=True))
    rig.bone('pupil', 'eye', front[0])
    group(rig, 'pupil', globe.sheet(front, [(math.cos(a) * .1, math.sin(a) * .27) for a in [i / 30 * TAU for i in range(30)]], mat('#1d1044', .15), .05, flat=True))
    group(rig, 'eye', globe.sheet(globe.front(-.13, 1.76), oval(.11, .13), mat('#ffffff', .2, 0, 1), .07, flat=True), globe.sheet(globe.front(.23, 1.34), oval(.055), mat('#ffffff', .2, 0, .7), .06, flat=True))
    # Heavy lids that can blink.
    for name, up, cut, tilt in (('lidT', 1, .5, .1), ('lidB', -1, .56, 0)):
        cap = bpy.data.meshes.new('lid')
        form = bmesh.new()
        bmesh.ops.create_uvsphere(form, u_segments=56, v_segments=36, radius=1)
        bmesh.ops.transform(form, matrix=Matrix.Diagonal((.79, .74, .77, 1)), verts=form.verts)
        for vertex in form.verts:  # Bent before the cut, so the opening comes out almond-shaped.
            vertex.co.z += up * .42 * vertex.co.x ** 2 - tilt * vertex.co.x
        bmesh.ops.bisect_plane(form, geom=form.verts[:] + form.edges[:] + form.faces[:], plane_co=(0, 0, up * cut), plane_no=(0, -.25 * up, -up), clear_outer=True)
        for vertex in form.verts:
            vertex.co.z -= up * .42 * vertex.co.x ** 2 - tilt * vertex.co.x
        form.to_mesh(cap)
        form.free()
        hood = _object('lid', cap, lid_)
        hood.location = centre + Vector((0, -.2, 0))
        shell = hood.modifiers.new('body', 'SOLIDIFY')
        shell.thickness, shell.offset = .1, 1
        soft = hood.modifiers.new('edge', 'BEVEL')
        soft.width, soft.segments, soft.limit_method, soft.angle_limit = .035, 3, 'ANGLE', math.radians(50)
        group(rig, name, hood)
    # Crown: five horns banded with gold.
    ivory = mat('#fff0cf', .4)
    for x, z, tip, r in ((0, 2.28, (0, -.12, 2.86), .13), (-.4, 2.2, (-.62, -.1, 2.68), .115), (.4, 2.2, (.62, -.1, 2.68), .115), (-.72, 1.96, (-1.06, -.08, 2.3), .1), (.72, 1.96, (1.06, -.08, 2.3), .1)):
        foot = Vector((x, .0, z))
        end = Vector(tip)
        bow = foot.lerp(end, .5) + Vector((x * .16, .08, 0))
        group(rig, 'body', tube([foot - (end - foot) * .15, foot.lerp(bow, .7), bow, end], r, ivory, [1.1, 1, .75, .1]))
        band = lathe(foot + (bow - foot) * .22, [(r * .95, -.05), (r * 1.22, -.03), (r * 1.18, .04), (r * .9, .05)], gold)
        band.rotation_mode, band.rotation_quaternion = 'QUATERNION', (bow - foot).to_track_quat('Z', 'Y')
        group(rig, 'body', band)
    group(rig, 'body', *[skin.sheet(skin.round(centre, a, u), oval(r), mat('#ffb3f0', .3, 0, .3), .03) for a, u, r in ((-72, 34, .075), (-86, 8, .1), (-76, -20, .065), (76, 30, .075), (88, 4, .1), (78, -22, .065))])
    # Arms: eight that wave, three of them ending in small eyes.
    for i, (a, long_, seen) in enumerate(((-78, 1.0, True), (-52, 1.05, False), (-26, 1.12, True), (4, 1.08, False), (32, 1.12, False), (58, 1.05, True), (84, 1.0, False))):
        x = math.sin(math.radians(a))
        foot = centre + Vector((x * .55, .08, -.52 + abs(x) * .22))
        out = Vector((x * 1.0, -.12 + .1 * (i % 2), 0))
        tip = foot + out * .62 + Vector((0, 0, -long_ * .66))
        points = [foot, foot + out * .28 + Vector((0, 0, -long_ * .28)), foot + out * .42 + Vector((0, 0, -long_ * .56)), tip, tip + out * .22 + Vector((0, -.03, .1)), tip + out * .14 + Vector((0, -.05, .24))]
        if abs(a) < 20:
            points = [foot, foot + Vector((.05, -.05, -long_ * .3)), foot + Vector((-.06, -.08, -long_ * .58)), foot + Vector((.05, -.1, -long_ * .8)), foot + Vector((.17, -.14, -long_ * .74)), foot + Vector((.15, -.16, -long_ * .6))]
        rig.vine(f'arm{i}', 'body', points, .155, hide, [1.15, 1, .8, .56, .42, .3 if seen else .12])
    # Two eyestalks rise at the sides.
    for i, (x, y, z) in enumerate(((-1.12, -.1, 1.62), (1.12, -.1, 1.5))):
        rig.bone(f'stalk{i}', 'body', (x * .6, 0, z - .2))
        group(rig, f'stalk{i}', tube([(x * .55, .08, z - .25), (x * .85, .06, z - .36), (x * 1.05, .02, z - .16), (x, y + .04, z + .02)], .085, hide, [1.2, 1, .85, .8]), ball((x, y + .05, z + .06), (.165, .15, .165), lid_), eye((Vector((x, y - .06, z + .06)), Vector((x * .2, -1, 0))), .14, iris='#17b8d0', ring='#0c5f86', lid=lid_, shut=.26, slant=0, look=(.12, 0), tall=1.0, white='#fff8e6'))
    # Broken mirrors ride a slow ring behind it.
    glass = mat('#38d6f5', .12, 0, .25)
    for i in range(6):
        rig.bone(f'shard{i}', 'halo', (0, .3, 1.6))
        a = math.radians((-14, 28, 62, 118, 152, 194)[i])
        at = Vector((math.cos(a) * 1.36, .3, 1.6 + math.sin(a) * 1.22))
        way = Vector((math.cos(a), 0, math.sin(a)))
        group(rig, f'shard{i}', crystal(at, at + way * .3, .13, glass, 5, .3), crystal(at + way * .01, at - way * .24, .13, glass, 5, .3))
    return rig


def _shards(t, spread=0.0):
    return {f'shard{i}': {'loc': (.05 * wave(t, i / 6), 0, .06 * wave(t, i / 6 + .2)), 'scale': 1 + spread} for i in range(6)}


def _arms(t, size=.12, pull=(0, 0, 0)):
    return {f'~arm{i}': {'sway': (size, 0, size * .3), 'phase': t + i * .17, 'curl': .6, 'pull': pull} for i in range(7)}


def watcher_idle(t):
    up = wave(t)
    return {'root': {'loc': (0, 0, .035 * up)}, 'body': {'scale': (1 + .01 * up, 1, 1 - .01 * up)}, 'pupil': {'scale': (1 + .12 * wave(t, .2), 1, 1)}, 'lidT': {'rot': (3 + 3 * wave(t, .1), 0, 0)}, 'lidB': {'rot': (-2 * wave(t, .1), 0, 0)}, 'stalk0': {'rot': (0, 5 * wave(t, .3), 0)}, 'stalk1': {'rot': (0, 5 * wave(t, .6), 0)}, **_shards(t), **_arms(t)}


def watcher_walk(t):
    return {'root': {'loc': (0, 0, .045 * wave(t))}, 'body': {'rot': (6, 5, 3 * wave(t))}, 'lidT': {'rot': (7, 0, 0)}, 'stalk0': {'rot': (0, 7 * wave(t, .3), 0)}, 'stalk1': {'rot': (0, 7 * wave(t, .6), 0)}, **_shards(t), **_arms(t, .14, (-.12, .06, .03))}


def watcher_attack(t):
    """The lids close to a slit, then the eye flies open and every arm whips forward."""
    shut = keys(t, (0, 3), (F[2], 27), (F[3], -12), (F[4], -10), (1, 3))
    size = keys(t, (0, 1), (F[2], .94), (F[3], 1.02), (F[4], 1.02), (1, 1))
    wide_ = keys(t, (0, 1.12), (F[2], .5), (F[3], 1.9), (F[4], 1.7), (F[6], 1), (1, 1.12))
    lean = keys(t, (0, 0), (F[2], -9), (F[3], 9), (F[4], 7), (1, 0))
    whip = keys(t, (0, 0), (F[2], -.22), (F[3], .3), (F[4], .26), (1, 0))
    return {'>': keys(t, (0, 0), (F[2], -.06), (F[3], .03), (1, 0)), 'body': {'rot': (lean, 0, 0), 'scale': size}, 'eye': {'scale': 1 + .1 * max(0, size - 1) * 20 * .5, 'loc': (0, -.5 * max(0, size - 1), 0)}, 'pupil': {'scale': (wide_, 1, 1 + (wide_ - 1) * .12)}, 'lidT': {'rot': (shut, 0, 0)}, 'lidB': {'rot': (-shut * .7, 0, 0)}, 'stalk0': {'rot': (0, whip * 40, 0)}, 'stalk1': {'rot': (0, -whip * 30, 0)}, **_shards(t, .1 * max(0, whip)), **{f'~arm{i}': {'sway': (.07, 0, 0), 'phase': t + i * .17, 'pull': (whip * .3, -.5 * max(0, whip), abs(whip) * .9)} for i in range(7)}}


WATCHER = {'idle': watcher_idle, 'walk': watcher_walk, 'attack': watcher_attack}


# --- Skill poses: bigger wind-up and finish for every critter family ---------------------------

def slime_skill(t):
    size = keys(t, (0, 1), (F[2], .72), (F[3], 1.10), (F[4], .74), (F[5], 1.10), (F[6], .94), (1, 1))
    lean = keys(t, (0, 0), (F[2], -.24), (F[3], .28), (F[4], .22), (F[5], -.10), (1, 0))
    reach = keys(t, (0, 0), (F[2], -.08), (F[3], .09), (F[4], .08), (F[6], .02), (1, 0))
    high = keys(t, (0, 0), (F[2], 0), (F[3], .07), (F[4], 0), (1, 0))
    return {'>': reach, 'root': {'loc': (0, 0, high)}, 'body': {'scale': squash(size), 'slant': (lean * .88, -lean * .47)}, 'top': {'rot': (0, -lean * 68, 0)}, 'face': {'scale': 1 + .32 * abs(lean)}}


def jelly_skill(t):
    size = keys(t, (0, 1), (F[2], .78), (F[3], 1.10), (F[4], .90), (F[5], 1.05), (1, 1))
    tip = keys(t, (0, 0), (F[2], -14), (F[3], 20), (F[4], 15), (F[6], -3), (1, 0))
    reach = keys(t, (0, 0), (F[2], -.05), (F[3], .09), (F[4], .09), (1, 0))
    return {'>': reach, 'body': {'scale': squash(size), 'rot': (tip * .5, tip * .88, 0)}, 'whirl': {'rot': (0, tip * .8, 0), 'scale': 1 - abs(tip) * .014}, '~': {'sway': (.11, 0, 0), 'phase': t, 'pull': (tip * .013, -tip * .006, abs(tip) * .012)}}


def slug_skill(t):
    rear = keys(t, (0, 0), (F[2], .34), (F[3], -.34), (F[4], -.26), (F[6], .04), (1, 0))
    size = keys(t, (0, 1), (F[2], 1.18), (F[3], .84), (F[4], .80), (F[5], 1.06), (1, 1))
    reach = keys(t, (0, 0), (F[2], -.05), (F[3], .05), (F[4], .05), (1, 0))
    return {'>': reach, 'body': {'scale': squash(size), 'slant': (0, rear)}}


def toad_skill(t):
    size = keys(t, (0, 1), (F[2], .78), (F[3], 1.12), (F[4], 1.06), (F[5], .90), (1, 1))
    out = keys(t, (0, .02), (F[2], .02), (F[3], .88), (F[4], .88), (F[5], .35), (F[6], .02), (1, .02))
    gape = keys(t, (0, .02), (F[1], .02), (F[2], .95), (F[4], 1.15), (F[5], .7), (F[6], .02), (1, .02))
    tip = keys(t, (0, 0), (F[2], -12), (F[3], 12), (F[4], 10), (1, 0))
    reach = keys(t, (0, 0), (F[2], -.08), (F[3], -.04), (F[4], -.04), (1, 0))
    return {'>': reach, 'root': {'rot': (tip, 0, 0)}, 'body': {'scale': squash(size)}, 'gape': {'scale': gape}, 'tongue': {'scale': (.45 + .65 * out, out, .45 + .65 * out) if out > .03 else .02, 'rot': (4, 0, 48)}}


def titan_skill(t):
    arms = keys(t, (0, 0), (F[2], 96), (F[3], 4), (F[4], -18), (F[5], -8), (1, 0))
    lean = keys(t, (0, 0), (F[2], -12), (F[3], 22), (F[4], 19), (F[6], 3), (1, 0))
    size = keys(t, (0, 1), (F[2], 1.05), (F[3], .90), (F[4], .88), (F[5], 1.04), (1, 1))
    return {'>': keys(t, (0, 0), (F[2], -.05), (F[3], .06), (F[4], .06), (1, 0)), 'body': {'rot': (lean, lean * .35, 0), 'scale': (1 / size ** .5, 1 / size ** .5, size)}, 'armL': {'rot': (-arms, 0, -arms * .12)}, 'armR': {'rot': (-arms, 0, arms * .12)}, 'face': {'scale': 1 + .06 * max(0, lean) / 18}, '~': {'pull': (lean * .009, 0, 0)}}


def shroom_skill(t):
    lean = keys(t, (0, 0), (F[2], -18), (F[3], 24), (F[4], 20), (F[5], 6), (F[6], -5), (1, 0))
    size = keys(t, (0, 1), (F[2], 1.08), (F[3], .86), (F[4], .86), (F[5], 1.06), (1, 1))
    burst = keys(t, (0, 0), (F[2], -.10), (F[3], .95), (F[4], 1.15), (F[6], .25), (1, 0))
    spores = {f'spore{i}': {'loc': (x * burst, 0, z * burst), 'scale': 1 + .95 * max(0, burst)} for i, (x, z) in enumerate(((-.05, .10), (.06, .08), (.10, .04), (-.08, .05)))}
    return {'>': keys(t, (0, 0), (F[2], -.06), (F[3], -.02), (F[4], -.02), (1, 0)), 'body': {'rot': (lean * .45, lean * .58, 0), 'scale': squash(size)}, 'cap': {'scale': squash(1 + (size - 1) * 1.5), 'rot': (0, lean * .2, 0)}, 'armL': {'rot': (lean * 1.6, 0, 0)}, 'armR': {'rot': (lean * 1.6, 0, 0)}, **spores}


def leech_skill(t):
    rear = keys(t, (0, 0), (F[2], .26), (F[3], -.19), (F[4], -.15), (F[6], .04), (1, 0))
    size = keys(t, (0, 1), (F[2], 1.14), (F[3], .88), (F[4], .86), (F[5], 1.06), (1, 1))
    nod = keys(t, (0, 0), (F[2], -26), (F[3], 20), (F[4], 22), (1, 0))
    return {'>': keys(t, (0, 0), (F[2], -.08), (F[3], .01), (F[4], .02), (1, 0)), 'body': {'scale': squash(size), 'slant': (0, rear)}, 'head': {'rot': (nod, 0, 0), 'scale': keys(t, (0, 1), (F[2], .88), (F[3], 1.12), (F[4], 1.08), (1, 1))}}


def creeper_skill(t):
    lean = keys(t, (0, 0), (F[2], -18), (F[3], 18), (F[4], 14), (1, 0))
    whip = keys(t, (0, 0), (F[2], -.82), (F[3], 1.10), (F[4], .90), (F[6], .14), (1, 0))
    high = max(0, 1 - abs(whip)) * (1 if .2 < t < .8 else 0)
    grab = {'pull': (.30 * whip, -.32 * max(0, whip), .78 * abs(min(0, whip)) + .45 * max(0, whip) + .50 * high)}
    return {'>': keys(t, (0, 0), (F[2], -.09), (F[3], .06), (F[4], .06), (1, 0)), 'body': {'rot': (lean, lean * .5, 0)}, '~leg1': grab, '~leg2': grab, **{f'leaf{x}': {'rot': (-lean * 1.1, 0, 0)} for x in (-.72, -.3, .8, .5, -.12, .26)}}


def blade_skill(t):
    lean = keys(t, (0, 0), (F[2], -16), (F[3], 15), (F[5], 14), (1, 0))
    first = keys(t, (0, 0), (F[2], -74), (F[3], 82), (F[4], 64), (F[6], 0), (1, 0))
    second = keys(t, (0, 0), (F[2], -64), (F[3], 44), (F[4], 84), (F[5], 86), (F[6], 20), (1, 0))
    return {'>': keys(t, (0, 0), (F[2], -.09), (F[3], .03), (F[5], .04), (1, 0)), 'body': {'rot': (lean, 0, keys(t, (0, 0), (F[2], -30), (F[3], 28), (F[5], -20), (1, 0)))}, 'cap': {'rot': (-lean, 0, 0)}, 'armR': {'rot': (first, 0, first * .40)}, 'armL': {'rot': (second, 0, -second * .40)}, 'legL': {'rot': (lean * 1.0, 0, 0)}, 'legR': {'rot': (-lean * 1.0, 0, 0)}}


def bug_skill(t):
    rear = keys(t, (0, 0), (F[2], -30), (F[3], 15), (F[4], 12), (F[6], -3), (1, 0))
    high = keys(t, (0, 0), (F[2], .12), (F[3], .03), (F[4], 0), (1, 0))
    reach = keys(t, (0, 0), (F[2], -.07), (F[3], .09), (F[4], .09), (1, 0))
    bite = keys(t, (0, 0), (F[2], 38), (F[3], -20), (F[4], -26), (F[5], 0), (1, 0))
    paws = keys(t, (0, 0), (F[2], -42), (F[3], 14), (F[4], 10), (1, 0))
    size = keys(t, (0, 1), (F[2], 1.06), (F[3], .93), (F[4], .88), (F[5], 1.04), (1, 1))
    shell = max(0, -rear) * .65
    return {'>': reach, 'body': {'rot': (rear, 0, 0), 'loc': (0, 0, high), 'scale': squash(size)}, 'head': {'rot': (rear * .25, 0, 0)}, 'jawL': {'rot': (0, 0, bite)}, 'jawR': {'rot': (0, 0, -bite)}, 'leg0': {'rot': (paws, 0, 0), 'loc': (0, 0, high)}, 'leg3': {'rot': (paws, 0, 0), 'loc': (0, 0, high)}, 'shellL': {'rot': (0, shell, shell)}, 'shellR': {'rot': (0, -shell, -shell)}, '~': {'pull': (0, -rear * .007, .10 if rear < 0 else 0)}}


def fly_skill(t):
    tail = keys(t, (0, 0), (F[2], 42), (F[3], -58), (F[4], -50), (F[6], 8), (1, 0))
    body = keys(t, (0, 0), (F[2], 22), (F[3], -28), (F[4], -22), (1, 0))
    reach = keys(t, (0, 0), (F[2], -.16), (F[3], .12), (F[4], .14), (1, 0))
    high = keys(t, (0, 0), (F[2], .07), (F[3], .04), (F[4], .02), (1, 0))
    glow = keys(t, (0, 1), (F[2], .88), (F[3], 1.26), (F[4], 1.18), (1, 1))
    return {'>': reach, 'root': {'loc': (0, 0, high)}, 'body': {'rot': (body, 0, 0)}, 'head': {'rot': (-body * .6, 0, 0)}, 'tail': {'rot': (tail, 0, 0), 'scale': glow}, **_flap(t, 30, 4), '~': {'pull': (0, body * .007, 0)}}


def wisp_skill(t):
    size = keys(t, (0, 1), (F[2], .74), (F[3], 1.14), (F[4], 1.08), (1, 1))
    lean = keys(t, (0, 0), (F[2], -18), (F[3], 24), (F[4], 20), (1, 0))
    arms = keys(t, (0, 0), (F[2], 48), (F[3], -56), (F[4], -50), (1, 0))
    return {'>': keys(t, (0, 0), (F[2], -.12), (F[3], .10), (F[4], .11), (1, 0)), 'body': {'rot': (lean * .6, lean * .75, 0), 'scale': size}, 'armL': {'rot': (arms, 0, 0), 'loc': (0, arms * .004, 0)}, 'armR': {'rot': (arms, 0, 0), 'loc': (0, arms * .004, 0)}, **_flames(t, .09, (-lean * .012, 0, -abs(lean) * .006 + .06 * (size - 1)))}


def drifter_skill(t):
    arm = keys(t, (0, 0), (F[2], -72), (F[3], 36), (F[4], 30), (F[6], -4), (1, 0))
    lean = keys(t, (0, 0), (F[2], -14), (F[3], 20), (F[4], 16), (1, 0))
    return {'>': keys(t, (0, 0), (F[2], -.10), (F[3], .07), (F[4], .08), (1, 0)), 'root': {'loc': (0, 0, keys(t, (0, 0), (F[2], .04), (F[3], .07), (1, 0)))}, 'body': {'rot': (lean, 0, lean * -.85)}, 'head': {'rot': (-lean * .6, 0, 0)}, 'armL': {'rot': (arm * .9, 0, 0)}, 'armR': {'rot': (-arm * .42, 0, 0)}, 'lamp': {'rot': (-arm * .55, 0, 0), 'scale': keys(t, (0, 1), (F[2], 1.15), (F[3], 1.38), (F[4], 1.28), (1, 1))}}


def skull_skill(t):
    jaw = keys(t, (0, 4), (F[2], -4), (F[3], 44), (F[4], 46), (F[5], 32), (1, 4))
    lean = keys(t, (0, 0), (F[2], -16), (F[3], 14), (F[4], 12), (1, 0))
    ring = keys(t, (0, .02), (F[2], .02), (F[3], .72), (F[4], 1.18), (F[5], 1.48), (F[6], .02), (1, .02))
    gems = {f'gem{i}': {'loc': (0, 0, .09 * wave(t, i / 3) * math.sin(t * math.pi)), 'scale': 1 + .6 * math.sin(t * math.pi)} for i in range(3)}
    if t > .75:
        ring = .02
    return {'>': keys(t, (0, 0), (F[2], -.10), (F[3], .04), (1, 0)), 'body': {'rot': (lean, 0, 0), 'scale': squash(keys(t, (0, 1), (F[2], .90), (F[3], 1.08), (1, 1)))}, 'jaw': {'rot': (jaw, 0, 0)}, 'shout': {'scale': ring, 'loc': (.2 * ring, -.3 * ring, -.05), 'rot': (0, 0, 24)}, **gems, **_flames(t, .10, (0, .06, .14 * math.sin(t * math.pi)))}


def golem_skill(t):
    arms = keys(t, (0, 0), (F[2], 98), (F[3], 22), (F[4], 4), (F[5], 4), (1, 0))
    lean = keys(t, (0, 0), (F[2], -12), (F[3], 22), (F[4], 20), (F[6], 2), (1, 0))
    drop = keys(t, (0, 0), (F[2], .02), (F[3], -.07), (F[4], -.08), (1, 0))
    return {'>': keys(t, (0, 0), (F[2], -.05), (F[3], .07), (F[4], .08), (1, 0)), 'hips': {'loc': (0, 0, drop), 'rot': (lean * .45, 0, 0)}, 'chest': {'rot': (lean * .8, 0, 0)}, 'head': {'rot': (-lean * .65, 0, 0)}, 'core': {'scale': keys(t, (0, 1), (F[2], 1.30), (F[3], 1.22), (1, 1))}, 'armL': {'rot': (-arms, 0, -arms * .08)}, 'armR': {'rot': (-arms, 0, arms * .08)}, 'fistL': {'rot': (keys(t, (0, 0), (F[2], -26), (F[3], 0), (1, 0)), 0, 0)}, 'fistR': {'rot': (keys(t, (0, 0), (F[2], -26), (F[3], 0), (1, 0)), 0, 0)}, 'legL': {'rot': (lean * .45, 0, 0)}, 'legR': {'rot': (-lean * .45, 0, 0)}}


def watcher_skill(t):
    shut = keys(t, (0, 3), (F[2], 34), (F[3], -16), (F[4], -14), (1, 3))
    size = keys(t, (0, 1), (F[2], .88), (F[3], 1.04), (F[4], 1.04), (1, 1))
    wide_ = keys(t, (0, 1.12), (F[2], .40), (F[3], 2.15), (F[4], 1.95), (F[6], 1), (1, 1.12))
    lean = keys(t, (0, 0), (F[2], -14), (F[3], 12), (F[4], 9), (1, 0))
    whip = keys(t, (0, 0), (F[2], -.26), (F[3], .32), (F[4], .28), (1, 0))
    return {'>': keys(t, (0, 0), (F[2], -.07), (F[3], .03), (1, 0)), 'body': {'rot': (lean, 0, 0), 'scale': size}, 'eye': {'scale': 1 + .1 * max(0, size - 1) * 20 * .6, 'loc': (0, -.5 * max(0, size - 1), 0)}, 'pupil': {'scale': (wide_, 1, 1 + (wide_ - 1) * .14)}, 'lidT': {'rot': (shut, 0, 0)}, 'lidB': {'rot': (-shut * .7, 0, 0)}, 'stalk0': {'rot': (0, whip * 44, 0)}, 'stalk1': {'rot': (0, -whip * 34, 0)}, **_shards(t, .11 * max(0, whip)), **{f'~arm{i}': {'sway': (.07, 0, 0), 'phase': t + i * .17, 'pull': (whip * .30, -.52 * max(0, whip), abs(whip) * .95)} for i in range(7)}}


for _moves, _skill in (
    (SLIME, slime_skill), (JELLY, jelly_skill), (SLUG, slug_skill), (TOAD, toad_skill),
    (TITAN, titan_skill), (SHROOM, shroom_skill), (LEECH, leech_skill), (CREEPER, creeper_skill),
    (SPROUT, blade_skill), (BUG, bug_skill), (FLY, fly_skill), (WISP, wisp_skill),
    (DRIFTER, drifter_skill), (SKULL, skull_skill), (GOLEM, golem_skill), (WATCHER, watcher_skill),
):
    _moves['skill'] = _skill
