import {
  V,
  C,
  group,
  ink,
  marker,
  pipe,
  stroke,
  tau,
  ease,
  box,
  cells,
  frame,
  grid,
  arrow
} from '../engine/geometry.js'
import { f, report, tint, animatePath, locator, heatmap, reflectedFrame } from '../engine/illustrate.js'
import { exhibit } from '../engine/stage.js'
import { vehicle, sensorRack } from '../engine/vehicle.js'
import { lorry } from '../engine/street.js'
import { rawCloud, truck, annotation } from './lidar.js'
import { cameraDiagram, cameraInset } from './optics.js'
import {
  PROBE,
  project,
  liftLidar,
  inverse,
  lidarWorld,
  planeIndex,
  fusion,
  anchorsAt,
  views,
  bilinear,
  alignSE2
} from './sensors.js'

function registration(packet, k) {
  const cam = packet.rig.cameras[k],
    pt = packet.points[PROBE],
    pixel = project(cam, pt)
  const m = exhibit([14.2, 12.2, 10.6], [-2.45, 1.31, -6.35]),
    g = m.root
  const car = vehicle(g)
  sensorRack(car)
  grid(g, [0, -0.15, 0], 32, 1, 0x375974, 0.42)
  rawCloud(g, packet, { size: 0.086, opacity: 0.79 })
  let visible = 0
  const projections = []
  for (const p of packet.points) {
    const q = project(cam, p)
    if (q.visible) {
      visible++
      projections.push(q)
    }
  }
  const { origin, pos } = cameraDiagram(m, packet, k, { distance: 4.15, lidar: true, opacity: 0.79 })
  const target = lidarWorld(pt)
  const route = [origin, target]
  if (pixel.visible) {
    marker(g, pos(pixel.u, pixel.v), 0.132, C.mint)
    pipe(g, route, 0.023, ink(C.amber))
    animatePath(m, route, C.white, 0.126)
  } else stroke(g, route, C.amber, 0.75, 0.17)
  annotation(m, truck(packet), C.amber, 0.69, 0.04)
  locator(m, target, C.amber, 0.142)
  m.label(target, '#6616', C.amber, [4, -9])
  cameraInset(m, cam, [pixel])
  m.inset.returns = projections
  return report(
    m,
    [
      ['入画回波', visible.toLocaleString('en-US')],
      ['与雷达时差', f((cam.timestamp - packet.rig.timestamp) * 1000, 1) + ' ms'],
      ['目标像素', pixel.visible ? f(pixel.u, 0) + ', ' + f(pixel.v, 0) : '视野外']
    ],
    'z · [u, v, 1]ᵀ = K (RP + t)',
    [
      ['激光回波', C.ice],
      ['目标位置', C.amber]
    ]
  )
}

function alignment(packet, yaw) {
  const point = packet.points[PROBE],
    cam = packet.rig.cameras[1],
    pixel = project(cam, point)
  const lifted = liftLidar(cam, pixel, yaw),
    start = lidarWorld(inverse(cam.lidar2cam, [0, 0, 0]))
  const target = lidarWorld(point),
    match = lidarWorld(lifted)
  const m = exhibit([1.95, 8.79, -3.15], [-3.49, 1.2, -8.99]),
    g = m.root
  grid(g, [-4.2, 0, -10.2], 32, 0.6, 0x4b7593, 0.6)
  rawCloud(g, packet, { size: 0.049, opacity: 0.79, filter: ([x, y]) => x <= 3 && y < 18 && y > 0 })
  const index = []
  for (const [pos, q, c] of [
    [target, point, C.amber],
    [match, lifted, C.mint]
  ]) {
    const cell = planeIndex(q, 0.6)
    index.push(cell)
    const center = [-54 + (cell[0] + 0.5) * 0.6, 0.07, 54 - (cell[1] + 0.5) * 0.6]
    box(g, center, [0.575, 0.049, 0.575], ink(c, 0.66))
    frame(g, [center[0], 1.29, center[2]], [0.6, 2.58, 0.6], c, 0.88)
    pipe(g, [start, pos], 0.019, ink(c))
    animatePath(m, [start, pos], c, 0.084, 2, c === C.amber ? 0.32 : 0)
    locator(m, pos, c, 0.09)
  }
  m.label(target, 'LiDAR', C.amber, [-64, -11])
  m.label(match, 'Camera', C.mint, [8, 16])
  const delta = Math.hypot(match[0] - target[0], match[2] - target[2])
  if (delta > 0.06) stroke(g, [match, target], C.white, 1, 0.044)
  cameraInset(m, cam, [pixel])
  return report(
    m,
    [
      ['雷达格', index[0].join(', ')],
      ['相机格', index[1].join(', ')],
      ['水平错位', f(delta, 3) + ' m']
    ],
    'Δ = 2r |sin(θ / 2)|',
    [
      ['雷达格', C.amber],
      ['相机格', C.mint]
    ]
  )
}
function convolution(mode) {
  const m = exhibit([6.5, 6.6, 10.53], [0, 1.44, 0]),
    g = m.root
  const { visual, lidar, wc, wl, a, b, out } = fusion(mode !== 2, mode !== 1)
  grid(g, [0, -0.025, 0], 22, 0.5, 0x375a72, 0.4)
  const target = [3.29, out * 1.9 + 0.36, 0]
  const top = heatmap(g, [-1.65, 2.13, 0], 3.54, mode === 2 ? visual.map(() => 0) : visual, 3, C.ice, -1, 0.91)
  const bottom = heatmap(g, [-1.65, 0, 0], 3.54, mode === 1 ? lidar.map(() => 0) : lidar, 3, C.amber, -1, 0.91)
  for (const [pos, field, weights, c, enabled] of [
    [top.position, visual, wc, C.ice, mode !== 2],
    [bottom.position, lidar, wl, C.amber, mode !== 1]
  ]) {
    if (!enabled) continue
    for (let j = 0; j < 9; j++) {
      if (!weights[j]) continue
      const start = [pos.x + 1.18 * ((j % 3) - 1), pos.y + field[j] * 0.91 + 0.05, 1.18 * (Math.floor(j / 3) - 1)]
      const path = [start, [0.71, pos.y + 1.18, 0], target]
      pipe(g, path, 0.009, ink(c, 0.63), 17)
      animatePath(m, path, c, Math.abs(weights[j]) * 0.085 + 0.019, 2, j * 0.14)
    }
  }
  box(g, [3.29, target[1] / 2, 0], [1.12, target[1], 1.12], ink(C.mint, 0.57))
  frame(g, [3.29, target[1] / 2, 0], [1.12, target[1], 1.12], C.mint)
  m.label([-3.31, 3.44, 0], '相机 · 3 × 3', C.ice)
  m.label([-3.23, 0.74, 1.25], '雷达 · 3 × 3', C.amber)
  m.label(target, 'ReLU', C.mint, [0, -7])
  m.trace = {
    title: '核位置与点积',
    head: ['行,列', '相机 × 权重', '雷达 × 权重'],
    rows: visual
      .map((v, i) => [
        Math.floor(i / 3) + ',' + (i % 3),
        f(mode === 2 ? 0 : v) + ' × ' + f(wc[i]),
        f(mode === 1 ? 0 : lidar[i]) + ' × ' + f(wl[i])
      ])
      .concat([['求和', f(a, 4), f(b, 4)]]),
    selected: 4,
    note:
      '橙色为中心格。关闭的输入用 0 代替，九项乘积逐列求和。将两路相加、缩放、平移后截去负值，输出 ' +
      f(out, 4) +
      '。'
  }
  return report(
    m,
    [
      ['相机卷积', f(a, 4)],
      ['雷达卷积', f(b, 4)],
      ['融合输出', f(out, 4)]
    ],
    'ReLU(1.2 × (' + f(a, 3) + ' + ' + f(b, 3) + ') − 0.1)',
    [
      ['视觉', C.ice],
      ['几何', C.amber],
      ['融合', C.mint]
    ]
  )
}
function decoding(offset) {
  const m = exhibit([9, 10.8, 11.72], [0, 1.21, 0]),
    g = m.root
  const tiles = []
  for (let x = -10; x <= 10; x++)
    for (let z = -11; z < 12; z++) {
      const score = 0.93 * Math.exp(-0.29 * (x * x + 0.67 * z * z))
      tiles.push([[x * 0.6, 0.005, z * 0.6], [0.575, 0.013, 0.575], tint(0x142638, C.amber, score)])
    }
  cells(g, tiles)
  const x = (84 + offset) * 0.6 - 54,
    dx = (offset - 0.5) * 0.6
  const center = [dx, 1.95, 0]
  const truck = lorry(g, [dx, 0, 0], 0, [2.88, 3.594, 10.2])
  const cuboid = reflectedFrame(m, center, [2.88, 3.594, 10.2], C.mint, 0.027, 1, 0.14)
  pipe(
    g,
    [
      [0, 0.031, 0],
      [0, 4.21, 0]
    ],
    0.027,
    ink(C.amber)
  )
  marker(g, [0, 4.21, 0], 0.105, C.amber)
  marker(g, [dx, 3.86, 0], 0.127, C.mint)
  stroke(
    g,
    [
      [0, 4.21, 0],
      [dx, 3.86, 0]
    ],
    C.white
  )
  m.label([0, 4.21, 0], '峰值 · 0.93', C.amber, [-71, -15])
  m.label([dx, 3.86, 0], '框中心', C.mint, [10, 8])
  m.animate((t) => {
    cuboid.scale.y = 0.05 + 0.95 * ease(2.7 * t + 0.38)
    truck.scale.x = (2.88 / 2.52) * (0.92 + 0.08 * ease(3 * t))
  })
  return report(
    m,
    [
      ['格号 i', '84'],
      ['中心 x', f(x, 3) + ' m'],
      ['框长', f(10.2, 2) + ' m']
    ],
    'x = (84 + ' + f(offset) + ') × 0.6 − 54',
    [
      ['中心热图', C.amber],
      ['解码框', C.mint]
    ]
  )
}
export function bevfusion(step, v, p) {
  return [() => registration(p, v[0]), () => alignment(p, v[1]), () => convolution(v[2]), () => decoding(v[3])][
    step
  ]()
}

function query(packet, col) {
  const ref = anchorsAt(col, 120)
  const cameras = views(packet.rig, ref)
  const x = ref[0][0],
    z = -ref[0][1]
  const m = exhibit([16.3 + x * 0.36, 12.5, 11.9], [x * 0.53, 0.72, -5.51]),
    g = m.root
  vehicle(g)
  grid(g, [0, -0.092, 0], 70, 0.512, 0x416683, 0.47)
  rawCloud(g, packet, { opacity: 0.39, size: 0.102 })
  frame(g, [x, 0.84, z], [0.512, 8, 0.512], C.amber)
  for (const point of ref) marker(g, lidarWorld(point), 0.165, C.amber)
  m.label([x, 4.91, z], 'Q [' + col + ', 120]', C.amber)
  let total = 0,
    hits = 0
  cameras.forEach(({ camera, pixels, hit }, k) => {
    if (!hit) return
    hits++
    const { origin, pos } = cameraDiagram(m, packet, k, { distance: 4, lidar: true, opacity: 0.91 })
    const valid = pixels.filter((q) => q.visible)
    if (!m.inset || valid.length > m.inset.pixels.length) cameraInset(m, camera, valid)
    pixels.forEach((q, i) => {
      if (!q.visible) return
      total++
      const p = pos(q.u, q.v),
        end = lidarWorld(ref[i])
      marker(g, p, 0.092, C.mint)
      stroke(g, [origin, end], C.mint, 0.8)
      animatePath(m, [end, p], C.mint, 0.09, 2, i * 0.32)
    })
  })
  m.trace = {
    title: '一个查询在六路图像中的投影',
    head: ['相机', '可见数', '落入画面的高度 / m'],
    rows: cameras.map(({ camera, pixels }) => {
      const heights = ref.filter((_, k) => pixels[k].visible).map((p) => f(p[2], 2))
      return [camera.name.replace('CAM_', ''), heights.length, heights.join(' · ') || '—']
    }),
    note: '高度用雷达坐标系表示。这里只检查投影深度和画幅边界，落入画面的点仍可能被遮挡。'
  }
  return report(
    m,
    [
      ['横向 x', f(x, 3) + ' m'],
      ['命中相机', hits + ' / 6'],
      ['有效投影', total + ' / 24']
    ],
    'x = −51.2 + (' + col + ' + 0.5) × 0.512',
    [
      ['高度参考点', C.amber],
      ['有效投影', C.mint]
    ]
  )
}
function temporal(v) {
  const m = exhibit([8.9, 17.23, 10.1], [0, 0.32, -3.6]),
    g = m.root
  const factor = v / 100
  const prev = group(g)
  grid(prev, [0, 0.031, -4], 25, 0.65, C.amber, 0.29)
  grid(g, [0, -0.03, -4], 25, 0.65, C.ice, 0.57)
  vehicle(g, [0, 0, 1.27])
  const pos = [
    [-4, -4],
    [2.3, -8]
  ]
  const move = [0.8, -2.4]
  const residuals = pos.map((point, j) => {
    const [a, b] = alignSE2(point, 12, move),
      [x, y] = alignSE2(
        point,
        12 * factor,
        move.map((t) => t * factor)
      )
    const current = [a + (j ? 1.6 : 0), 0.96, b],
      before = [x, 0.96, y]
    const dim = j ? [1.75, 1.85, 3.15] : [0.64, 1.92, 0.64]
    reflectedFrame(m, current, dim, C.mint, 0, 1, 0.22)
    reflectedFrame(m, before, dim, C.amber, 0, 1, 0.085)
    const err = V(before).distanceTo(V(current))
    if (err > 0.01) arrow(g, before, current, C.white, 0.039)
    m.label([current[0], 2.15, current[2]], j ? '移动目标' : '静止路标', C.mint)
    return err
  })
  prev.rotation.y = ((-12 * Math.PI) / 180) * factor
  prev.position.set(move[0] * factor, 0, move[1] * factor)
  m.animate((t) => (prev.children[0].material.opacity = 0.24 + 0.24 * Math.sin(t * tau) ** 2))
  return report(
    m,
    [
      ['校正旋转', f(12 * factor, 1) + '°'],
      ['静止残差', f(residuals[0]) + ' m'],
      ['目标残差', f(residuals[1]) + ' m']
    ],
    'p′ = R(θ) p + Δt',
    [
      ['历史位置', C.amber],
      ['当前观测', C.mint]
    ]
  )
}
function spatial(u) {
  const m = exhibit([4.81, 6.81, 8], [0, 1.09, 0]),
    g = m.root
  const values = [0.15, 0.85, 0.55, 0.95],
    v = 0.35,
    { weights, value } = bilinear(values, u, v)
  const points = [
    [-2, 0, -2],
    [2, 0, -2],
    [-2, 0, 2],
    [2, 0, 2]
  ]
  const target = [u * 4 - 2, value * 3.16, v * 4 - 2]
  grid(g, [0, 0, 0], 16, 0.5, 0x46688b, 0.52)
  const corners = points.map(([x, , z], i) => {
    const y = values[i] * 3.16,
      top = [x, y, z]
    box(g, [x, y / 2, z], [0.5, y, 0.5], ink(C.ice, 0.25))
    frame(g, [x, y / 2, z], [0.5, y, 0.5], C.ice, 0.86)
    m.label([x, y + 0.14, z], f(values[i]), C.ice)
    if (weights[i] > 0.0001 && V(top).distanceTo(V(target)) > 0.0001) {
      pipe(g, [top, target], 0.012 + weights[i] * 0.064, ink(C.amber, 0.86))
      animatePath(m, [top, target], C.amber, 0.069, 2, 0.14 * i)
    }
    return top
  })
  stroke(g, [corners[0], corners[1], corners[3], corners[2], corners[0]], C.gray, 0.88)
  for (let i = 0; i <= 10; i++) {
    const vals = []
    for (let j = 0; j <= 10; j++)
      vals.push([i * 0.4 - 2, bilinear(values, i * 0.1, j * 0.1).value * 3.16, j * 0.4 - 2])
    stroke(g, vals, C.ice, 0.24)
  }
  locator(m, target, C.mint, 0.143)
  m.label(target, '采样 ' + f(value, 3), C.mint, [8, -13])
  m.trace = {
    title: '采样点 (' + f(u) + ', ' + f(v) + ') 的四个邻点',
    head: ['位置', '特征值', '插值权重', '贡献'],
    rows: weights.map((w, i) => [['左上', '右上', '左下', '右下'][i], f(values[i]), f(w, 4), f(w * values[i], 5)]),
    selected: weights.indexOf(Math.max(...weights)),
    note:
      '水平权重为 (1 − u, u)，垂直权重为 (1 − v, v)。两者相乘得到四个权重，总和为 1。将贡献相加得到 ' +
      f(value, 5) +
      '。'
  }
  return report(
    m,
    [
      ['左侧权重', f(1 - u)],
      ['右侧权重', f(u)],
      ['插值结果', f(value, 4)]
    ],
    'Σ wᵢ fᵢ = ' + f(value, 4),
    [
      ['特征值', C.ice],
      ['插值贡献', C.amber],
      ['样点', C.mint]
    ]
  )
}
function decodingBEV(packet, col, option) {
  const count = (option + 1) * 4,
    ref = anchorsAt(col, 120),
    hits = views(packet.rig, ref).filter((v) => v.hit).length
  const m = exhibit([16.2, 20.8, 12.65], [0, 1.13, -8.6]),
    g = m.root
  grid(g, [0, 0.013, 0], 78, 0.512, 0x3a6281, 0.55)
  rawCloud(g, packet, { opacity: 0.68, size: 0.109 })
  vehicle(g)
  const b = truck(packet)
  annotation(m, b, C.amber)
  const target = lidarWorld(b.center)
  const query = [target[0], 6.53, target[2]]
  marker(g, query, 0.22, C.amber)
  const pts = []
  for (let i = 0; i < count; i++) {
    const x = target[0] + 3 * Math.sin(i * 2.4),
      z = target[2] + 4.87 * Math.cos(i * 1.1)
    pts.push([[x, 0.1, z], [0.442, 0.18, 0.442], C.ice])
    stroke(g, [[x, 0.24, z], query], C.ice, 0.66)
    animatePath(m, [[x, 0.24, z], query], C.ice, 0.102, 2, i / count)
  }
  cells(g, pts)
  m.label(query, '物体查询', C.amber)
  m.label([target[0] - 3, 0.18, target[2] - 1], 'BEV 特征', C.ice)
  return report(
    m,
    [
      ['相机命中', hits + ' / 6'],
      ['高度分组', count / 4 + ' 点 / 高度'],
      ['SCA 采样', count * 8 * 4 * hits]
    ],
    count + ' × 8 头 × 4 层级 × ' + hits + ' 视图',
    [
      ['读取地图', C.ice],
      ['目标标注', C.amber]
    ]
  )
}
export function bevformer(step, v, p) {
  return [() => query(p, v[0]), () => temporal(v[1]), () => spatial(v[2]), () => decodingBEV(p, v[0], v[3])][step]()
}
