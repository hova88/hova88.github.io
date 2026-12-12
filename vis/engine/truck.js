// A rigid box lorry used as a common reference for detection, occlusion,
// visibility and the rendered frame sequence. Nominal dimensions are 2.52 × 3.15 × 7 m.
import * as T from '../../assets/vendor/three.js'
import { cabin } from './cab.js'
import { truckSize } from './kinematics.js'
import { add, bar, batchMeshes, box, C, cyl, group, ink, paint, shadow, mesh, tau } from './geometry.js'

let template
function build() {
  const rig = new T.Group(),
    body = group(rig)
  const steel = paint(0x898a87, 0.667, 0.39, { side: 2 }),
    glass = paint(0x090b0c, 0.58, 0.145, { side: 2 }),
    cab = paint(0x798081, 0.744, 0.287, { side: 2 })
  const tire = paint(0x161616, 0.08, 0.71, { side: 2 }),
    dark = paint(0x212120, 0.39, 0.35, { side: 2 })
  const silver = paint(0xc4c2b9, 0.81, 0.236, { side: 2 }),
    light = ink(0xe8fcff),
    red = ink(C.red),
    amber = ink(0xe8a853)
  const panel = (p, d, m, r = 0) => box(body, p, d, m, r)
  const rod = (a, b, w, m) => bar(body, a, b, w, m, 9)
  // Cargo body, frame rails and under-run bar.
  panel([0, 1.936, 0.882], [2.49, 2.408, 5.176], steel, 0.033)
  panel([0, 0.622, 0.12], [1.72, 0.362, 6.45], tire)
  panel([0, 0.402, 3.354], [2.34, 0.15, 0.12], dark)
  panel([0, 0.407, 3.414], [2.24, 0.057, 0.011], silver)
  for (const s of [-1, 1]) {
    panel([s * 0.744, 0.516, 0.21], [0.12, 0.31, 6.21], dark)
    for (const y of [0.781, 3.099]) panel([0, y, s > 0 ? 3.463 : -1.688], [2.51, 0.089, 0.055], silver)
    for (const z of [-1.631, 3.416]) panel([s * 1.231, 1.958, z], [0.05, 2.354, 0.104], silver)
    for (const y of [0.804, 3.098]) panel([s * 1.237, y, 0.886], [0.046, 0.088, 5.195], silver)
    for (let j = 0; j < 17; j++) panel([s * 1.245, 1.943, -1.461 + j * 0.29], [0.014, 2.186, 0.027], silver)
    for (const z of [-1.38, 0.1, 1.46, 3.05]) panel([s * 1.255, 0.816, z], [0.009, 0.039, 0.116], amber)
    // Split rear doors, gasket, hinges and locking rods.
    panel([s * 0.612, 1.937, 3.473], [1.18, 2.198, 0.021], steel)
    panel([s * 0.012, 1.936, 3.475], [0.022, 2.23, 0.026], dark)
    for (const x of [0.246, 0.944]) {
      rod([s * x, 0.873, 3.479], [s * x, 3.012, 3.479], 0.021, silver)
      for (const y of [1.034, 1.8, 2.78]) panel([s * x, y, 3.491], [0.078, 0.036, 0.014], dark)
    }
    rod([s * 0.25, 1.43, 3.482], [s * 0.543, 1.43, 3.482], 0.019, dark)
    for (const y of [0.953, 1.67, 2.196, 2.914]) panel([s * 1.132, y, 3.491], [0.195, 0.053, 0.019], silver)
    for (const y of [0.877, 3.017]) panel([s * 1.033, y, 3.494], [0.253, 0.049, 0.011], red)
    panel([s * 0.912, 0.653, 3.356], [0.493, 0.166, 0.104], dark, 0.026)
    panel([s * 0.87, 0.663, 3.412], [0.252, 0.096, 0.017], red)
    panel([s * 1.073, 0.663, 3.412], [0.087, 0.096, 0.017], amber)
    // Fuel tank, step, protective side rails.
    panel([s * 0.849, 0.525, -0.192], [0.592, 0.515, 2.081], steel, 0.094)
    for (const z of [-0.948, 0.58]) panel([s * 0.849, 0.525, z], [0.608, 0.532, 0.053], dark, 0.025)
    for (const y of [0.355, 0.551]) panel([s * 1.194, y, -0.168], [0.063, 0.079, 2.649], silver)
    for (const z of [-1.41, 0.23, 1.071]) panel([s * 1.18, 0.517, z], [0.05, 0.41, 0.062], dark)
  }
  cabin(body, { cab, glass, silver, dark, light, tire, amber })
  for (const side of [-1, 1]) {
    for (const z of [1.78, 2.636]) {
      panel([side * 1.088, 0.804, z], [0.329, 0.141, 0.841], dark, 0.06)
    }
  }
  batchMeshes(body)
  const hub = new T.Group()
  const turn = (profile, m, count = 48) => {
    const t = mesh(
      hub,
      new T.LatheGeometry(
        profile.map((v) => new T.Vector2(...v)),
        count
      ),
      m
    )
    t.rotation.z = -Math.PI / 2
  }
  turn(
    [
      [0.237, -0.176],
      [0.333, -0.181],
      [0.389, -0.171],
      [0.404, -0.144],
      [0.407, -0.083],
      [0.402, -0.079],
      [0.405, -0.079],
      [0.407, 0.073],
      [0.404, 0.074],
      [0.404, 0.078],
      [0.407, 0.078],
      [0.407, 0.147],
      [0.395, 0.172],
      [0.373, 0.182],
      [0.299, 0.188],
      [0.267, 0.183],
      [0.254, 0.166],
      [0.244, 0.152]
    ],
    tire
  )
  turn(
    [
      [0.247, 0.142],
      [0.262, 0.17],
      [0.269, 0.183],
      [0.253, 0.188],
      [0.247, 0.184],
      [0.23, 0.138],
      [0, 0.138]
    ],
    silver
  )
  turn(
    [
      [0.244, 0.183],
      [0.242, 0.189],
      [0.204, 0.143],
      [0.13, 0.151],
      [0, 0.186]
    ],
    dark
  )
  turn(
    [
      [0.211, 0.147],
      [0.197, 0.181],
      [0.192, 0.189],
      [0.158, 0.194],
      [0.093, 0.191],
      [0.064, 0.216],
      [0, 0.221]
    ],
    steel
  )
  turn(
    [
      [0.104, 0.189],
      [0.102, 0.196],
      [0.09, 0.201],
      [0, 0.202]
    ],
    silver,
    32
  )
  for (let i = 0; i < 10; i++) {
    const a = (tau * i) / 10
    const stud = (r, w, x, m) =>
      (cyl(hub, [x, r * Math.sin(a), r * Math.cos(a)], w, 0.009, m, 9).rotation.z = Math.PI / 2)
    stud(0.198, 0.013, 0.181, dark)
    stud(0.118, 0.014, 0.194, dark)
    stud(0.118, 0.008, 0.201, silver)
  }
  batchMeshes(hub)
  for (const s of [-1, 1])
    for (const z of [-2.506, 1.78, 2.636]) {
      const wheel = add(rig, hub.clone(), [s * 1.025, 0.407, z])
      wheel.scale.x = s
      wheel.name = 'wheel'
    }
  rig.traverse((o) => {
    o.userData.cached = true
    if (o.isMesh) o.castShadow = true
  })
  return rig
}
export function lorry(g, xyz = [4, 0, -11], rotation = 0, dim = truckSize) {
  template ??= build()
  const rig = add(g, template.clone(), xyz)
  rig.rotation.y = rotation
  const wheels = rig.children.filter((o) => o.name === 'wheel')
  rig.travel = (d) => wheels.forEach((w) => (w.rotation.x = -d / 0.407))
  shadow(rig, [0, 0.022, 0], 3.76, 8.52)
  shadow(rig, [0, 0.028, 0], 2.82, 7.14, 0.88)
  rig.scale.set(...dim.map((length, i) => length / truckSize[i]))
  return rig
}
