import * as T from '../../assets/vendor/three.js'
import {
  C,
  V,
  group,
  ink,
  marker,
  ring,
  stroke,
  tau,
  ease,
  cloud,
  lines,
  box,
  cells,
  ribbon,
  grid,
  random,
  paint,
  surface,
  cyl,
  bar,
  batchMeshes,
  shadow,
  clamp
} from '../engine/geometry.js'
import { f, pct, report, pulse, viewCone } from '../engine/illustrate.js'
import { direct, exhibit } from '../engine/stage.js'
import { sweep, typeOnPlane } from '../engine/diagram.js'
import { cyclorama } from '../engine/showroom.js'
import { buildings } from '../engine/district.js'
import { vehicle, sensorRack } from '../engine/vehicle.js'
import { path2, rad } from './motion.js'
import { receiver, pace, lookTimes, observe, rateIndex, cohorts, kind } from './measures.js'
import { pinRow } from './callouts.js'
import { provingGround } from '../engine/field.js'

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
// Twelve metres between two point reflectors. A change of heading rotates
// the entire future path, while a change of time advances the blue car along
// it. Both update the viewing ray, its parallel leg and the velocity vector.
function radialVelocity(degrees, timeIndex = 0) {
  const m = exhibit([22.37, 17.331, 10.371], [1.779, 1.012, 4.205])
  m.angle = 35.789
  const g = m.root
  const diagram = group(g)
  provingGround(m, diagram)
  const reader = vehicle(g, [0, 0, receiver[1]])
  sensorRack(reader, { full: true })
  const blue = vehicle(g, [0, 0, 0], 0x336889)
  const level = 2.11
  const emitter = [0, level, receiver[1]]
  const e = group(diagram, emitter)
  const brass = paint(0x9b805b, 0.822, 0.23)
  const carbon = paint(0x262627, 0.63, 0.311)
  const ivory = ink(C.white)
  cyl(e, [0, -0.136, 0], 0.033, 0.287, brass)
  cyl(e, [0, 0, 0], 0.108, 0.075, ivory)
  ring(e, [0, 0.023, 0], 0.221, 0.022, C.white)
  // The sightline, not the heading, centres each wavefront.
  const rays = group(diagram, [0, 0, receiver[1]])
  const rings = []
  for (let k = 0; k < 5; k++) {
    const front = ring(rays, [0, 0.046, 0], 1, 0.004, C.ice, 0.87, Math.PI / 2 - 0.438, 0.876)
    rings.push(front)
  }
  const rail = group(diagram)
  const r = 7.109
  const polar = (a, r, h = 0.064) => [Math.sin(a) * r, h, -Math.cos(a) * r]
  const ticks = [],
    fine = []
  for (let j = 0; j <= 180; j++) {
    const a = rad(j)
    const long = j % 30 === 0
    const major = j % 5 === 0
    ;(long || major ? ticks : fine).push([
      polar(a, r + 0.103),
      polar(a, r + (long ? 0.484 : major ? 0.325 : 0.201))
    ])
    if (long) typeOnPlane(rail, j + '°', polar(a, r + 0.954, 0.048), 1.441, C.white, 0.913, Math.PI - a)
  }
  ring(rail, [0, 0.041, 0], r + 0.04, 0.043, C.white, 0.673, -Math.PI / 2, Math.PI)
  ring(rail, [0, 0.041, 0], r - 0.076, 0.014, C.gray, 0.743, -Math.PI / 2, Math.PI)
  lines(rail, ticks, C.white, 0.897)
  lines(rail, fine, C.white, 0.498)
  // Mark the unchanging 12 m locus, even after advancing the clock.
  const original = ring(rail, [0, 0.049, receiver[1]], 12, 0.025, C.white, 0.394, Math.PI / 2 - 0.627, 1.254)
  const turn = group(diagram)
  const guide = group(turn)
  const knob = group(guide, [0, 0.238, -r])
  cyl(knob, [0, -0.115, 0], 0.299, 0.155, carbon, 48, 0.389)
  cyl(knob, [0, -0.036, 0], 0.246, 0.143, brass, 48)
  const azure = 0x79cee9
  const pivot = marker(knob, [0, 0.111, 0], 0.187, azure)
  ring(knob, [0, -0.019, 0], 0.304, 0.029, C.ice)
  ring(knob, [0, -0.197, 0], 0.463, 0.018, C.ice)
  // Thin track and five sampling rivets in the plane of the road.
  stroke(
    guide,
    [
      [0, 0.067, 0],
      [0, 0.067, -r]
    ],
    C.ice,
    0.919,
    0.156
  )
  const nodes = []
  const instants = lookTimes.map((seconds, i) => {
    const z = -seconds * pace
    const piece = group(guide, [1.518, 0.106, z])
    const object = marker(piece, [0, 0, 0], 0.089, C.white)
    const band = ring(piece, [0, -0.056, 0], 0.196, 0.031, C.ice)
    nodes.push({ object, index: i })
    return { object, band }
  })
  bar(guide, [1.518, 0.106, 0], [1.518, 0.106, -4], 0.015, ink(C.ice))
  const hub = group(turn, [0, level, 0])
  cyl(hub, [0, -0.322, 0], 0.033, 0.635, brass)
  cyl(hub, [0, 0.034, 0], 0.147, 0.098, carbon, 42)
  marker(hub, [0, 0.087, 0], 0.104, C.white)
  ring(hub, [0, 0.018, 0], 0.219, 0.036, C.white)
  const vector = (color, width, head = true) => {
    const layer = group(diagram)
    const mat = ink(color)
    const shaft = cyl(layer, [0, 0, 0], width, 1, mat, 12)
    const tip = head ? cyl(layer, [0, 0, 0], 0, 1, mat, 24, 2.451 * width) : null
    return (a, b) => {
      const from = V(a),
        to = V(b)
      const dir = to.clone().sub(from)
      const length = dir.length()
      layer.visible = length > 0.002
      if (!layer.visible) return
      const h = tip ? Math.min(width * 6.381, length * 0.33) : 0
      layer.position.copy(from)
      layer.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), dir.normalize())
      shaft.scale.y = length - h * 0.935
      shaft.position.y = shaft.scale.y * 0.5
      if (tip) {
        tip.position.y = length - h / 2
        tip.scale.y = h
      }
    }
  }
  const ray = vector(C.white, 0.013, false)
  const speed = vector(azure, 0.067)
  const parallel = vector(C.amber, 0.056)
  const plumb = vector(C.white, 0.013, false)
  const end = marker(diagram, [0, 0, 0], 0.106, C.amber)
  const sleeve = group(rays, [0, level, 0])
  const tracking = marker(sleeve, [0, 0, 0], 0.077, C.white)
  const amber = ring(sleeve, [0, 0, 0], 0.162, 0.018, C.amber)
  const extension = stroke(
    rays,
    [
      [0, level, 0],
      [0, level, -19.932]
    ],
    C.white,
    0.664,
    0.149
  )
  const marks = group(diagram)
  m.label(end, '', C.amber, [-51, -13])
  m.label(marks, '', C.white, [-27, -28])
  const measure = m.labels[0],
    aperture = m.labels[1]
  const vMark = marker(turn, [0, level, -3.251], 0.073, C.ice)
  pinRow(m, [0, 1], 20)
  // Reveal the dial after the first shot. Its thumb is outside the
  // close-up until the lens clears the horizon at the first handoff.
  const surfaces = new Map()
  for (const layer of [rail, guide])
    layer.traverse((o) => {
      if (!o.material) return
      const mat = o.material
      if (!surfaces.has(mat)) surfaces.set(mat, mat.opacity)
      mat.transparent = true
    })
  let d = receiver[1]
  m.animate((t) => {
    const alive = ease((t - 0.236) / 0.11)
    rail.visible = guide.visible = alive > 0
    for (const [mat, alpha] of surfaces) mat.opacity = alpha * alive
    if (m.dial) m.dial.hidden = alive < 0.35
    m.probe.nodes = alive < 0.35 ? [] : nodes
    const q = (t * 4.5) % 1
    const ping = 1 - Math.abs(2 * q - 1)
    tracking.position.z = -ping * d
    amber.position.z = tracking.position.z
    for (const [j, wave] of rings.entries()) {
      const u = (0.2 * j + t * 1.548) % 1
      wave.scale.setScalar(2.56 + u * (d - 2.56))
      wave.material.opacity = 0.119 + 0.396 * u
    }
  })
  const adjust = (deg, which = 0) => {
    const samples = lookTimes.map((t) => observe(deg, t))
    const obs = samples[which]
    const {
      x,
      z,
      vx,
      vz,
      projection: [px, pz],
      radial,
      range,
      bearing
    } = obs
    d = range
    original.visible = which !== 0
    instants.forEach(({ object, band }, j) => {
      band.visible = j === which
      object.scale.setScalar(j === which ? 1.47 : 0.83)
      object.material.color.set(j === which ? C.ice : C.white)
    })
    blue.rotation.y = turn.rotation.y = -rad(deg)
    blue.position.set(x, 0, z)
    blue.travel(pace * obs.seconds)
    hub.position.z = -pace * obs.seconds
    vMark.position.z = hub.position.z - 3.25
    rays.rotation.y = -bearing
    extension.scale.z = (d + 4.3) / 19.932
    const base = [x, level, z]
    const s = 3.25 / pace
    const full = [x + s * vx, level, z + s * vz]
    const foot = [x + s * px, level, z + s * pz]
    ray(emitter, base)
    // When the two arrows coincide in plan, separate them vertically
    // by the width of the two shafts. Their horizontal lengths stay exact.
    const lift = 0.058 + 0.12 * (1 - ease(obs.tangent / 2))
    const cap = [foot[0], level + lift, foot[2]]
    plumb(cap, full)
    speed(base, full)
    parallel([x, level + lift, z], cap)
    end.position.copy(V(cap))
    marks.position.copy(V(base)).lerp(V(emitter), 0.579)
    measure.caption = f(radial) + ' m/s'
    aperture.caption = f(d) + ' m'
    m.dial = { at: pivot, value: deg }
    m.probe = {
      target: which,
      home: 0,
      value: deg,
      count: lookTimes.length,
      nodes,
      choices: lookTimes.map((t) => (t === 0 ? '初始时刻' : '+' + f(t, 3) + ' s')),
      description: '同一辆车沿原方向匀速前进'
    }
    m.trace = {
      title: '目标速率不变，观测方向随位置变化',
      head: ['时间 / s', '斜距 / m', '夹角 / °', '径向 / m/s'],
      rows: samples.map((o) => [f(o.seconds, 3), f(o.range, 3), f(o.viewAngle, 2), f(o.radial, 3)]),
      selected: which,
      note: '白车静止，初始间距 12 m。蓝车每隔 0.125 秒前行 1 米。每次重新连接两个测点，把速度投影到当下的视线。正值表示远离，负值表示接近。90° 横穿时，瞬时径向速度为零，半秒后两点间距增加 0.649 米。'
    }
    return report(
      m,
      [
        ['目标速率', f(pace) + ' m/s'],
        ['当前夹角', f(obs.viewAngle, 2) + '°'],
        ['径向速度', f(radial) + ' m/s']
      ],
      'vᵣ = (v · r) / ‖r‖ = 8 × cos(' + f(obs.viewAngle, 2) + '°)',
      [
        ['速度', azure],
        ['径向分量', C.amber],
        ['视线', C.white]
      ]
    )
  }
  m.adjust = adjust
  adjust(degrees, timeIndex)
  direct(
    m,
    [0, [23.175, 4.251, 4.853], [-0.119, 1.692, 5.351]],
    [0.196, [24.789, 8.879, 8.692], [0.088, 1.114, 4.936]],
    [0.419, [23.467, 19.795, 7.152], [1.673, 1.058, 4.469]],
    [0.667, [19.671, 26.023, 6.637], [1.969, 1.058, 4.151]],
    [1, [15.837, 30.777, 6.111], [1.747, 0.836, 4.054]]
  )
  return m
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
// Two identical linear scales and a 10x enlargement of just the first
// tenth of one of them. Constant section throughout: no heights or areas
// represent rates. The fractional terminal plate is cut to its actual size.
function claims(k, channel = 0) {
  const m = exhibit([-2.936, 24.678, 19.968], [0, 1.253, 0.383])
  m.angle = 31.586
  const g = m.root
  cyclorama(m)
  const metal = group(g)
  const data = rateIndex(k, channel)
  const nx = 100,
    pitch = 0.206,
    w = nx * pitch,
    start = -w / 2
  const graphite = paint(0x232424, 0.681, 0.289)
  const bronze = paint(0x937251, 0.912, 0.287)
  const chrome = paint(0x989795, 0.93, 0.291)
  const black = paint(0x111212, 0.433, 0.506)
  const glacier = 0x9cd7cf,
    ivory = 0xf5d5a9
  const rowA = -4.721,
    rowB = -1.618,
    rowC = 4.814
  const columns = [],
    spines = [],
    grooves = [],
    marks = []
  // Each blade has a lit centre, shaped end caps, a darker upright where
  // the light enters the base, and a bright return on the other side.
  function rail(z, units, tone, enlarged = false) {
    const h = 1.131
    const rim = ink(tone, 0.946)
    for (const sign of [-1, 1]) {
      box(metal, [0, 0.261, z + sign * 0.581], [w + 0.417, 0.098, 0.073], chrome, 0.022)
      box(metal, [0, 0.119, z + sign * 0.519], [w + 0.388, 0.042, 0.082], bronze, 0.016)
      box(metal, [sign * (w / 2 + 0.129), 0.256, z], [0.183, 0.257, 1.256], graphite, 0.057)
      for (const edge of [-1, 1])
        cyl(metal, [sign * (w / 2 + 0.122), 0.394, z + edge * 0.396], 0.037, 0.025, chrome, 14)
    }
    box(metal, [0, 0.185, z], [w + 0.244, 0.267, 1.187], graphite, 0.071)
    box(metal, [0, 0.312, z], [w, 0.058, 1.013], black, 0.017)
    shadow(g, [0, 0.018, z], w * 1.469, 3.619, 0.867)
    const tint = new T.Color(tone).multiplyScalar(0.283)
    for (let j = 0; j < nx; j++) {
      const a = start + j * pitch
      const cut = clamp(units - j)
      // The complete rail remains engraved past the measured endpoint.
      grooves.push([
        [a, 0.358, z],
        [a, 0.36, z + 0.483]
      ])
      if (j % 10 === 0)
        grooves.push([
          [a, 0.348, z - 0.529],
          [a, 0.35, z + 0.544]
        ])
      if (cut > 0) {
        const span = pitch * cut
        const u = a + span / 2
        const thickness = span * 0.746
        columns.push([[u, 0.356 + h / 2, z], [thickness, h, 1.073], tint])
        spines.push([[u, 0.356 + h / 2, z + 0.516], [thickness * 0.644, h, 0.046], tone])
        columns.push([[u, 0.449, z], [span * 0.917, 0.204, 1.013], 0x514233])
        spines.push([[u, 0.362 + h, z], [thickness, 0.042, 1.093], tone])
      }
      const d = j % 10 === 0 ? 0.474 : j % 5 === 0 ? 0.301 : 0.161
      marks.push([
        [a, 0.047, z + 0.713],
        [a, 0.047, z + 0.713 + d]
      ])
    }
    marks.push([
      [w / 2, 0.047, z + 0.713],
      [w / 2, 0.047, z + 1.187]
    ])
    const endpoint = start + units * pitch
    box(metal, [endpoint, 0.936, z], [0.022, 1.206, 1.086], rim)
    // The light ribbon defines the exact extent. Fine open joints between
    // adjacent plates allow the eye to distinguish single divisions.
    box(metal, [(start + endpoint) * 0.5, 1.532, z + 0.544], [units * pitch, 0.032, 0.041], rim)
    box(metal, [(start + endpoint) * 0.5, 0.382, z + 0.553], [units * pitch, 0.023, 0.019], rim)
    const end = group(g, [endpoint, 1.59, z])
    marker(end, [0, 0.073, 0], 0.068, tone)
    if (z !== rowB) {
      for (let i = 0; i <= 10; i++) {
        const x = start + (i * w) / 10
        typeOnPlane(g, String(enlarged ? i : i * 10), [x, 0.043, z + 1.554], 1.259, C.white, 0.937)
      }
    }
    return end
  }
  const reference = rail(rowA, 100, ivory)
  const low = rail(rowB, data.index, glacier)
  const measured = rail(rowC, data.tenths, glacier, true)
  batchMeshes(metal)
  cells(g, columns, 1, { lit: true })
  cells(g, spines, 0.874)
  lines(g, grooves, C.gray, 0.46)
  lines(g, marks, C.white, 0.831)

  // The two leaders terminate precisely at 0 and 10, not at the rate.
  const lensEdges = []
  for (const j of [0, 1]) {
    const x = start + (j * w) / 10
    const left = [x, 0.061, rowB + 1.313]
    const right = [start + j * w, 0.061, rowC - 0.976]
    lensEdges.push([left, right])
    for (const pos of [left, right]) {
      marker(g, pos, 0.059, C.white)
      ring(g, pos, 0.106, 0.016, C.white)
    }
  }
  const [a, b] = lensEdges
  stroke(g, [a[1], a[0], b[0], b[1]], C.white, 0.734)
  surface(g, 1, 1, (u, v) => lensEdges[u][v], ink(C.ice, 0.034))
  typeOnPlane(g, '×10', [-7.731, 0.078, 1.76], 2.48, C.white, 0.856)
  // An independent cursor links the two endpoints across the enlargement.
  const short = [start + data.index * pitch, 0.118, rowB + 0.779]
  const full = [start + data.tenths * pitch, 0.118, rowC - 0.705]
  const link = stroke(g, [short, full], glacier, 0.891, 0.123)
  link.material.dashSize = 0.109
  const light = marker(g, short, 0.083, glacier)
  const tip = group(g, full)
  ring(tip, [0, 0.03, 0], 0.177, 0.027, glacier)
  m.animate((t) => {
    light.visible = t > 0.037 && t < 0.731
    light.position.copy(V(short)).lerp(V(full), ease((t - 0.047) / 0.583))
  })
  m.label(reference, '对照组 100', ivory, [-34, -14])
  m.label(low, 'Waymo ' + f(data.index, 1), glacier, [-47, -10])
  m.label(measured, '放大 10 倍', C.white, [-35, -11])
  pinRow(m, [0, 1], 25)
  direct(
    m,
    [0, [-13.821, 5.437, 16.244], [-4.862, 0.677, -0.618]],
    [0.257, [2.786, 22.49, 24.901], [0.076, 0.716, -0.025]],
    [0.436, [0.326, 26.845, 19.311], [0.137, 0.716, 0.156]],
    [0.59, [2.276, 19.413, 14.573], [-1.28, 0.606, 2.835]],
    [0.729, [2.804, 16.869, 13.11], [-0.682, 0.593, 3.067]],
    [1, [-3.714, 21.612, 25.726], [0.024, 0.652, 0.03]]
  )
  m.probe = {
    target: channel,
    home: 0,
    value: k,
    nodes: [],
    count: kind.length,
    choices: kind,
    description: '比较哪一类第三方责任理赔'
  }
  m.trace = {
    title: '各自的人类驾驶对照组为 100',
    head: ['人类对照组', '类别', '相对减少', '相对值'],
    rows: kind.flatMap((type, t) =>
      cohorts.map((name, i) => {
        const r = rateIndex(i, t)
        return [name, type, f(r.percent, 1) + '%', f(r.index, 1)]
      })
    ),
    selected: channel * 3 + k,
    note: '数据来自 2026 年 12 月 10 日 Waymo 公布的 Swiss Re 研究摘要，选用表中前三组。每一行独立归一化，相对值等于 100 乘以该行两组理赔率之比。长条表示比值，不能按长度反推实际案件数。不同类别会涉及同一事故，不能相加。'
  }
  return report(
    m,
    [
      ['无人英里', '2.207 亿'],
      ['相对值', f(data.index, 1)],
      ['相对减少', f(data.percent, 1) + '%']
    ],
    '100 × (1 − ' + f(data.percent, 1) + '%) = ' + f(data.index, 1),
    [
      ['人类对照', ivory],
      ['Waymo', glacier]
    ]
  )
}
export function waymodriver(step, v, { target } = {}) {
  return [suite, radialVelocity, operations, claims][step](v[step], target)
}
