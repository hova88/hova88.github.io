import * as T from '../../assets/vendor/three.js'
import { group, mesh, box, cells, cyl, surface, batchMeshes, ink, paint } from './geometry.js'
import { ridges } from './causeway.js'
import { mineral } from './paving.js'
import { typeOnPlane } from './diagram.js'

// The edge of the stop marking nearest to traffic is z = 0. Every
// measurement uses this edge, including the slower shot at bumper height.
export function terminal(m) {
  const scene = m.root
  const site = group(scene)
  site.name = 'avenue'
  site.userData.visibility = { details: true, focus: [0.96, 5.78], range: 17.4 }
  m.fog = 0.01768
  ridges(scene, true)
  const road = mineral('walk', 0x39383a, 'terminal')
  road.metalness = 0.17
  const slab = mesh(site, new T.PlaneGeometry(411, 400), road)
  slab.rotation.x = -Math.PI / 2
  slab.receiveShadow = true
  const marble = mineral('walk', 0x978976, 'terminal')
  const curb = mineral('block', 0xb1a693)
  const structure = group(site)
  box(structure, [11.74, 0.059, 0], [18.56, 0.196, 208], marble)
  const dark = paint(0x191917, 0.419, 0.58)
  const bronze = paint(0x986946, 0.659, 0.496)
  const rib = mineral('block', 0x92806d)
  const stone = mineral('block', 0xd2c4b3)
  const pale = paint(0xa79e91, 0.048, 0.73)
  const glass = paint(0x271f1a, 0.7, 0.173)
  const wood = paint(0x66402c, 0.037, 0.556)
  const edge = paint(0x666361, 0.82, 0.321)
  const mild = ink(0xfad7a8)
  const lamps = ink(0xfbe3ba, 0.633)
  const edges = [],
    frit = [],
    studs = [],
    reveal = [],
    lumens = []
  for (let i = -84; i < 85; i++) {
    edges.push([[2.372, 0.076, i * 1.194], [0.192, 0.165, 1.19], i % 3 === 0 ? 0xb7aea0 : 0xa69a89])
    reveal.push([[2.32, 0.054, i * 1.194], [0.104, 0.023, 1.184], 0x2a251d])
    if (i % 4 === 0) lumens.push([[2.262, 0.055, i * 1.194], [0.017, 0.022, 0.134], 0xf7cd9b])
  }
  // Use short, flat pieces for the inlays. With a 200 m hairline,
  // subpixel side faces can interpolate depth in front of the bodywork.
  function stripe(x, y, w, mat) {
    for (let i = -17; i <= 17; i++) {
      const o = mesh(structure, new T.PlaneGeometry(w, 5.64), mat, [x, y, i * 5.64])
      o.rotation.x = -Math.PI / 2
    }
  }
  for (let k = 0; k < 2; k++) stripe(2.841 + 0.392 * k, 0.161, 0.015, bronze)
  // A folded wing spreads out above each pier. Four strip surfaces
  // meet around a hollow rib. The upright section tapers into the soffit.
  const pitch = 8.835
  const pier = (z) => {
    const profile = (t, side, depth) => {
      const a = 1.53 * t ** 2.631
      const y = 6.486 * t * (1 - 0.079 * t ** 7)
      const x = 7.638 - 6.285 * t ** 4.42
      const w = 0.413 + 0.501 * t + 0.752 * t ** 3
      const thickness = 0.46 + 0.295 * Math.sin(Math.PI * t) - 0.32 * t ** 6
      return [x + depth * thickness * Math.cos(a), 0.16 + y + depth * thickness * Math.sin(a), z + side * w]
    }
    for (const sign of [-1, 1]) {
      surface(structure, 26, 1, (t, q) => profile(t, 2 * q - 1, sign), sign < 0 ? stone : rib, sign < 0)
      surface(structure, 26, 1, (t, q) => profile(t, sign, 2 * q - 1), rib, sign > 0)
    }
    surface(structure, 1, 1, (u, v) => profile(1, 2 * u - 1, 2 * v - 1), stone)
    box(structure, [7.64, 0.231, z], [1.086, 0.158, 0.983], dark, 0.017)
  }
  for (let j = -10; j < 12; j++) {
    const z = 2.34 + j * pitch
    pier(z)
    const next = z + pitch / 2
    box(structure, [10.403, 6.517, next], [18.646, 0.573, pitch - 0.01], stone)
    box(structure, [1.158, 6.272, next], [0.19, 0.151, pitch], bronze)
    box(structure, [1.894, 6.208, next], [0.176, 0.06, pitch - 0.047], dark)
    box(structure, [1.894, 6.17, next], [0.043, 0.029, pitch - 0.144], mild)
    box(structure, [14.03, 3.021, next], [0.245, 6.013, pitch], glass)
    for (let fin = 0; fin < 21; fin++) {
      const a = (fin + 0.5) / 21
      frit.push([
        [11.129, 3.116, z + pitch * a],
        [1.762, 6.124, 0.088],
        fin % 3 === 0 ? 0x67503a : 0x795a42,
        -0.276
      ])
      studs.push([[5.35, 6.192, z + pitch * a], [7.118, 0.103, 0.053], 0x6e5e4a])
    }
    for (let i = 0; i <= 4; i++) {
      box(structure, [13.635, 3.11, z + (i * pitch) / 5], [0.263, 6.121, 0.036], edge)
    }
    box(structure, [13.846, 4.838, next], [0.17, 0.178, pitch - 0.15], lamps)
    box(structure, [13.808, 0.712, next], [0.214, 0.067, pitch - 0.15], lamps)
    if (Math.abs(j) < 4) {
      const n = String(13 + j).padStart(2, '0')
      box(structure, [5.905, 4.81, next], [0.16, 1.236, 1.47], dark, 0.028)
      for (const s of [-1, 1]) cyl(structure, [5.91, 5.795, next + s * 0.481], 0.021, 0.88, edge, 8)
      const number = typeOnPlane(site, n, [5.82, 4.842, next], 2.59, 0xfde6c5, 0.894)
      number.rotation.set(0, -Math.PI / 2, 0)
      box(structure, [5.815, 4.395, next], [0.022, 0.026, 0.82], mild)
      const bench = next + 1.758
      for (let k = 0; k < 8; k++) {
        box(structure, [4.482 + 0.069 * k, 0.614, bench], [0.059, 0.053, 3.671], wood, 0.006)
      }
      for (const dz of [-1.371, 1.371]) {
        box(structure, [4.718, 0.366, bench + dz], [0.083, 0.439, 0.106], edge, 0.012)
        box(structure, [4.73, 0.552, bench + dz], [0.503, 0.091, 0.057], dark)
        box(structure, [4.73, 0.17, bench + dz], [0.471, 0.045, 0.109], dark)
      }
      for (const dz of [-2.36, 2.36]) {
        cyl(structure, [3.544, 0.58, next + dz], 0.044, 0.852, edge, 16)
        cyl(structure, [3.544, 0.957, next + dz], 0.046, 0.056, mild, 16)
      }
    }
    box(structure, [-29.443, 0.677, z], [0.388, 1.354, pitch - 0.034], curb)
  }
  // Recesses in the paving and a second, distant colonnade.
  for (const dx of [-6, -12, -18]) {
    stripe(dx, 0.005, 0.037, dark)
    stripe(dx + 0.032, 0.006, 0.021, edge)
  }
  box(structure, [0, 0.0028, -0.117], [4.19, 0.0056, 0.234], pale)
  box(structure, [0, 0.007, -0.019], [4.203, 0.003, 0.038], mild)
  for (const side of [-1, 1]) {
    stripe(side * 2.146, 0.006, 0.037, pale)
  }
  for (let i = -10; i <= 13; i++) {
    box(structure, [-24.311, 4.56, i * 10.28 - 2.675], [5.93, 9.12, 1.64], stone)
    box(structure, [-24.482, 9.215, i * 10.28 - 2.675], [6.622, 0.439, 10.28], rib)
  }
  batchMeshes(structure)
  structure.traverse((o) => {
    if (o.isMesh) {
      o.castShadow = !o.material.isMeshBasicMaterial
      o.receiveShadow = true
    }
  })
  for (const data of [edges, reveal, frit, studs]) {
    const element = cells(site, data, 1, { lit: true })
    element.receiveShadow = element.castShadow = true
  }
  cells(site, lumens)
}
