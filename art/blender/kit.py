"""Shared modelling kit for every Threadbound figure, item and building.

Bright, chunky, toy-like 3D: rounded shapes, saturated colours, warm sun, cool
sky light. Figures face the camera (-Y), Z is up, and a person stands about 2
units tall. Everything a figure has hangs on named bones, so one model gives
every animation frame.
"""
import math
import bpy
import bmesh
from mathutils import Matrix, Vector

TAU = math.tau


def rgb(value):
    """'#rrggbb' as the linear colour Blender works in."""
    value = value.lstrip('#')
    parts = [int(value[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    return [c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4 for c in parts]


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    _materials.clear()


_materials = {}


def mat(color, rough=0.55, metal=0.0, glow=0.0, alpha=1.0):
    """A painted material: darker and richer in the folds, lighter at the rim."""
    key = (color, rough, metal, glow, alpha)
    if key in _materials:
        return _materials[key]
    material = bpy.data.materials.new(f'{color}-{rough}-{metal}-{glow}-{alpha}')
    material.use_nodes = True
    nodes, links = material.node_tree.nodes, material.node_tree.links
    base = nodes['Principled BSDF']
    red, green, blue = rgb(color)
    shade = nodes.new('ShaderNodeAmbientOcclusion')
    shade.inputs['Distance'].default_value = 0.3
    shade.samples = 6
    blend = nodes.new('ShaderNodeMix')
    blend.data_type = 'RGBA'
    # Folds go darker towards a warm violet instead of grey, which keeps colours clean.
    blend.inputs[6].default_value = (red * 0.42 + 0.012, green * 0.34, blue * 0.46 + 0.02, 1)
    blend.inputs[7].default_value = (red, green, blue, 1)
    links.new(shade.outputs['AO'], blend.inputs[0])
    links.new(blend.outputs[2], base.inputs['Base Color'])
    base.inputs['Roughness'].default_value = rough
    base.inputs['Metallic'].default_value = metal
    base.inputs['Alpha'].default_value = alpha
    if glow:
        base.inputs['Emission Color'].default_value = (red, green, blue, 1)
        base.inputs['Emission Strength'].default_value = glow
    else:
        rim = nodes.new('ShaderNodeLayerWeight')
        rim.inputs['Blend'].default_value = 0.22
        power = nodes.new('ShaderNodeMath')
        power.operation = 'MULTIPLY'
        power.inputs[1].default_value = 0.35
        links.new(rim.outputs['Fresnel'], power.inputs[0])
        base.inputs['Emission Color'].default_value = (min(1, red * 1.2 + .05), min(1, green * 1.2 + .05), min(1, blue * 1.2 + .06), 1)
        links.new(power.outputs[0], base.inputs['Emission Strength'])
    _materials[key] = material
    return material


class Rig:
    """Bones as nested empties. Parts are placed in rest-pose world space."""

    def __init__(self):
        self.bones, self.rest = {}, {}
        self.bone('root', None, (0, 0, 0))

    def bone(self, name, parent, at):
        empty = bpy.data.objects.new(name, None)
        bpy.context.collection.objects.link(empty)
        origin = self.rest[parent] if parent else Vector((0, 0, 0))
        empty.parent = self.bones[parent] if parent else None
        empty.location = Vector(at) - origin
        self.bones[name], self.rest[name] = empty, Vector(at)
        empty['rest'] = tuple(empty.location)
        return name

    def attach(self, obj, bone):
        obj.parent = self.bones[bone]
        obj.matrix_parent_inverse = Matrix.Translation(-self.rest[bone])
        return obj

    def pose(self, moves):
        """moves: {bone: {'rot': (x, y, z) degrees, 'loc': offset, 'scale': n or tuple}}"""
        for name, empty in self.bones.items():
            move = moves.get(name, {})
            empty.location = Vector(empty['rest']) + Vector(move.get('loc', (0, 0, 0)))
            empty.rotation_euler = [math.radians(a) for a in move.get('rot', (0, 0, 0))]
            size = move.get('scale', 1)
            empty.scale = (size,) * 3 if isinstance(size, (int, float)) else size


def _object(name, mesh, material, smooth=True):
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    mesh.materials.append(material)
    if smooth:
        for face in mesh.polygons:
            face.use_smooth = True
    return obj


def _turned(obj, at, rot):
    obj.location = at
    obj.rotation_euler = [math.radians(a) for a in rot]
    return obj


def ball(at, size, material, rot=(0, 0, 0)):
    """An ellipsoid. size: radius or (x, y, z) radii."""
    mesh = bpy.data.meshes.new('ball')
    form = bmesh.new()
    bmesh.ops.create_uvsphere(form, u_segments=32, v_segments=18, radius=1)
    form.to_mesh(mesh)
    form.free()
    obj = _turned(_object('ball', mesh, material), at, rot)
    obj.scale = (size,) * 3 if isinstance(size, (int, float)) else size
    return obj


def box(at, size, material, rot=(0, 0, 0), bevel=0.05, taper=(1, 1)):
    """A rounded box. size: full (x, y, z). taper: top width and depth against the bottom."""
    mesh = bpy.data.meshes.new('box')
    form = bmesh.new()
    bmesh.ops.create_cube(form, size=1)
    for vertex in form.verts:
        top = vertex.co.z > 0
        vertex.co = Vector((vertex.co.x * size[0] * (taper[0] if top else 1), vertex.co.y * size[1] * (taper[1] if top else 1), vertex.co.z * size[2]))
    bmesh.ops.bevel(form, geom=form.edges[:], offset=min(bevel, min(size) * 0.49), segments=4, profile=0.5, affect='EDGES')
    form.to_mesh(mesh)
    form.free()
    return _turned(_object('box', mesh, material), at, rot)


def lathe(at, profile, material, rot=(0, 0, 0), segments=36, squash=(1, 1), smooth=2):
    """A turned shape. profile: [(radius, z), ...] from bottom to top."""
    mesh = bpy.data.meshes.new('lathe')
    form = bmesh.new()
    rings = []
    for radius, z in profile:
        if radius <= 1e-4:
            rings.append([form.verts.new((0, 0, z))])
        else:
            rings.append([form.verts.new((math.cos(i / segments * TAU) * radius * squash[0], math.sin(i / segments * TAU) * radius * squash[1], z)) for i in range(segments)])
    for lower, upper in zip(rings, rings[1:]):
        for i in range(segments):
            j = (i + 1) % segments
            corners = [lower[i % len(lower)], lower[j % len(lower)], upper[j % len(upper)], upper[i % len(upper)]]
            unique = list(dict.fromkeys(corners))
            if len(unique) > 2:
                form.faces.new(unique)
    for ring in (rings[0], rings[-1]):
        if len(ring) > 2:
            form.faces.new(ring)
    bmesh.ops.recalc_face_normals(form, faces=form.faces)
    form.to_mesh(mesh)
    form.free()
    obj = _turned(_object('lathe', mesh, material), at, rot)
    if smooth:
        rounded = obj.modifiers.new('round', 'BEVEL')
        rounded.width, rounded.segments, rounded.limit_method, rounded.angle_limit = 0.025, 3, 'ANGLE', math.radians(35)
    return obj


def limb(start, end, r1, r2, material):
    """A capsule from start to end, thicker or thinner along the way."""
    start, end = Vector(start), Vector(end)
    axis = end - start
    length = max(axis.length, 1e-4)
    steps = 6
    profile = [(r1 * math.sin(i / steps * math.pi / 2), -r1 * math.cos(i / steps * math.pi / 2)) for i in range(steps + 1)]
    profile += [(r2 * math.cos(i / steps * math.pi / 2), length + r2 * math.sin(i / steps * math.pi / 2)) for i in range(steps + 1)]
    obj = lathe((0, 0, 0), profile, material, segments=24, smooth=0)
    obj.matrix_world = Matrix.Translation(start) @ axis.to_track_quat('Z', 'Y').to_matrix().to_4x4()
    obj.location, obj.rotation_mode = start, 'QUATERNION'
    obj.rotation_quaternion = axis.to_track_quat('Z', 'Y')
    return obj


def slab(at, outline, thick, material, rot=(0, 0, 0), bevel=0.03, round_off=0):
    """A flat shape cut from outline points (x, z), thick along Y. Blades, shields, wings, leaves."""
    mesh = bpy.data.meshes.new('slab')
    form = bmesh.new()
    front = [form.verts.new((x, -thick / 2, z)) for x, z in outline]
    back = [form.verts.new((x, thick / 2, z)) for x, z in outline]
    form.faces.new(front)
    form.faces.new(back[::-1])
    for i in range(len(outline)):
        j = (i + 1) % len(outline)
        form.faces.new((front[i], back[i], back[j], front[j]))
    bmesh.ops.recalc_face_normals(form, faces=form.faces)
    form.to_mesh(mesh)
    form.free()
    obj = _turned(_object('slab', mesh, material), at, rot)
    if round_off:
        soft = obj.modifiers.new('soft', 'SUBSURF')
        soft.levels = soft.render_levels = round_off
    if bevel:
        edge = obj.modifiers.new('edge', 'BEVEL')
        edge.width, edge.segments, edge.limit_method, edge.angle_limit = bevel, 3, 'ANGLE', math.radians(30)
    return obj


def tube(points, radius, material, taper=None):
    """A bent tube through points: tails, horns, bows, ropes. taper: radius factor per point."""
    curve = bpy.data.curves.new('tube', 'CURVE')
    curve.dimensions, curve.bevel_depth, curve.bevel_resolution, curve.resolution_u, curve.use_fill_caps = '3D', radius, 6, 10, True
    line = curve.splines.new('NURBS')
    line.points.add(len(points) - 1)
    for index, point in enumerate(points):
        line.points[index].co = (*point, 1)
        line.points[index].radius = taper[index] if taper else 1
    line.use_endpoint_u, line.order_u = True, min(4, len(points))
    obj = bpy.data.objects.new('tube', curve)
    bpy.context.collection.objects.link(obj)
    curve.materials.append(material)
    return obj


def melt(parts, material, detail=0.035, soften=8):
    """Melts overlapping parts into one smooth body, for animals and anything organic."""
    bpy.context.view_layer.update()
    graph = bpy.context.evaluated_depsgraph_get()
    form = bmesh.new()
    for part in parts:
        shaped = part.evaluated_get(graph)
        mesh = shaped.to_mesh()
        piece = mesh.copy()
        piece.transform(part.matrix_world)
        form.from_mesh(piece)
        shaped.to_mesh_clear()
        bpy.data.meshes.remove(piece)
    mesh = bpy.data.meshes.new('melted')
    form.to_mesh(mesh)
    form.free()
    for part in parts:
        bpy.data.objects.remove(part)
    mesh.materials.clear()
    obj = _object('melted', mesh, material)
    joined = obj.modifiers.new('join', 'REMESH')
    joined.mode, joined.voxel_size, joined.use_smooth_shade = 'VOXEL', detail, True
    if soften:
        relaxed = obj.modifiers.new('relax', 'SMOOTH')
        relaxed.factor, relaxed.iterations = 0.6, soften
    return obj


def group(rig, bone, *parts):
    for part in parts:
        if isinstance(part, (list, tuple)):
            group(rig, bone, *part)
        elif part is not None:
            rig.attach(part, bone)


def moved(parts, at=(0, 0, 0), rot=(0, 0, 0), size=1.0):
    """Places a finished set of parts, such as a weapon built at the origin."""
    bpy.context.view_layer.update()
    place = Matrix.Translation(at) @ Matrix.Rotation(math.radians(rot[2]), 4, 'Z') @ Matrix.Rotation(math.radians(rot[1]), 4, 'Y') @ Matrix.Rotation(math.radians(rot[0]), 4, 'X') @ Matrix.Scale(size, 4)
    for part in parts:
        part.matrix_world = place @ part.matrix_world
    bpy.context.view_layer.update()
    return parts


def eyes(at, gap, size, iris='#2a2020', look=(0, 0), white='#ffffff', lid=None):
    """A lively pair of eyes on a face pointing at -Y. `at` is the middle between them."""
    parts = []
    for side in (-1, 1):
        x, y, z = at[0] + side * gap, at[1], at[2]
        parts.append(ball((x, y, z), (size, size * 0.55, size * 1.15), mat(white, 0.25)))
        parts.append(ball((x + look[0] * size - side * size * 0.12, y - size * 0.34, z + look[1] * size), (size * 0.56, size * 0.3, size * 0.66), mat(iris, 0.2)))
        parts.append(ball((x + look[0] * size + size * 0.12, y - size * 0.6, z + size * (0.28 + look[1])), size * 0.17, mat('#ffffff', 0.2, 0, 0.8)))
        if lid:
            parts.append(ball((x, y + size * 0.05, z + size * 0.42), (size * 1.12, size * 0.6, size * 0.8), mat(lid, 0.6), (18, side * 14, 0)))
    return parts


# --- Camera, light and output ---------------------------------------------------------------

def studio(height=2.3, middle=1.0, turn=28, tilt=10, pixels=288, samples=40):
    """Warm sun from the upper left, blue sky fill, and a bright edge light from behind."""
    scene = bpy.context.scene
    scene.render.engine = 'CYCLES'
    scene.cycles.device, scene.cycles.samples = 'CPU', samples
    scene.cycles.max_bounces, scene.cycles.diffuse_bounces, scene.cycles.glossy_bounces = 4, 2, 2
    scene.cycles.use_denoising = True
    scene.cycles.seed = 7
    scene.render.film_transparent = True
    scene.render.resolution_x = scene.render.resolution_y = pixels
    scene.render.resolution_percentage = 100
    scene.render.use_persistent_data = True
    scene.render.image_settings.file_format, scene.render.image_settings.color_mode = 'PNG', 'RGBA'
    scene.view_settings.view_transform, scene.view_settings.look = 'Standard', 'None'
    world = bpy.data.worlds.new('sky')
    scene.world = world
    world.use_nodes = True
    world.node_tree.nodes['Background'].inputs[0].default_value = (0.62, 0.78, 1.0, 1)
    world.node_tree.nodes['Background'].inputs[1].default_value = 0.5
    for name, rot, power, color, size in (
        ('sun', (46, -30, -18), 3.3, (1.0, 0.93, 0.80), 0.35),
        ('edge', (-60, 34, 0), 2.6, (0.80, 0.92, 1.0), 0.3),
        ('front', (78, 24, 10), 0.55, (1.0, 0.90, 0.86), 0.9),
    ):
        light = bpy.data.lights.new(name, 'SUN')
        light.energy, light.color, light.angle = power, color, size
        lamp = bpy.data.objects.new(name, light)
        lamp.rotation_euler = [math.radians(a) for a in rot]
        bpy.context.collection.objects.link(lamp)
    view = bpy.data.cameras.new('view')
    view.type, view.ortho_scale, view.clip_end = 'ORTHO', height, 100
    camera = bpy.data.objects.new('view', view)
    angle = math.radians(tilt)
    camera.location = (0, -20 * math.cos(angle), middle + 20 * math.sin(angle))
    camera.rotation_euler = (math.pi / 2 - angle, 0, 0)
    bpy.context.collection.objects.link(camera)
    scene.camera = camera
    return scene


def turn_figure(rig, degrees):
    """Turns a finished figure towards the viewer's right, the way every figure faces."""
    stand = bpy.data.objects.new('stand', None)
    bpy.context.collection.objects.link(stand)
    rig.bones['root'].parent = stand
    stand.rotation_euler = (0, 0, math.radians(degrees))
    return stand


def shoot(path):
    bpy.context.scene.render.filepath = str(path)
    bpy.ops.render.render(write_still=True)
