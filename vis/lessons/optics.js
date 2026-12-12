import * as T from '../../assets/vendor/three.js'
import {
  V,
  clamp,
  sphere,
  paint,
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
import { tracks } from '../audio/timing.js'
import { crystal } from '../engine/crystal.js'
import { rawCloud } from './lidar.js'
import {
  beamSample,
  liftAnchor,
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
  const dir = V(end).sub(V(o))
  const length = dir.length()
  dir.y = 0
  dir.normalize()
  const normal = new T.Vector3(-dir.z, 0, dir.x)
  const point = (d, side, height) =>
    V(o)
      .addScaledVector(dir, length * d)
      .addScaledVector(normal, side * length)
      .setY(height * length)
  const focus = point(0.313, 0, 0.068)
  const eye = point(-0.428, 0.673, 0.369)
  const m = exhibit(eye.toArray(), focus.toArray()),
    g = m.root
  direct(
    m,
    [0, point(-0.245, 0.236, 0.156), point(0.146, 0, 0.056)],
    [0.278, point(-0.344, 0.513, 0.287), point(0.284, 0, 0.071)],
    [0.573],
    [1, point(0.063, 1.004, 0.273), point(0.443, 0, 0.06)]
  )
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
  const maxHeight = 6.114
  const axisAngle = Math.atan2(-dir.x, -dir.z)
  const sticks = []
  sample.depths.forEach((pt, i) => {
    const base = egoWorld(pt.ego)
    const grip = group(g, base)
    grip.rotation.y = axisAngle
    const h = (pt.p / peak.p) * maxHeight
    const tint = pt === q ? 0xff9c3a : 0x6ccebe
    box(grip, [0, -0.023, 0], [0.825, 0.046, 0.803], ink(pt === q ? C.amber : 0x53655e))
    if (h > 0.003) {
      crystal(grip, [0, h * 0.5, 0], [0.586, h, 0.723], tint, 1.05, 0, 0.849)
      sticks.push([grip, i])
    }
  })
  for (const pt of sample.depths) {
    if (pt.d % 10) continue
    const foot = V(egoWorld(pt.ego)).addScaledVector(normal, 1.74)
    typeOnPlane(g, pt.d + ' m', foot, 3.19, C.white, 0.78, Math.atan2(normal.x, normal.z))
  }
  const [x, y, z] = egoWorld(q.ego)
  const column = group(g, [x, y, z])
  column.rotation.y = axisAngle
  frame(column, [0, 3.27, 0], [0.786, 6.54, 0.85], C.amber, 0.887, 0.21)
  const cursor = marker(column, [0, 0.104, 0], 0.117, C.amber)
  m.label([x, y + 7.1, z], depth + ' m', C.amber)
  animatePath(m, [o, end], C.white, 0.188, 2)
  m.animate((t) => {
    const rise = (i) => Math.max(0.001, ease((t - i * 0.0045) * 14))
    for (const [grip, i] of sticks) grip.scale.y = rise(i)
    cursor.position.y = 0.104 + (q.p / peak.p) * maxHeight * rise(q.d - 4)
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
  const { camera, depths } = beamSample(packet, col)
  const q = depths[depth - 4]
  const table = splat(packet, channel, q.cell)
  const target = table.get(q.cell.join(','))
  const [i, j] = q.cell,
    x = 50 - (j + 0.5) * 0.5,
    z = 50 - (i + 0.5) * 0.5
  const members = target?.items ?? []
  const unit = depth / 12
  const h = Math.max(1.6, ...members.map((p) => p.ego[2]))
  const low = Math.min(-0.52, ...members.map((p) => p.ego[2]))
  const origin = V(egoWorld(transform(camera.cam2ego, [0, 0, 0])))
  const endpoint = V(egoWorld(q.ego))
  const direction = endpoint.clone().sub(origin)
  direction.y = 0
  const range = direction.length()
  direction.normalize()
  const axis = V(egoWorld(transform(camera.cam2ego, [0, 0, 1]))).sub(origin)
  axis.y = 0
  axis.normalize()
  const normal = new T.Vector3(-axis.z, 0, axis.x)
  const face = normal.dot(direction) < 0 ? -1 : 1
  normal.multiplyScalar(face)
  const midpoint = (frac) =>
    origin
      .clone()
      .addScaledVector(direction, range * frac)
      .setY((low + h) / 2)
  const focus = midpoint(0.785)
  const length = Math.max(depth * 1.25, depth * 0.914 + 2.078)
  const cameraAt = (azimuth, elevation, scale = 1) => {
    const eye = focus
      .clone()
      .addScaledVector(normal, length * Math.cos(azimuth) * scale)
      .addScaledVector(axis, -length * Math.sin(azimuth) * scale)
    eye.y += length * elevation
    return eye
  }
  const m = exhibit(cameraAt(0.797, 0.318).toArray(), focus.toArray()),
    g = m.root
  direct(
    m,
    [0, cameraAt(0.87, 0.216), midpoint(0.733)],
    [0.363],
    [0.662, cameraAt(0.687, 0.355, 1.057), midpoint(0.846)],
    [1, cameraAt(0.843, 0.18, 1.019), midpoint(0.803)]
  )

  // Cut a calibrated section of the front photograph at a convenient
  // display distance. The pixel sampling positions stay in native units.
  const span = 1048,
    left = clamp(q.u - (face < 0 ? 0.292 : 0.708) * span, 0, 1600 - span)
  const panelDepth = depth * 0.521
  const pos = (u, v) => egoWorld(transform(camera.cam2ego, ray(camera, u, v, panelDepth)))
  const panel = surface(
    g,
    1,
    1,
    (u, v) => pos(left + span * u, 900 * (1 - v)),
    ink(0xffffff, 0.96, { map: packet.images[1] })
  )
  panel.renderOrder = -1
  const uv = panel.geometry.attributes.uv
  for (let a = 0; a < uv.count; a++) uv.setX(a, (left + span * uv.getX(a)) / 1600)
  const corners = [pos(left, 0), pos(left + span, 0), pos(left + span, 900), pos(left, 900)]
  stroke(g, [...corners, corners[0]], C.white, 0.829)
  const origins = new Map()
  for (let row = 0; row < 8; row++) {
    const sample = liftAnchor(camera, packet.lss.anchors, col, row, depth)
    const start = V(pos(sample.u, sample.v)).lerp(origin, 0.003)
    origins.set(row, start)
    marker(g, start, (row === 4 ? 0.066 : 0.043) * unit, row === 4 ? C.amber : C.white)
    const band = [0, 1].map((j) => V(pos(left + j * span, sample.v)).lerp(origin, 0.002))
    stroke(g, band, row === 4 ? C.amber : C.white, row === 4 ? 0.923 : 0.31)
  }
  const column = [0, 900].map((v) => V(pos(q.u, v)).lerp(origin, 0.002))
  stroke(g, column, C.amber, 0.86)
  m.label(column[0], '前视 · 列 ' + col, C.amber, [-42, -3])

  const specs = []
  for (const {
    index: [a, b],
    sum
  } of table.values()) {
    if (a === i && b === j) continue
    const distance = Math.hypot(a - i, b - j) * 0.5
    if (distance > 2.11 + unit * 2.76) continue
    const lift = 0.024 + Math.min(1.1, Math.abs(sum) * 0.086)
    specs.push([
      [50 - (b + 0.5) * 0.5, -lift / 2, 50 - (a + 0.5) * 0.5],
      [0.463, lift, 0.463],
      tint(0x252727, sum >= 0 ? 0x6c9782 : 0xa79db9, Math.min(1, 0.09 + Math.abs(sum) * 0.115))
    ])
  }
  grid(g, [x + 0.25, 0.01, z + 0.25], 34, 0.5, 0x657483, 0.437)
  sweep(g, [x, low - 0.717, z], 11.25 * unit + 0.251)
  samples(g, specs, 0.641, { edge: 0.176 })
  box(g, [x, 0.02, z], [0.494, 0.038, 0.494], ink(C.amber, 0.81))
  frame(g, [x, (h + low) / 2, z], [0.5, h - low + 0.411 * unit, 0.5], C.amber, 0.64, 0.138 * unit)
  const peak = Math.max(0.00001, ...members.map((p) => Math.abs(p.feature)))
  const { start, stop, lines } = tracks.lss[2]
  const cut = (lines.at(-1)[0] - start) / (stop - start)
  const at = [x, 0.067, z]
  members.forEach((item, k) => {
    const end = V(egoWorld(item.ego))
    const rayFrom = item.k === 1 && item.col === col && item.d === depth ? origins.get(item.row) : null
    const chosen = !!rayFrom && item.row === 4
    const c = item.feature >= 0 ? C.mint : C.purple
    const radius = (0.044 + 0.112 * Math.cbrt(Math.abs(item.feature) / peak)) * unit
    if (rayFrom) {
      stroke(g, [rayFrom, end], chosen ? C.amber : c, chosen ? 0.992 : 0.773)
      if (chosen) pipe(g, [rayFrom, end], 0.012 * unit, ink(C.amber), 3)
    }
    marker(g, end, 0.049 * unit, c)
    const to = V(at)
    stroke(g, [end, to], c, 0.698)
    const node = sphere(g, end, radius, paint(c, 0.436, 0.272, { emissive: c, emissiveIntensity: 0.365 }))
    const hue = marker(g, end, radius * 1.6, c)
    hue.material.transparent = true
    hue.material.opacity = 0.157
    hue.material.depthWrite = false
    m.animate((t) => {
      // Show a second collection when the narrator changes channels.
      // Fade through zero at the cut to keep the spatial path continuous.
      const phase = k / members.length
      const first = t < cut
      const lift = first ? ease((t - 0.011 - 0.059 * phase) / 0.219) : ease((t - cut - 0.019 * phase) / 0.071)
      const drop = first
        ? ease((t - 0.582 - 0.019 * phase) / 0.071)
        : ease((t - 0.817 - 0.047 * phase) / 0.101)
      node.position
        .copy(rayFrom ?? end)
        .lerp(end, lift)
        .lerp(to, drop)
      node.scale.setScalar((1 - 0.717 * drop) * ease(Math.abs(t - cut) / 0.023))
      hue.position.copy(node.position)
      hue.scale.copy(node.scale)
    })
  })
  pulse(m, at, C.amber, 0.691 * unit, 3)
  m.label([x, h + 0.356 * unit, z], members.length + ' 项 → 1 格', C.amber, [-23, -1])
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
