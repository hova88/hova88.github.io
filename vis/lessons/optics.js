import * as T from '../../assets/vendor/three.js'
import {
  V,
  beam,
  surface,
  stroke,
  C,
  ink,
  marker,
  group,
  grid,
  pipe,
  box,
  samples,
  ring,
  frame,
  ease
} from '../engine/geometry.js'
import { f, report, tint, animatePath, pulse, track, pct } from '../engine/illustrate.js'
import { direct, exhibit } from '../engine/stage.js'
import { vehicle } from '../engine/vehicle.js'
import { sweep, typeOnPlane } from '../engine/diagram.js'
import { rawCloud } from './lidar.js'
import {
  beamSample,
  liftLidar,
  egoWorld,
  lidarWorld,
  transform,
  inverse,
  ray,
  splat,
  segmentation
} from './sensors.js'

export async function photos(packet) {
  const loader = new T.TextureLoader()
  packet.images = await Promise.all(
    packet.rig.cameras.map(async (camera) => {
      const map = await loader.loadAsync('/vis' + camera.image)
      map.colorSpace = T.SRGBColorSpace
      map.anisotropy = 4
      map.userData.cached = true
      return map
    })
  )
}
export function cameraDiagram(
  m,
  packet,
  k,
  { distance = 5, lidar = false, active = true, opacity = 1, withBeam = true } = {}
) {
  const cam = packet.rig.cameras[k]
  const origin = lidar
    ? lidarWorld(inverse(cam.lidar2cam, [0, 0, 0]))
    : egoWorld(transform(cam.cam2ego, [0, 0, 0]))
  const pos = (u, v) =>
    lidar
      ? lidarWorld(liftLidar(cam, { u, v, d: distance }))
      : egoWorld(transform(cam.cam2ego, ray(cam, u, v, distance)))
  const quad = [
    [0, 0],
    [1600, 0],
    [1600, 900],
    [0, 900]
  ].map(([u, v]) => pos(u, v))
  const c = active ? C.amber : C.ice
  surface(
    m.root,
    1,
    1,
    (u, v) => pos(1600 * u, 900 * (1 - v)),
    ink(0xffffff, opacity, { map: packet.images[k] })
  )
  stroke(m.root, [...quad, quad[0]], c, active ? 0.86 : 0.27)
  if (withBeam) beam(m.root, origin, quad, c, active ? 0.052 : 0.017)
  marker(m.root, origin, 0.072, c)
  return { pos, origin, camera: cam }
}
export function cameraInset(m, cam, pixels) {
  m.inset = { image: '/vis' + cam.image, alt: cam.name, pixels: pixels.filter((p) => p.visible !== false) }
}
export function sensorGallery(packet, col) {
  const m = exhibit([12.7, 19.3, 17.51], [0, 1.02, -0.18]),
    g = m.root
  direct(m, [0, [-3.72, 7.341, 15.75], [0, 1.022, -1.8]], [0.491, [-4.19, 21.755, 18.84]], [1])
  sweep(g, [0, -0.871, 0], 10)
  ring(g, [0, 0.041, -1.35], 3.39, 0.024, C.white, 0.39)
  ring(g, [0, 0.041, -1.35], 3.59, 0.013, C.white, 0.24)
  vehicle(g, [0, 0, -1.35])
  const sample = beamSample(packet, col)
  const { u, v } = sample.peak
  for (let k = 0; k < 6; k++) {
    const info = cameraDiagram(m, packet, k, { distance: 5.36, active: k === 1, opacity: k === 1 ? 1 : 0.69 })
    if (k === 1) {
      const point = info.pos(u, v),
        path = [info.origin, point, info.pos(u, v).map((p, i) => p * 1.5 - 0.5 * info.origin[i])]
      pipe(g, path, 0.026, ink(C.amber))
      marker(g, point, 0.156, C.amber)
      animatePath(m, path, C.white, 0.095)
      m.label(info.pos(200, 0), 'CAM_FRONT', C.amber, [-8, -8])
      cameraInset(m, info.camera, [{ u, v }])
    }
  }
  return report(
    m,
    [
      ['原图 u', f(u, 1) + ' px'],
      ['原图 v', f(v, 1) + ' px'],
      ['特征索引', '4, ' + col]
    ],
    'r = K⁻¹ [u, v, 1]ᵀ',
    [
      ['前视射线', C.amber],
      ['相机视锥', C.ice]
    ]
  )
}
function lifting(packet, col, depth) {
  const sample = beamSample(packet, col)
  const q = sample.depths[depth - 4],
    peak = sample.peak
  const o = egoWorld(transform(sample.camera.cam2ego, [0, 0, 0]))
  const end = egoWorld(sample.depths.at(-1).ego)
  const focus = V(o).lerp(V(end), 0.391)
  focus.y = 1.755
  const dir = V(end).sub(V(o))
  const length = dir.length()
  dir.y = 0
  dir.normalize()
  const normal = new T.Vector3(-dir.z, 0, dir.x)
  const eye = focus
    .clone()
    .addScaledVector(normal, length * 1.08)
    .addScaledVector(dir, -0.54 * length)
  eye.y = length * 0.523
  const m = exhibit(eye.toArray(), focus.toArray()),
    g = m.root
  const side = focus
    .clone()
    .addScaledVector(normal, length * 0.82)
    .addScaledVector(dir, -0.31 * length)
  side.y = length * 0.389
  direct(m, [0, side], [0.6], [1, eye.clone().addScaledVector(dir, 0.124 * length)])
  sweep(g, [focus.x, -1.15, focus.z], 34)
  grid(g, [focus.x, -0.99, focus.z], 44, 2, 0x588989, 0.36)
  vehicle(g, [0, 0, -1.35])
  cameraDiagram(m, packet, 1, { distance: 3.2, opacity: 0.78 })
  rawCloud(g, packet, {
    ego: true,
    size: 0.14,
    opacity: 0.57,
    filter: ([x, y]) => y >= 1 && y < 47 && Math.abs(x) < 30
  })
  cameraInset(m, sample.camera, [q])
  stroke(g, [o, end], C.white, 0.69)
  const bars = group(g)
  const probs = sample.depths.map((p) => {
    const [x, y, z] = egoWorld(p.ego)
    const h = 0.08 + (6.3 * p.p) / peak.p
    return [
      [x, y + h / 2, z],
      [0.54, h, 0.61],
      p === q ? C.amber : tint(0x425052, C.mint, Math.sqrt(p.p / peak.p))
    ]
  })
  const sticks = samples(bars, probs, 0.98, { edge: 0.54 })
  for (const pt of sample.depths) {
    if (pt.d % 10) continue
    const foot = V(egoWorld(pt.ego)).addScaledVector(normal, 1.74)
    typeOnPlane(g, pt.d + ' m', foot, 3.19, C.white, 0.78, Math.atan2(normal.x, normal.z))
  }
  const [x, y, z] = egoWorld(q.ego)
  frame(g, [x, y + 3.38, z], [0.83, 6.86, 0.83], C.amber, 0.91, 0.21)
  m.label([x, y + 7.1, z], depth + ' m', C.amber)
  animatePath(m, [o, end], C.white, 0.188, 2)
  m.animate((t) => {
    const k = 0.8 + 0.2 * ease(t * 4)
    sticks.scale.y = k
  })
  const strongest = [...sample.depths].sort((a, b) => b.p - a.p).slice(0, 5)
  if (!strongest.includes(q)) strongest.push(q)
  m.trace = {
    title: '第 ' + col + ' 列的深度权重',
    head: ['深度 / m', '权重 p', '通道值 c', 'p × c'],
    rows: strongest.map((a) => [a.d, f(a.p, 5), f(sample.context, 4), f(a.feature, 5)]),
    selected: strongest.indexOf(q),
    note:
      '显示前五个高权重深度和所选深度。全部 41 档权重之和为 ' +
      f(
        sample.depths.reduce((s, t) => s + t.p, 0),
        5
      ) +
      '。同一采样位置的通道值保持不变，概率决定分给各深度的份额。'
  }
  return report(
    m,
    [
      ['峰值深度', peak.d + ' m'],
      ['所选权重', pct(q.p)],
      ['通道乘积', f(q.feature, 4)]
    ],
    f(sample.context, 3) + ' × ' + f(q.p, 4) + ' = ' + f(q.feature, 4),
    [
      ['深度权重', C.mint],
      ['所选深度', C.amber],
      ['雷达参照', C.ice]
    ]
  )
}
function pooling(packet, col, depth, channel) {
  const q = beamSample(packet, col).depths[depth - 4]
  const table = splat(packet, channel, q.cell)
  const target = table.get(q.cell.join(','))
  const [i, j] = q.cell,
    x = 50 - (j + 0.5) * 0.5,
    z = 50 - (i + 0.5) * 0.5
  const h = target ? Math.max(2, ...target.items.map((p) => p.ego[2])) : 3
  const m = exhibit([x + 6.8, h + 4.52, z + 7.9], [x, Math.min(4, h * 0.46), z]),
    g = m.root
  direct(m, [0, [x + 4.758, h + 7.18, z + 9.613]], [1, [x + 7.584, h + 3.322, z + 6.954]])
  const specs = []
  for (const {
    index: [a, b],
    sum
  } of table.values()) {
    if (a === i && b === j) continue
    const lift = 0.03 + Math.min(1.33, Math.abs(sum) * 0.133)
    specs.push([
      [50 - (b + 0.5) * 0.5, -lift / 2, 50 - (a + 0.5) * 0.5],
      [0.462, lift, 0.462],
      tint(0x292a2b, sum >= 0 ? 0x79aa9a : 0xb0a2c6, Math.min(1, 0.074 + Math.abs(sum) * 0.104))
    ])
  }
  grid(g, [x + 0.25, 0.02, z + 0.25], 32, 0.5, 0x53677e, 0.46)
  sweep(g, [x, -1.49, z], 11)
  samples(g, specs, 0.885, { edge: 0.172 })
  box(g, [x, 0.04, z], [0.49, 0.075, 0.49], ink(C.amber, 0.92))
  frame(g, [x, (h - 1.7) / 2, z], [0.5, h + 2.05, 0.5], C.amber, 0.74, 0.127)
  const members = target?.items || []
  members.forEach((item, k) => {
    const start = egoWorld(item.ego)
    const to = [x, 0.16, z]
    const c = item.feature >= 0 ? C.mint : C.purple
    const sign = item.ego[2] > 0.3 ? 1 : -1
    const way = [
      x + 1.22 * Math.cos(k * tauAngle(members)),
      start[1] + sign * 0.2,
      z + 1.22 * Math.sin(k * tauAngle(members))
    ]
    stroke(g, [start, to], c, 0.47)
    marker(g, start, 0.044, c)
    const ball = marker(g, start, 0.07 + Math.min(0.125, Math.abs(item.feature) * 0.05), c)
    const curve = new T.CatmullRomCurve3([V(start), V(way), V(to)])
    stroke(g, curve.getPoints(42), c, 0.35)
    m.animate((t) => curve.getPoint(ease((t - 0.18) * (1.55 + k * 0.06)), ball.position))
  })
  pulse(m, [x, 0.124, z], C.amber, 1.27, 3)
  m.label([x, h + 0.39, z], members.length + ' 项 → 1 格', C.amber)
  if (members.length)
    m.trace = {
      title: '格子 (' + i + ', ' + j + ') · 通道 ' + channel,
      head: ['相机 / 行,列', '深度 m', '权重 p', '通道 c', 'p × c'],
      rows: members.map((t) => [
        'C' + t.k + ' / ' + t.row + ',' + t.col,
        t.d,
        f(t.p, 5),
        f(t.context, 4),
        f(t.feature, 5)
      ]),
      selected: members.findIndex((t) => t.k === 1 && t.row === 4 && t.col === col && t.d === depth),
      note:
        [...new Set(members.map((t) => 'C' + t.k + ' = ' + packet.rig.cameras[t.k].name))].join('，') +
        '。按未舍入的数值累加最后一列，得到 ' +
        f(target.sum, 5) +
        '。切换通道时，采样位置和深度权重保持不变。'
    }
  return report(
    m,
    [
      ['BEV 坐标', i + ', ' + j],
      ['贡献数', members.length],
      ['通道和', f(target?.sum ?? 0, 4)]
    ],
    'B[' + channel + ', ' + i + ', ' + j + '] = Σ p(d) · c',
    [
      ['正值', C.mint],
      ['负值', C.purple],
      ['目标格', C.amber]
    ]
  )
}
const tauAngle = (items) => (2 * Math.PI) / items.length
function prediction(packet, option) {
  const variant = ['all-cameras', 'drop-cam-front', 'front-yaw-+3', 'front-yaw--3'][option]
  const stats = segmentation(packet.artifacts, variant)
  const m = exhibit([13.5, 50, 18.2], [-1.63, 0, -14.7]),
    g = m.root
  direct(m, [0, [2.38, 56.784, -9.45]], [0.59], [1, [17.74, 38.31, 19.42]])
  grid(g, [0, -0.044, 0], 100, 1, 0x273c53, 0.6)
  rawCloud(g, packet, { ego: true, opacity: 0.61, size: 0.155 })
  vehicle(g, [0, 0, -1.35])
  const color = { tp: C.mint, fp: C.purple, fn: C.amber }
  sweep(g, [0, -0.172, -14], 41)
  const tiles = samples(
    g,
    stats.active.map((p) => {
      const h = Math.max(0.145, 2.1 * p.prob)
      return [[-p.y, h / 2, -p.x], [0.48, h, 0.48], color[p.kind]]
    }),
    0.93
  )
  frame(g, [-4.51, 1.9, -16.17], [2.98, 3.8, 10.44], C.white, 0.73, 0.4)
  m.label([-5.9, 3.83, -21.3], '卡车区域', C.white)
  m.animate((t) => {
    tiles.scale.y = 0.2 + 0.8 * ease(2 * t)
  })
  return report(
    m,
    [
      ['命中 / 漏检', stats.tp + ' / ' + stats.fn],
      ['误报', stats.fp],
      ['单帧 IoU', f(stats.iou, 3)]
    ],
    'IoU = ' + stats.tp + ' / ' + (stats.tp + stats.fp + stats.fn),
    [
      ['命中', C.mint],
      ['误报', C.purple],
      ['漏检', C.amber]
    ]
  )
}
function shoot(x) {
  const m = exhibit([14.31, 20.51, 11.81], [0, 0, -9.84]),
    g = m.root
  const cost = (u, v) => Math.exp(-((u - x) ** 2 + (v + 13) ** 2) / 8)
  const specs = []
  for (let i = -20; i <= 20; i++)
    for (let j = -5; j < 46; j++) {
      const value = cost(i / 2, -j / 2),
        h = 0.026 + value * 1.1
      specs.push([[i / 2, h / 2, -j / 2], [0.46, h, 0.46], tint(0x191b1b, C.hot, value)])
    }
  sweep(g, [0, -0.165, -10], 19)
  samples(g, specs, 0.97, { edge: 0.084 })
  for (const radius of [1, 2, 3, 4]) {
    const costY = 0.093 + 1.1 * cost(x + radius, -13)
    ring(g, [x, costY, -13], radius, 0.024, C.amber, 0.52)
  }
  vehicle(g, [0, 0.034, 0])
  const tracks = [-1, 0, 1].map((side) => {
    const path = Array.from({ length: 41 }, (_, i) => [side * 3.64 * ease(i / 24), 1.22, -i / 2])
    return { path, score: path.reduce((s, p) => s + cost(p[0], p[2]), 0) }
  })
  const min = Math.min(...tracks.map((t) => t.score))
  for (const t of tracks) {
    const c = t.score === min ? C.mint : C.gray
    track(m, t.path, c, 0.122)
    m.label(t.path.at(-1), f(t.score), c)
  }
  return report(
    m,
    tracks.map(({ score }, i) => [['向左', '直行', '向右'][i], f(score, 3)]),
    'J(τ) = Σ C(xₜ, yₜ)',
    [
      ['低代价轨迹', C.mint],
      ['高代价区', C.hot]
    ]
  )
}
export function lss(step, v, p) {
  return [
    () => sensorGallery(p, v[0]),
    () => lifting(p, v[0], v[1]),
    () => pooling(p, v[0], v[1], v[2]),
    () => prediction(p, v[3]),
    () => shoot(v[4])
  ][step]()
}
