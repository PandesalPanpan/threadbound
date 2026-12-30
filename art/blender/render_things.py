"""Renders items and icons to PNG for pack-things.mjs.

    python render_things.py <out folder> [--draft] [--again] [part of an id ...]

Every thing is framed on its own: whatever its size, it fills the picture.
Pictures that are already in the folder are left alone unless you say --again.
"""
import sys
import time
from pathlib import Path

import bpy
from mathutils import Matrix, Vector

import kit
from thing_list import THINGS
from thing_parts import flat

FILL = 0.92


def lay(parts, roll=0, tilt=0, turn=0):
    """Turns a thing on its foot, tips it towards you, then leans it in the picture."""
    bpy.context.view_layer.update()
    place = Matrix.Rotation(kit.math.radians(roll), 4, 'Y') @ Matrix.Rotation(kit.math.radians(tilt), 4, 'X') @ Matrix.Rotation(kit.math.radians(turn), 4, 'Z')
    for part in parts:
        part.matrix_world = place @ part.matrix_world
    bpy.context.view_layer.update()


def bounds(parts):
    graph = bpy.context.evaluated_depsgraph_get()
    low, high = Vector((9, 9, 9)), Vector((-9, -9, -9))
    for part in parts:
        shaped = part.evaluated_get(graph)
        for vertex in shaped.to_mesh().vertices:
            spot = part.matrix_world @ vertex.co
            low, high = Vector(map(min, low, spot)), Vector(map(max, high, spot))
        shaped.to_mesh_clear()
    return low, high


def render(name, out, draft):
    build, pose, pixels = THINGS[name]
    kit.reset()
    parts = flat(build())
    lay(parts, **pose)
    low, high = bounds(parts)
    scene = kit.studio(max(high.x - low.x, high.z - low.z) / FILL, 0, tilt=0, pixels=128 if draft else round(pixels * 1.5), samples=10 if draft else 16)
    scene.camera.location = ((low.x + high.x) / 2, low.y - 10, (low.z + high.z) / 2)
    kit.shoot(out / f'{name}.png')


if __name__ == '__main__':
    args = sys.argv[1:]
    out = Path(args.pop(0)).resolve()
    out.mkdir(parents=True, exist_ok=True)
    draft = '--draft' in args
    wanted = [arg for arg in args if not arg.startswith('--')]
    names = [name for name in THINGS if not wanted or any(part in name for part in wanted)]
    names = [name for name in names if '--again' in args or not (out / f'{name}.png').exists()]
    begun, failed = time.time(), []
    for name in names:
        try:
            render(name, out, draft)
        except Exception as error:  # One broken thing must not stop the hundreds after it.
            failed.append(f'{name}: {error!r}')
    print(f'{len(names) - len(failed)} things in {time.time() - begun:.0f}s', *failed, sep='\n', flush=True)
    sys.exit(1 if failed else 0)
