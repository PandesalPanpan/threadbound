"""Renders figures to PNG frames for pack.mjs.

    python render.py <out folder> [--still] [--only idle:0,attack:0.5] [name ...]

Every cast_*.py offers MODELS {name: build}, MOVES {'idle','walk','attack'} (or
MOVES_BY_NAME for single models) and FRAME {name: how many units tall the picture is}.
"""
import importlib
import sys
import time
from pathlib import Path

import kit

FRAMES = 8
MOVES = ('idle', 'walk', 'attack', 'skill')
CASTS = [path.stem for path in sorted(Path(__file__).parent.glob('cast_*.py'))]
FEET = 0.08  # Feet stand this far up the picture, so every figure shares one ground line.


def catalogue():
    found = {}
    for name in CASTS:
        cast = importlib.import_module(name)
        for model, build in cast.MODELS.items():
            found[model] = (build, getattr(cast, 'MOVES_BY_NAME', {}).get(model, cast.MOVES), getattr(cast, 'FRAME', {}).get(model, 2.85))
    return found


def render(name, out, shots, still_only):
    build, moves, tall = catalogue()[name]
    kit.reset()
    rig = build()
    kit.turn_figure(rig, 28)
    middle = tall * (0.5 - FEET)
    if shots:
        kit.studio(tall, middle, pixels=288, samples=24)
        for shot in shots:
            move, at = shot.split(':')
            rig.pose(moves[move](float(at)))
            kit.shoot(out / f'{name}-{move}-{at}.png')
        return
    scene = kit.studio(tall, middle, pixels=384, samples=32)
    rig.pose(moves['idle'](0))
    kit.shoot(out / f'{name}.png')
    if still_only:
        return
    scene.render.resolution_x = scene.render.resolution_y = 192
    scene.cycles.samples = 20
    for move in MOVES:
        for index in range(FRAMES):
            # Idle and walk loop; attack and skill run from rest to rest.
            at = index / FRAMES if move in ('idle', 'walk') else index / (FRAMES - 1)
            rig.pose(moves[move](at))
            kit.shoot(out / f'{name}.{move}.{index}.png')


if __name__ == '__main__':
    args = sys.argv[1:]
    out = Path(args.pop(0)).resolve()
    out.mkdir(parents=True, exist_ok=True)
    still = '--still' in args
    shots = None
    if '--only' in args:
        spot = args.index('--only')
        shots = args[spot + 1].split(',')
        del args[spot:spot + 2]
    names = [arg for arg in args if not arg.startswith('--')] or list(catalogue())
    for name in names:
        begun = time.time()
        render(name, out, shots, still)
        print(f'{name} {time.time() - begun:.1f}s', flush=True)
