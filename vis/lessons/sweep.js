// This single packet has beam numbers but no per-return timestamps.
// Azimuth indexes a geometric sweep, not acquisition time or rotation rate.
import { PROBE, boxMembership } from './sensors.js'
const full = 2 * Math.PI
const bins = 1024
const wrap = (x) => ((x % full) + full) % full
const sector = (a) => Math.min(bins - 1, Math.floor((wrap(a) * bins) / full))
const countAt = (array, r) => {
  let from = 0,
    to = array.length
  while (from < to) {
    const middle = (from + to) >> 1
    if (array[middle] <= r) from = middle + 1
    else to = middle
  }
  return from
}
export function sweepIndex(points, box) {
  const groups = Array.from({ length: bins }, () => [])
  const r = [],
    inBox = [],
    within = boxMembership(box)
  const samples = points.map((point, id) => {
    const [x, y, , , channel] = point
    const distance = Math.hypot(x, y)
    const heading = Math.atan2(-x, y)
    const truck = within(point)
    r.push(distance)
    if (truck) inBox.push(distance)
    groups[sector(heading)].push(id)
    return { id, distance, channel, heading, truck }
  })
  for (const set of [r, inBox]) set.sort((a, b) => a - b)
  const beamAt = (angle, radius) => {
    const k = sector(angle)
    const best = new Array(32)
    const errors = new Float64Array(32).fill(0.0065)
    for (const offset of [-2, -1, 0, 1, 2]) {
      for (const id of groups[(k + offset + bins) % bins]) {
        const hit = samples[id]
        if (hit.distance > radius) continue
        const error = Math.abs(wrap(angle - hit.heading + Math.PI) - Math.PI)
        if (error < errors[hit.channel]) {
          errors[hit.channel] = error
          best[hit.channel] = hit
        }
      }
    }
    return best.filter(Boolean)
  }
  return {
    samples,
    totals: (radius) => [countAt(r, radius), countAt(inBox, radius)],
    headingAt: (t) => samples[PROBE].heading + (t - 0.58) * full,
    beamAt
  }
}
