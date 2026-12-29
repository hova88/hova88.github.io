// A printed spread can already be one picture in the file. Store the
// missing strip in raw-page coordinates. The camera sees a shorter sheet,
// never a stretched page, a painted-over strip or a second copy of the art.
export function validGutter(g) {
  return (
    !!g &&
    ['x', 'y'].includes(g.axis) &&
    Number.isFinite(g.from) &&
    Number.isFinite(g.to) &&
    (g.shift === undefined || (Number.isFinite(g.shift) && Math.abs(g.shift) <= 0.1)) &&
    g.from >= 0.1 - 1e-12 &&
    g.to <= 0.9 + 1e-12 &&
    g.to - g.from > 0.000001 &&
    g.to - g.from <= 0.16000001
  )
}
export const gutterKey = (g) => (g ? [g.axis, g.from, g.to, g.shift || 0].join(':') : '')
const views = new WeakMap()
export function gutterFile(file, gutter) {
  if (!gutter) return file
  if (!validGutter(gutter)) throw Error('合缝范围无效。')
  let cache = views.get(file)
  if (!cache) views.set(file, (cache = new Map()))
  const key = gutterKey(gutter)
  if (!cache.has(key)) {
    if (cache.size >= 512) cache.delete(cache.keys().next().value)
    cache.set(key, { name: file.name, originalPage: file, gutter: { ...gutter } })
  }
  return cache.get(key)
}
export function gutterSize(size, g) {
  if (!g) return size
  const prop = g.axis === 'x' ? 'width' : 'height'
  const len = size[prop] * (1 - (g.to - g.from))
  const cross = g.axis === 'x' ? 'height' : 'width'
  const pixels = (x) => (size.vector ? x : Math.max(1, Math.round(x)))
  return { ...size, [prop]: pixels(len), [cross]: pixels(size[cross] * (1 - Math.abs(g.shift || 0))) }
}

// Map actual paper edges across changes in the gutter. A crop ending on
// the join belongs to the first half; a crop starting there to the second.
function mapRect(box, g, recover) {
  if (!g) return box
  const i = g.axis === 'x' ? 0 : 1
  const k = 1 - (g.to - g.from),
    mid = g.from / k
  const start = box[i],
    stop = start + box[i + 2]
  const forward = (x) => (x <= g.from ? x : x >= g.to ? x - (g.to - g.from) : g.from) / k
  const a = recover ? start * k + (start >= mid - 1e-10 ? 1 - k : 0) : forward(start)
  const b = recover ? stop * k + (stop > mid + 1e-10 ? 1 - k : 0) : forward(stop)
  const out = [...box]
  out[i] = Math.min(1, Math.max(0, a))
  out[i + 2] = Math.min(1, b) - out[i]
  const j = 1 - i
  if (g.shift && (box[j] !== 0 || box[j + 2] !== 1)) {
    // Keep the same landmark if the crop falls entirely on one side.
    // A crop crossing the spine follows both halves' common centre.
    const fraction = 1 - Math.abs(g.shift)
    const side = (recover ? b : stop) <= g.from + 1e-9 ? 1 : (recover ? a : start) >= g.to - 1e-9 ? -1 : 0
    const top = side ? Math.max(0, g.shift * side) : Math.abs(g.shift) / 2
    const map = (x) => (recover ? top + x * fraction : (x - top) / fraction)
    out[j] = Math.max(0, map(box[j]))
    out[j + 2] = Math.min(1, map(box[j] + box[j + 2])) - out[j]
  }
  return out
}
export function remapCrop(crop, old, next) {
  if (!crop || gutterKey(old) === gutterKey(next)) return crop
  const moved = mapRect(mapRect(crop, old, true), next, false)
  if (moved[2] < 0.001 || moved[3] < 0.001) throw Error('合缝会盖住整个选区，请缩小合缝范围。')
  return moved
}

// Intersect in compacted space. Always round the two sides to the same
// destination pixel, including for tiny thumbnails and uneven crop widths.
export function gutterPieces(g, box, w, h) {
  const x = g.axis === 'x',
    i = x ? 0 : 1,
    k = 1 - (g.to - g.from)
  const a = box[i],
    size = box[i + 2],
    b = a + size,
    seam = g.from / k
  const length = x ? w : h,
    boundary = Math.min(length, Math.max(0, Math.round((length * (seam - a)) / size)))
  const pieces = []
  for (const second of [false, true]) {
    const first = second ? Math.max(a, seam) : a,
      last = second ? b : Math.min(b, seam)
    const pos = second ? boundary : 0,
      span = second ? length - boundary : boundary
    if (span <= 0 || last <= first) continue
    const paper = [...box]
    paper[i] = first * k + (second ? 1 - k : 0)
    paper[i + 2] = (last - first) * k
    if (g.shift) {
      // Use the common extent. Never fill missing corners with guessed pixels.
      const j = 1 - i,
        ratio = 1 - Math.abs(g.shift)
      paper[j] = Math.max(0, second ? -g.shift : g.shift) + box[j] * ratio
      paper[j + 2] = box[j + 2] * ratio
    }
    pieces.push({ box: paper, x: x ? pos : 0, y: x ? 0 : pos, w: x ? span : w, h: x ? h : span })
  }
  return pieces
}
export function turnGutter(g, turn) {
  if (!g) return
  const angle = ((turn % 360) + 360) % 360
  const axis = angle % 180 ? (g.axis === 'x' ? 'y' : 'x') : g.axis
  const reverse = angle === 180 || (angle === 90 && g.axis === 'y') || (angle === 270 && g.axis === 'x')
  const result = reverse ? { axis, from: 1 - g.to, to: 1 - g.from } : { axis, from: g.from, to: g.to }
  if (g.shift) result.shift = angle % 180 ? -g.shift : g.shift
  return result
}

// Only suggest a narrow, almost uninterrupted paper band near the centre.
// Require visible ink on both shoulders; never infer a join from the page
// size alone. Sampling only a strip avoids copying a full 4K page to JS.
export function findGutter(
  { data, width, height },
  axis = 'x',
  offset = 0,
  full = axis === 'x' ? width : height
) {
  const vertical = axis === 'x',
    w = vertical ? width : height,
    h = vertical ? height : width
  const stats = new Float32Array(w)
  for (let x = 0; x < w; x++) {
    let light = 0
    for (let y = 0; y < h; y++) {
      const i = 4 * (vertical ? y * width + x : x * width + y)
      if (data[i + 3] < 24 || Math.min(data[i], data[i + 1], data[i + 2]) >= 232) light++
    }
    stats[x] = light / h
  }
  let result,
    best = Infinity
  for (let x = 1; x < w - 1; x++) {
    if (stats[x] < 0.96) continue
    const start = x
    while (x < w && stats[x] >= 0.96) x++
    const end = x,
      length = end - start
    if (start <= 1 || end >= w - 1 || length < Math.max(2, full * 0.0015) || length > full * 0.045) continue
    const distance = Math.abs((start + end) / 2 + offset - full / 2)
    if (distance > full * 0.045 || distance >= best) continue
    const shoulder = Math.max(3, Math.round(full * 0.006))
    if (
      Math.min(...stats.subarray(Math.max(0, start - shoulder), start)) > 0.8 ||
      Math.min(...stats.subarray(end, end + shoulder)) > 0.8
    )
      continue
    best = distance
    const from = start - (stats[start - 1] > 0.45 ? 1 : 0)
    const to = end + (stats[end] > 0.45 ? 1 : 0)
    result = { axis, from: (from + offset) / full, to: (to + offset) / full }
  }
  return result
}
export function sampleGutter(bitmap, axis = 'x') {
  const { width: w, height: h } = bitmap
  const vertical = axis === 'x',
    full = vertical ? w : h
  const offset = Math.floor(full * 0.41),
    span = full - 2 * offset
  const width = vertical ? span : Math.min(w, 720),
    height = vertical ? Math.min(h, 720) : span
  const ctx = new OffscreenCanvas(width, height).getContext('2d')
  ctx.drawImage(
    bitmap,
    vertical ? offset : 0,
    vertical ? 0 : offset,
    vertical ? span : w,
    vertical ? h : span,
    0,
    0,
    width,
    height
  )
  return findGutter(ctx.getImageData(0, 0, width, height), axis, offset, full)
}
