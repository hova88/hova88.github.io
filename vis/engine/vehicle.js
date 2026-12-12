// Original electric fastback. Cross sections are lofted along the wheelbase.
// Cabin, side glazing, wheel openings, seams and lamp paths use the same profiles.
import * as T from '../../assets/vendor/three.js'
import {
  add,
  bar,
  batchMeshes,
  box,
  C,
  clamp,
  cyl,
  ease,
  group,
  ink,
  lerp,
  mesh,
  paint,
  pipe,
  shadow,
  sphere,
  surface,
  tau
} from './geometry.js'

import { axle, wheelbase, tireRadius, wheelPose } from './kinematics.js'
const far = -2.35,
  rear = 2.35,
  axles = [-wheelbase / 2, wheelbase / 2]
const shape = [
  // z     half-width   belt   hood/crown
  [-2.35, 0.67, 0.682, 0.723],
  [-2.27, 0.8, 0.732, 0.781],
  [-2.1, 0.89, 0.795, 0.826],
  [-1.83, 0.945, 0.864, 0.875],
  [-1.46, 0.959, 0.904, 0.959],
  [-1.27, 0.951, 0.912, 1.015],
  [-1.0, 0.94, 0.935, 1.171],
  [-0.63, 0.93, 0.956, 1.383],
  [-0.31, 0.93, 0.972, 1.506],
  [0.08, 0.935, 0.991, 1.564],
  [0.52, 0.944, 1.016, 1.556],
  [0.92, 0.957, 1.051, 1.494],
  [1.34, 0.975, 1.097, 1.379],
  [1.63, 0.974, 1.127, 1.269],
  [1.89, 0.96, 1.125, 1.178],
  [2.13, 0.924, 1.079, 1.144],
  [2.3, 0.862, 1.012, 1.099],
  [2.35, 0.769, 0.936, 1.003]
]
function profile(z, col) {
  const i = Math.max(
    0,
    shape.findLastIndex((row) => row[0] <= z)
  )
  const a = shape[i],
    b = shape[i + 1]
  if (!b) return a[col]
  const before = shape[i - 1] || a,
    after = shape[i + 2] || b
  const d = b[0] - a[0],
    t = clamp((z - a[0]) / d)
  const m0 = (d * (b[col] - before[col])) / (b[0] - before[0]),
    m1 = (d * (after[col] - a[col])) / (after[0] - a[0])
  return lerp(a[col], b[col], ease(t)) + t * (1 - t) * ((1 - t) * m0 - t * m1)
}
const half = (z) => profile(z, 1),
  belt = (z) => profile(z, 2),
  crown = (z) => profile(z, 3)
const edge = (z) => Math.abs(Math.abs(z) - 1.425)
function base(z) {
  const d = edge(z)
  if (d < 0.401) return 0.352 + Math.sqrt(0.401 ** 2 - d * d)
  return Math.max(0.177 + 0.097 * ease((Math.abs(z) - 1.82) / 0.53), 0.352 - 4.4 * (d - 0.401))
}
function flank(s, z, y, extra = 0) {
  const h = clamp((y - 0.18) / (belt(z) - 0.18))
  const bulge = 0.028 * Math.exp(-(((h - 0.7) * 6) ** 2)) + 0.019 * Math.exp(-(((h - 0.09) * 12) ** 2))
  const waist = 0.016 * Math.exp(-(((h - 0.39) * 4) ** 2)) * (1 - ease(Math.abs(z)))
  return [s * (half(z) - 0.028 * (1 - h) ** 2 - 0.035 * h ** 6 + bulge - waist + extra), y, z]
}
function top(z, u, offset = 0) {
  // Smoothly contract the glasshouse above the shoulders.
  const x = flank(1, z, belt(z))[0],
    d = crown(z) - belt(z)
  const curve = 0.72 * u ** 8 + 0.22 * Math.abs(u) ** 3 + 0.06 * u ** 2
  return [u * x, belt(z) + d * (1 - curve) + offset, z]
}
const glassSide = (s, z, t) => top(z, s * Math.pow(lerp(0.73, 0.046, t), 0.16), 0.005)
function wheel(root, side, z, m) {
  const hub = group(root, [(side * axle) / 2, 0.349, z])
  const face = (x, r, h, mat, segments = 40, r2 = r) => {
    const part = cyl(hub, [side * x, 0, 0], r, h, mat, segments, r2)
    part.rotation.z = (-side * Math.PI) / 2
    return part
  }
  const tirePoints = [
    [0.235, -0.116],
    [0.29, -0.123],
    [0.327, -0.112],
    [0.349, -0.085],
    [0.352, -0.065],
    [0.352, 0.065],
    [0.349, 0.085],
    [0.327, 0.112],
    [0.29, 0.123],
    [0.235, 0.115],
    [0.235, -0.116]
  ]
  const tire = mesh(
    hub,
    new T.LatheGeometry(
      tirePoints.map((p) => new T.Vector2(...p)),
      56
    ),
    m.rubber
  )
  tire.rotation.z = -Math.PI / 2
  face(0, 0.257, 0.211, m.black)
  face(0.112, 0.244, 0.012, m.silver)
  face(0.119, 0.234, 0.005, m.rim)
  face(0.123, 0.168, 0.004, m.disc)
  face(0.128, 0.077, 0.017, m.rim)
  face(0.143, 0.047, 0.017, m.silver)
  face(0.154, 0.035, 0.009, m.rim)
  box(hub, [side * 0.126, 0.012, 0.146], [0.015, 0.129, 0.045], m.brake)
  for (let i = 0; i < 10; i++) {
    const spoke = group(hub)
    spoke.rotation.x = (tau * i) / 10
    box(spoke, [side * 0.132, 0.154, -0.021], [0.018, 0.182, 0.04], m.black).rotation.x = -0.22
    box(spoke, [side * 0.143, 0.151, -0.009], [0.009, 0.18, 0.017], m.silver).rotation.x = -0.22
    box(spoke, [side * 0.143, 0.181, 0.029], [0.009, 0.135, 0.009], m.silver).rotation.x = 0.27
    if (i % 2 === 0) {
      const bolt = cyl(spoke, [side * 0.143, 0.056, 0], 0.008, 0.012, m.silver, 6)
      bolt.rotation.z = Math.PI / 2
    }
  }
  return hub
}
function end(root, front, m) {
  const z = front ? far : rear,
    dir = front ? -1 : 1
  const nose = (u, v, d = 0) => {
    const y = lerp(base(z), top(z, u)[1], v)
    const x = flank(1, z, y)[0] * u
    const curve = front ? 0.102 : 0.052
    return [x, y, z + dir * (curve * (1 - u * u) * Math.sin(v * Math.PI) + d)]
  }
  surface(root, 32, 12, (u, v) => nose(u * 2 - 1, v), m.body, front)
  const line = (h, from, to) => Array.from({ length: 17 }, (_, i) => nose(lerp(from, to, i / 16), h, 0.008))
  if (front) {
    pipe(root, line(0.891, -1, 1), 0.024, m.black, 32)
    pipe(root, line(0.907, -1, 1), 0.013, m.head, 32)
    surface(root, 28, 6, (u, v) => nose((u * 2 - 1) * lerp(0.95, 0.79, v), 0.055 + v * 0.27, 0.004), m.rim, true)
    pipe(root, line(0.032, -0.98, 0.98), 0.022, m.black)
    box(root, [0, 0.456, -2.461], [0.315, 0.095, 0.012], m.rim, 0.005)
    box(root, [0, 0.46, -2.47], [0.245, 0.012, 0.012], m.silver)
    for (const s of [-1, 1])
      pipe(
        root,
        [
          [0.63 * s, 0.281, -2.359],
          [0.785 * s, 0.27, -2.238],
          [0.841 * s, 0.231, -2.045],
          [0.865 * s, 0.196, -1.895]
        ],
        0.022,
        m.rim,
        16
      )
    for (let i = 0; i < 3; i++) pipe(root, line(0.102 + i * 0.081, -0.83, 0.83), 0.009, m.black)
    for (const s of [-1, 1]) {
      const path = [
        [-2.35, 0.64],
        [-2.3, 0.666],
        [-2.22, 0.71],
        [-2.09, 0.749],
        [-1.97, 0.798]
      ].map(([d, y]) => flank(s, d, y, 0.009))
      pipe(root, path, 0.035, m.black, 16)
      pipe(
        root,
        path.map(([x, y, z]) => [x + 0.032 * s, y + 0.01, z]),
        0.013,
        m.head,
        16
      )
      const side = [
        [-2.31, 0.335],
        [-2.28, 0.472],
        [-2.16, 0.552],
        [-2.06, 0.585]
      ].map(([d, y]) => flank(s, d, y, 0.007))
      pipe(root, side, 0.026, m.black, 20)
      pipe(
        root,
        side.slice(1).map(([x, y, z]) => [x + s * 0.023, y, z]),
        0.012,
        m.head,
        16
      )
    }
  } else {
    pipe(root, line(0.805, -1, 1), 0.042, m.rim, 32)
    pipe(root, line(0.827, -1, 1), 0.011, m.red, 32)
    pipe(root, line(0.941, -1, 1), 0.028, m.body, 32)
    for (const s of [-1, 1]) {
      pipe(
        root,
        [
          [s * 0.693, 0.304, 2.363],
          [s * 0.774, 0.301, 2.325],
          [s * 0.833, 0.255, 2.201],
          [s * 0.881, 0.207, 1.926]
        ],
        0.034,
        m.rim
      )
    }
    surface(root, 28, 6, (u, v) => nose(u * 2 - 1, 0.02 + v * 0.16, 0.007), m.rim)
    for (const s of [-1, 1]) {
      const strip = [
        [2.35, 0.856],
        [2.3, 0.888],
        [2.16, 0.938],
        [1.97, 0.996],
        [1.913, 1.047]
      ].map(([z, y]) => flank(s, z, y, 0.018))
      pipe(root, strip, 0.042, m.black, 24)
      pipe(
        root,
        strip.map(([x, y, z]) => [x + 0.035 * s, y + 0.012, z]),
        0.021,
        m.red,
        24
      )
      pipe(
        root,
        [
          [s * 0.42, 0.36, 2.37],
          [s * 0.66, 0.364, 2.36],
          [s * 0.8, 0.369, 2.305]
        ],
        0.014,
        m.red
      )
    }
    box(root, [0, 0.635, 2.407], [0.442, 0.115, 0.02], m.plate, 0.01)
    box(root, [0, 0.635, 2.422], [0.32, 0.015, 0.02], m.silver)
  }
}
function chassis(color) {
  const shell = new T.Group()
  const m = {
    body: paint(color, 0.53, 0.242, { side: T.DoubleSide }),
    glass: paint(0x152439, 0.61, 0.165, { side: T.DoubleSide }),
    rim: paint(0x232830, 0.64, 0.42, { side: T.DoubleSide }),
    black: paint(0x0d1117, 0.28, 0.39, { side: T.DoubleSide }),
    rubber: paint(0x0f1319, 0.05, 0.83, { side: T.DoubleSide }),
    silver: paint(0xa9b9c5, 0.78, 0.25),
    disc: paint(0x56616d, 0.68, 0.58),
    head: ink(0xe5fbff),
    red: ink(0xff3728),
    brake: paint(0xf55832, 0.31, 0.36),
    plate: paint(0x10141c)
  }
  box(shell, [0, 0.27, 0], [1.4, 0.245, 4.53], m.black, 0.09)
  surface(shell, 100, 40, (u, v) => top(lerp(far, rear, u), v * 2 - 1), m.body)
  const glass = (u, v) => {
    const x = u * 2 - 1,
      z = lerp(-1.274 + 0.26 * x * x, 1.813 - 0.327 * x * x, v)
    return top(z, x * (0.78 - 0.058 * Math.sin(Math.PI * v)), 0.007)
  }
  surface(shell, 35, 55, glass, m.glass, true)
  for (const v of [0, 0.29, 0.74, 1]) {
    pipe(
      shell,
      Array.from({ length: 19 }, (_, i) => glass(i / 18, v)),
      0.009,
      m.black
    )
  }
  for (const s of [-1, 1]) {
    surface(
      shell,
      230,
      20,
      (u, v) => {
        const z = lerp(far, rear, u)
        return flank(s, z, lerp(base(z), belt(z), v))
      },
      m.body,
      s > 0
    )
    surface(
      shell,
      192,
      2,
      (u, v) => {
        const z = lerp(far, rear, u)
        return flank(s, z, base(z) + 0.004, -v * 0.32)
      },
      m.black
    )
    for (const z of axles) {
      const outline = Array.from({ length: 65 }, (_, i) => {
        const a = (i * Math.PI) / 64,
          t = z + 0.401 * Math.cos(a)
        return flank(s, t, 0.352 + 0.401 * Math.sin(a), 0.008)
      })
      pipe(shell, [flank(s, z + 0.445, 0.18), ...outline, flank(s, z - 0.445, 0.18)], 0.021, m.black, 72)
      const cavity = cyl(shell, [s * 0.704, 0.363, z], 0.425, 0.04, m.black, 44)
      cavity.rotation.z = Math.PI / 2
    }
    const step = Array.from({ length: 15 }, (_, i) => flank(s, lerp(-0.993, 0.991, i / 14), 0.207))
    pipe(shell, step, 0.043, m.black)
    pipe(
      shell,
      step.map(([x, y, z]) => [x + 0.04 * s, y + 0.014, z]),
      0.008,
      m.silver
    )
    const win = (u, v) => {
      const z = lerp(-1.121 + v * 0.743, 1.621 - v * 0.559, u)
      const t = v * (0.835 + 0.165 * Math.sin(u * Math.PI))
      return glassSide(s, z, t)
    }
    surface(shell, 48, 16, win, m.glass, s > 0)
    for (const v of [0, 1])
      pipe(
        shell,
        Array.from({ length: 27 }, (_, i) => win(i / 26, v)),
        0.018,
        m.black,
        36
      )
    for (const u of [0, 0.468, 0.502, 0.852, 1]) {
      const path = Array.from({ length: 14 }, (_, i) => win(u, i / 13))
      pipe(shell, path, u === 0 ? 0.028 : 0.016, m.black, 22)
    }
    surface(
      shell,
      5,
      16,
      (u, v) => win(0.462 + 0.05 * u, v).map((a, i) => (i === 1 ? a + 0.004 : a)),
      m.black,
      s > 0
    )
    for (const [bottom, mid, upper] of [
      [-0.938, -0.992, -0.936],
      [0.085, 0.117, 0.189],
      [0.928, 0.962, 1.245]
    ]) {
      const path = Array.from({ length: 24 }, (_, i) => {
        const y = lerp(0.234, belt(upper), i / 23)
        const z = lerp(lerp(bottom, mid, ease((y - 0.23) * 4.1)), upper, ease((y - 0.5) / (belt(upper) - 0.5)))
        return flank(s, z, y, 0.003)
      })
      pipe(shell, path, 0.006, m.rim, 22)
    }
    for (const z of [0.002, 1.057]) {
      const path = [z - 0.146, z + 0.035].map((t) => flank(s, t, belt(t) - 0.1, 0.005))
      pipe(shell, path, 0.019, m.rim, 8)
      pipe(
        shell,
        path.map(([x, y, z]) => [x + 0.014 * s, y + 0.006, z]),
        0.007,
        m.silver,
        8
      )
    }
    const mirror = group(shell, [0.976 * s, 0.993, -0.856])
    bar(mirror, [-0.154 * s, -0.057, 0.066], [0.093 * s, 0.03, -0.001], 0.032, m.rim)
    const bowl = sphere(mirror, [s * 0.079, 0.057, 0], 1, m.body)
    bowl.scale.set(0.138, 0.068, 0.101)
    const glass = sphere(mirror, [s * 0.077, 0.056, 0.058], 1, m.black)
    glass.scale.set(0.123, 0.058, 0.048)
    bar(mirror, [0.211 * s, 0.052, 0.013], [0.189 * s, 0.05, -0.059], 0.009, m.head)
    pipe(
      shell,
      Array.from({ length: 18 }, (_, i) => top(-2.331 + (i / 17) * 1.191, s * (0.688 + (0.079 * i) / 17), 0.002)),
      0.005,
      m.rim,
      28
    )
    pipe(
      shell,
      Array.from({ length: 18 }, (_, i) =>
        flank(s, -2.12 + (i / 17) * 4.26, belt(-2.12 + (i / 17) * 4.26) - 0.008, 0.004)
      ),
      0.005,
      m.body,
      40
    )
  }
  end(shell, true, m)
  end(shell, false, m)
  const wheels = []
  for (const s of [-1, 1])
    for (const z of axles) {
      const wheelGroup = wheel(new T.Group(), s, z, m)
      batchMeshes(wheelGroup)
      wheels.push(wheelGroup)
    }
  batchMeshes(shell)
  for (const w of wheels) {
    w.name = 'wheel'
    shell.add(w)
  }
  shell.traverse((o) => {
    o.userData.cached = true
  })
  return shell
}

const cache = new Map()
export function vehicle(g, xyz = [0, 0, 0], color = 0xb9c6cf, heading = 0) {
  if (!cache.has(color)) cache.set(color, chassis(color))
  const car = group(g, xyz)
  const body = add(car, cache.get(color).clone())
  const wheels = body.children.filter((child) => child.name === 'wheel')
  // rollCurvature is used for a constant-radius arc. For varying curvature,
  // keep the integrated travel continuous and steer only the front wheels.
  car.travel = (distance, curvature = 0, rollCurvature = curvature) =>
    wheels.forEach((w) => {
      const front = w.position.z < 0
      const { yaw, ratio } = wheelPose(curvature, w.position.x, front)
      const speed = curvature === rollCurvature ? ratio : wheelPose(rollCurvature, w.position.x, front).ratio
      w.rotation.set((-distance * speed) / tireRadius, yaw, 0, 'YXZ')
    })
  shadow(car, [0, 0.022, 0], 3.5, 6.5, 0.87)
  shadow(car, [0, 0.026, 0], 2.6, 5.4, 0.84)
  for (const side of [-1, 1]) for (const z of axles) shadow(car, [(side * axle) / 2, 0.032, z], 0.61, 0.7, 0.9)
  car.rotation.y = heading
  return car
}

export function sensorRack(car, { full = false } = {}) {
  const pod = group(car, [0, 1.557, 0.025])
  const silver = paint(0xc8d7df, 0.42, 0.32),
    dark = paint(0x09121e, 0.48, 0.18),
    lid = ink(C.mint)
  box(pod, [0, 0.037, 0], [0.62, 0.115, 0.485], dark, 0.056)
  cyl(pod, [0, 0.113, 0], 0.231, 0.094, silver, 48, 0.274)
  cyl(pod, [0, 0.233, 0], 0.183, 0.17, dark, 48)
  cyl(pod, [0, 0.261, 0], 0.184, 0.012, lid, 48)
  cyl(pod, [0, 0.348, 0], 0.184, 0.064, silver, 48, 0.19)
  if (full) {
    const graphite = paint(0x192736, 0.62, 0.24),
      iris = paint(0x0c385a, 0.82, 0.09)
    const glass = paint(0x338eb4, 0.45, 0.084),
      dot = ink(0xb9e7f5)
    const identity = new T.Vector3(0, 1, 0)
    const element = (dir, pos, r, h, mat) => {
      const lens = cyl(
        pod,
        dir
          .clone()
          .multiplyScalar(pos)
          .add(new T.Vector3(0, 0.117, 0)),
        r,
        h,
        mat,
        20
      )
      lens.quaternion.setFromUnitVectors(identity, dir)
    }
    // Thirteen optical apertures on an illustrative ring. Directions match
    // the horizontal fields drawn by the Waymo chapter, not a vehicle CAD scan.
    for (let i = 0; i < 13; i++) {
      const a = (i * tau) / 13
      const dir = new T.Vector3(Math.sin(a), 0, -Math.cos(a))
      element(dir, 0.239, 0.044, 0.116, dark)
      element(dir, 0.283, 0.046, 0.017, graphite)
      element(dir, 0.296, 0.036, 0.008, silver)
      element(dir, 0.301, 0.032, 0.007, dark)
      element(dir, 0.307, 0.024, 0.006, iris)
      element(dir, 0.311, 0.013, 0.004, glass)
      const glint = dir.clone().multiplyScalar(0.314)
      glint.y = 0.127
      sphere(pod, glint, 0.0038, dot)
    }
    for (const [y, r, h, mat] of [
      [0.177, 0.192, 0.015, graphite],
      [0.292, 0.186, 0.006, silver],
      [0.381, 0.185, 0.014, graphite],
      [0.396, 0.161, 0.016, silver]
    ]) {
      cyl(pod, [0, y, 0], r, h, mat, 56)
    }
    for (let j = 0; j < 32; j++) {
      const a = (tau * j) / 32
      const slot = box(pod, [0.183 * Math.sin(a), 0.221, 0.183 * Math.cos(a)], [0.018, 0.049, 0.006], iris)
      slot.rotation.y = a
    }
    batchMeshes(pod)
    for (const s of [-1, 1]) {
      const side = group(car, [s * 0.918, 0.776, -1.14])
      box(side, [s * 0.032, 0.094, 0.017], [0.21, 0.288, 0.26], silver, 0.068)
      cyl(side, [s * 0.044, 0.06, 0.01], 0.119, 0.089, dark)
      cyl(side, [s * 0.044, 0.06, 0.01], 0.12, 0.009, lid)
    }
    box(car, [0, 1.063, 2.229], [0.44, 0.2, 0.33], silver, 0.063)
    cyl(car, [0, 1.077, 2.313], 0.183, 0.099, dark)
    cyl(car, [0, 1.077, 2.313], 0.185, 0.009, lid)
    for (const end of [-1, 1])
      for (const side of [-1, 0, 1]) {
        const tile = group(car, [
          side * 0.765,
          side ? 0.497 : end < 0 ? 0.58 : 0.49,
          side ? end * 2.246 : end < 0 ? -2.439 : 2.391
        ])
        tile.rotation.y = (end < 0 ? Math.PI : 0) + side * end * 0.899
        box(tile, [0, 0, 0], [0.151, 0.117, 0.074], graphite, 0.018)
        box(tile, [0, 0, 0.034], [0.122, 0.094, 0.015], dark, 0.009)
        for (let j = -1; j <= 1; j++) box(tile, [j * 0.031, 0.006, 0.043], [0.006, 0.059, 0.004], glass)
        batchMeshes(tile)
      }
  }
  return pod
}
