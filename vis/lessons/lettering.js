import { branch } from './motion.js'

// The page uses metres, forward then left. Three.js uses right then back.
// Go through the characters on the dial, including all the trailing zeroes,
// before returning a point to the road. This keeps both directions reciprocal.
export const forwardLeft = ([x, z]) => [-z || 0, -x || 0]
export function pair([x, z], places) {
  return forwardLeft([x, z])
    .map((v) => {
      const digit = v.toFixed(places)
      return +digit === 0 ? (0).toFixed(places) : digit
    })
    .join(',')
}
export function parsePair(text) {
  const [forward, left] = text.split(',').map(Number)
  return [-left || 0, -forward || 0]
}

export function historySamples(speed) {
  return [-1.5, -1, -0.5].map((t) => {
    const pos = [0, -speed * t]
    return { t, pos, text: pair(pos, 2) }
  })
}

// The nearest pair is the centre of its own square rounding cell.
// The physical pitch is 1, 0.1 or 0.01 m. A half-cell bounds each
// coordinate separately. Keep the sign through the two measurements.
export function residual(map, index) {
  const scale = 10 ** -map.places
  const raw = forwardLeft(map.raw[index])
  const output = forwardLeft(map.points[index])
  const shift = raw.map((v, i) => v - output[i])
  return { scale, raw, output, shift, cell: shift.map((v) => v / scale), distance: Math.hypot(...shift) }
}
// A rigid mount turns the *unmodified* start-to-finish chord towards
// screen right. Keep it fixed when two chronological samples trade places.
export function stripFrame(side) {
  const [x, z] = branch(side, 25.6)
  const yaw = Math.atan2(z, x)
  const co = Math.cos(yaw),
    sn = Math.sin(yaw)
  const length = Math.hypot(x, z)
  const rotate = ([x, z]) => [x * co + z * sn, -x * sn + z * co]
  // The deepest point of the bend has its tangent parallel to the chord.
  // The centre line turns through one radian every six metres after 9 m.
  const tangent = 9 + 6 * side * (yaw + Math.PI / 2)
  const inset = rotate(branch(side, tangent))[1] / 2
  const project = (p, h = 0) => {
    const [u, v] = rotate(p)
    return [u - length / 2, h, v - inset]
  }
  const onRoad = (d, r = 0, h = 0) => {
    const theta = side * Math.min(Math.PI / 2, Math.max(0, (d - 9) / 6))
    const [x, z] = branch(side, d)
    return project([x + r * Math.cos(theta), z + r * Math.sin(theta)], h)
  }
  return { yaw, project, onRoad }
}
