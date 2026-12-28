import { dimensions, bitRate, overlay } from './art.js'
import { gain } from './model.js'

export function audibleSource(p, assets, c) {
  return !c.gap && !overlay(c) && assets[c.asset].audio && gain(p, c, c.at + c.len / 2) > 0
}

export const previewMB = 350
export function exportSpec(p, frames, cap = 0, quality = 'standard') {
  const [width, height] = dimensions(p, cap)
  const bitrate = bitRate(width, height, quality, p.fps)
  const mb = Math.ceil(((bitrate + 192000) * frames) / p.fps / 8e6)
  return { width, height, bitrate, mb, tooLarge: mb > previewMB }
}
export function previewAlternative(p, frames, cap, quality) {
  const ranks = ['fine', 'standard', 'compact']
  for (const size of [...new Set([cap, 2160, 1440, 1080, 720])]) {
    if (cap && size > cap) continue
    for (const level of ranks.slice(ranks.indexOf(quality))) {
      const spec = exportSpec(p, frames, size, level)
      if (!spec.tooLarge) return { ...spec, cap: size, quality: level }
    }
  }
}

// Budget every moving frame, clip edge, fade and periodic full frame at
// the encoder's worst packet size. Held frames cost seven bytes each.
// Include stereo PCM and chunk metadata. A bound, not an expected size.
export function masterSpace(p, frames, width, height, audio = true, from = 0) {
  let images = Math.ceil(frames / Math.max(1, Math.round(2 * p.fps)))
  for (const c of p.clips) {
    if (c.track.startsWith('A') || c.gap || c.at >= from + frames || c.at + c.len <= from) continue
    const n = Math.min(c.at + c.len, from + frames) - Math.max(c.at, from)
    if (!overlay(c) || c.motion?.length > 1) images += n + 1
    else images += 2 + Math.ceil((c.enter || 0) * p.fps) + Math.ceil((c.leave || 0) * p.fps)
  }
  const packet = (4 * width + 2) * height + 7
  return (
    Math.min(images, frames) * packet +
    frames * 64 +
    (audio ? 4 * Math.round((48000 * frames) / p.fps) : 0) +
    8192
  )
}
export function fileSize(bytes) {
  if (bytes >= 1e12) return Math.ceil(bytes / 1e10) / 100 + ' TB'
  if (bytes >= 1e9) return Math.ceil(bytes / 1e7) / 100 + ' GB'
  if (bytes >= 1e6) return Math.ceil(bytes / 1e5) / 10 + ' MB'
  return Math.ceil(bytes / 1e3) + ' KB'
}
export const fileType = (master) =>
  master
    ? { description: 'QuickTime Animation · 无损母版', accept: { 'video/quicktime': ['.mov'] } }
    : { description: 'MP4', accept: { 'video/mp4': ['.mp4'] } }
