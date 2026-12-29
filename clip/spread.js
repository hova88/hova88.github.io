import { gutterKey, gutterFile } from './gutter.js'
// A spread is a view of two original pages. Keep the sources separate even
// after cutting across the gutter. No flattened preview is stored in an edit.
export const flatJoin = Object.freeze({ left: 0, right: 0, shift: 0, match: false })
export const alignment = ({ left, right, shift, match }) => ({ left, right, shift, match })
export function validJoin(s) {
  return (
    s &&
    [s.left, s.right, s.shift].every(Number.isSafeInteger) &&
    s.left >= 0 &&
    s.left <= 12000 &&
    s.right >= 0 &&
    s.right <= 12000 &&
    Math.abs(s.shift) <= 12000 &&
    typeof s.match === 'boolean'
  )
}
export const joinKey = (s) => [s.left, s.right, s.shift, +s.match].join(',')
export const sheetKey = (s) =>
  s.m
    ? [s.n, s.m, joinKey(s)].join(':')
    : String(s.n) + (s.turn ? ':' + s.turn : '') + (s.gutter ? '/' + gutterKey(s.gutter) : '')
export function pairPages(pages, paired, reverse, settings) {
  const out = []
  for (let i = 0; i < pages.length; i++) {
    let n = pages[i]
    if (!paired || i + 1 === pages.length) {
      out.push({ n })
      continue
    }
    let m = pages[++i]
    if (n === m) throw Error('左右页相同，请选择两个不同的页码。')
    if (reverse) [n, m] = [m, n]
    out.push({ n, m, ...(settings.get(n + ':' + m) || flatJoin) })
  }
  return out
}

// The left scan defines units. By default both scans retain each source
// pixel. Optionally scale the right page uniformly to match heights.
export function spreadSize(a, b, options) {
  const { left, right, shift, match } = options
  if (
    !validJoin(options) ||
    left >= a.width ||
    right >= b.width ||
    Math.abs(shift) >= Math.max(a.height, b.height)
  )
    throw Error('裁边或错位超出图页，请减小数值。')
  const w = a.width - left,
    k = match ? a.height / b.height : 1
  const v = match ? Math.max(1, Math.round((b.width - right) * k)) : b.width - right
  const y1 = Math.max(-shift, 0),
    y2 = Math.max(shift, 0)
  return {
    width: w + v,
    height: Math.max(a.height + y1, b.height * k + y2),
    vector: !!(a.vector || b.vector),
    paper: !!(a.paper || b.paper),
    parts: [
      { x: 0, y: y1, w, h: a.height, from: 0, span: w / a.width },
      { x: w, y: y2, w: v, h: b.height * k, from: right / b.width, span: 1 - right / b.width }
    ]
  }
}

// Compute each intersection in source space, then round both sides of the
// seam to the same output edge. A close-up on one side only reads that side.
export function intersections(size, box, w, h) {
  const x = box[0] * size.width,
    y = box[1] * size.height
  const width = box[2] * size.width,
    height = box[3] * size.height
  return size.parts.flatMap((r, index) => {
    const l = Math.max(x, r.x),
      t = Math.max(y, r.y),
      u = Math.min(x + width, r.x + r.w),
      v = Math.min(y + height, r.y + r.h)
    if (l >= u || t >= v) return []
    const dx = Math.round(((l - x) * w) / width),
      dy = Math.round(((t - y) * h) / height)
    const dw = Math.round(((u - x) * w) / width) - dx,
      dh = Math.round(((v - y) * h) / height) - dy
    if (dw <= 0 || dh <= 0) return []
    return [
      {
        index,
        x: dx,
        y: dy,
        w: dw,
        h: dh,
        box: [r.from + ((l - r.x) / r.w) * r.span, (t - r.y) / r.h, ((u - l) / r.w) * r.span, (v - t) / r.h]
      }
    ]
  })
}
const pairs = new WeakMap()
export function spreadFile(a, b, options) {
  let partners = pairs.get(a.file)
  if (!partners) pairs.set(a.file, (partners = new WeakMap()))
  let entries = partners.get(b.file)
  if (!entries) partners.set(b.file, (entries = new Map()))
  const key = [a.page, b.page, joinKey(options)].join(':')
  if (!entries.has(key)) {
    if (entries.size >= 512) entries.delete(entries.keys().next().value)
    entries.set(key, {
      name: a.file.name,
      pair: [
        { file: a.file, page: a.page },
        { file: b.file, page: b.page }
      ],
      join: alignment(options)
    })
  }
  return entries.get(key)
}
export function sheetAsset(assets, c) {
  const a = assets[c.asset],
    b = c.spread
  if (c.gutter) return { id: c.asset + '#' + gutterKey(c.gutter), file: gutterFile(a.file, c.gutter) }
  if (!b) return a
  return {
    id: [c.asset, b.asset, b.page, joinKey(b)].join('/'),
    file: spreadFile({ file: a.file, page: c.page }, { file: assets[b.asset].file, page: b.page }, b)
  }
}

// Paper guides are suggestions. Never erase ink or change an existing edit
// until the user explicitly chooses a trim or adds a panel.
function margin({ data, width, height, limit = Math.ceil(width * 0.11) }, start, step) {
  for (let i = 0; i < limit; i++) {
    let blank = 0
    for (let y = 0; y < height; y++) if (isPaper(data, 4 * (width * y + start + i * step))) blank++
    if (blank < height * 0.96) return i
  }
  return 0
}
function isPaper(data, i) {
  return data[i + 3] < 12 || Math.min(data[i], data[i + 1], data[i + 2]) >= 241
}
export function insideEdges(left, right) {
  return [margin(left, left.width - 1, -1), margin(right, 0, 1)]
}
export function topBand({ width, height, data }) {
  const line = (y) => {
    let n = 0
    for (let x = 0; x < width; x++) if (isPaper(data, 4 * (y * width + x))) n++
    return n / width
  }
  let start = 0
  while (start < height * 0.16 && line(start) > 0.98) start++
  let first = 0,
    ink = 0
  for (let y = start; y < height * 0.91; y++) {
    const white = line(y)
    if (white < 0.8) ink++
    if (white < 0.97) {
      first = 0
      continue
    }
    if (!first) first = y
    if (
      first - start >= height * 0.1 &&
      ink >= height * 0.05 &&
      y - first >= Math.max(2, Math.round(height * 0.004))
    )
      return [0, start / height, 1, (first - start) / height]
  }
}
