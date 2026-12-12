import * as T from '../../assets/vendor/three.js'
import { add, bar, batchMeshes, box, cyl, group, ink, paint, shadow, surface, tau, pipe } from './geometry.js'
import { bikeWheel, crank, crankArm, pedalPose, shin, thigh } from './kinematics.js'

// Model-space x runs from the rear wheel to the front. The same rigid
// pieces are reused in solid views, point-of-view cameras and ghost poses.
const sides = [-1, 1]
const [cx, cy] = crank
const front = [0.533, bikeWheel, 0],
  rear = [-0.533, bikeWheel, 0]
const post = [-0.139, 0.887, 0],
  steer = [0.309, 0.888, 0]
const bottom = [cx, cy, 0]
function finishes() {
  const fabric = (color, rough = 0.73) => paint(color, 0.028, rough, { side: T.DoubleSide })
  const metal = (color, rough = 0.286) => paint(color, 0.72, rough, { side: T.DoubleSide })
  return {
    dark: fabric(0x151716, 0.409),
    rim: metal(0x3a4042, 0.352),
    silver: metal(0xbebeb7),
    tire: fabric(0x141313, 0.845),
    frame: paint(0x287c84, 0.48, 0.257, { side: T.DoubleSide }),
    amber: fabric(0xe88d29, 0.59),
    yoke: fabric(0xbc571b, 0.64),
    bib: fabric(0x1c2630),
    stripe: fabric(0xb7c6bf, 0.32),
    shell: paint(0xe1e0d6, 0.28, 0.216, { side: T.DoubleSide }),
    skin: fabric(0xad714f),
    visor: metal(0x31474e, 0.163),
    white: ink(0xf3ecdf),
    red: ink(0xff4835)
  }
}
function oval(g, p, [x, y, z], m, rz = 0, n = 13) {
  const o = add(g, new T.Mesh(new T.SphereGeometry(1, n, 8), m), p)
  o.scale.set(x, y, z)
  o.rotation.z = rz
  return o
}
// Fabric and moulded parts share a ring profile, with no disconnected
// spheres at the elbows or knees. Ring entries: height, x-radius, z-radius,
// optional x/z shift. Swept arms use the same profile in local coordinates.
function form(g, rows, mat, n = 18, crease = 0) {
  const position = (t, j) => {
    const [y, a, b, x = 0, z = 0] = rows[j]
    const wave = 1 + crease * Math.sin(5 * t + 8 * y) * Math.sin(t * 3 + 7.5 * y)
    return [x + a * wave * Math.cos(t), y, z + b * wave * Math.sin(t)]
  }
  return surface(
    g,
    n,
    rows.length - 1,
    (u, v) => position(u * tau, Math.round(v * (rows.length - 1))),
    mat,
    true
  )
}
function part(g, name, at) {
  const piece = group(g, at)
  piece.name = name
  return piece
}
const torus = (g, p, r, wire, mat, n = 46) => add(g, new T.Mesh(new T.TorusGeometry(r, wire, 7, n), mat), p)
function axle(g, p, r, l, mat, n = 16) {
  const o = cyl(g, p, r, l, mat, n)
  o.rotation.x = Math.PI / 2
  return o
}
function wheel(m) {
  const hub = new T.Group()
  const lathe = (section, material) => {
    const profile = section.map((p) => new T.Vector2(...p))
    const o = add(hub, new T.Mesh(new T.LatheGeometry(profile, 56), material))
    o.rotation.x = Math.PI / 2
  }
  lathe(
    [
      [0.321, -0.016],
      [0.337, -0.019],
      [0.349, -0.014],
      [bikeWheel, -0.005],
      [bikeWheel, 0.005],
      [0.349, 0.014],
      [0.337, 0.019],
      [0.321, 0.016]
    ],
    m.tire
  )
  lathe(
    [
      [0.319, -0.017],
      [0.327, -0.019],
      [0.327, 0.019],
      [0.319, 0.017]
    ],
    m.rim
  )
  lathe(
    [
      [0.322, -0.016],
      [0.306, -0.013],
      [0.29, -0.006],
      [0.288, 0.003],
      [0.298, 0.009],
      [0.318, 0.017]
    ],
    m.dark
  )
  axle(hub, [0, 0, 0], 0.021, 0.079, m.rim)
  axle(hub, [0, 0, 0], 0.012, 0.156, m.silver)
  for (const side of sides) axle(hub, [0, 0, side * 0.032], 0.028, 0.006, m.rim)
  for (let i = 0; i < 20; i++) {
    const a = (tau * i) / 20,
      s = i % 2 ? 1 : -1
    const root = a + Math.PI * 0.2 * (i % 4 < 2 ? 1 : -1)
    bar(
      hub,
      [0.023 * Math.cos(root), 0.023 * Math.sin(root), s * 0.032],
      [0.295 * Math.cos(a), 0.295 * Math.sin(a), 0],
      0.00171,
      m.silver,
      5
    )
  }
  // Disc on the left, cassette and chain on the right.
  add(hub, new T.Mesh(new T.RingGeometry(0.067, 0.079, 36), m.silver), [0, 0, -0.041])
  for (let i = 0; i < 6; i++) {
    const point = (r, t) => [r * Math.cos(t), r * Math.sin(t), -0.041]
    bar(hub, point(0.021, (i * tau) / 6), point(0.071, ((i + 0.3) * tau) / 6), 0.004, m.silver, 5)
  }
  for (const s of sides) {
    const badge = add(hub, new T.Mesh(new T.RingGeometry(0.303, 0.313, 12, 1, 0.056, 0.422), m.stripe), [
      0,
      0,
      s * 0.015
    ])
    badge.rotation.z = (s * Math.PI) / 2
  }
  box(hub, [0.229, 0, 0], [0.014, 0.056, 0.012], m.stripe)
  return batchMeshes(hub, true)
}
function bicycle(g, m) {
  // Slightly dropped top tube, shaped fork, stem, cables and grips.
  bar(g, bottom, post, 0.023, m.frame, 16)
  bar(g, bottom, [0.341, 0.817, 0], 0.035, m.frame, 16)
  bar(g, [-0.116, 0.794, 0], [0.302, 0.886, 0], 0.022, m.frame, 16)
  bar(g, [0.34, 0.8, 0], [0.289, 0.965, 0], 0.031, m.frame, 16)
  for (const s of sides) {
    const drop = [rear[0], rear[1], s * 0.066]
    pipe(g, [drop, [-0.397, 0.342, s * 0.061], [0.003, 0.329, s * 0.034]], 0.014, m.frame, 8, 7)
    bar(g, drop, [-0.101, 0.729, 0], 0.0125, m.frame)
    pipe(
      g,
      [
        [0.337, 0.811, 0.022 * s],
        [0.436, 0.533, 0.044 * s],
        [0.533, bikeWheel, 0.061 * s]
      ],
      0.017,
      m.rim,
      10,
      8
    )
    bar(g, [0.346, 1.067, s * 0.077], [0.385, 1.065, s * 0.183], 0.014, m.rim)
    bar(g, [0.385, 1.065, s * 0.167], [0.385, 1.065, s * 0.278], 0.018, m.dark)
    bar(g, [0.396, 1.073, s * 0.166], [0.431, 1.025, s * 0.258], 0.006, m.rim)
    pipe(
      g,
      [
        [0.39, 1.056, s * 0.153],
        [0.46, 0.947, s * 0.046],
        [0.38, 0.863, -s * 0.036],
        [0.31, 0.89, -s * 0.021]
      ],
      0.0034,
      m.dark,
      14,
      5
    )
    for (const x of [-0.533, 0.533]) axle(g, [x, bikeWheel, 0.068 * s], 0.023, 0.018, m.rim, 10)
  }
  bar(g, steer, [0.272, 1.067, 0], 0.02, m.rim)
  bar(g, [0.272, 1.067, 0], [0.346, 1.067, 0], 0.018, m.rim)
  bar(g, [0.346, 1.067, -0.078], [0.346, 1.067, 0.078], 0.017, m.rim)
  bar(g, post, [-0.164, 0.951, 0], 0.014, m.rim)
  oval(g, [-0.172, 0.948, 0], [0.1, 0.024, 0.078], m.dark)
  oval(g, [-0.075, 0.953, 0], [0.074, 0.016, 0.025], m.dark)
  oval(g, [-0.222, 0.91, 0], [0.028, 0.019, 0.028], m.red)
  oval(g, [0.349, 1.083, 0], [0.039, 0.024, 0.022], m.rim)
  oval(g, [0.383, 1.087, 0], [0.008, 0.016, 0.019], m.white)
  axle(g, bottom, 0.033, 0.146, m.dark)
  for (const s of sides) {
    const at = [cx, cy + s * 0.091, 0.073],
      last = [rear[0], bikeWheel + s * 0.041, 0.073]
    bar(g, at, last, 0.005, m.rim, 7)
    bar(g, [at[0], at[1], 0.076], [last[0], last[1], 0.076], 0.0025, m.silver, 6)
  }
  torus(g, [cx, cy, 0.073], 0.089, 0.006, m.silver)
  torus(g, [cx, cy, 0.073], 0.077, 0.007, m.rim)
  axle(g, [rear[0], bikeWheel, 0.071], 0.042, 0.015, m.rim)
  bar(g, [rear[0], bikeWheel, 0.078], [-0.512, 0.284, 0.078], 0.011, m.rim)
  // A compact bottle aligned with the lower tube.
  const bottle = group(g, [0.033, 0.554, 0])
  bottle.rotation.z = -0.554
  form(
    bottle,
    [
      [0, 0, 0],
      [0.001, 0.031, 0.031],
      [0.129, 0.033, 0.033],
      [0.14, 0.028, 0.028],
      [0.164, 0.032, 0.032],
      [0.176, 0.03, 0.03]
    ],
    m.stripe,
    12
  )
  cyl(bottle, [0, 0.181, 0], 0.031, 0.018, m.rim, 12)
}
// A vented helmet and wraparound glasses. The scarf comes up under the
// visor and the retaining straps pass on either side of the ears.
function head(g, m) {
  const head = group(g, [0.181, 1.584, 0])
  head.rotation.z = -0.098
  form(
    head,
    [
      [-0.126, 0.024, 0.028, 0.043],
      [-0.114, 0.061, 0.05, 0.045],
      [-0.091, 0.083, 0.075, 0.029],
      [-0.067, 0.099, 0.081, 0.01],
      [-0.044, 0.109, 0.091, 0.005],
      [0.002, 0.106, 0.092, 0.004],
      [0.036, 0.106, 0.095, -0.002],
      [0.082, 0.103, 0.089, -0.012],
      [0.127, 0.046, 0.047, -0.018]
    ],
    m.skin
  )
  form(
    head,
    [
      [-0.145, 0.069, 0.054, -0.047],
      [-0.11, 0.085, 0.076, -0.034],
      [-0.061, 0.068, 0.088, -0.053],
      [0.009, 0.086, 0.099, -0.031],
      [0.093, 0.099, 0.098, -0.021]
    ],
    m.dark
  )
  // Gaiter, folded over the chin.
  form(
    head,
    [
      [-0.181, 0.067, 0.074, -0.057],
      [-0.147, 0.074, 0.078, -0.052],
      [-0.118, 0.098, 0.083, 0.007],
      [-0.103, 0.105, 0.08, 0.011],
      [-0.082, 0.109, 0.087, 0.012],
      [-0.064, 0.113, 0.091, 0.009],
      [-0.054, 0.11, 0.092, 0.012],
      [-0.045, 0.104, 0.091, 0.013]
    ],
    m.bib,
    21,
    0.014
  )
  function edge(a) {
    return [0.119 * Math.cos(a) + 0.01, -0.027 - 0.026 * Math.sin(a) ** 2, 0.093 * Math.sin(a)]
  }
  surface(
    head,
    24,
    3,
    (u, v) => {
      const a = (u - 0.5) * 3.24
      const lo = [0.114 * Math.cos(a) + 0.008, -0.078, 0.09 * Math.sin(a)]
      return edge(a).map((d, k) => d + (lo[k] - d) * v)
    },
    m.bib
  )
  pipe(
    head,
    Array.from({ length: 18 }, (_, j) => edge((j / 17 - 0.5) * 3.24)),
    0.0043,
    m.bib,
    20,
    6
  )
  oval(head, [0.112, -0.021, 0], [0.021, 0.027, 0.017], m.skin, 0.08)
  const lens = (a, v) => {
    const side = Math.sin(a)
    return [(0.134 - 0.009 * v) * Math.cos(a), 0.047 - 0.048 * v - 0.012 * Math.abs(side), 0.108 * side]
  }
  surface(head, 24, 5, (u, v) => lens((u - 0.5) * 3.05, v), m.visor)
  pipe(
    head,
    Array.from({ length: 18 }, (_, k) => lens((k / 17 - 0.5) * 3.11, 0)),
    0.006,
    m.dark,
    26,
    7
  )
  for (const s of sides) {
    oval(head, [-0.009, -0.015, s * 0.094], [0.021, 0.033, 0.011], m.skin, -0.14)
    pipe(
      head,
      [
        [-0.115, 0.044, 0.084 * s],
        [-0.052, -0.056, s * 0.086],
        [0.015, -0.12, s * 0.046]
      ],
      0.005,
      m.dark,
      10,
      5
    )
    bar(head, [0.034, 0.044, s * 0.099], [0.041, -0.111, s * 0.06], 0.005, m.dark, 5)
  }
  form(
    head,
    [
      [0.024, 0.114, 0.093, -0.035],
      [0.041, 0.154, 0.115, -0.02],
      [0.067, 0.151, 0.115, -0.019],
      [0.113, 0.129, 0.105, -0.024]
    ],
    m.dark,
    24
  )
  const dome = (u, v, rise = 0) => {
    const a = (u - 0.5) * tau
    const b = (v * Math.PI) / 2
    const t = Math.cos(b)
    return [
      -0.027 + 0.181 * Math.cos(a) * t,
      0.057 + 0.125 * Math.sin(b) + 0.016 * Math.cos(a) * (1 - v) + rise,
      0.121 * Math.sin(a) * t
    ]
  }
  surface(head, 36, 10, dome, m.shell)
  // Recesses follow the helmet crown in x and y.
  for (const s of sides)
    for (const f of [0.31, 0.61, 0.836]) {
      const half = 0.802 * Math.sqrt(1 - f * f)
      surface(
        head,
        13,
        4,
        (u, v) => {
          const w = 2 * u - 1
          const x = half * (w - 0.038)
          const z = s * (f + 0.061 * (v - 0.5) * 2 * Math.sqrt(Math.max(0, 1 - w * w)))
          const h = Math.sqrt(Math.max(0.001, 1 - x * x - z * z))
          return [
            -0.027 + 0.181 * x,
            0.058 + 0.125 * h + 0.016 * Math.cos(Math.atan2(z, x)) * (1 - (Math.asin(h) * 2) / Math.PI),
            0.121 * z
          ]
        },
        m.dark
      )
    }
  oval(head, [0.108, 0.078, 0], [0.068, 0.007, 0.081], m.dark, 0.01)
  oval(head, [-0.193, 0.049, 0], [0.017, 0.011, 0.039], m.red)
}
function jacket(owner, m) {
  const g = group(owner, [-0.148, 1.023, 0])
  g.rotation.z = -0.55
  g.scale.y = 1.105
  // Seam lines are attached to individual cross-sections of the jacket.
  const torso = [
    [-0.039, 0.084, 0.142, 0.024],
    [-0.012, 0.112, 0.161, 0.014],
    [0.005, 0.117, 0.169, 0.008],
    [0.029, 0.125, 0.182, 0.007],
    [0.051, 0.115, 0.174, 0.004],
    [0.082, 0.12, 0.176, -0.004],
    [0.098, 0.122, 0.169, -0.005],
    [0.12, 0.119, 0.169, -0.006],
    [0.168, 0.118, 0.161, -0.005],
    [0.236, 0.121, 0.17],
    [0.292, 0.133, 0.18, 0.009],
    [0.334, 0.131, 0.181, 0.014],
    [0.372, 0.115, 0.19, 0.009],
    [0.402, 0.094, 0.177],
    [0.426, 0.083, 0.108],
    [0.445, 0.071, 0.075]
  ]
  form(g, torso, m.amber, 30, 0.02)
  // The jacket is tucked under the waistband, not draped across the moving thighs.
  form(
    owner,
    [
      [0.947, 0.114, 0.142, -0.144],
      [0.997, 0.144, 0.176, -0.139],
      [1.041, 0.137, 0.177, -0.124],
      [1.061, 0.13, 0.17, -0.112],
      [1.064, 0.112, 0.157, -0.109]
    ],
    m.bib,
    22
  )
  form(
    owner,
    [
      [1.042, 0.139, 0.178, -0.124],
      [1.058, 0.134, 0.175, -0.113]
    ],
    m.dark,
    26
  )
  form(
    g,
    [
      [0.415, 0.094, 0.103],
      [0.447, 0.096, 0.095],
      [0.481, 0.093, 0.094],
      [0.49, 0.079, 0.08]
    ],
    m.amber,
    18,
    0.014
  )
  pipe(
    g,
    torso.map(([y, a, , x = 0]) => [a + x + 0.001, y, 0]),
    0.0045,
    m.yoke,
    25,
    5
  )
  pipe(
    g,
    [
      [-0.115, 0.034, 0],
      [-0.121, 0.178, 0],
      [-0.12, 0.39, 0]
    ],
    0.006,
    m.stripe,
    10,
    5
  )
  for (const s of sides) {
    pipe(
      g,
      torso.slice(5, 13).map(([y, a, , x = 0]) => [a * 0.57 + x, y, s * 0.142]),
      0.003,
      m.yoke,
      20,
      5
    )
    // Strap around each shoulder.
    const strap = [
      [-0.16, 0.151, s * 0.091],
      [-0.136, 0.344, s * 0.104],
      [-0.073, 0.411, s * 0.09],
      [-0.026, 0.439, s * 0.089],
      [0.065, 0.417, s * 0.103],
      [0.115, 0.359, s * 0.097],
      [0.137, 0.297, s * 0.081],
      [0.124, 0.246, s * 0.089],
      [0.103, 0.183, s * 0.122],
      [0.056, 0.144, s * 0.165],
      [-0.034, 0.122, s * 0.179],
      [-0.141, 0.097, s * 0.151]
    ]
    const curve = new T.CatmullRomCurve3(strap.map((p) => new T.Vector3(...p)))
    surface(
      g,
      28,
      3,
      (u, v) => {
        const p = curve.getPoint(u)
        p.z += s * (v - 0.5) * 0.044
        p.x += 0.004 * Math.sin(Math.PI * v)
        return p.toArray()
      },
      m.bib
    )
    pipe(
      g,
      strap.map(([x, y, z]) => [x, y, z + 0.016 * s]),
      0.004,
      m.dark,
      28,
      5
    )
    bar(g, [0.104, 0.186, s * 0.122], [0.122, 0.218, s * 0.099], 0.014, m.dark)
    bar(g, [0.137, 0.313, s * 0.081], [0.13, 0.337, s * 0.091], 0.006, m.stripe)
  }
  const sack = group(g, [-0.167, 0.047, 0])
  sack.rotation.z = 0.033
  form(
    sack,
    [
      [0, 0.039, 0.071],
      [0.014, 0.073, 0.117],
      [0.055, 0.08, 0.13],
      [0.189, 0.071, 0.136, 0.004],
      [0.312, 0.056, 0.119, 0.017],
      [0.371, 0.033, 0.099, 0.023],
      [0.389, 0.005, 0.066, 0.037]
    ],
    m.bib,
    28
  )
  form(
    sack,
    [
      [0.262, 0.068, 0.131, 0.009],
      [0.29, 0.063, 0.13, 0.01],
      [0.344, 0.055, 0.117, 0.016],
      [0.375, 0.037, 0.108, 0.025],
      [0.39, 0.01, 0.081, 0.028],
      [0.391, 0.001, 0.01, 0.035]
    ],
    m.dark,
    22
  )
  form(
    sack,
    [
      [0.063, 0.082, 0.131],
      [0.076, 0.081, 0.132]
    ],
    m.stripe,
    22
  )
  for (const s of sides) {
    pipe(
      sack,
      [
        [-0.054, 0.056, s * 0.104],
        [-0.052, 0.217, s * 0.102],
        [-0.037, 0.287, s * 0.103],
        [-0.004, 0.353, s * 0.117]
      ],
      0.004,
      m.rim,
      14,
      6
    )
    bar(sack, [-0.036, 0.286, 0.107 * s], [-0.044, 0.253, 0.114 * s], 0.006, m.stripe)
  }
  bar(owner, [0.081, 1.388, 0], [0.162, 1.555, 0], 0.068, m.bib, 14)
  for (const s of sides) {
    // A continuous sleeve with cross-sections normal to the centreline.
    // Leave a long radius on the outside of the elbow and pinch the inner fold.
    const knots = [
      [0.022, 1.448, 0.158, 0.002],
      [0.027, 1.441, 0.162, 0.038],
      [0.034, 1.422, 0.17, 0.061],
      [0.041, 1.396, 0.174, 0.074],
      [0.048, 1.359, 0.18, 0.078],
      [0.06, 1.321, 0.193, 0.074],
      [0.065, 1.301, 0.201, 0.072],
      [0.074, 1.276, 0.208, 0.069],
      [0.082, 1.234, 0.218, 0.062],
      [0.084, 1.216, 0.222, 0.065],
      [0.088, 1.185, 0.226, 0.058],
      [0.091, 1.16, 0.231, 0.064],
      [0.094, 1.135, 0.234, 0.056],
      [0.102, 1.11, 0.238, 0.061],
      [0.116, 1.096, 0.24, 0.059],
      [0.137, 1.086, 0.243, 0.057],
      [0.16, 1.083, 0.243, 0.059],
      [0.179, 1.084, 0.24, 0.057],
      [0.203, 1.086, 0.237, 0.054],
      [0.238, 1.091, 0.231, 0.05],
      [0.25, 1.092, 0.229, 0.051],
      [0.265, 1.093, 0.228, 0.046],
      [0.292, 1.094, 0.224, 0.044],
      [0.312, 1.094, 0.222, 0.045],
      [0.323, 1.094, 0.222, 0.037],
      [0.342, 1.093, 0.222, 0.036],
      [0.349, 1.09, 0.222, 0.034]
    ]
    const path = knots.map(([x, y, z]) => new T.Vector3(x, y, s * z))
    const data = path.map((c, i) => {
      const d = path[Math.min(i + 1, knots.length - 1)]
        .clone()
        .sub(path[Math.max(0, i - 1)])
        .normalize()
      const a = new T.Vector3(-d.y, d.x, 0).normalize()
      const b = d.clone().cross(a).normalize()
      return [c, a, b]
    })
    const fabric = (angle, i, pad = 0) => {
      const [c, a, b] = data[i]
      const t = angle * tau
      const ridge = 0.026 * Math.sin(5 * t + 1.2 * i) + 0.013 * Math.sin(9 * t + 0.67 * i)
      const r = knots[i][3] * (1 + ridge) + pad
      const fold = Math.cos(t) > 0 ? 1 - 0.614 * Math.exp(-0.285 * (i - 14) ** 2) : 1
      return c
        .clone()
        .addScaledVector(a, Math.cos(t) * r * fold)
        .addScaledVector(b, Math.sin(t) * r * 0.964)
        .toArray()
    }
    surface(owner, 20, 25, (u, v) => fabric(u, Math.round(v * 25)), m.amber)
    surface(owner, 20, 2, (u, v) => fabric(u, Math.round(v * 2) + 24, 0.001), m.bib)
    surface(owner, 20, 2, (u, v) => fabric(u, Math.round(v * 2) + 5, 0.0015), m.yoke)
    const trim = [5, 6].map((i) => Array.from({ length: 21 }, (_, j) => fabric(j / 20, i, 0.0025)))
    surface(
      owner,
      20,
      1,
      (u, v) => {
        const i = Math.round(u * 20)
        return trim[0][i].map((x, k) => x + (trim[1][i][k] - x) * (0.6 + v * 0.32))
      },
      m.stripe
    )
    oval(owner, [0.373, 1.079, s * 0.222], [0.056, 0.036, 0.04], m.dark, -0.38)
    oval(owner, [0.395, 1.059, s * 0.221], [0.033, 0.026, 0.043], m.rim, -0.16)
    oval(owner, [0.363, 1.062, s * 0.192], [0.032, 0.015, 0.02], m.dark, -0.71)
  }
  head(owner, m)
}
function legs(owner, m) {
  oval(owner, [-0.153, 1.013, 0], [0.121, 0.108, 0.177], m.bib)
  const leg = part(owner, 'leg')
  const top = part(leg, 'thigh'),
    calf = part(leg, 'shin'),
    arm = part(leg, 'crank'),
    foot = part(leg, 'shoe')
  form(
    top,
    [
      [-0.061, 0.005, 0.021],
      [-0.046, 0.042, 0.047],
      [-0.013, 0.065, 0.058],
      [0.011, 0.073, 0.066],
      [0.073, 0.066, 0.058],
      [0.139, 0.074, 0.066, 0.004],
      [0.232, 0.089, 0.073, 0.007],
      [0.351, 0.098, 0.086, 0.003],
      [thigh, 0.095, 0.086, -0.008],
      [0.493, 0.07, 0.069],
      [0.514, 0.012, 0.028]
    ],
    m.bib,
    17,
    0.032
  )
  form(
    calf,
    [
      [0, 0.036, 0.034],
      [0.048, 0.039, 0.036],
      [0.128, 0.044, 0.04, -0.004],
      [0.225, 0.061, 0.051, -0.015],
      [0.28, 0.064, 0.057, -0.011],
      [0.32, 0.055, 0.052, -0.003],
      [0.365, 0.054, 0.051],
      [shin, 0.056, 0.055]
    ],
    m.bib,
    17
  )
  form(
    calf,
    [
      [0.04, 0.039, 0.037],
      [0.055, 0.041, 0.038]
    ],
    m.stripe,
    16
  )
  bar(arm, [0, 0, 0], [0, crankArm, 0], 0.014, m.rim)
  axle(arm, [0, 0, 0], 0.024, 0.045, m.dark)
  box(foot, [0, 0, 0], [0.091, 0.018, 0.101], m.dark)
  axle(foot, [0, 0, 0], 0.012, 0.074, m.rim)
  const shoe = group(foot, [-0.03, 0, 0])
  form(
    shoe,
    [
      [0.008, 0.119, 0.04],
      [0.014, 0.126, 0.05],
      [0.025, 0.13, 0.051],
      [0.033, 0.129, 0.051]
    ],
    m.stripe
  )
  form(
    shoe,
    [
      [0.026, 0.126, 0.05],
      [0.042, 0.126, 0.051],
      [0.059, 0.116, 0.05, -0.012],
      [0.069, 0.088, 0.046, -0.042],
      [0.095, 0.065, 0.04, -0.062],
      [0.103, 0.044, 0.036, -0.056],
      [0.104, 0.004, 0.004, -0.054]
    ],
    m.shell
  )
  for (let k = 0; k < 3; k++) {
    const x = -0.03 + 0.02 * k
    const y = 0.083 - 0.006 * k
    pipe(
      shoe,
      [
        [x, y - 0.025, -0.046],
        [x, y, 0],
        [x, y - 0.025, 0.046]
      ],
      0.004,
      m.rim,
      6,
      5
    )
  }
  // The chainring is on the +z (right) side only.
  const left = leg.clone()
  left.name = 'left'
  left.scale.z = -1
  for (let i = 0; i < 5; i++) {
    const a = (tau * i) / 5
    bar(arm, [0, 0, -0.026], [0.084 * Math.cos(a), 0.084 * Math.sin(a), -0.026], 0.009, m.rim, 5)
  }
  for (const p of [...leg.children, ...left.children]) batchMeshes(p, true)
  leg.name = 'right'
  owner.add(left)
}
let template
function build() {
  const owner = new T.Group(),
    fixed = group(owner)
  const m = finishes()
  bicycle(fixed, m)
  jacket(fixed, m)
  legs(owner, m)
  batchMeshes(fixed, true)
  const wheelset = wheel(m)
  for (const p of [front, rear]) {
    const w = add(owner, wheelset.clone(), p)
    w.name = 'bicycle-wheel'
  }
  owner.traverse((o) => {
    o.userData.cached = true
    if (o.isMesh) o.castShadow = true
  })
  return owner
}
function link(piece, from, to, z) {
  piece.position.set(from[0], from[1], z)
  piece.rotation.z = -Math.atan2(to[0] - from[0], to[1] - from[1])
}
export function cyclist(g, pos) {
  template ??= build()
  const bike = group(g, pos)
  const frame = add(bike, template.clone())
  const wheels = frame.children.filter((o) => o.name === 'bicycle-wheel')
  const cranks = sides.map((side) => {
    const leg = bike.getObjectByName(side === 1 ? 'right' : 'left')
    const [top, calf, arm, foot] = leg.children
    return (p) => {
      const z = Math.abs(p.pedal[2])
      link(top, p.knee, p.hip, z)
      link(calf, p.ankle, p.knee, z)
      link(arm, bottom, p.pedal, 0.101)
      foot.position.set(p.pedal[0], p.pedal[1], z)
      foot.rotation.z = p.pitch
    }
  })
  bike.travel = (distance) => {
    // A small counter-lean over the two tyre patches follows the downstroke.
    const right = pedalPose(distance, 1)
    frame.rotation.x = 0.019 * Math.sin(right.phase)
    for (const w of wheels) w.rotation.z = -distance / bikeWheel
    cranks[0](pedalPose(distance, -1))
    cranks[1](right)
  }
  bike.travel(0)
  shadow(bike, [0, 0.03, 0], 2.24, 0.66)
  for (const p of [front, rear]) shadow(bike, [p[0], 0.031, 0], 0.341, 0.158, 0.83)
  return bike
}
