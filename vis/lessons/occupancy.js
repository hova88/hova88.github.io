import { surfaceVoxels } from './surface-voxels.js'
import { plate, sweep } from '../engine/diagram.js'
import { radiograph } from '../engine/vehicle.js'
import {
  C,
  ink,
  paint,
  samples,
  cells,
  frame,
  lines,
  grid,
  cyl,
  ring,
  stroke,
  lerp,
  ease,
  shadow
} from '../engine/geometry.js'
import { direct, exhibit } from '../engine/stage.js'
import { lorry } from '../engine/street.js'
import { report, tint, pct, f, animatePath, reflectedFrame, pulse } from '../engine/illustrate.js'

const step = 0.4
const occupied = (i, j) =>
  (Math.abs(i) <= 3 && j >= 18 && j <= 34) || (Math.abs(i) <= 2 && j >= 40 && j <= 41)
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

const widths = [0.2, 0.4, 0.8]
let grids
function voxelTruck(option) {
  const size = widths[option],
    m = exhibit([5.21, 3.69, -14.15], [0, 1.49, 0]),
    g = m.root
  direct(
    m,
    [0, [6.55, 2.28, -8.53], [-2.54, 1.395, -0.49]],
    [0.094, [5.41, 1.61, -9.57], [-2.54, 1.35, -0.55]],
    [0.277, [5.8, 4.16, -14.76]],
    [0.58],
    [1, [3.1, 1.68, -13.275], [0, 1.267, -0.45]]
  )
  sweep(g, [0, -0.37, 0], 11, 0.75)
  grid(g, [0, -0.03, 0], 40, 0.5, C.ice, 0.22)
  const truck = lorry(g, [-2.54, 0, 0])
  frame(g, [-2.54, 1.58, 0], [2.53, 3.16, 7], C.amber)
  grids ??= widths.map((width) => surfaceVoxels(truck, width))
  const { points, triangles } = grids[option]
  const blocks = points.map((pos) => {
    const [, y, z] = pos
    const body = z < -1.71 ? 0x33505a : 0x516b71
    const color = y < 0.77 ? tint(0x4c3931, C.amber, y / 0.98) : tint(body, C.ice, (y - 0.77) / 2.64)
    return [pos, Array(3).fill(size * 0.884), color]
  })
  m.trace = {
    title: '同一辆卡车，三种格宽',
    head: ['格宽', '每格体积', '表面相交格', '外层格'],
    rows: grids.map(({ points, touched }, j) => [
      f(widths[j], 1) + ' m',
      f(widths[j] ** 3, 3) + ' m³',
      touched,
      points.length
    ]),
    selected: option,
    note:
      '用车身与轮组的 ' +
      triangles.toLocaleString('en-US') +
      ' 个三角面逐个测试相交，再从车外逐格标出空气。空气只穿过共用一个面的空格。画面只保留紧挨外部空气的那层体素。格宽减半，填满相同体积所需的格数变成八倍，表层的格数另计。'
  }
  const vox = samples(g, blocks, 1, { edge: 0.34, shade: 1.04 })
  const contact = shadow(g, [2.26, 0.012, 0], 4.65, 9.21, 0.92)
  vox.position.x = 2.26
  m.label([-3.15, 3.3, -2], '3D 框', C.amber)
  m.label(() => (vox.visible && vox.position.x > 2 ? [2.25, 3.37, -2] : null), '表面体素', C.ice)
  // Keep the first sentence on the truck. At the word “gap”, a sample of
  // its shell separates from the source, preserving its metre scale.
  let lastSplit
  vox.frustumCulled = false
  m.animate((t) => {
    const split = ease((t - 0.129) / 0.121)
    vox.visible = contact.visible = split > 0
    contact.position.x = vox.position.x = lerp(-2.54, 2.26, split)
    contact.scale.x = 0.2 + 0.8 * split
    const attr = vox.instanceMatrix
    if (lastSplit === split) return
    for (let i = 0; i < blocks.length; i++) {
      const progress = ease((split - 0.22 * (0.5 + points[i][2] / 8)) / 0.76)
      const side = blocks[i][1][0] * Math.max(0.0001, progress)
      const start = i * 16
      attr.array[start] = attr.array[start + 5] = attr.array[start + 10] = side
    }
    attr.needsUpdate = true
    lastSplit = split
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
      ['车身表面', C.ice]
    ]
  )
}
// A polished dark optical barrel, shared between the two viewpoints.
function emitter(g, [x, y, z], color) {
  const metal = paint(0x8d9193, 0.89, 0.26)
  const glass = paint(0x192526, 0.4, 0.13)
  cyl(g, [x, y, z], 0.219, 0.355, glass, 48)
  for (const sign of [-1, 1]) {
    cyl(g, [x, y + sign * 0.177, z], 0.232, 0.052, metal, 48)
    cyl(g, [x, y + sign * 0.137, z], 0.227, 0.012, ink(color), 48)
  }
  cyl(g, [x, y, z], 0.223, 0.039, ink(color), 48)
  cyl(g, [x, 0.067, z], 0.295, 0.093, metal, 48)
  cyl(g, [x, y * 0.5, z], 0.04, y, metal)
  shadow(g, [x, 0.004, z], 1.25, 1.159, 0.91)
}
function section(x) {
  const m = exhibit([18.4, 11.2, 2.26], [0, 1.08, -9.46]),
    g = m.root
  direct(m, [0, [14.38, 7.195, 7.9]], [0.529], [1, [19.27, 10.68, -5.251]])
  sweep(g, [0, -0.36, -10], 15, 0.56)
  grid(g, [0, -0.07, -10], 68, 0.4, C.gray, 0.31)
  radiograph(lorry(g, [0, 0, -10.4], 0, [2.8, 3.24, 6.8]), C.ice)
  const src = [x, 1.52, 0],
    index = Math.round(x / step)
  const first = Array.from({ length: 48 }, (_, i) => i + 1).find((j) => occupied(index, j)) || 49
  const last = [x, 1.52, -(first - 0.5) * step]
  reflectedFrame(m, [0, 1.62, -10.4], [2.8, 3.24, 6.8], C.ice, 0, 0.56, 0.038)
  reflectedFrame(m, [0, 1.25, -16.2], [2, 2.5, 0.8], C.gray, 0, 0.85, 0.16)
  const list = []
  for (let j = 1; j < 49; j++)
    list.push([xyz(index, j, 1.52), [0.36, 0.36, 0.36], j < first ? C.ice : j === first ? C.amber : 0x4c5465])
  samples(g, list, 1, { edge: 0.53 })
  emitter(g, src, C.white)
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
    m = measuring
      ? exhibit([18.58, 19.24, 2.23], [0, 0.46, -9.72])
      : exhibit([14.76, 22.38, 10.8], [1.37, 0.81, -8.53]),
    g = m.root
  m.angle = 36.6
  direct(m, [0, [12.631, 25.843, 10.882]], [1])
  sweep(g, [0, -0.527, -10], 20, 0.27)
  plate(g, [0, -0.03, -9.8], 11.93, 19.53, 0.264, 0.07)
  shadow(g, [0, -0.324, -9.8], 24, 34, 0.78)
  const palette = measuring ? [C.mint, C.purple, C.amber] : [C.ice, C.amber, C.gray]
  const tiles = [],
    hints = []
  for (const p of states) {
    const { i, j, seen, solid, predicted } = p
    let h = seen ? 0.058 : 0.35,
      c = seen ? 0x5b7981 : 0x333436
    if (solid && seen) {
      c = C.amber
      h = 1.38
    }
    if (solid) hints.push([xyz(i, j, 1.59), [0.364, 0.044, 0.364], 0xb4b4a1])
    if (measuring) {
      c = predicted ? (solid ? C.mint : C.purple) : solid ? C.amber : 0x25282a
      h = predicted || solid ? 0.89 : 0.048
      if (!all && !seen) {
        c = predicted ? 0x534b63 : 0x343234
        h = 0.19
      }
    }
    tiles.push([xyz(i, j, h / 2), [0.377, h, 0.377], c])
  }
  samples(g, tiles, 1, { edge: 0.136 })
  frame(g, [0, 0.824, -10.4], [2.8, 1.65, 6.8], C.white, 0.59, 0.16)
  frame(g, [0, 0.824, -16.2], [2, 1.65, 0.8], C.white, 0.59, 0.16)
  if (!measuring) {
    cells(g, hints, 0.19)
    for (const s of new Set([0, shift])) {
      const src = [s, 1.18, 0]
      const c = s ? C.mint : C.ice
      emitter(g, src, c)
      ring(g, [s, 0.082, 0], 0.66, 0.032, c)
      pulse(m, [s, 0.087, 0], c, 1.73, 3)
      const rays = []
      for (let i = -14; i <= 14; i += 2) {
        const line = traverse(Math.round(s / step), 0, i, 48)
        const [x, j] = line.find(([x, j]) => occupied(x, j)) || line.at(-1)
        rays.push([src, xyz(x, j, 1.18)])
      }
      lines(g, rays, c, 0.49)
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
  return [
    () => voxelTruck(v[0]),
    () => section(v[1]),
    () => coverage(v[2]),
    () => coverage(v[2], v[3] === 1)
  ][step]()
}
