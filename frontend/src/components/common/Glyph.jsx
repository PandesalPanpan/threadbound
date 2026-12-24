/** Small control glyphs. Game objects use catalog art; these are only for buttons. */
const PATHS = Object.freeze({
  pause: 'M7 5h4v14H7zM13 5h4v14h-4z',
  play: 'M7 4l13 8-13 8z',
  replay: 'M12 5V1L6 6l6 5V7a5 5 0 1 1-5 5H4a8 8 0 1 0 8-7z',
  skip: 'M4 5l9 7-9 7zM13 5l0 14 0-14 7 7-7 7zM19 5h2v14h-2z',
  expand: 'M4 4h7v3H7v4H4zM20 20h-7v-3h4v-4h3zM13 4h7v7h-3V7h-4zM11 20H4v-7h3v4h4z',
  close: 'M5.6 3.5 12 9.9l6.4-6.4 2.1 2.1L14.1 12l6.4 6.4-2.1 2.1L12 14.1l-6.4 6.4-2.1-2.1L9.9 12 3.5 5.6z',
  back: 'M15.5 3.5 17.6 5.6 11.2 12l6.4 6.4-2.1 2.1L7 12z',
  check: 'M9.5 18.5 3.5 12.6l2.1-2.1 3.9 3.8 8.9-8.8 2.1 2.1z',
});

export function Glyph({ name }) {
  return <svg className="tb-glyph" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d={PATHS[name]} fill="currentColor" /></svg>;
}
