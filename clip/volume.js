import { pairPages } from './spread.js'

// A tiny grayscale proof can be mostly white, black or textured gray.
// Only suggest low-contrast leaves for human review. Ignore alpha against
// white, and reject colorful illustrations of otherwise similar luminance.
export function separatorCandidate({ data }) {
  if (!data.length) return false
  const histogram = new Uint32Array(256)
  let peak = 0
  for (let i = 0; i < data.length; i += 4) {
    const r = data[i],
      g = data[i + 1],
      b = data[i + 2],
      alpha = data[i + 3] / 255
    if ((Math.max(r, g, b) - Math.min(r, g, b)) * alpha > 24) continue
    const ink = Math.round(255 * (1 - alpha) + ((r + g * 2 + b) * alpha) / 4)
    if (++histogram[ink] > histogram[peak]) peak = ink
  }
  let similar = 0
  for (let i = Math.max(0, peak - 27); i <= Math.min(255, peak + 27); i++) similar += histogram[i]
  return similar >= (data.length / 4) * 0.955
}

export function pageRanges(numbers) {
  const sorted = [...new Set(numbers)].sort((a, b) => a - b)
  const ranges = []
  for (let i = 0; i < sorted.length; i++) {
    const first = sorted[i]
    while (sorted[i + 1] === sorted[i] + 1) i++
    ranges.push(first === sorted[i] ? String(first) : first + '-' + sorted[i])
  }
  return ranges.join(',')
}

// Split the selected order before binding pairs. Multiple separator pages
// produce one break. Leading and trailing skips never create an empty part.
export function planVolume(input, { omit, chapters, starts = new Set(), ...options }) {
  const groups = []
  let current
  for (const n of input) {
    if (omit.has(n)) {
      current = null
      continue
    }
    if (!current || (chapters && starts.has(n))) groups.push((current = []))
    current.push(n)
  }
  const included = new Set(groups.flat())
  if (chapters && [...starts].some((n) => !included.has(n))) throw Error('分章起始页必须在保留的页码内。')
  if (!groups.length) throw Error('已跳过全部页码，请至少保留一页。')
  if (chapters && groups.length > 500) throw Error('超过 500 个章节标记，请减少分章或关闭分章。')
  const sheets = groups.flatMap((group, i) => {
    const set = volumeSheets(group, { ...options, cover: options.cover && !i && group[0] === input[0] })
    if (chapters)
      for (const s of set) {
        s.section = i + 1
        s.startPage = s.m && options.rtl ? s.m : s.n
      }
    return set
  })
  return { pages: groups.flat(), sheets, parts: chapters ? groups.length : 0 }
}

// Look up the first surviving shot of each part after reordering, merging
// or removing panels. A user's existing marker takes precedence.
export function pageMarkers(existing, refs, additions) {
  const chosen = new Map()
  refs.forEach(({ section }, i) => {
    if (section && !chosen.has(section)) chosen.set(section, i)
  })
  if (!chosen.size) return existing
  const result = [...(existing || [])]
  const positions = new Set(result.map((m) => m.at))
  for (const i of chosen.values()) {
    const at = additions[i].at
    if (positions.has(at)) continue
    positions.add(at)
    const name = '第 ' + (result.length + 1) + ' 节 · P' + refs[i].startPage
    result.push({ at, name })
  }
  if (result.length > 500) throw Error('超过 500 个章节标记，未写入。请减少分章或关闭分章。')
  return result.sort((a, b) => a.at - b.at)
}

// The first page in a pair is read first. A cover, a rotated panorama or
// a page-number jump starts a fresh pair instead of crossing the boundary.
export function volumeSheets(
  pages,
  { paired, rtl, cover, turns, singles = new Set(), settings = new Map() }
) {
  const sheets = []
  for (let i = 0; i < pages.length; i++) {
    const n = pages[i],
      m = pages[i + 1]
    if (turns.has(n)) sheets.push({ n, turn: 90 })
    else if (singles.has(n)) sheets.push({ n })
    else if (paired && cover && i === 0) sheets.push({ n, keepWhole: true })
    else if (paired && Math.abs(m - n) === 1 && !turns.has(m) && !singles.has(m)) {
      sheets.push(pairPages([n, m], true, rtl, settings)[0])
      i++
    } else sheets.push({ n })
  }
  return sheets
}

// Keep a row of related details on screen for the duration of one phrase.
// Do not merge across a spine, a staggered row or a dominant tall panel.
export function narrationRows(boxes, seam = 0) {
  const rows = []
  const side = ([x, , w]) => (!seam ? 1 : x + w <= seam + 0.002 ? -1 : x >= seam - 0.002 ? 1 : 0)
  for (const b of boxes) {
    const a = rows.at(-1)
    if (a && side(b) && side(a) === side(b)) {
      const [x, y, w, h] = a,
        [l, t, u, v] = b
      const gap = Math.max(l - x - w, x - l - u)
      const margin = Math.min(h, v) * 0.2
      if (gap >= -0.02 && gap <= 0.08 && Math.abs(y - t) <= margin && Math.abs(y + h - t - v) <= margin) {
        const left = Math.min(x, l),
          top = Math.min(y, t)
        rows[rows.length - 1] = [left, top, Math.max(x + w, l + u) - left, Math.max(y + h, t + v) - top]
        continue
      }
    }
    rows.push(b)
  }
  return rows
}

export function volumeShots(sheet, boxes, seam, mode) {
  if (mode === 'whole' || sheet.keepWhole) return [{ ...sheet }]
  if (!boxes.length) return [{ ...sheet, review: true }]
  return (mode === 'group' ? narrationRows(boxes, seam) : boxes).map((crop) => ({ ...sheet, crop }))
}

// The proof and the draft always use the upright reading direction.
// Persist the crop in original pixels' coordinates before turning the camera.
export function readingTurn(c) {
  const a = c.motion?.[0]?.angle ?? c.angle
  if (!a || a % 90 || c.motion?.some((key) => key.angle !== a)) return 0
  return ((a % 360) + 360) % 360
}

export function turnedCrop(crop, angle) {
  if (!angle || !crop) return crop
  const [x, y, w, h] = crop
  const right = Math.max(0, 1 - x - w)
  const bottom = Math.max(0, 1 - y - h)
  switch (((angle % 360) + 360) % 360) {
    case 90:
      return [bottom, x, h, w]
    case 180:
      return [right, bottom, w, h]
    case 270:
      return [y, right, h, w]
    default:
      return crop
  }
}
export function sourceCrop({ turn, crop }) {
  return turnedCrop(crop, -turn)
}

// Only sample width outliers. A bright, almost empty separator or colophon
// stays in the gallery and in the book, but not in the suggested rotations.
export function sparseLeaf({ data }) {
  let ink = 0
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] >= 32 && Math.min(data[i], data[i + 1], data[i + 2]) < 230) ink++
  }
  return ink < (data.length / 4) * 0.075
}

// A width outlier is only a review suggestion. Never assume the page is
// sideways, or silently discard the wider cover of a different edition.
export function wideLeaves(members) {
  const ratios = members.map(({ width, height }) => width / height).sort((a, b) => a - b)
  if (ratios.length < 5) return []
  const median = ratios[Math.floor(ratios.length / 2)]
  if (median >= 0.87) return []
  return members
    .filter(({ width, height }) => width / height > median * 1.16 && width / height < 0.98)
    .map(({ n }) => n)
}
