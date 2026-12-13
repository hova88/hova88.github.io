import { C, V, group, box, cyl, ink, paint, cells, ring, marker, ribbon, clamp } from '../engine/geometry.js'
import { passenger } from '../engine/passenger.js'
import { vehicle } from '../engine/vehicle.js'
import { terminal } from '../engine/terminal.js'
import { direct, exhibit } from '../engine/stage.js'
import { report, f } from '../engine/illustrate.js'
import { typeOnPlane } from '../engine/diagram.js'
import { path2 } from './motion.js'
import { rerun } from './experiments.js'
import { boarding, noseDistance } from './arrivals.js'
import { pinRow } from './callouts.js'

export function pickup(state) {
  const m = exhibit([-7.563, 3.591, -2.29], [0.716, 1.38, 4.84])
  terminal(m)
  const g = m.root,
    car = vehicle(g),
    nose = noseDistance(car)
  if (state !== 2) passenger(g, [3.144, 0.163, 3.641], 1.909)
  const park = boarding(1, true, nose)
  const waiting = [
    [2.194, 0.02, park.z + 2.95],
    [-0.16, 0.02, park.z + 2.95],
    [-0.16, 0.02, park.z - 2.95],
    [2.194, 0.02, park.z - 2.95]
  ]
  for (const i of [0, 1, 2]) ribbon(g, waiting.slice(i, i + 2), 0.043, C.amber, 0.84)
  for (const enter of [true, false]) {
    const route = path2(92, (u) => {
      const { x, z } = boarding(u, enter, nose)
      return [x, 0.024, z]
    })
    ribbon(g, route, 0.069, C.mint, enter === (state === 0) ? 0.981 : 0.322)
  }
  const action = ['驶入', '等候', '驶离'][state]
  m.label(group(car, [0, 1.529, 0]), action, C.mint)
  m.label([2.196, 0.062, 1.492], '上客区', C.amber)
  pinRow(m, [0, 1], 26, [group(car, [0, 1.513, -0.739]), group(car, [0, 1.513, 1.547])])
  const move = (t) => {
    const q = clamp(t * 1.146)
    const u = state === 2 ? q * q : 1 - (1 - q) ** 2
    return state === 1 ? park : boarding(u, state === 0, nose)
  }
  const follow = (a, b, c) => (t) => [a, b, move(t).z + c]
  direct(
    m,
    [0, follow(-4.418, 1.056, -7.194), follow(0.16, 1.104, 0.16)],
    [0.262, follow(-6.617, 2.182, -5.213), follow(0.681, 1.468, 0.215)],
    [0.43, follow(-6.435, 2.998, -4.571), follow(0.806, 1.187, 0.156)],
    [0.609, follow(-6.593, 2.026, 1.686), follow(1.57, 1.053, -0.221)],
    [1, follow(-4.489, 1.279, 6.672), follow(0.668, 1.014, -0.232)]
  )
  let presenting = false
  m.print = (p) => {
    presenting = p !== null
  }
  m.animate((t) => {
    const { x, z, yaw, curvature, rolled } = move(presenting ? t : state === 2 ? 0.362 : 0.58)
    car.position.set(x, 0, z)
    car.rotation.y = yaw
    car.travel(rolled, curvature)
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

// A single machined slide, stamped at the actual metre (or millisecond)
// intervals. Its scale and its motion use the same signed change per unit.
function slide(g, repeat) {
  const x = repeat ? -1.574 : -1.898
  const from = repeat ? 2 : 6,
    to = repeat ? -1 : 21,
    scale = repeat ? -0.006 : 1
  const centre = (from + to) / 2
  const span = Math.abs(to - from)
  const size = repeat ? 0.591 : 1
  const graphite = paint(0x303033, 0.77, 0.384)
  const nickel = paint(0xaeaca0, 0.87, 0.246)
  const cord = paint(0x211f1e, 0.31, 0.495)
  const gold = paint(0xd49155, 0.731, 0.268)
  const black = ink(0x101111)
  const white = ink(C.white)
  const length = span + 0.638 * size
  box(g, [x, 0.018 * size, centre], [0.43 * size, 0.044 * size, length], graphite, 0.01)
  for (const sign of [-1, 1]) {
    box(
      g,
      [x + sign * 0.207 * size, 0.044 * size, centre],
      [0.019 * size, 0.012 * size, length - 0.024],
      nickel
    )
    box(
      g,
      [x + sign * 0.182 * size, 0.051 * size, centre],
      [0.023 * size, 0.013 * size, length - 0.057],
      cord,
      0.005
    )
  }
  const raw = [],
    lit = []
  const step = repeat ? 0.075 : 0.1
  for (let j = 0; j <= Math.round(span / step); j++) {
    const z = from + Math.sign(scale) * step * j
    const major = j % (repeat ? 4 : 10) === 0
    const w = (major ? 0.146 : j % (repeat ? 2 : 5) === 0 ? 0.091 : 0.054) * size
    raw.push([
      [x - 0.165 * size + w / 2, 0.044 * size, z],
      [w, 0.012 * size, (major ? 0.021 : 0.013) * size],
      major ? C.white : 0x99958a
    ])
    if (major)
      lit.push([[x + 0.126 * size, 0.049 * size, z], [0.074 * size, 0.015 * size, 0.031 * size], C.white])
    if (j % (repeat ? 8 : 30) === 0) {
      const label = String(repeat ? j * 12.5 : Math.round(z))
      typeOnPlane(g, label, [x - 0.436 * size, 0.015, z], 0.944 * size, C.white, 0.911, -Math.PI / 2)
    }
  }
  cells(g, raw, 0.884)
  cells(g, lit, 0.753)
  const advance = box(
    g,
    [x + 0.036 * size, 0.057 * size, centre],
    [0.081 * size, 0.014 * size, 1],
    ink(C.amber)
  )
  const thumb = group(g, [x, 0, from])
  thumb.scale.setScalar(repeat ? size : 1.237)
  box(thumb, [0, 0.087, 0], [0.512, 0.074, 0.157], gold, 0.027)
  cyl(thumb, [0, 0.158, 0], 0.189, 0.122, nickel, 40)
  cyl(thumb, [0, 0.207, 0], 0.192, 0.032, black, 40)
  cyl(thumb, [0, 0.236, 0], 0.174, 0.033, gold, 40)
  cyl(thumb, [0, 0.264, 0], 0.147, 0.032, black, 40)
  cyl(thumb, [0, 0.281, 0], 0.099, 0.012, white, 40)
  ring(thumb, [0, 0.289, 0], 0.152, 0.023, C.amber)
  const at = group(thumb, [0, 0.281, 0])
  return (m, value) => {
    const z = from + (value - (repeat ? 0 : 6)) * scale
    thumb.position.z = z
    m.handle = { at, axis: V([0, 0, scale]), value, besidePins: !repeat }
    advance.scale.z = Math.max(0.0001, Math.abs(z - from))
    advance.position.z = (z + from) / 2
  }
}
function cross(g, x, shade) {
  const cap = group(g)
  box(cap, [x / 2, 0.045, 0], [Math.abs(x), 0.014, 0.029], ink(shade, 0.739))
  box(cap, [0, 0.099, 0], [0.027, 0.146, 0.024], ink(shade, 0.87))
  return cap
}

function pins(m) {
  const g = m.root
  const stems = [],
    nodes = []
  const pivot = group(g)
  const brass = paint(0xd7965e, 0.73, 0.227)
  const nickel = paint(0xabacae, 0.77, 0.295)
  const bases = ink(0x181817)
  for (let i = 0; i <= 4; i++) {
    const head = group(g, [-1.323, 0, 0])
    cyl(head, [0, 0.034, 0], 0.134, 0.068, nickel)
    cyl(head, [0, 0.071, 0], 0.129, 0.031, bases)
    ring(head, [0, 0.092, 0], 0.115, 0.018, C.white)
    const shaft = cyl(head, [0, 0.12, 0], 0.052, 1, brass)
    const tip = marker(head, [0, 0, 0], 0.106, C.mint)
    stems.push({ head, shaft, tip })
    nodes.push({ index: i, object: tip })
  }
  const halo = ring(pivot, [0, 0.014, 0], 0.188, 0.044, C.white)
  halo.material.depthWrite = false
  const move = (samples, which) => {
    for (const [i, { range, velocity }] of samples.entries()) {
      const { head, shaft, tip } = stems[i]
      const height = 0.265 * velocity
      head.position.z = range
      shaft.scale.y = Math.max(height, 0.01)
      shaft.position.y = 0.089 + height * 0.5
      tip.position.y = 0.116 + height
      tip.material.color.set(i === which ? C.white : C.mint)
      if (which === i) pivot.position.set(head.position.x, tip.position.y, range)
    }
  }
  return { nodes, move, pivot }
}

export function toLine(distance, delay, mode) {
  const repeat = delay !== null
  const m = repeat
    ? exhibit([-5.049, 1.179, -2.571], [-0.553, 0.485, 0.843])
    : exhibit([-13.739, 8.53, -7.027], [0, 0.572, 7.843])
  terminal(m)
  const g = m.root,
    car = vehicle(g),
    nose = noseDistance(car)
  const setKey = slide(g, repeat)
  const samples = repeat ? null : pins(m)
  const front = cross(g, repeat ? -1.413 : -1.324, C.mint)
  const target = cross(g, repeat ? -1.814 : -1.324, C.amber)
  target.position.set(0, -0.013, 2)
  const bar = group(g, [repeat ? -1.232 : -1.32, 0.038, 0])
  const body = box(bar, [0, 0, 0], [0.087, 0.023, 1], ink(C.mint))
  const lit = marker(bar, [0, 0.043, 0], 0.056, C.mint)
  const edge = group(car, [0, 0.191, -nose])
  const carRoof = [
    [-0.75, 1.43, -0.922],
    [-0.75, 1.55, 1.667]
  ].map((v) => group(car, v))
  m.label(edge, '', C.mint)
  const goal = group(target, [-1.22, 0.067, 0])
  m.label(goal, '计划余量 2 m', C.amber)
  const current = m.labels[0]
  pinRow(m, [0, 1], repeat ? 32 : 23, carRoof)

  let trial,
    chosen,
    finale,
    manual = true
  m.print = (p) => {
    manual = p === null
  }
  function draw(t) {
    const instant = manual ? chosen : trial.sample(trial.duration * clamp(t * 1.324))
    car.position.z = nose + instant.range
    car.travel(instant.covered)
    front.position.z = instant.range
    const stop = repeat ? 2 : trial.sample(0).range
    const endpoint = repeat ? 2 - trial.coast : instant.range
    body.scale.z = Math.max(0.0001, Math.abs(stop - endpoint))
    body.position.z = 0.5 * (stop + endpoint)
    lit.position.z = endpoint
    current.caption = repeat
      ? instant.range < 0
        ? '越线 ' + f(-instant.range) + ' m'
        : '距线 ' + f(instant.range) + ' m'
      : f(instant.seconds) + ' s · ' + f(instant.velocity, 1) + ' m/s'
    current.color = instant.range < 0 ? C.hot : C.mint
    for (const child of front.children) child.material.color.set(current.color)
    if (samples) {
      samples.pivot.visible = manual
      const moving = instant.covered > 0 && instant.velocity > 0.00001
      m.labels[1].at = moving ? body : goal
      m.labels[1].color = moving ? C.mint : C.amber
      m.labels[1].caption = moving ? '已走 ' + f(instant.covered) + ' m' : '计划余量 2 m'
    }
  }
  m.animate(draw)
  function adjust(value, which = repeat ? 0 : 4) {
    const recalc = repeat && which === 1
    const metres = repeat ? 13 : value
    trial = rerun(repeat ? value / 1000 : 0, recalc, metres)
    finale = trial.sample(trial.duration)
    setKey(m, value)
    const list = Array.from({ length: 5 }, (_, i) => trial.sample((trial.duration * i) / 4))
    chosen = repeat ? finale : list[which]
    samples?.move(list, which)
    const color = trial.coast > 2 ? C.hot : repeat ? C.amber : C.mint
    body.material.color.set(color)
    lit.material.color.set(color)
    draw(0.58)
    if (repeat) {
      m.probe = {
        target: which,
        home: 0,
        value,
        count: 2,
        nodes: [],
        choices: ['沿用减速度', '重算减速度'],
        description: '延迟结束后，如何处理减速度'
      }
      m.trace = {
        title: '同样的延迟，两种处理方法',
        head: ['制动条件', '减速度 m/s²', '到停 s', '离线 m'],
        rows: [0, 1].map((k) => {
          const test = rerun(value / 1000, Boolean(k))
          return [k ? '重算' : '沿用', f(test.brake, 3), f(test.duration, 3), f(test.remaining)]
        }),
        selected: which,
        note:
          '前唇到线最初有 13 米，目标余量 2 米。等待期间先匀速走过 ' +
          f(trial.coast) +
          ' 米。沿用原减速度，终点会多出同样的距离。若在响应时重算，剩下 ' +
          f(11 - trial.coast) +
          ' 米用于减速。负数表示车头已经越过停车线。'
      }
      const pressure = ['减速度', f(trial.brake, 3) + ' m/s²']
      const offset = ['终点偏差', f(trial.error) + ' m']
      return report(
        m,
        [recalc ? offset : pressure, recalc ? pressure : offset, ['停车余量', f(trial.remaining) + ' m']],
        recalc ? 'a = 36 / (2 × ' + f(11 - trial.coast) + ') m/s²' : 'Δs = 6 × ' + f(value / 1000, 3) + ' m',
        [
          ['车头', C.mint],
          ['沿用时的偏差', color]
        ]
      )
    }
    m.probe = {
      target: which,
      home: 4,
      value,
      count: 5,
      nodes: samples.nodes,
      choices: ['起点', '计时 ¼', '计时 ½', '计时 ¾', '停车时'],
      description: '查看减速过程中的时刻'
    }
    m.trace = {
      title: '等时记录车头的位置和速度',
      head: ['时间 s', '速度 m/s', '已走 m', '离线 m'],
      rows: list.map((s) => [f(s.seconds, 3), f(s.velocity), f(s.covered, 3), f(s.range, 3)]),
      selected: which,
      note: '把到停时间四等分。立柱高度表示瞬时速度，柱子间距是相邻两次测量之间走过的路程。初速 6 m/s，走到用时一半时，车速减半，已走完减速路程的四分之三。'
    }
    return report(
      m,
      [
        ['减速路程', f(metres - 2, 1) + ' m'],
        ['减速度', f(trial.brake, 3) + ' m/s²'],
        ['到停时长', f(trial.duration) + ' s']
      ],
      'a = v² / (2s) = 36 / ' + f(2 * (metres - 2), 1),
      [
        ['车速', C.mint],
        ['计划终点', C.amber]
      ]
    )
  }
  m.adjust = adjust
  adjust(repeat ? delay : distance, mode)
  const follow = (x, y, z) => () => [x, y, z + car.position.z - nose]
  if (repeat)
    direct(
      m,
      [0, follow(-6.233, 2.647, -5.78), follow(-0.342, 0.95, 1.576)],
      [0.387, follow(-5.169, 1.124, -3.351), follow(-0.338, 0.683, 0.768)],
      [0.566, follow(-4.92, 1.639, -2.017), follow(-0.525, 0.496, 0.546)],
      [0.786, follow(-4.295, 1.339, -0.496), follow(-0.665, 0.431, 0.793)],
      [1, follow(-4.168, 0.804, 0.836), follow(-0.709, 0.415, 0.867)]
    )
  else
    direct(
      m,
      [0, follow(-6.163, 3.503, -3.279), follow(-0.276, 0.699, 1.827)],
      [0.363],
      [0.629, [-13.583, 8.67, -6.74], [0, 0.681, 6.435]],
      [1, [-10.395, 4.987, -2.261], [-0.166, 0.694, 4.436]]
    )
  return m
}
