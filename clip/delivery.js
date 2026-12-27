import { dimensions, bitRate } from './art.js'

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
