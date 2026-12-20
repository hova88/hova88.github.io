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
