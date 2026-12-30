"""Faces, hair, beards and hats for everybody on two legs.

Everything is placed in rest-pose space around the middle of the head, Z = 1.5,
with the face towards -Y. The eyes, brows and mouth carry the whole character at
phone size, so they are large, clean and never shaded grey.
"""
from gear import *
from kit import _materials as _heads  # cleared with every new scene
from kit import _object, _turned

Z = 1.5
INK = '#33201f'


def clean(color, rough=0.25, glow=0.0):
    """Flat colour without fold shading: eyes, teeth and lips stay bright under a hat."""
    key = ('clean', color, rough, glow)
    if key not in _heads:
        material = bpy.data.materials.new(f'clean-{color}')
        material.use_nodes = True
        base = material.node_tree.nodes['Principled BSDF']
        base.inputs['Base Color'].default_value = (*rgb(color), 1)
        base.inputs['Roughness'].default_value = rough
        base.inputs['Emission Color'].default_value = (*rgb(color), 1)
        base.inputs['Emission Strength'].default_value = glow
        _heads[key] = material
    return _heads[key]


def cloth(color, rough=0.72, low=0.80, high=1.14):
    """Painted cloth: lighter at the top, deeper at the hem, like a hand-painted miniature."""
    key = ('cloth', color, rough, low, high)
    if key not in _heads:
        material = mat(color, rough).copy()
        nodes, links = material.node_tree.nodes, material.node_tree.links
        base = nodes['Principled BSDF']
        source = base.inputs['Base Color'].links[0].from_socket
        where, split, span = nodes.new('ShaderNodeTexCoord'), nodes.new('ShaderNodeSeparateXYZ'), nodes.new('ShaderNodeMapRange')
        span.inputs['To Min'].default_value, span.inputs['To Max'].default_value = low, high
        scale = nodes.new('ShaderNodeVectorMath')
        scale.operation = 'SCALE'
        links.new(where.outputs['Generated'], split.inputs[0])
        links.new(split.outputs[2], span.inputs['Value'])
        links.new(source, scale.inputs[0])
        links.new(span.outputs[0], scale.inputs['Scale'])
        links.new(scale.outputs[0], base.inputs['Base Color'])
        _heads[key] = material
    return _heads[key]


def skin_paint(color, blush='#ff5a4a', stubble=None, flush=0.34):
    """Skin with warm folds, rosy cheeks, nose and ears, and a shaved jaw if asked."""
    key = ('skin', color, blush, stubble, flush)
    if key in _heads:
        return _heads[key]
    material = bpy.data.materials.new(f'skin-{color}')
    material.use_nodes = True
    nodes, links = material.node_tree.nodes, material.node_tree.links
    base = nodes['Principled BSDF']
    red, green, blue = rgb(color)
    fold = nodes.new('ShaderNodeAmbientOcclusion')
    fold.inputs['Distance'].default_value, fold.samples = 0.22, 6

    def mix(amount, dark, light):
        blend = nodes.new('ShaderNodeMix')
        blend.data_type = 'RGBA'
        for index, value in ((0, amount), (6, dark), (7, light)):
            if isinstance(value, (int, float)):
                blend.inputs[index].default_value = value
            elif isinstance(value, (tuple, list)):
                blend.inputs[index].default_value = (*value[:3], 1)
            else:
                links.new(value, blend.inputs[index])
        return blend.outputs[2]

    where = nodes.new('ShaderNodeTexCoord').outputs['Object']

    def spot(at, reach, strength):
        away = nodes.new('ShaderNodeVectorMath')
        away.operation = 'DISTANCE'
        away.inputs[1].default_value = at
        links.new(where, away.inputs[0])
        fade = nodes.new('ShaderNodeMapRange')
        fade.interpolation_type = 'SMOOTHSTEP'
        for name, value in (('From Min', 0), ('From Max', reach), ('To Min', strength), ('To Max', 0)):
            fade.inputs[name].default_value = value
        links.new(away.outputs['Value'], fade.inputs['Value'])
        return fade.outputs[0]

    tone = (red, green, blue)
    if stubble:
        tone = mix(spot((0, -.2, Z - .3), .26, .55), tone, rgb(stubble))
    warm = [red * .55 + .45 * min(1, red * 1.05), green * .52, blue * .5]
    for at, reach, strength in (((-.2, -.25, Z - .085), .14, flush), ((.2, -.25, Z - .085), .14, flush), ((0, -.4, Z - .06), .13, flush * .9), ((-.36, .02, Z - .02), .12, flush), ((.36, .02, Z - .02), .12, flush)):
        tone = mix(spot(at, reach, strength), tone, warm)
    color_out = mix(fold.outputs['AO'], (red * .62, green * .36, blue * .32), tone)
    links.new(color_out, base.inputs['Base Color'])
    base.inputs['Roughness'].default_value = 0.48
    links.new(color_out, base.inputs['Emission Color'])
    base.inputs['Emission Strength'].default_value = 0.10
    _heads[key] = material
    return material


def cut_ball(at, size, material, height=0.0, tilt=0.0, keep='above', rot=(0, 0, 0)):
    """Part of an ellipsoid above or below a slanted plane: eyelids, mouths, caps."""
    mesh = bpy.data.meshes.new('cut')
    form = bmesh.new()
    bmesh.ops.create_uvsphere(form, u_segments=32, v_segments=24, radius=1)
    normal = Vector((math.sin(math.radians(tilt)), 0, math.cos(math.radians(tilt))))
    if keep == 'below':
        normal = -normal
    result = bmesh.ops.bisect_plane(form, geom=form.verts[:] + form.edges[:] + form.faces[:], plane_co=(0, 0, height), plane_no=normal, clear_inner=True)
    edges = [e for e in result['geom_cut'] if isinstance(e, bmesh.types.BMEdge)]
    if edges:
        bmesh.ops.edgenet_fill(form, edges=edges)
    bmesh.ops.scale(form, vec=size, verts=form.verts)
    form.to_mesh(mesh)
    form.free()
    obj = _turned(_object('cut', mesh, material), at, rot)
    for face in mesh.polygons:
        face.use_smooth = len(face.vertices) < 6
    return obj


def _lid_line(size, height, tilt, material, thick, flick=0.0):
    """The dark line along an eyelid's edge."""
    points, slope = [], math.tan(math.radians(tilt))
    for i in range(9):
        x = -.96 + 1.92 * i / 8
        level = height - x * slope
        depth = math.sqrt(max(0.0, 1 - x * x - level * level))
        points.append(Vector((x * size[0], -depth * size[1] - .004, level * size[2])))
    if flick:
        end = points[-1 if flick > 0 else 0]
        extra = end + Vector((math.copysign(.03, flick), .008, abs(flick)))
        points = points + [extra] if flick > 0 else [extra] + points
    taper = [.5] + [1] * (len(points) - 2) + [.5]
    return tube(points, thick, material, taper)


# How far the upper lid is open (0 to 1), its slant (+ is angry), the lower lid, the brow's inner and outer
# height, and the mouth.
MOODS = {
    'smile': dict(open=.66, slant=2, low=-.80, brow=(.0, .014), mouth='smile'),
    'grin': dict(open=.70, slant=-2, low=-.66, brow=(.012, .016), mouth='grin'),
    'calm': dict(open=.46, slant=-3, low=-.85, brow=(.004, .0), mouth='soft'),
    'smirk': dict(open=.44, slant=9, low=-.76, brow=(-.024, .030), mouth='smirk'),
    'stern': dict(open=.46, slant=16, low=-.80, brow=(-.034, .018), mouth='flat'),
    'fierce': dict(open=.46, slant=24, low=-.62, brow=(-.052, .040), mouth='snarl'),
    'bold': dict(open=.56, slant=12, low=-.74, brow=(-.028, .024), mouth='grin'),
    'tired': dict(open=.36, slant=-9, low=-.80, brow=(.018, -.012), mouth='soft'),
    'eager': dict(open=.80, slant=-3, low=-.9, brow=(.024, .026), mouth='grin'),
}


def face(rig, skin, iris='#5a3a22', mood='smile', fem=False, brow='#5a3a24', lips=None, jaw='normal', stubble=None, freckles=False, paint=None,
         glasses=None, patch=None, eye_white='#ffffff', nose=1.0, look=(-.1, 0), mouth=True, glow_eyes=0.0, brow_thick=1.0, flush=0.34, ears=True):
    z, feel = Z, MOODS[mood]
    flesh = skin_paint(skin, stubble=stubble, flush=flush)
    wide = {'normal': 1.0, 'soft': .93, 'square': 1.12, 'thin': .86}[jaw]
    parts = [ball((0, .02, z + .06), (.325, .32, .31), flesh), ball((0, -.07, z - .14), (.262 * wide, .235, .185), flesh),
             ball((0, -.2, z - .235), ((.085 if fem else .115) * wide, .095, .085), flesh)]
    parts += [ball((s * .165 * wide, -.18, z - .09), (.115, .11, .105), flesh) for s in (-1, 1)]
    if fem:
        parts += [limb((0, -.29, z + .02), (0, -.338, z - .055), .022, .036 * nose, flesh), ball((0, -.348, z - .06), (.040 * nose, .038 * nose, .034 * nose), flesh)]
    else:
        parts += [limb((0, -.285, z + .05), (0, -.35, z - .045), .032, .046 * nose, flesh), ball((0, -.36, z - .055), (.056 * nose, .052 * nose, .046 * nose), flesh)]
        parts += [ball((s * .042 * nose, -.325, z - .068), .034 * nose, flesh) for s in (-1, 1)]
    head = melt(parts, flesh, .02, 5)
    group(rig, 'head', limb((0, .01, 1.1), (0, 0, 1.3), .115 if fem else .135, .115 if fem else .13, flesh), head)
    for s in (-1, 1) if ears else ():
        group(rig, 'head', melt([ball((s * .335, .03, z - .015), (.05, .075, .095), flesh, (0, s * 10, s * 20)), ball((s * .325, .01, z - .075), (.035, .045, .045), flesh)], flesh, .02, 3),
              ball((s * .365, .005, z - .01), (.022, .04, .055), clean('#%02x%02x%02x' % tuple(int(c * f) for c, f in zip(bytes.fromhex(skin.lstrip('#')), (.88, .72, .68))), .6), (0, s * 10, s * 24)))

    # Eyes sit in the face like buttons: white, coloured ring, dark middle, bright spark.
    size = (.083, .05, .100) if fem else (.078, .048, .092)
    lid_tone = clean('#%02x%02x%02x' % tuple(int(c * f) for c, f in zip(bytes.fromhex(skin.lstrip('#')), (.93, .82, .80))), .55)
    for s in (-1, 1):
        at, turn = (s * .125, -.262, z + .015), (4, 0, s * 17)
        if patch and s == -1:
            group(rig, 'head', *moved([ball((0, -.01, 0), (.095, .05, .1), cloth(patch))], at, turn))
            continue
        x, up = look[0] * size[0] - s * size[0] * .06, look[1] * size[2]
        parts = [ball((0, 0, 0), size, clean(eye_white, .2, .25 + glow_eyes)),
                 ball((x, -size[1] * .62, up), (size[0] * .66, size[1] * .46, size[2] * .70), clean(iris, .2, .12 + glow_eyes)),
                 ball((x, -size[1] * .80, up), (size[0] * .38, size[1] * .36, size[2] * .42), clean('#1b1218', .2)),
                 ball((x - size[0] * .20, -size[1] * 1.10, up + size[2] * .26), (.017, .009, .020), clean('#ffffff', .2, 1.2)),
                 ball((x + size[0] * .22, -size[1] * 1.06, up - size[2] * .26), (.009, .006, .010), clean('#ffffff', .2, .7))]
        shell = (size[0] * 1.09, size[1] * 1.34, size[2] * 1.07)
        # The slant always closes the inner corner first, whichever side the eye is on.
        parts += [cut_ball((0, 0, 0), shell, lid_tone, feel['open'], -s * feel['slant'], 'above'), cut_ball((0, 0, 0), shell, lid_tone, feel['low'], 0, 'below'),
                  _lid_line(shell, feel['open'], -s * feel['slant'], clean(INK, .6), .0155 if fem else .0115, s * .028 if fem else 0)]
        group(rig, 'head', *moved(parts, at, turn))
    rig.bone('brows', 'head', (0, -.28, z + .15))
    thick = (.019 if fem else .032) * brow_thick
    for s in (-1, 1):
        inner, outer = feel['brow']
        lift = .022 if mood == 'smirk' and s == 1 else 0
        group(rig, 'brows', tube([(s * .052, -.318, z + .128 + inner + lift), (s * .13, -.312, z + .158 + (inner + outer) / 2 + lift), (s * .225, -.245, z + .126 + outer + lift)], thick, clean(brow, .7), [1.05, 1.1, .35]), ball((s * .052, -.318, z + .128 + inner + lift), thick * 1.03, clean(brow, .7)))
    if mouth:
        group(rig, 'head', _mouth(feel['mouth'], z - .165, lips or ('#c9504e' if fem else '#9a463c'), fem))
    if freckles:
        group(rig, 'head', *[ball((s * x, -.292 - .0 + (x - .13) * .55, z + dz), (.011, .006, .009), clean('#c4703f', .6)) for s in (-1, 1) for x, dz in ((.115, -.085), (.155, -.07), (.15, -.105), (.195, -.085))])
    if paint:
        group(rig, 'head', *[tube([(s * .10, -.300, z - .072), (s * .17, -.282, z - .085), (s * .245, -.215, z - .085)], .017, clean(paint, .6), [.8, 1.1, .5]) for s in (-1, 1)],
              *[tube([(s * .125, -.297, z - .115), (s * .18, -.270, z - .125), (s * .235, -.215, z - .125)], .012, clean(paint, .6), [.8, 1.1, .5]) for s in (-1, 1)])
    if glasses:
        for s in (-1, 1):
            group(rig, 'head', *moved([_ring(.098, .013, glasses)], (s * .125, -.34, z + .01), (90, 0, s * 12)))
        group(rig, 'head', limb((-.035, -.362, z + .02), (.035, -.362, z + .02), .011, .011, gilt(glasses)), *[limb((s * .222, -.315, z + .02), (s * .33, .0, z + .03), .010, .010, gilt(glasses)) for s in (-1, 1)])
    return flesh


def _ring(radius, thick, color, metal=True):
    """A hoop lying flat around Z."""
    return _loop([(math.cos(a) * radius, math.sin(a) * radius, 0) for a in [i / 40 * TAU for i in range(41)]], thick, gilt(color) if metal else clean(color))


def _mouth(kind, z, tone, fem):
    y, ink = -.292, clean(tone, .5)
    if kind == 'grin':
        inside = clean('#6d1f2b', .5)
        return moved([cut_ball((0, 0, 0), (.098, .034, .078), inside, .1, 0, 'below'), cut_ball((0, -.006, 0), (.084, .034, .030), clean('#ffffff', .3, .15), .15, 0, 'below'),
                      ball((0, -.014, -.052), (.04, .02, .018), clean('#f0757a', .5)),
                      tube([(-.108, .012, .014), (-.05, -.030, .002), (0, -.036, -.001), (.05, -.030, .002), (.108, .012, .014)], .012 if not fem else .013, ink, [.6, 1, 1, 1, .6])], (0, y + .002, z + .012), (-9, 0, 0))
    lines = {
        'smile': ([(-.095, .018, .022), (-.05, -.008, -.006), (0, -.015, -.014), (.05, -.008, -.006), (.095, .018, .022)], .0135),
        'soft': ([(-.065, .004, .010), (0, -.013, -.003), (.065, .004, .010)], .0135),
        'smirk': ([(-.075, .008, -.006), (-.02, -.012, -.012), (.05, -.008, .002), (.108, .020, .040)], .0135),
        'flat': ([(-.075, .008, -.006), (0, -.012, .002), (.075, .008, -.006)], .0145),
        'snarl': ([(-.095, .018, -.026), (-.05, -.008, .004), (0, -.013, .010), (.05, -.008, .004), (.095, .018, -.026)], .0145),
    }
    points, thick = lines[kind]
    parts = [tube([(x, dy, dz) for x, dy, dz in points], thick * (1.25 if fem else 1), ink, [.55] + [1.1] * (len(points) - 2) + [.55])]
    if fem and kind != 'snarl':
        parts.append(ball((0, .0, -.030), (.036, .016, .013), ink))
    return moved(parts, (0, y, z), (-9, 0, 0))


# --- Hair ------------------------------------------------------------------------------------

def hair(rig, style, color, covered=False, tie='#e5483c', hooded=False):
    """Chunky locks melted together. Under a hat only the fringe, sides and lengths show."""
    if style in (None, 'none', 'bald'):
        return
    z, tone = Z, cloth(color, .5, .74, 1.2)

    roots = {}

    def lock(points, r, taper):
        # A round root, so no lock ever starts with a flat cut end.
        strand = tube(points, r, tone, taper)
        roots[strand.name] = ball(points[0], r * taper[0] * .98, tone)
        return strand

    def both(points, r, taper):
        return [lock([(s * x, y, h) for x, y, h in points], r, taper) for s in (-1, 1)]

    side = both([(.31, -.10, z + .20), (.345, -.09, z + .06), (.335, -.06, z - .08)], .062, [1.1, 1, .25])
    nape = [ball((0, .13, z - .02), (.325, .225, .2), tone)]
    shell = [ball((0, .065, z + .135), (.364, .345, .30), tone)]
    if covered:
        shell = [ball((0, .09, z + .05), (.348, .30, .19), tone)]
        fringe = [lock([(-.16, -.22, z + .25), (.02, -.335, z + .215), (.23, -.285, z + .13)], .06, [.9, 1.1, .3]), lock([(-.12, -.24, z + .25), (-.2, -.30, z + .20), (-.29, -.22, z + .10)], .052, [.9, 1.1, .3])]
    else:
        fringe = [lock([(-.13, -.08, z + .40), (.03, -.32, z + .38), (.28, -.28, z + .195)], .092, [.8, 1.1, .22]), lock([(-.12, -.12, z + .40), (-.02, -.34, z + .31), (.13, -.33, z + .215)], .072, [.8, 1.05, .2]),
                  lock([(-.12, -.06, z + .40), (-.24, -.27, z + .32), (-.335, -.19, z + .15)], .085, [.8, 1.1, .25])]
    parts = shell + nape
    if style in ('short', 'swept'):
        parts += side + fringe
        if not covered:
            parts += [lock([(-.1, .0, z + .42), (.14, .0, z + .47), (.35, .04, z + .31)], .105, [.8, 1.1, .3]), lock([(-.08, .1, z + .42), (-.02, .28, z + .42), (.04, .44, z + .24)], .11, [.8, 1.1, .3]),
                      lock([(-.12, .06, z + .4), (-.28, .14, z + .36), (-.39, .18, z + .18)], .095, [.8, 1.1, .3])]
            if style == 'swept':
                parts += [lock([(-.16, -.16, z + .36), (.0, -.28, z + .52), (.26, -.2, z + .46)], .10, [.7, 1.2, .2]), lock([(-.1, -.04, z + .42), (.08, -.06, z + .56), (.32, .06, z + .48)], .10, [.7, 1.2, .2])]
        parts += [lock([(x, .22, z - .05), (x * 1.15, .31, z - .17), (x * 1.25, .34, z - .25)], .08, [1, 1, .25]) for x in (-.2, -.02, .16)]
    elif style == 'crop':
        parts = [ball((0, .045, z + .10), (.343, .335, .30), tone)] if not covered else shell
        parts += both([(.32, -.09, z + .16), (.335, -.07, z + .04), (.325, -.05, z - .06)], .035, [1.1, 1, .3])
    elif style == 'spiky':
        parts += side + (fringe if covered else [])
        if not covered:
            parts += [lock([(x, y, z + .28), (x * 1.35, y * 1.3 - .02, z + h * .8), (x * 1.9 + .06, y * 1.5 + .05, z + h)], .13, [1.1, .9, .06]) for x, y, h in ((.0, -.12, .60), (-.16, -.06, .53), (.17, -.05, .56), (-.12, .14, .52), (.13, .15, .50), (-.25, .06, .36), (.25, .06, .38))]
            parts += [lock([(x, -.2, z + .33), (x * 1.3 + .03, -.35, z + .28), (x * 1.5 + .06, -.34, z + .20)], .072, [1, 1, .15]) for x in (-.17, .0, .15)]
    elif style in ('long', 'wavy'):
        bend = .05 if style == 'wavy' else 0
        parts += fringe if covered else [lock([(.02, -.08, z + .42), (-.13, -.33, z + .30), (-.315, -.235, z + .02)], .092, [.8, 1.1, .5]), lock([(.02, -.08, z + .42), (.16, -.33, z + .30), (.32, -.235, z + .02)], .092, [.8, 1.1, .5])]
        parts += both([(.31, -.13, z + .12), (.365 + bend, -.12, z - .12), (.33 - bend, -.13, z - .34), (.35 + bend, -.17, z - .50)], .088, [1, 1.1, 1, .2])
        parts += both([(.28, .06, z + .1), (.36 + bend, .1, z - .15), (.32 - bend, .12, z - .4), (.34 + bend, .12, z - .6)], .12, [1, 1.1, 1, .2])
        parts += [lock([(x, .2, z + .1), (x * 1.15, .3, z - .2), (x * 1.1, .28, z - .45), (x * 1.25, .33, z - .68)], .14, [1, 1.1, 1, .2]) for x in (-.18, .0, .18)]
    elif style == 'bob':
        parts += (fringe if covered else [lock([(.12, -.1, z + .4), (-.02, -.34, z + .34), (-.28, -.265, z + .165)], .09, [.8, 1.1, .3]), lock([(.12, -.1, z + .4), (.05, -.35, z + .30), (-.07, -.33, z + .205)], .072, [.8, 1.05, .2]), lock([(.12, -.08, z + .4), (.24, -.28, z + .3), (.32, -.2, z + .1)], .09, [.8, 1.1, .3])])
        parts += both([(.32, -.1, z + .15), (.385, -.1, z - .06), (.37, -.15, z - .2), (.29, -.22, z - .235)], .092, [1, 1.15, 1.1, .25])
        parts += both([(.29, .1, z + .1), (.38, .1, z - .1), (.33, .1, z - .27)], .13, [1, 1.1, .6])
        parts += [lock([(x, .22, z + .1), (x * 1.1, .33, z - .1), (x, .27, z - .28)], .14, [1, 1.1, .5]) for x in (-.15, .15)]
    elif style in ('tail', 'queue', 'highbun', 'bun', 'braid', 'braids', 'twin'):
        parts += both([(.30, -.13, z + .20), (.35, -.14, z + .02), (.325, -.17, z - .14)], .05, [1.1, 1, .15])
        parts += fringe if covered else [lock([(-.1, -.02, z + .42), (-.02, -.33, z + .37), (.22, -.30, z + .20)], .082, [.8, 1.1, .2]), lock([(-.1, -.05, z + .41), (-.21, -.29, z + .30), (-.32, -.21, z + .13)], .078, [.8, 1.1, .2])]
    elif style == 'curly':
        spots = [(math.cos(a) * r, math.sin(a) * r + .07, z + h) for h, r, n, o in (((.05, .36, 13, 0), (.22, .37, 13, .2), (.38, .27, 9, .1), (.47, .1, 4, 0)) if not covered else ((-.08, .37, 13, .2), (.06, .38, 13, 0))) for a in [(i + o) / n * TAU for i in range(n)]]
        # The face stays free of curls.
        parts += [ball(spot, .115, tone) for spot in spots if spot[1] > -.16 or spot[2] > z + .24]
        parts += [ball((x, .27, z - .14), .115, tone) for x in (-.2, 0, .2)]
        if covered:
            parts += [ball((x, -.27 + abs(x) * .3, z + .19), .07, tone) for x in (-.24, -.1, .06, .2)]
    elif style == 'locs':
        for i in range(13):
            a = math.pi * (i / 12) * 1.24 - .37
            x, y = math.cos(a) * .33, math.sin(a) * .29 + .05
            parts.append(lock([(x * .75, y * .75, z + .3), (x * 1.12, y * 1.1, z + .12), (x * 1.15, y * 1.15, z - .16), (x * 1.18, y * 1.18, z - .36 - .05 * (i % 3))], .058, [1, 1.1, 1.05, .8]))
        parts += fringe if covered else both([(.05, -.05, z + .42), (.16, -.29, z + .34), (.31, -.21, z + .1)], .065, [1, 1.1, .5])
    elif style == 'balding':
        parts = [ball((0, .11, z + .01), (.355, .27, .17), tone)] + both([(.325, -.02, z + .12), (.36, .0, z + .02), (.34, -.02, z - .10)], .06, [1, 1.1, .4])
    elif style == 'mohawk':
        parts = [ball((0, .045, z + .09), (.336, .33, .295), cloth(color, .7, .74, 1.2))]
        parts += [lock([(0, y * .9, z + .28), (0, y * 1.25 + .02, z + h * .85), (.02, y * 1.45 + .09, z + h)], .105, [1.1, 1, .15]) for y, h in ((-.22, .50), (-.12, .60), (.0, .66), (.12, .62), (.23, .52), (.31, .36))]
    elif style == 'slick':
        parts += both([(.31, -.08, z + .2), (.345, -.05, z + .05), (.33, .02, z - .07)], .05, [1, 1, .3])
        parts += [lock([(x * .6, -.24, z + .27), (x, -.06, z + .425 - abs(x) * .4), (x * 1.1, .2, z + .37 - abs(x) * .4), (x * .8, .39, z + .08)], .085, [.5, 1.1, 1.1, .4]) for x in (-.27, -.14, 0, .14, .27)]
        parts += [lock([(x, .24, z + .02), (x * 1.1, .33, z - .16), (x * 1.3, .36, z - .27)], .09, [1, 1, .2]) for x in (-.17, .0, .17)]
    if hooded:
        # Only what frames the face: anything wider would poke through the cloth.
        parts = [lock([(-.12, -.18, z + .27), (.04, -.315, z + .235), (.24, -.265, z + .10)], .062, [.9, 1.1, .3]), lock([(-.10, -.20, z + .27), (-.18, -.285, z + .19), (-.28, -.205, z + .05)], .055, [.9, 1.1, .3]), ball((0, .0, z + .15), (.31, .28, .19), tone)]
        if style not in ('short', 'crop', 'slick', 'spiky'):
            parts += both([(.27, -.17, z + .12), (.29, -.19, z - .06), (.23, -.255, z - .22), (.21, -.30, z - .36)], .058, [1, 1.1, 1, .2])
    group(rig, 'head', melt(parts + [roots[part.name] for part in parts if part.name in roots], tone, .021, 3))
    band = clean(tie, .6)
    if style in ('tail', 'queue'):
        base = z - .02 if covered or style == 'queue' else z + .27
        rig.bone('tail', 'head', (0, .33, base))
        group(rig, 'tail', _turned(_ring(.085, .035, tie, False), (0, .385, base), (75, 0, 0)), melt([ball((0, .35, base), .085, tone), lock([(0, .34, base), (.05, .54, base + .06), (.14, .60, base - .2), (.10, .5, base - .52)], .125, [.7, 1.15, 1.05, .1]), lock([(0, .34, base), (-.02, .56, base + .03), (.02, .56, base - .22), (-.02, .5, base - .42)], .11, [.7, 1.1, 1, .1])], tone, .024, 3))
    if style in ('bun', 'highbun') and not covered:
        y, h = (.1, .47) if style == 'highbun' else (.33, .27)
        group(rig, 'head', melt([ball((0, y, z + h), (.145, .14, .13), tone), tube([(-.12, y, z + h - .03), (0, y - .13, z + h + .03), (.12, y, z + h + .04), (0, y + .13, z + h)], .05, tone)], tone, .022, 3), _turned(_ring(.105, .03, tie, False), (0, y - (.0 if style == 'highbun' else .07), z + h - .1), (0 if style == 'highbun' else 35, 0, 0)))
    if style in ('braid', 'braids'):
        for s in ((1,) if style == 'braid' else (-1, 1)):
            path = [(s * .30, .08, z - .12), (s * .335, -.03, z - .24), (s * .325, -.15, z - .35), (s * .30, -.235, z - .46), (s * .275, -.275, z - .57), (s * .26, -.29, z - .67)]
            knots = [ball((x + s * .022 * (-1) ** i, y, h), (.085 - i * .005, .075, .078), tone, (0, 28 * (-1) ** i, 0)) for i, (x, y, h) in enumerate(path)]
            group(rig, 'head', melt(knots, tone, .02, 2), ball((s * .255, -.295, z - .735), (.05, .05, .035), band), limb((s * .255, -.295, z - .76), (s * .25, -.30, z - .85), .045, .012, tone))
    if style == 'twin':
        for s in (-1, 1):
            low = -.02 if covered else .14
            group(rig, 'head', _turned(_ring(.07, .032, tie, False), (s * .37, .1, z + low), (0, 78, 0)), melt([ball((s * .47, .1, z + low + .01), .12, tone), ball((s * .53, .08, z + low - .13), .115, tone), ball((s * .49, .06, z + low - .26), .095, tone), ball((s * .53, .05, z + low - .36), .055, tone), ball((s * .42, .06, z + low - .11), .085, tone)], tone, .022, 2))


def beard(rig, color, style='full'):
    z, tone = Z, cloth(color, .62, .78, 1.16)

    def both(points, r, taper):
        return [tube([(s * x, y, h) for x, y, h in points], r, tone, taper) for s in (-1, 1)]

    tash = both([(.0, -.345, z - .105), (.075, -.350, z - .118), (.15, -.305, z - .165), (.19, -.27, z - .16)], .042, [.9, 1.2, .8, .1])
    if style == 'moustache':
        group(rig, 'head', melt(tash, tone, .014, 1))
        return
    if style == 'curl':
        group(rig, 'head', *both([(.0, -.345, z - .112), (.07, -.345, z - .13), (.15, -.305, z - .125), (.185, -.275, z - .07)], .026, [.9, 1.2, .8, .15]))
        return
    if style == 'horseshoe':
        group(rig, 'head', melt(tash + both([(.115, -.315, z - .13), (.135, -.295, z - .22), (.125, -.285, z - .32)], .043, [1, 1, .5]), tone, .015, 1))
        return
    if style == 'goatee':
        group(rig, 'head', melt(both([(.0, -.345, z - .110), (.07, -.342, z - .118), (.125, -.305, z - .165)], .028, [.9, 1.1, .4]) + [tube([(0, -.292, z - .245), (0, -.31, z - .32), (0, -.29, z - .42)], .062, tone, [.9, 1.1, .12])], tone, .015, 1))
        return
    jaw = both([(.325, -.03, z + .03), (.315, -.09, z - .12), (.225, -.2, z - .24), (.0, -.27, z - .31)], .085, [.6, 1, 1.2, 1.2])
    if style == 'full':
        locks = [tube([(x * .8, -.23, z - .27), (x, -.29, z - .36), (x * .9, -.26, z - .45)], .09, tone, [1.1, 1, .2]) for x in (-.16, -.055, .055, .16)]
    elif style == 'long':
        locks = [tube([(x, -.23, z - .27), (x * .95, -.33, z - .42), (x * .6, -.34, z - .62), (x * .3, -.32, z - .80)], .105, tone, [1.1, 1.15, .9, .15]) for x in (-.17, -.06, .06, .17)]
    elif style == 'braided':
        locks = [tube([(x * .8, -.23, z - .27), (x, -.3, z - .37), (x * .8, -.28, z - .46)], .095, tone, [1.1, 1, .3]) for x in (-.18, .18)]
        for s in (-1, 1):
            group(rig, 'head', melt([ball((s * .085, -.325 - i * .004, z - .42 - i * .075), (.075 - i * .006, .07, .055), tone) for i in range(4)], tone, .018, 1), lathe((s * .085, -.335, z - .70), [(.052, -.02), (.052, .02)], gilt()), limb((s * .085, -.335, z - .72), (s * .085, -.335, z - .78), .042, .012, tone))
        locks += [ball((0, -.26, z - .34), (.16, .1, .09), tone)]
    else:  # short
        locks = []
    group(rig, 'head', melt(jaw + locks + tash + [ball((0, -.215, z - .30), (.15, .1, .07), tone)], tone, .019, 2))


# --- Hats ------------------------------------------------------------------------------------

COVERS = ('helm', 'plume', 'horned', 'hood', 'wizard', 'cap', 'brim', 'skullcap', 'straw', 'feather', 'turban', 'bandana', 'miner', 'kettle', 'tricorn', 'beret', 'flatcap', 'veil', 'cone', 'fur', 'winged', 'pot')


def _bowl(material, low=.17, high=.50, r=.392):
    """The round crown every helmet shares."""
    return lathe((0, .03, Z), [(r, low), (r + .006, low + .06), (r * .955, low + .14), (r * .8, low + .235), (r * .52, high - .03), (r * .25, high), (0, high + .005)], material, segments=48, squash=(1, .98))


def _rim(material, low=.13, r=.40, tall=.075):
    return _band(material, r + .014, Z + low, Z + low + tall)


def _band(material, r, low, high, r2=None):
    """A soft-edged ribbon around the head."""
    r2, inside = r if r2 is None else r2, .035
    curve = [(r - inside, low + .004), (r - .008, low + .002), (r, low + .016), (r2, high - .016), (r2 - .008, high - .002), (r2 - inside, high - .004)]
    return lathe((0, .03, 0), curve, material, segments=48, squash=(1, .98), smooth=0)


def hat(rig, kind, color, trim=GOLD, second='#e5483c'):
    if not kind:
        return
    z = Z
    soft, hard = cloth(color), steel(color)
    edge = gilt(trim) if trim == GOLD else cloth(trim)
    extra = cloth(second)
    cheeks = [box((s * .365, -.03, z - .02), (.05, .2, .32), hard, (4, s * -5, s * -8), bevel=.022) for s in (-1, 1)]
    if kind == 'helm':
        parts = [_bowl(hard), _rim(edge), box((0, -.385, z + .07), (.062, .055, .2), edge, (-4, 0, 0), bevel=.02)] + cheeks
        parts.append(tube([(0, -.35, z + .22), (0, -.2, z + .46), (0, .05, z + .515), (0, .3, z + .42), (0, .41, z + .22)], .035, edge))
    elif kind == 'plume':
        crest = [tube([(0, y, z + h), (0, y * 1.2 + .02, z + h + .16), (0, y * 1.25 + .1, z + h + .22)], .10, extra, [1, 1.15, .35]) for y, h in ((-.24, .42), (-.12, .48), (.0, .50), (.12, .49), (.24, .44), (.35, .34), (.42, .2))]
        parts = [_bowl(hard), _rim(edge), melt(crest, extra, .024, 2), tube([(0, -.33, z + .3), (0, -.18, z + .47), (0, .05, z + .53), (0, .3, z + .43), (0, .42, z + .2)], .042, edge)] + cheeks
    elif kind == 'horned':
        parts = [_bowl(hard), _rim(edge), box((0, -.385, z + .07), (.062, .055, .2), edge, (-4, 0, 0), bevel=.02)] + cheeks
        parts += [tube([(s * .34, .03, z + .28), (s * .55, .03, z + .30), (s * .66, .0, z + .48), (s * .58, -.03, z + .68)], .098, mat('#fff0cf', .5), [1.15, 1.05, .75, .06]) for s in (-1, 1)]
        parts += [_turned(lathe((0, 0, 0), [(.10, 0), (.118, .02), (.118, .06), (.10, .08)], edge), (s * .36, .03, z + .28), (0, s * 82, 0)) for s in (-1, 1)]
    elif kind in ('hood', 'cowl'):
        tip = [tube([(0, .1, z + .36), (0, .3, z + .45), (0, .46, z + .32)], .15, soft, [1.1, .9, .1])] if kind == 'hood' else [limb((0, .06, z + .36), (0, .14, z + .52), .17, .03, soft)]
        parts = [melt([cut_ball((0, .10, z + .07), (.425, .37, .415), soft, -.75, 0, 'above')] + tip + [tube([(-.27, -.16, z - .30), (-.385, -.19, z - .02), (-.31, -.235, z + .27), (0, -.265, z + .41), (.31, -.235, z + .27), (.385, -.19, z - .02), (.27, -.16, z - .30)], .078, soft)], soft, .024, 3),
                 tube([(-.255, -.235, z - .29), (-.355, -.265, z - .02), (-.285, -.31, z + .25), (0, -.34, z + .375), (.285, -.31, z + .25), (.355, -.265, z - .02), (.255, -.235, z - .29)], .022, edge),
                 _mantle(soft, edge)]
    elif kind == 'wizard':
        parts = [drape((0, .03, z + .2), [(.33, -.01), (.60, -.045), (.615, -.02), (.36, .05), (.325, .1), (.27, .25), (.20, .40), (.12, .54)], soft, folds=5, depth=.03), tube([(0, .03, z + .70), (.02, .06, z + .86), (.12, .14, z + .94), (.24, .18, z + .88)], .135, soft, [1, .75, .5, .1]),
                 _band(edge, .358, z + .26, z + .37, .338)]
    elif kind == 'cap':
        parts = [melt([ball((0, .04, z + .22), (.405, .385, .2), soft), ball((.12, .12, z + .33), (.29, .28, .15), soft)], soft, .024, 4), _rim(edge, .13, .385, .07)]
    elif kind == 'beret':
        parts = [melt([ball((.05, .03, z + .30), (.47, .43, .13), soft, (0, 10, 0)), ball((0, .03, z + .22), (.39, .38, .12), soft)], soft, .024, 4), _rim(edge, .14, .378, .06), limb((.03, .03, z + .42), (.05, .05, z + .50), .025, .02, soft)]
    elif kind == 'flatcap':
        parts = [melt([ball((0, .05, z + .27), (.42, .41, .15), soft), ball((0, -.1, z + .29), (.36, .3, .11), soft), ball((0, -.36, z + .185), (.27, .15, .035), soft, (14, 0, 0))], soft, .022, 3), _rim(edge, .14, .378, .05), ball((0, .03, z + .43), .035, soft)]
    elif kind in ('brim', 'straw'):
        wide = .60 if kind == 'brim' else .72
        parts = [lathe((0, .03, z + .22), [(.3, -.03), (wide * .8, -.025 if kind == 'brim' else -.03), (wide, .02 if kind == 'brim' else -.045), (wide + .01, .045 if kind == 'brim' else -.022), (.38, .04), (.345, .08), (.315, .24), (.24, .31), (.12, .30 if kind == 'brim' else .35), (0, .29 if kind == 'brim' else .36)], soft, segments=48),
                 _band(extra if kind == 'straw' else edge, .372, z + .265, z + .365, .356)]
        if kind == 'straw':
            parts += [_turned(_ring(r, .010, '#dba23c', False), (0, .03, z + .22 + h), (0, 0, 0)) for r, h in ((.47, .024), (.56, .004), (.65, -.014))]
    elif kind == 'feather':
        parts = [melt([ball((0, .05, z + .25), (.395, .4, .19), soft), limb((0, .1, z + .33), (0, .36, z + .40), .19, .06, soft)], soft, .024, 4),
                 slab((0, -.02, z + .17), [(-.43, .30), (-.2, .48), (.2, .48), (.43, .30), (.40, -.06), (.0, -.56), (-.40, -.06)], .05, edge, (-86, 0, 0), bevel=.02, round_off=2),
                 tube([(.33, .05, z + .22), (.46, .16, z + .44), (.47, .34, z + .64), (.40, .52, z + .70)], .062, extra, [.4, 1.1, 1, .1])]
    elif kind == 'turban':
        parts = [melt([ball((0, .04, z + .28), (.40, .39, .20), soft), ball((.02, .06, z + .43), (.24, .24, .13), soft)] + [tube([(x * f, .04 + (y - .04) * f, z + a + b * lift) for x, y, lift in ((-.37, -.12, 0), (-.1, -.40, 1), (.27, -.28, 1.4), (.42, .06, 1), (.18, .42, 0), (-.25, .38, 0), (-.41, .05, 0))], .085, soft) for a, b, f in ((.20, .02, 1), (.29, .07, .97), (.40, -.03, .76))], soft, .022, 2),
                 ball((-.05, -.42, z + .29), (.062, .04, .075), clean(second, .15, .3)), _turned(_ring(.07, .016, trim), (-.05, -.44, z + .29), (90, 0, 0)), tube([(-.05, -.42, z + .36), (-.03, -.42, z + .52), (.05, -.38, z + .62)], .045, clean('#fff6e0', .7), [.5, 1.1, .1])]
    elif kind == 'bandana':
        parts = [cut_ball((0, .045, z + .11), (.385, .372, .335), soft, .14, 0, 'above'), _rim(soft, .135, .378, .075), melt([ball((.27, .32, z + .16), .07, soft), tube([(.27, .33, z + .16), (.40, .44, z + .10), (.44, .48, z - .08)], .06, soft, [.8, 1.2, .3]), tube([(.27, .33, z + .16), (.30, .48, z + .06), (.28, .52, z - .14)], .06, soft, [.8, 1.2, .3])], soft, .02, 2)]
        parts += [ball((x, y, h), (.032, .02, .032), clean('#ffffff', .6)) for x, y, h in ((-.2, -.28, z + .30), (.05, -.29, z + .345), (-.02, -.355, z + .2), (.24, -.255, z + .27))]
    elif kind == 'miner':
        parts = [_bowl(hard, .16, .47), lathe((0, .03, z + .15), [(.36, -.01), (.50, -.03), (.51, .0), (.40, .05)], hard, segments=48), tube([(0, -.38, z + .22), (0, -.2, z + .44), (0, .05, z + .49), (0, .3, z + .40), (0, .42, z + .2)], .032, edge),
                 lathe((0, -.36, z + .29), [(.075, 0), (.10, .03), (.10, .1), (.08, .12)], edge, (90, 0, 0)), ball((0, -.47, z + .29), (.075, .03, .075), clean('#fff3a8', .2, 2.2))]
    elif kind == 'kettle':
        parts = [_bowl(hard, .16, .50), lathe((0, .03, z + .185), [(.36, .02), (.52, -.035), (.535, -.012), (.40, .05)], hard, segments=48), _rim(edge, .20, .392, .06), ball((0, .03, z + .50), (.06, .06, .05), edge)]
    elif kind == 'pot':
        parts = [_bowl(hard, .14, .52, .43), _rim(edge, .11, .435, .06)] + [ball((math.cos(a) * .44, math.sin(a) * .43 + .03, z + .24), .022, edge) for a in [i / 9 * TAU for i in range(9)]]
        parts.append(ball((0, .03, z + .54), .045, edge))
    elif kind == 'cone':
        parts = [lathe((0, .03, z), [(.392, .16), (.398, .22), (.35, .36), (.24, .52), (.11, .66), (.03, .74), (0, .75)], hard, segments=48), lathe((0, .03, z + .15), [(.36, .01), (.47, -.02), (.48, .005), (.40, .05)], edge, segments=48), ball((0, .03, z + .77), .045, edge), box((0, -.40, z + .08), (.055, .045, .18), edge, (-4, 0, 0), bevel=.018)]
    elif kind == 'tricorn':
        parts = [_bowl(soft, .17, .46), melt([tube([(-.52, .14, z + .33), (-.30, -.30, z + .29), (0, -.56, z + .22), (.30, -.30, z + .29), (.52, .14, z + .33)], .085, soft), tube([(-.52, .14, z + .33), (-.25, .42, z + .33), (.25, .42, z + .33), (.52, .14, z + .33)], .085, soft), lathe((0, .03, z + .17), [(.36, 0), (.44, .02), (.42, .12), (.36, .12)], soft)], soft, .022, 3),
                 tube([(-.53, .14, z + .41), (-.31, -.33, z + .37), (0, -.60, z + .29), (.31, -.33, z + .37), (.53, .14, z + .41)], .022, edge), tube([(.30, -.22, z + .34), (.44, .0, z + .52), (.42, .26, z + .62), (.32, .46, z + .56)], .07, extra, [.4, 1.1, 1.1, .1])]
    elif kind == 'veil':
        parts = [melt([cut_ball((0, .08, z + .10), (.405, .365, .36), soft, -.05, 0, 'above'), tube([(-.36, .05, z + .08), (-.42, .10, z - .2), (-.44, .14, z - .5)], .13, soft, [1, 1.1, .6]), tube([(.36, .05, z + .08), (.42, .10, z - .2), (.44, .14, z - .5)], .13, soft, [1, 1.1, .6]),
                       ball((0, .24, z - .16), (.40, .15, .42), soft)], soft, .026, 4),
                 tube([(-.385, .02, z + .1), (-.30, -.22, z + .21), (0, -.33, z + .27), (.30, -.22, z + .21), (.385, .02, z + .1)], .042, edge), ball((0, -.365, z + .275), (.045, .03, .055), clean(second, .15, .5))]
    elif kind == 'fur':
        parts = [melt([ball((0, .04, z + .3), (.36, .36, .19), soft)], soft, .024, 2), _fluff([(math.cos(a) * .385, math.sin(a) * .375 + .03, z + .21) for a in [i / 16 * TAU for i in range(16)]], .092, second)]
    elif kind == 'winged':
        parts = [_bowl(soft, .16, .45, .385), _rim(edge, .13, .388, .07)]
        for s in (-1, 1):
            parts += [slab((s * .41, .03 + i * .03, z + .24 + i * .03), [(0, -.05), (.0, .05), (.30 - i * .05, .17), (.26 - i * .05, .03), (.12, -.05)], .045, clean('#ffffff', .6), (0, -12 - i * 24, 62 if s > 0 else 118), bevel=.015) for i in range(3)]
    elif kind == 'band':
        parts = [_band(soft, .382, z + .15, z + .245), melt([ball((.12, .40, z + .19), .05, soft), tube([(.12, .41, z + .19), (.22, .55, z + .15), (.20, .6, z - .04)], .045, soft, [.8, 1.2, .4]), tube([(.12, .41, z + .19), (.10, .56, z + .09), (.04, .6, z - .08)], .045, soft, [.8, 1.2, .4])], soft, .02, 2)]
    elif kind == 'goggles':
        parts = [_band(cloth(color), .386, z + .20, z + .285)]
        for s in (-1, 1):
            parts += moved([lathe((0, 0, 0), [(.085, -.05), (.112, -.03), (.118, .03), (.098, .05)], gilt(trim)), ball((0, 0, .03), (.09, .09, .03), clean(second, .08, .35)), ball((-.03, .035, .055), (.025, .015, .01), clean('#ffffff', .1, 1))], (s * .125, -.355, z + .275), (68, 0, s * 18))
    elif kind == 'crown':
        parts = [lathe((0, .03, z + .27), [(.315, -.05), (.345, -.04), (.365, .06), (.335, .07)], edge, segments=48)] + [slab((math.cos(a) * .35, .03 + math.sin(a) * .35, z + .36), [(-.075, -.05), (0, .15), (.075, -.05)], .05, edge, (0, 0, math.degrees(a) + 90), bevel=.015) for a in [i / 8 * TAU + .39 for i in range(8)]]
        parts += [ball((0, -.335, z + .275), (.04, .03, .05), clean(second, .15, .4))]
    elif kind == 'circlet':
        parts = [lathe((0, .03, z + .2), [(.35, -.02), (.374, 0), (.35, .02)], edge, segments=48), ball((0, -.355, z + .215), (.045, .03, .06), clean(second if color == GOLD else color, .15, .7))]
    elif kind == 'flowers':
        parts = [_ring(.365, .03, '#4f9a43', False)]
        parts[0].location = (0, .03, z + .26)
        for i in range(11):
            a = i / 11 * TAU
            at = (math.cos(a) * .385, math.sin(a) * .375 + .03, z + .27)
            tone = (color, second, '#ffffff')[i % 3]
            parts += moved([ball((math.cos(b) * .043, math.sin(b) * .043, 0), (.036, .036, .02), clean(tone, .6)) for b in [k / 5 * TAU for k in range(5)]] + [ball((0, 0, .018), .024, clean('#ffd23d', .6))], at, (78, 0, math.degrees(a) + 90))
            parts.append(slab((math.cos(a + .28) * .38, math.sin(a + .28) * .37 + .03, z + .23), [(0, -.02), (.04, .05), (0, .13), (-.04, .05)], .02, cloth('#62b84c'), (0, 60 * (-1) ** i, math.degrees(a + .28) + 90), bevel=.006))
    else:  # skullcap
        parts = [cut_ball((0, .04, z + .09), (.372, .362, .345), soft, .22, 0, 'above'), _rim(edge, .15, .365, .05)]
    group(rig, 'head', parts)


def _fluff(points, radius, color, detail=.024):
    """A fur edge: a chain of small tufts."""
    tone = cloth(color, .9, .82, 1.12)
    tufts = []
    for i, (x, y, h) in enumerate(points):
        tufts += [ball((x, y, h), radius, tone), ball((x * 1.1, y * 1.1, h + radius * (.45 if i % 2 else -.45)), radius * .62, tone)]
    return melt(tufts, tone, detail, 1)


def _mantle(soft, edge):
    """The short cape a hood falls into, over both shoulders."""
    return drape((0, 0, 0), [(.40, 1.0), (.42, 1.03), (.37, 1.11), (.26, 1.19), (.23, 1.25), (.16, 1.26)], soft, folds=8, depth=.025, squash=(1.05, .86), hem=edge)


def _spline(points, per=5):
    """Rounds a hand-written profile."""
    out = []
    for i in range(len(points) - 1):
        p0, p1, p2, p3 = points[max(0, i - 1)], points[i], points[i + 1], points[min(len(points) - 1, i + 2)]
        for step in range(per):
            t = step / per
            out.append(tuple(.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3) for a, b, c, d in zip(p0, p1, p2, p3)))
    return out + [points[-1]]


def drape(at, profile, material, folds=9, depth=.03, squash=(1, 1), thick=.02, hem=None, phase=0.0):
    """Cloth hanging around the body, with soft folds that deepen towards the first (lowest) point."""
    rows = _spline([tuple(point) for point in profile], 4)
    segments, count = 96, len(rows)

    def shape(rows, grow=0.0):
        mesh, form, rings = bpy.data.meshes.new('drape'), bmesh.new(), []
        for index, (radius, z) in enumerate(rows):
            deep = depth * max(0.0, 1 - index / (count * .75)) ** .8
            ring = []
            for i in range(segments):
                a = i / segments * TAU
                r = max(.001, radius + grow + deep * math.cos(folds * a + phase))
                ring.append(form.verts.new((math.cos(a) * r * squash[0], math.sin(a) * r * squash[1], z)))
            rings.append(ring)
        for lower, upper in zip(rings, rings[1:]):
            for i in range(segments):
                form.faces.new((lower[i], lower[(i + 1) % segments], upper[(i + 1) % segments], upper[i]))
        bmesh.ops.recalc_face_normals(form, faces=form.faces)
        form.to_mesh(mesh)
        form.free()
        return mesh

    obj = _turned(_object('drape', shape(rows), material), at, (0, 0, 0))
    solid = obj.modifiers.new('thick', 'SOLIDIFY')
    solid.thickness, solid.offset = thick, 0
    if hem is None:
        return obj
    # The coloured edge follows the same folds, a touch wider.
    line = []
    span = [rows[0], rows[1]] if len(rows) > 1 else rows
    radius, z = span[0]
    for i in range(segments + 1):
        a = i / segments * TAU
        r = radius + depth * math.cos(folds * a + phase)
        line.append((math.cos(a) * r * squash[0] + at[0], math.sin(a) * r * squash[1] + at[1], z + .012 + at[2]))
    return [obj, _loop(line, .024, hem)]


def _loop(points, radius, material):
    curve = bpy.data.curves.new('loop', 'CURVE')
    curve.dimensions, curve.bevel_depth, curve.bevel_resolution = '3D', radius, 4
    line = curve.splines.new('POLY')
    line.points.add(len(points) - 1)
    for index, point in enumerate(points):
        line.points[index].co = (*point, 1)
    obj = bpy.data.objects.new('loop', curve)
    bpy.context.collection.objects.link(obj)
    curve.materials.append(material)
    return obj

