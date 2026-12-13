import { group, box, paint, cells, batchMeshes } from './geometry.js'
import { junction } from './street.js'
import { mineral } from './paving.js'

// A succession of equal structural bays behind the time tape. The far wall
// masks the edge of the ground plane at low camera heights. The saw-cut
// joints, deep reveals and roof slits catch the same low sun as the car.
export function arcade(m) {
  const g = m.root
  const street = junction(g, { z: 5.13, crossing: false, details: false })
  street.userData.visibility = { details: true, focus: [-0.863, 5.84], range: 23.43 }
  m.fog = 0.0157
  const limestone = [],
    shadowline = [],
    top = [],
    fins = []
  const bay = 6.71
  const stone = group(g)
  const walls = [0xbdb09f, 0xa99e8c, 0xb5ab9c, 0xc6baa5].map((c) => mineral('block', c))
  for (let k = -10; k <= 10; k++) {
    const z = bay * k + 1.46
    const tone = walls[(k + 12) % 4]
    for (let j = 0; j < 4; j++) {
      const part = box(
        stone,
        [-8.711 - 0.354 * j, 1.039 + 1.756 * j, z - 0.193 * j],
        [2.578, 1.747, 1.348],
        tone
      )
      const p = part.geometry.getAttribute('position')
      for (let i = 0; i < p.count; i++) {
        p.setX(i, p.getX(i) - (0.354 * p.getY(i)) / 1.756)
        p.setZ(i, p.getZ(i) - (0.193 * p.getY(i)) / 1.756)
      }
      part.geometry.computeVertexNormals()
    }
    for (const sign of [-1, 1]) {
      shadowline.push([[-8.484, 0.272, z + sign * 0.548], [2.777, 0.162, 0.08], 0x5f5851])
      for (let j = 0; j < 7; j++) {
        const d = sign * (0.156 + j * 0.06)
        shadowline.push([[-7.339, 0.281, z + d], [0.457, 0.015, 0.022], 0x302b29])
      }
    }
    for (let j = 0; j < 3; j++) {
      const z0 = z + (j * bay) / 3
      limestone.push([[-9.323, 6.661, z0], [5.037, 1.277, bay / 3 - 0.015], 0xac9d89])
      shadowline.push([[-7.364, 5.982, z0], [0.454, 0.108, bay / 3], 0x4a423a])
    }
    top.push([[-10.729, 6.793, z], [0.841, 0.058, bay - 0.077], 0x9a7d5c])
    // Secondary court, six metres above the adjacent plaza.
    for (let j = 0; j < 10; j++) {
      const h = 6.816 + 0.841 * Math.sin(k * 0.63 + j * 0.063)
      fins.push([[-26.55, h * 0.5, z + (j * bay) / 10], [1.692, h, 0.174], 0x9a907d, 0.23])
    }
    fins.push([[-27.916, 2.78, z], [1.437, 5.46, bay - 0.038], 0x433d38])
    fins.push([[-64.572, 5.866, z], [6.934, 11.744, bay], 0xa68f75])
  }
  for (let i = 0; i < 4; i++)
    limestone.push([[-8.758 - i * 3.56, 0.194 + i * 0.063, 0], [3.522, 0.104 + i * 0.134, 136], 0x9c9286])
  for (let j = 0; j < 5; j++) {
    fins.push([[-18.174 - 0.471 * j, 0.196 + 0.172 * j, 0], [0.47, 0.162 + 0.344 * j, 136], 0xb8a491])
  }
  const build = (parts, material, cast = true) => {
    const layer = cells(g, parts)
    layer.material.dispose()
    layer.material = material
    layer.receiveShadow = true
    layer.castShadow = cast
  }
  batchMeshes(stone)
  stone.children.forEach((o) => {
    o.castShadow = true
    o.receiveShadow = true
  })
  build(limestone, mineral('block', 0xffffff))
  build(shadowline, paint(0xffffff, 0.537, 0.289))
  build(top, paint(0xffffff, 0.84, 0.313))
  build(fins, mineral('block', 0xffffff), false)
}
