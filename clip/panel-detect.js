// Work on the bounded proof, never the full-resolution book. The summed area
// table lets us test gutters within a column even if a tall neighbouring
// panel crosses every horizontal divider in that column.
function inkTable({ width, height, data }, rotated, compact) {
  const pitch = width + 1
  const table = new Uint32Array(pitch * (height + 1))
  const histogram = new Uint32Array(256)
  const paper = new Uint8Array(width * height)
  for (let i = 0; i < paper.length; i++) {
    const k = i * 4
    const light = data[k + 3] < 32 ? 255 : Math.min(data[k], data[k + 1], data[k + 2])
    paper[i] = light
    histogram[light]++
  }
  // Allow for aged paper and JPEG noise without interpreting midtones as paper.
  let white = 255,
    count = 0
  while (white > 220 && (count += histogram[white]) < paper.length * 0.025) white--
  // A sideways spread has two pages compressed into the same scan width.
  // Its pale hairline gutters lose contrast during downsampling. Still require
  // solid flanking strokes, so a faint fold alone cannot split a panorama.
  // Clipping the binding takes one more resampling step. A true narrow
  // rule can now look grey. Do not lower the floor for ordinary pages.
  const threshold =
    compact && rotated ? Math.max(174, white - 68) : rotated ? Math.max(200, white - 44) : white - 15
  for (let y = 0; y < height; y++) {
    let sum = 0
    for (let x = 0; x < width; x++) {
      if (paper[y * width + x] < threshold) sum++
      const k = y * pitch + x + 1
      table[k + pitch] = table[k] + sum
    }
  }
  return (x, y, r, b) =>
    table[b * pitch + r] - table[b * pitch + x] - table[y * pitch + r] + table[y * pitch + x]
}

// Rectangles have exclusive right and bottom edges. Split on full horizontal
// rules first, then read columns in the chosen direction. Repeat within each
// child, so a panel spanning several rows is emitted only once.
export function detectPanels(
  image,
  { seam = 0, rtl = true, layout = 'auto', rotated = false, compact = false } = {}
) {
  const { width, height } = image
  if (width < 24 || height < 24) return []
  const ink = inkTable(image, rotated, compact)
  const fold = Math.round(width * seam)
  const scale = Math.min(height, fold ? Math.max(fold, width - fold) : width)
  const minimum = Math.max(6, Math.round(scale * 0.065))
  const minGap = Math.max(2, Math.round(scale * (rotated ? 0.0027 : 0.004)))
  const reach = Math.max(3, Math.round(scale * 0.014))
  const ordered = (parts) => (rtl ? parts.reverse() : parts)
  function trim({ x, y, r, b }) {
    // A short run of ink (a border, not an isolated fleck) stops the trim.
    while (y < b && ink(x, y, r, y + 1) <= (r - x) * 0.025) y++
    while (y < b && ink(x, b - 1, r, b) <= (r - x) * 0.025) b--
    while (x < r && ink(x, y, x + 1, b) <= (b - y) * 0.025) x++
    while (x < r && ink(r - 1, y, r, b) <= (b - y) * 0.025) r--
    return { x, y, r, b }
  }
  const large = ({ x, y, r, b }) =>
    r - x >= minimum && b - y >= minimum && (r - x) * (b - y) >= scale * scale * 0.011
  // A tilted scan can have an open white channel in every local section,
  // while no single column is white from top to bottom. Match the two
  // ends of that channel and verify its centre against five interior strips.
  // Only straight, flanked gaps qualify. Never rotate the source artwork.
  function tilted(rect, rows, piece) {
    const { x, y, r, b } = rect
    const start = rows ? y : x,
      end = rows ? b : r
    const from = rows ? x : y,
      size = rows ? r - x : b - y
    if (size < Math.max(minimum * 2, 120)) return
    const bands = 7
    const slice = (j) => {
      const a = from + Math.round((j * size) / bands)
      const z = from + Math.round(((j + 1) * size) / bands)
      const value = (k) => (rows ? ink(a, k, z, k + 1) : ink(k, a, k + 1, z))
      const blank = (z - a) * 0.11
      const gaps = []
      for (let i = start; i < end;) {
        if (value(i) > blank) {
          i++
          continue
        }
        const first = i
        while (i < end && value(i) <= blank) i++
        if (
          i - first < Math.max(2, minGap - 1) ||
          i - first > size * 0.08 ||
          first - start < minimum ||
          end - i < minimum
        )
          continue
        let left = 0,
          right = 0
        for (let k = 1; k <= reach; k++) {
          left = Math.max(left, value(first - k))
          right = Math.max(right, value(i + k - 1))
        }
        if (Math.min(left, right) >= (z - a) * 0.65) gaps.push({ center: (first + i) / 2, span: i - first })
      }
      return gaps
    }
    const first = slice(0)
    if (!first.length) return
    const last = slice(bands - 1)
    if (!last.length) return
    const middle = []
    for (const a of first)
      for (const z of last) {
        const slope = z.center - a.center
        if (Math.abs(slope) < 2 || Math.abs(slope) > size * 0.04) continue
        const span = Math.min(a.span, z.span)
        if (Math.max(a.span, z.span) > span * 2.5) continue
        let hits = 0
        for (let j = 1; j < bands - 1; j++) {
          const k = a.center + (slope * j) / (bands - 1)
          const local = (middle[j] ??= slice(j))
          if (
            local.some(
              (gap) => Math.abs(gap.center - k) <= Math.max(1.5, span * 0.4) && gap.span >= span * 0.45
            )
          )
            hits++
        }
        if (hits < bands - 3) continue
        const mid = Math.round((a.center + z.center) / 2)
        const left = piece(start, mid),
          right = piece(mid, end)
        if (large(left) && large(right)) return rows ? [left, right] : ordered([left, right])
      }
  }
  function divide(rect, rows) {
    const { x, y, r, b } = rect
    const start = rows ? y : x,
      end = rows ? b : r
    if (end - start < 2 * minimum + minGap) return [rect]
    const line = rows ? (i) => ink(x, i, r, i + 1) / (r - x) : (i) => ink(i, y, i + 1, b) / (b - y)
    const piece = (a, z) => (rows ? { x, y: a, r, b: z } : { x: a, y, r: z, b })
    const peak = (from, to) => {
      let best = 0
      for (let i = from; i < to; i++) best = Math.max(best, line(i))
      return best
    }
    const parts = []
    let last = start
    for (let i = start + 1; i < end;) {
      if (line(i) > 0.21) {
        i++
        continue
      }
      // Lettering and sound effects sometimes extend across the white
      // channel. Require substantial ink on both banks for such broken gaps.
      const first = i
      let sum = 0
      while (i < end && line(i) <= 0.21) sum += line(i++)
      const span = i - first
      if (span < minGap || first - last < minimum || end - i < minimum) continue
      const fill = sum / span
      const banks = Math.min(peak(Math.max(start, first - reach), first), peak(i, Math.min(end, i + reach)))
      if (banks < (fill > 0.055 ? 0.66 : 0.54) || (fill > 0.055 && span < minGap * 1.5)) continue
      if (fill > 0.055) {
        // A light rectangle surrounded by ink on both ends is more likely
        // an inset inside a drawing than a channel between two panels.
        const rim = Math.max(1, Math.round((rows ? r - x : b - y) * 0.05))
        const edgeInk = rows
          ? [ink(x, first, x + rim, i), ink(r - rim, first, r, i)]
          : [ink(first, y, i, y + rim), ink(first, b - rim, i, b)]
        if (Math.min(...edgeInk) > span * rim * 0.55) continue
      }
      // A narrow vertical caption in a landscape panel can leave a broad
      // white column next to it. Retain it unless the strip has real rails.
      if (
        !rows &&
        rotated &&
        span > scale * 0.022 &&
        Math.min(first - last, end - i) < scale * 0.108 &&
        banks < 0.8
      )
        continue
      const part = piece(last, first)
      if (!large(part) || !large(piece(i, end))) continue
      parts.push(part)
      last = i
    }
    if (!parts.length) return tilted(rect, rows, piece) || [rect]
    parts.push(piece(last, end))
    return rows ? parts : ordered(parts)
  }
  const result = []
  function emit({ x, y, r, b }) {
    result.push([x / width, y / height, (r - x) / width, (b - y) / height])
  }
  function visit(raw, depth = 0) {
    const rect = trim(raw)
    if (!large(rect)) return
    if (depth >= 12) {
      emit(rect)
      return
    }
    let parts = divide(rect, true)
    if (parts.length === 1) parts = divide(rect, false)
    if (parts.length === 1) emit(rect)
    else for (const part of parts) visit(part, depth + 1)
  }
  const full = trim({ x: 0, y: 0, r: width, b: height })
  if (!large(full)) return []
  if (!fold || fold <= full.x || fold >= full.r) visit(full)
  else {
    const sides = (rect) =>
      ordered([
        { ...rect, r: fold },
        { ...rect, x: fold }
      ])
    // A physical seam can have no white pixels at all after inner trimming.
    // Conversely, a thin white scan edge can bisect a continuous panorama.
    // Try both sides independently before deciding that a band is one shot.
    function spanning(rect) {
      const columns = divide(rect, false)
      if (columns.length > 2) return false
      if (columns.length === 2) {
        const [left, right] = rtl ? [columns[1], columns[0]] : columns
        if (Math.max(Math.abs(left.r - fold), Math.abs(right.x - fold)) > scale * 0.016) return false
      }
      const left = trim({ ...rect, r: fold }),
        right = trim({ ...rect, x: fold })
      for (const inside of [left, right]) {
        if (!large(inside) || divide(inside, true).length > 1 || divide(inside, false).length > 1)
          return false
      }
      // Two frames can meet exactly on the fold. Compare the discontinuity
      // there to the normal variation a little way inside each printed edge.
      if (right.x - left.r > scale * 0.018) return false
      const offset = Math.max(1, Math.round(scale * 0.004))
      const a = left.r - 1 - offset,
        b = right.x + offset
      const delta = (y, x1, x2) => {
        const j = (y * width + x1) * 4,
          k = (y * width + x2) * 4,
          d = image.data
        return (Math.abs(d[j] - d[k]) + Math.abs(d[j + 1] - d[k + 1]) + Math.abs(d[j + 2] - d[k + 2])) / 3
      }
      let jumps = 0
      for (let y = rect.y; y < rect.b; y++) {
        const local = (delta(y, a, a - 2 * offset) + delta(y, b, b + 2 * offset)) / 2
        if (delta(y, a, b) > 42 + 1.5 * local) jumps++
      }
      return jumps < (rect.b - rect.y) * 0.62
    }
    const rows = divide(full, true)
    if (layout === 'pages') {
      for (const side of sides(full)) visit(side)
    } else if (layout === 'top') {
      if (rows.length < 2) return []
      emit(rows[0])
      for (const side of sides({ ...full, y: rows[1].y })) visit(side)
    } else {
      const across = rows.map(spanning)
      if (!across.includes(true)) {
        for (const side of sides(full)) visit(side)
      } else {
        // Finish the right page of a group before moving to the left.
        for (let i = 0; i < rows.length;) {
          if (across[i]) {
            emit(rows[i++])
            continue
          }
          const group = { ...rows[i++] }
          while (i < rows.length && !across[i]) group.b = rows[i++].b
          for (const side of sides(group)) visit(side)
        }
      }
    }
  }
  // Never replace an existing draft with a guess on a blank or unframed page.
  const area = result.reduce((sum, [, , w, h]) => sum + w * h, 0)
  return result.length >= 2 && result.length <= 64 && area >= 0.2 ? result : []
}
