"""Renders the places to PNG for pack_places.mjs.

    python render_places.py <out folder> town [area ...] [--only name,name] [--draft]
    python render_places.py <out folder> land|far [area ...] [--draft]
    python render_places.py <out folder> ground [field|ring|cellar ...] [--draft]
    python render_places.py <out folder> life
"""
import sys
import time
from pathlib import Path

import kit
import places
from kit import bpy, math

UNIT = 32  # Street pixels in one unit
TILT = 20
BATTLE_TILT = 47  # A fight squashes its tiles to between 0.6 and 0.86; this is 0.73.
FLOOR = 0.72  # Units of ground shown in front of a building's middle


def camera(width, height, pixels, middle=(0, 0, 0), tilt=TILT, samples=40):
    """A flat view `width` by `height` units, centred on `middle` in the picture plane."""
    scene = kit.studio(max(width, height), 0, pixels=64, samples=samples)
    scene.render.resolution_x, scene.render.resolution_y = round(width * pixels), round(height * pixels)
    scene.cycles.use_adaptive_sampling, scene.cycles.adaptive_threshold = True, .04  # The denoiser does the rest.
    angle = math.radians(tilt)
    view = scene.camera
    view.data.clip_end = 400
    x, up = middle[0], middle[1]
    # Moves the camera along its own up axis, so `up` is measured in the picture.
    view.location = (x, -120 * math.cos(angle) + up * math.sin(angle), 120 * math.sin(angle) + up * math.cos(angle))
    view.rotation_euler = (math.pi / 2 - angle, 0, 0)
    return scene


def turned(parts, degrees, size=1, at=(0, 0, 0)):
    stand = bpy.data.objects.new('stand', None)
    bpy.context.collection.objects.link(stand)
    for part in flat(parts):
        if part.parent is None:
            part.parent = stand
    stand.rotation_euler = (0, 0, math.radians(degrees))
    stand.scale = (size,) * 3
    stand.location = at


def flat(parts):
    for part in parts:
        if isinstance(part, (list, tuple)):
            yield from flat(part)
        elif part is not None:
            yield part


def building(name, area, out, draft):
    (wide, tall), build, turn, size = places.BUILDINGS[name]
    kit.reset()
    places._dice.seed(7)
    turned(build(places.THEMES[area]), turn, size)
    width, height = wide / UNIT, tall / UNIT
    camera(width, height, UNIT * (1.4 if draft else 2.2), (0, height / 2 - FLOOR), samples=16 if draft else 28)
    kit.shoot(out / f'town-{area}-{name}.png')


def land(area, out, draft):
    kit.reset()
    # The buildings are pictures of their own. Here they only throw their shadows on the ground.
    for name, x in places.STREET.items():
        _, build, turn, size = places.BUILDINGS[name]
        places._dice.seed(7)
        before = set(bpy.data.objects)
        turned(build(places.THEMES[area]), turn, size, places.spot(x, places.DOORSTEP))
        for made in set(bpy.data.objects) - before:
            made.visible_camera = made.visible_glossy = made.visible_diffuse = False
    places.land(area)
    wide, tall = places.LAND_WIDE / UNIT, places.LAND_TALL / UNIT
    camera(wide, tall, UNIT * (.75 if draft else 1.5), (0, (places.DOORSTEP - places.LAND_TALL / 2) / UNIT), samples=12 if draft else 20)
    kit.shoot(out / f'land-{area}.png')


def far(area, out, draft):
    kit.reset()
    places.far(area)
    wide, tall = places.FAR_WIDE / UNIT, places.FAR_TALL / UNIT
    camera(wide, tall, UNIT * (.8 if draft else 1.6), (wide / 2, tall / 2), 0, samples=12 if draft else 20)
    kit.shoot(out / f'far-{area}.png')


def ground(kind, out, draft):
    kit.reset()
    places.ground(kind)
    sine = math.sin(math.radians(BATTLE_TILT))
    wide, tall = places.COLUMNS, places.ROWS * sine
    camera(wide, tall, 60 if draft else 96, (wide / 2 - places.LEFT, (places.ABOVE - places.ROWS / 2) * sine), BATTLE_TILT, samples=12 if draft else 18)
    for light in bpy.data.lights:
        if light.name == 'edge':  # From behind, its shadows would fall across the tiles.
            light.use_shadow = False
            light.energy *= .5
    if kind == 'cellar':  # Indoors the torches do more of the work.
        for light in bpy.data.lights:
            if light.type == 'SUN':
                light.energy *= .85
    kit.shoot(out / f'ground-{kind}.png')


def life(out):
    """The little things that move: clouds, flags and kites."""
    kit.reset()
    places.clouds()
    camera(22.5, 2.625, UNIT * 1.5, (11.25, 1.31), 0, samples=32)
    kit.shoot(out / 'clouds.png')
    for area, theme in places.THEMES.items():
        for frame in range(places.FLAG_FRAMES):
            kit.reset()
            places.flag(theme, frame / places.FLAG_FRAMES)
            camera(46 / UNIT, 34 / UNIT, UNIT * 2.5, (23 / UNIT, .62), 0, samples=32)
            kit.shoot(out / f'flag-{area}-{frame}.png')
    for index, colors in enumerate((('#e8513f', '#ffd257'), ('#2f7fe0', '#ffffff'), ('#ffb52e', '#e8513f'))):
        kit.reset()
        places.kite(*colors)
        camera(56 / UNIT, 104 / UNIT, UNIT * 2.5, (0, -.55), 0, samples=32)
        kit.shoot(out / f'kite-{index}.png')


if __name__ == '__main__':
    args = sys.argv[1:]
    out, what = Path(args.pop(0)).resolve(), args.pop(0)
    out.mkdir(parents=True, exist_ok=True)
    draft = '--draft' in args
    only = None
    if '--only' in args:
        spot = args.index('--only')
        only = args[spot + 1].split(',')
        del args[spot:spot + 2]
    names = [arg for arg in args if not arg.startswith('--')]
    areas = [int(name) for name in names if name.isdigit()] or [1, 2, 3, 4]
    if what == 'life':
        life(out)
        areas = []
    if what == 'ground':
        for kind in names or ('field', 'ring', 'cellar'):
            begun = time.time()
            ground(kind, out, draft)
            print(f'{kind} {time.time() - begun:.1f}s', flush=True)
        areas = []
    for area in areas:
        if what in ('land', 'far'):
            begun = time.time()
            globals()[what](area, out, draft)
            print(f'{what} {area} {time.time() - begun:.1f}s', flush=True)
        if what == 'town':
            for name in only or places.BUILDINGS:
                begun = time.time()
                building(name, area, out, draft)
                print(f'{name} {area} {time.time() - begun:.1f}s', flush=True)
