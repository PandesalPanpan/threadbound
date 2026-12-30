"""Every person in the game. One entry per name in the character library."""
from people import *

MODELS = {
    'tower-guard': lambda: person(top='#dbe6f5', outfit='plate', hat='plume', hat_color='#dbe6f5', cape='#2f6fe0', right=sword(), left=shield('#2f7bf0'), hair='#6b3f22', right_turn=(35, -20, 0)),
    'trail-hunter': lambda: person(top='#4fae4a', outfit='leather', hat='hood', hat_color='#3f9a43', hair='#e08a35', lashes=True, cape='#2f8040', left=bow(), back=moved(quiver(), (.0, .27, .98), (0, -28, 0)), build='slim'),
}
MOVES = PEOPLE_MOVES
FRAME = {}
