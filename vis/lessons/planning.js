import {
  C,
  V,
  ink,
  marker,
  pipe,
  ring,
  stroke,
  lerp,
  ease,
  cloud,
  box,
  samples,
  paint,
  frame,
  ribbon,
  arrow,
  random
} from '../engine/geometry.js'
import { f, report, tint, animatePath, track, locator, reflectedFrame, pulse } from '../engine/illustrate.js'
import { direct, exhibit } from '../engine/stage.js'
import { causeway } from '../engine/causeway.js'
import { vehicle, radiograph } from '../engine/vehicle.js'
import { junction, cyclist } from '../engine/street.js'
import {
  gap,
  rad,
  bicycle,
  egoAt,
  plan,
  path2,
  path3,
  radius,
  roadPoint,
  angle,
  sagitta,
  proposals,
  rank,
  barrier
} from './motion.js'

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

const arc = (r = 0, n = 90, h = 0.05) => path2(n, (u) => spot(roadPoint(u * angle, r), h))
function curvedRoad(eye = [20.17, 17.31, 7.57], target = [4.829, 0.56, -10.96]) {
  const m = exhibit(eye, target)
  causeway(m, arc(0, 120, 0), { half: 1.85 })
  return m
}
function vectorize(n) {
  const m = curvedRoad(),
    g = m.root
  const car = vehicle(g)
  const follow = (x, y, z) => (t) => {
    const a = angle * (0.051 + 0.864 * ease(t))
    const p = roadPoint(a)
    return [p[0] + x * Math.cos(a) - z * Math.sin(a), y, p[1] + x * Math.sin(a) + z * Math.cos(a)]
  }
  direct(
    m,
    [0, follow(5.337, 3.952, 8.414), follow(0, 0.834, -0.531)],
    [0.139, follow(6.334, 4.814, 8.41), follow(0, 0.826, -0.74)],
    [0.47],
    [1, [14.57, 23.37, 7.156], [4.703, 0.38, -10.46]]
  )
  const arcLine = arc(0, n, 0.17)
  track(m, arc(), C.ice, 0.12)
  stroke(g, arcLine, C.amber)
  for (let j = 0; j < n; j++) {
    const a = V(arcLine[j]),
      b = V(arcLine[j + 1])
    arrow(g, a, b, C.amber, Math.min(0.054, 3.4 / n))
  }
  cloud(g, arcLine, C.white, 0.19)
  const mid = spot(roadPoint((angle * 0.5) / n), 0.18)
  const d = V(arcLine[0]).lerp(V(arcLine[1]), 0.5)
  stroke(g, [mid, d], C.white)
  m.label(arcLine.at(-1), n + ' 段折线', C.amber)
  m.animate((t) => {
    const theta = angle * (0.051 + 0.864 * ease(t))
    car.position.set(...spot(roadPoint(theta), 0.02))
    car.rotation.y = -theta
    car.travel(theta * radius, 1 / radius)
  })
  const segments = [...new Set([2, 4, 8, 16, 32, n])].sort((a, b) => a - b)
  m.trace = {
    title: '把同一段弯道切得更细',
    head: ['段数', '转角 / 段', '弦长 / m', '偏差 / cm'],
    rows: segments.map((k) => [
      k,
      f(60 / k, 2) + '°',
      f(2 * radius * Math.sin(angle / (2 * k)), 3),
      f(sagitta(k) * 100, 2)
    ]),
    selected: segments.indexOf(n),
    note: '偏差最大的地方在每段弦的中点。小角度下，段数翻倍，最大偏差约变为原来的四分之一。'
  }
  return report(
    m,
    [
      ['曲率半径', '24 m'],
      ['每段转角', f(60 / n, 1) + '°'],
      ['最大误差', f(sagitta(n) * 100, 1) + ' cm']
    ],
    'e = R (1 − cos(30° / n))',
    [
      ['连续参考线', C.ice],
      ['折线向量', C.amber]
    ]
  )
}
function boundary(offset) {
  const p = roadPoint(angle / 2, offset),
    q = roadPoint(angle / 2, 1.85)
  const m = curvedRoad([13.21, 11.42, -3.71], spot(roadPoint(angle * 0.44, offset), 0.42)),
    g = m.root
  direct(m, [0, [13.42, 7.653, -5.26]], [0.541], [1, [6.103, 13.96, -9.384]])
  const gapToEdge = gap(p, q),
    loss = Math.max(0, 1 - gapToEdge)
  const color = loss > 0.00001 ? C.hot : C.mint
  ribbon(g, arc(1.35, 75, 0.04), 1, C.hot, 0.19)
  track(m, arc(offset, 100, 0.093), color, 0.133)
  vehicle(g, spot(roadPoint(angle * 0.345, offset), 0.009), 0x989693, -0.345 * angle)
  locator(m, spot(p, 0.33), color, 0.117)
  pipe(g, [spot(p, 0.32), spot(q, 0.32)], 0.06, ink(C.amber))
  m.label(spot(p, 0.42), '偏移 ' + f(offset) + ' m', color, [13, -13])
  m.label(spot(q, 0.34), '边界', C.amber, [-53, 19])
  return report(
    m,
    [
      ['距离 d', f(gapToEdge) + ' m'],
      ['阈值 δ', '1.00 m'],
      ['单点损失', f(loss, 3)]
    ],
    'L = max(0, 1 − ' + f(gapToEdge) + ')',
    [
      ['边界', C.ice],
      ['边界缓冲', C.hot],
      ['最近距离', C.amber]
    ]
  )
}
function direction(degrees) {
  const origin = roadPoint(angle / 2)
  const m = curvedRoad([11.92, 10.53, -6.21], spot(origin, 0.69)),
    g = m.root
  const car = vehicle(g, spot(origin, 0.011), 0xa0a09d, -angle / 2)
  direct(m, [0], [1, [6.591, 13.479, -5.97]])
  const start = spot(origin, 1.84)
  const vec = (a) => [start[0] + 4 * Math.sin(a), 1.84, start[2] - 4 * Math.cos(a)]
  const ref = vec(angle / 2),
    actual = vec(angle / 2 + rad(degrees))
  arrow(g, start, ref, C.white, 0.045)
  arrow(g, start, actual, C.mint, 0.066)
  const path = path2(24, (u) => vec(angle / 2 + u * rad(degrees)))
  if (degrees !== 0) stroke(g, path, C.amber, 0.94, 0.09)
  stroke(g, [ref, spot([ref[0], ref[2]])], C.white, 0.88, 0.089)
  m.label(actual, '规划', C.mint, [0, -12])
  m.label(ref, '切线', C.white, [-47, 7])
  m.animate((t) => (car.rotation.y = -angle / 2 - ease(2 * t) * rad(degrees)))
  return report(
    m,
    [
      ['向量长度', '4 m'],
      ['夹角', Math.abs(degrees) + '°'],
      ['横向偏离', f(Math.abs(4 * Math.sin(rad(degrees)))) + ' m']
    ],
    'L = arccos(û · v̂)',
    [
      ['车道切线', C.white],
      ['规划方向', C.mint]
    ]
  )
}
function neighbor(d) {
  const m = exhibit([15.67, 13.8, 3.38], [0, 0.68, -6.19]),
    g = m.root
  causeway(
    m,
    [
      [0, 0, 13],
      [0, 0, 0],
      [0, 0, -18]
    ],
    { half: 1.85, focus: [0, -6.19] }
  )
  direct(m, [0, [6.39, 8.69, 10.57]], [0.596], [1, [18.9, 12.471, -2.12]])
  vehicle(g)
  vehicle(g, [0, 0, -d], 0x305671, 0, 'estate')
  const c = d < 8 ? C.hot : C.mint
  frame(g, [0, 0.11, -4], [3.1, 0.18, 8], c, 1, 0.17)
  box(g, [0, 0.13, -4], [3.05, 0.032, 8], ink(c, 0.11))
  for (const z of [0, -d])
    stroke(
      g,
      [
        [0, 1.75, z],
        [2.24, 1.75, z],
        [2.24, 0.2, z]
      ],
      C.white,
      0.79,
      0.1
    )
  arrow(g, [2.24, 0.2, 0], [2.24, 0.2, -d], c, 0.064)
  m.label([2.24, 0.28, -d * 0.5], f(d, 2) + ' m', c)
  pulse(m, [0, 0.15, -d], c, 2.58, 2)
  return report(
    m,
    [
      ['距离', f(d) + ' m'],
      ['示例阈值', '8.00 m'],
      ['单向损失', f(Math.max(0, 8 - d))]
    ],
    'L = max(0, 8 − ' + f(d) + ')',
    [
      ['自车', C.white],
      ['纵向距离', c]
    ]
  )
}
export function vad(step, v) {
  return [vectorize, boundary, direction, neighbor][step](v[step])
}

const branches = ['左转', '直行', '右转'],
  colors = [C.ice, C.amber, C.purple]
function diffusionView() {
  const m = rideView([2.47, 34.7, 13.882], [-0.741, 0.64, -10.89], true)
  m.angle = 38.6
  vehicle(m.root, [0, 0, 0.83])
  return m
}
function prior(data, n) {
  const m = diffusionView()
  direct(m, [0, [-3.017, 6.87, 11.51], [0.053, 0.72, -6.24]], [0.491], [1, [2.25, 37.9, 11.72]])
  for (const t of data) {
    const path = t.anchor.map(([x, z], k) => {
      const amount = (t.i - (n - 1) / 2) * 0.34 * ease(k / 9)
      return [x + amount * (t.side === 0), 0.12 + t.i * 0.066, z + amount * (t.side !== 0)]
    })
    const c = colors[t.side + 1]
    ribbon(m.root, path, 0.084, c, 0.942)
    ribbon(m.root, path, 0.287, c, 0.091)
    cloud(m.root, path, c, 0.151)
    animatePath(m, path, c, 0.115, 1, t.i / n)
    if (t.i === 0) m.label(path.at(-1), branches[t.side + 1], c, [0, -8])
  }
  return report(
    m,
    [
      ['先验', '3 种'],
      ['候选数', data.length],
      ['未来采样', data.length * 16 + ' 点']
    ],
    'N = 3 × ' + n,
    [
      ['左', C.ice],
      ['直', C.amber],
      ['右', C.purple]
    ]
  )
}
function diffuse(data, sigma, denoise = null) {
  const m = diffusionView(),
    g = m.root
  direct(m, [0, [-0.57, 38.921, 10.301]], [1, [5.31, 36.64, 10.18]])
  const stage = ['noisy', 'mid', 'final'][denoise ?? 0]
  let err = 0
  for (const t of data) {
    const c = colors[t.side + 1]
    const path = path3(t[stage], 0.129 + t.i * 0.06)
    for (let i = 1; i < path.length; i++)
      err += gap(t[stage][i], denoise == null ? t.anchor[i] : t.final[i]) ** 2
    if (t.i === 0) {
      const track = path3(t.anchor, 0.07)
      ribbon(g, track, 0.419, c, 0.127)
      stroke(g, track, C.white, 0.69, 0.34)
      m.label(path.at(-1), branches[t.side + 1], c, [0, -8])
    }
    const cable = stroke(g, path, c, 0.96)
    const handle = cloud(g, path, c, 0.151)
    const diff = denoise == null ? t.anchor : denoise === 2 ? t.mid : t.noisy
    m.animate((time) => {
      const phase = denoise === 0 ? 1 : ease(time * 2.57 + 0.22)
      for (const obj of [cable, handle]) {
        const attr = obj.geometry.attributes.position
        for (let j = 0; j < path.length; j++) {
          const [x, z] = diff[j]
          attr.setXYZ(j, lerp(x, path[j][0], phase), path[j][1], lerp(z, path[j][2], phase))
        }
        attr.needsUpdate = true
      }
    })
  }
  const error = Math.sqrt(err / (16 * data.length))
  return report(
    m,
    [
      ['候选', data.length + ' 条'],
      [denoise == null ? '噪声系数' : '反向步', denoise == null ? f(sigma) : denoise + ' / 2'],
      ['均方根偏差', f(error) + ' m']
    ],
    denoise == null ? 'xₜ = √ᾱₜ a + σₜ ε' : 'xₛ = √ᾱₛ x̂₀ + σₛ ε̂',
    [
      ['锚点', C.white],
      ['候选', C.amber]
    ]
  )
}
function ranking(data, command) {
  const m = diffusionView(),
    g = m.root
  const sorted = rank(data, command - 1)
  const [winner] = sorted
  for (const item of sorted.slice().reverse()) {
    const path = path3(item.final, winner === item ? 0.19 : 0.071)
    if (item === winner) track(m, path, C.mint, 0.207)
    else stroke(g, path, C.gray, 0.81)
  }
  const obstacle = spot(barrier, 1.09)
  reflectedFrame(m, obstacle, [2.7, 2.18, 2], C.amber, 0, 0.84, 0.091)
  direct(
    m,
    [0],
    [0.704, [2.161, 26.617, 13.474], [-0.15, 0.55, -11.19]],
    [1, [4.078, 21.549, 14.344], [-0.15, 0.55, -11.19]]
  )
  const concrete = paint(0x8f8271, 0.04, 0.793)
  for (const sign of [-1, 1]) {
    const p = box(g, [obstacle[0] + sign * 0.687, 0.624, obstacle[2]], [1.309, 1.21, 0.821], concrete, 0.076)
    p.castShadow = true
    box(g, [obstacle[0] + sign * 0.687, 0.946, obstacle[2] + 0.417], [1.22, 0.219, 0.018], ink(C.amber))
    for (let j = -2; j <= 2; j++) {
      const slant = box(
        g,
        [obstacle[0] + sign * 0.687 + j * 0.224, 0.946, obstacle[2] + 0.426],
        [0.114, 0.25, 0.017],
        ink(0x29241f)
      )
      slant.rotation.z = 0.419 * sign
    }
  }
  m.label(obstacle, '障碍物', C.amber)
  m.label(spot(winner.final.at(-1), 0.82), branches[winner.side + 1] + ' · ' + f(winner.score), C.mint)
  m.trace = {
    title: '排名最高的候选',
    head: ['分支 / 序号', '最近距离 m', '弯折项', '得分'],
    rows: sorted
      .slice(0, 6)
      .map((r) => [
        branches[r.side + 1] + ' / ' + (r.i + 1),
        f(r.clearance),
        f(0.08 * r.bend, 3),
        f(r.score, 3)
      ]),
    selected: 0,
    note: '从 10 分起，意图不符扣 3 分，邻近项扣 4 exp(−d²/3) 分。d 为采样点到障碍中心的最小距离。弯折项为坐标二阶差分模长之和乘 0.08。示例排序函数与原模型分开。'
  }
  return report(
    m,
    [
      ['意图', branches[command]],
      ['最高分', f(winner.score, 3)],
      ['入选', branches[winner.side + 1]]
    ],
    'S = 10 − 偏航惩罚 − 邻近惩罚 − 弯折项',
    [
      ['入选', C.mint],
      ['备选', C.gray],
      ['障碍', C.amber]
    ]
  )
}
export function diffusiondrive(step, v) {
  const data = proposals(v[0], v[1], random(111))
  return [
    () => prior(data, v[0]),
    () => diffuse(data, v[1]),
    () => diffuse(data, v[1], v[2]),
    () => ranking(data, v[3])
  ][step]()
}
