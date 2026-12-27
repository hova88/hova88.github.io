export const clamp = (n, min, max) => Math.max(min, Math.min(n, max))
export function timecode(frame, fps) {
  const rate = Math.round(fps),
    seconds = Math.floor(frame / rate)
  return [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60, frame % rate]
    .map((v) => String(v).padStart(2, '0'))
    .join(':')
}
export function parseTime(text, fps) {
  if (!/^\d+:\d\d:\d\d:\d{2,3}$/.test(text)) return NaN
  const [h, m, s, f] = text.split(':').map(Number),
    rate = Math.round(fps)
  return m < 60 && s < 60 && f < rate ? ((h * 60 + m) * 60 + s) * rate + f : NaN
}

// Four fields are project timecode (non-drop). A player timestamp with
// two or three fields is elapsed time, including fractional-rate media.
export function parsePosition(text, fps) {
  const s = text.trim()
  if (/^\d+f$/i.test(s)) return Number(s.slice(0, -1))
  const match = s.match(/^(?:(\d+):)?(\d+):(\d{2})(?:[.,](\d{1,3}))?$/)
  if (!match) return parseTime(s, fps)
  const [, hours, minutes, seconds, ms] = match
  if ((hours && +minutes >= 60) || +seconds >= 60) return NaN
  return Math.round(((+hours || 0) * 3600 + +minutes * 60 + +seconds + Number('0.' + (ms || 0))) * fps)
}

export function windowStart(frame, oldStart, oldSpan, newSpan, total) {
  const fraction = clamp((frame - oldStart) / oldSpan, 0, 1)
  // Rounding near the right edge must not move the playhead to the
  // exclusive end, which would recenter the viewport on the next seek.
  const start = Math.max(frame - newSpan + 1, Math.round(frame - fraction * newSpan))
  return clamp(start, 0, Math.max(0, total - newSpan))
}

// Both rulers mark whole frames. Prefer ten divisions; avoid a short
// final subdivision for a 24/25/30 frame second.
export function minorTick(step) {
  for (const count of [10, 12, 8, 6, 5, 4, 3, 2]) {
    if (step % count === 0) return step / count
  }
  return step
}
