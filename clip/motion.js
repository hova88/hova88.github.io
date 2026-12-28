import { clamp } from './time.js'

export const poseFields = ['scale', 'x', 'y', 'angle', 'offsetX', 'offsetY']
export const pointOf = (c) => ({
  scale: c.scale,
  x: c.x,
  y: c.y,
  angle: c.angle || 0,
  offsetX: c.offsetX || 0,
  offsetY: c.offsetY || 0
})
export const localFrame = (c, at) => clamp(at - c.at, 0, c.len - 1)
export const cameraPresets = [
  ['still', '全页静止'],
  ['gentle', '轻推 · 保留边缘'],
  ['in', '缓慢推近'],
  ['out', '缓慢拉远'],
  ['down', '从上到下'],
  ['left', '从右到左'],
  ['right', '从左到右']
]
// Coordinates are percentages of the space remaining after layout.
// This lets a position of 0/100 put an edge exactly on the frame even
// for a moving camera and a page larger than the composition.
export function poseAt(c, at) {
  const keys = c.motion
  if (!keys?.length) return pointOf(c)
  const f = localFrame(c, at)
  let b = 0,
    right = keys.length
  while (b < right) {
    const middle = (b + right) >> 1
    if (keys[middle].f < f) b = middle + 1
    else right = middle
  }
  if (b === keys.length) return pointOf(keys.at(-1))
  if (!b || keys[b].f === f) return pointOf(keys[b])
  const a = keys[b - 1],
    next = keys[b]
  let t = (f - a.f) / (next.f - a.f)
  if (c.ease === 'hold') t = 0
  else if (c.ease !== 'linear') t = t * t * (3 - 2 * t)
  return Object.fromEntries(
    poseFields.map((key) => [key, (a[key] ?? 0) + t * ((next[key] ?? 0) - (a[key] ?? 0))])
  )
}
export function writePose(c, at, pose, force = false) {
  const next = { ...poseAt(c, at), ...pose }
  if (!force && !c.motion?.length) {
    Object.assign(c, next)
    return
  }
  const f = localFrame(c, at)
  c.motion = [...(c.motion || []).filter((k) => k.f !== f), { f, ...pointOf(next) }].sort((a, b) => a.f - b.f)
}
export function removeKey(c, at) {
  const pose = poseAt(c, at),
    f = localFrame(c, at)
  c.motion = c.motion.filter((k) => k.f !== f)
  if (!c.motion.some((k) => k.f >= 0 && k.f < c.len)) {
    delete c.motion
    Object.assign(c, pose)
  }
}
export function applyCamera(c, name, at = c.at) {
  // A detail shot is already framed in its own part of the composition.
  // Animate relative to that pose, keeping it an inset.
  if (c.track === 'V2' || c.track === 'G1') {
    const base = poseAt(c, at)
    Object.assign(c, base, { ease: 'smooth' })
    delete c.motion
    if (name === 'still' || c.len === 1) return
    const first = { ...base, f: 0 },
      last = { ...base, f: c.len - 1 }
    if (name === 'gentle') first.scale = Math.max(1, base.scale * 0.96)
    else if (name === 'in' || name === 'out') {
      const enlarged = Math.min(1200, base.scale * 1.25)
      if (name === 'in') last.scale = enlarged
      else first.scale = enlarged
    } else {
      const axis = name === 'down' ? 'y' : 'x'
      first[axis] = name === 'left' ? 100 : 0
      last[axis] = 100 - first[axis]
      c.ease = 'linear'
    }
    c.motion = [first, last]
    return
  }
  const p = { x: 50, y: 50, scale: 100, angle: 0, offsetX: 0, offsetY: 0 }
  delete c.motion
  Object.assign(c, p, { fill: false, ease: 'smooth' })
  if (name === 'still' || c.len === 1) return
  const a = { f: 0, ...p },
    b = { f: c.len - 1, ...p }
  if (name === 'gentle') a.scale = 96
  else if (name === 'in' || name === 'out') (name === 'in' ? b : a).scale = 155
  else {
    c.fill = true
    const vertical = name === 'down',
      key = vertical ? 'y' : 'x'
    a[key] = name === 'left' ? 100 : 0
    b[key] = 100 - a[key]
    a.scale = b.scale = 115
    c.ease = 'linear'
  }
  c.motion = [a, b]
}
export function resizeCamera(c, previous) {
  if (!c.motion || c.len === previous || c.len <= 0) return
  const ratio = (c.len - 1) / Math.max(1, previous - 1)
  const map = new Map()
  for (const k of c.motion) {
    const f = Math.round(k.f * ratio)
    if (c.len === 1 && map.has(f)) continue
    map.set(f, { ...k, f })
  }
  c.motion = [...map.values()]
}
export function splitCamera(left, right) {
  if (!left.motion) return
  // Keep interpolation anchors just beyond each half. Cutting in the
  // middle of a smooth move must not restart its easing curve.
  const before = left.motion.filter((k) => k.f < left.len)
  const after = left.motion.filter((k) => k.f >= left.len)
  left.motion = before.concat(after.slice(0, 1))
  right.motion = before
    .slice(-1)
    .concat(after)
    .map((k) => ({ ...k, f: k.f - left.len }))
}
// Free translation is in composition percentages, independent of the
// fit/cover anchor. Zooming around the cursor preserves the point under it.
export function zoomPose(pose, scale, x, y) {
  const factor = scale / pose.scale
  const offset = (cursor, anchor, delta = 0) =>
    clamp(delta + (1 - factor) * (cursor - anchor - delta), -1200, 1200)
  return { scale, offsetX: offset(x, pose.x, pose.offsetX), offsetY: offset(y, pose.y, pose.offsetY) }
}
// Keep crops and keys relative to the original pixels. Map fit/cover to
// the oriented bounds instead of changing how older projects are drawn.
function viewAt(angle, fill, w, h, sw, sh) {
  const a = (angle * Math.PI) / 180
  const co = Math.abs(Math.cos(a)),
    si = Math.abs(Math.sin(a))
  const width = co * sw + si * sh,
    height = si * sw + co * sh
  const base = (fill ? Math.max : Math.min)(w / sw, h / sh)
  const fit = fill
    ? Math.max((w * co + h * si) / sw, (h * co + w * si) / sh)
    : Math.min(w / width, h / height)
  return { width, height, base, factor: fit / base }
}
export function turnToFit(c, degrees, [w, h], size, fill = c.fill) {
  if (!size) throw Error('图页尺寸尚未读取。')
  const sw = size.width * (c.crop?.[2] ?? 1),
    sh = size.height * (c.crop?.[3] ?? 1)
  for (const key of [c, ...(c.motion || [])]) {
    const old = key.angle || 0
    const angle = ((old + degrees + 540) % 360) - 180
    const before = viewAt(old, c.fill, w, h, sw, sh)
    const after = viewAt(angle, fill, w, h, sw, sh)
    const scale = clamp((key.scale * after.factor) / before.factor, 1, 1200)
    // The renderer rotates around the centre after anchoring. Compensate
    // for changed edge distances, especially on end keys of a horizontal pan.
    const shift = (dim, raw, axis, canvas) =>
      (((after[dim] - raw) * scale * after.base - (before[dim] - raw) * key.scale * before.base) *
        (50 - axis)) /
      (100 * canvas)
    key.offsetX = clamp((key.offsetX || 0) + shift('width', sw, key.x, w), -1200, 1200)
    key.offsetY = clamp((key.offsetY || 0) + shift('height', sh, key.y, h), -1200, 1200)
    key.angle = angle
    key.scale = scale
  }
  c.fill = fill
}
// Changing the camera move on a sideways scan must not undo the user's
// quarter-turn. A free tilt remains part of the old animation.
export function pagePreset(c, name, at, dimensions, size) {
  const angle = poseAt(c, at).angle
  applyCamera(c, name, at)
  if (c.track === 'V1' && angle && angle % 90 === 0 && size) turnToFit(c, angle, dimensions, size)
}
export function maxZoom(c) {
  return Math.max(c.scale, ...(c.motion || []).map((k) => k.scale)) / 100
}
export function validCamera(c) {
  const inside = (n, min, max) => Number.isFinite(n) && n >= min && n <= max
  if (c.crop !== undefined) {
    if (!Array.isArray(c.crop) || c.crop.length !== 4) return false
    const [x, y, w, h] = c.crop
    if (
      !inside(x, 0, 1) ||
      !inside(y, 0, 1) ||
      !inside(w, 0.001, 1) ||
      !inside(h, 0.001, 1) ||
      x + w > 1.00000001 ||
      y + h > 1.00000001
    )
      return false
  }
  if (c.matte !== undefined && (c.track !== 'V1' || !['black', 'blur', 'paper'].includes(c.matte)))
    return false
  if (c.ease !== undefined && !['smooth', 'linear', 'hold'].includes(c.ease)) return false
  if (!['flipX', 'flipY'].every((k) => c[k] === undefined || typeof c[k] === 'boolean')) return false
  if (!inside(c.scale, 1, 1200) || !inside(c.angle ?? 0, -180, 180)) return false
  const offsets = (k) =>
    ['offsetX', 'offsetY'].every((field) => k[field] === undefined || inside(k[field], -1200, 1200))
  if (!offsets(c) || (c.fill !== undefined && typeof c.fill !== 'boolean')) return false
  if (c.motion !== undefined) {
    if (!Array.isArray(c.motion) || !c.motion.length || c.motion.length > 6000) return false
    let prev = -Infinity
    for (const k of c.motion) {
      if (
        !k ||
        !offsets(k) ||
        !Number.isSafeInteger(k.f) ||
        k.f <= prev ||
        !inside(k.scale, 1, 1200) ||
        !inside(k.x, 0, 100) ||
        !inside(k.y, 0, 100) ||
        !inside(k.angle, -180, 180)
      )
        return false
      prev = k.f
    }
  }
  return true
}
export function parsePages(text, count) {
  const ordered = []
  const parts = text
    .trim()
    .replace(/[，、]/g, ',')
    .split(',')
  for (const p of parts) {
    const match = /^\s*(\d+)(?:\s*[-–至]\s*(\d+))?\s*$/.exec(p)
    if (!match) throw Error('输入页码或范围，例如 1-4, 8, 12-10。')
    const from = +match[1],
      to = +(match[2] || match[1])
    if (!(from >= 1 && from <= count && to >= 1 && to <= count))
      throw Error('请输入 1 至 ' + count + ' 之间的页码。')
    if (ordered.length + Math.abs(to - from) + 1 > 6000) throw Error('每次最多选择 6000 页。')
    for (let i = from; ; i += Math.sign(to - from)) {
      ordered.push(i)
      if (i === to) break
    }
  }
  return ordered
}
// Partition by cumulative frame boundaries, so fractional frames never drift.
export function pageLengths(count, perPage, total, starts) {
  if (
    !Number.isSafeInteger(count) ||
    count <= 0 ||
    count > 6000 ||
    !Number.isSafeInteger(perPage) ||
    perPage < 1
  )
    throw Error('请选择页码和时长。')
  if (total == null) return Array(count).fill(perPage)
  if (!Number.isSafeInteger(total) || total < count) throw Error('口播过短，不能给每张图至少一帧。')
  if (starts) {
    if (starts.length !== count)
      throw Error('当前有 ' + starts.length + ' 条字幕，请按朗读顺序选择相同数量的页码或分镜。也可重复同页。')
    const points = [0, ...starts.slice(1), total]
    const result = points.slice(1).map((f, i) => f - points[i])
    if (result.some((n) => !Number.isSafeInteger(n) || n < 1))
      throw Error('字幕起点超出录音时长，请先调整字幕。')
    return result
  }
  return Array.from(
    { length: count },
    (_, i) => Math.round(((i + 1) * total) / count) - Math.round((i * total) / count)
  )
}
export function pageLabel(c, asset) {
  if (c.spread) return '双页 · ' + (asset.book ? c.page + ' | ' + c.spread.page : asset.name)
  return asset.book ? asset.name.replace(/\.[^.]+$/, '') + ' · 第 ' + c.page + ' 页' : asset.name
}

// Grid order follows the reader's direction within each row. Normalized
// source coordinates work for both PDF points and raster image pixels.
export function panelGrid(layout) {
  const m = /^([12])x([124])(-r)?$/.exec(layout)
  if (!m) throw Error('请选择分格方式。')
  const cols = +m[1],
    rows = +m[2]
  return Array.from({ length: cols * rows }, (_, i) => {
    const col = m[3] ? cols - 1 - (i % cols) : i % cols
    return [col / cols, Math.floor(i / cols) / rows, 1 / cols, 1 / rows]
  })
}
export function panelBox(start, end, from) {
  const [x, y] = start,
    [u, v] = end
  if (from) {
    const [left, top, w, h] = from
    return [clamp(left + u - x, 0, 1 - w), clamp(top + v - y, 0, 1 - h), w, h]
  }
  return [Math.min(x, u), Math.min(y, v), Math.abs(u - x), Math.abs(v - y)]
}
