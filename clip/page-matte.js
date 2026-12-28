// One small, stationary backdrop per shot. Use identical maths in the
// monitor and in the worker, including browsers without Canvas2D.filter.
export const matteOptions = [
  ['black', '黑色'],
  ['blur', '原画虚化'],
  ['paper', '纸白']
]
export function matteSurface(image, ratio, mode, canvas = new OffscreenCanvas(1, 1)) {
  const w = Math.max(1, Math.round(256 * Math.min(1, ratio)))
  const h = Math.max(1, Math.round(256 * Math.min(1, 1 / ratio)))
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  canvas.width = w
  canvas.height = h
  ctx.fillStyle = mode === 'paper' ? '#f1eee7' : '#101116'
  ctx.fillRect(0, 0, w, h)
  if (mode !== 'blur') return canvas
  const scale = Math.max(w / image.width, h / image.height)
  const dw = image.width * scale,
    dh = image.height * scale
  ctx.imageSmoothingQuality = 'high'
  ctx.globalAlpha = 0.86
  ctx.drawImage(image, (w - dw) / 2, (h - dh) / 2, dw, dh)
  ctx.globalAlpha = 1
  const pixels = ctx.getImageData(0, 0, w, h)
  const temp = new Uint8ClampedArray(pixels.data.length)
  const r = Math.max(2, Math.round(Math.min(w, h) / 23))
  function pass(from, to, length, count, step, spacing) {
    const divisor = 2 * r + 1
    for (let j = 0; j < count; j++) {
      const start = j * spacing
      for (let c = 0; c < 3; c++) {
        const base = start + c
        let sum = from[base] * r
        for (let k = 0; k <= r; k++) sum += from[base + Math.min(length - 1, k) * step]
        for (let i = 0; i < length; i++) {
          to[base + i * step] = Math.round(sum / divisor)
          sum += from[base + Math.min(length - 1, i + r + 1) * step] - from[base + Math.max(0, i - r) * step]
        }
      }
    }
  }
  for (let n = 0; n < 3; n++) {
    pass(pixels.data, temp, w, h, 4, w * 4)
    pass(temp, pixels.data, h, w, w * 4, 4)
  }
  ctx.putImageData(pixels, 0, 0)
  return canvas
}
export function backdrop(layer, c, rect, opacity) {
  if (c.track !== 'V1' || !c.matte || c.matte === 'black' || !rect.height) {
    if (layer.matte) {
      layer.matte.remove()
      layer.matte = null
    }
    return
  }
  const ratio = rect.width / rect.height
  const key = [layer.generation, c.matte, ratio.toFixed(3)].join(':')
  if (!layer.matte) {
    const cv = document.createElement('canvas')
    cv.className = 'pageMatte'
    cv.setAttribute('aria-hidden', 'true')
    layer.before(cv)
    layer.matte = cv
  }
  if (key !== layer.matte.key) {
    matteSurface(layer, ratio, c.matte, layer.matte)
    layer.matte.key = key
  }
  layer.matte.style.opacity = opacity
}
