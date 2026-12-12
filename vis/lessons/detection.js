import {
  C,
  V,
  ink,
  paint,
  box,
  bar,
  stroke,
  lines,
  frame,
  group,
  cloud,
  marker,
  ease,
  samples,
  cyl,
  ring
} from '../engine/geometry.js'
import { direct, exhibit } from '../engine/stage.js'
import { typeOnPlane, sweep } from '../engine/diagram.js'
import { crystal, bed } from '../engine/crystal.js'
import { lorry } from '../engine/truck.js'
import { f, report, tint } from '../engine/illustrate.js'
import { boxMembership, duplicates } from './sensors.js'

// Align the long axis of the labelled truck with the horizontal measuring
// edge of the bench. Its floor is the bottom of the annotation in LiDAR space.
export function toTruck({ center, dimensions, yaw }, [x, y, z]) {
  const dx = x - center[0],
    dy = y - center[1],
    c = Math.cos(yaw),
    s = Math.sin(yaw)
  return [c * dx + s * dy, z - center[2] + dimensions[2] / 2, s * dx - c * dy]
}

export function spans(length, threshold) {
  const a = -0.58,
    b = 1.02,
    half = length / 2
  const first = [a - half, a + half],
    second = [b - half, b + half]
  const shared = [second[0], first[1]],
    either = [first[0], second[1]]
  const iou = duplicates(length, b - a)
  return { first, second, shared, either, iou, suppressed: iou > threshold }
}

// A narrow polished corner describes each measured plane. Give the ends
// mass and keep the roof and the wheels visible through the other faces.
function proposal(g, x, l, w, h, tint, angle = 0) {
  const base = group(g, [x, 0, 0])
  base.rotation.y = angle
  const outline = frame(base, [0, h / 2, 0], [l, h, w], tint, 0.78)
  const face = ink(tint, 0.105)
  const edge = ink(tint, 0.949)
  for (const sign of [-1, 1]) {
    const end = (sign * l) / 2
    box(base, [end, h / 2, 0], [0.013, h, w], face)
    for (const j of [-1, 1]) {
      const side = w * 0.5 * j
      bar(base, [end, 0, side], [end, h, side], 0.024, edge)
      for (const y of [0, h]) {
        box(base, [end - sign * 0.228, y, side], [0.456, 0.038, 0.037], edge)
        box(base, [end, y, side - 0.178 * j], [0.035, 0.038, 0.356], edge)
      }
    }
  }
  return (opacity) => {
    edge.opacity = 0.949 * opacity
    face.opacity = 0.105 * opacity
    outline.material.opacity = 0.78 * opacity
  }
}

function measure(g, { first, second, shared, either }, w) {
  const z = w / 2
  const rear = z + 1.61
  const span = ([a, b], z, colour, thickness, lift) => {
    const len = b - a
    const mid = (a + b) / 2
    crystal(g, [mid, 0.045 + lift / 2, z], [len, lift, thickness], colour, 1.254, 0, 0.842)
    box(g, [mid, lift + 0.046, z + thickness * 0.475], [len, 0.006, 0.012], ink(C.white, 0.73))
  }
  const mono = ink(C.white, 0.678)
  for (const [j, pair] of [first, second].entries()) {
    const color = j ? C.purple : C.mint
    const row = rear + j * 0.461
    for (const end of pair) {
      stroke(
        g,
        [
          [end, 0.046, z],
          [end, 0.046, row]
        ],
        color,
        0.92,
        0.117
      )
      marker(g, [end, 0.046, row], 0.051, color)
    }
    span(pair, row, color, 0.316, 0.236)
    typeOnPlane(g, j ? 'B' : 'A', [pair[0] - 0.524, 0.051, row], 1.073, color, 0.98)
  }
  // One solid brass interval, with contrasting tails. Their combined
  // length is the union, and the middle is exactly the intersection.
  const ruler = rear + 1.306
  for (const x of shared)
    stroke(
      g,
      [
        [x, 0.35, rear - 0.418],
        [x, 0.35, ruler]
      ],
      C.amber,
      0.881,
      0.084
    )
  span(shared, ruler, C.amber, 0.367, 0.184)
  for (const [left, right] of [
    [either[0], shared[0]],
    [shared[1], either[1]]
  ]) {
    box(
      g,
      [(left + right) / 2, 0.119, ruler],
      [right - left, 0.149, 0.367],
      paint(0x575754, 0.515, 0.334),
      0.018
    )
  }
  const ticks = []
  for (let i = 0; i <= Math.floor((either[1] - either[0]) * 10); i++) {
    const x = either[0] + i * 0.1
    ticks.push([
      [x, 0.042, ruler + 0.274],
      [x, 0.042, ruler + (i % 10 === 0 ? 0.528 : i % 5 === 0 ? 0.427 : 0.36)]
    ])
  }
  lines(g, ticks, 0xc7c1b9, 0.729)
  for (const x of either) box(g, [x, 0.038, ruler + 0.46], [0.018, 0.039, 0.39], mono)
  for (const x of shared) box(g, [x, 0.234, ruler], [0.019, 0.025, 0.378], mono)
}

export function nms(packet, target, threshold) {
  const [l, w, h] = target.dimensions
  const info = spans(l, threshold)
  const { first, second, shared, either, iou, suppressed } = info
  const m = exhibit([7.613, 10.352, 12.693], [0.256, 1.139, 1.236]),
    g = m.root
  m.angle = 42.75
  direct(
    m,
    [0, [9.78, 6.716, 11.261], [0.38, 1.718, 0.195]],
    [0.35],
    [0.573, [1.31, 15.614, 8.79], [0.224, 0.692, 1.735]],
    [1, [5.37, 9.112, 13.777], [0.252, 1.18, 1.5]]
  )
  sweep(g, [0, -0.481, 1], 18, 0.201)
  bed(g, [0.106, 0.02, 1.428], 13.926, 8.078, 0.249)
  // This vehicle is an anatomical reference fitted to the label. Its
  // surface is not the reconstructed nuScenes target or a network output.
  lorry(g, [0, 0.033, 0], -Math.PI / 2, [w, h, l])
  const hit = boxMembership(target)
  const returns = packet.points.filter(hit).map((p) => toTruck(target, p))
  const measured = cloud(g, returns, 0xffca91, 0.051, 0.867)
  measured.renderOrder = 3
  const label = frame(g, [0, h / 2, 0], [l, h, w], C.amber, 0.946, 0.147)
  label.material.depthWrite = false
  const retained = proposal(g, -0.58, l, w, h, C.mint)
  const lower = proposal(g, 1.02, l, w, h, C.purple)
  measure(g, info, w)
  m.label([first[0], h + 0.21, -0.32], 'A   0.91 · 保留', C.mint)
  m.label(
    [second[1] - 0.458, h + 0.416, -1.24],
    suppressed ? 'B   0.73 · 抑制' : 'B   0.73 · 保留',
    C.purple,
    [-59, -13]
  )
  const span = ([x, y]) => y - x
  m.label([0.22, 0.051, 5.342], f(span(shared), 3) + ' / ' + f(span(either), 3) + ' m', C.amber, [-26, 23])
  m.animate((t) => {
    retained(0.73 + 0.27 * ease(t * 4))
    lower(suppressed ? 1 - 0.921 * ease((t - 0.367) / 0.091) : 1)
  })
  m.trace = {
    title: '沿车长方向计算交并比',
    head: ['一维区间', '长度 / m'],
    rows: [
      ['单框', f(l, 3)],
      ['中心偏移', f(second[0] - first[0], 1)],
      ['相交', f(span(shared), 3)],
      ['并集', f(span(either), 3)]
    ],
    note:
      '两个示例框的宽、朝向相同，面积比中的宽度约掉。相交长度除以并集长度得到 ' +
      f(iou, 4) +
      '。若超过阈值，就抑制低分框。'
  }
  return report(
    m,
    [
      ['候选框 IoU', f(iou, 3)],
      ['标注长度', f(l, 2) + ' m'],
      ['保留', suppressed ? '1 / 2' : '2 / 2']
    ],
    'IoU ' +
      (suppressed ? '>' : '≤') +
      ' ' +
      f(threshold) +
      '  →  ' +
      (suppressed ? '抑制重复框' : '保留两框'),
    [
      ['交集', C.amber],
      ['高分框', C.mint],
      ['低分框', C.purple]
    ]
  )
}
// The TransFusion head builds query_pos at integer + 0.5. Its predicted
// residual is added in output cells before the bbox coder converts to m.
export function centerAt(offset) {
  const index = 84,
    step = 0.6,
    query = index + 0.5
  const anchor = query * step - 54,
    shift = offset * step
  return { index, step, query, anchor, shift, x: anchor + shift }
}

export function scoreAt(i, j) {
  return 0.93 * Math.exp(-0.29 * (i * i + 0.67 * j * j))
}

// Left: a score surface and a 5x loupe along x. The peak, zeros on
// both scales and the body of the truck are independent of the residual.
function heatmap(g) {
  bed(g, [-0.267, 0, 0.92], 8.211, 9.204, 0.241)
  const tiles = []
  for (let i = -5; i <= 7; i++)
    for (let j = -5; j <= 5; j++) {
      const score = scoreAt(i, j)
      const h = 0.035 + 2.25 * score
      const x = (i - 1.5) * 0.6,
        z = 0.6 * j
      if (score > 0.052)
        crystal(g, [x, h / 2, z], [0.55, h, 0.55], tint(0xcb612b, 0xffd99c, score), 1.21, 0.0, 0.735)
      else tiles.push([[x, h / 2, z], [0.552, h, 0.552], tint(0x232526, 0xe48644, score * 0.67)])
    }
  samples(g, tiles, 1, { edge: 0.21 })
  const peakY = 0.035 + 2.25 * scoreAt(0, 0)
  ring(g, [-0.9, peakY + 0.011, 0], 0.181, 0.042, 0x4d2f16)
  marker(g, [-0.9, peakY + 0.034, 0], 0.054, C.white)
  for (const i of [-4, -2, 0, 2, 4, 6])
    typeOnPlane(g, String(84 + i), [0.6 * i - 0.9, 0.033, 3.483], 0.976, i ? C.gray : C.white, 0.932)
  stroke(
    g,
    [
      [-0.9, 2.165, 0],
      [-0.9, 2.165, 3.193],
      [-0.9, 0.11, 3.193]
    ],
    C.amber,
    0.813,
    0.115
  )
  const ticks = []
  const start = -0.9 - 1.5,
    end = -0.9 + 4.5
  const mono = ink(C.white, 0.735)
  for (let n = -10; n <= 30; n++) {
    const x = n * 0.15 - 0.9,
      depth = n % 10 === 0 ? 0.398 : n % 5 === 0 ? 0.33 : 0.173
    ticks.push([
      [x, 0.038, 4.312],
      [x, 0.038, 4.312 + depth]
    ])
    if (n % 10 === 0)
      typeOnPlane(g, (n / 20).toFixed(1), [x, 0.043, 5.024], 1.178, n === 0 ? C.amber : C.white, 0.922)
  }
  lines(g, ticks, 0xe4e0d5, 0.881)
  box(g, [(start + end) / 2, 0.073, 3.977], [6.205, 0.13, 0.36], paint(0x090b0c, 0.61, 0.482), 0.046)
  box(g, [(start + end) / 2, 0.141, 3.977], [6, 0.008, 0.026], mono)
  box(g, [-0.9, 0.146, 3.94], [0.039, 0.012, 0.766], ink(C.amber))
  const cursor = group(g, [0, 0.218, 3.977])
  crystal(cursor, [0, 0, 0], [0.318, 0.155, 0.545], C.mint, 1.136, 0, 0.855)
  box(cursor, [0, 0.079, 0.221], [0.023, 0.008, 0.385], ink(C.white))
  cyl(cursor, [0, 0.104, -0.06], 0.159, 0.095, paint(0xced1c9, 0.892, 0.236), 48)
  const grip = cyl(cursor, [0, 0.175, -0.06], 0.137, 0.058, ink(C.white), 48)
  ring(cursor, [0, 0.206, -0.06], 0.093, 0.024, 0x4a504c)
  return { cursor, grip }
}

export function decoding(initial) {
  const m = exhibit([-7.151, 11.49, 15.611], [-0.68, 0.456, 0.42]),
    g = m.root
  m.angle = 41.1
  direct(
    m,
    [0, [-6.371, 10.82, 8.942], [-3.727, 0.541, 0.64]],
    [0.29, [-6.144, 11.125, 10.23], [-3.288, 0.56, 1.34]],
    [0.61],
    [1, [-0.397, 11.975, 12.614], [1.503, 1.41, 1.42]]
  )
  sweep(g, [0, -0.42, 0.6], 17, 0.14)
  const left = group(g, [-3.69, 0, -0.01])
  const { cursor, grip } = heatmap(left)
  const right = group(g, [2.968, 0, 0])
  bed(right, [0.307, 0, 0], 5.861, 11.826, 0.241)
  const grid = []
  for (let i = -4; i <= 5; i++)
    grid.push([
      [i * 0.6, 0.022, -5.68],
      [i * 0.6, 0.022, 5.68]
    ])
  for (let i = -9; i <= 9; i++)
    grid.push([
      [-2.438, 0.022, i * 0.6],
      [3.038, 0.022, i * 0.6]
    ])
  lines(right, grid, 0xced4d4, 0.282)
  const bright = ink(C.amber, 0.902)
  box(right, [0, 0.042, 0], [0.033, 0.018, 11.5], bright)
  lorry(right, [centerAt(0.45).shift, 0.04, 0], Math.PI, [2.88, 3.594, 10.2])
  const carriage = group(right)
  proposal(carriage, 0, 10.2, 2.88, 3.594, C.mint, Math.PI / 2)
  box(carriage, [0, 3.614, 0], [0.022, 0.029, 10.202], ink(C.mint))
  const datum = marker(right, [0, 3.685, 0], 0.069, C.amber)
  box(right, [0, 3.653, 0], [0.039, 0.018, 10.185], bright)
  marker(carriage, [0, 3.681, 0], 0.091, C.mint)
  const gap = box(right, [0, 3.681, 0], [1, 0.028, 0.041], ink(C.white))
  m.label([-4.59, 2.359, 0], '格 84 · 0.93', C.amber, [-51, -7])
  m.label(datum, '', C.mint, [3, -15])
  m.adjust = (offset) => {
    const { index, query, anchor, shift, x } = centerAt(offset)
    cursor.position.x = -0.9 + offset * 3
    carriage.position.x = shift
    gap.position.x = shift / 2
    gap.scale.x = Math.abs(shift) || 0.001
    m.labels[1].caption = (shift > 0 ? '+' : '') + f(shift * 100, 0) + ' cm'
    m.handle = { at: grip, axis: V([3, 0, 0]), value: offset }
    m.trace = {
      title: '从格号到车体坐标',
      head: ['量', '格', '米'],
      rows: [
        ['峰值格左缘', String(index), f(anchor - 0.3, 3)],
        ['起点 · 格中心', f(query, 1), f(anchor, 3)],
        ['偏移量', f(offset), f(shift, 3)],
        ['框中心', f(query + offset), f(x, 3)]
      ],
      selected: 3,
      note: '横向起点是 −54 m。格号从 0 开始，查询取格中心，因此先加 0.5。再加偏移，乘以 0.6 m 并平移到车体坐标。偏移是位移，计算它时不用加原点。'
    }
    return report(
      m,
      [
        ['峰值格', String(index)],
        ['横向位移', f(shift, 2) + ' m'],
        ['框中心 x', f(x, 3) + ' m']
      ],
      'x = (84.5 ' + (offset < 0 ? '− ' : '+ ') + f(Math.abs(offset)) + ') × 0.6 − 54',
      [
        ['类别热图', C.amber],
        ['检测框', C.mint]
      ]
    )
  }
  return m.adjust(initial)
}
