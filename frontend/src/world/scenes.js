/**
 * The painted places, modelled in Blender (art/blender). Only their addresses are
 * in the build: a phone fetches a picture when a screen shows it, so opening the
 * game costs nothing and nobody downloads an Area they are not in.
 */
const PICTURES = import.meta.glob('../assets/scenes/*.webp', { eager: true, query: '?url&no-inline', import: 'default' });

export const scene = (name) => PICTURES[`../assets/scenes/${name}.webp`];

const fetched = new Set();

/** Fetches the street of this Area and the ground of a Hunt ahead of the tap that shows them. */
export function fetchScenes(area) {
  for (const name of ['ground-field', `land-${area}`, `town-${area}`, `far-${area}`, 'clouds']) {
    const src = scene(name);
    if (!src || fetched.has(src)) continue;
    fetched.add(src);
    new Image().src = src;
  }
}
