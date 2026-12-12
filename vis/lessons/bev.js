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
  samples,
  shadow,
  paint,
  ring,
  cyl,
  surface,
  grid,
  arrow
} from '../engine/geometry.js'
import { f, report, tint, animatePath, locator, heatmap, reflectedFrame } from '../engine/illustrate.js'
import { direct, exhibit } from '../engine/stage.js'
import { sweep, plate, typeOnPlane } from '../engine/diagram.js'
import { vehicle, sensorRack, radiograph } from '../engine/vehicle.js'
import { lorry } from '../engine/street.js'
import { rawCloud, truck, annotation } from './lidar.js'
import { cameraDiagram, cameraInset } from './optics.js'
import {
  PROBE,
  project,
  liftLidar,
  transform,
  inverse,
  lidarWorld,
  planeIndex,
  fusion,
  anchorsAt,
  views,
  bilinear,
  alignSE2
} from './sensors.js'

import { inspection, planeDepth } from './reprojection.js'

function registration(packet, k) {
  const cam = packet.rig.cameras[k],
    pt = packet.points[PROBE],
    pixel = project(cam, pt)
  const m = exhibit([13.13, 9.38, 9.48], [-2.36, 1.21, -6.53]),
    g = m.root
  const car = vehicle(g)
  sensorRack(car)
  direct(m, [0, [7.272, 5.733, 6.43], [-1.152, 1.61, -4.752]], [0.6], [1, [18.346, 9.647, 4.428]])
  sweep(g, [-1, -0.49, -6], 21, 0.48)
  grid(g, [0, -0.15, 0], 42, 1, C.ice, 0.23)
  rawCloud(g, packet, { size: 0.086, opacity: 0.79 })
  m.inset = inspection(packet, k)
  const visible = m.inset.returns.length
  const { origin, pos } = cameraDiagram(m, packet, k, { distance: planeDepth, lidar: true, opacity: 0.79 })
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
  const [x, y, z] = transform(cam.lidar2cam, pt)
  const [[fx, , cx], [, fy, cy]] = cam.cam2img
  const xyz = (values) => values.map((v) => f(v, 3)).join('，')
  m.trace = {
    title: '追踪同一回波 #' + PROBE,
    head: ['坐标或量法', '结果'],
    rows: [
      ['雷达坐标 x, y, z (m)', xyz(pt.slice(0, 3))],
      ['雷达水平距离 √(x² + y²)', f(Math.hypot(...pt.slice(0, 2)), 3) + ' m'],
      ['相机坐标 X, Y, Z (m)', xyz([x, y, z])],
      ['相机光轴深度 Z', f(z, 3) + ' m'],
      ['焦距 fₓ, fᵧ (px)', xyz([fx, fy])],
      ['主点 cₓ, cᵧ (px)', xyz([cx, cy])],
      ['u = fₓ X / Z + cₓ', z <= 0 ? '相机后方' : f(pixel.u, 2) + ' px'],
      ['v = fᵧ Y / Z + cᵧ', z <= 0 ? '相机后方' : f(pixel.v, 2) + ' px']
    ],
    note:
      '水平距离从雷达原点在地面平面中量取。光轴深度从相机光心沿镜头朝向量取，只取变换后的 Z 分量，两者的原点和量法都不同。' +
      (pixel.visible
        ? '缩略图中的橙色十字标出了这个投影。'
        : '这条回波没有落进所选镜头，放大时会默认选中另一个入画的回波。')
  }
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
  const m = exhibit([0.12, 5.46, -7.65], [-4.27, 1.36, -10.12]),
    g = m.root
  direct(m, [0, [-0.332, 4.177, -5.461]], [0.636], [1, [-2.095, 7.823, -8.381]])
  sweep(g, [-4.2, -0.27, -10.2], 5.9, 0.05)
  grid(g, [-4.2, 0, -10.2], 22, 0.6, C.ice, 0.56)
  rawCloud(g, packet, { size: 0.033, opacity: 0.67, filter: ([x, y]) => x < -1 && y < 15 && y > 6 })
  const index = []
  const common = planeIndex(point, 0.6).join(',') === planeIndex(lifted, 0.6).join(',')
  for (const [pos, q, c] of [
    [target, point, C.amber],
    [match, lifted, C.mint]
  ]) {
    const cell = planeIndex(q, 0.6)
    index.push(cell)
    const center = [-54 + (cell[0] + 0.5) * 0.6, 0.07, 54 - (cell[1] + 0.5) * 0.6]
    if (!common || q === point) {
      const gridColor = common ? C.white : c
      samples(g, [[center, [0.578, 0.121, 0.578], gridColor]], 1, { edge: 0.44 })
      reflectedFrame(m, [center[0], 1.29, center[2]], [0.6, 2.58, 0.6], gridColor, 0, 0.73, 0.045)
    }
    ring(g, [pos[0], 0.153, pos[2]], 0.093, 0.012, c, 0.98)
    pipe(g, [start, pos], 0.0074, ink(c))
    animatePath(m, [start, pos], c, 0.045, 4, c === C.amber ? 0.32 : 0)
    locator(m, pos, c, 0.051)
  }
  m.label(target, 'LiDAR', C.amber, [-64, -11])
  m.label(match, 'Camera', C.mint, [8, 16])
  const delta = Math.hypot(match[0] - target[0], match[2] - target[2])
  if (delta > 0.012) {
    const [mx, , mz] = match,
      [tx, , tz] = target
    const bracket = [
      [mx, 2.841, mz],
      [tx, 2.841, tz]
    ]
    stroke(g, [match, bracket[0], bracket[1], target], C.white, 0.73)
    for (const pos of bracket) marker(g, pos, 0.019, C.white)
    m.label([(mx + tx) * 0.5, 2.841, (mz + tz) * 0.5], f(delta * 100, 1) + ' cm', C.white, [0, -15])
  }
  m.trace = {
    title: '回波与反投影在雷达坐标系中的位置',
    head: ['来源', 'x / m', 'y / m', 'i, j'],
    rows: [point, lifted].map(([x, y], i) => [i ? '相机' : '雷达', f(x, 5), f(y, 5), index[i].join(', ')]),
    note:
      '固定图像坐标 (' +
      f(pixel.u, 2) +
      ', ' +
      f(pixel.v, 2) +
      ') 与光轴深度 ' +
      f(pixel.d, 4) +
      ' m。在相机中心绕竖轴转动 ' +
      f(yaw, 2) +
      '°，两点水平距离为 ' +
      f(delta, 5) +
      ' m。每轴格号等于位置加 54 米后除以 0.6 米，再向下取整。'
  }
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
  const m = exhibit([5.1, 5.24, 11.84], [0, 1.325, 0]),
    g = m.root
  const { visual, lidar, wc, wl, a, b, out } = fusion(mode !== 2, mode !== 1)
  direct(m, [0, [2.412, 5.224, 13.71]], [1, [5.281, 4.631, 11.519]])
  sweep(g, [0, -0.261, 0], 7.8, 0.56)
  shadow(g, [-1.65, -0.132, 0], 7.6, 7.6, 0.79)
  shadow(g, [3.29, -0.132, 0], 3.8, 3.1, 0.94)
  const target = [3.29, out * 2.43, 0]
  const top = heatmap(
    g,
    [-1.65, 2.13, 0],
    3.54,
    mode === 2 ? visual.map(() => 0) : visual,
    3,
    C.ice,
    -1,
    0.91
  )
  const bottom = heatmap(
    g,
    [-1.65, 0, 0],
    3.54,
    mode === 1 ? lidar.map(() => 0) : lidar,
    3,
    C.amber,
    -1,
    0.91
  )
  for (const [pos, field, weights, c, enabled] of [
    [top.position, visual, wc, C.ice, mode !== 2],
    [bottom.position, lidar, wl, C.amber, mode !== 1]
  ]) {
    if (!enabled) continue
    for (let j = 0; j < 9; j++) {
      if (!weights[j]) continue
      const start = [
        pos.x + 1.18 * ((j % 3) - 1),
        pos.y + field[j] * 0.91 + 0.05,
        1.18 * (Math.floor(j / 3) - 1)
      ]
      const path = [
        start,
        [start[0] + 0.17, start[1] + 0.26, start[2] * 0.82],
        [0.71, pos.y + 1.21, start[2] * 0.22],
        [2.46, target[1] + (pos.y > 0 ? 0.41 : 0.108), start[2] * 0.09],
        target
      ]
      pipe(g, path, 0.005 + Math.abs(weights[j]) * 0.011, ink(c, 0.71), 32)
      animatePath(m, path, c, Math.abs(weights[j]) * 0.085 + 0.019, 2, j * 0.14)
    }
  }
  plate(g, [3.29, -0.014, 0], 1.36, 1.36)
  samples(g, [[[3.29, target[1] / 2, 0], [1.16, target[1], 1.16], C.mint]])
  typeOnPlane(g, f(out, 3), [3.29, target[1] + 0.016, 0], 0.936, 0x111512, 0.86)
  m.label([-3.31, 3.44, 0], '相机 · 3 × 3', C.ice)
  m.label([-3.23, 0.74, 1.25], '雷达 · 3 × 3', C.amber)
  m.label(target, 'ReLU · ' + f(out, 3), C.mint, [2, -27])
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
      '表中标出中心格。关闭的输入用 0 代替，九项乘积逐列求和。将两路相加、缩放、平移后截去负值，输出 ' +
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
  const m = exhibit([11.75, 13.8, 6.3], [0, 1.61, 0]),
    g = m.root
  direct(m, [0, [3.726, 21.912, 2.72]], [0.59], [1, [13.721, 9.461, 7.641]])
  sweep(g, [0, -0.37, 0], 12)
  const tiles = []
  for (let x = -10; x <= 10; x++)
    for (let z = -11; z < 12; z++) {
      const score = 0.93 * Math.exp(-0.29 * (x * x + 0.67 * z * z))
      const h = 0.023 + score * 0.09
      tiles.push([[x * 0.6, h / 2 - 0.03, z * 0.6], [0.582, h, 0.582], tint(0x171a1a, C.amber, score)])
    }
  samples(g, tiles, 1, { edge: 0.069 })
  const x = (84 + offset) * 0.6 - 54,
    dx = (offset - 0.5) * 0.6
  const center = [dx, 1.797, 0]
  radiograph(lorry(g, [dx, 0, 0], 0, [2.88, 3.594, 10.2]), 0x9faeab)
  ring(g, [0, 0.12, 0], 0.29, 0.028, C.amber)
  const cuboid = reflectedFrame(m, center, [2.88, 3.594, 10.2], C.mint, 0, 1, 0.034)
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
    cuboid.position.y = center[1] * cuboid.scale.y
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
  return [
    () => registration(p, v[0]),
    () => alignment(p, v[1]),
    () => convolution(v[2]),
    () => decoding(v[3])
  ][step]()
}

function query(packet, col) {
  const ref = anchorsAt(col, 120)
  const cameras = views(packet.rig, ref)
  const x = ref[0][0],
    z = -ref[0][1]
  const m = exhibit([16.3 + x * 0.36, 12.5, 11.9], [x * 0.53, 0.72, -5.51]),
    g = m.root
  vehicle(g)
  direct(m, [0, [11.5 + x * 0.33, 16.7, 11.572]], [1])
  sweep(g, [x * 0.54, -0.58, -5.517], 22)
  grid(g, [0, -0.092, 0], 74, 0.512, C.ice, 0.27)
  rawCloud(g, packet, { opacity: 0.39, size: 0.102 })
  reflectedFrame(m, [x, 0.84, z], [0.512, 8, 0.512], C.amber, 0, 0.85, 0.096)
  samples(g, [[[x, -0.046, z], [0.512, 0.086, 0.512], C.amber]])
  ring(g, [x, 0.023, z], 0.938, 0.019, C.amber, 0.81)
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
  const m = exhibit([9.42, 10.6, 12.99], [2.28, 0.53, -3.64]),
    g = m.root
  const factor = v / 100
  const prev = group(g)
  direct(m, [0, [6.836, 16.691, 10.41]], [0.651], [1, [8.81, 12.465, 12.637]])
  sweep(g, [0, -0.165, -4], 17, 0.14)
  const past = grid(prev, [0, 0.031, -4], 36, 0.65, C.amber, 0.29)
  grid(g, [0, -0.03, -4], 40, 0.65, C.mint, 0.57)
  for (const side of [-1, 1]) {
    stroke(
      g,
      [
        [side * 1.75, 0.035, 4],
        [side * 1.75, 0.035, -8]
      ],
      C.gray,
      0.67,
      0.49
    )
    stroke(
      prev,
      [
        [side * 1.75, 0.051, 4],
        [side * 1.75, 0.051, -8]
      ],
      C.amber,
      0.74,
      0.49
    )
  }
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
    const mid = j ? 0.85 : 1.29
    const current = [a + (j ? 1.6 : 0), mid, b],
      before = [x, mid, y]
    const dim = j ? [4.97, 1.7, 2.16] : [0.91, 2.58, 0.48]
    if (j) vehicle(g, [current[0], 0, b], 0x7a8283, -Math.PI / 2, 'estate')
    else {
      const stand = group(g, [a, 0, b])
      const metal = paint(0x868982, 0.85, 0.31)
      const bright = ink(C.white, 0.92)
      stand.rotation.y = 0.9
      cyl(stand, [0, 1.085, 0], 0.041, 2.17, metal)
      cyl(stand, [0, 0.086, 0], 0.178, 0.158, metal)
      cyl(stand, [0, 2.056, 0.074], 0.411, 0.081, metal, 64).rotation.x = Math.PI / 2
      cyl(stand, [0, 2.056, 0.122], 0.389, 0.016, bright, 64).rotation.x = Math.PI / 2
      ring(stand, [0, 2.056, 0.133], 0.388, 0.059, C.red).rotation.x = 0
      typeOnPlane(stand, '30', [0, 2.056, 0.145], 1.004, 0x141416, 0.98).rotation.x = 0
      shadow(stand, [0, 0.02, 0], 0.97, 0.76, 0.88)
    }
    reflectedFrame(m, current, dim, C.mint, 0, 1, 0.049)
    reflectedFrame(m, before, dim, C.amber, 0, 1, 0.071)
    const err = V(before).distanceTo(V(current))
    if (err > 0.01)
      arrow(
        g,
        [x, mid * 2 + 0.135, y],
        [current[0], mid * 2 + 0.135, b],
        C.white,
        Math.min(0.034, err * 0.073)
      )
    m.label([current[0], mid * 2 + 0.52, current[2]], j ? '移动目标' : '静止路标', C.mint)
    return err
  })
  prev.rotation.y = ((-12 * Math.PI) / 180) * factor
  prev.position.set(move[0] * factor, 0, move[1] * factor)
  m.animate((t) => (past.material.uniforms.weight.value = 0.24 + 0.24 * Math.sin(t * tau) ** 2))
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
  const m = exhibit([5.31, 10.1, 7.99], [0, 1.27, 0]),
    g = m.root
  direct(m, [0, [1.792, 10.482, 9.711]], [1, [5.31, 10.1, 7.99]])
  m.angle = 31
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
  sweep(g, [0, -0.19, 0], 6.35, 0.37)
  plate(g, [0, -0.065, 0], 4.47, 4.47)
  grid(g, [0, 0.001, 0], 16, 0.5, C.ice, 0.354)
  const sample = (x, y, dy = 0) => [4 * x - 2, bilinear(values, x, y).value * 3.16 + dy, 4 * y - 2]
  const skin = paint(0x8caeaa, 0.61, 0.28, { transparent: true, depthWrite: false, opacity: 0.556, side: 2 })
  surface(g, 36, 36, sample, skin, true)
  const corners = points.map(([x, , z], i) => {
    const y = values[i] * 3.16,
      top = [x, y, z]
    cyl(g, [x, y / 2, z], 0.048, y, paint(0xb9bab5, 0.91, 0.243))
    cyl(g, [x, 0.007, z], 0.14, 0.101, paint(0x4b5456, 0.78, 0.26))
    marker(g, top, 0.093, C.ice)
    m.label([x, y + 0.244, z], f(values[i]), C.ice)
    return top
  })
  stroke(g, [corners[0], corners[1], corners[3], corners[2], corners[0]], C.ice, 0.97)
  for (let i = 1; i < 16; i++) {
    const p = i / 16
    stroke(g, [sample(0, p), sample(1, p)], C.white, 0.21)
    stroke(g, [sample(p, 0), sample(p, 1)], C.white, 0.21)
  }
  // First interpolate each row, then interpolate the two row results.
  for (const row of [0, 1]) {
    const cross = sample(u, row, 0.018)
    marker(g, cross, 0.064, C.amber)
    pipe(g, [sample(0, row, 0.018), sample(1, row, 0.018)], 0.012, ink(C.amber))
    for (const col of [0, 1]) {
      const w = weights[2 * row + col]
      if (w > 0) animatePath(m, [sample(col, row, 0.018), cross], C.amber, 0.033 + w * 0.079, 2)
    }
    animatePath(m, [cross, target], C.amber, 0.067, 2, 0.22)
  }
  pipe(g, [sample(u, 0, 0.018), sample(u, 1, 0.018)], 0.015, ink(C.amber))
  stroke(g, [sample(0, v, 0.023), sample(1, v, 0.023)], C.mint, 0.98)
  typeOnPlane(g, 'u', [0, -0.022, 2.84], 1.3, C.ice)
  typeOnPlane(g, 'v', [-2.671, -0.022, 0], 1.3, C.ice)
  locator(m, target, C.mint, 0.143)
  m.label(target, '采样 ' + f(value, 3), C.mint, [8, -13])
  m.trace = {
    title: '采样点 (' + f(u) + ', ' + f(v) + ') 的四个邻点',
    head: ['位置', '特征值', '插值权重', '贡献'],
    rows: weights.map((w, i) => [
      ['左上', '右上', '左下', '右下'][i],
      f(values[i]),
      f(w, 4),
      f(w * values[i], 5)
    ]),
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
  sweep(g, [0, -0.21, -7.96], 27, 0.34)
  grid(g, [0, 0.013, 0], 88, 0.512, C.ice, 0.35)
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
  samples(g, pts)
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
  return [() => query(p, v[0]), () => temporal(v[1]), () => spatial(v[2]), () => decodingBEV(p, v[0], v[3])][
    step
  ]()
}
