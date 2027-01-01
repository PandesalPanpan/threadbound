"""Every animal-like monster. One entry per name in the character library."""
from beasts import *

FUR = {'idle': prowl(), 'walk': trot(), 'attack': bite(), 'skill': bite(reach=.24, crouch=.16, gape=52, rear=24, paw=.24, wag=26)}


def embers(rig, z, low):
    """Coals glowing along a jackal's back."""
    for y, h, r in ((-.1, .93, .1), (.1, .9, .12), (.3, .89, .1)):
        group(rig, 'body', *[spike((x, y, h + low), (x * 1.6, y + .12, h + low + tall), r * k, mat('#ffb52e' if x else '#ff6a1e', .5, 0, .9)) for x, tall, k in ((-.09, .18, .8), (.09, .18, .8), (0, .3, 1))])


def thorns(rig, z, low):
    """A bramble collar with thorns and two berries."""
    leaf = coat('#4faa3c')
    group(rig, 'body', crown_of([((math.cos(a) * .16, -.34, .86 + low + math.sin(a) * .16), (math.cos(a) * .56, -.38 + .12 * (i % 2), .86 + low + math.sin(a) * .54), .14) for i, a in enumerate([k / 11 * TAU for k in range(11)])], .11, leaf, .026, 3))


MODELS = {
    'ridge-wolf': lambda: canine('#7fa2cf', '#f4f8ff', '#35527f', build=1.1, legs=.9, mane=1.12, ears=(.38, .16)),
    'ashhorn-brute': brute,
    'thornback-alpha': thornbeast,
    'skybell-griffin': griffin,
    'gloom-coyote': lambda: canine('#7a5fc4', '#dccfff', '#43318a', '#3fe0d0', inner='#5fd6d6', ears=(.5, .16), snout=.33, build=.92, legs=1.0, tail_tip='#5fe0d8', scruff='#43318a'),
    'mud-hound': lambda: canine('#a8743f', '#f0cf9a', '#6a4326', '#e8622c', ears=(.42, .15), flop=(0, 0), ear_turn=(20, 125), inner='#8a5630', jowl=1.3, snout=.2, build=1.18, socks='#5a3d2a', legs=.8, tongue=True, patches=(('#6a4326', (.24, .3, .75), (.14, .22, .16), .1), ('#6a4326', (.3, -.1, .62), (.12, .13, .12), .1)), bushy=.07, mane=0, tail_tip='#6a4326'),
    'cinder-jackal': lambda: canine('#5d4a70', '#ffb07a', '#33263f', '#ffc53d', ears=(.56, .17), inner='#ff8a3a', snout=.32, build=.9, legs=1.0, socks='#ff8a3a', tail_tip='#ff8a2e', mane=0, extra=embers),
    'bramble-fox': lambda: canine('#ff8a2e', '#fff3df', '#a8431c', '#4fb83a', ears=(.42, .16), snout=.24, build=.9, legs=.85, socks='#6b3526', bushy=.21, mane=0, extra=thorns),
    'feral-pup': lambda: canine('#c9a27a', '#fff0dc', '#7a5236', '#ffb52e', ears=(.36, .15), flop=(0, 70), snout=.14, build=.95, legs=.72, bushy=.1, mane=0, fang=1.3, big_eyes=.105),
    'briar-hare': hare,
    'cave-ratling': lambda: rodent(scarf='#e5483c', snout=.05, ear=.18),
    'field-mouse': lambda: rodent('#e0a862', '#fff3dc', '#a8703a', '#ffa3a0', '#3a2a35', ear=.27, snout=-.08, white='#ffffff', tooth='#ffffff'),
    'scale-lizard': lambda: lizard(crest=('#ffb52e', '#ff5a3c')),
    'cave-skink': lambda: lizard('#4a78d8', '#dff0ff', '#2f4a9c', '#ffcf2e', stripe='#ffd84a', tail_stain=lambda s, under: '#39d6e8' if s > .35 else '#4a78d8', wide=.88, tongue='#ff6f8f'),
    'mud-newt': lambda: lizard('#b8703f', '#ffd257', '#84452c', '#4a2a22', frill='#ff6f8d', spots='#84452c', fin=True, claws=None, slit=False, wide=1.08),
    'reed-snake': serpent,
    'pond-snapper': lambda: turtle(moss='#5fbf45'),
    'ash-raven': lambda: bird('#4a5686', '#7484bd', '#8b9ad0', '#ffb02e', '#ff5a2c', tips='#ff7a2e', long=1.1, beak_long=.38, beak_deep=.13, crest=((0, -.05, .1, .52), (-.1, 0, .12, .44), (.1, 0, .12, .44)), bib='#ff7a2e'),
    'grim-sparrow': lambda: bird('#c9423f', '#ff8a4a', '#ffd9a0', '#ffc53d', '#ffd23f', tips='#6a2a4a', dark='#6a2a4a', beak_long=.2, beak_deep=.14, body=1.1, head=1.1, claw=1.2, crest=((0, -.08, .02, .66), (-.12, -.02, .06, .54), (.12, -.02, .06, .54))),
    'bog-gull': lambda: bird('#f4f8ff', '#8fb8c9', '#ffffff', '#ff9c2e', '#e8402c', tips='#3f6f84', long=1.2, slim=.85, web=True, hook=.12, beak_long=.36, dark='#5f8a9c'),
    'coffin-crow': lambda: bird('#5a4488', '#8a6fc4', '#7a62b0', '#fff0cf', '#ff5a3c', mask='#fff0cf', white='#ffd23f', crest=((0, .1, .12, .46), (-.13, .12, .12, .38), (.13, .12, .12, .38)), bib='#35265c', tips='#35265c', beak_long=.36, beak_deep=.11),
    'dust-owl': lambda: bird('#c08a52', '#e8bd80', '#fff0d0', '#ffa62e', '#ffb52e', tips='#8a5a36', disc='#fff0d0', tufts='#8a5a36', beak_long=.13, beak_deep=.085, head=1.15, body=1.1, big_eyes=.12, claw=1.25, dark='#8a5a36'),
    'plague-finch': lambda: bird('#a5cf3a', '#7a4fb0', '#eef59a', '#ff8a4a', '#8a3fb8', tips='#54357f', beak_long=.17, beak_deep=.16, hook=.03, dark='#5f7f22', body=1.2, head=1.08, crest=((-.05, 0, .05, .42), (.06, .02, .08, .46)), patches=(('#7a4fb0', (.22, -.24, 1.02), (.07, .2, .07), .1), ('#7a4fb0', (.3, -.1, .84), (.2, .09, .09), .1)), face=(('#7a4fb0', (.17, -.3, 1.47), (.15, .3, .16), .1),), white='#fff3a0'),
    'needle-bat': bat,
}
AIR = {'idle': hover(), 'walk': fly(), 'attack': swoop(), 'skill': skill_swoop()}
GRAB = {**AIR, 'attack': swoop(claws=62), 'skill': skill_swoop(claws=74)}
HEAVY = trot(heavy=True)
SPRAWL = {'idle': prowl(wag=12), 'walk': trot(stride=.13, lift=.1, bob=.025, wag=22, twist=9, roll=1.5), 'attack': bite(reach=.24, paw=.1), 'skill': bite(reach=.22, crouch=.15, gape=50, rear=22, paw=.18, wag=26)}
SCURRY = {'idle': prowl(wag=10), 'walk': trot(stride=.12, lift=.09, bob=.05, wag=16), 'attack': bite(rear=22, reach=.24), 'skill': bite(rear=32, reach=.22, crouch=.09, gape=50, paw=.24, wag=24)}


def flier(moves=AIR, **options):
    return staged(moves, **{'turn': 6, 'look': -14, 'rear': -14, 'head': 1.12, **options})


MOVES_BY_NAME = {
    'ridge-wolf': staged(FUR, head=1.16, rear=4, shift=(-0.05, 0)),
    'gloom-coyote': staged(FUR, head=1.14, rear=4, shift=(-0.05, 0)),
    'mud-hound': staged(FUR, head=1.24, rear=3, shift=(-0.24, 0)),
    'cinder-jackal': staged(FUR, head=1.14, rear=4, shift=(-0.05, 0)),
    'bramble-fox': staged(FUR, head=1.2, rear=3, shift=(-0.05, 0)),
    'feral-pup': staged(FUR, head=1.3, rear=3, shift=(-0.11, 0)),
    'ashhorn-brute': staged({'idle': prowl(), 'walk': HEAVY, 'attack': gore(reach=.22), 'skill': gore(reach=.22, toss=40, paw=.20)}, head=1.08, shift=(-0.28, 0)),
    'thornback-alpha': staged({'idle': prowl(), 'walk': HEAVY, 'attack': bite(reach=.24, gape=40), 'skill': bite(reach=.22, crouch=.15, gape=54, rear=24, paw=.24, wag=24)}, head=1.14, rear=4, shift=(-0.29, 0)),
    'skybell-griffin': staged(griffin_moves(), head=1.14, rear=5, shift=(.08, 0), base={'tail': {'pitch': -34}, 'wingR': {'rot': (0, 13, 0)}, 'wingL': {'rot': (0, 0, -34)}}),
    'briar-hare': staged({'idle': prowl(), 'walk': hop(high=.22), 'attack': bite(rear=24), 'skill': bite(rear=34, reach=.22, crouch=.15, gape=50, paw=.26)}, head=1.1, shift=(-0.27, 0)),
    'cave-ratling': staged(SCURRY, head=1.16, shift=(-0.06, 0)),
    'field-mouse': staged(SCURRY, head=1.16, shift=(-0.06, 0)),
    'scale-lizard': staged(SPRAWL, head=1.2, rear=4, shift=(0.03, 0)),
    'cave-skink': staged(SPRAWL, head=1.18, shift=(0.03, 0)),
    'mud-newt': staged(SPRAWL, head=1.2, shift=(-0.08, 0)),
    'reed-snake': staged(slither(), turn=0, look=-10, head=1.25, shift=(0.02, 0)),
    'pond-snapper': staged({'idle': prowl(), 'walk': trot(stride=.1, lift=.07, heavy=True), 'attack': snap(), 'skill': snap(reach=.21, gape=56)}, head=1.15, shift=(-0.11, 0)),
    'ash-raven': flier(shift=(0.11, 0)),
    'grim-sparrow': flier(GRAB, shift=(0.11, 0)),
    'bog-gull': flier(shift=(0.09, 0)),
    'coffin-crow': flier(shift=(0.09, 0)),
    'dust-owl': flier(GRAB, rear=-6, shift=(0.14, 0)),
    'plague-finch': flier(shift=(0.09, 0)),
    'needle-bat': flier(rear=-4, shift=(0.16, 0)),
}
MOVES = FUR
# How tall each picture is, measured so that no frame of any move leaves it.
FRAME = {
    'ridge-wolf': 2.02,
    'ashhorn-brute': 2.94,
    'thornback-alpha': 3.3,
    'skybell-griffin': 3.48,
    'gloom-coyote': 2.12,
    'mud-hound': 2.15,
    'cinder-jackal': 2.22,
    'bramble-fox': 2.05,
    'feral-pup': 2.02,
    'briar-hare': 2.47,
    'cave-ratling': 2.2,
    'field-mouse': 2.18,
    'scale-lizard': 2.25,
    'cave-skink': 2.24,
    'mud-newt': 2.46,
    'reed-snake': 2.22,
    'pond-snapper': 2.34,
    'ash-raven': 2.52,
    'grim-sparrow': 2.58,
    'bog-gull': 2.64,
    'coffin-crow': 2.44,
    'dust-owl': 2.48,
    'plague-finch': 2.48,
    'needle-bat': 2.44,
}
