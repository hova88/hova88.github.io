import { exhibit, direct } from '../engine/stage.js'
import * as T from '../../assets/vendor/three.js'
import {
  C,
  ribbon,
  cloud,
  pipe,
  box,
  marker,
  ring,
  stroke,
  group,
  lines,
  random,
  bar,
  ink,
  paint,
  sphere,
  ease,
  grid,
  shadow,
  cyl
} from '../engine/geometry.js'
import { bell, amplitude } from '../engine/bell.js'
import { sweep } from '../engine/diagram.js'
import { animatePath, track, report, f } from '../engine/illustrate.js'
import { junction } from '../engine/street.js'
import { vehicle } from '../engine/vehicle.js'
import { proposals, gap, branchPath, path3, rank, barrier, barrierSize } from './motion.js'

export const names = ['左转', '直行', '右转']
const colour = [0x7ccce4, 0xffac5a, 0xc2a4f2]
export const waypoint = 11

// Equal isotropic Gaussians have the same density on the perpendicular
// bisector of the means. Projecting onto their connecting axis leaves two
// identical tail integrals. Use Simpson's rule on the standard normal.
export function commonDensity(distance, width) {
  const z = distance / (2 * width)
  if (z >= 8) return 0
  const n = 128
  const density = (x) => Math.exp(-0.5 * x * x) / Math.sqrt(2 * Math.PI)
  let area = density(0) + density(z)
  for (let i = 1; i < n; i++) area += (i % 2 ? 4 : 2) * density((z * i) / n)
  return Math.max(0, 1 - (2 * area * z) / (3 * n))
}
export function clusters(sigma, j = waypoint) {
  const scale = Math.sqrt(1 - sigma ** 2)
  const width = 5 * sigma
  const means = [-1, 0, 1].map((side) => branchPath(side)[j].map((x) => scale * x))
  const distance = gap(means[0], means[1])
  const overlap = commonDensity(distance, width)
  return { means, width, distance, overlap }
}

function lobe(m, i, n) {
  const color = colour[i]
  const layer = bell(m, color)
  const g = group(m.root)
  const axis = stroke(
    g,
    [
      [0, 0.03, 0],
      [0, amplitude + 0.1, 0]
    ],
    color,
    0.241,
    0.143
  )
  axis.renderOrder = 2
  const crown = group(g, [0, amplitude, 0])
  const base = ring(g, [0, 0.04, 0], 1, 0.014, color, 0.795)
  const outer = ring(g, [0, 0.031, 0], 1, 0.006, color, 0.308)
  const halo = ring(g, [0, 0.047, 0], 1, 0.907, color, 0.032)
  const beads = Array.from({ length: n }, () => {
    const point = marker(g, [0, 0, 0], 0.089, C.white)
    const base = ring(g, [0, 0.067, 0], 0.165, 0.046, color, 0.964)
    const lead = stroke(
      g,
      [
        [0, 0, 0],
        [0, 1, 0]
      ],
      C.white,
      0.49
    )
    lead.renderOrder = 3
    return { point, base, lead }
  })
  m.label(crown, names[i], color, [-24, -11])
  const tag = m.labels.at(-1)
  return (mean, width, tracks, center, entry, combined) => {
    tag.hidden = combined && i !== 1
    tag.caption = combined ? (entry < 6 ? '三支重合' : '三支接近') : names[i]
    tag.offset[0] = combined ? -39 : -24
    const [x, z] = mean
    layer(x, z - center, width)
    g.position.set(x, 0, z - center)
    for (const [i, o] of [base, outer, halo].entries()) o.scale.setScalar(width * (i === 1 ? 2 : 1))
    for (const [j, item] of tracks.entries()) {
      const [px, pz] = item.noisy[entry]
      const height = amplitude * Math.exp(-0.5 * (gap([px, pz], mean) / width) ** 2)
      const { point, base, lead } = beads[j]
      point.position.set(px - x, height, pz - z)
      base.position.set(px - x, 0.039, pz - z)
      lead.position.set(px - x, 0, pz - z)
      lead.scale.y = height
    }
  }
}

// Keep all 18 possible samples and their ground projections in frame.
// In camera coordinates each point satisfies (projected extent / half-angle
// + depth) * scale <= distance. Scale the whole group about the fixed focus.
function sampleFit(m, tracks, j, center) {
  const focus = new T.Vector3(...m.focus)
  const offset = new T.Vector3(...m.eye).sub(focus)
  const distance = offset.length()
  const near = offset.normalize()
  const right = new T.Vector3(0, 1, 0).cross(near).normalize()
  const above = near.clone().cross(right)
  const spread = Math.tan((m.angle * Math.PI) / 360)
  const d = new T.Vector3()
  let zoom = Math.min(1.073, 11.4 / (6.02 + Math.abs(branchPath(1)[j][0])))
  for (const { noisy } of tracks) {
    const [x, z] = noisy[j]
    for (const h of [0, amplitude]) {
      d.set(x, h, z - center).sub(focus)
      const edge = Math.max(Math.abs(d.dot(right)) / 1.16, Math.abs(d.dot(above)) / 0.74) / spread
      const reach = d.dot(near) + edge
      if (reach > 0) zoom = Math.min(zoom, distance / reach)
    }
  }
  m.root.scale.setScalar(zoom)
  m.root.position.copy(focus).multiplyScalar(1 - zoom)
}
export function clouds(n, sigma, entry = waypoint) {
  const m = exhibit([5.28, 10.241, 20.668], [0, 2.467, 0])
  m.angle = 36.438
  direct(
    m,
    [0, [6.177, 6.498, 15.819], [0, 2.867, -0.167]],
    [0.359, [-2.52, 11.397, 20.745]],
    [0.569, [-5.22, 15.265, 20.733]],
    [0.793],
    [1, [7.596, 8.491, 17.411]]
  )
  sweep(m.root, [0, -0.632, 0], 20, 0.244)
  const rules = []
  for (let i = -20; i <= 20; i++) {
    const z = Math.sqrt(20.5 ** 2 - i ** 2)
    rules.push(
      [
        [i, 0, -z],
        [i, 0, z]
      ],
      [
        [-z, 0, i],
        [z, 0, i]
      ]
    )
  }
  lines(m.root, rules, 0xb3b4b6, 0.067)
  for (const r of [4, 8, 12, 16]) ring(m.root, [0, 0.015, 0], r, 0.019, C.gray, 0.434)
  const draw = [0, 1, 2].map((i) => lobe(m, i, n))
  m.adjust = (sigma, target = waypoint) => {
    const tracks = proposals(n, sigma, random(111))
    const { means, width, distance, overlap } = clusters(sigma, target)
    m.probe = { target, value: sigma, home: waypoint }
    const center = means.reduce((s, p) => s + p[1] / 3, 0)
    sampleFit(m, tracks, target, center)
    for (const [i, p] of means.entries())
      draw[i](
        p,
        width,
        tracks.filter((t) => t.side === i - 1),
        center,
        target,
        distance < 1.12
      )
    m.trace = {
      title: '第 ' + target + ' 个未来点的横向和前向位置',
      head: ['分支', '均值 / m', '样本 / m'],
      rows: tracks.map((t) => {
        const pair = ([x, z]) => f(x) + ', ' + f(-z)
        return [names[t.side + 1] + ' ' + (t.i + 1), pair(means[t.side + 1]), pair(t.noisy[target])]
      }),
      note:
        '表中先横向、后前向，单位为米。白球表示本次抽样。曲面高度按各自峰值归一，外缘淡出。圆环标出一倍标准差。左转与直行的峰间距 d = ' +
        f(distance, 3) +
        ' m，单轴标准差 s = ' +
        f(width, 3) +
        ' m。两者共有的概率质量为 2Φ(−d / (2s))，Φ 是标准正态分布函数。'
    }
    report(
      m,
      [
        ['峰间距', f(distance) + ' m'],
        ['单轴标准差', f(width) + ' m'],
        ['重叠率', overlap < 0.0001 ? '＜0.01%' : f(100 * overlap, 2) + '%']
      ],
      'xₜ = √(1−σ²) a + 5σ ε',
      [
        ['左转', colour[0]],
        ['直行', colour[1]],
        ['右转', colour[2]]
      ]
    )
  }
  m.adjust(sigma, entry)
  return m
}
// In this exhibit the generative step, not physical altitude, is vertical.
// The x,z position of each bead comes directly from its 16-point state.
const levels = ['带噪', '第一步', '第二步']
export function chain(track, sigma) {
  return [track.noisy, track.mid, track.final].map((points, i) => {
    const width = sigma * [1, 0.38, 0][i]
    const error = points.map((p, j) => gap(p, track.final[j]))
    return { width, points, error, rms: Math.sqrt(error.reduce((s, d) => s + d * d, 0) / 16) }
  })
}

function necklace(m, state, i, nodes) {
  const y = 10.322 - i * 4.753
  const path = state.points.map(([x, z]) => [x, y, z])
  const g = m.root
  const shell = paint(0x92aaad, 0.713, 0.212)
  const gold = paint(0xf5b16e, 0.659, 0.13)
  const thin = ink(C.ice, 0.855)
  const metal = paint(0x737674, 0.938, 0.192)
  const jewels = []
  const links = []
  const circles = []
  const current = group(g)
  const pin = marker(current, [0, 0, 0], 0.159, C.white)
  const circle = ring(current, [0, 0, 0], 0.601, 0.057, C.amber, 0.969)
  for (let k = 1; k <= 16; k++) {
    const p = path[k]
    const object = sphere(g, p, 0.268, shell)
    nodes.push({ object, index: k })
    jewels.push(object)
    const band = ring(g, p, 0.283, 0.058, C.ice, 0.9)
    circles.push(band)
    for (const a of [band, object]) a.renderOrder = 2
    const line = bar(g, path[k - 1], p, 0.057, thin)
    links.push(line)
    if (i === 2) shadow(g, [p[0], 0.044, p[2]], 1.472, 1.472, 0.814)
  }
  const hub = group(g, path[0])
  cyl(hub, [0, 0, 0], 0.361, 0.151, metal, 48)
  ring(hub, [0, 0.076, 0], 0.32, 0.062, C.white)
  const label = levels[i] + '  ·  ' + f(state.width, 3)
  m.label(hub, label, C.ice, [-106, -13])
  const tag = m.labels.at(-1)
  function update(live, j) {
    const bright = live === i
    tag.color = bright ? C.amber : C.gray
    for (const [k, b] of jewels.entries()) {
      const isSelected = k + 1 === j
      b.scale.setScalar(isSelected ? 1.381 : bright ? 1.086 : 0.787)
      b.material = isSelected ? gold : shell
      circles[k].visible = !isSelected && bright
      links[k].scale.x = links[k].scale.z = bright ? 1 : 0.624
      links[k].material = bright ? thin : metal
    }
    pin.visible = bright
    pin.position.y = 0.386
    circle.material.opacity = bright ? 0.98 : 0.55
    current.position.set(...path[j])
  }
  return { path, update }
}

export function reverse(track, sigma, live, entry = waypoint) {
  const m = exhibit([16.923, 12.611, -30.826], [-4.39, 5.316, -8.892]),
    g = m.root
  m.angle = 36.123
  direct(
    m,
    [0, [14.162, 19.723, -28.759], [-4.817, 7.214, -8.616]],
    [0.293, [16.11, 13.464, -27.81], [-4.654, 6.363, -8.495]],
    [0.587],
    [1, [19.91, 16.866, -27.259], [-4.93, 4.475, -8.494]]
  )
  sweep(g, [-5.04, -0.437, -8.1], 24, 0.263)
  grid(g, [-6, 0.011, -8], 30, 1, C.gray, 0.23)
  const nodes = []
  const states = chain(track, sigma)
  const tiers = states.map((state, i) => necklace(m, state, i, nodes))
  const base = paint(0x898581, 0.878, 0.284)
  cyl(g, [0, 5.225, 0], 0.076, 10.453, base, 30)
  cyl(g, [0, 0.175, 0], 0.573, 0.341, base, 52)
  shadow(g, [0, 0.018, 0], 2.43, 2.43, 0.814)
  const gold = ink(C.amber, 0.992)
  const active = []
  const pulses = []
  for (let i = 0; i < 2; i++) {
    const a = tiers[i].path,
      b = tiers[i + 1].path
    lines(
      g,
      a.slice(1).map((p, k) => [p, b[k + 1]]),
      0xc9c3b6,
      0.296
    )
    const link = cyl(g, [0, 0, 0], 0.042, 1, gold)
    active.push(link)
    for (let j = 1; j <= 16; j++) {
      const dot = marker(g, a[j], 0.135, C.white)
      const from = new T.Vector3(...a[j]),
        to = new T.Vector3(...b[j])
      pulses.push((u, step) => {
        const on = step === i + 1 && u > 0 && u < 1
        dot.visible = on
        if (on) {
          dot.position.copy(from).lerp(to, ease(u))
          dot.scale.setScalar(ease(u * 9) * ease((1 - u) * 9))
        }
      })
    }
  }
  m.animate((t) => {
    for (const pulse of pulses) pulse(t / 0.559, m.probe.value)
  })
  m.adjust = (step, target = waypoint) => {
    m.probe = { target, value: step, home: waypoint, nodes }
    for (const tier of tiers) tier.update(step, target)
    for (const [i, edge] of active.entries()) {
      const a = new T.Vector3(...tiers[i].path[target]),
        b = new T.Vector3(...tiers[i + 1].path[target])
      edge.position.copy(a).lerp(b, 0.5)
      edge.scale.y = a.distanceTo(b)
      edge.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), b.sub(a).normalize())
    }
    const state = states[step]
    const selected = state.points[target]
    const end = track.final[target]
    const alpha = Math.sqrt(1 - sigma * sigma)
    const eps = (track.noisy[target][0] - alpha * end[0]) / (5 * sigma)
    m.trace = {
      title: '左转第 1 条轨迹 · 追踪第 ' + target + ' 点',
      head: ['点', '带噪', '第一步', '第二步'],
      rows: track.final
        .slice(1)
        .map((_, k) => [String(k + 1), ...states.map((s) => f(s.points[k + 1][0], 3))]),
      selected: target - 1,
      note:
        '表中是横向坐标，向右为正，单位为米。当前点的横向标准化噪声 ε̂ = ' +
        f(eps, 4) +
        '。将同一个 ε̂ 和最终横坐标 ' +
        f(end[0], 3) +
        ' 代入公式，取 σₛ = ' +
        f(state.width, 4) +
        '，得到 ' +
        f(selected[0], 3) +
        ' 米。偏差使用平面上的两个坐标计算。'
    }
    report(
      m,
      [
        ['噪声系数', f(state.width, 4)],
        ['全程均方根偏差', f(state.rms, 3) + ' m'],
        ['距目标', f(state.error[target], 3) + ' m']
      ],
      'xₛ = √(1−σₛ²) x̂₀ + 5σₛ ε̂',
      [
        ['当前轨迹', C.ice],
        ['同一路点', C.amber]
      ]
    )
  }
  m.adjust(live, entry)
  return m
}
function intersection(eye, focus, angle) {
  const m = exhibit(eye, focus)
  m.angle = angle
  junction(m.root, { signals: true })
  vehicle(m.root, [0, 0, 0])
  return m
}

// The lanes are vertically separated exclusively by sample number, so
// viewed from above the pearls are at their true x,z positions.
function prior(data, n) {
  const m = intersection([-2.173, 11.188, 17.827], [-0.212, 1.223, -8.241], 36.24)
  direct(
    m,
    [0, [-1.661, 3.678, 10.772], [0.079, 1.372, -6.31]],
    [0.39, [-3.622, 6.172, 11.142], [0.03, 1.279, -9.427]],
    [0.682],
    [1, [1.936, 22.776, 14.913], [0, 1.009, -9.247]]
  )
  const g = m.root
  for (const t of data) {
    const h = 0.672 + 0.688 * t.i
    const c = colour[t.side + 1]
    const p = t.final.map(([x, z], j) => [x, 0.12 + h * ease((j - 0.45) / 10.5), z])
    const end = p.at(-1)
    const anchors = path3(t.anchor, 0.092)
    if (t.i === 0) {
      const path = t.side === 0 ? anchors : anchors.slice(5)
      ribbon(g, path, 0.292, c, 0.115)
      stroke(g, path, C.white, 0.93, 0.214)
      cloud(g, path.slice(1), C.white, 0.257)
    }
    if (t.i === n - 1) {
      const supports = p.slice(7).map(([x, y, z]) => [
        [x, 0.062, z],
        [x, y, z]
      ])
      lines(g, supports, c, 0.366)
      m.label(end, names[t.side + 1], c, [[9, -19, -55][t.side + 1], -13])
    }
    pipe(g, p, 0.032, ink(c, 0.897), 90, 8)
    cloud(g, p.slice(1), c, 0.452, 0.982)
    marker(g, end, 0.133, c)
    animatePath(m, p, C.white, 0.118, 1)
  }
  m.trace = {
    title: '各支的最后一个采样点',
    head: ['候选', '参考 / m', '候选 / m', '偏差 / m'],
    rows: data.map((t) => {
      const a = t.anchor.at(-1),
        b = t.final.at(-1)
      const pair = ([x, z]) => f(x) + ', ' + f(-z)
      return [names[t.side + 1] + ' ' + (t.i + 1), pair(a), pair(b), f(gap(a, b), 3)]
    }),
    note: '坐标先横向、后前向。路面白点是几何参考轨迹，彩色点是平滑候选。竖直方向只分隔样本。固定随机种子，增加样本数会保留此前所有路径。'
  }
  return report(
    m,
    [
      ['先验', '3 种'],
      ['候选数', data.length],
      ['未来采样', data.length * 16 + ' 点']
    ],
    'N = 3 × ' + n,
    [['参考', C.white], ...names.map((name, i) => [name, colour[i]])]
  )
}
export function diffusiondrive(step, v, { target, blocked = true } = {}) {
  if (step === 1) return clouds(v[0], v[1], target)
  const data = proposals(v[0], v[1], random(111))
  if (step === 0) return prior(data, v[0])
  if (step === 2) return reverse(data[0], v[1], v[2], target)
  return ranking(data, v[3], blocked)
}
// The point obstacle in the score and the exact outline use a common origin.
// A pair of amber lamps keeps the barricade visible over the road markings.
function works(g) {
  const [x, z] = barrier
  const [w, d] = barrierSize
  const parent = group(g, [x, 0, z])
  const concrete = paint(0xa39079, 0.062, 0.717)
  const black = paint(0x282625, 0.338, 0.529)
  const tape = ink(0xffb355)
  const enamel = paint(0xd8ccb9, 0.478, 0.376)
  const lamp = ink(C.amber)
  for (const s of [-1, 1]) {
    const center = (w * s) / 4
    const k = group(parent, [center, 0, 0])
    const base = box(k, [0, 0.139, 0], [w / 2, 0.271, d], concrete, 0.053)
    base.castShadow = true
    const top = box(k, [0, 0.659, 0], [w / 2 - 0.028, 0.823, d * 0.542], concrete, 0.047)
    top.castShadow = true
    for (const j of [-1, 1]) {
      const footing = box(k, [0, 0.329, j * 0.238], [w / 2 - 0.048, 0.254, 0.332], concrete, 0.053)
      footing.rotation.x = 0.605 * j
    }
    for (const j of [-1, 1]) {
      box(k, [0, 0.79, j * 0.243], [1.366, 0.317, 0.013], tape)
      for (let i = -2; i <= 2; i++) {
        const stripe = box(k, [i * 0.257, 0.79, j * 0.253], [0.124, 0.303, 0.011], black)
        stripe.rotation.z = 0.401 * s
      }
    }
    const a = group(k, [0.423 * s, 1.073, 0])
    cyl(a, [0, 0.198, 0], 0.044, 0.411, enamel)
    cyl(a, [0, 0.389, 0], 0.122, 0.077, black)
    cyl(a, [0, 0.53, 0], 0.105, 0.249, lamp)
    cyl(a, [0, 0.674, 0], 0.112, 0.048, black)
    ring(a, [0, 0.527, 0], 0.237, 0.019, C.amber, 0.851)
  }
  ring(parent, [0, 0.057, 0], 2.207, 0.026, C.amber, 0.814)
  ring(parent, [0, 0.05, 0], 2.207, 2.206, C.amber, 0.084)
}

function ranking(data, command, blocked) {
  const m = intersection([6.375, 30.715, 14.147], [0.034, 0.766, -10.957], 38.76)
  const g = m.root
  const sorted = rank(data, command - 1, blocked)
  const [winner] = sorted
  const requested = sorted.find((t) => t.side === command - 1)
  const detour = winner !== requested
  const c = winner.contact ? C.hot : C.mint
  m.barrier = {
    command,
    blocked,
    description: winner.contact
      ? '分数最高的轨迹碰到了路障。橙点标出第一次相交的位置。评分只按距离扣分，无法排除这条路线。'
      : blocked
        ? null
        : '少了路障，评分就只看方向和弯折。切回直行，再放回路障，留意同一批轨迹的排名。'
  }
  if (blocked) works(g)
  for (const item of sorted.slice().reverse()) {
    const path = path3(item.final, item === winner ? 0.219 : 0.119)
    if (item === winner) {
      track(m, path, c, 0.239, false)
      cloud(g, path.slice(1), C.white, 0.424)
      animatePath(m, path, c, 0.144, 1)
      ring(g, path.at(-1), 0.479, 0.04, c, 0.907)
      m.label(path.at(-1), names[winner.side + 1] + '  ·  ' + f(winner.score, 3), c, [-37, -13])
    } else if (item === requested) {
      // Show how the best route matching the command lost the vote.
      // The gaps from the sixth sample onward keep this line distinct.
      const points = path3(item.final, 0.177)
      for (let k = 6; k < points.length; k++) {
        const end = points[k]
        const begin = end.map((v, j) => v + 0.59 * (points[k - 1][j] - v))
        bar(g, begin, end, 0.061, ink(C.white))
      }
      const end = points.at(-1)
      ring(g, end, 0.435, 0.062, C.white, 0.934)
      m.label(end, names[command] + '  ·  ' + f(item.score, 3), C.white, [15, -8])
    } else stroke(g, path, C.ice, 0.47)
  }
  if (winner.contact) {
    const [x, z] = winner.contact
    ring(g, [x, 0.183, z], 0.762, 0.042, C.hot)
    const at = [x, 0.32, z + 0.032],
      pin = [x - 2.988, 0.416, z + 0.28]
    stroke(g, [at, pin], C.hot, 0.976)
    marker(g, at, 0.158, C.hot)
    marker(g, pin, 0.073, C.hot)
    m.label(pin, '轨迹与路障相交', C.hot, [-123, 11])
  } else if (blocked) m.label([barrier[0], 1.913, barrier[1]], '路障', C.amber, [-21, -10])
  direct(
    m,
    [0, [1.732, 35.96, 9.794], [0, 0.964, -11.673]],
    [0.443],
    [0.671, [6.316, 18.324, 9.438], [0.022, 0.813, -12.842]],
    [1, [-2.253, 8.851, -6.916], [0.328, 0.531, -18.941]]
  )
  const leader = names[winner.side + 1] + ' ' + (winner.i + 1)
  m.trace = {
    title: (blocked ? '有路障' : '无路障') + ' · ' + leader + ' 得分最高',
    head: ['候选', '距中心 / m', '有路障', '无路障'],
    rows: sorted.map((t) => [
      names[t.side + 1] + ' ' + (t.i + 1),
      f(t.clearance, 3),
      f(t.workScore, 3),
      f(t.clearScore, 3)
    ]),
    selected: 0,
    note:
      (winner.contact
        ? '最高分轨迹在路障前沿与它相交，交点在车前 ' +
          f(-winner.contact[1], 3) +
          ' 米、横向 ' +
          f(winner.contact[0], 3) +
          ' 米。'
        : '') +
      '从 10 分起，方向不符扣 3 分，弯折项扣 0.08 × 坐标二阶差分模长之和。有路障时再扣 4 exp(−d²/3)，d 为最近采样点到路障中心的距离，单位为米。另用轨迹线段逐一检查与路障矩形的相交情况，不参与评分，也未计算车身宽度。'
  }
  return report(
    m,
    [
      ['导航', names[command]],
      ['最高分', f(winner.score, 3)],
      ['入选', names[winner.side + 1] + (winner.contact ? ' · 相交' : '')]
    ],
    'S = 10 − 方向惩罚 − 弯折项' + (blocked ? ' − 邻近惩罚' : ''),
    [
      [winner.contact ? '相交' : '入选', c],
      detour ? ['导航', C.white] : ['备选', C.ice],
      ...(blocked ? [['路障', C.amber]] : [])
    ]
  )
}
