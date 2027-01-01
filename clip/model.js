import { splitCamera, resizeCamera } from './motion.js'
import { clamp } from './time.js'
import { overlay } from './art.js?v=2.7.2'
export const tracks = ['CC', 'T1', 'G1', 'V2', 'V1', 'A1', 'A2', 'A3', 'A4']
export const end = (c) => c.at + c.len
export const limitClips = (clips, stop) =>
  clips.filter((c) => c.at < stop).map((c) => ({ ...c, len: Math.min(c.len, stop - c.at) }))
export function length(project) {
  let last = 0
  for (const c of project.clips) last = Math.max(last, end(c))
  return last
}
export const mainCuts = (p) => p.clips.filter((c) => c.track === 'V1').sort((a, b) => a.at - b.at)
export const active = (p, t) => p.clips.filter((c) => c.at <= t && t < end(c))
export const soundLane = (c) => (c.track === 'V1' ? 'A1' : c.track)
// One envelope per edit. Short pauses between successive A4 takes stay
// down so the score doesn't jump back up in the middle of a sentence.
// Time is absolute, including for a render that starts within a ramp.
export const duckOptions = [6, 9, 12, 15]
export function duckingPlan(p) {
  if (!p.duckDb || p.muted.A4 || p.solo || p.levels?.A4 === 0) return
  const speech = p.clips.filter((c) => c.track === 'A4' && !c.muted && c.gain > 0).sort((a, b) => a.at - b.at)
  if (!speech.length) return
  const attack = 0.18 * p.fps
  const release = 0.45 * p.fps
  const groups = []
  for (const c of speech) {
    const prev = groups.at(-1)
    if (prev && c.at - prev.to <= attack + release) prev.to = Math.max(prev.to, end(c))
    else groups.push({ from: c.at, to: end(c) })
  }
  return { groups, attack, release }
}
export function musicEnvelope(p) {
  const plan = duckingPlan(p)
  if (!plan) return
  const { groups, attack, release } = plan
  const level = 10 ** (-p.duckDb / 20)
  let i = 0
  return (frame) => {
    // Sequential access is constant time. A random seek uses binary search.
    if (
      (i < groups.length - 1 && frame > groups[i].to + release) ||
      (i && frame < groups[i - 1].to + release)
    ) {
      let left = 0,
        right = groups.length - 1
      while (left < right) {
        const mid = (left + right) >> 1
        if (groups[mid].to + release < frame) left = mid + 1
        else right = mid
      }
      i = left
    }
    const { from, to } = groups[i]
    if (frame <= from - attack || frame >= to + release) return 1
    if (frame >= from && frame <= to) return level
    const t = frame < from ? (from - frame) / attack : (frame - to) / release
    return level + (1 - level) * t * t * (3 - 2 * t)
  }
}
export function gain(p, c, frame, envelope) {
  const lane = soundLane(c)
  if (c.muted || p.muted[lane] || (p.solo && p.solo !== lane)) return 0
  const pos = (frame - c.at + (c.fadeHead || 0)) / p.fps
  return (
    (lane === 'A2' && envelope ? envelope(frame) : 1) *
    ((p.levels?.[lane] ?? 100) / 100) *
    (c.gain / 100) *
    clamp(
      Math.min(
        c.fadeIn ? pos / c.fadeIn : 1,
        c.fadeOut ? (end(c) - frame + (c.fadeTail || 0)) / p.fps / c.fadeOut : 1
      ),
      0,
      1
    )
  )
}
export function layout(c, w, h, vw, vh) {
  const scale = ((c.fill ? Math.max : Math.min)(w / vw, h / vh) * c.scale) / 100
  const width = vw * scale,
    height = vh * scale
  return [((w - width) * c.x) / 100, ((h - height) * c.y) / 100, width, height]
}
export function pageLayout(pose, fill, w, h, iw, ih) {
  const [x, y, width, height] = layout({ ...pose, fill }, w, h, iw, ih)
  return [x + (w * (pose.offsetX || 0)) / 100, y + (h * (pose.offsetY || 0)) / 100, width, height]
}
export function pack(cuts) {
  let at = 0
  for (const c of cuts) {
    c.at = at
    at += c.len
  }
}
export function nextFree(p, track, at, len, exclude) {
  for (const c of p.clips.filter((x) => x.track === track && x.id !== exclude).sort((a, b) => a.at - b.at)) {
    if (at + len <= c.at) break
    at = Math.max(at, end(c))
  }
  return at
}
export function trim(c, side, frames, fps, max) {
  if (c.still) {
    const was = c.len
    if (side === 'left') {
      const delta = clamp(frames, c.track === 'V1' ? -Infinity : -c.at, c.len - 1)
      if (c.track !== 'V1') c.at += delta
      c.len -= delta
    } else c.len = Math.max(1, c.len + frames)
    resizeCamera(c, was)
    return
  }
  if (overlay(c)) {
    if (side === 'left') {
      const delta = clamp(frames, -c.at, c.len - 1)
      c.at += delta
      c.len -= delta
    } else c.len = clamp(c.len + frames, 1, Math.max(1, Math.round(max * fps) - c.at))
    return
  }
  if (side === 'left') {
    const delta = clamp(
      frames,
      Math.max(-Math.round(c.src * fps), c.track === 'V1' ? -Infinity : -c.at),
      c.len - 1
    )
    c.src = Math.max(0, c.src + delta / fps)
    c.len -= delta
    if (c.track !== 'V1') c.at += delta
  } else c.len = clamp(c.len + frames, 1, Math.max(1, Math.round((max - c.src) * fps)))
}
export function split(p, c, frame, id) {
  if (!c || frame <= c.at || frame >= end(c)) return
  const right = { ...c, id, at: frame, len: end(c) - frame }
  c.len = frame - c.at
  if (!c.gap) {
    const layer = overlay(c)
    if (!layer) right.src = c.src + c.len / p.fps
    // A cut through a fade keeps the original curve on both sides. Offsets
    // also account for any earlier split or silence inserted into this clip.
    const [rise, fall] = layer ? ['enter', 'leave'] : ['fadeIn', 'fadeOut']
    const head = (c.fadeHead || 0) + c.len
    const tail = (c.fadeTail || 0) + right.len
    if (c[rise] * p.fps > head) right.fadeHead = head
    else {
      right[rise] = 0
      delete right.fadeHead
    }
    if (c[fall] * p.fps > tail) c.fadeTail = tail
    else {
      c[fall] = 0
      delete c.fadeTail
    }
  }
  if (c.still) splitCamera(c, right)
  p.clips.push(right)
  return right
}

// Linked captions follow the source time inside their parent shot. A trim
// clips each boundary instead of shifting the dialogue out of sync.
export function followShots(p, before) {
  const old = new Map(mainCuts(before).map((c) => [c.id, c]))
  const current = new Map(mainCuts(p).map((c) => [c.id, c]))
  p.clips = p.clips.filter((c) => {
    if (c.track !== 'CC' || !c.anchor || c.fixed) return true
    const prev = old.get(c.anchor),
      now = current.get(c.anchor)
    if (!prev) return true
    if (!now) return false
    const a = c.at + now.at - prev.at - Math.round((now.src - prev.src) * p.fps)
    const last = Math.min(a + c.len, end(now))
    c.at = Math.max(a, now.at)
    c.len = last - c.at
    return c.len > 0
  })
}
export function divideCaptions(p, left, right, nextId) {
  for (const c of [...p.clips]) {
    if (c.track !== 'CC' || c.anchor !== left.id) continue
    if (c.at >= right.at) c.anchor = right.id
    else if (end(c) > right.at) split(p, c, right.at, nextId()).anchor = right.id
  }
}
export function anchorCaption(p, c) {
  if (c.track !== 'CC') return
  const parent = !c.fixed && mainCuts(p).find((v) => !v.gap && v.at <= c.at && end(v) >= end(c))
  if (parent) c.anchor = parent.id
  else delete c.anchor
}
export function validLanes(p) {
  const last = {}
  for (const c of [...p.clips].sort((a, b) => a.at - b.at)) {
    if (c.at < (last[c.track] || 0) || (c.track === 'V1' && c.at !== (last.V1 || 0))) return false
    last[c.track] = end(c)
  }
  return true
}
