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
  if (mode === 'whole' || sheet.turn || sheet.keepWhole) return [{ ...sheet }]
  if (!boxes.length) return [{ ...sheet, review: true }]
  return (mode === 'group' ? narrationRows(boxes, seam) : boxes).map((crop) => ({ ...sheet, crop }))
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
