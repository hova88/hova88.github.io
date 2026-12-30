import { clamp } from './time.js'
import { applyCamera } from './motion.js'

// Sampling is stable across platforms. Never decode every page of a long
// volume just to find a handful of stills for a short opening.
export function samplePages(total, count) {
  const n = Math.min(total, count)
  return Array.from({ length: n }, (_, i) => Math.floor(((i + 0.5) * total) / n))
}
export function albumOrder(cuts, count, all = false) {
  const ranked = cuts.flatMap((c, i) => (c.albumRank ? [i] : []))
  const n = Math.min(count, cuts.length)
  if (all) return Array.from({ length: n }, (_, i) => i)
  if (ranked.length)
    return ranked
      .sort((a, b) => cuts[a].albumRank - cuts[b].albumRank)
      .slice(0, n)
      .sort((a, b) => a - b)
  return samplePages(cuts.length, Math.min(n, Math.ceil(cuts.length / 2)))
}

// A 32 x 32 luminance thumbnail contains enough information to reject
// blank leaves and nearly identical scans. It is never used for export.
export function inkProfile(rgba) {
  const values = new Float32Array(64)
  let sum = 0,
    squares = 0,
    edge = 0
  const gray = new Uint8Array(1024)
  for (let i = 0; i < gray.length; i++) {
    const j = 4 * i
    const y = (gray[i] = (77 * rgba[j] + 150 * rgba[j + 1] + 29 * rgba[j + 2]) >> 8)
    sum += y
    squares += y * y
    if (i % 32) edge += Math.abs(y - gray[i - 1])
    if (i >= 32) edge += Math.abs(y - gray[i - 32])
    values[8 * Math.floor(i / 128) + ((i % 32) >> 2)] += y / 16
  }
  const mean = sum / gray.length
  const contrast = Math.sqrt(Math.max(0, squares / gray.length - mean * mean))
  return { values, mean, contrast, blank: contrast < 7 || edge / 1984 < 1.1 }
}

export function distinctPages(pages) {
  const keep = []
  for (const page of pages) {
    if (page.blank) continue
    const duplicate = keep.some((other) => {
      if (Math.abs(page.mean - other.mean) > 7 || Math.abs(page.contrast - other.contrast) > 9) return false
      let distance = 0
      for (let k = 0; k < 64; k++) distance += Math.abs(page.values[k] - other.values[k])
      return distance < 64 * 5
    })
    if (!duplicate) keep.push(page)
  }
  return keep.map((p) => p.index)
}

export const albumMoves = [
  ['gentle', '全画轻推'],
  ['retreat', '全画拉远'],
  ['detail', '特写推进'],
  ['sweep', '从右到左'],
  ['drift', '从左到右'],
  ['down', '从上到下'],
  ['hold', '静止特写'],
  ['still', '静止全画']
]
export const closeUp = (move) => ['detail', 'drift', 'sweep', 'down', 'hold'].includes(move)
// Preview and insertion use the same composition-space keyframes. Each
// move runs for the duration of its target cut, including one-frame cuts.
export function albumCamera(c, { move, x = 50, y = 50, zoom = 118 }) {
  applyCamera(c, move === 'still' || move === 'hold' ? 'still' : 'gentle')
  if (move === 'retreat' && c.motion) {
    c.motion[0].scale = 100
    c.motion[1].scale = 96
  }
  if (!closeUp(move)) return
  Object.assign(c, { fill: true, x, y, scale: zoom })
  if (!c.motion) return
  for (const [i, pose] of c.motion.entries()) {
    const dx = move === 'sweep' ? -24 : move === 'drift' ? 24 : 0
    const dy = move === 'down' ? 24 : 0
    pose.y = clamp(y + (i ? dy : -dy), 0, 100)
    pose.x = clamp(x + (i ? dx : -dx), 0, 100)
    pose.scale = move === 'detail' && !i ? Math.max(100, zoom - 18) : zoom
  }
}
