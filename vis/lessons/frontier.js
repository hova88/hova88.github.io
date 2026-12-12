import * as T from '../../assets/vendor/three.js'
import { parkingScores, clipClock } from './experiments.js'
import { truckSize } from '../engine/kinematics.js'
import {
  V,
  C,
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
  samples,
  frame,
  ribbon,
  grid,
  arrow,
  random,
  paint,
  surface
} from '../engine/geometry.js'
import { f, pct, report, tint, animatePath, track, locator, pulse, viewCone } from '../engine/illustrate.js'
import { direct, exhibit } from '../engine/stage.js'
import { causeway } from '../engine/causeway.js'
import { compass, sweep, plate, opticalTrace, typeOnPlane } from '../engine/diagram.js'
import { showroom } from '../engine/showroom.js'
import { buildings, district, garage, scale } from '../engine/district.js'
import { captures, cameras, times, textureAt } from './multicam.js'
import { featureField, exposure } from './sequence.js'
import { vehicle, sensorRack, ghost } from '../engine/vehicle.js'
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

function branchTest(a) {
  const m = exhibit([25, 16, 5.2], [0, 0.71, -10.6]),
    g = m.root
  direct(m, [0, [20.717, 11.867, 7.416]], [0.451], [1, [23.17, 19.91, 0.362]])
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
  direct(m, [0, [2.529, 4.47, 9.129], [-1.385, 1.673, -6.471]], [0.451], [1, [4.927, 20.686, 8.702]])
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
  sweep(g, [0, -0.295, 0], 11, 0.61)
  grid(g, [0, 0, 0], 42, 0.5, C.gray, 0.371)
  direct(m, [0], [1, [3.552, 3.16, 9.921], [0, 1.776, 2.264]])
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
  const m = exhibit([7.33, 8.89, 15.44], [0.09, 2.45, -1.78])
  const g = m.root
  m.angle = 36.8
  direct(m, [0, [0.894, 5.645, 16.48]], [0.495, [-4.69, 6.187, 17.89]], [1])
  sweep(g, [0, -0.166, -1.22], 12, 0.33)
  const at = times[index]
  vehicle(g, [0, 0, 1.1], undefined, 0.031)
  const strips = []
  let active = 0
  const width = 2.13,
    height = (width * 9) / 16
  const radius = 6.856
  // Arrange the six channels like the negatives on a curved light table.
  // Each row has a fixed timestamp, including gaps in the side cameras.
  for (const [i, k] of [4, 2, 0, 1, 3, 5].entries()) {
    const a = (i - 2.5) * 0.345
    const column = group(g, [radius * Math.sin(a), 0, 1.684 - radius * Math.cos(a)])
    column.rotation.y = -a
    strips[k] = column
    const label = '0' + cameras[k].id
    typeOnPlane(column, label, [0, 0.028, 0.816], 1.618, C.white, 0.79)
    for (let j = 0; j < 5; j++) {
      if (captures.some((x) => x.view === k && x.slot === j)) continue
      const h = 0.746 + j * 1.286
      const edge = width / 2 - 0.054
      for (const side of [-1, 1]) {
        stroke(
          column,
          [
            [side * edge, h + 0.069, 0],
            [side * edge, h - 0.069, 0]
          ],
          C.ice,
          0.47
        )
        stroke(
          column,
          [
            [side * edge, h, 0],
            [side * (edge - 0.143), h, 0]
          ],
          C.ice,
          0.47
        )
      }
    }
  }
  captures.forEach(({ view, slot }, i) => {
    const column = strips[view]
    const h = 0.746 + slot * 1.286,
      selected = slot === index
    const tile = group(column, [0, h, selected ? 0.284 : 0])
    box(tile, [0, 0, -0.026], [width + 0.029, height + 0.03, 0.042], paint(0x635d52, 0.82, 0.26), 0.018)
    const face = ink(0xffffff, 1, { map: textureAt(i) })
    face.color.setScalar(selected ? 1.269 : 0.327)
    const screen = new T.Mesh(new T.PlaneGeometry(width, height), face)
    tile.add(screen)
    if (!selected) return
    active++
    const l = 0.5 * width,
      r = height * 0.5
    for (const sign of [-1, 1]) {
      box(tile, [0, sign * r, 0.007], [width + 0.016, 0.019, 0.01], ink(C.amber))
      box(tile, [l * sign, 0, 0.007], [0.019, height, 0.01], ink(C.amber))
    }
    const target = tile.localToWorld(new T.Vector3(0, -r - 0.01, 0.001))
    const p = [target.toArray(), [target.x * 0.763, h * 0.49 + 0.437, target.z + 0.713], [0, 1.665, 1.09]]
    opticalTrace(m, p, C.amber)
  })
  const n = Math.round(10 * Math.abs(at))
  const blocks = []
  for (let i = 0; i < 20; i++) {
    const x = (9.5 - i) * 0.208
    const h = i === n ? 0.479 : 0.063
    blocks.push([[x, h * 0.5, 4.36], [0.137, h, 0.213], i === n ? C.amber : C.mint])
  }
  plate(g, [0, -0.019, 4.36], 4.28, 0.42, 0.077, 0.026)
  samples(g, blocks)
  m.label([0, 6.691, -5.21], '广角 / 长焦', C.amber, [-41, 0])
  m.label([1.6, 0.54, 4.36], '20 个位姿', C.mint, [8, -3])
  m.trace = {
    title: '各镜头在 ' + f(at, 1) + ' s 的采样',
    head: ['镜头', '编号', '采样时刻 / s', '本时刻'],
    rows: cameras.map((c, k) => {
      const taken = captures.filter((v) => k === v.view).map((v) => v.t)
      return [c.name, c.id, taken.join(' · '), taken.includes(at) ? '1 帧' : '—']
    }),
    note: '每张照片取自同一段模拟行车。采样时刻和镜头编号依据 NVIDIA 轨迹任务的模型卡。相机安装位置、焦距和路况为演示设定。位姿从 −1.9 秒到当前，间隔 0.1 秒，−2 秒只有前向图像。'
  }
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
  causeway(m, points, { half: 2.01, rail: false })
  direct(
    m,
    [0, [mid[0] + 8.32, 18.225, mid[2] + 22.14]],
    [0.482],
    [1, [mid[0] + 3.561, 34.43, mid[2] + 15.53]]
  )
  ribbon(g, points, 0.117, C.mint)
  const car = vehicle(g)
  for (let i = 1; i < points.length; i++) {
    marker(g, points[i], i % 10 === 0 ? 0.184 : 0.089, i % 10 === 0 ? C.amber : C.mint)
    if (i % 10 === 0) m.label([points[i][0], 0.56, points[i][2]], i / 10 + ' s', C.amber)
  }
  const curve = new T.CatmullRomCurve3(path3(path, 0.006).map(V))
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
  sweep(g, [1, -0.18, -9], 19, 0.445)
  grid(g, [1, -0.021, -9], 56, 0.65, C.gray, 0.38)
  direct(m, [0, [13.584, 11.429, 7.326]], [1])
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
      for (let j = 10; j <= 50; j += 10)
        stroke(g, [p[j], [truth[j][0], 0.06, truth[j][1]]], C.amber, 0.68, 0.142)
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
  sweep(g, [0, -0.316, 0], 10, 0.39)
  grid(g, [0, -0.027, 0], 54, 0.45, C.gray, 0.283)
  direct(m, [0, [7.18, 3.644, -6.61]], [0.51], [1, [8.56, 7.216, 1.69]])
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
  sweep(g, [0, -0.247, -6], 15, 0.48)
  grid(g, [0, -0.048, -6], 42, 1, C.gray, 0.44)
  direct(m, [0], [1, [3.72, 25.28, 6.17]])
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
  m.angle = 37.3
  const site = group(g)
  site.name = 'avenue'
  site.userData.visibility = {
    focus: [0, 0],
    details: false,
    range: 12,
    z: 0,
    weather: [0, 0.42, 0.84, 1][level]
  }
  direct(m, [0, [9.51, 21.22, 15.38]], [1, [14.713, 20.113, 14.48]])
  m.fog = [0.002, 0.005, 0.009, 0.012][level]
  sweep(g, [0, -0.475, 0], 21, 0.19)
  const caps = [2, 1, 0, 2, 2, 0, 1, 2, 1],
    rand = random(292)
  const skyline = buildings(site, 529)
  const base = box(site, [0, -0.174, 0], [16.293, 0.332, 16.293], paint(0x292927, 0.26, 0.385), 0.125)
  base.receiveShadow = true
  const sidewalks = [],
    markings = [],
    water = []
  let active = 0
  for (let i = 0; i < 9; i++) {
    const x = ((i % 3) - 1) * 5,
      z = (Math.floor(i / 3) - 1) * 5
    const allowed = level <= caps[i]
    const c = allowed ? C.mint : C.gray
    if (allowed) active++
    sidewalks.push([[x, 0.056, z], [4.143, 0.126, 4.143], allowed ? 0x7b756c : 0x414549])
    for (const sign of [-1, 1]) {
      for (let j = -8; j <= 8; j++) {
        const u = j * 0.229
        markings.push([[x + u, 0.009, z + sign * 2.501], [0.116, 0.008, 0.018], 0xaba390])
        markings.push([[x + sign * 2.501, 0.009, z + u], [0.018, 0.008, 0.116], 0xaba390])
      }
      for (let j = -2; j <= 2; j++)
        for (const toward of [-1, 1]) {
          markings.push([
            [x + toward * 2.067, 0.009, z + sign * 2.516 + 0.134 * j],
            [0.091, 0.012, 0.08],
            0x9d9b93
          ])
          markings.push([
            [x + sign * 2.516 + 0.134 * j, 0.009, z + toward * 2.067],
            [0.08, 0.012, 0.091],
            0x9d9b93
          ])
        }
    }
    for (let j = 0; j < 6; j++) {
      const w = 0.763 + rand() * 0.242,
        h = 0.515 + rand() ** 2 * 2.29,
        d = 1.049 + 0.34 * rand()
      const tone = allowed ? 0x796e61 : 0x494745
      skyline.block(x - 1.197 + (j % 3) * 1.195, 0.119, z - 0.873 + Math.floor(j / 3) * 1.748, w, h, d, tone)
    }
    if (!allowed) water.push([[x, 0.126, z], [4.46, 0.051, 4.46], 0x435969])
    const r = 2.279
    const road = path2(96, (t) => {
      const a = t * tau,
        dx = Math.cos(a),
        dz = Math.sin(a)
      const k = r / Math.pow(dx ** 14 + dz ** 14, 1 / 14)
      return [x + k * dx, 0.184, z + k * dz]
    })
    ribbon(g, road, allowed ? 0.059 : 0.021, c, allowed ? 0.99 : 0.42)
    if (allowed) {
      ribbon(g, road, 0.28, c, 0.16)
      const cursor = marker(g, road[0], 0.071, C.white)
      const spline = new T.CatmullRomCurve3(road.map(V))
      m.animate((t) => spline.getPointAt((t + i / 9) % 1, cursor.position))
    }
  }
  cells(site, sidewalks, 1, { lit: true }).receiveShadow = true
  cells(site, markings, 0.61)
  if (water.length) {
    const layer = cells(site, water, 0.77, { lit: true })
    layer.material.roughness = 0.142
    layer.material.metalness = 0.361
    layer.receiveShadow = true
  }
  skyline.finish()
  if (level > 0) {
    const drops = Array.from({ length: level * 687 }, () => {
      const x = rand() * 17 - 8.5,
        y = rand() * 6,
        z = rand() * 17 - 8.5
      return [
        [x, y, z],
        [x + 0.053, y - 0.185, z + 0.01]
      ]
    })
    const rain = lines(site, drops, 0xadc8d7, 0.114 + 0.042 * level)
    m.animate((t) => (rain.position.y = -((t * 9.48) % 1.21)))
  }
  m.trace = {
    title: '九个等面积示例街区的运营上限',
    head: ['街区', '最高可用等级', '当前状态'],
    rows: caps.map((threshold, i) => [
      i + 1,
      ['正常', '局部积水', '大范围积水'][threshold],
      threshold >= level ? '开放' : '暂缓'
    ]),
    note: '从左上依次编号。调整天气后，逐一检查九个街区，开放面积占比等于通过检查的街区数除以九。阈值仅用于说明设计运行域，不代表 Waymo 的实际决策。'
  }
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
  const m = exhibit([2.852, 9.181, 10.781], [0, 0.702, 0]),
    g = m.root
  sweep(g, [0, -0.425, 0], 9, 0.52)
  direct(m, [0, [6.867, 5.72, 10.161]], [0.595, [2.832, 8.531, 10.7]], [1, [1.21, 10.18, 10.37]])
  const reductions = [95.2, 94.6, 94.3]
  const pctLower = reductions[k],
    left = 100 - pctLower
  for (const [x, n, c] of [
    [-2.31, 100, 0xb8b0a1],
    [2.31, left, C.mint]
  ]) {
    const bars = []
    plate(g, [x, -0.012, 0], 4.032, 4.91, 0.189, 0.059)
    for (let i = 0; i < 100; i++) {
      const h = 0.671 * clamp(n - i)
      const xx = x + ((i % 10) - 4.5) * 0.364,
        zz = (Math.floor(i / 10) - 4.5) * 0.364 - 0.396
      bars.push([[xx, 0.028, zz], [0.332, 0.056, 0.332], 0x2f3334])
      if (h > 0.00001) bars.push([[xx, 0.056 + h / 2, zz], [0.332, h, 0.332], c])
    }
    samples(g, bars, 1, { edge: 0.27, shade: 1.073 })
    typeOnPlane(g, f(n, 1), [x, 0.047, 1.918], 2.31, c, 0.91)
    m.label([x, 1.086, -1.982], (x < 0 ? '人类基线 ' : 'Waymo ') + f(n, 1), c, [-32, -9])
  }
  m.trace = {
    title: '人伤责任理赔率的不同基线',
    head: ['人类驾驶对照组', '相对减少', '相对值'],
    rows: reductions.map((v, i) => [
      ['全部投保车', '2020+', '2020+ 含 ADAS'][i],
      f(v, 1) + '%',
      f(100 - v, 1)
    ]),
    selected: k,
    note: '每行都把各自的人类对照组归一为 100。左边 100 个满格，右边最后一格用高度表示小数部分。“相对值”是 100 乘以两组理赔率之比，不是每一百英里发生的理赔次数。'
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
export function vision(angle, hero = false) {
  if (hero) return showroom()
  const m = exhibit([9.476, 7.67, -10.059], [0, 0.774, -0.39])
  const g = m.root
  m.angle = 28.1
  direct(m, [0, [8.319, 3.067, -8.192], [0, 0.874, -0.27]], [0.343], [1, [5.869, 13.158, -7.428]])
  compass(g, 4.968)
  vehicle(g)
  const hits = viewHits(angle)
  const target = orbit(rad(angle), 4.328, 0.112)
  const blue = 0x9cb9c8
  const gold = 0xf4bc78
  for (let i = 0; i < 8; i++) {
    const a = (i * tau) / 8
    const active = hits[i]
    const color = active ? gold : blue
    const radius = 4.73
    const at = (u, v) => orbit(a + rad((u - 0.5) * 72), lerp(0.15, radius, v), lerp(1.643, 0.043, v))
    const mat = new T.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: T.DoubleSide,
      uniforms: { dye: { value: new T.Color(color) }, fade: { value: active ? 0.269 : 0.042 } },
      vertexShader: `
        varying vec2 p;
        void main(){p=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}
      `,
      fragmentShader: `
        varying vec2 p;
        uniform vec3 dye;
        uniform float fade;
        void main(){
          float edge=pow(abs(2.*p.x-1.),23.);
          float veil=smoothstep(.14,.62,p.y)*(.24+.36*pow(p.y,6.)+.48*edge);
          gl_FragColor=vec4(dye,fade*veil);
          #include <colorspace_fragment>
        }
      `
    })
    surface(g, 48, 1, at, mat)
    const low = path2(62, (t) => at(t, 1))
    stroke(g, low, color, active ? 0.94 : 0.19)
    if (active) ribbon(g, low, 0.037, color, 0.88)
    for (const end of [0, 1]) stroke(g, [at(end, 0.29), at(end, 1)], color, active ? 0.65 : 0.138)
    const eye = orbit(a, i % 2 === 0 ? 0.777 : 0.882, 1.468)
    if (i === 0) eye[1] = 1.501
    if (i === 4) eye[1] = 1.524
    if (i === 2 || i === 6) eye[1] = 1.333
    marker(g, eye, active ? 0.037 : 0.023, color)
    if (active) {
      const path = [eye, target]
      pipe(g, path, 0.009, ink(gold))
      animatePath(m, path, C.white, 0.04, 2, (i % 2) * 0.36)
    }
  }
  marker(g, target, 0.069, C.white)
  ring(g, target, 0.194, 0.026, gold)
  pulse(m, target, gold, 0.473, 3)
  const w = (angle + 360) % 360
  m.label(
    target,
    (w > 180 ? w - 360 : w) + '°  ·  ' + hits.filter(Boolean).length + ' 路可见',
    gold,
    [12, -7]
  )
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
function filmPlane(g, index, at, w, tip = 0, yaw = 0, level = 1) {
  const m = group(g, at)
  m.rotation.set(tip, yaw, 0, 'YXZ')
  const h = (w * 9) / 16
  const inkLayer = ink(0xffffff, 1, { map: exposure(index) })
  inkLayer.color.setScalar(level)
  const screen = new T.Mesh(new T.PlaneGeometry(w, h), inkLayer)
  m.add(screen)
  box(m, [0, 0, -0.033], [w + 0.037, h + 0.036, 0.053], paint(0x413e36, 0.8, 0.33), 0.021)
  return m
}
function encoder(branch) {
  const m = exhibit([4.13, 7.82, 12.62], [0, 2.735, -0.064])
  m.angle = 32.9
  direct(m, [0, [1.084, 4.118, 8.92], [0, 1.662, 0.479]], [0.36], [1, [-3.561, 7.428, 12.997]])
  const g = m.root
  sweep(g, [0, -0.073, 0], 6)
  for (let j = 0; j < 3; j++) {
    const x = (j - 1) * 2.177
    filmPlane(g, j + 8, [x, 0.673, 1.22], 2.05, -0.47, 0.09 - 0.12 * (j - 1), j === 2 ? 1 : 0.69)
    const end = [x * 0.797, 2.318, 1.125]
    opticalTrace(m, [[x, 1.207, 1.014], [x, 1.79, 1.014], end], C.ice)
  }
  // The terrain is computed from the images on the lower level. Colour
  // and displacement encode edge magnitude and temporal difference.
  const at = plate(g, [0, 2.372, 0], 4.68, 2.68, 0.111)
  const pos = [],
    col = []
  const rows = []
  for (const { u, v, edge, change, luma } of featureField()) {
    const x = (u - 0.5) * 4.4,
      z = (v - 0.5) * 2.47
    const y = 0.093 + 0.812 * Math.sqrt(0.78 * edge + 0.67 * change) + 0.12 * luma
    pos.push([x, y, z])
    const c = tint(0x495e60, C.ice, luma * 0.87 + edge * 1.75)
    col.push(tint(c, C.amber, clamp(change * 4.26 - 0.061)))
    const n = Math.round(v * 62)
    if (n % 3 === 0) {
      const i = pos.length - 1
      if (u !== 0) rows.push([pos[i - 1], pos[i]])
    }
  }
  lines(at, rows, C.ice, 0.207)
  cloud(at, pos, col, 0.042, 0.98)
  const field = featureField()
  const top = (key) => field.reduce((current, row, i) => (row[key] > field[current][key] ? i : current), 0)
  m.trace = {
    title: '从前视画面取样',
    head: ['位置', '坐标 (x, y)', '边缘 E', '帧差 D', '高度'],
    rows: [
      ['图像中心', 31 * 112 + 56],
      ['最大边缘', top('edge')],
      ['最大变化', top('change')]
    ].map(([role, i]) => {
      const { edge, change } = field[i]
      return [role, (i % 112) + ', ' + Math.floor(i / 112), f(edge, 3), f(change, 3), f(pos[i][1], 3)]
    }),
    note: '前视第 1、8 帧各缩至 112 × 63，亮度 Y = (0.21 R + 0.72 G + 0.07 B) / 255。E 取后一帧左右、上下相邻亮度差组成向量的长度，D 取两帧同一点亮度差的绝对值。高度 = 0.093 + 0.812 √(0.78 E + 0.67 D) + 0.12 Y₈。暖色表示变化较大。上层轨迹和车外视图用于说明用途，由同一场景另行绘制。'
  }
  m.label([-1.927, 3.134, 1.17], '共享视觉特征', C.ice, [-46, 1])
  for (const s of [-1, 1]) {
    const enabled = branch === 0 || branch === (s === -1 ? 1 : 2)
    const c = s === -1 ? C.mint : C.amber
    const path = [
      [s * 1.361, 2.974, -0.018],
      [s * 1.594, 3.427, -0.116],
      [s * 2.79, 3.942, -0.526],
      [s * 2.86, 4.123, -0.62]
    ]
    opticalTrace(m, path, c, enabled)
    const x = 2.861 * s
    if (s === -1) {
      const policy = plate(g, [x, 4.135, -0.749], 3.56, 2.478)
      policy.rotation.set(0.435, 0.273, 0, 'YXZ')
      for (let q = -1; q <= 1; q++) {
        const curve = path2(45, (t) => [-0.32 + (q * 0.99 + 0.456) * t * t, 0.048, 0.99 - 2 * t])
        ribbon(policy, curve, q === 0 ? 0.033 : 0.017, c, enabled ? (q === 0 ? 0.98 : 0.37) : 0.13)
        if (q === 0 && enabled) animatePath(m, curve, C.white, 0.048, 2, 0, policy)
      }
      for (const side of [-1, 1]) {
        const outline = path2(50, (t) => [
          -0.32 + 0.389 * t * t + side * (0.597 + t * t * 0.581),
          0.04,
          0.99 - 2 * t
        ])
        stroke(policy, outline, C.white, enabled ? 0.57 : 0.16)
      }
      for (let i = 0; i < 15; i++) {
        const p = (i - 7) * 0.22
        stroke(
          policy,
          [
            [p, 0.05, -1.16],
            [p, 0.05, -1.068]
          ],
          C.white,
          0.41
        )
      }
    } else {
      const preview = filmPlane(g, 7, [x, 4.975, -0.836], 3.206, -0.143, 0.214, enabled ? 1 : 0.14)
      box(preview, [0, -0.922, -0.002], [3.21, 0.025, 0.014], ink(c, enabled ? 0.94 : 0.35))
    }
    m.label(
      [x, s < 0 ? 5.13 : 6.125, -0.92],
      s < 0 ? '驾驶任务' : 'Reality View',
      enabled ? c : C.gray,
      [-34, -4]
    )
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
  const m = exhibit([37.27, 58.68, 24.94], [15.818, 1.51, -13.56])
  m.angle = 39.824
  direct(m, [0, [43.465, 49.171, 28.156]], [0.427], [1, [21.717, 64.781, 25.89]])
  const g = m.root
  district(g)
  const scores = preference(weight)
  const selected = scores[0] <= scores[1] ? 0 : 1
  const make = (points) =>
    new T.CatmullRomCurve3(points.map(([x, , z]) => new T.Vector3(x * scale, 0.073, z * scale)))
      .getPoints(130)
      .map((v) => v.toArray())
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
    const active = selected === i
    const c = active ? C.mint : 0xb7bec0
    ribbon(g, route, active ? 0.43 : 0.18, c, active ? 1 : 0.78)
    ribbon(g, route, active ? 1.48 : 0.74, c, active ? 0.179 : 0.089)
    const loc = V(route[60]).add(new T.Vector3(0, 2.29, 0))
    m.label(loc, (i ? 'B  ' : 'A  ') + f(scores[i], 1) + ' s', c, [-18, -9])
  })
  const car = vehicle(g, [0, 0.16, 2.5])
  const spline = new T.CatmullRomCurve3(routes[selected].map(V))
  m.animate((t) => {
    const u = 0.98 * ease(t)
    spline.getPointAt(u, car.position)
    car.position.y = 0
    const tan = spline.getTangentAt(u)
    car.rotation.y = Math.atan2(-tan.x, -tan.z)
    const d = 0.01
    const [a, b] = [Math.max(0, u - d), Math.min(1, u + d)]
    const ta = spline.getTangentAt(a),
      tb = spline.getTangentAt(b)
    const k = Math.atan2(ta.x * tb.z - ta.z * tb.x, ta.dot(tb)) / ((b - a) * spline.getLength())
    car.travel(u * spline.getLength(), clamp(k, -0.22, 0.22), 0)
  })
  locator(m, [14 * scale, 1.637, -14 * scale], C.amber, 0.357)
  m.label([14 * scale, 1.72, -14 * scale], '目的地', C.amber, [14, -7])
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
  const m = exhibit([4.451, 16.878, 14.206], [0.09, 0.344, -0.967])
  const g = m.root
  direct(m, [0, [-6.8, 11.864, 16.847]], [0.542, [1.16, 17.927, 13.926]], [1])
  const { scores, chosen, shares, seen, base } = parkingScores(history)
  garage(g)
  vehicle(g, [-6.42, 0, -3.532], 0x4a4c4b, 0, 'estate')
  vehicle(g, [0, 0, -3.568], 0x866556, Math.PI, 'sport')
  vehicle(g, [6.42, 0, -3.521], 0x4e5a60, Math.PI, 'estate')
  m.label([0, 2.04, -4], '已占用', C.gray, [-22, -6])
  const path = (u, i) => [(i ? 1 : -1) * 3.21 * ease(u / 0.67), 0.095, 10 - 13.63 * u]
  for (let i = 0; i < 2; i++) {
    const x = (i ? 1 : -1) * 3.21
    const c = i === chosen ? C.mint : C.ice
    const p = path2(68, (t) => path(t, i))
    ribbon(g, p, i === chosen ? 0.143 : 0.069, c, i === chosen ? 0.97 : 0.4)
    box(g, [x, 0.033, -3.587], [3.018, 0.027, 5.756], ink(c, i === chosen ? 0.052 : 0.008))
    for (const side of [-1, 1])
      for (const back of [-1, 1]) {
        const a = [x + 1.457 * side, 0.067, -3.61 + back * 2.773]
        ribbon(g, [a, [a[0] - 0.681 * side, a[1], a[2]]], 0.052, c, 0.98)
        ribbon(g, [a, [a[0], a[1], a[2] - 0.635 * back]], 0.052, c, 0.98)
      }
    m.label([x, 2.04, -4.28], (i ? 'B' : 'A') + ' · ' + f(scores[i], 3), c, [-30, -5])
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

// One sample period per still. The slit of light below the last still
// connects it to the next group without conflating time with compute cost.
function frameClock(n) {
  const m = exhibit([2.28, 4.84, 14.008], [0.057, 2.76, 0.239])
  m.angle = 33.67
  direct(m, [0, [-2.4, 6.03, 14.58]], [1])
  const g = m.root
  sweep(g, [0, -0.071, 0], 7)
  filmPlane(g, n - 1, [0, 3.783, -1.493], 7.596, -0.084, 0.106)
  const trajectory = []
  let last
  for (let i = 0; i < 8; i++) {
    const k = i - 3.5,
      x = k * 1.393,
      active = n === i + 1,
      z = 2.214 - 0.0932 * k * k,
      y = active ? 1.17 : 0.667
    const mount = filmPlane(g, i, [x, y, z], 1.292, -0.29, 0.142 - k * 0.069, active ? 1 : 0.52)
    const color = active ? C.amber : C.white
    box(mount, [0, -0.395, 0.003], [1.317, active ? 0.032 : 0.016, 0.03], ink(color, active ? 1 : 0.26))
    const at = [x, 0.109, z + 0.678]
    typeOnPlane(g, '0' + (i + 1), at, 1.112, color, active ? 1 : 0.53)
    trajectory.push([x, 0.143, z + 0.314])
    last = [x, 0.659, z - 0.039]
    if (!active) continue
    m.label([x, 1.632, z], '第 ' + n + ' 帧', C.amber, [-23, -5])
    opticalTrace(
      m,
      [
        [x, 1.16, z - 0.067],
        [x * 0.82, 1.52, z - 0.722],
        [x * 0.391, 1.416, -0.9],
        [0.373 * x, 1.677, -1.284]
      ],
      C.amber
    )
  }
  const curve = new T.CatmullRomCurve3(trajectory.map(V))
  stroke(g, curve.getPoints(84), C.white, 0.17)
  const link = [last, [5.582, 0.746, 0.311], [5.02, 2.35, -1.208], [4.13, 3.55, -1.51]]
  opticalTrace(m, link, C.mint, n === 8)
  for (let k = 0; k < 3; k++) {
    const slot = group(g, [4.332 + k * 0.142, 3.541 + k * 0.11, -1.668 - k * 0.237])
    slot.rotation.y = -0.83
    box(slot, [0, 0, 0], [0.606, 1.33, 0.037], ink(C.mint, n === 8 ? 0.31 : 0.096))
  }
  m.label([4.535, 4.553, -1.977], '下一组', C.mint, [-22, -3])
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
  const eye = [1.88, 0, 0],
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
  m.animate((t) => {
    const distance = t * 6.6
    world.position.z = distance
    car.travel(distance)
    bike.position.x = -6.56 + t * 7.88
    bike.travel(t * 7.88)
    van.position.z = -25.28 + 3.11 * t
    van.travel(3.11 * t)
  })
  // Moving the virtual camera must never move the reference lens or
  // rebuild the street. Pitch is measured from its full horizontal baseline.
  m.adjust = (height) => {
    eye[1] = height
    eye[2] = 8.48 + 0.155 * height
    const tilt = Math.atan2(eye[1] - focus[1], Math.hypot(eye[0] - focus[0], eye[2] - focus[2]))
    return report(
      m,
      [
        ['虚拟高度', f(height, 1) + ' m'],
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
  return m.adjust(h)
}
function latency(ms) {
  const delay = ms / 1000,
    distance = delay * 10
  const eye = [10.62 + 0.344 * distance, 5.13 + 0.19 * distance, 3.954],
    focus = [0, 0.42, distance / 2]
  const m = exhibit(eye, focus),
    g = m.root
  const world = group(g)
  junction(world, { details: false, crossing: false, z: -30 })
  const car = vehicle(g)
  direct(
    m,
    [0, [eye[0] - 0.932, eye[1] - 0.781, 6.884]],
    [0.58],
    [1, [eye[0] - 0.782, eye[1] + 3.977, 1.922]]
  )
  const twin = ghost(g, 0xa1c7d8)
  twin.position.z = distance
  twin.visible = distance > 0.001
  if (distance > 0) {
    const baseline = [
      [1.486, 0.091, distance],
      [1.486, 0.091, 0]
    ]
    ribbon(g, baseline, 0.045, C.amber, 1)
    for (const z of [0, distance])
      ribbon(
        g,
        [
          [1.372, 0.096, z],
          [1.61, 0.096, z]
        ],
        0.046,
        C.amber,
        1
      )
    for (const z of [0, distance])
      stroke(
        g,
        [
          [1.486, 0.12, z],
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
    twin.travel(shift - distance)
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
  const m = exhibit([6.32, 16.342, 8.36], [-3.47, 0.384, -10.804]),
    g = m.root
  direct(
    m,
    [0, [6.841, 10.952, 7.332], [-3.24, 0.872, -9.813]],
    [0.312],
    [0.811, [5.11, 19.837, 6.752], [-3.341, 0.259, -11.01]],
    [1]
  )
  junction(g, { z: -16.85, details: false, signals: true })
  const cross = vehicle(g, [0, 0, -15], 0x8d4f32, -Math.PI / 2, 'estate')
  const car = vehicle(g)
  const origin = [0, 0.055, -15]
  // Keep the two abstract intervals out of the road surface. Only the sample
  // centres follow the counterfactual constant-velocity tracks.
  const travelLine = (name, a, b, c, radius) => {
    const path = [a, b]
    ribbon(g, path, 0.083, c, 0.976)
    ribbon(g, path, 0.247, c, 0.095)
    const dot = marker(g, a, 0.172, c)
    dot.name = name
    const halo = ring(g, [0, 0, 0], radius, 0.034, c, 0.96)
    return (u) => {
      dot.position.set(u[0], 0.22, u[1])
      halo.position.set(u[0], 0.073, u[1])
    }
  }
  const main = travelLine('own-centre', [0, 0.093, 0], [0, 0.093, -33.75], C.mint, 0.335)
  const side = travelLine('other-centre', [-30, 0.097, -15], [30, 0.097, -15], C.amber, 0.461)
  // A six metre square at 7.5 m/s spans the 0.8 s window.
  const zone = group(g)
  box(zone, origin, [6, 0.013, 6], ink(C.hot, 0.0255))
  for (const x of [-1, 1])
    for (const z of [-1, 1]) {
      const corner = [3 * x, 0.083, -15 + 3 * z]
      ribbon(zone, [corner, [2.23 * x, 0.083, corner[2]]], 0.047, C.hot, 0.93)
      ribbon(zone, [corner, [corner[0], 0.083, -15 + 2.23 * z]], 0.047, C.hot, 0.93)
    }
  ring(zone, origin, 0.56, 0.027, C.hot)
  m.label([0, 0.23, -15], '', C.hot, [22, -28])
  m.clock = { duration: 4.5, rest: 2 }
  // The zebra crossings and the two stop bars are visible. The solid cars
  // approach the bars and ease to rest without blocking either crossing.
  m.animate((t) => {
    const seconds = m.clock.duration * t
    const halt = (initial, stop) => {
      const u = Math.min(1, (seconds * 7.5) / (2 * (stop - initial)))
      return lerp(initial, stop, u * (2 - u))
    }
    const a = halt(0, 6.615),
      b = halt(-19.552, -11.981)
    car.position.z = -a
    car.travel(a)
    cross.position.x = b
    cross.travel(b + 19.552)
    main([0, -7.5 * seconds])
    side([7.5 * (seconds - arrival), -15])
  })
  m.adjust = (value) => {
    arrival = value
    const duration = conflict(arrival)
    const overlap = duration > 0.00001
    const color = overlap ? C.hot : C.mint
    zone.children.forEach((o) => o.material.color.set(color))
    m.labels[0].caption = overlap ? '重叠 ' + f(duration, 1) + ' s' : '时间窗错开'
    m.labels[0].color = color
    m.trace = {
      title: '两个假设时间窗',
      head: ['车辆', '进入 / s', '到达中心 / s', '离开 / s'],
      rows: [2, arrival].map((t, i) => [i ? '侧向来车' : '本车', f(t - 0.4, 1), f(t, 1), f(t + 0.4, 1)]),
      note: '取较早离开的时刻减去较晚进入的时刻，再把负值置零。两车的圆点都以 7.5 m/s 匀速穿过 6 m 宽的区域，实体车在停止线前停下。时间窗只说明一种风险，不能据此决定是否通行。'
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
  return m.adjust(arrival)
}
export function teslafsdv15(step, v) {
  return [vision, encoder, navigation, parking, reality, frameClock, latency, supervision][step](v[step])
}
