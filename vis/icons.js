// Small line icons shared by the static pages and the player.
const paths = {
  play: '<path fill="currentColor" stroke="none" d="M6 4q0-2 2-.9l13 7.8q1.7 1.1 0 2.2L8 20.9Q6 22 6 20Z"/>',
  pause: '<path fill="currentColor" stroke="none" d="M5 4h5v16H5zm9 0h5v16h-5z"/>',
  replay: '<path d="M3 10a9 9 0 1 1 1.3 7M3 4v6h6"/>',
  arrow: '<path d="M3 12h17m-7-7 7 7-7 7"/>',
  prev: '<path d="m14 5-7 7 7 7"/>',
  next: '<path d="m10 5 7 7-7 7"/>',
  back: '<path d="M21 12H4m7-7-7 7 7 7"/>',
  down: '<path d="m5 9 7 7 7-7"/>',
  upRight: '<path d="M5 19 19 5M6 5h13v13"/>',
  close: '<path d="M5 5l14 14M5 19 19 5"/>',
  feed: '<path d="M3 5h2m4 0h12M3 12h2m4 0h12M3 19h2m4 0h12"/>',
  expand: '<path d="M4 10V4h6m4 0h6v6M4 14v6h6m4 0h6v-6"/>',
  shrink: '<path d="M4 10h6V4m4 0v6h6M4 14h6v6m4 0v-6h6"/>',
  eye: '<path d="M2 12C7 2 17 2 22 12 17 22 7 22 2 12Z"/><circle cx="12" cy="12" r="3"/>',
  blind: '<path d="M2 12Q4 8 7 7m3-1.5Q17 4 22 12q-1 2-3 4m-2 1Q7 22 2 12M3 3l18 18"/>',
  orbit:
    '<ellipse cx="12" cy="12" rx="9.8" ry="4.2" transform="rotate(-28 12 12)"/><circle cx="12" cy="12" r="7.6"/><path d="M3 14v4h4"/>',
  overhead: '<rect x="5" y="5" width="14" height="14" rx="2"/><path d="M12 2v6m0 8v6M2 12h6m8 0h6"/>',
  grid: '<path d="M3 3h7v7H3zm11 0h7v7h-7zM3 14h7v7H3zm11 0h7v7h-7z"/>',
  book: '<path d="M12 6Q8 3 2.5 5v14Q8 17 12 20q4-3 9.5-1V5Q16 3 12 6v14"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8v.5"/>',
  speaker: '<path d="M3 9h4l5-5v16l-5-5H3zM16 9q3 3 0 6M19 5q6 7 0 14"/>',
  mute: '<path d="M3 9h4l5-5v16l-5-5H3zM16 10l5 5m-5 0 5-5"/>',
  link: '<path d="m10 7 2.5-2.5a5 5 0 0 1 7 7L17 14m-3 3-2.5 2.5a5 5 0 0 1-7-7L7 10m2 5 6-6"/>'
}
export const icon = (name, size = 20) =>
  `<svg aria-hidden="true" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.75">${paths[name]}</svg>`
