import { pairPages } from './spread.js'

// The first page in a pair is read first. A cover, a rotated panorama or
// a page-number jump starts a fresh pair instead of crossing the boundary.
export function volumeSheets(pages, { paired, rtl, cover, turns, settings = new Map() }) {
  const sheets = []
  for (let i = 0; i < pages.length; i++) {
    const n = pages[i],
      m = pages[i + 1]
    if (turns.has(n)) sheets.push({ n, turn: 90 })
    else if (paired && cover && i === 0) sheets.push({ n, keepWhole: true })
    else if (paired && Math.abs(m - n) === 1 && !turns.has(m)) {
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
