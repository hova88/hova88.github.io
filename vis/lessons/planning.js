import { C, marker, ring, stroke, ease, samples, frame, ribbon } from '../engine/geometry.js'
import { f, report, tint, track, reflectedFrame, pulse } from '../engine/illustrate.js'
import { direct, exhibit } from '../engine/stage.js'
import { vehicle, radiograph } from '../engine/vehicle.js'
import { junction, cyclist } from '../engine/street.js'
import { gap, bicycle, egoAt, plan, path2 } from './motion.js'

function rideView(eye = [12.35, 17.51, 10.03], focus = [-1.94, 0.5, -9.4], details = true) {
  const m = exhibit(eye, focus)
  junction(m.root, { details, signals: details })
  return m
}
const spot = ([x, z], h = 0.14) => [x, h, z]
const markRider = (m, x) => reflectedFrame(m, [x, 0.929, -15], [2.03, 1.87, 0.76], C.amber, 0, 0.95, 0.048)
function history(speed) {
  const m = rideView([13.48, 22.38, 12.41], [-3.5, 1.25, -7.6]),
    g = m.root
  direct(
    m,
    [0, [-3.326, 2.643, -9.31], [-9.328, 0.81, -15]],
    [0.177, [-3.38, 4.87, -6.31], [-9.123, 0.95, -15]],
    [0.623],
    [1, [10.83, 19.14, 10.82], [-3.64, 0.68, -8.29]]
  )
  const car = vehicle(g)
  const bike = cyclist(g, spot(bicycle(0, speed), 0))
  const positions = [-1, -0.5, 0].map((t) => spot(bicycle(t, speed), 0.18))
  for (let i = 0; i < 3; i++) {
    const frame = markRider(m, positions[i][0])
    if (i < 2) {
      const past = cyclist(g, [positions[i][0], 0, -15])
      past.travel(i * 0.5 * speed)
      radiograph(past, C.amber)
    }
    frame.children[0].material.opacity = 0.35 + 0.32 * i
    if (i < 2) m.label([positions[i][0], 2.05, -15], (i === 0 ? '−1' : '−0.5') + ' s', C.amber)
  }
  m.label([-8, 2.15, -15], '骑行者 07', C.amber)
  m.label([0, 1.95, 0.7], '自车', C.white)
  track(m, positions, C.amber, 0.14)
  stroke(
    g,
    [
      [0, 0.16, -2.3],
      [0, 0.16, -23]
    ],
    C.ice,
    0.93,
    0.39
  )
  pulse(m, [0, 0.08, 0], C.ice, 6, 2)
  m.animate((t) => {
    const k = ease(t * 1.65)
    bike.position.x = bicycle(k - 1, speed)[0]
    bike.travel(k * speed)
    car.rotation.y = 0
  })
  return report(
    m,
    [
      ['帧间隔', '0.5 s'],
      ['每帧位移', f(speed * 0.5) + ' m'],
      ['1 秒位移', f(speed) + ' m']
    ],
    'Δx = ' + f(speed, 1) + ' × 0.5',
    [
      ['道路方向', C.ice],
      ['同一实例', C.amber]
    ]
  )
}
function modes(speed, weight) {
  const m = rideView([5.31, 9.411, -2.25], [-3.28, 0.54, -14.9], true),
    g = m.root
  cyclist(g, [-8, 0, -15])
  const end = bicycle(3, speed),
    stop = bicycle(3, speed, true)
  direct(
    m,
    [0, [2.64, 4.238, -5.46], [-6.32, 0.82, -15]],
    [0.631],
    [1, [0.11, 13.385, 0.824], [-2.74, 0.1, -15]]
  )
  const w = weight / 100
  for (const [brake, prob, c] of [
    [false, w, C.amber],
    [true, 1 - w, C.ice]
  ]) {
    const path = path2(24, (t) => spot(bicycle(t * 3, speed, brake), brake ? 0.67 : 0.16))
    track(m, path, c, 0.039 + 0.45 * prob, false)
    const ghost = markRider(m, 0)
    ghost.children.forEach((o) => o.material.color.set(c))
    ghost.children[1].material.opacity = 0.068 * prob
    const echo = radiograph(cyclist(g, [-8, 0, -15]), c)
    m.animate((t) => {
      const x = bicycle(t * 3, speed, brake)[0]
      ghost.position.x = echo.position.x = x
      echo.travel(x + 8)
    })
  }
  m.label(spot(end, 1.45), '直行 ' + weight + '%', C.amber)
  m.label(spot(stop, 2.43), '减速 ' + (100 - weight) + '%', C.ice)
  return report(
    m,
    [
      ['直行终点 x', f(end[0], 1) + ' m'],
      ['减速终点 x', f(stop[0], 1) + ' m'],
      ['分支间隔', f(gap(end, stop)) + ' m']
    ],
    'p₁ + p₂ = ' + f(w) + ' + ' + f(1 - w),
    [
      ['直行', C.amber],
      ['减速', C.ice]
    ]
  )
}
function future(speed, time) {
  const m = rideView([11.546, 20.46, -1.31], [0, 0.7, -12.48], false),
    g = m.root
  const person = bicycle(time, speed),
    auto = egoAt(time)
  vehicle(g, spot(auto, 0))
  cyclist(g, spot(person, 0))
  const field = []
  for (let i = -23; i <= 23; i++)
    for (let j = -4; j <= 4; j++) {
      const x = i * 0.47,
        z = -15 + j * 0.47
      const d = gap([x, z], person)
      const a = Math.exp((-d * d) / 2.2)
      if (a < 0.005) continue
      const h = 0.026 + 0.069 * a
      field.push([[x, 0.024 + h / 2, z], [0.436, h, 0.436], tint(0x573a25, C.amber, a ** 0.59)])
    }
  if (field.length) samples(g, field, 0.82, { edge: 0.149, shade: 1.22 })
  direct(m, [0], [0.871, [2.534, 25.8, -7.25], [-0.27, 0.47, -12.61]])
  frame(g, [person[0], 1, -15], [2, 2, 0.78], C.amber)
  frame(g, [0, 0.91, auto[1]], [2.06, 1.78, 4.94], C.ice)
  stroke(
    g,
    [
      [0, 0.152, 0],
      [0, 0.152, -23]
    ],
    C.ice,
    0.8,
    0.35
  )
  stroke(g, [spot(person, 2), spot(auto, 2)], C.white, 1, 0.088)
  m.label(spot(auto, 2.3), 't + ' + f(time, 1) + ' s', C.ice)
  pulse(m, spot(person, 0.178), C.amber, 2.5, 2)
  return report(
    m,
    [
      ['骑行者 x', f(person[0], 1) + ' m'],
      ['自车前进', f(-auto[1], 1) + ' m'],
      ['中心距离', f(gap(person, auto)) + ' m']
    ],
    'd(t) = ‖p₁(t) − p₂(t)‖₂',
    [
      ['骑行者占用', C.amber],
      ['自车', C.ice]
    ]
  )
}
function planning(speed, probability, weight) {
  const m = rideView([13.52, 21.19, 11.38], [0, 0.66, -10.22], false),
    g = m.root
  direct(
    m,
    [0, [3.31, 23.251, 11.47], [-0.61, 0.53, -10.4]],
    [0.54],
    [1, [9.96, 19.22, 10.23], [-0.34, 0.576, -10.7]]
  )
  const best = plan(speed, probability, weight)
  const comparison = best.options.filter((opt, i) => i % 4 === 0 || opt.a === best.a)
  const car = vehicle(g),
    bike = cyclist(g, [-8, 0, -15])
  const base = path2(24, (u) => spot(egoAt(3 * u), 0.11)),
    path = path2(24, (u) => spot(egoAt(3 * u, best.a), 0.146))
  ribbon(g, base, 0.241, C.white, 0.63)
  track(m, path, C.mint, 0.153, false)
  const trace = path2(24, (u) => spot(bicycle(3 * u, speed), 0.116))
  ribbon(g, trace, 0.106, C.amber, 0.83)
  for (let j = 1; j <= 6; j++) {
    const time = j * 0.5,
      p = bicycle(time, speed)
    ring(g, spot(p, 0.145), 0.617, 0.028, C.amber, 0.76)
    marker(g, spot(egoAt(time, best.a), 0.15), 0.138, C.mint)
  }
  m.animate((t) => {
    const time = 3 * ease(t)
    car.position.z = egoAt(time, best.a)[1]
    car.travel(-car.position.z)
    bike.position.x = bicycle(time, speed)[0]
    bike.travel(8 + bike.position.x)
  })
  m.label(base.at(-1), '原计划', C.white)
  m.label(path.at(-1), '代价最小', C.mint, [12, 14])
  m.trace = {
    title: '减速多少，代价才最低？',
    head: ['减速度', '偏差 / m', '邻近项', '总代价'],
    rows: comparison.map((o) => [f(o.a), f(o.loss, 3), f(o.risk, 4), f(o.total, 4)]),
    selected: comparison.findIndex((opt) => opt.a === best.a),
    note:
      '减速度单位为 m/s²。21 个候选中列出整数档与最优档。骑行者直行的权重为 ' +
      f(probability, 2) +
      '，骑行者初速为 ' +
      f(speed, 1) +
      ' m/s。示例只比较候选。'
  }
  return report(
    m,
    [
      ['减速度', f(best.a) + ' m/s²'],
      ['平均偏差', f(best.loss) + ' m'],
      ['邻近代价', f(best.risk, 3)]
    ],
    'J = 0.25 × 偏差 + ' + f(weight, 1) + ' × 邻近项',
    [
      ['优化后', C.mint],
      ['原计划', C.white],
      ['直行分支', C.amber]
    ]
  )
}
export function uniad(step, v) {
  return [
    () => history(v[0]),
    () => modes(v[0], v[1]),
    () => future(v[0], v[2]),
    () => planning(v[0], v[1] / 100, v[3])
  ][step]()
}
