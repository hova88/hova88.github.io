// All kinematic examples here are deterministic teaching cases, in SI units.
import { path2, travel, gap, branchPath } from './motion.js'

export function replay(t, a) {
  return { ego: [0, -travel(t, 6, a)], logged: [-3.7, -26 + 5 * t] }
}

// Commanded radius 25 m at 6 m/s. A pure actuator delay precedes the turn.
export function delayedTurn(t, delay) {
  const v = 6,
    R = 25,
    theta = (v * Math.max(0, t - delay)) / R
  return { point: [R * (1 - Math.cos(theta)), -R * Math.sin(theta) - v * Math.min(t, delay)], theta }
}
export function footprint(offset) {
  const clearance = 2 - Math.abs(offset) - 0.96
  return { clearance: Math.abs(clearance) < 1e-9 ? 0 : clearance, compliant: clearance >= -1e-9 }
}
// NAVSIM v1 paper, Eq. 1. Later versions of the benchmark use different subscores.
export function pdms({ nc = 1, dac = 1, ep = 0.8, ttc = 1, comfort = 1 } = {}) {
  const weighted = (5 * ep + 5 * ttc + 2 * comfort) / 12
  return { weighted, multiplier: nc * dac, score: nc * dac * weighted }
}
export const tests = [{}, { ttc: 0 }, { dac: 0 }, { nc: 0.5 }]
export function roundedMap(places) {
  const raw = path2(22, (u) => [2.028 + 4.53 * Math.sin(u * 2.41 + 0.26), 2.123 - u * 22.102])
  const points = raw.map((p) => p.map((x) => Number(x.toFixed(places))))
  return { raw, points, errors: raw.map((a, i) => gap(a, points[i])) }
}
export function waypointText(side) {
  const samples = branchPath(side, 8).slice(1)
  // Use [forward, left] in the text, transformed to [right, -forward] on the floor.
  const tokens = samples.map(([x, z]) => [(-z).toFixed(2), (-x).toFixed(2)].join(','))
  const points = tokens.map((token) =>
    token
      .split(',')
      .reverse()
      .map((v) => -Number(v))
  )
  return { tokens, points }
}
export function laneBlockage(free) {
  return [1.92, 0.68].map((width) => ({ width, clearance: free - width, pass: free >= width }))
}
import { wheelbase, axle } from '../engine/kinematics.js'
export { wheelbase, axle }
export function steering(radius) {
  const inner = Math.atan(wheelbase / (radius - axle / 2))
  const outer = Math.atan(wheelbase / (radius + axle / 2))
  return { inner, outer, equivalent: Math.atan(wheelbase / radius) }
}
export function approach(distance, speed = 6) {
  const target = Math.max(0.5, distance - 2)
  const brake = speed ** 2 / (2 * target)
  return { target, brake, seconds: speed / brake }
}
export function rerun(delay) {
  const { brake } = approach(13)
  const at = (t) => travel(Math.min(t, delay), 6) + travel(Math.max(0, t - delay), 6, brake)
  return { at, error: at(5) - 11, remaining: 13 - at(5) }
}
export function parkingScores(history) {
  // Comparable, fabricated costs. A and B are available. C is already occupied.
  const seen = [
    [0, 0],
    [9, 1],
    [1, 9]
  ][history]
  const shares = seen.map((n) => (n + 1) / (seen[0] + seen[1] + 2))
  const base = [0.4, 0.55]
  const scores = shares.map((p, i) => base[i] - 0.35 * p)
  return { shares, scores, seen, base, chosen: scores[0] <= scores[1] ? 0 : 1 }
}
export function clipClock(n) {
  return { firstTime: (n - 1) / 36, interval: 1 / 36, span: n / 36, fullBatch: 8 / 36 }
}
