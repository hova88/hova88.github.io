const paths = {
  book: 'M12 6c-3-2-6-3-10-2v15c4-1 7 0 10 2 3-2 6-3 10-2V4c-4-1-7 0-10 2v15',
  mic: 'M9 5a3 3 0 0 1 6 0v6a3 3 0 0 1-6 0zM5 10v1a7 7 0 0 0 14 0v-1M12 18v4M9 22h6',
  crop: 'M6 2v14a2 2 0 0 0 2 2h14M2 6h14a2 2 0 0 1 2 2v14',
  diamond: 'M12 3l9 9-9 9-9-9z',

  gap: 'M9 4v16M15 4v16M2 7h4v10H2M22 7h-4v10h4',
  down: 'M6 9l6 6 6-6',
  panel: 'M3 4h18v16H3zM15 4v16',
  grid: 'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
  list: 'M3 5h2M9 5h12M3 12h2M9 12h12M3 19h2M9 19h12',
  layers: 'M2 7l10-5 10 5-10 5zM2 12l10 5 10-5M2 17l10 5 10-5',
  pointer: 'M5 3l15 10-7 1-3 7z',
  frame: 'M5 3v18M19 3v18M2 6h20M2 18h20M9 9h6v6H9z',
  check: 'M4 12l5 5L20 6',
  expand: 'M4 10V4h6M14 4h6v6M20 14v6h-6M10 20H4v-6',

  cc: 'M4 4h16q2 0 2 2v12q0 2-2 2H4q-2 0-2-2V6q0-2 2-2M10 10a2.5 3 0 1 0 0 4m8-4a2.5 3 0 1 0 0 4',
  type: 'M4 8V4h16v4M12 4v16m-4 0h8',
  search: 'M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0M15 15l6 6',
  color:
    'M18 9A6 6 0 1 1 6 9a6 6 0 1 1 12 0M14 15a6 6 0 1 1-12 0 6 6 0 1 1 12 0M22 15a6 6 0 1 1-12 0 6 6 0 1 1 12 0',
  folder: 'M2 19V5q0-1 1-1h7l2 3h8v3M2 19l3-8h17l-3 9H3z',
  bookmark: 'M5 21V5q0-2 2-2h10q2 0 2 2v16l-7-5z',
  picture:
    'M4 3h16q1 0 1 1v16q0 1-1 1H4q-1 0-1-1V4q0-1 1-1zM3 18l6-6 4 4 3-3 5 5M17 8a2 2 0 1 1-4 0 2 2 0 1 1 4 0',
  compare: 'M12 2v20M8 5H4q-1 0-1 1v12q0 1 1 1h4M16 5h4q1 0 1 1v12q0 1-1 1h-4',
  camera: 'M2 7h5l2-3h6l2 3h5v13H2zM16 13a4 4 0 1 1-8 0 4 4 0 1 1 8 0',
  guides: 'M2 7h20M2 17h20M7 2v20M17 2v20',
  range: 'M8 4H4v16h4M16 4h4v16h-4M8 12h8',
  eye: 'M2 12Q12-3 22 12Q12 27 2 12M15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
  hide: 'M3 3l18 18M9 5Q16 3 22 12l-3 4M5 8l-3 4q6 9 13 6',

  film: 'M3 5h18v14H3zM8 5v14M16 5v14M3 10h5m-5 4h5m8-4h5m-5 4h5',
  cut: 'M10 7a3 3 0 1 1-6 0 3 3 0 1 1 6 0M10 17a3 3 0 1 1-6 0 3 3 0 1 1 6 0M9 9l11 11M9 15 20 4',
  keys: 'M2 5h20v14H2zM6 9h.1M10 9h.1M14 9h.1M18 9h.1M6 12h.1M10 12h.1M14 12h.1M18 12h.1M8 15h8',
  plus: 'M5 12h14M12 5v14',
  minus: 'M5 12h14',
  close: 'M5 5l14 14M5 19 19 5',
  play: 'M6 4v16l13-8z',
  pause: 'M6 4h4v16H6zM14 4h4v16h-4z',
  back: 'M17 6l-9 6 9 6zM5 5v14',
  next: 'M7 6l9 6-9 6zM19 5v14',
  start: 'M5 5v14M19 6l-8 6 8 6',
  end: 'M19 5v14M5 6l8 6-8 6',
  volume: 'M3 9h4l5-4v14l-5-4H3zM16 9q3 3 0 6M19 5q6 7 0 14',
  mute: 'M3 9h4l5-4v14l-5-4H3zM16 10l5 5m0-5-5 5',
  full: 'M4 9V4h5m6 0h5v5M4 15v5h5m6 0h5v-5',
  fit: 'M4 5v14M20 5v14M7 12h10M10 9l-3 3 3 3m4-6 3 3-3 3',
  export: 'M12 16V3m-5 5 5-5 5 5M4 14v6h16v-6',
  time: 'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M12 7v5l3 2',
  reset: 'M3 4v6h6M4 10a8 8 0 1 1 1 7',
  timeline: 'M3 5h5v5H3zM12 5h9v5h-9M3 14h10v5H3zM17 14h4v5h-4',
  loop: 'M17 2l4 4-4 4M21 6H7a4 4 0 0 0-4 4v1M7 22l-4-4 4-4M3 18h14a4 4 0 0 0 4-4v-1',
  zoomOut: 'M18 10.5a7.5 7.5 0 1 1-15 0 7.5 7.5 0 1 1 15 0M16 16l5 5M7 10.5h7',
  shield: 'M12 2l8 3v6q0 7-8 11-8-4-8-11V5zM8 12l3 3 5-6'
}
Object.assign(paths, {
  music: 'M9 17V5L21 3V15M9 17a3.5 3 0 1 1-7 0 3.5 3 0 1 1 7 0M21 15a3.5 3 0 1 1-7 0 3.5 3 0 1 1 7 0',
  library: 'M3 6h7l2 2h9v12H3zM4 3h7l2 2h6',
  import: 'M12 16V4m-5 5 5-5 5 5M4 14v6h16v-6',
  screen: 'M2 4h20v13H2zM12 17v4m-5 0h10',
  pip: 'M2 4h20v16H2zM12 11h7v6h-7z',
  tune: 'M4 6h16M4 12h16M4 18h16M8 4v4m8 2v4m-6 2v4',
  undo: 'M8 4l-5 5 5 5M3 9h12a6 6 0 0 1 0 12h-4',
  redo: 'M16 4l5 5-5 5M21 9H9a6 6 0 0 0 0 12h4',
  copy: 'M8 8h13v13H8zM5 16H3V3h13v2',
  trash: 'M4 6h16M6 6l1 15h10l1-15M9 6V3h6v3M10 10v7m4-7v7',
  snap: 'M4 4h5v10a3 3 0 0 0 6 0V4h5v10a8 8 0 0 1-16 0zM4 9h5m6 0h5'
})
paths.zoomIn = paths.zoomOut + 'M10.5 7v7'
export function icon(el, key) {
  el.querySelector('svg')?.remove()
  el.insertAdjacentHTML(
    'afterbegin',
    '<svg aria-hidden="true" viewBox="0 0 24 24" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.7" fill="none"><path d="' +
      paths[key] +
      '"/></svg>'
  )
}
for (const el of document.querySelectorAll('[data-icon]')) {
  if (!el.textContent.trim() && el.title) el.setAttribute('aria-label', el.title)
  if (paths[el.dataset.icon]) icon(el, el.dataset.icon)
}
