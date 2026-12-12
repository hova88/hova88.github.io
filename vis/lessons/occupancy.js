import { C, ink, cells, frame, lines, grid, cyl, ring, stroke, lerp, ease } from '../engine/geometry.js'
import { exhibit } from '../engine/stage.js'
import { lorry } from '../engine/street.js'
import { report, tint, pct, f, animatePath, reflectedFrame, pulse } from '../engine/illustrate.js'

const step = 0.4
const occupied = (i, j) => (Math.abs(i) <= 3 && j >= 18 && j <= 34) || (Math.abs(i) <= 2 && j >= 40 && j <= 41)
const xyz = (i, j, h = 0.13) => [i * step, h, -j * step]

// Amanatides–Woo traversal on cell centres. Cross both axes on a corner.
export function traverse(x0, y0, x1, y1) {
  const dx = x1 - x0,
    dy = y1 - y0,
    sx = Math.sign(dx),
    sy = Math.sign(dy)
  const tx = dx ? 1 / Math.abs(dx) : Infinity,
    ty = dy ? 1 / Math.abs(dy) : Infinity
  let tX = tx / 2,
    tY = ty / 2,
    x = x0,
    y = y0
  const path = []
  for (let i = 0; i <= Math.abs(dx) + Math.abs(dy); i++) {
    path.push([x, y])
    if (x === x1 && y === y1) break
    const crossX = tX <= tY + 1e-9,
      crossY = tY <= tX + 1e-9
    if (crossX) {
      x += sx
      tX += tx
    }
    if (crossY) {
      y += sy
      tY += ty
    }
  }
  return path
}
export function slice(shift = 0) {
  const sources = shift ? [0, Math.round(shift / step)] : [0]
  const observed = new Set(),
    states = []
  for (const x of sources)
    for (let i = -14; i <= 14; i++)
      for (let j = 1; j <= 48; j++) {
        for (const [a, b] of traverse(x, 0, i, j)) {
          observed.add(a + ',' + b)
          if (occupied(a, b)) break
        }
      }
  for (let i = -14; i <= 14; i++)
    for (let j = 1; j <= 48; j++) {
      const seen = observed.has(i + ',' + j),
        solid = occupied(i, j)
      // Synthetic decoder: partly fills in the hidden body, misses the barrier,
      // and predicts a protruding strip just outside the truck.
      const predicted = (Math.abs(i) <= 4 && j >= 18 && j <= 32) || (i === -3 && j === 17)
      states.push({ i, j, solid, seen, predicted })
    }
  return states
}
export function scoreMask(states, all = false) {
  let tp = 0,
    fp = 0,
    fn = 0,
    valid = 0
  for (const cell of states) {
    if (!all && !cell.seen) continue
    valid++
    if (cell.solid && cell.predicted) tp++
    else if (cell.predicted) fp++
    else if (cell.solid) fn++
  }
  return { tp, fp, fn, valid, iou: tp / (tp + fp + fn) }
}

function voxelTruck(option) {
  const size = [0.2, 0.4, 0.8][option],
    m = exhibit([9.87, 8.12, 13.44], [0, 1.17, 0]),
    g = m.root
  grid(g, [0, -0.03, 0], 40, 0.5, 0x3d5b74, 0.44)
  lorry(g, [-2.54, 0, 0])
  frame(g, [-2.54, 1.58, 0], [2.53, 3.16, 7], C.amber)
  const blocks = []
  const shape = (i, j, k) => {
    const x = (i + 0.5) * size,
      y = (j + 0.5) * size,
      z = (k + 0.5) * size
    if (Math.abs(z) > 3.5 || Math.abs(x) > 1.26 || y < 0) return false
    if (y > 0.7 && y < 3.15 && z > -1.71) return 'box'
    if (y > 0.4 && y < 2.66 && z <= -1.71) return 'cab'
    if (Math.abs(x) > 0.76 && (Math.abs(z + 2.56) < 0.43 || Math.abs(z - 2.25) < 0.83) && y < 0.83) return 'wheel'
    return false
  }
  for (let i = -8; i <= 8; i++)
    for (let j = 0; j * size < 3.2; j++)
      for (let k = -18; k < 18; k++) {
        const part = shape(i, j, k)
        if (!part) continue
        const surface = [
          [1, 0, 0],
          [-1, 0, 0],
          [0, 1, 0],
          [0, -1, 0],
          [0, 0, 1],
          [0, 0, -1]
        ].some(([x, y, z]) => !shape(i + x, j + y, k + z))
        if (!surface) continue
        const pos = [(i + 0.5) * size, (j + 0.5) * size, (k + 0.5) * size]
        const color = part === 'box' ? tint(0x167698, C.ice, pos[1] / 3.19) : part === 'cab' ? 0x408bba : C.amber
        blocks.push([pos, Array(3).fill(size * 0.884), color])
      }
  const vox = cells(g, blocks, 1, { lit: true })
  vox.position.x = 2.26
  m.label([-3.15, 3.3, -2], '3D 框', C.amber)
  m.label([2.25, 3.37, -2], '表面体素', C.ice)
  m.animate((t) => {
    vox.position.x = lerp(-2.54, 2.26, ease(t * 2.66 + 0.29))
  })
  return report(
    m,
    [
      ['表面体素数', blocks.length],
      ['单格容积', f(size ** 3, 3) + ' m³'],
      ['格宽', f(size, 1) + ' m']
    ],
    'V = Δx · Δy · Δz',
    [
      ['包围框', C.amber],
      ['货厢表面', C.ice]
    ]
  )
}
function section(x) {
  const m = exhibit([20.7, 13.52, 1.05], [0, 0.73, -9.81]),
    g = m.root
  grid(g, [0, -0.07, -10], 50, 0.5, 0x4a6380, 0.39)
  const src = [x, 1.52, 0],
    index = Math.round(x / step)
  const first = Array.from({ length: 48 }, (_, i) => i + 1).find((j) => occupied(index, j)) || 49
  const last = [x, 1.52, -(first - 0.5) * step]
  reflectedFrame(m, [0, 1.62, -10.4], [2.8, 3.24, 6.8], C.gray, 0, 0.9, 0.1)
  reflectedFrame(m, [0, 1.25, -16.2], [2, 2.5, 0.8], C.gray, 0, 0.85, 0.16)
  const list = []
  for (let j = 1; j < 49; j++)
    list.push([xyz(index, j, 1.52), [0.36, 0.36, 0.36], j < first ? C.ice : j === first ? C.amber : 0x4c5465])
  cells(g, list, 0.88)
  cyl(g, src, 0.218, 0.33, ink(C.white))
  stroke(g, [src, last], C.white, 1)
  if (first < 49) stroke(g, [last, [x, 1.52, -19.2]], C.gray, 0.85, 0.12)
  animatePath(m, [src, last], C.white, 0.135, 3)
  m.label(src, '光源', C.white, [2, -13])
  m.label([x, 1.95, -first * step], first <= 48 ? '首次返回' : '穿出范围', C.amber)
  return report(
    m,
    [
      ['穿过', first - 1 + ' 格'],
      ['命中', first <= 48 ? '1 格' : '0 格'],
      ['未知', Math.max(0, 48 - first) + ' 格']
    ],
    '48 = 空闲 + 命中 + 未知',
    [
      ['空闲', C.ice],
      ['占用', C.amber],
      ['未知', C.gray]
    ]
  )
}
function coverage(shift, all) {
  const measuring = all !== undefined
  const states = slice(shift),
    m = exhibit([14.3, 23.89, 10.3], [1.37, 0, -8.53]),
    g = m.root
  const palette = measuring ? [C.mint, C.purple, C.amber] : [C.ice, C.amber, C.gray]
  const tiles = [],
    hints = []
  for (const p of states) {
    const { i, j, seen, solid, predicted } = p
    let h = seen ? 0.058 : 0.35,
      c = seen ? 0x1e6480 : 0x435165
    if (solid && seen) {
      c = C.amber
      h = 1.38
    }
    if (solid) hints.push([xyz(i, j, 1.59), [0.364, 0.044, 0.364], 0xb4b4a1])
    if (measuring) {
      c = predicted ? (solid ? C.mint : C.purple) : solid ? C.amber : 0x253c54
      h = predicted || solid ? 0.89 : 0.048
      if (!all && !seen) {
        c = predicted ? 0x594e75 : 0x31374b
        h = 0.19
      }
    }
    tiles.push([xyz(i, j, h / 2), [0.377, h, 0.377], c])
  }
  cells(g, tiles, 1, { lit: true })
  frame(g, [0, 0.824, -10.4], [2.8, 1.65, 6.8], C.white, 0.59, 0.16)
  frame(g, [0, 0.824, -16.2], [2, 1.65, 0.8], C.white, 0.59, 0.16)
  if (!measuring) {
    cells(g, hints, 0.19)
    for (const s of [0, shift]) {
      const src = [s, 1.18, 0]
      const c = s ? C.mint : C.ice
      cyl(g, src, 0.23, 0.32, ink(c))
      ring(g, [s, 0.082, 0], 0.66, 0.032, c)
      pulse(m, [s, 0.087, 0], c, 1.73, 3)
      const rays = []
      for (let i = -14; i <= 14; i += 2) {
        const line = traverse(Math.round(s / step), 0, i, 48)
        const [x, j] = line.find(([x, j]) => occupied(x, j)) || line.at(-1)
        rays.push([src, xyz(x, j, 1.18)])
      }
      lines(g, rays, c, 0.64)
      animatePath(m, rays[7], c, 0.093, 3)
    }
    const hidden = states.filter((p) => !p.seen).length
    m.label([-1.46, 1.69, -10], '卡车截面', C.amber)
    m.label([0, 1.68, -16.2], '路障', C.white)
    return report(
      m,
      [
        ['已观测', states.length - hidden],
        ['未观测', hidden],
        ['路障可见格', states.filter((p) => p.j >= 40 && p.solid && p.seen).length]
      ],
      'M = M₁ ∪ M₂',
      [
        ['已观察', C.ice],
        ['命中', C.amber],
        ['未知', C.gray]
      ]
    )
  }
  const score = scoreMask(states, all)
  m.label([0, 1.73, -10.4], all ? '全部计分' : '按可见性计分', C.white)
  m.label([-1.63, 1.1, -7.43], '误报', C.purple)
  pulse(m, [0, 0.97, -7.3], C.mint, 2.21, 2)
  m.trace = {
    title: '同一份预测，两种评价范围',
    head: ['范围', '格数', '命中', '误报', '漏检', 'IoU'],
    rows: [false, true].map((includeAll) => {
      const r = scoreMask(states, includeAll)
      return [includeAll ? '全部' : '已观测', r.valid, r.tp, r.fp, r.fn, pct(r.iou)]
    }),
    selected: all ? 1 : 0,
    note: '只改变计分掩码，预测保持不变。真空闲且预测为空闲的格子不计入占用交并比的分母。'
  }
  return report(
    m,
    [
      ['参与格数', score.valid],
      ['命中 / 误报 / 漏检', score.tp + ' / ' + score.fp + ' / ' + score.fn],
      ['IoU', pct(score.iou)]
    ],
    'IoU = ' + score.tp + ' / ' + (score.tp + score.fp + score.fn),
    [
      ['命中', palette[0]],
      ['误报', palette[1]],
      ['漏检', palette[2]]
    ]
  )
}
export function occ3d(step, v) {
  return [() => voxelTruck(v[0]), () => section(v[1]), () => coverage(v[2]), () => coverage(v[2], v[3] === 1)][
    step
  ]()
}
