# A world to walk in

Owner request, 2026-12-29: places like the ones in classic browser adventures, with every action quick.

Each Area is one street, drawn in `frontend/src/world/`. Dungeon gates stand on the left, Town is in the middle, and the hunting field is on the right. Every Area keeps the same order, so a player learns the way once, but has its own light, land and landmarks.

- **Tap a door** and the Hero dashes there and it opens. A dash is never longer than 260 ms, however far.
- **Tap a person** and they speak at once. The server's line replaces the first one when it knows about your Quests.
- **Tap the ground** and the Hero walks there. This is only on the phone and asks the server for nothing.
- **The hunting field** shows what lives in the Area. Hunt still picks the enemy, so the field has one button.
- The list of places under the street does the same things, for speed and for screen readers.

## Rules

- The street is a picture of server state, never a source of it. Where the Hero stands is not saved.
- One set of drawings in `scenery.jsx` serves every Area through the colours in `world.css`. Nothing is downloaded for it.
- The street scrolls natively. Only `transform` and `scale` move. Reduced motion stops all of it.
- A new Area needs a palette, a hill line, and a few props. A new place needs one entry in `places.js`.

## Measured

On a 4x slowed CPU in a test container, Town keeps the main thread 1.3% busy and causes no layout. A door opens about 0.13 s after the tap.
