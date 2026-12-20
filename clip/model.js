import { clamp } from './time.js'
export const tracks = ['V2', 'V1', 'A1', 'A2', 'A3']
export const end = (c) => c.at + c.len
export const length = (project) => Math.max(0, ...project.clips.map(end))
export const mainCuts = (p) => p.clips.filter((c) => c.track === 'V1').sort((a, b) => a.at - b.at)
export const active = (p, t) => p.clips.filter((c) => c.at <= t && t < end(c))
export const soundLane = (c) => (c.track === 'V1' ? 'A1' : c.track)
export function gain(p, c, frame) {
  const lane = soundLane(c)
  if (c.muted || p.muted[lane] || (p.solo && p.solo !== lane)) return 0
  const pos = (frame - c.at) / p.fps
  return (
    (c.gain / 100) *
    clamp(Math.min(c.fadeIn ? pos / c.fadeIn : 1, c.fadeOut ? (c.len / p.fps - pos) / c.fadeOut : 1), 0, 1)
  )
}
export function layout(c, w, h, vw, vh) {
  const scale = (Math.min(w / vw, h / vh) * c.scale) / 100
  const width = vw * scale,
    height = vh * scale
  return [((w - width) * c.x) / 100, ((h - height) * c.y) / 100, width, height]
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
  const right = { ...c, id, at: frame, len: end(c) - frame, src: c.src + (frame - c.at) / p.fps, fadeIn: 0 }
  c.len = frame - c.at
  c.fadeOut = 0
  p.clips.push(right)
  return right
}
