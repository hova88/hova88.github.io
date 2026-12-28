// A long cut can have several thousand bars in a single viewport.
// Keep pointer hit testing in frame space, independent of CSS rounding.
export function trackWindow(width, view, scroll, span, total) {
  const pad = total > 128 && view > 0 ? Math.min(2000, view * 0.75) : width
  const left = Math.max(0, Math.floor(scroll - pad))
  const right = Math.min(width, Math.ceil(scroll + view + pad))
  return {
    left,
    right,
    width,
    span,
    covers(x, size) {
      const margin = pad / 3
      return (left === 0 || x >= left + margin) && (right === width || x + size <= right - margin)
    },
    intersects(c) {
      return (c.at + c.len) * width >= (left - 14) * span && c.at * width <= (right + 14) * span
    }
  }
}
export function hitTime(items, frame) {
  let lo = 0,
    hi = items.length
  while (lo < hi) {
    const mid = (lo + hi) >>> 1
    if (items[mid].at <= frame) lo = mid + 1
    else hi = mid
  }
  const c = items[lo - 1]
  return c && frame < c.at + c.len ? c : null
}
// Bars below the thumbnail threshold are painted in a bounded strip.
// The active bar and its handles always remain normal interactive elements.
export function overview(line, items, view, selected, title, colour) {
  const { left, right, span, width } = view
  const cv = document.createElement('canvas')
  cv.className = 'timeOverview'
  const size = Math.max(1, right - left)
  cv.style.left = left + 'px'
  cv.style.width = size + 'px'
  cv.width = Math.min(8192, Math.ceil(2 * size))
  cv.height = 32
  const ctx = cv.getContext('2d')
  const factor = cv.width / size
  const ids = new Set(items.map((c) => c.id))
  const key = line.dataset.lane
  items.sort((a, b) => a.at - b.at)
  cv.hit = (frame) => hitTime(items, frame)
  cv.onpointermove = (e) => {
    const x = e.clientX - cv.getBoundingClientRect().left + left
    const active = cv.hit(Math.floor((x * span) / width))
    cv.title = active ? title(active) : ''
    cv.style.cursor = active ? 'grab' : ''
  }
  cv.redraw = (clips) => {
    ctx.clearRect(0, 0, cv.width, cv.height)
    for (const c of clips) {
      if (!ids.has(c.id)) continue
      const x = Math.round(((c.at * width) / span - left) * factor)
      const stop = Math.round((((c.at + c.len) * width) / span - left) * factor)
      const pixels = stop - x
      const pad = pixels > 2 ? 1 : 0
      ctx.globalAlpha = key[0] === 'A' && c.muted ? 0.36 : 1
      ctx.fillStyle = c.gap ? '#18191e' : colour
      ctx.fillRect(x, 0, Math.max(1, pixels - pad), 32)
      if (c.color) {
        ctx.fillStyle = c.color
        ctx.fillRect(x, 27, Math.max(1, pixels - pad), 4)
      }
      if (selected(c.id)) {
        ctx.fillStyle = '#e1d9ff'
        ctx.fillRect(x, 0, Math.max(1, pixels - pad), 4)
      }
    }
  }
  cv.redraw(items)
  line.prepend(cv)
  return cv
}
