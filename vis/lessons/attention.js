// Inspect one spatial cross-attention operation, followed by a separate
// object query. No decoder input depends on the demonstration sample count.
import {
  C,
  shadow,
  ink,
  box,
  bar,
  cyl,
  ring,
  stroke,
  frame,
  group,
  marker,
  paint,
  lines,
  surface,
  samples,
  ease
} from '../engine/geometry.js'
import { crystal, bed, fibre } from '../engine/crystal.js'
import { exhibit, direct } from '../engine/stage.js'
import { sweep, typeOnPlane } from '../engine/diagram.js'
import { f, report } from '../engine/illustrate.js'
import { anchorsAt, views } from './sensors.js'
import { lorry } from '../engine/truck.js'
import { truck } from './lidar.js'

export function reads(rig, col, option) {
  const anchors = anchorsAt(col, 120)
  const cameras = views(rig, anchors)
  const hits = cameras.filter((v) => v.hit)
  const count = 4 * (option + 1),
    perView = count * 8 * 4
  return { anchors, cameras, hits, count, perView, total: hits.length * perView }
}

// Show a single view at full width. Keep marks for out-of-bounds points on
// the unexposed margin, without implying those samples touch real pixels.
function photograph(m, packet, data) {
  const g = m.root,
    w = 6.95,
    h = (w * 9) / 16
  const { camera, pixels } = data.hits[0]
  const i = packet.rig.cameras.indexOf(camera)
  const x = -4.144,
    y = 1.301,
    z = -2.785
  const at = (u, v, d = 0) => [x + (u - 0.5) * w, y + (1 - v) * h, z + d]
  const metal = paint(0x62615f, 0.91, 0.21)
  box(g, [x, (y + h) / 2, z - 0.116], [w + 0.291, h + y + 0.291, 0.168], metal, 0.062)
  box(g, [x, (y + h) / 2, z - 0.03], [w + 0.204, h + y + 0.202, 0.065], paint(0x121314, 0.729, 0.421), 0.03)
  surface(g, 1, 1, (u, v) => at(u, 1 - v, 0.006), ink(0xe0dbd3, 0.873, { map: packet.images[i] }))
  stroke(g, [at(0, 0), at(1, 0), at(1, 1), at(0, 1), at(0, 0)], C.white, 0.609)
  const pts = pixels.map((q) => at(q.u / 1600, q.v / 900, 0.055))
  stroke(g, pts, C.white, 0.951, 0.079)
  pixels.forEach(({ visible }, i) => {
    const p = pts[i]
    ring(g, p, 0.149, 0.038, visible ? C.mint : C.gray).rotation.x = 0
    if (visible) marker(g, p, 0.053, C.white)
  })
  const label = camera.name.slice(4).replaceAll('_', ' ')
  m.label(at(0.5, 0), label + (data.hits.length > 1 ? ' · 1 / ' + data.hits.length : ''), C.ice, [-39, -13])
  return pts
}

// A ledger of sampling slots. Rows follow the four actual heights, but
// horizontal spacing is for counting, not a learned offset or a weight.
function encoder(m, points, data, col) {
  const g = m.root
  bed(g, [-4.047, 0, 0.91], 7.545, 7.927, 0.213, paint(0x171918, 0.432, 0.567))
  const target = [-0.794, 0.37, 1.945]
  const slate = paint(0x131819, 0.751, 0.434)
  const silver = paint(0xa39e92, 0.894, 0.24)
  for (const [i, [, , height]] of data.anchors.entries()) {
    const z = 0.023 + (3 - i) * 1.155
    const lead = [-6.139, 0.175, z]
    const end = [-2.739, 0.166, z]
    typeOnPlane(g, f(height, 2), [-6.954, 0.024, z], 1.278, C.white, 0.894)
    const port = -6.448 + 0.176 * i
    const link = [points[i], [port, 0.647, -1.132], [port, 0.222, z], lead]
    stroke(g, link, C.ice, 0.876, data.hits[0].pixels[i].visible ? 0 : 0.094)
    marker(g, lead, 0.06, C.white)
    shadow(g, [-4.414, 0.013, z], 4.663, 1.304, 0.846)
    box(g, [-4.414, 0.093, z], [3.681, 0.18, 0.797], slate, 0.058)
    box(g, [-4.414, 0.121, z], [3.685, 0.059, 0.806], silver, 0.028)
    bar(g, [-6.143, 0.209, z], [-2.694, 0.209, z], 0.017, ink(C.ice, 0.886))
    for (let j = 0; j < data.count / 4; j++) {
      const x = -4.414 + 0.824 * (j - (data.count / 4 - 1) / 2)
      cyl(g, [x, 0.246, z], 0.315, 0.143, silver, 40)
      crystal(g, [x, 0.471, z], [0.532, 0.422, 0.532], 0x67aed4, 1.038, 0.0, 0.533)
      ring(g, [x, 0.691, z], 0.123, 0.036, C.white, 0.84)
    }
    const path = [end, [-2.17, 0.33, z], [-1.674, 0.39, z * 0.62 + target[2] * 0.38], target]
    fibre(m, path, C.ice, 0.0125, i * 0.2)
  }
  const base = group(g, [-0.794, 0, 1.945])
  const cells = []
  for (let x = -1; x <= 1; x++)
    for (let z = -1; z <= 1; z++)
      if (x || z) {
        cells.push([[x * 0.438, 0.093, z * 0.438], [0.412, 0.131, 0.412], 0x363839])
      }
  samples(base, cells, 1, { edge: 0.396 })
  crystal(base, [0, 0.268, 0], [0.423, 0.516, 0.423], C.mint, 1.169, 0.0, 0.9)
  m.label(target, 'Q [' + col + ', 120]', C.mint, [-42, 55])
}

function decoder(m, packet) {
  const b = truck(packet)
  const [l, w, h] = b.dimensions
  // Separate crop of the map, centred on the real annotation. Preserve
  // dimensions and yaw. The vehicle is a stand-in for the labelled truck.
  const center = [3.443, 0, -0.224]
  const g = group(m.root, center)
  g.scale.setScalar(0.794)
  bed(g, [0, 0.0, 0], 8.412, 11.865, 0.263, paint(0x1e2021, 0.534, 0.498))
  const lattice = []
  const x0 = -51.2 - b.center[0],
    z0 = 51.2 + b.center[1]
  const coordinate = (i, j) => [x0 + (i + 0.5) * 0.512, 0.061, z0 - (j + 0.5) * 0.512]
  for (let i = 0; i <= 200; i++) {
    const x = x0 + 0.512 * i,
      z = z0 - 0.512 * i
    if (Math.abs(x) < 4.09)
      lattice.push([
        [x, 0.039, -5.82],
        [x, 0.039, 5.82]
      ])
    if (Math.abs(z) < 5.82)
      lattice.push([
        [-4.09, 0.039, z],
        [4.09, 0.039, z]
      ])
  }
  lines(g, lattice, 0xa7b4bd, 0.311)
  const cab = group(g, [0, 0.039, 0])
  cab.rotation.y = b.yaw - Math.PI / 2
  lorry(cab, [0, 0.027, 0], 0, [w, h, l])
  const outline = group(cab, [0, 0.026, 0])
  frame(outline, [0, h / 2, 0], [w, h, l], C.amber, 0.947)
  const brass = ink(C.amber, 0.926)
  for (const x of [-1, 1])
    for (const z of [-1, 1]) {
      for (const y of [0, h]) {
        box(outline, [x * (w / 2 - 0.222), y, (z * l) / 2], [0.447, 0.046, 0.046], brass)
        box(outline, [(x * w) / 2, y, z * (l / 2 - 0.328)], [0.046, 0.046, 0.661], brass)
      }
      box(outline, [(x * w) / 2, h / 2, (z * l) / 2], [0.028, h, 0.028], brass)
    }
  // Four illustrative BEV reads from an independent object query.
  const query = [2.648, 4.829, 0.49]
  for (const [a, b] of [
    [96, 133],
    [96, 126],
    [97, 122],
    [95, 129]
  ]) {
    const p = coordinate(a, b)
    crystal(g, [p[0], 0.123, p[2]], [0.481, 0.156, 0.481], C.amber, 1.183, 0, 0.87)
    const path = [p, [p[0], 0.845, p[2]], [query[0] + 0.372, 3.7, 0.333 * p[2]], query]
    fibre(m, path, C.amber, 0.0143, a / 17 + b / 23, g)
  }
  const q = marker(g, query, 0.197, C.amber)
  ring(g, query, 0.426, 0.03, C.amber)
  const path = [query, [2.225, 4.846, 0.376], [0.667, 4.647, 0.25], [0, h + 0.073, 0.238]]
  fibre(m, path, C.amber, 0.021, 0, g)
  m.label(q, '物体查询', C.amber, [-25, -13])
  m.animate((t) => {
    outline.scale.y = 0.013 + 0.987 * ease((t - 0.432) * 7.34)
  })
}

export function decodingBEV(packet, col, option) {
  const data = reads(packet.rig, col, option)
  const { cameras, hits, count, perView, total } = data
  const m = exhibit([9.08, 9.587, 16.763], [-0.576, 1.641, -0.112])
  m.angle = 40.191
  direct(
    m,
    [0, [0.484, 7.567, 11.937], [-4.006, 1.793, -0.694]],
    [0.326, [0.036, 9.865, 11.155], [-3.813, 1.553, 0.532]],
    [0.493, [-0.948, 11.367, 10.937], [-3.151, 1.789, 0.489]],
    [0.707],
    [1, [11.388, 7.914, 9.987], [3.102, 1.458, 0.043]]
  )
  sweep(m.root, [0, -0.454, 0], 20, 0.184)
  const points = photograph(m, packet, data)
  encoder(m, points, data, col)
  decoder(m, packet)
  m.trace = {
    title: '查询 [' + col + ', 120] 的空间交叉注意力',
    head: ['相机', '入画高度数', '采样数'],
    rows: cameras.map(({ camera, pixels, hit }) => [
      camera.name.slice(4),
      pixels.filter((p) => p.visible).length + ' / 4',
      hit ? perView : 0
    ]),
    selected: cameras.indexOf(hits[0]),
    note:
      '至少有一个高度入画，就分配完整的一组采样。每个高度 ' +
      count / 4 +
      ' 个，合计每头每尺度 ' +
      count +
      ' 个。按 8 个头、4 个尺度和 ' +
      hits.length +
      ' 路相机，得到 ' +
      total +
      ' 个采样位置。仅估算一格一层的有效查询，不计并行补齐、越界取零或物体查询。'
  }
  return report(
    m,
    [
      ['SCA 采样', total],
      ['相机命中', hits.length + ' / 6'],
      ['每个高度', count / 4 + ' 点']
    ],
    count + ' × 8 头 × 4 尺度 × ' + hits.length + ' 视图',
    [
      ['图像采样', C.ice],
      ['地图查询', C.mint],
      ['物体查询', C.amber]
    ]
  )
}
