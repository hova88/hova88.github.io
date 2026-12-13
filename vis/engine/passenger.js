// Passenger at the stand. Local forward is -Z and the floor is at zero.
// The coat has a separate hem, seams and revers. Its folds continue from
// the belted waist into the skirt, independent of the stance of the legs.
import { Group } from '../../assets/vendor/three.js'
import { bar, box, cyl, group, paint, pipe, sphere, surface, batchMeshes, shadow, tau } from './geometry.js'

let pattern
function traveller() {
  const g = new Group()
  const cloth = (color) => paint(color, 0.014, 0.799, { side: 2 })
  const camel = cloth(0x956641),
    flannel = cloth(0x69452c),
    light = cloth(0xb17b4b)
  const knit = cloth(0x232021),
    wool = cloth(0x343132)
  const felt = cloth(0x39261a)
  const skin = paint(0x976147, 0.016, 0.69),
    hair = paint(0x17120e, 0.106, 0.42)
  const calf = paint(0x22150e, 0.074, 0.326),
    black = paint(0x100e0e, 0.098, 0.58)
  const brass = paint(0xa58454, 0.728, 0.259),
    alloy = paint(0x908a7e, 0.68, 0.384)
  const navy = paint(0x20282a, 0.59, 0.392),
    lens = paint(0x161514, 0.353, 0.135)
  const oval = (c, p, d, mat) => {
    const o = sphere(c, p, 1, mat)
    o.scale.set(...d)
    return o
  }
  // Ring coordinates y, x, z, width radius and depth radius.
  const loft = (part, rows, material, pleat = 0, steps = 28) => {
    const fn = (u, v) => {
      const i = Math.round(u * (rows.length - 1))
      const [y, x, z, a, b] = rows[i]
      const angle = v * tau
      const fold =
        1 +
        pleat *
          (0.29 * Math.cos(angle * 5 - u * 2) +
            0.55 * Math.sin(angle * 8 + u * 0.7) +
            0.36 * Math.sin(angle * 11))
      return [x + a * fold * Math.sin(angle), y, z - b * fold * Math.cos(angle)]
    }
    surface(part, rows.length - 1, steps, fn, material)
    return (i, angle) => fn(i / (rows.length - 1), angle / tau)
  }
  const coat = [
    [0.557, -0.038, 0.018, 0.229, 0.177],
    [0.558, -0.038, 0.018, 0.246, 0.195],
    [0.697, -0.031, 0.026, 0.227, 0.169],
    [0.863, -0.02, 0.034, 0.187, 0.147],
    [0.918, -0.021, 0.017, 0.178, 0.143],
    [1.029, -0.018, 0.003, 0.156, 0.119],
    [1.087, -0.014, -0.002, 0.139, 0.109],
    [1.16, -0.009, -0.014, 0.151, 0.126],
    [1.305, 0, -0.022, 0.172, 0.141],
    [1.373, 0, -0.019, 0.186, 0.127],
    [1.414, 0, -0.015, 0.187, 0.104],
    [1.443, 0, -0.012, 0.143, 0.088],
    [1.463, 0, -0.014, 0.081, 0.063]
  ]
  const edge = loft(g, coat, camel, 0.055, 56)
  for (const x of [-0.048, -0.015])
    pipe(
      g,
      Array.from({ length: 8 }, (_, i) => edge(i, x)),
      0.0021,
      flannel,
      18,
      5
    )
  loft(
    g,
    [
      [1.048, -0.019, 0.003, 0.163, 0.126],
      [1.096, -0.014, 0.001, 0.155, 0.119]
    ],
    flannel
  )
  box(g, [-0.028, 1.072, -0.126], [0.081, 0.051, 0.008], brass, 0.004)
  box(g, [-0.028, 1.072, -0.131], [0.072, 0.042, 0.006], flannel, 0.003)
  for (let y = 0.685; y < 1.38; y += 0.133) {
    const row = coat.reduce((k, [v], j) => (Math.abs(v - y) < Math.abs(coat[k][0] - y) ? j : k), 0)
    oval(g, edge(row, 0.173), [0.012, 0.012, 0.007], calf)
  }
  for (const side of [-1, 1]) {
    const s = side,
      shift = s > 0 ? 0.048 : -0.063
    const hip = 0.104 * s - 0.016
    const x = 0.104 * s - 0.048
    const trouser = loft(
      g,
      [
        [0.101, x, shift, 0.078, 0.076],
        [0.113, x, shift, 0.08, 0.081],
        [0.219, x * 0.958, shift + 0.008, 0.065, 0.072],
        [0.368, 0.095 * s - 0.045, 0.016 + shift * 0.847, 0.071, 0.073],
        [0.457, 0.102 * s - 0.037, shift * 0.713 - 0.033, 0.075, 0.083],
        [0.492, 0.102 * s - 0.039, shift * 0.705 - 0.029, 0.072, 0.086],
        [0.569, 0.101 * s - 0.033, shift * 0.628 - 0.01, 0.081, 0.09],
        [0.831, hip, 0.032, 0.082, 0.094]
      ],
      wool,
      0.054
    )
    pipe(
      g,
      Array.from({ length: 7 }, (_, i) => trouser(i, 0)),
      0.0017,
      knit,
      13,
      5
    )
    const shoe = group(g, [x, 0, shift])
    shoe.rotation.y = -s * 0.174
    oval(shoe, [0, 0.029, -0.087], [0.061, 0.028, 0.149], black)
    oval(shoe, [0, 0.049, -0.082], [0.058, 0.042, 0.145], calf)
    oval(shoe, [0, 0.081, -0.023], [0.058, 0.071, 0.086], calf)
    box(shoe, [0, 0.026, 0.021], [0.091, 0.052, 0.068], black, 0.01)
    box(shoe, [0, 0.089, -0.101], [0.091, 0.013, 0.018], brass, 0.006)
    const ux = s > 0 ? 0.296 : -0.173
    const elbow = s > 0 ? 0.253 : -0.219,
      z0 = s > 0 ? 0.017 : 0.061
    const wz = s > 0 ? -0.115 : -0.069
    const wrist = s > 0 ? 0.959 : 0.998
    const sleeve = loft(
      g,
      [
        [wrist, ux, wz, 0.046, 0.046],
        [wrist + 0.003, ux, wz, 0.062, 0.064],
        [wrist + 0.034, ux, wz + 0.014, 0.062, 0.062],
        [1.124, elbow + 0.013 * s, z0 - 0.039, 0.061, 0.056],
        [1.166, elbow, z0, 0.068, 0.063],
        [1.187, elbow - 0.002 * s, z0 + 0.006, 0.065, 0.069],
        [1.209, elbow - 0.006 * s, z0 - 0.006, 0.073, 0.066],
        [1.361, 0.194 * s, -0.013, 0.072, 0.069],
        [1.407, 0.174 * s, -0.019, 0.059, 0.063],
        [1.431, 0.151 * s, -0.015, 0.038, 0.053],
        [1.434, 0.141 * s, -0.017, 0.009, 0.014]
      ],
      camel,
      0.042
    )
    pipe(
      g,
      Array.from({ length: 9 }, (_, i) => sleeve(i, s * 1.571)),
      0.0027,
      flannel,
      21,
      5
    )
    if (s > 0) {
      oval(g, [ux, wrist - 0.025, wz - 0.02], [0.031, 0.056, 0.04], calf)
      oval(g, [ux - 0.019 * s, wrist - 0.03, wz - 0.054], [0.018, 0.031, 0.026], calf)
    } else {
      // Left hand tucked into the side pocket.
      oval(g, [ux + 0.014, wrist - 0.021, wz - 0.012], [0.032, 0.045, 0.033], calf)
      pipe(
        g,
        [
          [-0.199, 0.856, -0.005],
          [-0.189, 0.911, -0.057],
          [-0.152, 0.979, -0.093]
        ],
        0.009,
        light
      )
    }
    // Lapel points and the raised collar share the shoulder line.
    surface(
      g,
      14,
      2,
      (u, v) => [
        s * (0.019 + 0.088 * u + v * (0.051 + 0.026 * u)) - 0.015 + 0.016 * u,
        1.092 + u * 0.335,
        -0.129 - 0.05 * Math.sin(u * 2.779) + 0.031 * v * u + 0.044 * u ** 8
      ],
      s === 1 ? light : flannel
    )
  }

  // A slightly turned head, turned-up collar and a low felt brim.
  bar(g, [0, 1.353, -0.019], [0.006, 1.558, -0.049], 0.064, skin)
  cyl(g, [0, 1.441, -0.029], 0.085, 0.13, knit, 32, 0.103)
  const h = group(g, [0.003, 1.612, -0.047])
  h.rotation.y = 0.187
  h.rotation.x = -0.063
  loft(
    h,
    [
      [-0.111, 0, -0.046, 0.034, 0.033],
      [-0.098, 0, -0.034, 0.055, 0.056],
      [-0.079, 0, -0.014, 0.066, 0.079],
      [-0.031, 0, 0.002, 0.082, 0.101],
      [0.012, 0, 0, 0.084, 0.105],
      [0.064, 0, 0.014, 0.08, 0.103],
      [0.095, 0, 0.025, 0.065, 0.073]
    ],
    skin
  )
  oval(h, [0, -0.034, -0.104], [0.014, 0.024, 0.019], skin)
  oval(h, [0, 0.036, 0.056], [0.092, 0.086, 0.092], hair)
  for (const s of [-1, 1]) {
    oval(h, [0.073 * s, -0.031, 0.041], [0.029, 0.104, 0.074], hair)
    oval(h, [0.078 * s, -0.031, -0.027], [0.016, 0.028, 0.014], skin)
    oval(h, [0.08 * s, -0.064, -0.027], [0.007, 0.01, 0.008], brass)
    const shade = oval(h, [0.045 * s, -0.007, -0.091], [0.046, 0.027, 0.013], lens)
    shade.rotation.y = -s * 0.45
    pipe(
      h,
      [
        [0, 0.002, -0.109],
        [s * 0.056, 0.007, -0.098],
        [s * 0.089, 0.005, -0.075],
        [s * 0.091, -0.003, 0.023]
      ],
      0.0041,
      brass,
      15
    )
  }
  loft(
    h,
    [
      [0.034, 0, 0.007, 0.166, 0.165],
      [0.041, 0, 0.007, 0.169, 0.167],
      [0.049, 0, 0.009, 0.103, 0.116],
      [0.107, 0, 0.018, 0.094, 0.11],
      [0.123, 0, 0.019, 0.087, 0.105],
      [0.122, 0, 0.013, 0.071, 0.084],
      [0.111, 0, 0.017, 0.036, 0.061],
      [0.117, 0, 0.017, 0, 0]
    ],
    felt,
    0.021,
    48
  )
  loft(
    h,
    [
      [0.051, 0, 0.009, 0.105, 0.119],
      [0.074, 0, 0.015, 0.103, 0.117]
    ],
    calf
  )
  const casework = group(g, [0.345, 0, -0.12])
  box(casework, [0, 0.353, 0], [0.215, 0.562, 0.379], navy, 0.036)
  box(casework, [0, 0.353, 0], [0.222, 0.02, 0.384], black, 0.008)
  box(casework, [0, 0.628, 0], [0.14, 0.024, 0.264], navy, 0.01)
  for (let i = -6; i <= 6; i++) {
    for (const s of [-1, 1]) {
      box(casework, [s * 0.108, 0.353, 0.024 * i], [0.0075, 0.461, 0.011], alloy, 0.003)
      if (Math.abs(i) < 4) box(casework, [0.021 * i, 0.353, s * 0.19], [0.009, 0.47, 0.008], navy, 0.003)
    }
  }
  for (const side of [-1, 1]) {
    cyl(casework, [-0.04, 0.769, side * 0.073], 0.009, 0.349, alloy, 12)
    for (const tx of [-1, 1]) {
      const p = [tx * 0.071, 0.033, side * 0.145]
      cyl(casework, p, 0.032, 0.028, black, 12).rotation.z = Math.PI / 2
      box(casework, [p[0], 0.062, p[2]], [0.028, 0.068, 0.023], brass)
      for (const top of [0.113, 0.592]) {
        box(casework, [tx * 0.086, top, side * 0.162], [0.046, 0.039, 0.06], brass, 0.011)
      }
    }
  }
  box(casework, [-0.04, 0.933, 0], [0.034, 0.03, 0.172], black, 0.014)
  batchMeshes(g)
  for (const o of g.children) {
    o.castShadow = true
    o.userData.cached = true
  }
  return g
}

export function passenger(g, at, yaw) {
  pattern ??= traveller()
  const p = group(g, at)
  p.rotation.y = yaw
  p.add(pattern.clone())
  shadow(p, [-0.046, 0.009, -0.053], 0.853, 0.862, 0.854)
  shadow(p, [0.347, 0.006, -0.12], 0.521, 0.727, 0.875)
  return p
}
