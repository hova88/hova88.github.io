import {
  C,
  group,
  ink,
  paint,
  marker,
  arrow,
  cyl,
  pipe,
  bar,
  box,
  frame,
  samples,
  shadow,
  batchMeshes,
  grid,
  ribbon,
  stroke,
  ring,
  ease,
  tau
} from '../engine/geometry.js'
import {
  f,
  report,
  track,
  reflectedFrame,
  animatePath,
  pulse,
  locator,
  viewCone
} from '../engine/illustrate.js'
import { direct, exhibit } from '../engine/stage.js'
import { causeway } from '../engine/causeway.js'
import { sweep, plate, typeOnPlane } from '../engine/diagram.js'
import { pedestrian } from '../engine/pedestrian.js'
import { vehicle, ghost } from '../engine/vehicle.js'
import { junction, cyclist } from '../engine/street.js'
import { path2, path3, gap, travel } from './motion.js'
import {
  replay,
  delayedTurn,
  footprint,
  pdms,
  tests,
  roundedMap,
  waypointText,
  laneBlockage,
  steering,
  wheelbase,
  axle,
  approach,
  rerun
} from './experiments.js'

const point = ([x, z], y = 0.11) => [x, y, z]
function playLogs(a) {
  const m = exhibit([20.5, 24, 6.3], [-1.85, 0.34, -11.42]),
    g = m.root
  junction(g, { crossing: false, z: -21 })
  const car = vehicle(g),
    logged = vehicle(g, [-3.7, 0, -26], 0x375987, Math.PI, 'sport')
  direct(m, [0, [6.372, 16.184, 8.863]], [0.593], [1, [12.02, 26.768, 6.787]])
  const end = replay(4, a)
  for (const [k, c] of [
    ['ego', C.mint],
    ['logged', C.ice]
  ]) {
    const path = path3(path2(40, (t) => replay(4 * t, a)[k]))
    ribbon(g, path, 0.19, c, 0.88)
    path.forEach((p, i) => {
      if (i % 5 === 0) ring(g, p, 0.236, 0.062, c)
    })
    reflectedFrame(m, point(end[k], 0.831), [1.96, 1.64, 4.76], c, 1, 0.055)
  }
  m.label(group(car, [0, 2, 0]), '新计划', C.mint)
  m.label(group(logged, [0, 2, 0]), '固定回放', C.ice)
  m.animate((p) => {
    const t = 4 * Math.min(1, p * 1.15),
      q = replay(t, a)
    car.position.z = q.ego[1]
    car.travel(-car.position.z)
    logged.position.z = q.logged[1]
    logged.travel(5 * t)
  })
  return report(
    m,
    [
      ['仿真时长', '4.0 s'],
      ['白车行程', f(-end.ego[1]) + ' m'],
      ['蓝车行程', '20 m']
    ],
    'Δt = 0.1 s  ·  40 步',
    [
      ['自车仿真', C.mint],
      ['日志回放', C.ice]
    ]
  )
}
function trackError(delay) {
  const m = exhibit([21.7, 24.3, 8.5], [2.81, 0.3, -10.95]),
    g = m.root
  direct(m, [0, [17.128, 19.385, 13.391]], [0.45], [1, [16.052, 25.812, 10.346]])
  const curve = (dt, t) => delayedTurn(t * 4, dt)
  const ideal = path2(80, (t) => point(curve(0, t).point))
  const actual = path2(80, (t) => point(curve(delay, t).point, 0.147))
  const extra = path2(100, (t) => point(delayedTurn(5.64 * t, 0).point, 0))
  const road = [[0, 0, 4], [0, 0, 2], ...extra]
  causeway(m, road, { half: 3.94, desert: true, rail: false, focus: [4, -10] })
  ribbon(g, ideal, 0.19, C.mint)
  ribbon(g, actual, 0.126, C.amber)
  const car = vehicle(g)
  const error = gap(curve(0, 1).point, curve(delay, 1).point)
  const last = ideal.at(-1),
    observed = actual.at(-1)
  const guide = reflectedFrame(
    m,
    [last[0], 0.84, last[2]],
    [1.95, 1.68, 4.72],
    C.mint,
    -curve(0, 1).theta,
    0.94,
    0.059
  )
  const offset = ([x, , z]) => [x, 2.4, z]
  if (error > 0.001) {
    stroke(g, [last, offset(last), offset(observed), observed], C.amber, 1, 0.22)
    for (const p of [last, observed]) marker(g, offset(p), 0.117, C.amber)
    m.label(offset(observed), 'Δ ' + f(error) + ' m', C.amber, [0, -6])
  }
  m.label(group(guide, [0, 1.04, -1]), '计划终点', C.mint)
  m.animate((p) => {
    const t = 4 * Math.min(p * 1.27, 1),
      {
        point: [x, z],
        theta
      } = delayedTurn(t, delay)
    car.position.set(x, 0, z)
    car.rotation.y = -theta
    car.travel(6 * t, t > delay ? 1 / 25 : 0, 0)
  })
  return report(
    m,
    [
      ['初始直行', f(6 * delay, 1) + ' m'],
      ['总路程', '24.0 m'],
      ['终点偏差', f(error) + ' m']
    ],
    'θ(t) = 6 · max(0, t − τ) / 25',
    [
      ['计划轨迹', C.mint],
      ['实际轨迹', C.amber]
    ]
  )
}
function corridor(offset) {
  const m = exhibit([2.93, 12.91, 4.67], [0.48, 0.3, -0.189]),
    g = m.root
  direct(m, [0, [5.418, 7.264, 7.094]], [0.626], [1, [0.685, 13.12, 0.631]])
  const { compliant, clearance } = footprint(offset)
  const color = compliant ? C.mint : C.hot
  causeway(
    m,
    [
      [0, 0, 11],
      [0, 0, 0],
      [0, 0, -11]
    ],
    { half: 2, desert: true, rail: false }
  )
  for (const side of [-1, 1]) {
    box(g, [2 * side, 0.009, 0], [0.019, 0.011, 22], ink(C.white, 0.74))
    const part = side < 0 || compliant ? C.ice : C.hot
    for (const z of [-2.35, 2.35]) {
      const p = [offset + side * 0.96, 0.21, z]
      marker(g, p, 0.115, part)
      pulse(m, p, part, 0.44)
      stroke(g, [p, [p[0], 1.72, z]], part, 0.66, 0.16)
    }
  }
  stroke(
    g,
    [
      [0, 0.021, -11],
      [0, 0.021, 11]
    ],
    C.ice,
    0.71,
    0.46
  )
  vehicle(g, [offset, 0, 0])
  frame(g, [offset, 0.157, 0], [1.92, 0.17, 4.7], color)
  if (!compliant) box(g, [2 - clearance / 2, 0.142, 0], [-clearance, 0.23, 4.7], ink(C.hot, 0.44))
  const e = offset + 0.96
  stroke(
    g,
    [
      [e, 0.042, -2.46],
      [e, 0.042, -3.21],
      [2, 0.042, -3.21],
      [2, 0.042, -2.46]
    ],
    color
  )
  m.label([e, 0.22, -3.24], f(clearance) + ' m', color, [-29, 0])
  m.label([-1.92, 1.2, 0], '可行驶区域', C.ice, [-39, 0])
  return report(
    m,
    [
      ['车身宽度', '1.92 m'],
      ['右侧余量', f(clearance) + ' m'],
      ['DAC', Number(compliant)]
    ],
    'd = 2 − 0.96 − ' + f(offset),
    [
      ['车身投影', color],
      ['区域边界', C.white]
    ]
  )
}
function composite(option) {
  const m = exhibit([6, 8.6, 12.2], [0, 1.5, 0.18]),
    g = m.root
  sweep(g, [0, -0.392, 0], 8, 0.33)
  plate(g, [-1.277, -0.004, 1.34], 4.959, 1.52)
  plate(g, [3.49, -0.004, -1.11], 1.696, 1.696)
  shadow(g, [-1.277, -0.298, 1.34], 9, 5, 0.926)
  shadow(g, [3.46, -0.294, -1.11], 3.98, 4, 0.89)
  direct(m, [0, [1.214, 5.475, 13.487]], [0.662], [1, [5.496, 6.453, 12.92]])
  const input = tests[option],
    { weighted, multiplier, score } = pdms(input)
  const parts = [
    ['进度', 5, 0.8, C.ice],
    ['TTC', 5, input.ttc ?? 1, C.amber],
    ['舒适', 2, 1, C.purple]
  ]
  for (const [i, [name, w, val, c]] of parts.entries()) {
    const x = -3.01 + i * 1.73,
      z = 1.34
    const h = w * val * 0.55
    frame(g, [x, w * 0.275, z], [1.1, w * 0.55, 1.1], c, 0.66)
    const block = samples(g, [[[0, 0, 0], [1.039, 1, 1.039], c]])
    block.position.set(x, 0, z)
    typeOnPlane(g, f(val, 1), [x, 0.032, z + 0.991], 1.261, c)
    m.animate((p) => {
      const y = Math.max(0.009, h * ease((p - i * 0.06) * 3.3))
      block.scale.y = y
      block.position.y = y / 2
    })
    m.label([x, w * 0.55 + 0.1, z], name + ' × ' + w, c, [-25, -5])
    const line = [
      [x, 0, 0.68],
      [x, 0.045, -1.23],
      [-0.28, 0.085, -1.23]
    ]
    stroke(g, line, c, 0.78)
    animatePath(m, line, c, 0.063, 3)
  }
  const c = score === 0 ? C.hot : C.mint
  const path = [
    [-0.22, 0.25, -1.27],
    [1.4, 0.3, -1.27],
    [2.14, 0.31, -1.06],
    [3.57, 0.33, -1.06]
  ]
  for (const x of [1.29, 2.11]) {
    const ringMesh = ring(g, [x, 0.397, -1.17], 0.6, 0.084, multiplier === 1 ? C.mint : C.hot)
    ringMesh.rotation.set(0, Math.PI / 2, 0)
  }
  m.label([1.22, 1.31, -1.22], '惩罚 × ' + multiplier, multiplier === 1 ? C.mint : C.hot, [-29, 0])
  animatePath(m, path, C.white, 0.13, 3)
  frame(g, [3.49, 1.92, -1.11], [1.41, 3.84, 1.41], C.gray)
  const result = samples(g, [[[0, 0, 0], [1.35, 1, 1.35], c]])
  result.position.set(3.49, 0, -1.11)
  m.animate((p) => {
    const y = 0.02 + 3.8 * score * ease((p - 0.42) * 3.5)
    result.position.y = y / 2
    result.scale.y = y
  })
  m.label([3.49, 4, -1.11], 'PDMS ' + f(score, 3), c, [-44, -9])
  m.trace = {
    title: '各项怎样进入 PDMS',
    head: ['项', '原始分', '系数', '加权结果'],
    rows: parts.map(([name, w, v]) => [name, f(v), w, f(v * w)]),
    note:
      '上表合计 ' +
      f(weighted * 12) +
      '，除以总权重 12 得 ' +
      f(weighted, 4) +
      '。再乘无本车责任碰撞评分 NC = ' +
      (input.nc ?? 1) +
      ' 和可行驶区域合规系数 DAC = ' +
      (input.dac ?? 1) +
      '，得到 ' +
      f(score, 4) +
      '。'
  }
  return report(
    m,
    [
      ['加权均值', f(weighted, 3)],
      ['乘数', multiplier],
      ['PDMS', f(score, 3)]
    ],
    'NC × DAC × (5 EP + 5 TTC + 2 C) / 12',
    [
      ['进度', C.ice],
      ['时间余量', C.amber],
      ['舒适', C.purple]
    ]
  )
}
export function navsim(i, v) {
  return [playLogs, trackError, corridor, composite][i](v[i])
}

function memory(speed) {
  const m = exhibit([14.4, 14.3, 17.35], [0, 1.19, 4]),
    g = m.root
  junction(g, { z: -9, details: false })
  direct(m, [0, [7.93, 7.648, 10.31], [0, 0.905, 2.48]], [0.571], [1, [17.44, 13.143, 12.18]])
  vehicle(g)
  for (const sign of [-1, 1]) viewCone(g, [0, 1.38, 0], 0.59 * sign, 6.7, 1.08, C.ice, 0.042)
  viewCone(g, [0, 1.38, 0], 0, 7.8, 0.76, C.mint, 0.075)
  const points = []
  for (let i = 3; i >= 1; i--) {
    const z = i * 0.5 * speed
    const p = [0, 0.13, z]
    points.push(p)
    marker(g, p, 0.127, C.amber)
    if (i === 3) ghost(g, C.amber).position.z = z
    reflectedFrame(m, [0, 0.8, z], [1.94, 1.6, 4.69], C.amber, 0, 0.75 - i * 0.12, 0.026)
    const at = [0, 1.94, z]
    stroke(g, [p, at], C.amber, 0.74, 0.19)
    m.label(at, '(' + f(-z, 1) + ', 0)', C.amber, [-23, -8])
  }
  points.push([0, 0.13, 0])
  track(m, points, C.amber, 0.088, false)
  animatePath(m, points, C.white, 0.18, 2)
  m.label([0.4, 2.04, 0], '现在', C.white, [6, -6])
  return report(
    m,
    [
      ['取样间隔', '0.5 s'],
      ['相邻距离', f(0.5 * speed, 1) + ' m'],
      ['最早位置', f(-1.5 * speed, 1) + ' m']
    ],
    'T = [' +
      points
        .slice(0, -1)
        .map((p) => '(' + f(-p[2], 1) + ',0)')
        .join(', ') +
      ']',
    [
      ['历史坐标', C.amber],
      ['环视输入', C.ice]
    ]
  )
}
function graphText(places) {
  const m = exhibit([20, 23.4, 2.54], [5, 0.1, -7]),
    g = m.root
  direct(m, [0, [17.99, 16.298, 7.885]], [0.486], [1, [7.179, 27.833, 9.846]])
  const { raw, points, errors } = roundedMap(places)
  const ref = path3(raw, 0.102),
    path = path3(points, 0.167)
  causeway(m, ref, { half: 3.68, desert: true, beacons: false })
  ribbon(g, ref, 0.287, C.mint, 0.76)
  stroke(g, ref, C.white, 1)
  track(m, path, C.amber, 0.106, false)
  const i = errors.indexOf(Math.max(...errors))
  for (const [k, p] of path.entries()) {
    if (k % 4 === 1) arrow(g, p, path[k + 1], C.amber, 0.051)
    marker(g, p, k === i ? 0.25 : 0.115, C.amber)
    stroke(g, [p, ref[k]], C.white, 0.88)
  }
  const label = ([x, z]) => '(' + f(x, places) + ', ' + f(z, places) + ')'
  m.label(path[i], label(points[i]), C.amber, [-24, -16])
  m.label(ref[3], '原路点', C.mint, [-86, 6])
  animatePath(m, path, C.white, 0.148, 1)
  m.trace = {
    title: '坐标舍入误差最大的五个路点',
    head: ['编号', '原始坐标 / m', '解码坐标 / m', '误差 cm'],
    rows: errors
      .map((e, j) => [j, e])
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5)
      .map(([j, e]) => [
        j + 1,
        raw[j].map((x) => f(x, 4)).join(', '),
        points[j].map((x) => f(x, places)).join(', '),
        f(100 * e, 3)
      ]),
    selected: 0,
    note: '按原始顺序编号。这里用两个坐标误差的平方和开根号，单位由米换成厘米，计算时保留完整精度。'
  }
  return report(
    m,
    [
      ['路点数量', points.length],
      ['最大误差', f(errors[i] * 100, 2) + ' cm'],
      ['单轴上界', f(0.5 * 10 ** -places * 100, 1) + ' cm']
    ],
    '… ' + points.slice(10, 13).map(label).join(' → ') + ' …',
    [
      ['原始路点', C.mint],
      ['文本解码', C.amber]
    ]
  )
}
function cone(g, x, z) {
  box(g, [x, 0.038, z], [0.4, 0.076, 0.4], ink(0x284051))
  cyl(g, [x, 0.375, z], 0.048, 0.61, ink(C.hot), 18, 0.186)
  for (const y of [0.284, 0.496]) {
    const r = 0.186 - (y - 0.07) * 0.226
    cyl(g, [x, y, z], r - 0.006, 0.073, ink(C.white), 18, r + 0.011)
  }
}
function closed(free) {
  const m = exhibit([8.52, 10.8, 5.15], [0, 0.5, -5.3]),
    g = m.root
  junction(g, { details: false, z: -15, center: -2.045 })
  vehicle(g, [-0.71, 0, -1.17])
  cyclist(g, [1.28, 0, -1.98]).rotation.y = Math.PI / 2
  direct(m, [0, [2.823, 3.436, 5.467]], [0.594], [1, [5.69, 12.093, 5.026]])
  const left = -free / 2,
    right = free / 2
  const lane = laneBlockage(free)
  for (const s of [-1, 1]) {
    const door = (s * free) / 2
    for (let k = 0; k < 3; k++) cone(g, door + s * (0.2 + 0.57 * k), -7.64)
    const c = lane[s === 1 ? 1 : 0].pass ? C.mint : C.hot,
      w = lane[s === 1 ? 1 : 0].width
    const x = s === 1 ? 1.28 : -0.71
    box(g, [x, 0.057, -5.08], [w, 0.021, 2.06], ink(c, 0.18))
    arrow(g, [x, 0.113, -3.92], [x, 0.113, -6.1], c, 0.044)
    const who = s === 1 ? '自行车' : '小客车'
    m.label([x, 0.16, -4.92], who + ' ' + (c === C.mint ? '容纳' : '不足'), c, s === 1 ? [12, 12] : [-82, -6])
  }
  const a = [left, 1.46, -7.64],
    b = [right, 1.46, -7.64]
  stroke(g, [[left, 0.018, -7.64], a, b, [right, 0.018, -7.64]], C.amber)
  marker(g, a, 0.063, C.amber)
  marker(g, b, 0.063, C.amber)
  animatePath(m, [a, b], C.white, 0.079, 3)
  m.label([0, 1.96, -7.64], f(free, 1) + ' m', C.amber, [-21, 0])
  const gapText = (v) => f(Math.abs(v)) + ' m ' + (v < 0 ? '缺' : '余')
  return report(
    m,
    [
      ['汽车', gapText(lane[0].clearance)],
      ['自行车', gapText(lane[1].clearance)],
      ['宽度足够', lane.filter((x) => x.pass).length + ' 类']
    ],
    '余量 = 开口宽度 − 车宽',
    [
      ['宽度足够', C.mint],
      ['宽度不足', C.hot]
    ]
  )
}
function readPoints(command) {
  const m = exhibit([14.96, 29.3, 12.4], [0, 1.15, -10.97]),
    g = m.root
  junction(g, { details: true })
  const { tokens, points } = waypointText(command - 1)
  const p = path3([[0, 0], ...points], 0.088)
  vehicle(g)
  track(m, p, C.mint, 0.23, false)
  p.slice(1).forEach((at, i) => {
    const top = [at[0], 1.68, at[2]]
    marker(g, at, 0.222, C.amber)
    stroke(g, [at, top], C.amber, 0.5)
    if (i % 3 === 0 || i === 7) m.label(top, tokens[i], C.amber, [-12, -2])
  })
  animatePath(m, p, C.white, 0.236, 1)
  return report(
    m,
    [
      ['命令', ['左转', '直行', '右转'][command]],
      ['路点数', 8],
      ['数值数', 16]
    ],
    '… (' + tokens.at(-2) + ') → (' + tokens.at(-1) + ')',
    [
      ['文本路点', C.amber],
      ['连接路径', C.mint]
    ]
  )
}
export function emma(i, v) {
  return [memory, graphText, closed, readPoints][i](v[i])
}

function pickup(state) {
  const m = exhibit([-12.24, 16.64, 5.602], [1.103, 0.844, -8.682]),
    g = m.root
  junction(g, { z: -23, details: true, planting: false })
  const stop = -9.5
  const sign = group(g, [3.91, 0.116, stop])
  const steel = paint(0x55544f, 0.79, 0.273)
  direct(
    m,
    [0, [-6.973, 8.027, 6.849], [1.14, 0.84, -6.359]],
    [0.459, [-6.137, 4.676, -2.186], [1.793, 1.132, -9.452]],
    [0.947]
  )
  for (const side of [-1, 1]) cyl(sign, [0.8, 1.26, side * 2.11], 0.067, 2.52, steel)
  box(sign, [0.82, 1.49, 0], [0.073, 1.96, 4.24], ink(C.ice, 0.18))
  box(sign, [0, 2.46, 0], [2.16, 0.129, 4.64], steel, 0.048)
  const timber = paint(0x90654a, 0.097, 0.559)
  for (let i = 0; i < 5; i++) box(sign, [0.16 + 0.112 * i, 0.476, 0], [0.098, 0.07, 3.742], timber, 0.013)
  for (const z of [-1.5, 1.5]) box(sign, [0.36, 0.222, z], [0.444, 0.46, 0.081], steel)
  for (let i = 0; i < 23; i++) box(sign, [0.706, 1.5, 1.96 - 0.177 * i], [0.032, 1.93, 0.029], steel)
  box(sign, [0.729, 1.493, 1.623], [0.046, 1.112, 0.641], paint(0x282626))
  box(sign, [0.694, 1.873, 1.625], [0.037, 0.069, 0.546], ink(C.amber))
  sign.traverse((o) => {
    if (o.isMesh && !o.material.transparent) o.castShadow = true
  })
  if (state !== 2) pedestrian(g, [2.994, 0.148, -8.865], 1.94)
  box(sign, [-1.1, 2.46, 0], [0.035, 0.08, 4.58], ink(C.ice))
  box(g, [1.05, 0.037, stop], [2.44, 0.032, 6.1], ink(C.amber, 0.2))
  const car = vehicle(g)
  const at = (z) => [1.03 * Math.exp(-(((z - stop) / 4.69) ** 2)), 0.106, z]
  const route = path2(60, (u) => at(1 - u * 21))
  ribbon(g, route, 0.142, C.mint)
  for (const [k, z] of [1, stop, -20].entries()) {
    const p = at(z)
    ring(g, p, 1.22, 0.082, k === state ? C.amber : C.gray)
    m.label([p[0] - 0.86, 2.36, z], ['驶入', '等候', '驶离'][k], k === state ? C.amber : C.gray, [-26, -12])
  }
  pulse(m, [1.05, 0.131, stop], C.amber, 3)
  const [begin, end] = [
    [1, stop],
    [stop, stop],
    [stop, -20]
  ][state]
  m.animate((p) => {
    const z = begin + (end - begin) * ease(p)
    const [x] = at(z)
    car.position.set(x, 0, z)
    car.rotation.y = Math.atan((at(z + 0.01)[0] - at(z - 0.01)[0]) / 0.02)
    car.travel(begin - z)
  })
  return report(
    m,
    [
      ['System 2', '任务规划'],
      ['目标', '接乘客'],
      ['状态', state + 1 + ' / 3']
    ],
    ['接近上客点 → 到达后等待', '等待乘客 → 上车后放行', '沿前方车道离站'][state],
    [
      ['上客区', C.amber],
      ['任务路线', C.mint]
    ]
  )
}
function toLine(distance, delay = null) {
  const repeat = delay !== null
  const { target, brake, seconds } = approach(distance),
    test = rerun((delay ?? 0) / 1000)
  const m = repeat
      ? exhibit([13.82, 11.557, -5.16], [0, 0.572, -10.164])
      : exhibit([19.86, 17.21, 1.86], [0, 0.84, -6.64]),
    g = m.root
  if (repeat)
    direct(
      m,
      [0, [16.251, 13.346, -1.986], [0, 0.643, -6.522]],
      [1, [12.176, 10.597, -7.34], [0, 1.1, -10.046]]
    )
  else
    direct(
      m,
      [0, [22.692, 19.364, 3.66], [0, 0.814, -4.058]],
      [0.521],
      [1, [13.421, 15.7, -1.246], [0, 0.667, -10.794]]
    )
  const begin = distance - 13,
    nominal = -11
  junction(g, { z: -22.8, details: true, planting: false })
  box(g, [0, 0.025, -15.35], [3.48, 0.028, 0.216], ink(C.amber))
  const car = vehicle(g, [0, 0, begin])
  const end = nominal + (repeat ? -test.error : 0)
  const over = repeat && test.remaining < 0
  const c = over ? C.hot : C.mint
  reflectedFrame(m, [0, 0.816, nominal], [1.93, 1.632, 4.7], C.ice, 0, 0.98, 0.09)
  const path = [
    [0, 0.05, begin],
    [0, 0.05, end]
  ]
  ribbon(g, path, 0.22, c)
  stroke(
    g,
    [
      [-1.71, 0.117, begin - 2.35],
      [-1.71, 0.117, -15.35]
    ],
    C.white,
    0.75,
    0.234
  )
  for (const z of [begin - 2.35, -15.35]) marker(g, [-1.71, 0.117, z], 0.117, C.white)
  for (let i = 0; i < 11; i++) {
    const t = (i * seconds) / 10,
      z = begin - travel(t, 6, brake)
    marker(g, [1.54, 0.082, z], 0.108, C.ice)
  }
  m.label([-0.06, 1.15, -15.35], '停车线', C.amber, [0, -8])
  m.label([-1.7, 0.75, -15.35 + distance * 0.5], f(distance, 1) + ' m', C.white, [-43, 0])
  m.label(group(car, [0, 1.94, 0]), repeat ? '实际执行' : '减速', c)
  if (repeat) {
    const lineX = 1.77
    stroke(
      g,
      [
        [lineX, 1, nominal],
        [lineX, 1, end]
      ],
      c
    )
    m.label([lineX, 1.72, end], 'Δ ' + f(test.error) + ' m', c)
  }
  m.animate((p) => {
    const t = Math.min(1, p * 1.21) * (seconds + (delay ?? 0) / 1000)
    const d = repeat ? test.at(t) : travel(t, 6, brake)
    car.position.z = begin - d
    car.travel(d)
  })
  return repeat
    ? report(
        m,
        [
          ['初速', '6 m/s'],
          ['终点误差', f(test.error) + ' m'],
          ['距线余量', f(test.remaining) + ' m']
        ],
        'Δs = 6 × ' + f(delay / 1000, 3) + ' m',
        [
          ['参考终点', C.ice],
          ['实际位置', c],
          ['停车线', C.amber]
        ]
      )
    : report(
        m,
        [
          ['减速路程', f(target, 1) + ' m'],
          ['减速度', f(brake) + ' m/s²'],
          ['到停时长', f(seconds) + ' s']
        ],
        'a = v² / (2s) = 36 / ' + f(2 * target, 1),
        [
          ['计划终点', C.ice],
          ['减速路程', C.mint]
        ]
      )
}
function chassis(R) {
  const { inner, outer, equivalent } = steering(R)
  const cx = R * 0.48 - 0.5
  const m = exhibit([cx - 1.25, 1.035 * R + 2.49, 0.58 * R + 2.86], [cx, 0.3, 0.06]),
    g = m.root
  sweep(g, [cx, -0.174, 0], 12.54, 0.53)
  grid(g, [cx, -0.084, 0], 80, 0.4, C.gray, 0.27)
  direct(m, [0, [-2.95, 4.741, 4.36], [0, 0.331, -0.35]], [0.394], [1, [cx, 1.182 * R + 3.03, 1.88]])
  const c = vehicle(g),
    wheelMounts = []
  const rear = wheelbase / 2
  const center = [R, 0.349, rear]
  const metal = paint(0x858580, 0.886, 0.264),
    rim = paint(0xc5c2bc, 0.826, 0.225),
    aluminium = paint(0x666965, 0.82, 0.355),
    black = paint(0x171818, 0.24, 0.511),
    amber = paint(0xd66016, 0.206, 0.376),
    shield = paint(0x333535, 0.643, 0.32)
  // Wheel meshes use the road car's real wheelbase and track. Leave the skin off.
  for (const part of c.children[0].children) {
    if (part.name !== 'wheel') {
      part.visible = false
      continue
    }
    const inside = part.position.x > 0
    if (part.position.z < 0) {
      part.rotation.y = -(inside ? inner : outer)
      wheelMounts.push(part)
    }
  }
  const rig = group(c)
  // The knuckles turn with the two analytically steered wheels. These are
  // generic suspension, inverter and battery geometries, not a supplier CAD.
  for (const s of [-1, 1]) {
    const z = s * rear
    const x = s * 0.597
    box(rig, [x, 0.363, 0], [0.109, 0.164, 3.36], metal, 0.028)
    box(rig, [0, 0.246, z], [1.192, 0.071, 0.586], black, 0.036)
    bar(rig, [-0.721, 0.352, z], [0.721, 0.352, z], 0.045, metal, 24)
    const casing = cyl(rig, [0, 0.414, z], 0.217, 0.601, aluminium, 48)
    casing.rotation.z = Math.PI / 2
    for (const side of [-1, 1]) {
      for (const [a, b, h, mat] of [
        [0.311, 0.197, 0.06, shield],
        [0.351, 0.135, 0.043, metal],
        [0.39, 0.085, 0.044, black],
        [0.491, 0.067, 0.122, black],
        [0.66, 0.073, 0.067, black]
      ]) {
        cyl(rig, [a * side, 0.409, z], b, h, mat, 28).rotation.z = Math.PI / 2
      }
      for (let i = 0; i < 6; i++)
        cyl(rig, [side * (0.438 + 0.016 * i), 0.409, z], 0.074, 0.007, aluminium, 24).rotation.z = Math.PI / 2
      const x = side * 0.545
      for (const dir of [-1, 1]) {
        bar(rig, [side * 0.704, 0.303, z], [side * 0.396, 0.219, z + dir * 0.311], 0.026, metal)
        bar(rig, [side * 0.664, 0.465, z], [side * 0.451, 0.471, z + dir * 0.214], 0.017, shield)
        bar(
          rig,
          [side * 0.457, 0.242, z + dir * 0.304],
          [side * 0.451, 0.472, z + dir * 0.214],
          0.021,
          aluminium
        )
      }
      const axis = group(rig, [x, 0.49, z])
      axis.rotation.z = side * 0.189
      cyl(axis, [0, 0, 0], 0.041, 0.518, metal, 22)
      for (const y of [-0.17, 0.174]) {
        cyl(axis, [0, y, 0], 0.099, 0.024, shield, 36)
        cyl(axis, [0, y + 0.016, 0], 0.087, 0.01, metal, 36)
      }
      cyl(axis, [0, 0.206, 0], 0.062, 0.037, aluminium, 32)
      cyl(axis, [0, 0.232, 0], 0.024, 0.026, rim, 6)
      const spring = path2(162, (t) => [
        0.081 * Math.cos(5 * t * tau),
        -0.157 + 0.309 * t,
        0.081 * Math.sin(5 * t * tau)
      ])
      pipe(axis, spring, 0.0126, amber, 148)
    }
    for (let j = -5; j <= 5; j++) {
      cyl(rig, [j * 0.048, 0.415, z], 0.224, 0.015, j % 2 ? metal : rim, 40).rotation.z = Math.PI / 2
    }
    box(rig, [0, 0.596, z - 0.015], [0.496, 0.166, 0.304], shield, 0.039)
    box(rig, [0, 0.675, z - 0.015], [0.477, 0.035, 0.284], metal, 0.018)
    for (let i = -7; i <= 7; i++) box(rig, [i * 0.024, 0.701, z - 0.018], [0.009, 0.029, 0.225], rim)
    for (const a of [-1, 1])
      for (const b of [-1, 1]) cyl(rig, [a * 0.206, 0.698, z - 0.015 + b * 0.116], 0.013, 0.016, black, 6)
  }
  // Rack, two bellows, tie rods and steering arms on the front axle only.
  const rackZ = -rear + 0.258
  bar(rig, [-0.44, 0.321, rackZ], [0.44, 0.321, rackZ], 0.037, rim, 24)
  for (const side of [-1, 1]) {
    const a = side > 0 ? inner : outer
    const p = [side * 0.714, 0.352, -rear]
    const arm = [p[0] - 0.165 * Math.sin(a), 0.342, p[2] + 0.165 * Math.cos(a)]
    bar(rig, p, arm, 0.024, metal)
    bar(rig, [side * 0.364, 0.321, rackZ], arm, 0.013, rim)
    for (let i = 0; i < 9; i++)
      cyl(rig, [side * (0.31 + i * 0.014), 0.321, rackZ], 0.062 - i * 0.002, 0.009, black, 18).rotation.z =
        Math.PI / 2
  }
  box(rig, [0, 0.288, 0], [1.371, 0.232, 1.984], aluminium, 0.047)
  box(rig, [0, 0.421, 0], [1.327, 0.061, 1.958], black, 0.021)
  for (const s of [-1, 1]) {
    for (let i = -4; i <= 4; i++) {
      const z = i * 0.198
      box(rig, [s * 0.315, 0.476, z], [0.546, 0.124, 0.185], shield, 0.019)
      box(rig, [s * 0.315, 0.536, z], [0.528, 0.024, 0.167], aluminium, 0.008)
      for (let j = -4; j <= 4; j++) {
        const x = s * (j * 0.053 + 0.316)
        box(rig, [x, 0.552, z], [0.046, 0.013, 0.115], metal, 0.005)
        box(rig, [x, 0.561, z], [0.025, 0.005, 0.074], rim)
      }
      for (const j of [-1, 1]) {
        box(rig, [s * 0.058, 0.564, z + 0.043 * j], [0.042, 0.024, 0.039], j === s ? amber : black)
        cyl(rig, [s * 0.058, 0.579, z + 0.043 * j], 0.01, 0.014, rim, 6)
      }
    }
    for (const x of [s * 0.636, s * 0.014]) box(rig, [x, 0.536, 0], [0.03, 0.074, 1.951], metal, 0.005)
    for (let i = -8; i <= 8; i++) cyl(rig, [s * 0.636, 0.579, i * 0.113], 0.012, 0.012, black, 6)
    for (const j of [-1, 1]) {
      const x = s * (0.695 + j * 0.017)
      pipe(
        rig,
        [
          [s * 0.171, 0.572, -1.48],
          [s * 0.343, 0.541, -1.198],
          [x, 0.481, -0.876],
          [x, 0.463, 0.867],
          [s * 0.315, 0.536, 1.19],
          [s * 0.175, 0.591, 1.461]
        ],
        0.014,
        amber,
        64,
        9
      )
    }
    for (const z of [-0.609, -0.209, 0.203, 0.604])
      box(rig, [s * 0.701, 0.473, z], [0.107, 0.089, 0.054], black, 0.011)
  }
  batchMeshes(rig)
  const start = [0, 0.349, rear]
  stroke(g, [start, center], C.white, 0.86, 0.13)
  for (const wheel of wheelMounts) {
    const p = wheel.position.toArray(),
      innerWheel = p[0] > 0
    const col = innerWheel ? C.amber : C.ice
    const end = [p[0] + Math.sin(-wheel.rotation.y) * 1.29, 0.37, p[2] - Math.cos(wheel.rotation.y) * 1.29]
    arrow(g, p, end, col, 0.037)
    stroke(g, [p, center], col, 0.84, 0.136)
    m.label([end[0], 0.52, end[2]], innerWheel ? '内轮' : '外轮', col, innerWheel ? [6, -8] : [-32, -8])
  }
  const track = path2(88, (t) => {
    const theta = (t - 0.41) * 2.01
    return [R - R * Math.cos(theta), 0.028, rear - R * Math.sin(theta)]
  })
  ribbon(g, track, 0.052, C.mint, 0.75)
  animatePath(m, track, C.mint, 0.086, 1)
  locator(m, center, C.mint, 0.126)
  m.label(center, '转弯中心', C.mint, [-49, -16])
  const degrees = (v) => f((v * 180) / Math.PI, 1) + '°'
  m.trace = {
    title: '三种半径对应的转角',
    head: ['参考位置', '横向距离 m', 'tan δ', '转角 δ'],
    rows: [
      ['内侧', R - axle / 2, inner],
      ['中点', R, equivalent],
      ['外侧', R + axle / 2, outer]
    ].map(([name, r, a]) => [name, f(r), f(wheelbase / r, 4), degrees(a)]),
    note:
      '演示车轴距 L 为 ' +
      wheelbase +
      ' m，轮距 W 为 ' +
      axle +
      ' m。低速纯滚动假设下，两前轮的轴线应交于同一个瞬时转动中心。'
  }
  return report(
    m,
    [
      ['内轮', degrees(inner)],
      ['外轮', degrees(outer)],
      ['等效转角', degrees(equivalent)]
    ],
    'tan δ = L / (R ∓ W/2)',
    [
      ['内轮轴线', C.amber],
      ['外轮轴线', C.ice],
      ['后轴中点轨迹', C.mint]
    ]
  )
}
export function xpengvla(i, v) {
  return [() => pickup(v[0]), () => toLine(v[1]), () => chassis(v[2]), () => toLine(13, v[3])][i]()
}
