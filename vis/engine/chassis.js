import { group, paint, box, bar, cyl, pipe, batchMeshes, tau } from './geometry.js'
import { wheelbase } from './kinematics.js'

// The presentation and the sectioned model share one wheelbase, track,
// suspension and battery layout. Steering angles are in radians.
export function powertrain(c, inner = 0, outer = 0) {
  const rear = wheelbase / 2
  const metal = paint(0x858580, 0.886, 0.264),
    rim = paint(0xc5c2bc, 0.826, 0.225),
    aluminium = paint(0x666965, 0.82, 0.355),
    black = paint(0x171818, 0.24, 0.511),
    amber = paint(0xd66016, 0.206, 0.376),
    shield = paint(0x333535, 0.643, 0.32)
  const rig = group(c)
  // The knuckles turn with the two analytically steered wheels. These are
  // generic suspension, inverter and battery geometries, not a supplier CAD.
  for (const s of [-1, 1]) {
    const z = s * rear
    const x = s * 0.597
    box(rig, [x, 0.363, 0], [0.109, 0.164, 3.36], metal, 0.028)
    box(rig, [0, 0.246, z], [1.192, 0.071, 0.586], black, 0.036)
    bar(rig, [-0.721, 0.352, z], [0.721, 0.352, z], 0.045, metal, 24)
    const casing = cyl(rig, [0, 0.414, z], 0.217, 0.601, aluminium, 48)
    casing.rotation.z = Math.PI / 2
    for (const side of [-1, 1]) {
      for (const [a, b, h, mat] of [
        [0.311, 0.197, 0.06, shield],
        [0.351, 0.135, 0.043, metal],
        [0.39, 0.085, 0.044, black],
        [0.491, 0.067, 0.122, black],
        [0.66, 0.073, 0.067, black]
      ]) {
        cyl(rig, [a * side, 0.409, z], b, h, mat, 28).rotation.z = Math.PI / 2
      }
      for (let i = 0; i < 6; i++)
        cyl(rig, [side * (0.438 + 0.016 * i), 0.409, z], 0.074, 0.007, aluminium, 24).rotation.z = Math.PI / 2
      const x = side * 0.545
      for (const dir of [-1, 1]) {
        bar(rig, [side * 0.704, 0.303, z], [side * 0.396, 0.219, z + dir * 0.311], 0.026, metal)
        bar(rig, [side * 0.664, 0.465, z], [side * 0.451, 0.471, z + dir * 0.214], 0.017, shield)
        bar(
          rig,
          [side * 0.457, 0.242, z + dir * 0.304],
          [side * 0.451, 0.472, z + dir * 0.214],
          0.021,
          aluminium
        )
      }
      const axis = group(rig, [x, 0.49, z])
      axis.rotation.z = side * 0.189
      cyl(axis, [0, 0, 0], 0.041, 0.518, metal, 22)
      for (const y of [-0.17, 0.174]) {
        cyl(axis, [0, y, 0], 0.099, 0.024, shield, 36)
        cyl(axis, [0, y + 0.016, 0], 0.087, 0.01, metal, 36)
      }
      cyl(axis, [0, 0.206, 0], 0.062, 0.037, aluminium, 32)
      cyl(axis, [0, 0.232, 0], 0.024, 0.026, rim, 6)
      const spring = Array.from({ length: 163 }, (_, i) => i / 162).map((t) => [
        0.081 * Math.cos(5 * t * tau),
        -0.157 + 0.309 * t,
        0.081 * Math.sin(5 * t * tau)
      ])
      pipe(axis, spring, 0.0126, amber, 148)
    }
    for (let j = -5; j <= 5; j++) {
      cyl(rig, [j * 0.048, 0.415, z], 0.224, 0.015, j % 2 ? metal : rim, 40).rotation.z = Math.PI / 2
    }
    box(rig, [0, 0.596, z - 0.015], [0.496, 0.166, 0.304], shield, 0.039)
    box(rig, [0, 0.675, z - 0.015], [0.477, 0.035, 0.284], metal, 0.018)
    for (let i = -7; i <= 7; i++) box(rig, [i * 0.024, 0.701, z - 0.018], [0.009, 0.029, 0.225], rim)
    for (const a of [-1, 1])
      for (const b of [-1, 1]) cyl(rig, [a * 0.206, 0.698, z - 0.015 + b * 0.116], 0.013, 0.016, black, 6)
  }
  // Rack, two bellows, tie rods and steering arms on the front axle only.
  const rackZ = -rear + 0.258
  bar(rig, [-0.44, 0.321, rackZ], [0.44, 0.321, rackZ], 0.037, rim, 24)
  for (const side of [-1, 1]) {
    const a = side > 0 ? inner : outer
    const p = [side * 0.714, 0.352, -rear]
    const arm = [p[0] - 0.165 * Math.sin(a), 0.342, p[2] + 0.165 * Math.cos(a)]
    bar(rig, p, arm, 0.024, metal)
    bar(rig, [side * 0.364, 0.321, rackZ], arm, 0.013, rim)
    for (let i = 0; i < 9; i++)
      cyl(rig, [side * (0.31 + i * 0.014), 0.321, rackZ], 0.062 - i * 0.002, 0.009, black, 18).rotation.z =
        Math.PI / 2
  }
  // A low tray with space above it for the cabin floor.
  const tray = group(rig, [0, 0.069, 0])
  tray.scale.y = 0.6
  box(tray, [0, 0.288, 0], [1.371, 0.232, 1.984], aluminium, 0.047)
  box(tray, [0, 0.421, 0], [1.327, 0.061, 1.958], black, 0.021)
  for (const s of [-1, 1]) {
    for (let i = -4; i <= 4; i++) {
      const z = i * 0.198
      box(tray, [s * 0.315, 0.476, z], [0.546, 0.124, 0.185], shield, 0.019)
      box(tray, [s * 0.315, 0.536, z], [0.528, 0.024, 0.167], aluminium, 0.008)
      for (let j = -4; j <= 4; j++) {
        const x = s * (j * 0.053 + 0.316)
        box(tray, [x, 0.552, z], [0.046, 0.013, 0.115], metal, 0.005)
        box(tray, [x, 0.561, z], [0.025, 0.005, 0.074], rim)
      }
      for (const j of [-1, 1]) {
        box(tray, [s * 0.058, 0.564, z + 0.043 * j], [0.042, 0.024, 0.039], j === s ? amber : black)
        cyl(tray, [s * 0.058, 0.579, z + 0.043 * j], 0.01, 0.014, rim, 6)
      }
    }
    for (const x of [s * 0.636, s * 0.014]) box(tray, [x, 0.536, 0], [0.03, 0.074, 1.951], metal, 0.005)
    for (let i = -8; i <= 8; i++) cyl(tray, [s * 0.636, 0.579, i * 0.113], 0.012, 0.012, black, 6)
    for (const j of [-1, 1]) {
      const x = s * (0.695 + j * 0.017)
      pipe(
        rig,
        [
          [s * 0.171, 0.572, -1.48],
          [s * 0.343, 0.541, -1.198],
          [x, 0.372, -0.876],
          [x, 0.353, 0.867],
          [s * 0.315, 0.536, 1.19],
          [s * 0.175, 0.591, 1.461]
        ],
        0.014,
        amber,
        64,
        9
      )
    }
    for (const z of [-0.609, -0.209, 0.203, 0.604])
      box(rig, [s * 0.701, 0.365, z], [0.107, 0.089, 0.054], black, 0.011)
  }
  batchMeshes(rig)
  return rig
}
