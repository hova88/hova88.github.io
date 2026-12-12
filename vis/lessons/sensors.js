// Geometry and exported measurements only. These functions have no WebGL dependencies.
export const PROBE = 6616 // zero-based index of a return on the truck in the tutorial frame
export const mean = (values) => values.reduce((s, v) => s + v, 0) / values.length
export const add3 = (a, b) => a.map((x, i) => x + b[i])
export const sub3 = (a, b) => a.map((x, i) => x - b[i])
export const dot = (a, b) => a.reduce((s, v, i) => s + v * b[i], 0)
export function transform(m, p) {
  return m.slice(0, 3).map((r) => r[0] * p[0] + r[1] * p[1] + r[2] * p[2] + r[3])
}
export function inverse(m, p) {
  const q = p.map((v, i) => v - m[i][3])
  return [0, 1, 2].map((i) => m[0][i] * q[0] + m[1][i] * q[1] + m[2][i] * q[2])
}
export const egoWorld = ([x, y, z]) => [-y, z, -x]
export const lidarWorld = ([x, y, z]) => [x, z + 1.84, -y]
export function project(camera, point) {
  const [x, y, d] = transform(camera.lidar2cam, point),
    k = camera.cam2img
  const u = (k[0][0] * x) / d + k[0][2],
    v = (k[1][1] * y) / d + k[1][2]
  return { u, v, d, visible: d > 1e-5 && u > 0 && u < 1600 && v > 0 && v < 900 }
}
export function ray(camera, u, v, d) {
  const k = camera.cam2img
  return [((u - k[0][2]) * d) / k[0][0], ((v - k[1][2]) * d) / k[1][1], d]
}
export function liftLidar(camera, { u, v, d }, yaw = 0) {
  const p = inverse(camera.lidar2cam, ray(camera, u, v, d))
  const o = inverse(camera.lidar2cam, [0, 0, 0]),
    a = (yaw * Math.PI) / 180
  const [x, y] = sub3(p, o)
  return [o[0] + x * Math.cos(a) - y * Math.sin(a), o[1] + x * Math.sin(a) + y * Math.cos(a), p[2]]
}
export function planeIndex(p, size, lower = -54) {
  return p.slice(0, 2).map((x) => Math.floor((x - lower) / size))
}
export function pillars(points, width = 0.4) {
  const cells = new Map()
  points.forEach((p, i) => {
    if (p[0] < -54 || p[0] >= 54 || p[1] < -54 || p[1] >= 54 || p[2] < -5 || p[2] >= 3) return
    const index = planeIndex(p, width)
    const key = index.join(',')
    if (!cells.has(key)) cells.set(key, { index, center: index.map((x) => -54 + width * (x + 0.5)), ids: [] })
    cells.get(key).ids.push(i)
  })
  const chosen = cells.get(planeIndex(points[PROBE], width).join(','))
  return { cells, chosen }
}
export function pointFeatures(points, cell) {
  const avg = [0, 1, 2].map((k) => mean(cell.ids.map((i) => points[i][k])))
  const rows = cell.ids.map((i) => {
    const [x, y, z, r] = points[i]
    return [x, y, z, r, x - avg[0], y - avg[1], z - avg[2], x - cell.center[0], y - cell.center[1]]
  })
  return { avg, rows }
}
// Four published-in-the-lesson illustrative linear filters, with BN folded into the affine map.
export const filters = [
  [0, 0, 0, 0, 0, 0, 1, 0, 0],
  [0, 0, 0, 0, 0, 0, -1, 0, 0],
  [0, 0, 0, 1 / 255, 0, 0, 0, 0, 0],
  [0, 0, 0, 0, 1, -1, 0, 1, -1]
]
export function poolPFN(points, cell, channel) {
  const { avg, rows } = pointFeatures(points, cell)
  const scores = rows.map((row) => Math.max(0, dot(row, filters[channel])))
  const value = Math.max(...scores)
  return { avg, rows, scores, value, winningID: cell.ids[scores.indexOf(value)] }
}
// Two identical, equally oriented boxes separated only along their length.
export function duplicates(length, gap) {
  const intersection = Math.max(0, length - Math.abs(gap))
  return intersection / (2 * length - intersection)
}
export function decode(data) {
  const bytes = Uint8Array.from(atob(data.data), (ch) => ch.charCodeAt(0))
  if (data.dtype === 'uint8') return bytes
  const view = new DataView(bytes.buffer)
  return Float32Array.from({ length: bytes.byteLength / 2 }, (_, i) => {
    const u = view.getUint16(2 * i, true)
    if (data.dtype === 'uint16') return u
    const sign = u & 0x8000 ? -1 : 1,
      exponent = (u >> 10) & 31,
      frac = u & 1023
    if (exponent === 31) return frac ? NaN : sign * Infinity
    return sign * (exponent === 0 ? frac * 2 ** -24 : (1 + frac / 1024) * 2 ** (exponent - 15))
  })
}

export function liftAnchor(camera, anchors, col, row, d) {
  const u = (anchors.x[col] - camera.post_trans[0]) / camera.post_rot[0][0]
  const v = (anchors.y[row] - camera.post_trans[1]) / camera.post_rot[1][1]
  return { u, v, d, ego: transform(camera.cam2ego, ray(camera, u, v, d)) }
}

export function lssPacket(features) {
  return {
    depth: decode(features.depth_probabilities),
    context: decode(features.context_features),
    anchors: features.feature_anchors
  }
}
export function beamSample({ rig, lss }, col = 5, row = 4, k = 1, ch = 0) {
  const index = row * 22 + col,
    camera = rig.cameras[k]
  const context = lss.context[(k * 64 + ch) * 176 + index]
  const depths = Array.from({ length: 41 }, (_, i) => {
    const p = lss.depth[(k * 41 + i) * 176 + index]
    const anchor = liftAnchor(camera, lss.anchors, col, row, i + 4)
    // The official .long() conversion truncates a negative fractional index towards zero.
    const cell = anchor.ego.slice(0, 2).map((x) => Math.trunc((x + 50) / 0.5))
    const iz = Math.trunc((anchor.ego[2] + 10) / 20)
    const valid = cell.every((x) => x >= 0 && x < 200) && iz === 0
    return { ...anchor, p, feature: context * p, cell, valid }
  })
  const peak = depths.reduce((best, q) => (q.p > best.p ? q : best))
  return { context, depths, peak, camera }
}
// The calibration, feature locations and depth distribution do not depend
// on channel. Reuse this geometry when someone scrubs through 64 channels.
const geometryCache = new WeakMap()
function geometryGroups(packet) {
  if (geometryCache.has(packet)) return geometryCache.get(packet)
  const groups = new Map()
  for (let k = 0; k < 6; k++)
    for (let row = 0; row < 8; row++)
      for (let col = 0; col < 22; col++) {
        for (const sample of beamSample(packet, col, row, k).depths) {
          if (!sample.valid) continue
          const key = sample.cell.join(',')
          if (!groups.has(key)) groups.set(key, { index: sample.cell, items: [] })
          const offset = k * 64 * 176 + row * 22 + col
          groups.get(key).items.push({ k, row, col, offset, d: sample.d, ego: sample.ego, p: sample.p })
        }
      }
  geometryCache.set(packet, groups)
  return groups
}
export function splat(packet, ch = 0, center = null) {
  const cells = new Map()
  const context = packet.lss.context
  for (const [key, { index, items }] of geometryGroups(packet)) {
    if (center && (Math.abs(index[0] - center[0]) > 17 || Math.abs(index[1] - center[1]) > 17)) continue
    let sum = 0
    const terms = items.map((item) => {
      const value = context[item.offset + ch * 176]
      const feature = value * item.p
      sum += feature
      return { ...item, context: value, feature }
    })
    cells.set(key, { index, sum, items: terms })
  }
  return cells
}
export function segmentation(artifacts, variant = 'all-cameras', threshold = 0.5) {
  const logits = decode(artifacts.variants[variant].logits)
  const gt = decode(artifacts.ground_truth.mask)
  let tp = 0,
    fp = 0,
    fn = 0
  const active = []
  for (let i = 0; i < gt.length; i++) {
    const prob = 1 / (1 + Math.exp(-logits[i]))
    const positive = prob >= threshold
    if (!positive && !gt[i]) continue
    const kind = positive ? (gt[i] ? 'tp' : 'fp') : 'fn'
    if (kind === 'tp') tp++
    else if (kind === 'fp') fp++
    else fn++
    active.push({ x: (Math.floor(i / 200) + 0.5) * 0.5 - 50, y: ((i % 200) + 0.5) * 0.5 - 50, prob, kind })
  }
  return { active, tp, fp, fn, iou: tp / (tp + fp + fn) }
}
// Omit the same spatial cell on both channels, before the affine transform and ReLU.
export function fusion(cam = true, laser = true, omit = -1) {
  const visual = [0.2, 0.34, 0.14, 0.44, 0.92, 0.67, 0.06, 0.47, 0.25]
  const lidar = [0, 0.12, 0.03, 0.39, 0.81, 0.28, 0.22, 0.09, 0.11]
  const wc = [0, -0.1, 0, -0.1, 0.7, -0.1, 0, -0.1, 0]
  const wl = [0, 0.1, 0, 0.1, 0.48, 0.1, 0, 0.1, 0]
  const vision = visual.map((v, i) => (cam ? v * wc[i] : 0))
  const depth = lidar.map((v, i) => (laser ? v * wl[i] : 0))
  const sum = (weights, skip = -1) => weights.reduce((s, v, i) => (i === skip ? s : s + v), 0)
  const final = (n) => Math.max(0, 1.2 * n - 0.1)
  const a = sum(vision, omit),
    b = sum(depth, omit)
  return {
    visual,
    lidar,
    wc,
    wl,
    vision,
    depth,
    a,
    b,
    out: final(a + b),
    baseline: final(sum(vision) + sum(depth))
  }
}
export function anchorsAt(col, row) {
  return [-4.5, -13 / 6, 1 / 6, 2.5].map((z) => [-51.2 + (col + 0.5) * 0.512, -51.2 + (row + 0.5) * 0.512, z])
}
export function views(rig, anchors) {
  return rig.cameras.map((camera) => {
    const pixels = anchors.map((point) => project(camera, point))
    return { camera, pixels, hit: pixels.some((p) => p.visible) }
  })
}
export function bilinear(values, x, y) {
  const weights = [(1 - x) * (1 - y), x * (1 - y), (1 - x) * y, x * y]
  return { weights, value: dot(weights, values) }
}
export function alignSE2([x, y], yaw, [tx, ty]) {
  const a = (yaw * Math.PI) / 180
  return [x * Math.cos(a) - y * Math.sin(a) + tx, x * Math.sin(a) + y * Math.cos(a) + ty]
}

async function read(name) {
  const res = await fetch('/vis/data/' + name)
  if (!res.ok) throw Error('无法加载 ' + name)
  return name.endsWith('.bin') ? res.arrayBuffer() : res.json()
}
export async function getPacket(id) {
  const [rig, raw, annotations, features, artifacts] = await Promise.all([
    read('rig.json'),
    read('lidar-frame.bin'),
    read('nuscenes-boxes.json'),
    id === 'lss' ? read('model-features.json') : null,
    id === 'lss' ? read('model-artifacts.json') : null
  ])
  const array = new Float32Array(raw)
  if (array.length !== 34688 * 5 || annotations.sampleToken !== rig.sample_token)
    throw Error('传感器样本不完整。')
  const points = Array.from({ length: array.length / 5 }, (_, i) =>
    Array.from(array.subarray(i * 5, i * 5 + 5))
  )
  const packet = { rig, points, boxes: annotations.boxes, artifacts }
  if (features) packet.lss = lssPacket(features)
  return packet
}
// This counts returns against the *exported* yaw-only box. It is not the
// official annotation field, which is preserved independently in the JSON.
export function boxMembership({ center, dimensions, yaw }) {
  const c = Math.cos(yaw),
    s = Math.sin(yaw)
  const [l, w, h] = dimensions
  return ([x, y, z]) => {
    const dx = x - center[0],
      dy = y - center[1]
    return (
      Math.abs(c * dx + s * dy) <= l * 0.5 &&
      Math.abs(c * dy - s * dx) <= w * 0.5 &&
      Math.abs(z - center[2]) <= h * 0.5
    )
  }
}
