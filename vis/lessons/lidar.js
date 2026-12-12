import {
  box,
  shadow,
  lines,
  frame,
  group,
  ink,
  samples,
  grid,
  cloud,
  stroke,
  ring,
  marker,
  C,
  ease,
  pipe,
  clamp
} from '../engine/geometry.js'
import { report, f, tint, reflectedFrame, locator } from '../engine/illustrate.js'
import { direct, exhibit } from '../engine/stage.js'
import { crystal, bed, fibre } from '../engine/crystal.js'
import { sweep as shade, typeOnPlane } from '../engine/diagram.js'
import { descend, echo } from '../engine/echo.js'
import { vehicle, sensorRack } from '../engine/vehicle.js'
import {
  boxMembership,
  pillars,
  pointFeatures,
  poolPFN,
  filters,
  duplicates,
  PROBE,
  egoWorld,
  lidarWorld,
  transform
} from './sensors.js'

// Reuse the two calibrated coordinate frames and height/intensity colours.
// Only the inclusion test changes as the observation radius moves.
const cloudCache = new WeakMap()
export function rawCloud(g, packet, { ego = false, filter, opacity = 0.92, size = 0.081 } = {}) {
  if (!cloudCache.has(packet)) cloudCache.set(packet, new Map())
  const converted = cloudCache.get(packet)
  if (!converted.has(ego)) {
    const coords = packet.points.map((p) =>
      ego ? egoWorld(transform(packet.rig.lidar2ego, p)) : lidarWorld(p)
    )
    const shades = coords.map((xyz, i) =>
      tint(0x375465, 0xc4dddf, 0.242 + xyz[1] * 0.227 + packet.points[i][3] * 0.00294)
    )
    converted.set(ego, { coords, shades })
  }
  const { coords, shades } = converted.get(ego)
  if (!filter) return cloud(g, coords, shades, size, opacity)
  const pos = [],
    colors = []
  packet.points.forEach((p, i) => {
    if (!filter(p)) return
    pos.push(coords[i])
    colors.push(shades[i])
  })
  return cloud(g, pos, colors, size, opacity)
}
export const truck = (packet) => packet.boxes.find((b) => b.numLidarPoints === 495)
export function annotation(m, b, c = C.amber, opacity = 0.94, solid = 0.058, delta = 0) {
  const [l, w, h] = b.dimensions
  const pos = lidarWorld(b.center)
  pos[0] += Math.cos(b.yaw) * delta
  pos[2] -= Math.sin(b.yaw) * delta
  return reflectedFrame(m, pos, [l, h, w], c, b.yaw, opacity, solid)
}
const polarFloor = (g) => shade(g, [-1, -0.372, -7], 26)
const pillarStart = (x, y) => [
  [x + 2.831, 14.46, -y + 3.214],
  [x, 2.02, -y]
]
function overview(packet, radius) {
  const m = exhibit([11.8, 14.2, 13.8], [-1.25, 1, -6.5]),
    g = m.root
  // End on the same cell, from the very same camera, that opens the next shot.
  const box = truck(packet)
  const [x, y] = bucket(packet, 0.4).chosen.center
  direct(
    m,
    [0, [4.429, 2.636, 5.991], [0.048, 0.936, -0.415]],
    [0.204, [7.41, 6.8, 9.852], [-0.35, 1.319, -1.259]],
    [0.467],
    [0.723, [8.171, 16.026, 5.781], [-2.229, 1.234, -9.61]],
    [1, ...pillarStart(x, y)]
  )
  polarFloor(g)
  const { measure, total } = echo(m, packet, box)
  const rings = group(g)
  for (let r = 5; r <= 35; r += 5) {
    ring(rings, [0, -0.16, 0], r, 0.016, C.white, r % 10 ? 0.113 : 0.249)
    if (r <= 20 && r % 10 === 0)
      typeOnPlane(rings, r + ' m', [r * 0.7, -0.156, -r * 0.715], 2.665, C.white, 0.626, 0.72)
  }
  for (const circle of rings.children) {
    const { opacity } = circle.material
    m.animate((t) => {
      circle.material.opacity = opacity * (1 - ease((t - 0.778) / 0.202))
    })
  }
  const car = vehicle(g, [0, 0, 0.05])
  sensorRack(car)
  const wire = annotation(m, box, C.amber, 0.824, 0.023)
  m.label([-4.24, 4.2, -14.2], '', C.amber, [14, 5])
  const label = m.labels.at(-1)
  m.label([0.25, 2.12, 0], 'LIDAR_TOP', C.ice, [-35, 0])
  const probe = packet.points[PROBE]
  m.trace = {
    title: '用导出的几何框重新计数',
    head: ['统计口径', '点数'],
    rows: [
      ['全帧', packet.points.length],
      ['当前半径', 0],
      ['半径内 · 卡车框', 0],
      ['整帧 · 卡车框', total],
      ['原标注字段 numLidarPoints', box.numLidarPoints]
    ],
    note:
      '原始标注记录了 ' +
      box.numLidarPoints +
      ' 点。本站将各点移至框心，绕竖轴反向旋转 ' +
      box.yaw +
      ' 弧度后，检查它是否同时落在长、宽、高的半尺寸内。对这份仅保留偏航角和有限小数位的框，重算得到 ' +
      total +
      ' 点。两种计数有差异，现有导出信息不足以确定全部原因。第 ' +
      probe[4] +
      ' 号线束的回波 #' +
      PROBE +
      ' 距雷达的水平距离为 ' +
      Math.hypot(probe[0], probe[1]).toFixed(2) +
      ' m。'
  }
  m.adjust = (value) => {
    const [all, inside] = measure(value)
    label.caption = '卡车 · 框内 ' + inside + ' 点'
    m.trace.rows[1][1] = all
    m.trace.rows[2][1] = inside
    return report(
      m,
      [
        ['全帧', packet.points.length.toLocaleString('en-US')],
        ['范围内', all.toLocaleString('en-US')],
        ['当前框内', inside + ' 点']
      ],
      'r = √(x² + y²)',
      [
        ['回波', C.ice],
        ['标注', C.amber]
      ]
    )
  }
  m.animate((t) => {
    const fade = 1 - ease((t - 0.824) / 0.176)
    wire.children.forEach((e) => {
      e.material.opacity = fade * (e.isMesh ? 0.023 : 0.824)
    })
    label.hidden = t > 0.896
  })
  return m.adjust(radius)
}

function bucket(packet, width) {
  if (packet.bin?.width !== width) packet.bin = { ...pillars(packet.points, width), width }
  return packet.bin
}
function pillarView(packet, width) {
  const { chosen, cells: bins } = bucket(packet, width)
  const { avg } = pointFeatures(packet.points, chosen)
  const [x, y] = chosen.center
  const m = exhibit([x + 5.4, 5.6, -y + 6.83], [x, 2.02, -y]),
    g = m.root
  rawCloud(g, packet, { opacity: 0.44, size: 0.048, filter: (p) => Math.hypot(p[0] - x, p[1] - y) < 9 })
  const specs = []
  for (const {
    center: [dx, dy],
    ids
  } of bins.values()) {
    if (Math.hypot(dx - x, dy - y) > 6 || (dx === x && dy === y)) continue
    const h = Math.max(0.04, ...ids.map((i) => packet.points[i][2] + 1.84))
    specs.push([[dx, h / 2, -dy], [width * 0.87, h, width * 0.87], tint(0x253234, 0x8cb3b9, h / 5.4)])
  }
  direct(m, [0, ...pillarStart(x, y)], [0.348], [1, [x + 3.294, 3.52, -y + 6.811]])
  const columns = samples(g, specs, 0.134, { edge: 0.09 })
  const tops = specs.map(([p, d, c]) => [[p[0], d[1] + 0.005, p[2]], [d[0], 0.009, d[2]], c])
  const caps = samples(g, tops, 0.55, { edge: 0.16 })
  const selected = group(g, [x, 0, -y])
  box(selected, [0, 2, 0], [width, 4, width], ink(C.amber, 0.116))
  frame(selected, [0, 2, 0], [width, 4, width], C.amber)
  grid(g, [x, 0, -y], Math.max(12, Math.ceil(7 / width) * 2), width, 0x567994, 0.52)
  const returns = chosen.ids.map((i) => lidarWorld(packet.points[i]))
  cloud(g, returns, C.white, 0.079)
  pipe(
    g,
    [
      [x, 0, -y],
      [x, 4.26, -y]
    ],
    0.015,
    ink(C.amber)
  )
  const mean = lidarWorld(avg)
  locator(m, mean, C.mint, 0.078)
  marker(g, [x, mean[1], -y], 0.047, C.amber)
  m.label([x, 4.17, -y], '格心轴', C.amber)
  m.label(mean, '点均值', C.mint)
  const columnLabels = m.labels.slice()
  const matter = g.children.slice()
  polarFloor(g)
  m.animate((t) => {
    for (const obj of matter) obj.visible = t > 0.044
    columnLabels.forEach((l) => (l.hidden = t < 0.156))
    selected.scale.y = 0.055 + 0.945 * ease((t - 0.045) * 4.89)
    caps.scale.y = columns.scale.y = 0.012 + 0.988 * ease((t - 0.075) * 4.463)
  })
  descend(m, packet, truck(packet), 34)
  return report(
    m,
    [
      ['网格坐标', chosen.index.join(', ')],
      ['柱内回波', chosen.ids.length + ' 点'],
      ['均值水平偏移', f(100 * Math.hypot(avg[0] - x, avg[1] - y), 1) + ' cm']
    ],
    'i = ⌊(x + 54) / Δ⌋',
    [
      ['格子边界', C.amber],
      ['点均值', C.mint]
    ]
  )
}
function encoding(packet, width, channel) {
  const { chosen } = bucket(packet, width)
  const { scores, value, winningID, rows } = poolPFN(packet.points, chosen, channel)
  const m = exhibit([1.786, 4.408, 8.992], [0.101, 2.01, 0.033]),
    g = m.root
  const [x, y] = chosen.center
  const columnX = -2.219 - width * 0.286
  const points = chosen.ids.map((i) => {
    const [a, b, c] = lidarWorld(packet.points[i])
    return [a - x + columnX, b, c + y]
  })
  const winner = chosen.ids.indexOf(winningID)
  const source = points[winner]
  const stride = 4.28 / scores.length
  const start = -1.133,
    end = start + stride * scores.length
  const top = 2.674,
    level = 0.118
  const pos = (i) => start + (i + 0.5) * stride
  const dest = [pos(winner), level + top, 0]
  direct(
    m,
    [0, [1.741, 4.551, 9.12], [-0.117, 2.009, 0]],
    [0.446],
    [1, [-0.67, 3.617, 8.892], [0.22, 1.903, 0]]
  )
  shade(g, [0, -0.191, 0], 6.932, 0.8)
  shadow(g, [1, -0.084, 0], 7.63, 3, 0.921)
  shadow(g, [columnX, -0.09, 0], 2.19 + width, 2.129 + width, 0.864)
  bed(g, [columnX, 0.012, 0], width + 0.261, width + 0.261, 0.09)
  bed(g, [(start + end) * 0.5, 0.091, 0], end - start + 0.213, 0.736, 0.161)
  frame(g, [columnX, 2, 0], [width, 4, width], C.ice, 0.69)
  const ticks = []
  for (let j = 1; j <= 40; j++) {
    const major = j % 10 === 0
    const left = columnX - width * 0.5
    ticks.push([
      [left, j * 0.1, width * 0.5],
      [left + (major ? 0.166 : 0.056), j * 0.1, width * 0.5]
    ])
  }
  lines(g, ticks, C.ice, 0.736)
  cloud(g, points, C.ice, 0.098)
  marker(g, source, 0.062, 0xffd493)
  const halo = marker(g, source, 0.127, C.amber)
  halo.material.transparent = true
  halo.material.depthWrite = false
  halo.material.opacity = 0.389
  const levelAt = source[1]
  frame(g, [columnX, levelAt, 0], [width, 0.006, width], C.amber, 0.885)
  box(g, [columnX, levelAt, 0], [width, 0.003, width], ink(C.amber, 0.185))
  const bars = group(g, [0, level, 0])
  for (const [i, score] of scores.entries()) {
    const h = (score * top) / value
    const tint = i === winner ? 0xff841b : 0x5f98ad
    if (h > 0)
      crystal(
        bars,
        [pos(i), h / 2, 0],
        [stride * 0.824, h, 0.261],
        tint,
        i === winner ? 1.636 : 0.486,
        0,
        i === winner ? 0.98 : 0.677
      )
    else box(bars, [pos(i), -0.01, 0], [stride * 0.82, 0.018, 0.265], ink(0x334141))
  }
  stroke(
    g,
    [
      [start, level + top, 0.133],
      [end, level + top, 0.133]
    ],
    C.amber,
    0.748,
    0.055
  )
  const arch = [
    source,
    [source[0] + 0.268, source[1] + 0.255, 0.02],
    [(source[0] + dest[0]) / 2, Math.max(source[1], dest[1]) + 0.236, 0.075],
    [dest[0] - 0.211, dest[1] + 0.25, 0.048],
    dest
  ]
  fibre(m, arch, C.amber, 0.0112)
  ring(g, dest, 0.077, 0.017, C.amber)
  marker(g, dest, 0.044, C.white)
  m.label([source[0] - width * 0.45, levelAt, source[2]], '#' + winningID, C.amber, [-67, 9])
  m.label(dest, 'MAX   ' + f(value, 4), C.amber, [10, -15])
  const names = ['x', 'y', 'z', 'r', 'x − x̄', 'y − ȳ', 'z − z̄', 'x − xₚ', 'y − yₚ']
  m.trace = {
    title: '第 ' + winningID + ' 号点的九维特征',
    head: ['分量', '输入', '示例权重', '乘积'],
    rows: rows[winner].map((x, i) => {
      const weight = filters[channel][i]
      return [names[i], f(x, 4), channel === 2 && i === 3 ? '1 / 255' : weight, f(weight * x, 4)]
    }),
    note:
      '坐标以米为单位，r 是回波强度。带横线的是柱内均值，下标 p 表示柱心。将乘积求和，负数置零，再在 ' +
      points.length +
      ' 个点中取最大值 ' +
      f(value, 4) +
      '。这里用手写权重演示一个通道。柱状图按本通道最大值归一化显示，跨通道请比较数值。'
  }
  return report(
    m,
    [
      ['输入点', points.length],
      ['峰值编号', '#' + winningID],
      ['最大值', f(value, 4)]
    ],
    ['max ReLU(z − z̄)', 'max ReLU(z̄ − z)', 'max ReLU(r / 255)', 'max ReLU(Δx−Δy+δx−δy)'][channel],
    [
      ['逐点激活', C.ice],
      ['通道最大值', C.amber]
    ]
  )
}
function scatter(packet, width, channel, display) {
  const { cells: bins, chosen } = bucket(packet, width)
  const m = exhibit([13, 19, 10], [-0.8, 0, -7.3]),
    g = m.root
  direct(m, [0, [13.441, 11.521, 7.671]], [0.524], [1, [0.681, 27.673, -4.437]])
  const specs = []
  for (const cell of bins.values()) {
    const [x, y] = cell.center
    if (Math.abs(x) > 26 || Math.abs(y - 5) > 27) continue
    const val = poolPFN(packet.points, cell, channel).value
    const u = clamp(val * [0.61, 0.64, 2, 1.13][channel])
    const h = 0.028 + (display / 100) * u * 3
    specs.push([
      [x, h / 2, -y],
      [width * 0.905, h, width * 0.905],
      cell === chosen ? C.amber : tint(0x2a3334, 0x93ccb9, Math.sqrt(u))
    ])
  }
  shade(g, [0, -0.069, -4], 30)
  const field = samples(g, specs, 0.99, { edge: 0.115 })
  grid(g, [0, -0.01, -6], 70, width, 0x243e55, 0.65)
  const [x, y] = chosen.center
  const h = poolPFN(packet.points, chosen, channel).value
  frame(g, [x, 1.72, -y], [width, 3.44, width], C.amber, 0.84, 0.14)
  marker(g, [x, 3.44, -y], 0.109, C.amber)
  m.label([x, 3.44, -y], 'C' + channel + ' · ' + f(h, 2), C.amber)
  const points = rawCloud(g, packet, { opacity: 0.32, filter: (p) => Math.hypot(p[0], p[1]) < 33 })
  m.animate((t) => {
    const k = ease(t * 1.9)
    field.scale.y = 0.08 + 0.92 * k
    points.scale.y = Math.max(0.01, 1 - k)
    points.material.opacity = 0.66 * (1 - k)
  })
  return report(
    m,
    [
      ['有效柱数', bins.size.toLocaleString('en-US')],
      ['通道', 'C' + channel],
      ['选中格值', f(h, 3)]
    ],
    'BEV[:, j, i] ← maxₙ PFN(pₙ)',
    [
      ['通道强度', C.mint],
      ['原地址', C.amber]
    ]
  )
}
function nms(packet, threshold) {
  const b = truck(packet),
    m = exhibit([5.4, 9.54, -3.26], [-4.3, 1.85, -15.21])
  direct(m, [0, [9.863, 7.271, -6.756]], [0.5], [1, [7.662, 13.94, -10.37]])
  shade(m.root, [-4, -0.188, -15], 12)
  grid(m.root, [-4, 0, -15], 56, 0.5, 0x365269, 0.49)
  rawCloud(m.root, packet, { size: 0.084, filter: ([x, y]) => Math.hypot(x + 4.499, y - 15.253) < 12 })
  annotation(m, b, C.amber, 0.86, 0.017)
  const inBox = boxMembership(b)
  cloud(m.root, packet.points.filter(inBox).map(lidarWorld), 0xf0dbc4, 0.12, 0.92).renderOrder = 4
  const iou = duplicates(b.dimensions[0], 1.6),
    suppressed = iou > threshold
  const best = annotation(m, b, C.mint, 1, 0.1, -0.58)
  const low = annotation(m, b, C.purple, 1, 0.096, 1.02)
  m.label([-3.05, 4.1, -9.74], '0.91 · 保留', C.mint)
  m.label([-3.05, 4.1, -21.35], suppressed ? '0.73 · 抑制' : '0.73 · 保留', C.purple)
  m.animate((t) => {
    best.scale.setScalar(0.96 + 0.04 * ease(t * 4))
    low.children[0].material.opacity = suppressed ? 1 - 0.85 * ease((t - 0.25) * 3) : 1
    low.children[1].material.opacity = suppressed ? 0.1 * (1 - ease((t - 0.25) * 3)) : 0.1
  })
  const length = b.dimensions[0]
  m.trace = {
    title: '沿车长方向计算交并比',
    head: ['一维区间', '长度 / m'],
    rows: [
      ['单框', f(length, 3)],
      ['中心偏移', 1.6],
      ['相交', f(length - 1.6, 3)],
      ['并集', f(length + 1.6, 3)]
    ],
    note:
      '两个示例框的宽、朝向相同，面积比中的宽度约掉。相交长度除以并集长度得到 ' +
      f(iou, 4) +
      '。若超过阈值，就抑制低分框。'
  }
  return report(
    m,
    [
      ['候选框 IoU', f(iou, 3)],
      ['标注长度', f(b.dimensions[0], 2) + ' m'],
      ['保留', suppressed ? '1 / 2' : '2 / 2']
    ],
    'IoU ' +
      (suppressed ? '>' : '≤') +
      ' ' +
      f(threshold) +
      '  →  ' +
      (suppressed ? '抑制重复框' : '保留两框'),
    [
      ['标注', C.amber],
      ['高分框', C.mint],
      ['低分框', C.purple]
    ]
  )
}
export function pointpillars(step, v, p) {
  return [
    () => overview(p, v[0]),
    () => pillarView(p, v[1]),
    () => encoding(p, v[1], v[2]),
    () => scatter(p, v[1], v[2], v[3]),
    () => nms(p, v[4])
  ][step]()
}
