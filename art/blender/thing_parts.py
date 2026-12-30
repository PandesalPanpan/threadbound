"""What items and icons are made of: soft and cut shapes, family colours, family signs.

Everything faces the viewer at -Y. A sign or a finished thing is about one unit tall.
"""
from kit import *
from kit import _materials, _object, _turned
from gear import STEEL, GOLD, WOOD, steel, gilt

INK = '#3a3550'
PAPER = '#ffe9bd'


# --- Paint ---------------------------------------------------------------------------------------

def shiny(color, glow=0.0):
    return mat(color, 0.2, 0, glow)


def gemstuff(color, glow=0.2):
    return mat(color, 0.08, 0, glow)


def cloth(color):
    return mat(color, 0.75)


# --- Outlines: lists of (x, z) points ----------------------------------------------------------------

def ring(count, radius, start=90, squash=1):
    return [(math.cos(math.radians(start) + i / count * TAU) * radius, math.sin(math.radians(start) + i / count * TAU) * radius * squash) for i in range(count)]


def star(points, outer, inner, start=90):
    return [(math.cos(math.radians(start) + i / points * math.pi) * (inner if i % 2 else outer), math.sin(math.radians(start) + i / points * math.pi) * (inner if i % 2 else outer)) for i in range(points * 2)]


def curve(points, steps=6, closed=True):
    """A soft line through points. A point written twice in a row stays a sharp corner."""
    count, line = len(points), []
    for i in range(count if closed else count - 1):
        if points[i] == points[(i + 1) % count]:
            continue
        a, b, c, d = (Vector(points[(i + k) % count] if closed else points[max(0, min(count - 1, i + k))]) for k in (-1, 0, 1, 2))
        for step in range(steps):
            t = step / steps
            line.append(tuple(0.5 * ((2 * b) + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3)))
    if not closed:
        line.append(points[-1])
    return line


def sized(outline, size=1.0, at=(0, 0), turn=0):
    c, s = math.cos(math.radians(turn)), math.sin(math.radians(turn))
    return [(x * size * c - z * size * s + at[0], x * size * s + z * size * c + at[1]) for x, z in outline]


def mirrored(outline):
    return [(-x, z) for x, z in outline][::-1]


HEART = [(0.5 * math.sin(t / 48 * TAU) ** 3, 0.5 / 16 * (13 * math.cos(t / 48 * TAU) - 5 * math.cos(t / 24 * TAU) - 2 * math.cos(t / 16 * TAU) - math.cos(t / 12 * TAU)) + 0.06) for t in range(48)]
DROP = curve([(0, .56), (0, .56), (.15, .24), (.33, -.08), (.3, -.36), (0, -.52), (-.3, -.36), (-.33, -.08), (-.15, .24)])
LEAF = curve([(0, .55), (0, .55), (.2, .34), (.31, .05), (.22, -.27), (0, -.5), (0, -.5), (-.22, -.27), (-.31, .05), (-.2, .34)])
FLAME = curve([(0, -.5), (.27, -.43), (.42, -.18), (.4, .06), (.29, .27), (.29, .27), (.21, .1), (.13, .2), (.12, .38), (.03, .62), (.03, .62), (-.12, .42), (-.2, .2), (-.25, .06), (-.33, .2), (-.33, .2), (-.42, -.02), (-.41, -.22), (-.27, -.43)], 5)
BOLT = [(.14, .56), (-.3, -.07), (-.04, -.07), (-.17, -.56), (.31, .1), (.05, .1), (.3, .56)]
KITE = curve([(-.42, .4), (-.42, .4), (-.2, .44), (0, .54), (0, .54), (.2, .44), (.42, .4), (.42, .4), (.42, .02), (.27, -.32), (0, -.56), (0, -.56), (-.27, -.32), (-.42, .02)], 5)
HEATER = curve([(-.4, .46), (-.4, .46), (0, .5), (.4, .46), (.4, .46), (.41, 0), (.27, -.33), (0, -.55), (0, -.55), (-.27, -.33), (-.41, 0)], 5)
GEM = [(-.3, .42), (.3, .42), (.5, .14), (0, -.5), (-.5, .14)]
CRYSTAL = [(0, .55), (.26, .22), (.26, -.2), (0, -.55), (-.26, -.2), (-.26, .22)]
LOZENGE = [(0, .55), (.4, 0), (0, -.55), (-.4, 0)]
CROWN = [(-.44, -.3), (-.5, .26), (-.25, .02), (0, .4), (.25, .02), (.5, .26), (.44, -.3)]
CROSS = [(-.1, .55), (.1, .55), (.1, .22), (.38, .22), (.38, .02), (.1, .02), (.1, -.55), (-.1, -.55), (-.1, .02), (-.38, .02), (-.38, .22), (-.1, .22)]
PLUS = [(-.16, .48), (.16, .48), (.16, .16), (.48, .16), (.48, -.16), (.16, -.16), (.16, -.48), (-.16, -.48), (-.16, -.16), (-.48, -.16), (-.48, .16), (-.16, .16)]
ARROW = [(0, .56), (.5, .04), (.22, .04), (.22, -.5), (-.22, -.5), (-.22, .04), (-.5, .04)]
FEATHER = curve([(0, 0), (.09, .1), (.13, .5), (.09, .85), (0, 1), (-.09, .85), (-.12, .5), (-.09, .1)])


# --- Solids ------------------------------------------------------------------------------------------

def skin(rings, material, sharp=28, bevel=0.0):
    """A solid through rings of points; a ring of one point closes it to a tip."""
    mesh = bpy.data.meshes.new('skin')
    form = bmesh.new()
    made = [[form.verts.new(p) for p in points] for points in rings]
    for low, high in zip(made, made[1:]):
        count = max(len(low), len(high))
        for i in range(count):
            j = (i + 1) % count
            face = list(dict.fromkeys([low[i % len(low)], low[j % len(low)], high[j % len(high)], high[i % len(high)]]))
            if len(face) > 2:
                form.faces.new(face)
    for end in (made[0], made[-1]):
        if len(end) > 2:
            form.faces.new(end)
    bmesh.ops.recalc_face_normals(form, faces=form.faces)
    form.to_mesh(mesh)
    form.free()
    obj = _object('skin', mesh, material)
    if bevel:
        edge = obj.modifiers.new('edge', 'BEVEL')
        edge.width, edge.segments, edge.limit_method, edge.angle_limit = bevel, 3, 'ANGLE', math.radians(sharp)
    mesh.set_sharp_from_angle(angle=math.radians(sharp))
    return obj


def puff(outline, depth, material, at=(0, 0, 0), centre=(0, 0), full=0.6, back=0.45, rot=(0, 0, 0)):
    """A pillowy shape: hearts, flames, shields, drops. A smaller `full` is flatter with rounder edges."""
    rings = []
    for step in range(-4, 11):
        angle = step / (4 if step < 0 else 10) * math.pi / 2
        size = max(0.0, math.cos(angle)) ** full
        y = -depth * math.sin(angle) * (back if step < 0 else 1)
        rings.append([(centre[0], y, centre[1])] if size < 0.02 else [(centre[0] + (x - centre[0]) * size, y, centre[1] + (z - centre[1]) * size) for x, z in outline])
    return _turned(skin(rings, material, sharp=70), at, rot)


def cut(outline, depth, material, at=(0, 0, 0), table=0.55, centre=(0, 0), rot=(0, 0, 0), bevel=0.012, lift=(0, 0)):
    """A cut stone: slanted facets up to a flat table. table=0 runs to one point."""
    def scaled(size, y, up=(0, 0)):
        return [(centre[0] + (x - centre[0]) * size + up[0], y, centre[1] + (z - centre[1]) * size + up[1]) for x, z in outline]
    front = [(centre[0] + lift[0], -depth, centre[1] + lift[1])] if table == 0 else scaled(table, -depth, lift)
    return _turned(skin([scaled(0.7, depth * 0.55), scaled(1, depth * 0.12), scaled(1, -depth * 0.12), front], material, sharp=12, bevel=bevel), at, rot)


def blade(sections, thick, material, edge=0.018, bevel=0.01):
    """A ground blade. sections: [(z, left, right, ridge)]. A list of paints cuts it into coloured lengths."""
    if isinstance(material, (list, tuple)):
        if len(material) == 1:
            return blade(sections, thick, material[0], edge, bevel)
        marks = [round(i * (len(sections) - 1) / len(material)) for i in range(len(material) + 1)]
        return [blade(sections[low:high + 1], thick, paint, edge, bevel) for paint, low, high in zip(material, marks, marks[1:])]
    rings = []
    for z, left, right, ridge in sections:
        slim = min(1, (right - left) / 0.1)
        t, e = max(edge * slim, thick * slim), edge * slim
        rings.append([(left, -e, z), (ridge, -t, z), (right, -e, z), (right, e, z), (ridge, t, z), (left, e, z)])
    return shaded_right(skin(rings, material, sharp=14, bevel=bevel))


def shaded_right(obj):
    """Paints the sides that look right a deeper tone, so a ridge shows even at 30 pixels."""
    paint = obj.data.materials[0]
    color, rough, metal, glow, alpha = next(key for key, made in _materials.items() if made == paint)
    red, green, blue = (int(color[i:i + 2], 16) for i in (1, 3, 5))
    warm = red > blue + 24
    deep = '#' + ''.join(f'{round(c * k):02x}' for c, k in zip((red, green, blue), (.9, .72, .62) if warm else (.68, .76, .9)))
    obj.data.materials.append(mat(deep, rough, metal, glow, alpha))
    for face in obj.data.polygons:
        face.material_index = 1 if face.normal.x > .05 else 0
    return obj


def drape(profile, material, at=(0, 0, 0), folds=9, fold=0.06, gap=0, squash=0.7, thick=0.03):
    """Hanging cloth, open towards the viewer by `gap` degrees. profile: [(radius, z)], folds deepen downwards."""
    steps, span = 72, 360 - gap
    low, high = min(z for _, z in profile), max(z for _, z in profile)
    mesh = bpy.data.meshes.new('drape')
    form = bmesh.new()
    made = []
    for radius, z in profile:
        deep = fold * (high - z) / max(1e-4, high - low)
        row = []
        for i in range(steps + (1 if gap else 0)):
            a = math.radians(-90 + gap / 2 + i / steps * span)
            r = radius * (1 + deep * 2.2 * math.cos(folds * math.radians(i / steps * span)))
            row.append(form.verts.new((math.cos(a) * r, math.sin(a) * r * squash, z)))
        made.append(row)
    for lower, upper in zip(made, made[1:]):
        for i in range(len(lower) - (1 if gap else 0)):
            j = (i + 1) % len(lower)
            form.faces.new((lower[i], lower[j], upper[j], upper[i]))
    bmesh.ops.recalc_face_normals(form, faces=form.faces)
    form.to_mesh(mesh)
    form.free()
    obj = _object('drape', mesh, material)
    obj.location = at
    body = obj.modifiers.new('body', 'SOLIDIFY')
    body.thickness, body.offset = thick, 0
    return obj


def disc(radius, depth, material, at=(0, 0, 0), smooth=2):
    """A round plate facing the viewer."""
    return lathe(at, [(radius, -depth / 2), (radius, depth / 2)], material, (90, 0, 0), smooth=smooth, segments=48)


def loop(profile, material, at=(0, 0, 0), rot=(0, 0, 0), squash=1.0):
    """A closed outline of (radius, z) points turned around the middle, leaving it open: rings, belts, cuffs."""
    around = 56
    mesh = bpy.data.meshes.new('loop')
    form = bmesh.new()
    rows = [[form.verts.new((math.cos(a / around * TAU) * r, math.sin(a / around * TAU) * r * squash, z)) for a in range(around)] for r, z in profile]
    for i, row in enumerate(rows):
        above = rows[(i + 1) % len(rows)]
        for a in range(around):
            form.faces.new((row[a], row[(a + 1) % around], above[(a + 1) % around], above[a]))
    bmesh.ops.recalc_face_normals(form, faces=form.faces)
    form.to_mesh(mesh)
    form.free()
    obj = _turned(_object('loop', mesh, material), at, rot)
    mesh.set_sharp_from_angle(angle=math.radians(50))
    return obj


def hoop(radius, thick, material, at=(0, 0, 0), rot=(90, 0, 0), flat=1.0):
    """A ring. rot (90, 0, 0) faces the viewer, (0, 0, 0) lies down. flat: height against thickness."""
    return loop([(radius + math.cos(i / 14 * TAU) * thick, math.sin(i / 14 * TAU) * thick * flat) for i in range(14)], material, at, rot)


def strap(radius, high, material, z=0, squash=1.0, wall=.05, flare=0):
    """An open band lying down. flare: how much wider it is at the foot."""
    low, top, b = radius + flare, radius, min(.02, high * .3)
    return loop([(low - b, z - high / 2), (low, z - high / 2 + b), (top, z + high / 2 - b), (top - b, z + high / 2), (top - wall, z + high / 2 - b), (low - wall, z - high / 2 + b)], material, squash=squash)


def flat(parts):
    """Any nest of parts as one plain list."""
    out = []
    for part in parts if isinstance(parts, (list, tuple)) else [parts]:
        if isinstance(part, (list, tuple)):
            out += flat(part)
        elif part is not None:
            out.append(part)
    return out


def put(parts, at=(0, 0, 0), rot=(0, 0, 0), size=1.0):
    return moved(flat(parts), at, rot, size)


def spike(size, material, at, turn, wide=.3, depth=.3):
    """A thorn or claw pointing `turn` degrees right of up."""
    return cut([(0, size), (size * wide, -size * .25), (-size * wide, -size * .25)], size * depth, material, at, 0, rot=(0, turn, 0))


# --- Families ------------------------------------------------------------------------------------------

class Family:
    """Colours, a sign and a rank (0 plain, 3 splendid) shared by everything of one name."""

    def __init__(self, main, trim, grip, accent, fabric, sign, rank):
        self.main, self.trim, self.grip, self.accent, self.cloth, self.sign, self.rank = main, trim, grip, accent, fabric, sign, rank

    def metal(self):
        """Polished but bright: the light on it comes from paint, not from reflections of an empty sky."""
        return mat(self.main, .22, .12, .1)

    def edge(self):
        return gilt(self.trim)


RAINBOW = ['#ff6f91', '#ffb347', '#ffe45a', '#6fe39a', '#5fc3ff', '#a98bff']
GLASSY = ('glass', 'frost', 'rift', 'sky', 'ice', 'prism', 'rain')
FAMILIES = {name: Family(*look) for name, look in {
    # Named families of the item library.
    'ash': ('#bcc3d4', '#838ca6', '#6a5a66', '#ff8a3c', '#9298aa', 'flame', 1),
    'thread': ('#d3e2f6', GOLD, '#d8403a', '#ff5648', '#e5483c', 'knot', 2),
    'ember': ('#ff7a33', '#ffc53d', '#a83434', '#ffe066', '#ee5a2a', 'flame', 2),
    'moon': ('#d4e0ff', '#8e9bf5', '#5563d0', '#b7a2ff', '#6f7df0', 'moon', 2),
    'briar': ('#a4d987', '#a56b3c', '#7f4e2c', '#ff6fa5', '#4fae4a', 'leaf', 1),
    'guild': ('#d3e2f6', GOLD, '#2f6fe0', '#2f7fff', '#2f74ee', 'crest', 2),
    'cinder': ('#94707e', '#ff8a2e', '#6d4555', '#ff6a24', '#c8402e', 'flame', 2),
    'violet': ('#b98aff', GOLD, '#7444cc', '#e6c4ff', '#9a5cff', 'gem', 2),
    'dawn': ('#fff0c4', '#ffb02e', '#ff8a5c', '#ffd84a', '#ffb54a', 'sun', 3),
    'ironroot': ('#9fb0c6', '#94623a', '#74492a', '#6fc24a', '#7d8da3', 'leaf', 1),
    'bone': ('#fbeecb', '#d0ab74', '#a04c3c', '#ff6a5a', '#e8d6aa', 'skull', 1),
    'glass': ('#93efe6', '#dff4ff', '#2f9aa8', '#2fd0c8', '#4fcfca', 'swirl', 2),
    'bronze': ('#e09650', '#ffd27a', '#84502f', '#3fc2a0', '#c97a3c', 'crest', 1),
    'copper': ('#f08a54', '#ffcf7a', '#8f4d32', '#45cda4', '#3fb295', 'leaf', 1),
    'night': ('#7683f5', '#cdd4ff', '#454ab0', '#ffd84a', '#515cd8', 'moon', 2),
    'dusk': ('#e58ad8', '#ffb066', '#82459e', '#ffc76a', '#a855d0', 'eye', 2),
    'gloam': ('#8797e0', '#b8f0e0', '#515aa4', '#5ff0cc', '#5f6ec4', 'eye', 1),
    'sun': ('#ffd24a', '#fff2cc', '#e0602e', '#ff8a2e', '#ffb52e', 'sun', 3),
    'storm': ('#8fc4ff', '#ffd83a', '#3f66cc', '#ffe24a', '#3f78e8', 'bolt', 2),
    'warden': ('#d2e6e4', '#2fb08f', '#23806b', '#5fe0b8', '#2a9f82', 'crest', 2),
    'rune': ('#c2cee0', '#93a2bc', '#4d5a78', '#4fe6ff', '#5a78a8', 'rune', 2),
    'frost': ('#a4e6ff', '#e2f6ff', '#3f8cd0', '#4fbfff', '#6fc4f4', 'flake', 2),
    'lantern': ('#ffd48a', '#d89a3a', '#8a5230', '#ffe45a', '#d8963a', 'lantern', 1),
    'crownless': ('#dce2ee', '#ffc53d', '#b8344f', '#ff4d6a', '#cc3853', 'crown', 2),
    'mire': ('#b5c84a', '#86a23c', '#66663a', '#c46ae0', '#7d9638', 'drop', 1),
    'rift': ('#d870ff', '#5fe8ff', '#7440c4', '#5ff0ff', '#a548ec', 'gem', 3),
    'honey': ('#ffc63a', '#fff0b8', '#b0682a', '#ff9a1f', '#ffae1f', 'hex', 2),
    'vault': ('#b5c2d8', GOLD, '#465888', '#ffd24a', '#5068a8', 'keyhole', 3),
    'sky': ('#76caff', '#eaf8ff', '#3f7fe0', '#bff0ff', '#4fa8ff', 'gem', 3),
    'star': ('#8fa0ff', GOLD, '#4050c4', '#ffe24a', '#435ae0', 'star', 3),
    'grave': ('#b8d2c6', '#7f9f96', '#53697a', '#6df7a4', '#6a8f8a', 'skull', 1),
    'prism': ('#ffffff', '#fff6fb', '#8a6fe0', '#ff7ad0', '#b48bff', 'gem', 3),
    'hearth': ('#f0d2ba', '#ffb84a', '#b5402e', '#ff7a3a', '#d84a34', 'flame', 1),
    'wanderer': ('#d0dcea', '#b98048', '#80532f', '#5fb85a', '#5f9f5a', 'compass', 1),
    'goldleaf': ('#ffd24a', '#fff0b0', '#3f9a4a', '#5fc24a', '#3fa552', 'leaf', 3),
    'rain': ('#8fc8ff', '#d0e4f6', '#2f6fc0', '#3f9aff', '#3f84e0', 'drop', 2),
    # The plain series of the older item sheet.
    'wood': ('#cf9155', '#94613a', '#7f4e2e', '#e0b070', '#a56b3e', 'none', 0),
    'leather': ('#b87848', '#d8a060', '#7f4e2e', '#ffc53d', '#a3683c', 'none', 0),
    'iron': ('#b4c2d8', '#8794ae', '#6a4c3c', '#c0cbdc', '#8494ac', 'none', 0),
    'steel': ('#dbe8f8', GOLD, '#2f6fe0', '#3f8cff', '#3f7ff0', 'crest', 1),
    'gold': ('#ffcc3f', '#fff0b4', '#c8402e', '#ff4d5e', '#e0a828', 'sun', 2),
    'ice': ('#9ce2ff', '#e8f8ff', '#3f8cd0', '#4fbfff', '#5fb8f4', 'flake', 2),
    'void': ('#a06cff', '#6a45d8', '#5a3ab8', '#ff7af0', '#8450e8', 'eye', 2),
    'holy': ('#fff4d4', GOLD, '#e8a030', '#ffdf6a', '#fff0cc', 'cross', 3),
    'fire': ('#ff5a30', '#ffb52e', '#a02c2c', '#ffe066', '#e8402a', 'flame', 2),
    'crimson': ('#f04458', GOLD, '#8f2440', '#ff9aa4', '#d8304a', 'gem', 2),
    'nature': ('#7fd06a', '#a56b3c', '#7f4e2c', '#ffd84a', '#4caf50', 'leaf', 1),
    'arcane': ('#5f8cff', GOLD, '#5a4ad0', '#7fe0ff', '#4f6cf0', 'star', 2),
    'royal': ('#4f86ff', GOLD, '#3a55c8', '#ff4d5e', '#3f68ea', 'crown', 3),
    'shadow': ('#7c7ca8', '#e05a5a', '#565680', '#ff6a5a', '#66668f', 'moon', 1),
}.items()}


# --- Signs: small emblems that say which family a thing is from -------------------------------------------

def flame(size=1.0, at=(0, 0, 0), outer='#ff5a24', middle='#ff9a1f', inner='#ffe45a', depth=0.2, turn=0):
    return put([
        puff(FLAME, depth, shiny(outer, .35), centre=(0, -.15)),
        puff(sized(FLAME, .68, (.01, -.12)), depth * .72, shiny(middle, .45), (0, -depth * .62, 0), (0, -.24)),
        puff(sized(FLAME, .38, (.02, -.24)), depth * .5, shiny(inner, .6), (0, -depth * 1.12, 0), (0, -.32)),
    ], at, (0, turn, 0), size)


def crescent(size, material, at=(0, 0, 0), turn=20):
    points = [(math.cos(math.radians(a)) * .4, 0, math.sin(math.radians(a)) * .4) for a in range(75, 331, 17)]
    swell = [math.sin(i / (len(points) - 1) * math.pi) ** .8 + .03 for i in range(len(points))]
    return put(tube(points, .17, material, swell), at, (0, turn, 0), size)


def leaf(size=1.0, color='#4fbf4a', at=(0, 0, 0), turn=0, vein='#d6f0a0', depth=.09):
    parts = [puff(LEAF, depth, mat(color, .45), full=.8), limb((0, -depth * .75, -.62), (0, -depth * .8, .34), .032, .012, mat(vein, .5))]
    parts += [limb((0, -depth * .86, z), (side * .16, -depth * .55, z + .14), .016, .008, mat(vein, .5)) for side in (-1, 1) for z in (-.2, .04)]
    return put(parts, at, (0, turn, 0), size)


def leaf_pair(size, at, wide, turn=60, color='#58bb48'):
    return [leaf(size, color, (at[0] + s * wide, at[1], at[2]), s * turn) for s in (-1, 1)]


def wings(at, size=.4, count=3, step=.13, turn=30, color='#ffffff'):
    """Feathers on both sides of a point."""
    return [puff(sized(LEAF, size * (1 - i * .18)), .045, mat(color, .5), (s * (at[0] + i * .02), at[1], at[2] - i * step), rot=(0, s * (turn + i * 21), 0)) for s in (-1, 1) for i in range(count)]


def skull(size=1.0, bone='#fbeecb', dark=INK, at=(0, 0, 0), glow=None):
    parts = [melt([ball((0, 0, .1), (.4, .36, .36), mat(bone)), box((0, -.06, -.26), (.42, .42, .3), mat(bone), bevel=.1)], mat(bone, .5), .03, 5)]
    for side in (-1, 1):
        parts.append(ball((side * .165, -.3, .06), (.12, .09, .13), mat(glow or dark, .5, 0, 1.2 if glow else 0)))
        parts.append(limb((side * .07, -.27, -.27), (side * .07, -.27, -.4), .018, .018, mat(dark)))
    parts.append(cut([(0, .07), (.055, -.05), (-.055, -.05)], .03, mat(dark), (0, -.335, -.1), 0, bevel=0))
    return put(parts, at, size=size)


def snowflake(size=1.0, color='#7fd4ff', at=(0, 0, 0), thick=.055, core='#ffffff'):
    parts = []
    for i in range(6):
        a = math.radians(90 + i * 60)
        x, z = math.cos(a), math.sin(a)
        parts.append(limb((0, 0, 0), (x * .5, 0, z * .5), thick, thick * .8, shiny(color, .15)))
        for b in (a - math.radians(52), a + math.radians(52)):
            parts.append(limb((x * .28, 0, z * .28), (x * .28 + math.cos(b) * .19, 0, z * .28 + math.sin(b) * .19), thick * .8, thick * .6, shiny(color, .15)))
    parts.append(cut(ring(6, .16), .1, gemstuff(core), (0, -.03, 0)))
    return put(parts, at, size=size)


def swirl(color, at=(0, 0, 0), size=1.0, turns=1.6, thick=.09, glow=.0, wide=.42):
    points, steps = [], 26
    for i in range(steps + 1):
        t = i / steps
        points.append((math.cos(t * turns * TAU) * wide * (1 - t * .86), 0, math.sin(t * turns * TAU) * wide * (1 - t * .86)))
    return put(tube(points, thick, shiny(color, glow), [min(1, .15 + 3 * i / steps) * (1 - .5 * i / steps) for i in range(steps + 1)]), at, size=size)


def lamp(size=1.0, light='#ffe45a', frame='#d89a3a', at=(0, 0, 0)):
    parts = [
        lathe((0, 0, 0), [(.24, -.26), (.3, 0), (.24, .26)], mat(light, .3, 0, .9)), lathe((0, 0, -.33), [(.34, -.07), (.34, .07)], gilt(frame)),
        lathe((0, 0, .3), [(.35, -.06), (.3, .06), (.12, .2), (0, .22)], gilt(frame)), hoop(.1, .035, gilt(frame), (0, 0, .6)),
    ]
    parts += [limb((math.cos(a) * .3, math.sin(a) * .3, -.28), (math.cos(a) * .3, math.sin(a) * .3, .28), .035, .035, gilt(frame)) for a in (math.radians(b) for b in (-150, -90, -30, 90))]
    return put(parts, at, size=size)


def spark(color, at, size, points=4):
    return cut(star(points, size, size * .32), size * .3, shiny(color, .5), at, 0)


def bolt(size, color, at, turn=0, depth=.14, glow=.3):
    return put(slab((0, 0, 0), BOLT, depth, shiny(color, glow), bevel=.025), at, (0, turn, 0), size)


def jewel(color, at, size=.1, trim=GOLD, shape=None):
    """A set stone in a metal seat."""
    outline = shape or ring(8, .62, 22.5)
    return put([cut(outline, .22, gilt(trim), table=.85), cut(sized(outline, .8), .3, gemstuff(color, .24), (0, -.12, 0), .5)], at, size=size)


def clover(size=1.0, at=(0, 0, 0)):
    parts = [puff(sized(HEART, .5, (0, .27)), .1, mat('#3fb84a', .45), rot=(0, a, 0), centre=(0, .3)) for a in (45, 135, 225, 315)]
    return put(parts + [tube([(0, 0, 0), (.06, 0, -.3), (.16, 0, -.55)], .04, mat('#2f9a3e', .5)), ball((0, -.07, 0), .06, mat('#c8f0a0', .5))], at, size=size)


def sign(kind, size, at=(0, 0, 0), color='#ffffff', second=GOLD):
    """The emblem of a family, `size` tall, lying on a surface that faces the viewer."""
    paint = gilt(color) if color in (GOLD, '#ffd24a') else shiny(color, .12)
    if kind == 'flame':
        parts = flame(1, outer='#ff6a24', middle='#ffb02e', inner='#fff0a0', depth=.14)
    elif kind == 'moon':
        parts = crescent(1.05, paint, (.08, 0, 0))
    elif kind == 'leaf':
        parts = leaf(1, color if color != '#ffffff' else '#6fd25a', turn=18, vein='#e9ffc0')
    elif kind == 'star':
        parts = cut(star(5, .55, .25), .16, paint, table=0)
    elif kind == 'sun':
        parts = [cut(star(8, .55, .33), .08, paint, table=0), ball((0, -.04, 0), (.27, .12, .27), gilt(second))]
    elif kind == 'gem':
        parts = cut(LOZENGE, .16, gemstuff(color), table=.45)
    elif kind == 'bolt':
        parts = slab((0, 0, 0), BOLT, .14, paint, bevel=.03)
    elif kind == 'drop':
        parts = [puff(DROP, .16, shiny(color, .15), centre=(0, -.14)), ball((-.12, -.15, -.1), (.05, .03, .09), shiny('#ffffff', .6), (0, 25, 0))]
    elif kind == 'flake':
        parts = snowflake(1, color, thick=.07)
    elif kind == 'skull':
        parts = skull(.95)
    elif kind == 'eye':
        parts = [puff(curve([(-.5, 0), (-.5, 0), (0, .3), (.5, 0), (.5, 0), (0, -.3)]), .1, paint), ball((0, -.08, 0), (.18, .1, .2), shiny(second, .2)), ball((0, -.17, 0), (.07, .04, .1), mat(INK))]
    elif kind == 'crown':
        parts = [slab((0, 0, 0), CROWN, .14, paint, bevel=.03)] + [ball((x, -.02, z), .07, shiny('#ff4d5e', .2)) for x, z in ((-.5, .28), (0, .42), (.5, .28))]
    elif kind == 'cross':
        parts = slab((0, 0, 0), CROSS, .14, paint, bevel=.03)
    elif kind == 'hex':
        parts = [cut(ring(6, .24), .1, paint, (x, 0, z), .7) for x, z in ((0, .27), (-.235, -.14), (.235, -.14))]
    elif kind == 'keyhole':
        parts = [disc(.5, .1, paint), disc(.17, .12, mat(INK), (0, -.03, .1)), slab((0, -.03, -.1), [(-.07, .14), (.07, .14), (.13, -.18), (-.13, -.18)], .12, mat(INK), bevel=.01)]
    elif kind == 'rune':
        parts = [limb(a, b, .06, .06, shiny(color, .8)) for a, b in (((0, 0, .5), (0, 0, -.5)), ((0, 0, .45), (.28, 0, .18)), ((.28, 0, .18), (0, 0, -.05)), ((0, 0, -.05), (-.26, 0, -.3)))]
    elif kind == 'swirl':
        parts = swirl(color, thick=.11, turns=1.3)
    elif kind == 'knot':
        parts = [hoop(.21, .08, shiny('#fff0d4', .15), (x, y, z)) for x, y, z in ((-.17, 0, .1), (.17, -.04, .1), (0, -.08, -.17))]
    elif kind == 'lantern':
        parts = lamp(1, color)
    elif kind == 'compass':
        parts = [cut(star(4, .55, .17), .14, paint, table=0), cut(star(4, .33, .13, 45), .08, gilt(second), (0, .03, 0), table=0)]
    elif kind == 'crest':
        parts = cut(star(4, .55, .2), .15, paint, table=0)
    elif kind == 'heart':
        parts = puff(HEART, .2, shiny(color, .1), centre=(0, .02))
    elif kind == 'plus':
        parts = slab((0, 0, 0), PLUS, .16, paint, bevel=.04)
    else:
        parts = ball((0, 0, 0), (.3, .16, .3), paint)
    return put(parts, at, size=size)
