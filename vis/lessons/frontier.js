import * as T from '../../assets/vendor/three.js'
import { parkingScores, clipClock } from './experiments.js'
import { truckSize } from '../engine/kinematics.js'
import {
  V,
  C,
  release,
  clamp,
  group,
  ink,
  marker,
  pipe,
  ring,
  stroke,
  tau,
  lerp,
  ease,
  cloud,
  lines,
  box,
  cells,
  frame,
  ribbon,
  grid,
  arrow,
  random,
  paint,
  surface
} from '../engine/geometry.js'
import {
  f,
  pct,
  report,
  tint,
  animatePath,
  track,
  locator,
  reflectedFrame,
  pulse,
  viewCone,
  calibrationBox
} from '../engine/illustrate.js'
import { exhibit } from '../engine/stage.js'
import { vehicle, sensorRack } from '../engine/vehicle.js'
import { junction, lorry, cyclist } from '../engine/street.js'
import {
  gap,
  rad,
  travel,
  path2,
  path3,
  branchPath,
  integrate,
  ade,
  sightLine,
  preference,
  viewHits,
  conflict
} from './motion.js'

// A time-offset pose uses outline geometry to keep it distinct from other actors.
function ghost(g, c = C.ice) {
  const o = group(g)
  const profile = [
    [-2.4, 0.24],
    [-2.33, 0.73],
    [-1.28, 0.97],
    [-0.48, 1.43],
    [0.14, 1.55],
    [0.91, 1.46],
    [1.89, 1.1],
    [2.37, 0.94],
    [2.33, 0.24],
    [-2.4, 0.24]
  ]
  for (const s of [-1, 1]) {
    const outline = profile.map(([z, y]) => [s * (0.96 - 0.26 * Math.max(0, y - 0.86)), y, z])
    stroke(o, outline, c, 0.92)
    stroke(
      o,
      [
        [s * 0.96, 0.76, -2.27],
        [s * 0.96, 0.94, 0],
        [s * 0.96, 1.09, 1.83]
      ],
      c,
      0.66
    )
    for (const z of [-1.42, 1.42]) {
      const wheel = ring(o, [s * 0.97, 0.36, z], 0.36, 0.032, c, 0.84)
      wheel.rotation.set(0, Math.PI / 2, 0)
    }
  }
  for (const [z, y] of profile.slice(0, 9)) {
    const w = 0.96 - 0.26 * Math.max(0, y - 0.86)
    stroke(
      o,
      [
        [-w, y, z],
        [w, y, z]
      ],
      c,
      0.68
    )
  }
  box(o, [0, 0.52, 0], [1.88, 0.76, 4.62], ink(c, 0.075))
  return o
}
function branchTest(a) {
  const m = exhibit([25, 16, 5.2], [0, 0.71, -10.6]),
    g = m.root
  junction(g, { details: false, crossing: false, z: -30 })
  const car = vehicle(g),
    twin = ghost(g, C.ice)
  const d = travel(3, 8, a)
  const path = [
    [0, 0.07, 0],
    [0, 0.07, -24]
  ]
  ribbon(g, path, 0.25, C.ice, 0.55)
  ribbon(
    g,
    [
      [0, 0.11, 0],
      [0, 0.11, -d]
    ],
    0.26,
    C.amber
  )
  const label = group(car, [0, 2.16, 0])
  m.label(label, '改变动作', C.amber)
  m.label(group(twin, [0, 2.02, 0]), '原速', C.ice)
  m.animate((p) => {
    const t = Math.min(1, p * 1.31) * 3
    twin.position.z = -t * 8
    car.position.z = -travel(t, 8, a)
    car.travel(-car.position.z)
  })
  return report(
    m,
    [
      ['原速 3 s', '24.00 m'],
      ['新动作 3 s', f(d) + ' m'],
      ['末端间距', f(24 - d) + ' m']
    ],
    's = v₀t − ½at²   (v ≥ 0)',
    [
      ['原轨迹', C.ice],
      ['改变动作', C.amber]
    ]
  )
}
function occluded(x) {
  const m = exhibit([10.8, 17.5, 9.67], [-3.08, 0.42, -7.33]),
    g = m.root
  junction(g, { details: false })
  vehicle(g)
  lorry(g, [x, 0, -7.1])
  cyclist(g, [-6, 0, -15])
  const start = [0, -0.81],
    end = [-6, -15],
    hit = sightLine(start, end, [x, -7.1], [truckSize[0], truckSize[2]])
  const spot = ([u, v]) => [u, 1.5, v]
  const path = [spot(start), spot(hit || end)]
  const color = hit ? C.hot : C.mint
  pipe(g, path, 0.039, ink(color))
  if (hit) stroke(g, [spot(hit), spot(end)], C.white, 0.72, 0.18)
  marker(g, path[1], 0.133, color)
  animatePath(m, path, color, 0.105, 2)
  m.label(spot(end), hit ? '骑行者 · 被挡住' : '骑行者 · 可见', color, [0, -16])
  return report(
    m,
    [
      ['目标距离', f(gap(start, end)) + ' m'],
      ['视线长度', f(gap(start, hit || end)) + ' m'],
      ['状态', hit ? '遮挡' : '可见']
    ],
    'P(t) = O + t (P − O),  0 ≤ t ≤ 1',
    [
      ['视线', color],
      ['被遮挡部分', C.gray]
    ]
  )
}
function weather(option) {
  const m = exhibit([2.47, 3.55, 9.46], [-0.57, 1.29, -7.06]),
    g = m.root
  const rho = [0.006, 0.032, 0.062][option]
  const road = junction(g, { signals: true, weather: option === 1 ? 1 : 0 })
  vehicle(g)
  lorry(g, [-3.56, 0, -24], Math.PI)
  cyclist(g, [-3.5, 0, -15])
  ribbon(
    g,
    [
      [0, 0.1, -2.47],
      [0, 0.1, -13.1]
    ],
    0.134,
    C.mint,
    0.72
  )
  const rings = [5, 15, 25]
  for (const d of rings)
    stroke(
      g,
      [
        [-1.55, 0.045, -d],
        [1.5, 0.045, -d]
      ],
      C.ice,
      0.91,
      0.12
    )
  m.fog = rho
  m.label([-3.45, 3.24, -24], '25 m', C.ice)
  m.animate((t) => {
    if (road.rain) road.rain.position.y = -((t * 27) % 3)
  })
  m.trace = {
    title: '雾对远处物体的影响',
    head: ['距离 / m', 'ρd', '透射率', '雾色占比'],
    rows: rings.map((d) => {
      const t = Math.exp(-((rho * d) ** 2))
      return [d, f(rho * d, 3), pct(t), pct(1 - t)]
    }),
    note: '比较沿视轴等深度的位置。渲染器用透射率在物体颜色和雾色之间插值，画面中的路标只作距离参照。'
  }
  return report(
    m,
    [
      ['场景系数 ρ', f(rho, 3)],
      ['15 m 透射率', pct(Math.exp(-((rho * 15) ** 2)))],
      ['25 m 透射率', pct(Math.exp(-((rho * 25) ** 2)))]
    ],
    'T(d) = exp[−(ρd)²]',
    [
      ['路面标记', C.ice],
      ['路线', C.mint]
    ]
  )
}
function dual(delta) {
  const m = exhibit([7.84, 5.29, 10.74], [0, 1.44, 1.47]),
    g = m.root
  grid(g, [0, 0, 0], 42, 0.5, 0x325272, 0.61)
  lorry(g, [0, 0, 0])
  const coords = []
  for (let i = 0; i < 22; i++)
    for (let j = 0; j < 19; j++) coords.push([(i - 10.5) * 0.114, 0.77 + 0.128 * j, 3.56 + delta])
  // A separated sheet shows negative offsets even when the corresponding points are hidden.
  const surf = cloud(g, coords, C.mint, 0.069)
  frame(g, [0, 1.922, 3.56], [2.54, 2.45, 0.021], C.amber)
  stroke(
    g,
    [
      [1.56, 1.07, 3.56],
      [1.56, 1.07, 3.56 + delta]
    ],
    C.white
  )
  frame(g, [0, 1.922, 3.56 + delta], [2.54, 2.45, 0.018], C.mint)
  m.label([0, 3.23, 3.56], '可见表面', C.amber, [-93, -10])
  m.label([0, 3.24, 3.56 + delta], '模拟回波', C.mint, [16, 10])
  m.animate((t) => {
    surf.geometry.setDrawRange(0, Math.round(coords.length * clamp(t * 2.68 + 0.15)))
  })
  return report(
    m,
    [
      ['表面样点', coords.length],
      ['纵向偏移', f(delta) + ' m'],
      ['深度 RMSE', f(Math.abs(delta)) + ' m']
    ],
    'RMSE = √mean((z′ − z)²)',
    [
      ['表面', C.amber],
      ['模拟回波', C.mint]
    ]
  )
}
export function waymoworldmodel(step, v) {
  return [branchTest, occluded, weather, dual][step](v[step])
}

function timeline(index) {
  const m = exhibit([9.1, 10.78, 12.46], [0.14, 1.74, -0.39]),
    g = m.root
  calibrationBox(m)
  vehicle(g)
  const angles = [-0.19, 0.19, -1.25, 1.25, -2.63, 2.63]
  const slots = [-2, -1, -0.5, -0.1, 0]
  const at = slots[index]
  let active = 0
  angles.forEach((a, k) => {
    const front = k < 2
    const dirs = front ? [0, 1, 2, 3, 4] : [1, 3, 4]
    const root = group(g, [4.36 * Math.sin(a), 0, -4.36 * Math.cos(a)])
    root.rotation.y = -a
    for (const j of dirs) {
      const h = 0.5 + j * 0.744,
        selected = j === index,
        c = selected ? C.amber : C.ice
      if (selected) active++
      const tile = group(root, [0, h, 0])
      box(tile, [0, 0, 0], [1.47, 0.603, 0.034], ink(c, selected ? 0.38 : 0.118))
      frame(tile, [0, 0, 0], [1.47, 0.603, 0.036], c, selected ? 1 : 0.45)
      const strokes = []
      for (let q = 0; q < 6; q++) {
        const x = (q - 2.5) * 0.22
        strokes.push([
          [x, -0.232, 0.027],
          [x, 0.235, 0.027]
        ])
      }
      lines(tile, strokes, c, 0.26)
      stroke(
        tile,
        [
          [-0.71, 0, 0.028],
          [0.71, 0, 0.028]
        ],
        c,
        0.45
      )
      if (selected) {
        const pos = [root.position.x, h, root.position.z]
        stroke(g, [[0, 1.42, 0], pos], c, 0.68)
        animatePath(m, [pos, [0, 1.42, 0]], c, 0.067, 2, k / 6)
      }
    }
  })
  const n = Math.round(10 * Math.min(1.9, Math.abs(at)))
  for (let i = 0; i < 20; i++)
    box(
      g,
      [-1.94 + i * 0.2, 0.11, 3.1],
      [0.118, i === n ? 0.49 : 0.118, 0.118],
      ink(i === n && at >= -1.9 ? C.amber : C.mint)
    )
  m.label([0, 3.94, -4.29], '广角 + 长焦', C.ice)
  m.label([0.33, 0.4, 3.36], '20 个位姿', C.mint)
  return report(
    m,
    [
      ['当前时刻', f(at, 1) + ' s'],
      ['这一刻的帧', active],
      ['输入总计', '22 帧']
    ],
    '2 × 5 + 4 × 3 = 22',
    [
      ['采样帧', C.ice],
      ['当前时刻', C.amber],
      ['位姿', C.mint]
    ]
  )
}
function instruction(choice) {
  const m = exhibit([9.91, 27.34, 15.78], [0, 0.24, -8.4]),
    g = m.root
  junction(g, { details: false, signals: true })
  vehicle(g)
  const bike = cyclist(g, [5.3, 0, -14.12])
  for (const side of [-1, 0, 1]) {
    const path = path3(branchPath(side, 36), 0.114)
    if (side === choice - 1) track(m, path, C.mint, 0.36)
    else stroke(g, path, C.gray, 0.69, 0.37)
  }
  const msg = ['左转', '直行', '右转'][choice]
  m.label([5.3, 2.11, -14.12], '骑行者', C.amber)
  m.label([0, 2.19, 0], msg, C.mint)
  m.animate((t) => {
    bike.position.z = -12.15 - 6 * t
    bike.rotation.y = Math.PI / 2
    bike.travel(6 * t)
  })
  return report(
    m,
    [
      ['指令', msg],
      ['场景输入', '固定'],
      ['候选类型', 3]
    ],
    'p(轨迹 | 图像, 位姿, 指令)',
    [
      ['条件路径', C.mint],
      ['其他方向', C.gray]
    ]
  )
}
function integrateView(curvature) {
  const { path, theta } = integrate(curvature)
  const points = path3(path, 0.165)
  const mid = points[32]
  const m = exhibit([mid[0] + 17.65, 30, mid[2] + 19.86], [mid[0], 0, mid[2]]),
    g = m.root
  grid(g, [0, -0.068, -11], 60, 1, 0x46708a, 0.41)
  ribbon(g, points, 2.72, 0x204863, 0.43)
  ribbon(g, points, 0.117, C.mint)
  const car = vehicle(g)
  for (let i = 1; i < points.length; i++) {
    marker(g, points[i], i % 10 === 0 ? 0.184 : 0.089, i % 10 === 0 ? C.amber : C.mint)
    if (i % 10 === 0) m.label([points[i][0], 0.56, points[i][2]], i / 10 + ' s', C.amber)
  }
  const curve = new T.CatmullRomCurve3(path3(path, 0.19).map(V))
  m.animate((t) => {
    const k = clamp(t * 1.28)
    curve.getPoint(k, car.position)
    car.rotation.y = -k * theta
    car.travel(k * 25.6, curvature)
  })
  return report(
    m,
    [
      ['间隔', '0.1 s'],
      ['总路程', '25.6 m'],
      ['航向改变', f((theta * 180) / Math.PI, 1) + '°']
    ],
    'Δθ = v · κ · Δt',
    [
      ['0.1 s 位姿', C.mint],
      ['整秒', C.amber]
    ]
  )
}
function evaluate(k) {
  const m = exhibit([16.24, 21.3, 8.52], [2.11, 0.4, -9.7]),
    g = m.root
  const truth = integrate(0.031, 4, 50).path
  const curves = [0.064, -0.004, 0.043, 0.021, 0.026, 0.032].slice(0, k)
  grid(g, [1, -0.021, -9], 40, 1, 0x39516a, 0.61)
  vehicle(g)
  const estimates = curves.map((c) => integrate(c, 4, 50).path)
  const errors = estimates.map((path) => ade(truth, path)),
    min = Math.min(...errors)
  track(m, path3(truth, 0.06), C.white, 0.125, false)
  estimates.forEach((path, i) => {
    const c = i === 0 ? C.amber : errors[i] === min ? C.mint : C.ice
    const p = path3(path, 0.117 + 0.018 * i)
    ribbon(g, p, i === 0 ? 0.224 : 0.114, c, 0.84)
    animatePath(m, p, c, 0.14, 1)
    m.label(p.at(-1), f(errors[i]) + ' m', c)
    if (i === 0)
      for (let j = 10; j <= 50; j += 10) stroke(g, [p[j], [truth[j][0], 0.06, truth[j][1]]], C.amber, 0.68, 0.142)
  })
  m.trace = {
    title: '每条轨迹与记录的距离',
    head: ['候选', '曲率 / m⁻¹', 'ADE / m'],
    rows: errors.map((v, i) => [i === 0 ? '1 · 已选' : i + 1, f(curves[i], 3), f(v, 4)]),
    selected: errors.indexOf(min),
    note: '用 50 个未来时刻计算平均位移误差。橙行是事后借助真值才找到的最小误差，第一行是示例系统实际选中的轨迹。'
  }
  return report(
    m,
    [
      ['候选 K', k],
      ['已选 ADE', f(errors[0]) + ' m'],
      ['minADE', f(min) + ' m']
    ],
    'minₖ meanₜ ‖pₖ,ₜ − pₜ‖₂',
    [
      ['记录', C.white],
      ['已选', C.amber],
      ['最接近', C.mint]
    ]
  )
}
export function alpamayo(step, v) {
  return [timeline, instruction, integrateView, evaluate][step](v[step])
}

function suite(layer) {
  const m = exhibit([6.8, 5.68, -7.05], [0, 0.81, 0]),
    g = m.root
  const car = vehicle(g)
  sensorRack(car, { full: true })
  grid(g, [0, -0.027, 0], 40, 0.65, 0x31556f, 0.47)
  const eye = (angle, r, h) => [Math.sin(angle) * r, h, -Math.cos(angle) * r]
  if (layer === 0 || layer === 1) {
    for (let i = 0; i < 13; i++) {
      const a = (tau * i) / 13,
        o = eye(a, 0.316, 1.674)
      if (layer === 0) marker(g, o, 0.022, C.amber)
      viewCone(g, o, a, 4.87, 0.57, C.amber, layer === 1 ? 0.068 : 0.025, -0.24)
    }
    m.label([-0.45, 2.03, -0.1], 'CAM × 13', C.amber, [-92, -19])
  }
  if (layer === 0 || layer === 2) {
    const o = [0, 1.82, 0],
      rnd = random(81)
    const scan = group(g)
    const fan = []
    for (let j = 0; j < 23; j++) fan.push([o, eye(j * 0.028, 5.3 + (j % 3) * 0.025, 0.083)])
    lines(scan, fan, C.mint, 0.35)
    const points = []
    for (let i = 0; i < 4300; i++) {
      const a = rnd() * tau,
        r = 4.12 + rnd() * 1.57
      const y = rnd() * 0.12 + ((a > 1.5 && a < 3) || (a > 5 && a < 5.34) ? rnd() * 1.24 : 0)
      points.push(eye(a, r, y))
    }
    cloud(g, points, C.mint, 0.034, 0.73)
    const pulseOrigins = [
      [0, 0.093, 0],
      [1.031, 0.097, -1.14],
      [-1.031, 0.097, -1.14],
      [0, 0.097, 2.26]
    ]
    for (const pos of pulseOrigins) pulse(m, pos, C.mint, pos[0] === 0 && pos[2] === 0 ? 5.44 : 1.74, 3)
    m.label([1.067, 1.16, -1.08], 'LiDAR × 4', C.mint, [16, -10])
    m.animate((t) => (scan.rotation.y = tau * t))
  }
  if (layer === 0 || layer === 3) {
    for (let i = 0; i < 6; i++) {
      const theta = (i * tau) / 6
      const ray = group(g)
      ray.rotation.y = -theta
      for (let j = 0; j < 5; j++) {
        const r = 2.61 + 0.55 * j
        const band = ring(ray, [0, 0.116, 0], r, 0.031, C.ice, 0.83, Math.PI / 2 - 0.37, 0.74)
        m.animate((t) => {
          band.material.opacity = 0.24 + 0.65 * (0.5 + 0.5 * Math.cos(t * tau * 3 - j * 1.15))
        })
      }
    }
    m.label([1.57, 0.18, 2.2], 'RADAR × 6', C.ice, [8, 0])
  }
  if (layer > 0)
    m.secondary = [
      null,
      { eye: [0.372, 1.839, -0.706], focus: [0.127, 1.69, -0.19], label: '相机 · 镜头阵列示意' },
      { eye: [0.34, 1.957, -0.72], focus: [0, 1.812, 0], label: '激光雷达 · 车顶示意' },
      { eye: [0.224, 0.646, -2.785], focus: [0, 0.542, -2.477], label: '雷达 · 前部示意' }
    ][layer]
  return report(
    m,
    [
      ['相机', 13],
      ['激光雷达', 4],
      ['成像雷达', 6]
    ],
    'Gen 6  ·  13 + 4 + 6   /   EARs',
    [
      ['相机', C.amber],
      ['激光', C.mint],
      ['雷达', C.ice]
    ]
  )
}
function radialVelocity(deg) {
  const m = exhibit([9.13, 23.14, 7.52], [0, 0.31, -6.69]),
    g = m.root
  grid(g, [0, -0.048, -6], 40, 1, 0x42566b, 0.55)
  const car = vehicle(g)
  sensorRack(car, { full: true })
  const theta = rad(deg),
    speed = 8,
    vr = speed * Math.cos(theta)
  vehicle(g, [0, 0, -11], 0x40779a, -theta)
  const src = [0, 2.14, -11],
    velocity = [6 * Math.sin(theta), 2.14, -11 - 6 * Math.cos(theta)],
    proj = [0, 2.14, velocity[2]]
  stroke(
    g,
    [
      [0, 2.14, 0],
      [0, 2.14, -18]
    ],
    C.gray,
    1,
    0.32
  )
  arrow(g, src, velocity, C.ice, 0.078)
  if (Math.abs(vr) > 0.01) arrow(g, [0, 2.23, -11], [0, 2.23, proj[2]], C.amber, 0.065)
  else marker(g, src, 0.112, C.amber)
  stroke(g, [velocity, proj], C.white, 0.73, 0.15)
  pulse(m, [0, 0.042, 0], C.ice, 11, 3)
  m.label(velocity, '8 m/s', C.ice, [6, -8])
  m.label(proj, f(vr) + ' m/s', C.amber, [-87, 15])
  return report(
    m,
    [
      ['相对速率', '8.00 m/s'],
      ['夹角', deg + '°'],
      ['径向速度', f(vr) + ' m/s']
    ],
    'vᵣ = 8 × cos(' + deg + '°)',
    [
      ['相对速度', C.ice],
      ['径向分量', C.amber]
    ]
  )
}
function operations(level) {
  const m = exhibit([13, 17.8, 17.8], [0, 0.65, 0]),
    g = m.root
  grid(g, [0, -0.059, 0], 40, 1, 0x354458, 0.47)
  const caps = [2, 1, 0, 2, 2, 0, 1, 2, 1],
    rand = random(292)
  let active = 0
  const houses = []
  for (let i = 0; i < 9; i++) {
    const x = ((i % 3) - 1) * 5,
      z = (Math.floor(i / 3) - 1) * 5
    const allowed = level <= caps[i]
    const c = allowed ? C.mint : level === 3 ? C.gray : C.hot
    if (allowed) active++
    box(g, [x, 0.106, z], [4.13, 0.21, 4.13], ink(c, allowed ? 0.26 : 0.156))
    frame(g, [x, 0.108, z], [4.13, 0.21, 4.13], c, 0.66)
    for (let j = 0; j < 6; j++) {
      const h = 0.66 + rand() * 2.84
      houses.push([
        [x - 1.22 + (j % 3) * 1.135, h / 2 + 0.218, z - 0.97 + Math.floor(j / 3) * 1.79],
        [0.87, h, 1.29],
        allowed ? 0x315c69 : 0x283841
      ])
    }
    if (!allowed) {
      box(g, [x, 0.4, z], [4.48, 0.069, 4.48], ink(0x409be1, 0.4))
      continue
    }
    const road = [
      [x - 2.49, 0.09, z - 2.49],
      [x - 2.49, 0.09, z + 2.49],
      [x + 2.49, 0.09, z + 2.49],
      [x + 2.49, 0.09, z - 2.49],
      [x - 2.49, 0.09, z - 2.49]
    ]
    stroke(g, road, C.mint, 0.96)
    const cursor = marker(g, road[0], 0.125, C.mint)
    m.animate((t) => {
      const progress = ((t + i / 9) % 1) * 4,
        j = Math.floor(progress)
      cursor.position.lerpVectors(V(road[j]), V(road[j + 1]), progress - j)
    })
  }
  cells(g, houses, 1, { lit: true })
  m.label([0, 3.74, 0], level === 3 ? '暂停运营' : '开放 ' + active + ' 个街区', level === 3 ? C.hot : C.mint)
  return report(
    m,
    [
      ['开放', active],
      ['暂缓', 9 - active],
      ['面积比例', pct(active / 9)]
    ],
    '示例 ODD  ·  ' + active + ' / 9 街区',
    [
      ['服务中', C.mint],
      ['暂停', C.gray]
    ]
  )
}
function claims(k) {
  const m = exhibit([6.21, 5.6, 11.2], [0, 1.35, 0]),
    g = m.root
  calibrationBox(m)
  const reductions = [95.2, 94.6, 94.3]
  const pctLower = reductions[k],
    left = 100 - pctLower
  for (const [x, n, c] of [
    [-2.47, 100, C.gray],
    [2.47, left, C.mint]
  ]) {
    const bars = []
    for (let i = 0; i < 100; i++) {
      const y = n >= i + 1 ? 0.21 : clamp(n - i) * 0.21
      const pos = [x + ((i % 10) - 4.5) * 0.354, 0, (Math.floor(i / 10) - 4.5) * 0.354]
      bars.push([[pos[0], 0.088, pos[2]], [0.28, 0.115, 0.28], 0x253c4c])
      if (y > 0.0001) bars.push([[pos[0], 0.14 + y / 2, pos[2]], [0.28, y, 0.28], c])
    }
    cells(g, bars)
    const h = (3.62 * n) / 100
    const bar = box(g, [x, 0.32 + h / 2, -2.22], [3.54, h, 0.54], ink(c, 0.88))
    m.animate((t) => {
      const k = ease(0.32 + t * 2)
      bar.scale.y = k
      bar.position.y = 0.32 + (k * h) / 2
    })
    m.label([x, 0.63 + h, -2.22], (x < 0 ? '人类基线 ' : 'Waymo ') + f(n, 1), c)
  }
  m.trace = {
    title: '人伤责任理赔率的不同基线',
    head: ['人类驾驶对照组', '相对减少', '相对值'],
    rows: reductions.map((v, i) => [['全部投保车', '2020+', '2020+ 含 ADAS'][i], f(v, 1) + '%', f(100 - v, 1)]),
    selected: k,
    note: '每行都把各自的人类对照组归一为 100。“相对值”是 100 乘以两组理赔率之比，不是每一百英里发生的理赔次数。'
  }
  return report(
    m,
    [
      ['无人英里', '2.207 亿'],
      ['人类基线', 100],
      ['相对减少', f(pctLower, 1) + '%']
    ],
    '相对理赔率 = ' + f(left, 1) + ' / 100',
    [
      ['人伤责任理赔基线', C.gray],
      ['Waymo', C.mint]
    ]
  )
}
export function waymodriver(step, v) {
  return [suite, radialVelocity, operations, claims][step](v[step])
}

const orbit = (theta, r, y = 0) => [r * Math.sin(theta), y, -r * Math.cos(theta)]
function surroundFloor(m, hero = false) {
  const g = m.root
  const step = hero ? 0.43 : 0.65
  grid(g, [0, -0.048, 0], 62, step, 0x335a77, 0.36)
  for (const radius of [2.92, 4.15, 5.83]) ring(g, [0, 0.021, 0], radius, 0.011, 0x5996c3, 0.55)
  const ticks = []
  for (let i = 0; i < 180; i++)
    ticks.push([orbit((tau * i) / 180, 3.82, 0.055), orbit((tau * i) / 180, i % 5 === 0 ? 4.086 : 3.92, 0.055)])
  lines(g, ticks, 0x90bfdb, 0.59)
  for (const s of [-1, 1]) {
    const segs = []
    for (let i = -18; i <= 18; i++) {
      segs.push([
        [s * 1.95, 0.041, i * 0.68],
        [s * 1.95, 0.041, i * 0.68 + 0.32]
      ])
    }
    lines(g, segs, 0xb2d9f5, 0.63)
  }
}
export function vision(angle, hero = false) {
  const m = exhibit(hero ? [5.2, 3.66, -6.05] : [9.2, 10.8, -10.48], [0, 0.66, 0]),
    g = m.root
  surroundFloor(m, hero)
  vehicle(g, [0, 0, 0], hero ? 0xb9c9d5 : 0xc1cfdb)
  const hits = viewHits(angle)
  const target = orbit(rad(angle), 4.33, 0.113)
  const blue = 0x55c4fa
  for (let i = 0; i < 8; i++) {
    const a = (i * tau) / 8
    const c = hits[i] ? C.amber : blue
    const o = [0, 1.31, 0]
    const shell = group(g)
    const radius = hero ? 6.7 : 5.3
    const cone = (u, v) => orbit(a + rad((u - 0.5) * 72), lerp(0.19, radius, v), lerp(o[1], 0.016, v))
    surface(shell, 28, 1, cone, ink(c, hits[i] ? 0.1 : 0.032))
    const arc = path2(42, (t) => cone(t, 1))
    stroke(shell, arc, c, 0.61)
    const sides = []
    for (let j = 0; j <= 12; j++) {
      const start = orbit(a + rad((j / 12 - 0.5) * 72), 0.65, 1.18)
      const end = cone(j / 12, 1)
      if (j === 0 || j === 12) stroke(shell, [start, end], c, hits[i] ? 0.82 : 0.46)
      else sides.push([start, end])
    }
    lines(g, sides, c, hits[i] ? 0.189 : 0.074)
    const eye = orbit(a, 0.802, 1.389)
    if (i === 0) {
      eye[2] = -0.522
      eye[1] = 1.486
    }
    if (i === 4) {
      eye[2] = 1.745
      eye[1] = 1.294
    }
    if (i === 2 || i === 6) eye[1] = 1.19
    marker(g, eye, hits[i] ? 0.069 : 0.049, c)
    const orb = marker(g, eye, 0.102, c)
    orb.material.opacity = 0.15
    orb.material.transparent = true
    if (hits[i] && !hero) {
      const path = [eye, target]
      pipe(g, path, 0.014, ink(C.amber))
      animatePath(m, path, C.white, 0.047, 2)
    }
    if (hero) {
      const hub = orbit(a, radius, 0.013)
      animatePath(m, [eye, hub], c, 0.041, 2, i / 8)
    }
  }
  const rnd = random(751),
    pos = [],
    colors = []
  for (let i = 0; i < (hero ? 12900 : 5600); i++) {
    const a = rnd() * tau,
      dist = hero ? 3.39 + rnd() * 6.95 : 5.41 + rnd() * 2.86
    const x = dist * Math.sin(a),
      z = dist * Math.cos(a)
    if (hero && Math.abs(x) < 2.75 && Math.abs(z) < 4.63) continue
    const y = rnd() * 0.052 + ((x < -3.26 || z > 3.92) && rnd() < 0.34 ? rnd() ** 2 * 1.65 : 0)
    pos.push([x, y, z])
    colors.push(tint(0x153854, blue, rnd() ** 2))
  }
  cloud(g, pos, colors, hero ? 0.021 : 0.034, 0.82)
  if (!hero) {
    locator(m, target, C.amber, 0.126)
    m.label(target, '地面目标', C.amber, [0, -19])
    m.label([-0.22, 1.68, 0.042], 'FSD · 环视示意', C.white, [0, -7])
  } else {
    for (const s of [-1, 1]) {
      ribbon(
        g,
        [
          [s * 0.81, 0.01, -2.49],
          [s * 0.81, 0.01, -7.2]
        ],
        0.028,
        C.ice,
        0.8
      )
      surface(
        g,
        14,
        3,
        (u, v) => [(0.713 + (u - 0.5) * (0.28 + 2 * v)) * s, 0.041, -2.399 - v * 4.7],
        ink(0x83d5ff, 0.05)
      )
    }
    for (let j = 0; j < 3; j++) {
      const arc = ring(g, [0, 0.068, 0], 3 + j * 0.018, 0.017, blue, 0.78, 0.16, 1.3)
      m.animate((t) => {
        arc.rotation.z = t * tau + 0.006 * j
      })
    }
  }
  return report(
    m,
    [
      ['示意镜头', '8 路'],
      ['单路水平视场', '72°'],
      ['几何覆盖', hits.filter(Boolean).length + ' 路']
    ],
    '|wrap(θ − θᵢ)| ≤ 36°',
    [
      ['覆盖目标', C.amber],
      ['其他视锥', blue]
    ]
  )
}
function encoder(branch) {
  const m = exhibit([7.8, 6.4, 11.6], [0, 2.55, -0.32]),
    g = m.root
  grid(g, [0, -0.037, 0], 48, 0.52, 0x415c77, 0.37)
  vehicle(g)
  const top = group(g, [0, 2.89, 0]),
    tiles = [],
    rand = random(24)
  for (let i = 0; i < 8; i++)
    for (let j = 0; j < 5; j++) {
      const h = 0.083 + rand() * 0.26
      tiles.push([[(i - 3.5) * 0.39, h / 2, (j - 2) * 0.39], [0.344, h, 0.344], tint(0x153366, C.ice, rand())])
    }
  cells(top, tiles)
  frame(top, [0, 0.176, 0], [3.246, 0.482, 2.08], C.ice, 0.83)
  m.label([-1.76, 3.36, 0.38], '共享视觉特征', C.ice, [-56, -6])
  const feeds = []
  for (let j = 0; j < 8; j++) {
    const a = (tau * j) / 8
    const start = orbit(a, 1.07, 1.38),
      end = [Math.sin(a) * 1.29, 2.9, -Math.cos(a) * 0.7]
    marker(g, start, 0.057, C.ice)
    feeds.push([start, end])
    animatePath(m, [start, end], C.ice, 0.043, 2, j / 8)
  }
  lines(g, feeds, C.ice, 0.55)
  for (const s of [-1, 1]) {
    const enabled = branch === 0 || branch === (s === -1 ? 1 : 2)
    const c = enabled ? (s === -1 ? C.mint : C.amber) : 0x354858
    const path = [
      [0.4 * s, 3.29, 0],
      [1.72 * s, 3.87, 0],
      [3.81 * s, 3.78, 0]
    ]
    pipe(g, path, 0.022, ink(c))
    if (enabled) animatePath(m, path, c, 0.095, 2, s === 1 ? 0.5 : 0)
    const goal = group(g, [3.81 * s, 3.78, 0])
    if (s === -1) {
      frame(goal, [0, 0.39, 0], [2.15, 0.72, 2.54], c, 0.63)
      grid(goal, [0, 0.04, 0], 6, 0.342, c, 0.36)
      const course = path2(17, (t) => [-0.62 + 1.28 * t * t, 0.18, 1.04 - 2.21 * t])
      pipe(goal, course, 0.052, ink(c))
      if (enabled) animatePath(m, course, C.white, 0.095, 2, 0, goal)
    } else {
      for (let j = 0; j < 3; j++) {
        const screen = group(goal, [-j * 0.08, 0.57 + j * 0.08, -j * 0.22])
        frame(screen, [0, 0, 0], [1.98, 1.12, 0.04], c, 0.84)
        box(screen, [0, 0, 0], [1.95, 1.08, 0.014], ink(c, 0.13))
        stroke(
          screen,
          [
            [-0.54, -0.49, 0.026],
            [-0.08, 0.11, 0.026],
            [0.16, 0.11, 0.026],
            [0.51, -0.49, 0.026]
          ],
          c,
          0.89
        )
      }
    }
    m.label([3.81 * s, 5.29, 0], s === -1 ? '驾驶任务' : 'Reality View', c, [-39, 0])
  }
  return report(
    m,
    [
      ['视觉输入', '多帧'],
      ['编码', '共享'],
      ['高亮分支', branch === 0 ? '2 路' : '1 路']
    ],
    '视频 → 特征 → 驾驶 / 显示',
    [
      ['复用特征', C.ice],
      ['驾驶', C.mint],
      ['显示', C.amber]
    ]
  )
}
function navigation(weight) {
  const m = exhibit([17.17, 23.14, 15.36], [6.6, 0.166, -6.9]),
    g = m.root
  grid(g, [6, 0, -6], 45, 1, 0x3a5973, 0.47)
  const scores = preference(weight),
    selected = scores[0] <= scores[1] ? 0 : 1
  const data = [],
    rand = random(54)
  for (let i = 0; i < 4; i++)
    for (let j = 0; j < 4; j++) {
      const x = 2.9 + 2.64 * i,
        z = -(2.76 + 2.64 * j)
      const h = 1.6 + rand() * 3.3
      data.push([[x, h / 2, z], [2.22, h, 2.18], tint(0x203346, 0x4e6c7e, rand())])
      if (rand() > 0.5) data.push([[x + 0.19, h + 0.231, z + 0.26], [1.13, 0.462, 0.72], 0x658195])
    }
  cells(g, data, 1, { lit: true })
  const make = (points) => new T.CatmullRomCurve3(points.map(V)).getPoints(88).map((v) => v.toArray())
  const routes = [
    make([
      [0, 0.145, 2],
      [0, 0.145, -5],
      [0, 0.145, -12],
      [0.54, 0.145, -13.52],
      [2, 0.145, -14],
      [8, 0.145, -14],
      [14, 0.145, -14]
    ]),
    make([
      [0, 0.145, 2],
      [7, 0.145, 2],
      [12, 0.145, 2],
      [13.46, 0.145, 1.46],
      [14, 0.145, 0],
      [14, 0.145, -8],
      [14, 0.145, -14]
    ])
  ]
  routes.forEach((route, i) => {
    const c = selected === i ? C.mint : C.gray
    ribbon(g, route, 2.81, 0x1d3245, 0.85)
    const raised = route.map(([x, , z]) => [x, 0.22, z])
    track(m, raised, c, 0.182, i === selected)
    m.label(raised[46], (i ? 'B  ' : 'A  ') + f(scores[i], 1), c, [0, -13])
  })
  const car = vehicle(g, [0, 0.16, 2.5])
  const spline = new T.CatmullRomCurve3(routes[selected].map(V))
  m.animate((t) => {
    const u = 0.98 * ease(t)
    spline.getPointAt(u, car.position)
    const tan = spline.getTangentAt(u)
    car.rotation.y = Math.atan2(-tan.x, -tan.z)
    const d = 0.01
    const [a, b] = [Math.max(0, u - d), Math.min(1, u + d)]
    const ta = spline.getTangentAt(a),
      tb = spline.getTangentAt(b)
    const k = Math.atan2(ta.x * tb.z - ta.z * tb.x, ta.dot(tb)) / ((b - a) * spline.getLength())
    car.travel(u * spline.getLength(), clamp(k, -0.22, 0.22), 0)
  })
  locator(m, [14, 2.3, -14], C.amber, 0.26)
  m.label([14, 2.56, -14], '目的地', C.amber)
  m.trace = {
    title: '路线排名示例',
    head: ['路线', '用时 / s', '偏好折算 / s', '代价 / s'],
    rows: scores.map((v, i) => [i ? 'B' : 'A', i ? 26 : 22, f((i ? 0.86 : 0.18) * weight), f(v)]),
    selected,
    note: '在这个教学例子里，λ 超过 4 ÷ (0.86 − 0.18) ≈ 5.88 秒时，路线 B 的偏好优势足以抵消多花的 4 秒。Tesla 未公开实际评分函数。'
  }
  return report(
    m,
    [
      ['A · 22 s', f(scores[0])],
      ['B · 26 s', f(scores[1])],
      ['选择', selected ? 'B' : 'A']
    ],
    'J = 时间 − λ × 偏好  (0.18 / 0.86)',
    [
      ['入选路线', C.mint],
      ['备选', C.gray]
    ]
  )
}

// A conditional parking *ranking* example. Keep vehicle trajectories distinct
// from the unknown cost function of any deployed product.
function parking(history) {
  const m = exhibit([10.64, 17.68, 11.93], [0, 0.77, 0.61]),
    g = m.root
  const { scores, chosen, shares, seen, base } = parkingScores(history)
  grid(g, [0, -0.193, 0], 48, 1, 0x4d6580, 0.34)
  box(g, [0, -0.095, 1.4], [18, 0.178, 22], ink(0x192839))
  for (let i = -2; i <= 2; i++) {
    const x = i * 3.21
    const occupied = i === 0 || Math.abs(i) === 2
    if (occupied) vehicle(g, [x, 0, -3.63], i === 0 ? 0x526376 : 0x71889a, i < 0 ? 0 : Math.PI)
    for (const s of [-1, 1]) {
      box(g, [x + 0.73 * s, 0.13, -6.1], [0.58, 0.22, 0.185], paint(0x9eabaf), 0.052)
      box(g, [x + 0.73 * s, 0.249, -6.1], [0.26, 0.03, 0.19], ink(C.amber))
    }
    box(g, [x - 1.6, 0.025, -3.66], [0.071, 0.028, 6.02], ink(0x92b1c6))
  }
  box(g, [8.02, 0.025, -3.66], [0.071, 0.028, 6.02], ink(0x92b1c6))
  box(g, [0, 0.076, -6.68], [16.88, 0.18, 0.23], ink(0x6a88a2))
  m.label([0, 2.04, -4], '已占用', C.gray, [-22, -6])
  const path = (u, i) => [(i ? 1 : -1) * 3.21 * ease(u / 0.67), 0.095, 10 - 13.63 * u]
  for (let i = 0; i < 2; i++) {
    const x = (i ? 1 : -1) * 3.21
    const c = i === chosen ? C.mint : C.ice
    const p = path2(68, (t) => path(t, i))
    ribbon(g, p, i === chosen ? 0.143 : 0.069, c, i === chosen ? 0.97 : 0.4)
    box(g, [x, 0.064, -3.58], [3.014, 0.055, 5.8], ink(c, i === chosen ? 0.27 : 0.097))
    reflectedFrame(m, [x, 0.868, -3.58], [2.12, 1.67, 4.81], c, 0, 0.96, 0.02)
    m.label([x, 2.04, -4.28], (i ? 'B' : 'A') + ' · ' + f(scores[i], 3), c, [-30, -5])
    for (let j = 0; j < Math.round(shares[i] * 12); j++) {
      const xx = x + ((j % 6) - 2.5) * 0.38,
        zz = -7.31 - Math.floor(j / 6) * 0.44
      box(g, [xx, 0.25, zz], [0.31, 0.49, 0.31], ink(c, 0.86))
    }
  }
  const car = vehicle(g, [0, 0, 10])
  const arc = new T.CatmullRomCurve3(path2(72, (t) => V(path(t, chosen))))
  const lengths = arc.getLengths(200)
  m.animate((p) => {
    const t = ease(Math.min(1, p * 1.19))
    const [x, , z] = path(t, chosen)
    car.position.set(x, 0, z)
    const dx = path(t + 0.004, chosen)[0] - path(t - 0.004, chosen)[0]
    car.rotation.y = -Math.atan2(dx, 13.63 * 0.008)
    const slope = dx / (13.63 * 0.008)
    const ddx = path(t + 0.004, chosen)[0] - 2 * x + path(t - 0.004, chosen)[0]
    const bend = ddx / ((13.63 * 0.004) ** 2 * (1 + slope * slope) ** 1.5)
    const j = Math.min(199, Math.floor(200 * t))
    car.travel(lerp(lengths[j], lengths[j + 1], 200 * t - j), bend, 0)
  })
  m.trace = {
    title: '只对两个空车位排序',
    head: ['车位', '历史次数', '平滑后 p', '基础代价', '最终代价'],
    rows: scores.map((v, i) => [i ? 'B' : 'A', seen[i], f(shares[i], 3), f(base[i]), f(v, 3)]),
    selected: chosen,
    note: '平滑后 p = (次数 + 1) / (总次数 + 2)。没有历史记录时，两个偏好相等，排名只取决于基础代价。表内是为教学设定的数值。'
  }
  return report(
    m,
    [
      ['偏好 A', pct(shares[0])],
      ['偏好 B', pct(shares[1])],
      ['选择', chosen ? 'B' : 'A']
    ],
    'J = 基础代价 − 0.35 p',
    [
      ['入选车位', C.mint],
      ['备选', C.ice],
      ['已占用', C.gray]
    ]
  )
}

// All eight views are rendered from one synthetic scene at exact n / 36 s.
// These textures are for the timing diagram only. No display model is executed.
const strips = new WeakMap()
function renderStrip(renderer, scene) {
  if (strips.has(renderer)) return strips.get(renderer)
  const clip = new T.Scene()
  clip.environment = scene.environment
  clip.environmentIntensity = scene.environmentIntensity
  clip.background = new T.Color(0x1a2f47)
  clip.fog = new T.FogExp2(0x14233a, 0.023)
  for (const light of scene.children.filter((o) => o.isLight)) clip.add(light.clone())
  const camera = new T.PerspectiveCamera(40, 16 / 9, 0.08, 200)
  camera.position.set(-0.72, 4.6, 6.7)
  camera.lookAt(0, 0.69, -4.69)
  const world = group(clip)
  junction(world, { z: -12.7, details: true, signals: true })
  const sedan = vehicle(clip)
  const crossing = cyclist(world, [-4.68, 0, -12.7])
  const approaching = lorry(world, [-3.77, 0, -21.2], Math.PI)
  ribbon(
    world,
    [
      [0, 0.045, -2.47],
      [0, 0.045, -21]
    ],
    0.128,
    C.ice
  )
  const initial = renderer.getRenderTarget(),
    frames = []
  try {
    for (let i = 0; i < 8; i++) {
      const t = i / 36
      world.position.z = t * 10
      crossing.position.x = -4.68 + t * 4
      crossing.travel(t * 4)
      approaching.position.z = -21.2 + 6 * t
      approaching.travel(6 * t)
      sedan.travel(t * 10)
      const target = new T.WebGLRenderTarget(640, 360, { depthBuffer: true, stencilBuffer: false })
      renderer.setRenderTarget(target)
      renderer.render(clip, camera)
      target.texture.userData.cached = true
      frames.push(target)
    }
  } finally {
    renderer.setRenderTarget(initial)
    release(clip)
  }
  renderer.domElement.addEventListener(
    'webglcontextlost',
    () => {
      frames.forEach((t) => t.dispose())
      strips.delete(renderer)
    },
    { once: true }
  )
  strips.set(renderer, frames)
  return frames
}
function frameClock(n) {
  const m = exhibit([0.64, 4.87, 13.92], [0, 2.52, 0.26]),
    g = m.root
  grid(g, [0, -0.089, 0], 54, 0.5, 0x34547a, 0.47)
  const screens = []
  function screen(slot, center, width, rotation, c) {
    const mount = group(g, center)
    mount.rotation.x = rotation
    const mat = ink(0xffffff)
    const panel = new T.Mesh(new T.PlaneGeometry(width, (width * 9) / 16), mat)
    mount.add(panel)
    frame(mount, [0, 0, 0], [width + 0.031, (width * 9) / 16 + 0.029, 0.055], c)
    screens.push({ mat, slot })
    return mount
  }
  screen(n - 1, [0, 3.42, -1.52], 7.43, -0.06, C.ice)
  for (let i = 0; i < 8; i++) {
    const k = i - 3.5,
      x = k * 1.43,
      active = n === i + 1,
      z = 2.1 - 0.096 * k * k
    const c = active ? C.amber : 0x718aa1
    const mount = screen(i, [x, active ? 1.04 : 0.64, z], 1.305, -0.45, c)
    mount.rotation.y = -k * 0.047
    const at = [x, 0.11, z + 0.72]
    ring(g, at, 0.111, 0.041, c)
    if (active) {
      m.label([x, 1.65, z], '第 ' + n + ' 帧', c, [-24, -4])
      const path = [
        [x, 1.18, z - 0.13],
        [x, 1.68, z - 0.6],
        [0, 1.24, -1.44]
      ]
      pipe(g, path, 0.019, ink(c, 0.7))
      animatePath(m, path, c, 0.083, 3)
    }
  }
  const link = [
    [5.02, 0.13, 0.54],
    [5.38, 0.52, -0.69],
    [5.26, 2.11, -1.96],
    [4.77, 2.8, -2.11]
  ]
  pipe(g, link, 0.022, ink(C.mint))
  animatePath(m, link, C.mint, 0.086, 2)
  arrow(g, link[2], link[3], C.mint, 0.045)
  m.label(link[3], '下一组', C.mint, [-24, -3])
  m.prepaint = (renderer, scene) => {
    const frames = renderStrip(renderer, scene)
    for (const { mat, slot } of screens) {
      mat.map = frames[slot].texture
      mat.needsUpdate = true
    }
    m.prepaint = null
  }
  const t = clipClock(n)
  m.trace = {
    title: '按每秒 36 帧换算时间',
    head: ['序号', '采样时刻 / ms', '下一帧时刻 / ms'],
    rows: Array.from({ length: 8 }, (_, i) => {
      const tick = clipClock(i + 1)
      return [i + 1, f(tick.firstTime * 1000, 2), f(tick.span * 1000, 2)]
    }),
    selected: n - 1,
    note: '以第一帧为零点。第八帧时刻为 194.44 ms，下一组起点是 222.22 ms。这是按公开转述换算的采样节拍，无法据此推出系统端到端延迟。'
  }
  return report(
    m,
    [
      ['所选时间', f(t.firstTime * 1000, 1) + ' ms'],
      ['帧间隔', f(t.interval * 1000, 1) + ' ms'],
      ['整组时长', f(t.fullBatch * 1000, 1) + ' ms']
    ],
    'tₙ = (n − 1) / 36 s',
    [
      ['当前帧', C.amber],
      ['组间衔接', C.mint]
    ]
  )
}

function reality(h) {
  const eye = [1.88, h, 8.48 + 0.155 * h],
    focus = [-0.37, 0.548, -1.88]
  const m = exhibit(eye, focus),
    g = m.root
  const world = group(g)
  m.fog = 0.016
  junction(world, { details: true, signals: true, z: -18.4 })
  const car = vehicle(g)
  const bike = cyclist(world, [-6.56, 0, -18.4])
  const van = lorry(world, [-3.56, 0, -25.28], Math.PI)
  const pts = path3(branchPath(1, 48), 0.095).map(([x, y, z]) => [x, y, z - 3.4])
  ribbon(world, pts, 0.177, C.ice)
  ribbon(world, pts, 0.69, C.ice, 0.19)
  for (let j = 0; j < 8; j++) {
    const pos = pts[8 + j * 5]
    marker(world, pos, 0.083, C.ice)
  }
  m.secondary = { eye: [0, 1.569, -1.035], focus: [0, 1.31, -17], label: '前视相机 · 同一场景' }
  const tilt = Math.atan2(eye[1] - focus[1], Math.hypot(eye[0], eye[2] - focus[2]))
  m.animate((t) => {
    const distance = t * 6.6
    world.position.z = distance
    car.travel(distance)
    bike.position.x = -6.56 + t * 7.88
    bike.travel(t * 7.88)
    van.position.z = -25.28 + 3.11 * t
    van.travel(3.11 * t)
  })
  return report(
    m,
    [
      ['虚拟高度', f(h, 1) + ' m'],
      ['俯角', f((tilt * 180) / Math.PI, 1) + '°'],
      ['对照视点', '前视']
    ],
    'p ~ Kᵥ Rᵥ (P − Cᵥ)',
    [
      ['示意路径', C.ice],
      ['车外虚拟视角', C.white]
    ]
  )
}
function latency(ms) {
  const delay = ms / 1000,
    distance = delay * 10
  const eye = [13.55, 8.3, 3.41],
    focus = [0, 0.42, distance / 2]
  const m = exhibit(eye, focus),
    g = m.root
  const world = group(g)
  junction(world, { details: false, crossing: false, z: -30 })
  const car = vehicle(g)
  const twin = ghost(g, 0x99b2bc)
  twin.position.z = distance
  if (distance > 0) {
    arrow(g, [1.6, 0.12, distance], [1.6, 0.12, 0], C.amber, 0.053)
    for (const z of [0, distance])
      stroke(
        g,
        [
          [1.64, 0.12, z],
          [0.13, 1.97, z]
        ],
        C.white,
        0.68,
        0.125
      )
  }
  const ruler = []
  for (let i = -14; i <= 22; i++) {
    ruler.push([
      [2.08, 0.031, i * 0.5],
      [2.08 + (i % 2 === 0 ? 0.38 : 0.22), 0.031, i * 0.5]
    ])
  }
  lines(g, ruler, C.gray, 0.8)
  m.label([0.13, 1.95, 0], '当前时刻', C.white)
  m.label([0.13, 1.95, distance], '−' + ms + ' ms', C.gray, [-91, 2])
  m.label([1.92, 0.24, distance / 2], f(distance) + ' m', C.amber, [3, 18])
  m.animate((t) => {
    const shift = t * 10
    world.position.z = shift - 6
    car.travel(shift)
  })
  return report(
    m,
    [
      ['假设车速', '10 m/s'],
      ['显示延迟', ms + ' ms'],
      ['位置差', f(distance) + ' m']
    ],
    'Δs = 10 × ' + f(delay, 3) + ' = ' + f(distance) + ' m',
    [
      ['当前车位', C.white],
      ['较早车位', C.gray],
      ['位置差', C.amber]
    ]
  )
}
function supervision(arrival) {
  const m = exhibit([14.91, 20.36, 9.66], [-3.86, 0.59, -8.63]),
    g = m.root
  junction(g, { details: false, signals: true })
  const cross = vehicle(g, [0, 0, -15], 0xd57e43, -Math.PI / 2)
  const car = vehicle(g)
  ribbon(
    g,
    [
      [0, 0.106, 0],
      [0, 0.106, -24]
    ],
    0.249,
    C.mint
  )
  ribbon(
    g,
    [
      [-28, 0.137, -15],
      [10, 0.137, -15]
    ],
    0.252,
    C.amber
  )
  const duration = conflict(arrival),
    color = duration > 0.00001 ? C.hot : C.mint
  frame(g, [0, 0.14, -15], [6, 0.25, 6], color, 0.92, 0.39)
  box(g, [0, 0.038, -15], [6, 0.053, 6], ink(color, 0.18))
  const dot1 = marker(g, [0, 0.54, 0], 0.164, C.mint),
    dot2 = marker(g, [0, 0.54, -15], 0.164, C.amber)
  const timeline = group(g, [4, 0.51, -20.1])
  for (const [time, c, i] of [
    [2, C.mint, 0],
    [arrival, C.amber, 1]
  ]) {
    stroke(
      timeline,
      [
        [i * 0.83, 0, 0],
        [i * 0.83, 0, 13.8]
      ],
      C.white,
      0.74
    )
    box(timeline, [i * 0.83, 0, time * 3], [0.63, 0.24, 2.4], ink(c, 0.93))
  }
  if (duration > 0.00001)
    box(timeline, [0.415, 0.167, (arrival + 2) * 1.5], [1.51, 0.116, duration * 3], ink(C.hot, 0.96))
  m.label([3.91, 1.04, -20.09], '时间窗 / s', C.white)
  m.label([-0.18, 0.51, -15], duration > 0.00001 ? '时间窗重合' : '时间窗错开', color, [0, -14])
  m.animate((t) => {
    const simulation = 4.5 * t
    // Stop the solid geometry before the crossing. Dots alone illustrate the hypothetical continuation.
    const halted = Math.min(simulation, 1.35)
    car.position.z = -7.5 * halted
    car.travel(halted * 7.5)
    cross.position.x = 7.5 * (Math.min(simulation, Math.max(0, arrival - 0.605)) - arrival)
    cross.travel(cross.position.x)
    dot1.position.z = -7.5 * simulation
    dot2.position.x = 7.5 * (simulation - arrival)
  })
  m.trace = {
    title: '两个假设时间窗',
    head: ['车辆', '进入 / s', '到达中心 / s', '离开 / s'],
    rows: [2, arrival].map((t, i) => [i ? '侧向来车' : '本车', f(t - 0.4, 1), f(t, 1), f(t + 0.4, 1)]),
    note: '取较早离开的时刻减去较晚进入的时刻，再把负值置零。圆点表示假设的匀速运动，实体车已在路口前停住。时间窗只说明一种风险，不能据此决定是否通行。'
  }
  return report(
    m,
    [
      ['本车到达', '2.0 s'],
      ['侧向到达', f(arrival, 1) + ' s'],
      ['时间窗重叠', f(duration, 1) + ' s']
    ],
    '重叠 = max(0, 0.8 − |t − 2|)',
    [
      ['本车假设', C.mint],
      ['侧向来车', C.amber],
      ['重叠', C.hot]
    ]
  )
}
export function teslafsdv15(step, v) {
  return [vision, encoder, navigation, parking, reality, frameClock, latency, supervision][step](v[step])
}
