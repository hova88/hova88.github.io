// Radar observes the derivative of range. In our calibrated teaching case
// the receiver stays at (x, z) = (0, 12) m. At t = 0 the moving point is
// at the origin. Both are in the same horizontal measurement plane.
import { rad } from './motion.js'

export const receiver = [0, 12]
export const pace = 8
export const lookTimes = [0, 0.125, 0.25, 0.375, 0.5]
const clean = (x) => (Math.abs(x) < 1e-10 ? 0 : x)
export function observe(degrees, seconds = 0) {
  const a = rad(degrees)
  const vx = clean(pace * Math.sin(a)),
    vz = clean(-pace * Math.cos(a))
  const x = vx * seconds,
    z = vz * seconds
  const dx = x - receiver[0],
    dz = z - receiver[1],
    range = Math.hypot(dx, dz)
  const nx = dx / range,
    nz = dz / range
  const radial = clean(vx * nx + vz * nz)
  const tangent = clean(-vx * nz + vz * nx)
  const separation = range - receiver[1]
  return {
    degrees,
    seconds,
    x,
    z,
    vx,
    vz,
    range,
    nx,
    nz,
    radial,
    tangent,
    separation,
    bearing: Math.atan2(nx, -nz),
    projection: [radial * nx, radial * nz],
    viewAngle: (Math.atan2(tangent, radial) * 180) / Math.PI
  }
}

// Percent reductions as published in the first three comparison rows of
// Waymo's 10 Dec 2026 summary of the Swiss Re liability claims study.
// https://waymo.com/blog/2026/12/swissre220milestudy/
// Keep tenths as integers. Never reverse engineer counts, event totals,
// confidence intervals or precise rate ratios from the rounded percentages.
export const cohorts = ['全部投保车', '2020+', '2020+ 含 ADAS']
export const kind = ['人伤责任', '财损责任']
const reductions = [
  [952, 946, 943],
  [937, 923, 919]
]
export function rateIndex(cohort, channel = 0) {
  const reduced = reductions[channel]?.[cohort]
  if (reduced === undefined) throw RangeError('Unknown comparator or claim type')
  return {
    human: 100,
    percent: reduced / 10,
    index: (1000 - reduced) / 10,
    tenths: 1000 - reduced,
    name: cohorts[cohort],
    category: kind[channel]
  }
}
