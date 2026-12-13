import * as T from '../../assets/vendor/three.js'
import {
  C,
  V,
  release,
  ink,
  marker,
  pipe,
  ring,
  stroke,
  ease,
  cloud,
  box,
  arrow,
  group,
  paint,
  cyl,
  lines,
  bar,
  shadow,
  sphere,
  lerp,
  surface,
  tau
} from '../engine/geometry.js'
import { f, report, track } from '../engine/illustrate.js'
import { direct, exhibit } from '../engine/stage.js'
import { causeway } from '../engine/causeway.js'
import { mineral } from '../engine/paving.js'
import { vehicle } from '../engine/vehicle.js'
import { sweep, typeOnPlane } from '../engine/diagram.js'
import { gap, rad, path2, radius, roadPoint, angle, sagitta } from './motion.js'
const spot = ([x, z], h = 0.14) => [x, h, z]

const arc = (r = 0, n = 90, h = 0.05) => path2(n, (u) => spot(roadPoint(u * angle, r), h))
function curvedRoad(eye = [21.23, 21.36, 8.74], target = [2.688, 1.749, -9.461]) {
  const m = exhibit(eye, target)
  causeway(m, arc(0, 120, 0), { half: 1.85 })
  return m
}
// Orthogonal detail of a *one metre* circular patch. The local abscissa
// follows the chord. The ordinate points outward from the bend, so that
// both curves below can be mapped exactly back to the road plane.
export function windowOnBend(n) {
  const j = Math.floor(n / 4)
  const theta = (angle * (j + 0.5)) / n
  const e = sagitta(n)
  const diameter = 1
  const limit = Math.sqrt(diameter * diameter - e * e) * 0.5
  const rise = (x) => Math.sqrt(radius * radius - x * x) - radius + e / 2
  const aperture = diameter / 2
  const centerDistance = radius - e / 2
  const rimY = (radius ** 2 - centerDistance ** 2 - aperture ** 2) / (2 * centerDistance)
  const arcLimit = Math.sqrt(aperture ** 2 - rimY ** 2)
  function bounds(x) {
    const rim = Math.sqrt(Math.max(0, aperture ** 2 - x * x))
    const lower = Math.max(-rim, -e / 2)
    return [lower, Math.max(lower, Math.min(rise(x), rim))]
  }
  const axis = [Math.sin(theta), -Math.cos(theta)]
  const outward = [-Math.cos(theta), -Math.sin(theta)]
  const center = roadPoint(theta, -e / 2)
  const toRoad = (x, y) => center.map((v, k) => v + x * axis[k] + y * outward[k])
  return { j, theta, center, axis, outward, e, limit, arcLimit, rise, toRoad, bounds }
}
function loupe(m, n) {
  const { center, axis, outward, e, limit, arcLimit, rise, bounds } = windowOnBend(n)
  const origin = V(spot(center, 0.239))
  const aside = V(spot(outward, 0))
  const along = V(spot(axis, 0))
  const up = new T.Vector3(0, 1, 0)
  const tilt = 0.708
  const forward = up.clone().multiplyScalar(Math.cos(tilt)).addScaledVector(aside, -Math.sin(tilt))
  const down = aside.clone().multiplyScalar(-Math.cos(tilt)).addScaledVector(up, -Math.sin(tilt))
  const destination = origin.clone().addScaledVector(aside, 5.113).addScaledVector(up, 3.657)
  const arm = group(m.root, origin)
  const range = destination.clone().sub(origin)
  const beam = bar(arm, [0, 0, 0], range, 0.014, ink(C.white, 0.679))
  const index = ring(m.root, origin, 0.502, 0.043, C.white, 0.935)
  const disc = group(arm)
  disc.quaternion.setFromRotationMatrix(new T.Matrix4().makeBasis(along, forward, down))
  const factor = 6.581
  const r = factor * 0.5
  const black = paint(0x141616, 0.52, 0.284)
  const steel = paint(0x7f7f79, 0.902, 0.214)
  cyl(disc, [0, -0.092, 0], r + 0.119, 0.15, steel, 144, r + 0.063).name = 'loupe-rim'
  cyl(disc, [0, -0.032, 0], r + 0.026, 0.075, black, 144)
  ring(disc, [0, 0.013, 0], r + 0.016, 0.039, C.white, 0.784)
  ring(disc, [0, 0.015, 0], r - 0.236, 0.009, C.gray, 0.395)
  const major = [],
    minor = []
  for (let i = 0; i < 120; i++) {
    const theta = (tau * i) / 120
    const point = (d) => [d * Math.sin(theta), 0.024, d * Math.cos(theta)]
    const big = i % 10 === 0
    ;(big ? major : minor).push([point(r - 0.031), point(r - (big ? 0.211 : 0.116))])
  }
  lines(disc, major, C.white, 0.952)
  lines(disc, minor, C.white, 0.412)
  const chord = (x) => [x * factor, 0.053, e * factor * 0.5]
  const circle = (x) => [x * factor, 0.054, -factor * rise(x)]
  const a = chord(-limit)
  const b = chord(limit)
  bar(disc, a, b, Math.min(0.026, 2.83 * e), ink(C.amber))
  const curve = path2(82, (u) => circle((u * 2 - 1) * arcLimit))
  pipe(disc, curve, Math.min(0.022, 2.85 * e), ink(C.ice), 100)
  surface(
    disc,
    184,
    1,
    (u, v) => {
      const x = 0.5 * Math.sin(Math.PI * (u - 0.5))
      return [x * factor, 0.027, -factor * bounds(x)[v]]
    },
    ink(C.amber, 0.117)
  )
  const p = chord(0)
  const q = circle(0)
  stroke(
    disc,
    [
      [0, 0.031, r - 0.146],
      [0, 0.031, -r + 0.146]
    ],
    C.gray,
    0.71,
    0.09
  )
  bar(disc, p, q, 0.026, ink(C.white))
  for (const point of [p, q]) marker(disc, point, Math.min(0.085, 1.44 * e), C.white)
  const peg = group(disc, [0, 0.022, -r])
  m.label(peg, f(e * 100) + ' cm', C.white, [-33, -12])
  const tag = m.labels.at(-1)
  m.animate((t) => {
    const s = ease((t - 0.231) / 0.073)
    arm.visible = s > 0
    index.visible = s > 0
    disc.position.copy(range).multiplyScalar(s)
    beam.position.copy(range).multiplyScalar(0.5 * s)
    beam.scale.y = s < 0.001 ? 0.001 : s
    disc.scale.setScalar(0.124 + 0.876 * s)
    tag.hidden = s < 0.921
  })
}

function vectorize(n) {
  const m = curvedRoad(),
    g = m.root
  const car = vehicle(g)
  // Brake gently through the bend. Clear the sampled patch before the magnifier opens.
  const angleAt = (t) => angle * (0.051 + 0.864 * t * (1.64 - 0.64 * t))
  const follow = (x, y, z) => (t) => {
    const a = angleAt(t)
    const p = roadPoint(a)
    return [p[0] + x * Math.cos(a) - z * Math.sin(a), y, p[1] + x * Math.sin(a) + z * Math.cos(a)]
  }
  direct(
    m,
    [0, follow(5.337, 3.952, 8.414), follow(0, 0.834, -0.531)],
    [0.109, follow(6.334, 4.814, 8.41), follow(0, 0.826, -0.74)],
    [0.315],
    [1, [15.769, 23.793, 8.01], [3.773, 0.817, -10.45]]
  )
  // Retain the bridge, car, reflections and all camera state while
  // changing the polyline. Only the graduation and the loupe are rebuilt.
  track(m, arc(0, 96, 0.17), C.ice, 0.094)
  let measure
  m.animate((t) => {
    measure.draw(t)
    const theta = angleAt(t)
    car.position.set(...spot(roadPoint(theta), 0.02))
    car.rotation.y = -theta
    car.travel(theta * radius, 1 / radius)
  })
  m.adjust = (count) => {
    if (measure) {
      g.remove(measure.root)
      release(measure.root)
    }
    measure = exhibit(m.eye, m.focus)
    g.add(measure.root)
    m.labels = measure.labels
    const arcLine = arc(0, count, 0.17)
    stroke(measure.root, arcLine, C.amber)
    for (let j = 0; j < count; j++) {
      const a = V(arcLine[j]),
        b = V(arcLine[j + 1])
      arrow(measure.root, a, b, C.amber, Math.min(0.054, 3.4 / count))
    }
    cloud(measure.root, arcLine, C.white, 0.19)
    loupe(measure, count)
    measure.label(arcLine.at(-1), count + ' 段折线', C.amber)
    const segments = [...new Set([2, 4, 8, 16, 32, count])].sort((a, b) => a - b)
    m.trace = {
      title: '把同一段弯道切得更细',
      head: ['段数', '转角 / 段', '弦长 / m', '偏差 / cm'],
      rows: segments.map((k) => [
        k,
        f(60 / k, 2) + '°',
        f(2 * radius * Math.sin(angle / (2 * k)), 3),
        f(sagitta(k) * 100, 2)
      ]),
      selected: segments.indexOf(count),
      note: '白圈直径一米。放大镜按相同比例画出弦和圆弧，中央白线是二者的最大距离。对于较小的转角，段数翻倍，最大偏差约变为原来的四分之一。'
    }
    return report(
      m,
      [
        ['曲率半径', '24 m'],
        ['每段转角', f(60 / count, 1) + '°'],
        ['最大误差', f(sagitta(count) * 100, 2) + ' cm']
      ],
      'e = R (1 − cos(30° / n))',
      [
        ['连续参考线', C.ice],
        ['折线向量', C.amber]
      ]
    )
  }
  m.adjust(n)
  return m
}

// One transverse section, expressed in the same road frame as the first
// shot. The centre of this smaller arc is our local origin.
const extent = 0.15
const half = 1.85
const threshold = 1
const roadSample = (u, r, h) => spot(roadPoint((2 * u - 1) * extent, r), h)
export function margin(offset) {
  const d = +gap(roadPoint(0, offset), roadPoint(0, half)).toFixed(9)
  return { d, loss: Math.max(0, threshold - d) }
}

function arcSection(g) {
  sweep(g, [0, -0.717, 0], 8.42, 0.35)
  const bezel = paint(0x878788, 0.873, 0.242, { side: T.DoubleSide })
  const black = paint(0x191a1b, 0.548, 0.416, { side: T.DoubleSide })
  const brass = paint(0x977758, 0.878, 0.267, { side: T.DoubleSide })
  const strip = (a, y, b, h, mat) =>
    surface(g, 92, 1, (u, v) => roadSample(u, lerp(a, b, v), lerp(y, h, v)), mat)
  const tarmac = mineral('road', 0x272827, 'bridge')
  tarmac.side = T.DoubleSide
  const lane = strip(-half, 0, half, 0, tarmac)
  const uv = lane.geometry.attributes.uv
  for (let i = 0; i < uv.count; i++) uv.setY(i, (uv.getY(i) - 0.5) * 2 * half)
  const fixtures = []
  for (const side of [-1, 1]) {
    strip(half * side, 0, 1.914 * side, -0.044, bezel)
    strip(1.914 * side, -0.044, 1.914 * side, -0.243, black)
    strip(1.914 * side, -0.243, 1.92 * side, -0.263, brass)
    strip(1.92 * side, -0.263, 1.914 * side, -0.288, brass)
    strip(1.914 * side, -0.288, 1.914 * side, -0.384, bezel)
    strip(1.914 * side, -0.384, 1.81 * side, -0.457, black)
    strip(side * half, 0.006, side * (half - 0.025), 0.006, ink(C.ice, 0.84))
  }
  for (const u of [0, 1]) {
    surface(g, 1, 1, (v, w) => roadSample(u, (v - 0.5) * 3.824, -0.449 * w), bezel)
    surface(g, 1, 1, (v, w) => roadSample(u, (v - 0.5) * 3.828, -0.243 - 0.045 * w), brass)
    const a = roadSample(u, 0.52, -0.52)
    shadow(g, [a[0], -0.648, a[2]], 6.58, 1.66, 0.937)
  }
  shadow(g, [0, -0.659, 0], 6.14, 12.248, 0.794)
  for (let i = -15; i <= 15; i++) {
    const pt = (r) => roadSample(0.5 + i / 32, r, 0.008)
    fixtures.push(
      [pt(-1.84), pt(i % 5 === 0 ? -1.621 : -1.739)],
      [pt(1.849), pt(i % 5 === 0 ? 1.621 : 1.739)]
    )
    if (i % 5 === 0) {
      const button = roadSample(0.5 + i / 32, -1.755, 0.023)
      cyl(g, button, 0.048, 0.036, bezel, 24, 0.064)
      ring(g, [button[0], 0.043, button[2]], 0.033, 0.011, C.white, 0.734)
    }
  }
  lines(g, fixtures, C.gray, 0.77)
  stroke(
    g,
    path2(96, (u) => roadSample(u, 0, 0.018)),
    C.white,
    0.816,
    0.264
  )
  const low = half - threshold
  // Continuous hinge ramp. The vertical coordinate increases by one metre
  // for every metre inside the last metre of clearance.
  strip(low, 0.014, half, 0.014, ink(C.amber, 0.147))
  const glass = paint(0xecad63, 0.599, 0.179, {
    side: T.DoubleSide,
    transparent: true,
    opacity: 0.378,
    emissive: 0x61370d,
    depthWrite: false
  })
  glass.forceSinglePass = true
  strip(low, 0.014, half, 1.014, glass)
  strip(half, 0.014, half, 1.014, ink(C.amber, 0.061))
  const sections = []
  const iso = []
  for (let i = 0; i <= 48; i++)
    sections.push([roadSample(i / 48, low, 0.014), roadSample(i / 48, half, 1.014)])
  lines(g, sections, C.amber, 0.268)
  for (let j = 0; j <= 10; j++) {
    const d = j / 10
    const arc = path2(64, (u) => roadSample(u, low + d, 0.014 + d))
    if (j === 10 || !j) pipe(g, arc, 0.011, ink(C.amber, 0.864), 94)
    else iso.push(...arc.slice(1).map((p, i) => [arc[i], p]))
  }
  lines(g, iso, C.amber, 0.359)
  for (const u of [0, 1]) {
    const post = roadSample(u, half, 0.5)
    cyl(g, post, 0.023, 1.03, bezel)
    const endpoint = roadSample(u, half, 1.027)
    marker(g, endpoint, 0.046, C.amber)
  }
}
function boundary(offset) {
  const m = exhibit([6.696, 6.578, 6.886], [-0.174, 0.405, -0.029])
  m.angle = 35.712
  const g = m.root
  arcSection(g)
  const h = 1.486
  const rail = paint(0x9e9b8f, 0.929, 0.203)
  const enamel = paint(0xc58c56, 0.582, 0.154)
  const grip = group(g)
  sphere(grip, [0, 0, 0], 0.114, enamel)
  ring(grip, [0, 0, 0], 0.207, 0.028, C.amber)
  marker(grip, [0, 0.113, 0], 0.045, C.white)
  const datum = group(g)
  const core = marker(datum, [0, 0, 0], 0.08, C.mint)
  ring(datum, [0, 0, 0], 0.178, 0.022, C.white)
  const tie = cyl(g, [0, 0, 0], 0.009, 1, rail)
  const post = cyl(g, [0, 0, 0], 0.038, 1, ink(0xffab56))
  bar(g, [-half, h, 0], [0.15, h, 0], 0.021, rail, 20)
  const bright = cyl(g, [0, h, 0], 0.034, 1, ink(C.amber))
  bright.rotation.z = Math.PI / 2
  const ticks = []
  for (let i = 0; i <= 37; i++) {
    const x = -half + i * 0.05
    ticks.push([
      [x, h + 0.012, -0.04],
      [x, h + 0.012, i % 5 === 0 ? -0.171 : -0.102]
    ])
  }
  lines(g, ticks, C.white, 0.787)
  for (const x of [-half, 0]) {
    cyl(g, [x, h / 2, 0], 0.013, h, rail)
    cyl(g, [x, h, 0], 0.044, 0.166, rail)
    ring(g, [x, 0.025, 0], 0.124, 0.018, C.white)
  }
  const p = [-half + threshold, h, 0]
  stroke(g, [p, [p[0], 0.014, 0]], C.amber, 0.812, 0.041)
  marker(g, p, 0.049, C.amber)
  const path = path2(84, (u) => roadSample(u, 0, 0.039))
  const guide = stroke(g, path, C.white, 0.952)
  guide.frustumCulled = false
  const runner = marker(g, path[0], 0.056, C.mint)
  let current
  m.animate((t) => {
    runner.position.set(...roadSample(ease(t), current.offset, 0.054 + current.loss))
  })
  m.label(grip, '', C.amber, [2, -14])
  const tag = m.labels.at(-1)
  m.label(roadSample(0.9, half, 1.027), '边界', C.ice, [-12, -11])
  direct(
    m,
    [0, [6.876, 6.116, 6.107], [0.135, 0.316, -0.109]],
    [0.38],
    [0.663, [6.384, 3.28, 6.237], [-0.346, 0.793, -0.008]],
    [1, [3.327, 3.892, 6.976], [-0.849, 0.704, 0.066]]
  )
  m.adjust = (value) => {
    const { d, loss } = margin(value)
    current = { offset: value, loss }
    const c = C.mint
    grip.position.set(-value, h, 0)
    datum.position.set(-value, 0.043 + loss, 0)
    post.position.set(-value, loss / 2 + 0.024, 0)
    post.scale.y = loss
    post.visible = loss > 0
    tie.position.set(-value, (h + loss) / 2, 0)
    tie.scale.y = h - loss
    bright.position.x = -half + d / 2
    bright.scale.y = d
    tag.caption = 'd  ' + f(d) + ' m'
    m.handle = { at: grip, axis: V([-1, 0, 0]), value }
    const pts = guide.geometry.attributes.position
    for (let i = 0; i < pts.count; i++) pts.setXYZ(i, ...roadSample(i / (pts.count - 1), value, 0.042 + loss))
    pts.needsUpdate = true
    for (const o of [guide, runner, core]) o.material.color.set(c)
    const all = [...new Set([0, 0.5, 0.85, 1.1, 1.3, 1.5, 1.8, value])].sort((a, b) => a - b)
    m.trace = {
      title: '越过一米处，损失开始增长',
      head: ['偏移 / m', '距离 / m', '1 − d', '单点损失'],
      rows: all.map((v) => {
        const r = margin(v)
        return [f(v), f(r.d), f(threshold - r.d), f(r.loss, 3)]
      }),
      selected: all.indexOf(value),
      note: '教学车道的半宽为 1.85 米。圆弧上最近的边界点与规划点位于同一条半径上，d = 1.85 − 偏移。图中斜面的竖直高度表示正部损失，单位为米。车辆外形未参与计算。'
    }
    return report(
      m,
      [
        ['距离 d', f(d) + ' m'],
        ['阈值 δ', '1.00 m'],
        ['单点损失', f(loss, 3)]
      ],
      'L = max(0, 1 − ' + f(d) + ')',
      [
        ['边界', C.ice],
        ['最近距离', C.amber],
        ['规划点', c]
      ]
    )
  }
  m.adjust(offset)
  return m
}

// Resolve the motion into the Frenet frame at the centre of the bend.
// The zero tick is the tangent and lateral distances are signed to the right.
export function components(degrees, length = 4) {
  const theta = rad(degrees)
  const x = length * Math.sin(theta)
  const forward = length * Math.cos(theta)
  const dot = forward / length
  const loss = Math.acos(Math.min(1, Math.max(-1, dot)))
  return { x, forward, dot, loss }
}
function dialFace(g) {
  const steel = paint(0x74787a, 0.928, 0.235)
  const graphite = paint(0x121414, 0.57, 0.258)
  const brass = paint(0xae8656, 0.931, 0.229)
  sweep(g, [0, -0.542, 0], 10.6, 0.16)
  shadow(g, [0, -0.48, 0], 15.36, 15.36, 0.871)
  // A milled outer bezel, a recessed engraved sector and a turning platen.
  for (const [r, y, h, m, bevel = 0] of [
    [5.61, -0.392, 0.136, graphite],
    [5.716, -0.304, 0.091, steel],
    [5.664, -0.213, 0.104, graphite],
    [5.725, -0.15, 0.059, brass],
    [5.725, -0.072, 0.109, steel, 0.069],
    [5.652, -0.031, 0.057, graphite],
    [5.568, -0.01, 0.038, steel, 0.031],
    [5.521, 0.014, 0.031, graphite],
    [3.878, 0.056, 0.071, steel, 0.042],
    [3.796, 0.096, 0.042, graphite, 0.022]
  ])
    cyl(g, [0, y, 0], r - bevel, h, m, 192, r)
  const polar = (deg, d, y = 0.033) => [d * Math.sin(rad(deg)), y, -d * Math.cos(rad(deg))]
  const small = [],
    middle = [],
    large = [],
    chrome = []
  for (let i = -180; i < 180; i++) {
    const main = Math.abs(i) <= 45
    const size = main ? (i % 15 === 0 ? 0.434 : i % 5 === 0 ? 0.263 : 0.107) : i % 15 === 0 ? 0.174 : 0.056
    const target = main ? (i % 15 === 0 ? large : i % 5 === 0 ? middle : small) : chrome
    target.push([polar(i, 5.47), polar(i, 5.47 - size)])
    if (main && i % 15 === 0) {
      typeOnPlane(g, Math.abs(i) + '°', polar(i, 4.717, 0.049), 1.315, i ? C.white : C.amber, 0.881, -rad(i))
    }
  }
  lines(g, small, C.white, 0.567)
  lines(g, middle, C.white, 0.882)
  lines(g, large, C.white, 1)
  lines(g, chrome, C.gray, 0.651)
  ring(g, [0, 0.049, 0], 4.272, 0.016, C.amber, 0.681, Math.PI / 4, Math.PI / 2)
  ring(g, [0, 0.049, 0], 4.051, 0.014, C.gray, 0.524)
  ring(g, [0, 0.132, 0], 3.675, 0.013, C.white, 0.388)
  ring(g, [0, 0.133, 0], 3.105, 0.009, C.gray, 0.377)
  // Two machined diameter marks make zero visible under both hands.
  lines(
    g,
    [
      [
        [-3.73, 0.146, 0],
        [-1.3, 0.146, 0]
      ],
      [
        [1.3, 0.146, 0],
        [3.73, 0.146, 0]
      ],
      [
        [0, 0.145, 3.73],
        [0, 0.145, 2.45]
      ]
    ],
    C.white,
    0.458,
    0.18
  )
  for (let i = 75; i <= 285; i += 30) {
    const p = polar(i, 4.697, 0.037)
    cyl(g, p, 0.099, 0.029, steel, 26)
    const bolt = box(g, [p[0], 0.054, p[2]], [0.142, 0.007, 0.025], graphite)
    bolt.rotation.y = -rad(i)
  }
}

function direction(degrees) {
  const m = exhibit([3.132, 17.882, 10.169], [0, 0.812, 0.534])
  m.angle = 34.972
  const g = m.root
  dialFace(g)
  const h = 1.824
  const car = vehicle(g, [0, 0.124, 0])
  const hand = group(g)
  const o = [0, h, 0]
  const zero = [0, h, -4]
  const axis = group(g, [0, h, 0])
  cyl(axis, [0, 0, 0], 0.195, 0.097, paint(0xae8455, 0.924, 0.183), 50)
  cyl(axis, [0, 0.072, 0], 0.112, 0.081, paint(0xbababc, 0.903, 0.183), 40)
  ring(axis, [0, 0.009, 0], 0.214, 0.024, C.amber)
  const straight = group(g)
  arrow(straight, [0, h - 0.025, 0], [0, h - 0.025, -4], C.white, 0.032)
  stroke(g, [zero, [0, 0.042, -4]], C.white, 0.719, 0.114)
  arrow(hand, o, [0, h, -3.898], C.mint, 0.047)
  const thumb = sphere(hand, zero, 0.136, paint(0x98e7d3, 0.43, 0.171))
  ring(hand, zero, 0.275, 0.029, C.mint)
  ring(hand, [0, 0.054, -4], 0.177, 0.036, C.mint)
  stroke(hand, [zero, [0, 0.049, -4]], C.mint, 0.934, 0.113)
  stroke(
    hand,
    [
      [0, 0.054, -4],
      [0, 0.054, -4.282]
    ],
    C.mint,
    0.917
  )
  const notch = cyl(hand, [0, 0.076, -5.292], 0, 0.393, ink(C.mint), 4, 0.127)
  notch.rotation.x = -Math.PI / 2
  const guide = marker(hand, o, 0.073, C.white)
  m.animate((t) => {
    guide.position.z = -3.504 * ease(t / 0.834)
    guide.visible = t > 0 && t < 0.834
  })
  const bridge = group(g)
  const amber = ink(C.amber)
  const line = cyl(bridge, [0, 0, 0], 0.024, 1, amber)
  line.rotation.z = Math.PI / 2
  const corner = group(bridge)
  marker(bridge, [0, 0, 0], 0.066, C.amber)
  stroke(
    corner,
    [
      [0, 0, 0.191],
      [0.191, 0, 0.191],
      [0.191, 0, 0]
    ],
    C.amber,
    0.91
  )
  m.label(thumb, '规划', C.mint, [13, -12])
  const heading = m.labels.at(-1)
  m.label(zero, '切线', C.white, [-59, -12])
  const tangent = m.labels.at(-1)
  direct(
    m,
    [0, [-3.296, 9.839, 14.266], [0.17, 0.394, -0.05]],
    [0.388],
    [0.699, [1.917, 20.126, 3.088], [0, 0.78, 0.03]],
    [1, [-5.457, 16.999, 12.813], [0, 0.633, 0.183]]
  )
  m.adjust = (degrees) => {
    const { x, forward, dot, loss } = components(degrees)
    hand.rotation.y = -rad(degrees)
    car.rotation.y = hand.rotation.y
    bridge.position.set(0, h, -forward)
    bridge.visible = degrees !== 0
    corner.visible = Math.abs(x) > 0.35
    corner.scale.x = Math.sign(x)
    line.scale.y = Math.abs(x)
    line.position.x = x / 2
    tangent.hidden = Math.abs(degrees) < 6
    tangent.offset[0] = x < 0 ? 13 : -59
    heading.caption = degrees === 0 ? '两向重合' : '规划'
    heading.offset[0] = x >= 0 ? 14 : -64
    straight.visible = degrees !== 0
    m.dial = { at: thumb, value: degrees }
    const angles = [...new Set([-45, -30, -15, 0, 15, 30, 45, degrees])].sort((a, b) => a - b)
    m.trace = {
      title: '把四米长的向量投到切线上',
      head: ['偏角', '沿切线 / m', '横向 / m', '角差 / rad'],
      rows: angles.map((d) => {
        const v = components(d)
        return [d + '°', f(v.forward, 3), f(v.x, 3), f(v.loss, 4)]
      }),
      selected: angles.indexOf(degrees),
      note:
        '以车道切线为正前方，右侧为正。内积 û · v̂ = ' +
        f(dot, 5) +
        '，由反余弦得到非负角差。横向坐标为 4 sin θ，沿切线投影为 4 cos θ，单位均为米。橙线表示横向分量的长度。'
    }
    report(
      m,
      [
        ['角差', f(loss, 4) + ' rad'],
        ['沿切线', f(forward, 2) + ' m'],
        ['横向偏离', f(Math.abs(x)) + ' m']
      ],
      'L = arccos(û · v̂)',
      [
        ['车道切线', C.white],
        ['规划方向', C.mint],
        ['横向偏离', C.amber]
      ]
    )
  }
  m.adjust(degrees)
  return m
}

const teachingDistance = 8
export const shortfall = (d) => Math.max(0, teachingDistance - d)
function neighbor(distance) {
  const m = exhibit([17.021, 6.721, 1.642], [0, 1.417, -5.976])
  m.angle = 38.14
  const g = m.root
  causeway(
    m,
    [
      [0, 0, 16],
      [0, 0, 0],
      [0, 0, -24]
    ],
    { half: 1.85, focus: [0, -6.49], desert: true, beacons: false, rail: false, haze: true }
  )
  direct(
    m,
    [0, [18.932, 2.622, 0.126], [0, 1.412, -6.183]],
    [0.312, [17.795, 4.343, 2.61], [0, 1.047, -5.972]],
    [0.632, [14.877, 8.483, -1.013], [0, 0.717, -4.145]],
    [1, [13.281, 5.814, -0.622], [0, 1.474, -3.573]]
  )
  vehicle(g)
  const lead = vehicle(g, [0, 0, 0], 0x22567b, 0, 'estate')
  const h = 2.792
  const y = h
  const pins = group(g)
  const stalk = (grp) => {
    stroke(
      grp,
      [
        [0, 1.51, 0],
        [0, h, 0]
      ],
      C.white,
      0.885,
      0.088
    )
    marker(grp, [0, y, 0], 0.081, C.white)
  }
  stalk(pins)
  stalk(g)
  const grip = group(pins, [0, h, 0])
  marker(grip, [0, 0, 0], 0.106, C.ice)
  ring(grip, [0, 0, 0], 0.364, 0.045, C.ice, 0.988)
  ring(grip, [0, 0, 0], 0.52, 0.017, C.ice, 0.679)
  const plane = group(g, [0, y, 0])
  const small = [],
    large = []
  for (let i = 0; i <= 56; i++) {
    const end = i % 4 === 0
    const z = -i / 4
    ;(end ? large : small).push([
      [0, -0.039, z],
      [0, end ? -0.361 : -0.186, z]
    ])
  }
  lines(plane, small, C.white, 0.582)
  lines(plane, large, C.white, 0.885)
  stroke(
    plane,
    [
      [0, 0, 0],
      [0, 0, -14]
    ],
    C.white,
    0.599
  )
  const barToLead = box(plane, [0, 0, 0], [0.061, 0.061, 1], ink(C.mint))
  const debt = box(plane, [0, 0, 0], [0.077, 0.077, 1], ink(C.hot))
  const light = box(plane, [0, -0.228, 0], [0.011, 0.408, 1], ink(C.hot, 0.18))
  const mark = group(plane, [0, 0, -teachingDistance])
  bar(mark, [0, -0.414, 0], [0, 0.545, 0], 0.024, ink(C.amber))
  marker(mark, [0, -0.448, 0], 0.089, C.amber)
  m.label(mark, '阈值  ·  8 m', C.amber, [-29, 49])
  m.label(grip, '', C.ice, [-22, -17])
  const tag = m.labels.at(-1)
  m.adjust = (d) => {
    const loss = shortfall(d)
    lead.position.z = pins.position.z = -d
    // Only a change of position is illustrated. Keep the wheel phase
    // consistent if the reader slides the car forward, then back.
    lead.travel(d - 6, 0)
    tag.caption = f(d) + ' m'
    barToLead.scale.z = d
    barToLead.position.z = -d / 2
    for (const b of [debt, light]) {
      b.visible = loss > 0
      b.scale.z = loss
      b.position.z = -(teachingDistance + d) / 2
    }
    m.handle = { at: grip, axis: V([0, 0, -1]), value: d }
    const distances = [...new Set([5, 6, 7, 8, 9, 10, 12, 14, d])].sort((a, b) => a - b)
    m.trace = {
      title: '对齐同一时刻的两辆车',
      head: ['车心间隔 / m', '8 − d', '纵向损失'],
      rows: distances.map((x) => [f(x), f(teachingDistance - x), f(shortfall(x), 3)]),
      selected: distances.indexOf(d),
      note: '两辆车在同一条直线上。绿线量的是车心间隔，橙红色一段表示距离不足的部分。8 米仅为这个算例设定的距离阈值。这里没有输入车速、制动能力或路面附着条件，不能据此判断安全跟车距离。'
    }
    return report(
      m,
      [
        ['车心间隔', f(d) + ' m'],
        ['示例阈值', '8.00 m'],
        ['单项损失', f(loss, 3)]
      ],
      'L = max(0, 8 − ' + f(d) + ')',
      [
        ['车心间隔', C.mint],
        ['阈值', C.amber],
        ['不足', C.hot]
      ]
    )
  }
  m.adjust(distance)
  return m
}
export function vad(step, v) {
  return [vectorize, boundary, direction, neighbor][step](v[step])
}
