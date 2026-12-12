import * as T from '../../assets/vendor/three.js'
export { cyclist } from './rider.js'
import {
  C,
  add,
  bar,
  batchMeshes,
  cells,
  cyl,
  group,
  lines,
  marker,
  paint,
  random,
  shadow,
  tau
} from './geometry.js'

export function junction(
  g,
  { z = -15, center = -1.85, crossing = true, details = true, signals = false, weather = 0, planting = true } = {}
) {
  const street = group(g)
  const deck = [],
    markings = [],
    furniture = [],
    trees = []
  const lineColor = 0x758c9f,
    curb = 0x293e51,
    amber = 0xae773f
  const d = crossing ? 4.25 : 0
  deck.push([[center, -0.18, z - (details ? 47 : 0)], [8.5, 0.32, details ? 174 : 80], 0x152232])
  if (crossing) deck.push([[center, -0.17, z], [79, 0.32, 8.5], 0x152232])
  for (const sign of [-1, 1]) {
    const x = center + sign * 4.25
    if (details) {
      const back = z - d - 29 - 48
      deck.push([[x + sign * 1.55, -0.041, back], [3.1, 0.33, 96], 0x203141])
      deck.push([[x + sign * 0.08, 0.07, back], [0.16, 0.16, 96], curb])
      markings.push([[x - sign * 0.37, 0.003, back], [0.082, 0.01, 96], lineColor])
      markings.push([[center + sign * 0.095, 0.002, back], [0.057, 0.008, 96], amber])
      for (let j = 0; j < 5; j++) {
        const at = z - d - 2.35 - j * 6.9
        markings.push([[x - sign * 0.603, 0.015, at], [0.288, 0.012, 0.548], 0x0d1724])
        for (let k = -2; k <= 2; k++)
          markings.push([[x - sign * 0.603, 0.024, at + 0.093 * k], [0.288, 0.008, 0.024], curb])
      }
    }
    for (const end of [-1, 1]) {
      const middle = z + end * (d + 14.5)
      deck.push([[x + sign * 1.55, -0.041, middle], [3.1, 0.33, 29], 0x203141])
      deck.push([[x + sign * 0.08, 0.07, middle], [0.16, 0.16, 29], curb])
      markings.push([[x - sign * 0.37, 0.003, middle], [0.082, 0.01, 29], lineColor])
      markings.push([
        [center + sign * 0.095, 0.002, middle + end * (crossing ? 1.6 : 0)],
        [0.057, 0.008, crossing ? 25.8 : 29],
        amber
      ])
      if (crossing) {
        deck.push([[x + sign * 17.6, -0.041, z + end * (d + 1.55)], [29, 0.33, 3.1], 0x203141])
        deck.push([[x + sign * 17.6, 0.065, z + end * (d + 0.08)], [29.2, 0.16, 0.16], curb])
        markings.push([[x + sign * 14.5, 0.003, z + end * 3.88], [29, 0.01, 0.082], lineColor])
        markings.push([[x + sign * 16.5, 0.002, z + end * 0.095], [25, 0.008, 0.055], amber])
      }
      for (let k = 0; k < 12; k++) {
        markings.push([[x + sign * 1.6, 0.126, z + end * (d + k * 2.4)], [3, 0.006, 0.022], 0x435567])
      }
      if (details && planting) {
        for (let n = 0; n < 3; n++) {
          const depth = z + end * (d + 2 + n * 9.4)
          if (sign < 0 || n > 0) trees.push([x + sign * 1.49, 0.126, depth])
        }
      }
    }
    if (crossing) {
      for (let k = 0; k < 10; k++)
        markings.push([[center - 3.55 + k * 0.79, 0.01, z + sign * 5.62], [0.41, 0.015, 1.98], lineColor])
      markings.push([[center + sign * 1.98, 0.002, z + sign * 7.43], [3.5, 0.014, 0.19], 0xb0c1cd])
      for (let k = 0; k < 9; k++)
        markings.push([[center + sign * 5.69, 0.008, z - 3.25 + k * 0.81], [1.93, 0.01, 0.41], 0x61768b])
      if (signals) light(street, furniture, [x + sign * 0.51, 0.132, z - sign * 4.78], sign < 0)
    }
    for (let n = 0; n < 7; n++) {
      const middle = z + d + 1.9 + 4 * n
      markings.push([[x - sign * 0.61, 0.01, middle], [0.054, 0.006, 1.57], 0x4b6b86])
    }
  }
  cells(street, deck)
  cells(street, markings, 0.88)
  if (furniture.length) cells(street, furniture, 1, { lit: true })
  if (trees.length) grove(street, trees)
  if (details) blocks(street, z, center)
  if (weather > 0) {
    const rand = random(53)
    const rain = lines(
      street,
      Array.from({ length: 1600 }, () => {
        const x = rand() * 40 - 20,
          y = rand() * 16,
          z = -35 + rand() * 46
        return [
          [x, y, z],
          [x + 0.022, y - 0.175, z - 0.03]
        ]
      }),
      0x79beec,
      weather * 0.42
    )
    street.rain = rain
  }
  return street
}
function light(g, items, [x, y, z], back) {
  const s = back ? -1 : 1
  items.push([[x, y + 2.1, z], [0.085, 4.2, 0.085], 0x546d7c])
  items.push([[x, y + 0.24, z], [0.19, 0.48, 0.188], 0x293e51])
  items.push([[x, y + 3.8, z], [0.485, 1.29, 0.26], 0x101924])
  items.push([[x, y + 3.8, z - s * 0.12], [0.548, 1.365, 0.049], 0x415766])
  for (let i = 0; i < 3; i++) {
    const at = y + 4.15 - i * 0.35
    const lamp = marker(g, [x, at, z + s * 0.13], 0.133, i === 2 ? C.mint : 0x1a3342)
    lamp.scale.z = 0.42
    items.push([[x, at + 0.152, z + s * 0.184], [0.345, 0.032, 0.194], 0x172732])
    if (i === 2) {
      const glow = marker(g, [x, at, z + s * 0.162], 0.213, C.mint)
      glow.scale.z = 0.28
      glow.material.transparent = true
      glow.material.opacity = 0.094
      glow.material.depthWrite = false
    }
  }
}

// One instance buffer for the crowns and a single batched mesh for the trunks.
// Keep the palette muted so that feature colours remain easy to distinguish.
function grove(g, points) {
  const rand = random(3418),
    wood = paint(0x304251, 0.09, 0.78)
  const bark = group(g)
  const leaves = new T.IcosahedronGeometry(1, 1)
  const crowns = new T.InstancedMesh(leaves, paint(0xffffff, 0.06, 0.84, { flatShading: true }), points.length * 8)
  const temp = new T.Object3D(),
    colour = new T.Color()
  const palette = [0x164b50, 0x1d5050, 0x16464b, 0x205253, 0x235559]
  let i = 0
  for (const [x, y, z] of points) {
    const h = 1.94 + rand() * 0.6
    cyl(bark, [x, y + h / 2, z], 0.059, h, wood, 8, 0.107)
    shadow(g, [x, 0.137, z], 3.02, 2.32, 0.48)
    for (let j = 0; j < 8; j++) {
      const a = (j * tau) / 7
      const r = j === 7 ? 0 : 0.47 + rand() * 0.18
      const dx = Math.sin(a) * r,
        dz = Math.cos(a) * r
      const yc = h + (j === 7 ? 0.83 : rand() * 0.38)
      const size = 0.534 + rand() * 0.21
      if (j % 2 === 0) bar(bark, [x, y + 1.34, z], [x + dx, y + yc, z + dz], 0.035, wood, 7)
      temp.position.set(x + dx, y + yc, z + dz)
      temp.scale.set(size, size * (1 + rand() * 0.43), size * 0.91)
      temp.rotation.set(0.1 + rand() * 0.55, a, rand() * 0.3 - 0.15)
      temp.updateMatrix()
      crowns.setMatrixAt(i, temp.matrix)
      crowns.setColorAt(i, colour.set(palette[Math.floor(rand() * palette.length)]))
      i++
    }
  }
  batchMeshes(bark)
  add(g, crowns)
}

function blocks(g, z, center) {
  const rand = random(31999),
    volumes = [],
    windows = [],
    edges = []
  for (const s of [-1, 1]) {
    let i = 0
    for (let j = 0; j < 8; j++) {
      const w = 6 + rand() * 4,
        l = 5 + rand() * 6,
        h = 5.33 + rand() * 10.4
      const x = center + s * (7.65 + w / 2),
        d = z - 7.7 - i - l / 2
      const a = x - s * (w / 2 + 0.015),
        b = d + l / 2 + 0.015
      const masonry = j % 2 ? 0x1c2f3d : 0x192c3c
      volumes.push([[x, h / 2, d], [w, h, l], masonry])
      const parapet = 0x2c4454
      volumes.push([[x, h + 0.073, d], [w + 0.116, 0.149, l + 0.132], parapet])
      volumes.push([[x + s * 0.57, h + 0.536, d + 0.41], [w * 0.54, 0.95, l * 0.46], 0x243d4f])
      for (const sign of [-1, 1]) {
        volumes.push([[x - s * 1.51, h + 0.366, d + sign * l * 0.24], [1.25, 0.63, 1.36], parapet])
      }
      // Set-back facade lights, entrance, canopy and ground-floor glazing.
      windows.push([[a, 1.29, d], [0.035, 2.1, l - 0.81], 0x2a5260])
      volumes.push([[a, 2.45, d], [0.731, 0.13, l - 0.6], parapet])
      for (let k = 0; k <= 4; k++) {
        const at = d + ((k - 2) * (l - 0.792)) / 4
        volumes.push([[a, 1.31, at], [0.101, 2.28, 0.132], masonry])
      }
      for (const u of [1, 2, 3])
        windows.push([[a - s * 0.218, 2.36, d + ((u - 2) * (l - 0.82)) / 4], [0.095, 0.056, 0.47], 0xb4ae87])
      if (!j) {
        windows.push([[x, 1.42, b], [w - 0.821, 1.97, 0.081], 0x2a4857])
        volumes.push([[x, 2.45, b], [w - 0.421, 0.18, 0.644], 0x324d5d])
        const pane = (w - 0.821) / 5
        for (let q = 0; q <= 5; q++) volumes.push([[x + (q - 2.5) * pane, 1.416, b], [0.11, 2.117, 0.137], masonry])
      }
      for (let y = 3.97; y < h - 0.67; y += 2.55) {
        for (let t = 1; t < l - 0.65; t += 1.62) {
          windows.push([[a, y, d - l / 2 + t], [0.03, 1.123, 1.082], rand() < 0.042 ? 0x9b835a : 0x2c4659])
        }
        volumes.push([[a, y - 0.644, d], [0.133, 0.087, l - 0.55], parapet])
        if (!j)
          for (let t = 1; t < w - 0.77; t += 1.53)
            windows.push([[x - w / 2 + t, y, b], [0.962, 1.094, 0.043], 0x3a5567])
      }
      edges.push(
        [
          [a, 0, b],
          [a, h, b]
        ],
        [
          [a, h, b],
          [a, h, d - l / 2]
        ],
        [
          [a, h, b],
          [x + (s * w) / 2, h, b]
        ]
      )
      i += l + 0.95
    }
  }
  cells(g, volumes)
  cells(g, windows, 0.77)
  lines(g, edges, 0x4c6c82, 0.54)
}

export { lorry } from './truck.js'
