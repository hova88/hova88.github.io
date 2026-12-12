// Recessed turbine wheels. Surface sections pass through the tyre, rolled
// aluminium lip, brake rotor and hub, measured from the centre of the axle.
import * as T from '../../assets/vendor/three.js'
import { clamp, group, lerp, mesh, surface, tau } from './geometry.js'
import { tireRadius } from './kinematics.js'

export function turbine(m) {
  const hub = new T.Group()
  const point = (a, r, x) => [x, r * Math.sin(a), r * Math.cos(a)]
  const spin = (mat, curve, n = 64) => {
    const path = curve.map((p) => new T.Vector2(...p))
    const o = mesh(hub, new T.LatheGeometry(path, n), mat)
    o.rotation.z = -Math.PI / 2
  }
  const ring = (mat, r, d, x, depth = 0, n = 72) => {
    spin(
      mat,
      [
        [r - d, x - depth],
        [r - d * 0.9, x],
        [r - 0.001, x],
        [r, x - 0.001],
        [r, x - depth]
      ],
      n
    )
  }
  const tyre = [
    [0.254, -0.124],
    [0.297, -0.131],
    [0.32, -0.127],
    [0.341, -0.112],
    [0.346, -0.1]
  ]
  for (let i = -2; i <= 2; i++) {
    const x = i * 0.038
    tyre.push([tireRadius - 0.003, x - 0.008], [0.345, x - 0.006], [0.345, x], [tireRadius, x + 0.002])
  }
  spin(
    m.rubber,
    [
      ...tyre,
      [0.351, 0.094],
      [0.347, 0.109],
      [0.338, 0.122],
      [0.322, 0.129],
      [0.306, 0.132],
      [0.284, 0.13],
      [0.278, 0.126],
      [0.266, 0.125],
      [0.262, 0.121],
      [0.257, 0.11]
    ],
    80
  )
  ring(m.well, 0.322, 0.003, 0.131)
  ring(m.rubber, 0.303, 0.002, 0.133)
  ring(m.well, 0.282, 0.005, 0.13)
  ring(m.well, 0.267, 0.267, 0.04, 0)
  ring(m.rim, 0.27, 0.016, 0.131, 0.108)
  ring(m.alloy, 0.269, 0.003, 0.134, 0.007)
  ring(m.alloy, 0.256, 0.003, 0.135, 0.003)
  ring(m.disc, 0.208, 0.119, 0.061, 0.019)
  ring(m.well, 0.18, 0.005, 0.062)
  ring(m.rim, 0.101, 0.101, 0.091, 0.046)
  const caliper = group(hub)
  surface(caliper, 9, 2, (u, v) => point(2.55 + 0.8 * u, 0.143 + v * 0.067, 0.07 + v * 0.009), m.caliper)
  for (let i = 0; i < 5; i++) {
    const turn = (i * tau) / 5
    const blade = (u, v, x = 0) => {
      const r = 0.063 + 0.194 * u
      const lean = 0.238 * u * u - 0.085 * (1 - u) * (1 - u)
      const angle = turn + lean + (0.78 + 0.22 * u) * (v - 0.58)
      const depth = 0.095 + 0.039 * Math.sin(1.46 * u) + 0.009 * v + 0.0064 * Math.sin(Math.PI * v) + x
      return point(angle, r, depth)
    }
    // Rolled blade edges and cut diamond surfaces.
    surface(hub, 10, 5, (u, v) => blade(u, v), m.rim)
    surface(hub, 12, 3, (u, v) => blade(u, v * (0.105 + 0.19 * u), 0.002), m.alloy)
    surface(hub, 11, 2, (u, v) => blade(u, 0.932 + 0.067 * v, 0.002), m.alloy)
    surface(hub, 13, 2, (u, v) => blade(u, 0, -v * 0.027), m.lower)
    surface(hub, 10, 2, (u, v) => blade(u, 1, -v * 0.031), m.lower)
    for (let j = 1; j <= 6; j++) {
      const v0 = 0.27 + 0.074 * j
      surface(hub, 5, 1, (u, v) => blade(0.46 + u * 0.54, v0 + v * 0.018, 0.001), m.seal)
    }
    const nut = new T.CylinderGeometry(0.007, 0.007, 0.012, 6)
    const obj = mesh(hub, nut, m.well, point(turn, 0.052, 0.115))
    obj.rotation.z = Math.PI / 2
  }
  ring(m.rim, 0.078, 0.078, 0.118, 0.048)
  ring(m.alloy, 0.072, 0.002, 0.119, 0.004)
  ring(m.alloy, 0.035, 0.034, 0.123, 0.009)
  ring(m.seal, 0.029, 0.029, 0.125, 0.003)
  // Edge of the tread, only a couple of pixels in the standard wide shot.
  for (let j = 0; j < 68; j++) {
    surface(
      hub,
      2,
      1,
      (u, v) => {
        const p = lerp(0.079, 0.125, u)
        return point((tau * (j + u * 0.37 + v * 0.219)) / 68, tireRadius - 0.016 * clamp((p - 0.1) * 40), p)
      },
      m.well
    )
  }
  return hub
}
