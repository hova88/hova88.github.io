// A rigid box lorry used as a common reference for detection, occlusion,
// visibility and the rendered frame sequence. Nominal dimensions are 2.52 × 3.15 × 7 m.
import * as T from '../../assets/vendor/three.js'
import { truckSize } from './kinematics.js'
import { add, bar, batchMeshes, box, C, cyl, group, ink, paint, shadow, sphere, tau } from './geometry.js'

let template
function build() {
  const rig = new T.Group(),
    body = group(rig)
  const steel = paint(0x8096a4, 0.34, 0.46),
    glass = paint(0x0c2139, 0.53, 0.16),
    cab = paint(0x40607b, 0.37, 0.31)
  const tire = paint(0x10131b, 0.1, 0.65),
    dark = paint(0x202a35, 0.43, 0.37)
  const silver = paint(0xbac8d3, 0.56, 0.32),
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
    for (let j = 0; j < 19; j++) panel([s * 1.244, 1.943, -1.46 + j * 0.259], [0.027, 2.186, 0.026], cab)
    for (const z of [-1.38, 0.1, 1.46, 3.05]) panel([s * 1.261, 0.816, z], [0.009, 0.039, 0.116], amber)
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
  // Cab with separate windscreen and door glass, visors and mirrors.
  panel([0, 1.572, -2.575], [2.32, 2.024, 1.76], cab, 0.154)
  panel([0, 2.731, -2.36], [2.247, 0.443, 1.272], cab, 0.21)
  panel([0, 2.532, -2.573], [2.347, 0.139, 1.764], steel, 0.068)
  panel([0, 1.963, -3.412], [2.154, 0.766, 0.113], glass, 0.054)
  panel([0, 2.372, -3.402], [2.219, 0.111, 0.168], dark, 0.041)
  panel([0, 1.132, -3.447], [1.485, 0.673, 0.065], dark, 0.029)
  for (let j = 0; j < 5; j++) panel([0, 0.892 + j * 0.119, -3.483], [1.367, 0.048, 0.024], steel)
  panel([0, 0.579, -3.367], [2.312, 0.35, 0.217], steel, 0.091)
  panel([0, 0.607, -3.477], [1.308, 0.235, 0.032], tire)
  panel([0, 0.632, -3.494], [0.48, 0.124, 0.012], silver)
  panel([0, 1.41, -3.493], [0.132, 0.114, 0.014], silver)
  for (const s of [-1, 1]) {
    panel([s * 0.943, 0.958, -3.433], [0.341, 0.277, 0.122], dark, 0.056)
    panel([s * 0.94, 1.025, -3.495], [0.269, 0.083, 0.024], light)
    panel([s * 0.917, 0.911, -3.495], [0.2, 0.061, 0.024], light)
    panel([s * 1.073, 0.911, -3.495], [0.058, 0.074, 0.02], amber)
    rod([s * 0.019, 1.665, -3.478], [s * 0.892, 1.704, -3.478], 0.016, dark)
    rod([s * 0.292, 1.591, -3.478], [s * 0.66, 1.696, -3.478], 0.013, dark)
    panel([s * 1.151, 1.964, -2.656], [0.05, 0.748, 1.161], glass, 0.025)
    panel([s * 1.18, 1.963, -2.432], [0.022, 0.752, 0.041], dark)
    panel([s * 1.173, 1.395, -2.183], [0.036, 0.057, 0.178], dark)
    panel([s * 1.155, 1.467, -2.006], [0.017, 1.756, 0.012], dark)
    panel([s * 1.154, 0.531, -3.223], [0.117, 0.339, 0.359], dark)
    for (const y of [0.432, 0.621]) panel([s * 1.205, y, -3.223], [0.096, 0.048, 0.351], silver)
    for (const y of [1.727, 2.207]) rod([s * 1.136, y, -3.125], [s * 1.209, y, -3.311], 0.021, dark)
    panel([s * 1.211, 1.97, -3.319], [0.121, 0.418, 0.153], dark, 0.048)
    panel([s * 1.211, 1.97, -3.244], [0.094, 0.359, 0.027], steel)
    panel([s * 0.74, 2.458, -3.452], [0.112, 0.039, 0.018], amber)
    for (const z of [-2.506, 1.78, 2.636]) {
      panel([s * 1.087, 0.796, z], [0.325, 0.143, 0.844], dark, 0.066)
    }
  }
  batchMeshes(body)
  const hub = new T.Group()
  const disc = (x, r, h, m) => {
    cyl(hub, [x, 0, 0], r, h, m, 32).rotation.z = Math.PI / 2
  }
  disc(0, 0.407, 0.371, tire)
  disc(0.181, 0.266, 0.021, steel)
  disc(0.194, 0.226, 0.019, dark)
  disc(0.202, 0.155, 0.036, steel)
  disc(0.219, 0.087, 0.032, silver)
  for (let i = 0; i < 8; i++) {
    const a = (tau * i) / 8
    sphere(hub, [0.221, 0.12 * Math.sin(a), 0.12 * Math.cos(a)], 0.014, dark)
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
