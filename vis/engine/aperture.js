import * as T from '../../assets/vendor/three.js'
import { group, mesh, surface, paint, ring, lines, tau, box, C, shadow } from './geometry.js'

// In this analogy the clear area is the multiplier. NC=0.5 therefore
// leaves a radius of sqrt(0.5), while DAC=0 closes the stop altogether.
export function aperture(parent, at, yaw, factor) {
  const g = group(parent, at)
  g.rotation.y = yaw
  const metal = paint(0xa29c89, 0.946, 0.22)
  const graphite = paint(0x343531, 0.736, 0.32)
  const black = paint(0x0f1010, 0.605, 0.259)
  const stop = 0.531
  const opening = stop * Math.sqrt(factor)
  const accent = factor === 1 ? C.mint : C.hot
  const lathe = (profile, m) => {
    const geom = new T.LatheGeometry(
      profile.map(([r, h]) => new T.Vector2(r, h)),
      86
    )
    mesh(g, geom, m).rotation.x = Math.PI / 2
  }
  lathe(
    [
      [0.732, -0.113],
      [0.746, -0.096],
      [0.746, 0.069],
      [0.739, 0.089],
      [0.714, 0.118],
      [0.57, 0.118],
      [0.533, 0.071],
      [0.533, -0.071],
      [0.553, -0.115],
      [0.732, -0.113]
    ],
    graphite
  )
  lathe(
    [
      [0.736, -0.109],
      [0.753, -0.093],
      [0.753, -0.067],
      [0.746, -0.061]
    ],
    metal
  )
  lathe(
    [
      [0.741, 0.077],
      [0.748, 0.096],
      [0.712, 0.131],
      [0.695, 0.131],
      [0.682, 0.118]
    ],
    metal
  )
  lathe(
    [
      [0.621, 0.119],
      [0.559, 0.133],
      [0.544, 0.112],
      [0.522, 0.072],
      [0.522, -0.048],
      [0.56, -0.091]
    ],
    black
  )
  const marks = []
  for (let i = 0; i < 72; i++) {
    const a = (tau * i) / 72
    const radial = (r) => [r * Math.cos(a), r * Math.sin(a), 0.134]
    marks.push([radial(0.68), radial(i % 6 === 0 ? 0.615 : 0.655)])
  }
  lines(g, marks, C.white, 0.51)
  const blades = 11
  if (factor < 1) {
    for (let i = 0; i < blades; i++) {
      const points = (u, v) => {
        const theta = (tau * (i + u)) / blades - 0.67 * v - 0.16 * Math.sin(Math.PI * v)
        const r = opening + (0.562 - opening) * v
        return [r * Math.cos(theta), r * Math.sin(theta), 0.038 + 0.029 * u + 0.029 * v]
      }
      const blade = paint(i % 2 ? 0x87746c : 0x6d5e55, 0.728, 0.34, { side: T.DoubleSide })
      surface(g, 9, 18, points, blade, true)
    }
  }
  for (const z of [-0.088, 0.145]) {
    ring(g, [0, 0, z], 0.578, 0.021, accent, 0.85).rotation.x = 0
  }
  box(g, [0, -0.993, 0], [0.193, 0.653, 0.137], black, 0.04)
  box(g, [0, -1.319, 0], [0.923, 0.108, 0.628], graphite, 0.048)
  box(g, [0, -1.263, 0], [0.721, 0.016, 0.423], metal, 0.008)
  shadow(g, [0, -1.432, 0], 2.22, 2.17, 0.938)
  return g
}
