import { DoubleSide } from '../../assets/vendor/three.js'
import {
  C,
  V,
  paint,
  ink,
  group,
  box,
  cyl,
  shadow,
  marker,
  ring,
  stroke,
  bar,
  lines,
  ribbon,
  arrow,
  ease,
  clamp,
  batchMeshes,
  surface,
  pipe
} from '../engine/geometry.js'
import { counter } from '../engine/press.js'
import { sweep, typeOnPlane } from '../engine/diagram.js'
import { f, report, viewCone } from '../engine/illustrate.js'
import { direct, exhibit } from '../engine/stage.js'
import { vehicle, ghost } from '../engine/vehicle.js'
import { junction, cyclist } from '../engine/street.js'
import { arcade } from '../engine/arcade.js'
import { tracks } from '../audio/timing.js'
import { roundedMap, laneBlockage, waypointText } from './experiments.js'
import { pair, residual, historySamples, stripFrame } from './lettering.js'
import { pinRow } from './callouts.js'

// Move the stamps, rather than the point of view, as the history changes.
// The right edge of the tape, marked zero, stays fixed to today's camera.
function memory(speed) {
  const m = exhibit([24.289, 9.594, 9.763], [-0.247, 1.572, 5.31])
  m.angle = 34.998
  const g = m.root
  arcade(m)
  vehicle(g)
  const past = ghost(g, C.ice)
  const steel = paint(0xbdbeb9, 0.912, 0.229)
  const black = paint(0x141616, 0.499, 0.336)
  const brass = paint(0xbc8747, 0.668, 0.208)
  const height = 2.108
  const offset = 0.015
  const spans = group(g)
  const fixed = group(g, [offset, height, 0])
  for (const sign of [-1, 0, 1]) {
    const pts = viewCone(
      spans,
      [0, 1.408, -0.29],
      0.619 * sign,
      sign ? 5.814 : 7.028,
      sign ? 0.853 : 0.776,
      sign ? C.ice : C.mint,
      sign ? 0.055 : 0.116
    )
    stroke(spans, [pts[0], pts[1]], sign ? C.ice : C.mint, 0.615)
  }
  const tape = group(g, [offset, height, 0])
  const span = box(tape, [0, 0, 0], [0.084, 0.119, 1], black, 0.029)
  const glint = box(tape, [0.066, 0.031, 0], [0.016, 0.019, 1], steel)
  const stripe = box(tape, [0.056, -0.026, 0], [0.009, 0.014, 1], ink(C.amber))
  const ticks = []
  for (let i = 1; i <= 60; i++) {
    const h = i % 4 === 0 ? 0.161 : 0.103
    ticks.push([
      [0.042, 0.042, i / 4],
      [0.042, h, i / 4]
    ])
  }
  const register = lines(tape, ticks, C.white, 0.727)
  bar(g, [0, 1.47, 0], [0, height, 0], 0.013, steel)
  cyl(fixed, [0, 0, 0], 0.093, 0.234, brass)
  marker(fixed, [0, 0.126, 0], 0.055, C.white)
  pinRow(m, [0, 1, 2], 30)
  const dot = marker(g, [0.089, height, 0], 0.056, C.white)
  const stations = Array.from({ length: 3 }, (_, i) => {
    const carriage = group(g)
    const point = group(carriage, [offset, height, 0])
    box(point, [0, 0.029, 0], [0.213, 0.297, 0.197], brass, 0.049)
    bar(point, [0, 0.156, 0], [0, 0.351, 0], 0.021, steel)
    const thumb = marker(point, [0, 0.368, 0], i ? 0.072 : 0.101, i ? C.amber : C.white)
    if (!i) ring(point, [0, 0.37, 0], 0.22, 0.026, C.amber)
    stroke(
      carriage,
      [
        [0, 0.053, 0],
        [0, height - 0.134, 0]
      ],
      C.white,
      0.76,
      0.132
    )
    ring(carriage, [0, 0.061, 0], 0.214, 0.037, C.amber)
    stroke(
      carriage,
      [
        [-0.934, 0.074, 0],
        [0.943, 0.074, 0]
      ],
      C.amber,
      0.728
    )
    m.label(thumb, '', C.amber, [-42, -15])
    return { carriage, thumb, label: m.labels.at(-1) }
  })
  direct(
    m,
    [0, [12.438, 4.947, 9.357], [0, 1.435, 2.594]],
    [0.29, [14.692, 6.394, 5.046], [0, 1.319, 2.377]],
    [0.45, [19.688, 7.871, 4.579], [0, 1.302, 4.08]],
    [0.703],
    [1, [15.227, 16.973, 17.228], [-0.443, 0.547, 4.798]]
  )
  let start
  m.animate((t) => {
    dot.position.z = start * (1 - ease(t / 0.881))
  })
  m.adjust = (value) => {
    const rows = historySamples(value)
    start = rows[0].pos[1]
    past.position.z = start
    past.travel(-start, 0)
    for (const o of [span, glint, stripe]) {
      o.position.z = start / 2
      o.scale.z = start + 0.013
    }
    register.geometry.setDrawRange(0, Math.floor(start * 4 + 1e-6) * 2)
    rows.forEach(({ text, pos }, i) => {
      const { label, carriage } = stations[i]
      carriage.position.z = pos[1]
      label.caption = '(' + text + ')'
      label.offset[1] = -9
    })
    m.handle = { at: stations[0].thumb, axis: V([0, 0, 1.5]), value }
    m.trace = {
      title: '历史位置在当前车身坐标系中的写法',
      head: ['时刻 / s', '速率 / m/s', '沿车头 / m', '原始文本'],
      rows: rows.map((r) => [f(r.t, 1), f(value), f(-r.pos[1]), r.text]),
      selected: 0,
      note: '原点是当前车心。向前为正，向左为正。这里假设沿直线匀速行驶，前向距离是速度乘以相对于现在的时间。零时刻的坐标为 (0,0)，不写入三个历史采样。'
    }
    return report(
      m,
      [
        ['取样间隔', '0.5 s'],
        ['相邻距离', f(0.5 * value) + ' m'],
        ['最早位置', f(-start) + ' m']
      ],
      'T = [' + rows.map((r) => '(' + r.text + ')').join(', ') + ']',
      [
        ['历史位置', C.amber],
        ['相机视场', C.ice]
      ]
    )
  }
  m.adjust(speed)
  return m
}

// The chart reads left-to-right. Rotate both sets of road points by
// 90 degrees and translate, without rescaling the two axes separately.
const plot = ([x, z], h = 0.032) => [-z - 8.928, h, x - 5.035]
function chassis(m) {
  const g = m.root
  const steel = paint(0x8c8f8e, 0.937, 0.214)
  const black = paint(0x222427, 0.63, 0.375)
  const brass = paint(0xb58049, 0.853, 0.221)
  const paper = paint(0x151616, 0.46, 0.48)
  sweep(g, [0, -1.831, 2.379], 19.597, 0.29)
  box(g, [0, -1.152, 2.856], [25.64, 0.97, 13.745], black, 0.434)
  box(g, [0, -1.31, 2.856], [25.613, 0.071, 13.724], brass, 0.031)
  box(g, [0, -0.777, 2.856], [25.719, 0.341, 13.841], steel, 0.146)
  box(g, [0, -0.511, 2.856], [25.525, 0.54, 13.581], black, 0.252)
  box(g, [0, -0.214, 0], [24.789, 0.356, 6.963], steel, 0.164)
  box(g, [0, -0.065, 0], [24.617, 0.119, 6.769], paper, 0.047)
  shadow(g, [0, -1.823, 2.856], 35.717, 19.863, 0.863)
  const pitch = []
  const axes = []
  for (let x = -3; x <= 21; x++) {
    const a = x - 8.928
    for (let i = 0; i <= 10; i++) {
      const k = a + i * 0.1
      if (k > 12) continue
      for (const s of [-1, 1])
        pitch.push([
          [k, 0.006, s * 3.238],
          [k, 0.006, s * (i === 0 ? 2.996 : 3.124)]
        ])
    }
    axes.push([
      [a, 0.004, -2.934],
      [a, 0.004, 2.992]
    ])
    if (x % 5 === 0) typeOnPlane(g, String(x), [a, 0.01, -2.57], 1.134, C.gray, 0.856)
  }
  for (let i = -3; i < 3; i++)
    axes.push([
      [-12, 0.004, i - 0.035],
      [12, 0.004, i - 0.035]
    ])
  lines(g, pitch, C.white, 0.596)
  lines(g, axes, C.ice, 0.179)
  for (const z of [3.741, 9.232]) {
    bar(g, [-12.134, -0.074, z], [12.128, -0.074, z], 0.107, steel, 24)
    for (const sign of [-1, 1]) {
      box(g, [sign * 12.009, -0.094, z], [0.541, 0.42, 0.496], black, 0.068)
      cyl(g, [sign * 12.009, 0.122, z], 0.078, 0.026, brass, 18)
    }
  }
  for (const x of [-11.827, 3.481])
    for (const z of [4.387, 8.564]) {
      box(g, [x, -0.162, z], [0.81, 0.202, 0.113], brass, 0.051)
    }
  for (const x of [-11.233, 3.057]) {
    box(g, [x, 0.375, 6.519], [0.621, 1.22, 2.574], black, 0.169)
    box(g, [x, 0.896, 6.593], [0.622, 0.34, 1.247], steel, 0.109)
    cyl(g, [x, 0.864, 6.3], 0.4, 0.861, brass, 48).rotation.z = Math.PI / 2
    for (const z of [5.424, 7.548]) cyl(g, [x, 1.021, z], 0.113, 0.16, steel, 36)
  }
  return { steel, brass, black, paper }
}

function errorCell(m, { steel, brass, black, paper }, r) {
  const g = group(m.root, [8.336, 0.118, 6.428])
  const size = 3.774
  box(g, [0, -0.124, 0], [5.931, 0.491, 4.9], black, 0.192)
  box(g, [0, 0.104, 0], [5.821, 0.122, 4.792], steel, 0.054)
  box(g, [0, 0.204, 0], [5.743, 0.169, 4.704], paper, 0.082)
  const grid = [],
    border = []
  const disk = group(g, [0, 0.292, 0])
  for (let i = 0; i <= 10; i++) {
    const a = size * (i / 10 - 0.5),
      k = size * 0.5
    const arr = i === 0 || i === 10 ? border : grid
    arr.push(
      [
        [a, 0, -k],
        [a, 0, k]
      ],
      [
        [-k, 0, a],
        [k, 0, a]
      ]
    )
  }
  lines(disk, grid, C.ice, 0.253)
  lines(disk, border, C.white, 0.847)
  for (const sign of [-1, 1]) {
    cyl(disk, [sign * 2.337, 0.034, 0], 0.114, 0.075, brass, 24)
    for (const z of [-1.974, 1.974]) cyl(disk, [sign * 2.46, 0.009, z], 0.079, 0.022, steel, 24)
  }
  const pos = [size * r.cell[0], 0.097, -size * r.cell[1]]
  const o = [0, 0.097, 0]
  const d = [pos[0], 0.097, 0]
  stroke(disk, [o, d, pos], C.white, 0.79, 0.044)
  bar(disk, o, pos, 0.035, ink(C.amber))
  ring(disk, o, 0.249, 0.019, C.amber)
  marker(disk, o, 0.109, C.amber)
  marker(disk, pos, 0.106, C.mint)
  ring(disk, pos, 0.173, 0.019, C.mint)
  m.label([8.3, 0.532, 9.14], '边长 ' + f(100 * r.scale, 0) + ' cm', C.white, [-43, 14])
}
function graphText(places, point = 11) {
  const m = exhibit([2.745, 36.58, 29.652], [0.087, 0.359, 3.69])
  m.angle = 27.328
  const g = m.root
  const map = roundedMap(places)
  const { raw, points, tokens, errors } = map
  const i = Math.min(point, points.length) - 1
  const r = residual(map, i)
  const materials = chassis(m)
  const ref = raw.map((p) => plot(p, 0.081))
  const code = points.map((p) => plot(p, 0.128))
  ribbon(g, ref, 0.237, C.mint, 0.479)
  stroke(g, ref, C.mint, 0.966)
  ribbon(g, code, 0.069, C.amber, 0.968)
  const nodes = []
  for (const [j, p] of code.entries()) {
    const object = marker(g, p, j === i ? 0.164 : 0.086, C.amber)
    nodes.push({ object, index: j + 1 })
    marker(g, ref[j], 0.061, C.mint)
    stroke(g, [p, ref[j]], C.white, 0.811)
    if (j % 7 === 2 && j !== i) arrow(g, p, code[j + 1], C.amber, 0.041)
  }
  const x = code[i][0]
  const readhead = group(g, [x, 0, 0])
  const { brass, steel } = materials
  for (const sign of [-1, 1]) {
    box(readhead, [0, 0.143, sign * 3.404], [0.654, 0.37, 0.517], steel, 0.072)
    box(readhead, [0, 0.339, sign * 3.404], [0.598, 0.057, 0.369], brass, 0.028)
    cyl(readhead, [0, 0.397, sign * 3.404], 0.113, 0.113, steel, 22)
  }
  bar(readhead, [0, 0.464, -3.45], [0, 0.464, 3.45], 0.032, brass)
  const pin = [x, 0.492, code[i][2]]
  ring(g, pin, 0.402, 0.042, C.white)
  ring(g, [x, 0.486, pin[2]], 0.564, 0.019, C.amber)
  stroke(g, [pin, code[i]], C.white)
  m.label([x, 0.421, -3.404], '#' + (i + 1) + '   ' + pair(raw[i], 4), C.mint, [-57, 1])
  pinRow(m, [0], 15)
  const head = group(g, [-4.088, 1.534, 6.428])
  head.scale.set(1.054, 1.065, 1.055)
  const line = counter(head, [0, 0, 0])
  errorCell(m, materials, r)
  const text = tokens[i]
  const prev = places ? roundedMap(places - 1).tokens[i] : text
  const take = tracks.emma[1]
  const start = take.lines[places][0] - take.start
  const path = marker(g, ref[0], 0.113, C.white)
  m.animate((t) => {
    const seconds = t * (take.stop - take.start) - start
    line(text, prev, seconds < 0 ? 1 : seconds / 0.734)
    const u = clamp(t * 1.031) * (ref.length - 1)
    const j = Math.min(Math.floor(u), ref.length - 2)
    path.position.copy(V(ref[j])).lerp(V(ref[j + 1]), u - j)
  })
  direct(
    m,
    [0, [-3.29, 22.41, 15.701], [-1.499, 0.137, -0.066]],
    [0.282],
    [0.487],
    [0.649, [-0.628, 37.29, 24.971], [0.039, 0.614, 3.316]],
    [0.779, [0.138, 36.676, 25.122], [0.073, 0.577, 3.612]],
    [1, [2.716, 26.629, 20.724], [1.55, 0.394, 4.449]]
  )
  m.probe = {
    home: 11,
    target: i + 1,
    value: places,
    count: points.length,
    nodes,
    description: '选取路网中的路点'
  }
  m.trace = {
    title: '从原坐标读到印出的文字',
    head: ['路点', '原值 / m', '文字 / m', '误差 / cm'],
    rows: raw.map((p, j) => [j + 1, pair(p, 4), tokens[j], f(100 * errors[j], 3)]),
    selected: i,
    note: '坐标顺序为前向、左向，向右与向上为正。原值显示四位小数，计算时保留完整精度。方格中央的金点是读回的位置。格宽跟随小数位数变化，白色折线沿两根轴量出误差，斜边是真实的平面距离。'
  }
  return report(
    m,
    [
      ['路点数量', points.length],
      ['第 ' + (i + 1) + ' 点误差', f(100 * errors[i], 2) + ' cm'],
      ['单轴上界', f(50 * r.scale, 1) + ' cm']
    ],
    '(' + pair(raw[i], 4) + ') → (' + text + ')',
    [
      ['原始路点', C.mint],
      ['读回位置', C.amber]
    ]
  )
}

// The foot, not the orange body, is the widest part. Its inner edge is
// exactly at half the chosen gap. The reading changes with the two feet.
function barricade(g, side, z) {
  const root = group(g, [0, 0, z])
  const footing = paint(0x212121, 0.046, 0.723)
  const lip = paint(0x343230, 0.17, 0.62)
  const orange = paint(0xee531c, 0.001, 0.36, { emissive: 0x481209 })
  const tape = paint(0xe1ddcf, 0.353, 0.257, { emissive: 0x27231d })
  const wall = group(root)
  const radius = (y) => 0.159 - (y - 0.084) * 0.184
  for (let i = 0; i < 3; i++) {
    const x = side * (0.2 + i * 0.443)
    const p = group(wall, [x, 0.006, 0])
    for (const s of [-1, 1])
      for (const k of [-1, 1]) {
        box(p, [s * 0.156, 0.015, k * 0.156], [0.073, 0.03, 0.073], footing, 0.007)
        cyl(p, [s * 0.148, 0.07, k * 0.148], 0.023, 0.019, lip, 12)
        cyl(p, [s * 0.148, 0.08, k * 0.148], 0.012, 0.007, footing, 12)
      }
    box(p, [0, 0.039, 0], [0.4, 0.059, 0.4], footing, 0.017)
    box(p, [0, 0.055, 0], [0.39, 0.014, 0.39], lip, 0.006)
    cyl(p, [0, 0.086, 0], 0.166, 0.043, footing, 42, 0.184)
    cyl(p, [0, 0.123, 0], 0.162, 0.023, orange, 42, 0.171)
    for (const [start, stop, mat] of [
      [0.086, 0.283, orange],
      [0.283, 0.405, tape],
      [0.405, 0.487, orange],
      [0.487, 0.59, tape],
      [0.59, 0.732, orange]
    ]) {
      const extra = mat === tape ? 0.002 : 0
      cyl(p, [0, (start + stop) / 2, 0], radius(stop) + extra, stop - start, mat, 44, radius(start) + extra)
    }
    cyl(p, [0, 0.728, 0], 0.047, 0.039, orange, 32)
    cyl(p, [0, 0.75, 0], 0.036, 0.006, footing, 32)
    shadow(root, [x, 0.022, 0], 0.751, 0.835, 0.63)
  }
  batchMeshes(wall)
  wall.children.forEach((o) => {
    o.castShadow = true
    o.receiveShadow = true
  })
  return root
}
function closed(open) {
  const m = exhibit([1.89, 7.916, 5.093], [-0.075, 0.646, -4.364])
  m.angle = 36.243
  const g = m.root
  const cross = -7.923
  junction(g, { z: -21.372, center: -1.214, details: true, planting: false })
  vehicle(g, [-0.934, 0.004, -1.143])
  cyclist(g, [1.018, 0.004, -2.533]).rotation.y = Math.PI / 2
  const y = 1.262
  const uprights = [-1, 1].map((sign) => {
    const root = barricade(g, sign, cross)
    const o = [0, y, 0]
    const toe = [0, 0.042, 0]
    stroke(root, [toe, o], C.white, 0.838, 0.051)
    stroke(root, [toe, [0, 0.042, 3.313]], C.white, 0.854, 0.093)
    const dot = marker(root, o, sign === 1 ? 0.079 : 0.052, sign === 1 ? C.white : C.amber)
    ring(root, o, 0.153, 0.026, C.amber)
    ring(root, toe, 0.105, 0.018, C.amber)
    return { sign, root, dot }
  })
  const rule = cyl(g, [0, y, cross], 0.016, 1, ink(C.amber))
  rule.rotation.z = Math.PI / 2
  const follower = marker(g, [0, y, cross], 0.054, C.white)
  m.label([0, y, cross], '', C.amber, [-30, -6])
  pinRow(m, [0], 19)
  const tag = m.labels.at(-1)
  const sample = laneBlockage(open)
  const spans = sample.map(({ width }, i) => {
    const z = i ? -6.624 : -5.292
    const base = group(g, [0, 0.074, z])
    const mark = ink(C.mint)
    const layer = ink(C.mint, 0.247)
    box(base, [0, 0.02, 0], [width, 0.003, 0.431], layer)
    const line = cyl(base, [0, 0.057, 0], 0.018, width, mark, 12)
    line.rotation.z = Math.PI / 2
    for (const sign of [-1, 1]) {
      box(base, [(sign * width) / 2, 0.059, 0], [0.035, 0.052, 0.429], mark)
    }
    const at = group(base, [((i ? 1 : -1) * width) / 2, 0.054, 0])
    m.label(at, '', C.mint, i ? [19, 8] : [-91, -7])
    return { mark, layer, tag: m.labels.at(-1) }
  })
  direct(
    m,
    [0, [4.149, 1.672, 0.784], [0.521, 0.774, -4.381]],
    [0.162, [4.418, 1.916, 1.767], [0.429, 0.821, -4.333]],
    [0.344, [2.183, 5.633, 4.383], [0, 0.623, -4.952]],
    [0.472],
    [0.649, [2.125, 6.331, -0.156], [0.008, 0.439, -6.41]],
    [0.814, [1.343, 7.456, 0.783], [0, 0.331, -6.231]],
    [1, [-0.768, 9.512, 2.47], [0, 0.185, -4.614]]
  )
  let current
  m.animate((t) => {
    follower.visible = t > 0.12 && t < 0.502
    follower.position.x = current * (ease((t - 0.12) / 0.401) - 0.5)
    // Stay with the rider before bringing the two measurements on.
    for (const s of spans) s.tag.hidden = t < 0.284
  })
  m.adjust = (value) => {
    const lane = laneBlockage(value)
    const name = ['小客车', '自行车']
    for (const { sign, root } of uprights) root.position.x = (sign * value) / 2
    current = value
    rule.scale.y = value
    tag.caption = f(value) + ' m'
    m.handle = { at: uprights[1].dot, axis: V([0.5, 0, 0]), value }
    spans.forEach(({ mark, layer, tag }, i) => {
      const { pass } = lane[i]
      const color = pass ? C.mint : C.hot
      mark.color.set(color)
      layer.color.set(color)
      tag.caption = name[i] + ' ' + (pass ? '容纳' : '不足')
      tag.color = color
    })
    const exact = (v) => Math.abs(v) < 1e-9
    const gapText = (v) => (exact(v) ? '等宽' : (v < 0 ? '缺 ' : '余 ') + f(Math.abs(v)) + ' m')
    m.trace = {
      title: '在同一对锥桶之间分别比较两种宽度',
      head: ['对象', '宽度 / m', '开口 / m', '几何余量 / m'],
      rows: lane.map(({ width, clearance }, i) => [
        name[i],
        f(width),
        f(value),
        (clearance > 0 ? '+' : '') + f(clearance)
      ]),
      selected: 0,
      note: '两条虚线取自左右锥桶底座的内缘。宽度条放在同一中心线上，分别比较，两个对象不用同时通过。等宽也计入几何可容纳，没有为运动、后视镜或安全间隔预留余量。'
    }
    return report(
      m,
      [
        ['汽车', gapText(lane[0].clearance)],
        ['自行车', gapText(lane[1].clearance)],
        ['宽度足够', lane.filter((o) => o.pass).length + ' 类']
      ],
      '几何余量 = 开口宽度 − 对象宽度',
      [
        ['宽度足够', C.mint],
        ['宽度不足', C.hot]
      ]
    )
  }
  m.adjust(open)
  return m
}

// A physical reading table. A point is located first on the map, then
// repeated on a vertical pin. Height encodes sequence only. Two legs may
// coincide on the ground after an exchange, so give each a separate rise.

function template(m, onRoad) {
  const g = m.root
  const blocks = group(g)
  const graphite = paint(0x101112, 0.72, 0.359)
  const silver = paint(0x939188, 0.907, 0.282)
  const plated = paint(0xaa8358, 0.852, 0.258)
  const black = paint(0x17181a, 0.285, 0.531)
  sweep(g, [0, -2.348, 1.7], 28.541, 0.14)
  const sample = (u) => -3.531 + u * 30.96
  const strip = (r, a, y, h, mat) => {
    const t = surface(blocks, 154, 1, (u, v) => onRoad(sample(u), v ? a : r, v ? h : y), mat, true)
    mat.side = DoubleSide
    return t
  }
  strip(-2.096, 2.096, 0, 0, black)
  const paintwork = [],
    pegs = []
  for (const sign of [-1, 1]) {
    strip(sign * 2.094, sign * 2.169, 0, -0.073, silver)
    strip(sign * 2.169, sign * 2.169, -0.073, -0.247, graphite)
    strip(sign * 2.169, sign * 2.146, -0.247, -0.36, plated)
    strip(sign * 2.146, sign * 2.039, -0.36, -0.959, graphite)
    strip(sign * 2.039, sign * 1.945, -0.959, -1.054, silver)
    strip(sign * 1.824, sign * 1.859, 0.008, 0.008, ink(C.gray))
    for (let j = 0; j < 123; j++) {
      const d = -3.25 + j * 0.25
      paintwork.push([onRoad(d, sign * 1.82, 0.014), onRoad(d, sign * (j % 4 === 1 ? 1.598 : 1.716), 0.014)])
    }
  }
  strip(-1.945, 1.945, -1.054, -1.054, graphite)
  for (const d of [-3.531, 27.429]) {
    const face = (r, high, y, a) =>
      surface(blocks, 1, 1, (u, v) => onRoad(d, (2 * u - 1) * r, v ? y : high), a, d > 0)
    face(2.091, 0, -1, silver)
    face(2.153, -0.24, -0.358, plated)
  }
  for (let i = 0; i < 5; i++) {
    const d = -2.195 + i * 7.04
    const a = onRoad(d, 0, -1.611)
    cyl(blocks, a, 0.719, 1.302, silver, 42, 1.417)
    cyl(blocks, [a[0], -2.164, a[2]], 1.426, 0.233, graphite, 42, 1.493)
    shadow(g, [a[0], -2.322, a[2]], 5.797, 4.82, 0.743)
  }
  for (let i = 0; i < 31; i++) {
    const a = onRoad(sample(i / 31), 0, -2.296)
    shadow(g, a, 5.82, 6.94, 0.247)
    pegs.push([onRoad(i - 3, 0, 0.039), onRoad(i - 2.452, 0, 0.039)])
  }
  lines(g, paintwork, C.white, 0.923)
  lines(g, pegs, C.gray, 0.462)
  batchMeshes(blocks)
}
function decoder(command, swap = 0) {
  const m = exhibit([2.227, 29.642, 40.332], [0.137, 2.648, 4.617])
  m.angle = 33.619
  const g = m.root
  const info = waypointText(command - 1, swap)
  const { tokens, points, hops, order, length } = info
  const { project, yaw, onRoad } = stripFrame(command - 1)
  template(m, onRoad)
  vehicle(g, project([0, 0], 0.003), undefined, yaw)
  const path = points.map((p) => project(p, 0.071))
  const track = [project([0, 0], 0.071), ...path]
  // A reversed hop folds a continuous strip over itself. Construct the
  // eight segments separately. The indexed feet cover the joints.
  for (let j = 0; j < points.length; j++) {
    const changed = order[j] !== j || (j > 0 && order[j - 1] !== j - 1)
    ribbon(g, track.slice(j, j + 2), 0.177, changed ? C.hot : C.mint, 0.511)
  }
  const initial = project([0, 0], 1.714)
  const high = points.map((p, j) => project(p, 2.801 + j * 1.053))
  const curve = Array.from({ length: 113 }, (_, j) => onRoad((25.6 * j) / 112, 0, 0.077))
  pipe(g, curve, 0.028, ink(C.ice, 0.744), 155)
  const basal = paint(0x161717, 0.599, 0.291)
  const gold = paint(0xae8753, 0.877, 0.217)
  const inked = ink(C.white)
  const current = swap ? swap - 1 : 4
  const nodes = []
  const beads = high.map((tip, i) => {
    const foot = path[i],
      h = tip[1],
      prior = i ? high[i - 1] : initial
    const altered = order[i] !== i
    const related = altered || (i > 0 && order[i - 1] !== i - 1)
    const color = related ? C.hot : C.mint
    const mtl = ink(color, 0.937)
    const shaft = cyl(g, [foot[0], h / 2, foot[2]], 0.028, h, gold, 12)
    const block = group(g, foot)
    cyl(block, [0, 0.05, 0], 0.39, 0.162, basal, 32, 0.47)
    ring(block, [0, 0.138, 0], 0.376, 0.044, color)
    const on = marker(block, [0, 0.176, 0], 0.101, C.white)
    const medal = group(g, tip)
    const dot = marker(medal, [0, 0, 0], 0.176, altered ? C.hot : C.amber)
    const compass = ring(medal, [0, -0.125, 0], 0.411, 0.042, C.amber)
    const stem = bar(g, prior, tip, 0.037, mtl)
    const end = V(prior).lerp(V(tip), 0.678)
    const cone = cyl(g, end, 0, 0.502, mtl, 14, 0.126)
    cone.quaternion.copy(stem.quaternion)
    const index = altered ? 0 : Math.min(i + 1, 7)
    nodes.push({ index, object: dot }, { index, object: on })
    return { stem, dot, cone, compass, mtl, altered, on, shaft }
  })

  cyl(g, project([0, 0], 1.61), 0.041, 0.235, gold)
  cyl(g, initial, 0.115, 0.065, inked)
  const head = group(g, [0, 0.295, 11.986])
  head.scale.set(1.419, 1.67, 1.689)
  const digits = counter(head, [0, 0, 0], 12)
  const lamps = Array.from({ length: 8 }, (_, i) => {
    const x = (i - 3.5) * 1.456
    const s = group(head, [x, 0.367, -1.291])
    s.rotation.x = 0.264
    return box(s, [0, 0, 0], [0.866, 0.033, 0.12], ink(C.amber), 0.013)
  })
  m.label(beads[current].dot, '', C.amber)
  const tag = m.labels.at(-1)
  pinRow(
    m,
    [0],
    24,
    beads.map((b) => b.dot)
  )
  const reader = marker(g, [0, 0, 0], 0.208, C.white)
  let last = -2
  m.print = (phase) => {
    const x = phase === null ? current + 1 : clamp(0.02 + phase * 1.098) * 8
    const k = Math.max(0, Math.ceil(x) - 1),
      part = x - k
    digits(tokens[k], tokens[Math.max(0, k - 1)], phase === null ? 1 : part / 0.412)
    reader.visible = phase !== null && x < 8
    reader.position.copy(V(k ? high[k - 1] : initial)).lerp(V(high[k]), ease(part))
    const stamp = k + (phase === null ? 8 : 0)
    if (stamp === last) return
    last = stamp
    beads.forEach(({ mtl, compass, dot, on, shaft }, j) => {
      const focus = j === k
      lamps[j].material.color.set(focus ? C.amber : 0x393933)
      compass.visible = focus
      on.scale.setScalar(focus ? 1.727 : 1)
      dot.scale.setScalar(focus ? 1.48 : 1)
      mtl.opacity = phase === null || j <= k ? 0.947 : 0.273
      shaft.scale.x = shaft.scale.z = focus ? 1.83 : 1
    })
    tag.at = beads[k].dot
    tag.caption = '第 ' + (k + 1) + ' 点'
    tag.color = order[k] !== k ? C.hot : C.amber
  }
  m.print(null)
  direct(
    m,
    [0, [-4.627, 28.741, 39.617], [-0.56, 2.61, 4.381]],
    [0.326],
    [0.637, [3.897, 24.798, 42.21], [-0.219, 2.49, 3.14]],
    [1, [5.676, 29.001, 39.628], [0.065, 2.32, 3.836]]
  )
  m.probe = {
    target: swap,
    home: 0,
    value: command,
    nodes,
    count: 8,
    choices: ['原顺序', ...Array.from({ length: 7 }, (_, i) => '互换 ' + (1 + i) + '、' + (2 + i))],
    description: '调整文本中两个相邻路点的位置'
  }
  const baseline = waypointText(command - 1).length
  m.trace = {
    title: '同一批路点，改变读出的先后顺序',
    head: ['时序', '原序号', '文字 / m', '这一步 / m'],
    rows: tokens.map((text, j) => [j + 1, order[j] + 1, text, f(hops[j], 3)]),
    selected: current,
    note:
      '第一段从原点出发。前向、左向坐标均从文字读回，依次计算平面距离并相加。原顺序共 ' +
      f(baseline, 3) +
      ' 米，当前 ' +
      f(length, 3) +
      ' 米。立柱的高度只表示次序，不计入里程。'
  }
  return report(
    m,
    [
      ['路点数', 8],
      ['最长一段', f(Math.max(...hops)) + ' m'],
      ['总路程', f(length) + ' m']
    ],
    'L = Σ ‖pᵢ − pᵢ₋₁‖₂',
    swap
      ? [
          ['换序路段', C.hot],
          ['原有路段', C.mint]
        ]
      : [
          ['读出顺序', C.amber],
          ['行驶路径', C.mint]
        ]
  )
}

export function emma(i, v, { target } = {}) {
  if (i === 0) return memory(v[0])
  if (i === 1) return graphText(v[1], target)
  if (i === 2) return closed(v[2])
  return decoder(v[3], target)
}
