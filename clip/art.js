import { clamp } from './time.js'
export const letters = (c) => c.track === 'CC' || c.track === 'T1'
export const overlay = (c) => letters(c) || c.track === 'G1' || !!c.still
export const captionStyles = [
  { name: '对白', face: 'sans', look: 'stroke', color: '#ffffff', size: 5.2, x: 50, y: 92 },
  { name: '暖黄', face: 'sans', look: 'stroke', color: '#ffdd78', size: 5.3, x: 50, y: 92 },
  { name: '底衬', face: 'sans', look: 'box', color: '#ffffff', size: 4.8, x: 50, y: 93 },
  { name: '电影', face: 'serif', look: 'shadow', color: '#fff8ea', size: 5.5, x: 50, y: 90 },
  { name: '讲漫', face: 'sans', look: 'stroke', color: '#ffe36b', size: 5.6, x: 50, y: 96 }
]
export const titleStyles = [
  { name: '片名', face: 'serif', look: 'shadow', color: '#ffffff', size: 10, x: 50, y: 47 },
  { name: '章节', face: 'sans', look: 'rule', color: '#ffffff', size: 7, x: 8, y: 72 },
  { name: '注解', face: 'sans', look: 'box', color: '#ffffff', size: 5, x: 8, y: 14 },
  { name: '角标', face: 'mono', look: 'shadow', color: '#fffffa', size: 3.8, x: 95, y: 6 },
  {
    name: '题签',
    face: 'serif',
    look: 'shadow',
    color: '#fff3d9',
    size: 13,
    x: 87,
    y: 42,
    vertical: true,
    spacing: 12
  }
]
export const textKeys = [
  'face',
  'look',
  'color',
  'size',
  'x',
  'y',
  'opacity',
  'enter',
  'leave',
  'align',
  'vertical',
  'spacing'
]
export function applyStyle(c, style) {
  const { name, ...fields } = style
  delete c.fx
  delete c.vertical
  delete c.spacing
  delete c.plate
  Object.assign(c, fields)
  c.align = style.align || (style.x < 40 ? 'left' : style.x > 60 ? 'right' : 'center')
}
export function textEntry(id, track, at, len, text, style = 0) {
  const c = {
    id,
    track,
    at,
    len,
    text,
    opacity: 100,
    enter: track === 'T1' ? 0.3 : 0,
    leave: track === 'T1' ? 0.3 : 0
  }
  applyStyle(c, (track === 'T1' ? titleStyles : captionStyles)[style])
  if (c.vertical && track === 'T1') c.seal = '序'
  return c
}
export function alpha(c, at, fps) {
  return (
    (c.opacity / 100) *
    clamp(
      Math.min(
        c.enter ? (at - c.at + 1 + (c.fadeHead || 0)) / (c.enter * fps) : 1,
        c.leave ? (c.at + c.len - at + (c.fadeTail || 0)) / (c.leave * fps) : 1
      ),
      0,
      1
    )
  )
}
export function place(c, w, h, width, height) {
  return [((w - width) * c.x) / 100, ((h - height) * c.y) / 100, width, height]
}
const families = {
  sans: '"PingFang SC", "Microsoft YaHei", "Noto Sans CJK SC", system-ui, sans-serif',
  serif: 'Georgia, "Songti SC", "SimSun", "Noto Serif CJK SC", serif',
  mono: '"SFMono-Regular", Consolas, "Noto Sans Mono CJK SC", monospace'
}
// Existing single-effect projects retain their exact rasterization, including
// the subtle shadow under a legacy stroke and chapter rule.
export const effectKeys = ['rule', 'stroke', 'shadow', 'box']
export function effects(c) {
  return (
    c.fx ?? {
      rule: c.look === 'rule',
      stroke: c.look === 'stroke',
      shadow: ['rule', 'shadow', 'stroke'].includes(c.look),
      box: c.look === 'box'
    }
  )
}
// One column per line, laid out from right to left. Use ems until the final
// raster so a 9:16 preview and a high resolution export have the same breaks.
// Keep these presentation glyphs out of the original text, SRT and reader.
const punctuation = new Map(
  Array.from('，。、：；！？（）【】「」『』《》〈〉…—', (v, i) => [
    v,
    '︐︒︑︓︔︕︖︵︶︻︼﹁﹂﹃﹄︽︾︿﹀︙︱'[i]
  ])
)
export function verticalLayout(c, w, h) {
  const size = (Math.min(w, h) * c.size) / 100
  const step = 1.04 + (c.spacing ?? 12) / 100
  const fx = effects(c)
  const seal = c.track === 'T1' ? Array.from((c.seal || '').trim()).slice(0, 4) : []
  const inset = 0.32
  const edge = fx.rule ? 0.38 : 0
  const stamp = seal.length ? 0.84 : 0
  const pitch = 1.36
  // Reflow only when the inscription would cross the top/bottom safe margin.
  const limit = Math.max(1, Math.floor(((h * 0.89) / size - 1 - 2 * inset) / step) + 1)
  const columns = []
  for (const line of (c.text || '').split('\n')) {
    const chars = Array.from(line.trim(), (s) => punctuation.get(s) ?? s)
    for (let i = 0; i < Math.max(1, chars.length); i += limit) columns.push(chars.slice(i, i + limit))
  }
  const height = 1 + (Math.max(1, ...columns.map((v) => v.length)) - 1) * step
  const width = 2 * inset + stamp + 1 + (columns.length - 1) * pitch + edge
  const em = Math.min(size, (w * 0.94) / width, (h * 0.94) / (height + 2 * inset))
  const glyphs = []
  for (const [i, chars] of columns.entries()) {
    const x = width - inset - edge - 0.5 - i * pitch
    const gap = height - 1 - (chars.length - 1) * step
    const y = inset + 0.5 + gap * (c.align === 'left' ? 0 : c.align === 'right' ? 1 : 0.5)
    for (const [j, value] of chars.entries()) glyphs.push({ value, x, y: y + step * j })
  }
  return {
    w: Math.ceil(width * em),
    h: Math.ceil((height + 2 * inset) * em),
    width,
    height,
    em,
    glyphs,
    seal,
    inset
  }
}

function verticalSurface(c, w, h, surface) {
  const { w: width, h: height, em, glyphs, seal, inset } = verticalLayout(c, w, h)
  surface.width = Math.max(1, width)
  surface.height = Math.max(1, height)
  const ctx = surface.getContext('2d')
  const fx = effects(c)
  ctx.save()
  if (fx.box) {
    ctx.fillStyle = 'rgba(5,8,12,' + (c.plate ?? 72) / 100 + ')'
    ctx.beginPath()
    ctx.roundRect(0, 0, width, height, em * 0.12)
    ctx.fill()
  }
  if (fx.rule) {
    ctx.fillStyle = '#ffc15b'
    ctx.fillRect(width - em * 0.35, inset * em, em * 0.06, height - 2 * inset * em)
  }
  ctx.font = (c.face === 'serif' ? '600 ' : 'bold ') + em + 'px ' + families[c.face]
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  if (fx.shadow) {
    ctx.shadowColor = 'rgba(0,0,0,.88)'
    ctx.shadowBlur = em * (fx.stroke ? 0.07 : 0.15)
    ctx.shadowOffsetY = em * 0.035
  }
  ctx.strokeStyle = 'rgba(7,8,12,.96)'
  ctx.lineWidth = em * 0.1
  ctx.lineJoin = 'round'
  ctx.fillStyle = c.color
  for (const { value, x, y } of glyphs) {
    if (fx.stroke) ctx.strokeText(value, x * em, y * em, em)
    ctx.fillText(value, x * em, y * em, em)
  }
  ctx.restore()
  if (seal.length) {
    // A small vermilion chop. Content belongs to this title, never a preset.
    const side = 0.72 * em
    const left = inset * em
    const top = height - inset * em - side
    ctx.save()
    ctx.translate(left + side / 2, top + side / 2)
    ctx.rotate(-0.035)
    ctx.fillStyle = '#ad3327'
    ctx.beginPath()
    ctx.roundRect(-side / 2, -side / 2, side, side, 0.065 * side)
    ctx.fill()
    ctx.lineWidth = Math.max(0.5, 0.026 * side)
    ctx.strokeStyle = ctx.fillStyle = '#fff1d6'
    ctx.strokeRect(-side * 0.44, -side * 0.44, side * 0.88, side * 0.88)
    ctx.font = 'bold ' + side * (seal.length === 1 ? 0.68 : 0.385) + 'px ' + families.serif
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    for (const [i, ch] of seal.entries()) {
      const x = seal.length <= 2 ? 0 : i < 2 ? 0.198 : -0.198
      const y = seal.length === 1 || (seal.length === 3 && i === 2) ? 0 : i % 2 ? 0.195 : -0.195
      ctx.fillText(ch, x * side, y * side)
    }
    ctx.restore()
  }
  return surface
}

// Lay out every line at output resolution in both preview and render workers.
// Each layer is rasterized once per edit, never once per video frame.
export function textSurface(c, w, h, canvas) {
  const surface = canvas || new OffscreenCanvas(1, 1)
  if (c.vertical) return verticalSurface(c, w, h, surface)
  const ctx = surface.getContext('2d')
  const size = Math.max(2, (Math.min(w, h) * c.size) / 100)
  const font = (c.face === 'serif' ? '600 ' : 'bold ') + size + 'px ' + families[c.face]
  ctx.font = font
  const fx = effects(c)
  const pad = Math.ceil(size * 0.37),
    bar = fx.rule ? Math.ceil(size * 0.42) : 0
  const maxWidth = Math.max(2, w * 0.94 - pad * 2 - bar)
  const rows = []
  const maxLines = Math.min(10, Math.max(1, Math.floor((h * 0.97 - 2 * pad) / (size * 1.26))))
  for (const line of (c.text || '').split('\n')) {
    let row = ''
    for (const token of line.match(/[a-zA-Z0-9_'’-]{1,12}\s?|./gu) || []) {
      if (row && ctx.measureText(row + token).width > maxWidth) {
        rows.push(row.trim())
        if (rows.length >= maxLines) break
        row = ''
      }
      row += token
    }
    if (rows.length >= maxLines) break
    rows.push(row.trim())
    if (rows.length >= maxLines) break
  }
  const width = Math.min(maxWidth, Math.max(1, ...rows.map((r) => ctx.measureText(r).width)))
  surface.width = Math.ceil(width + 2 * pad + bar)
  surface.height = Math.ceil(size * 1.26 * rows.length + 2 * pad)
  ctx.font = font
  ctx.textBaseline = 'middle'
  ctx.lineJoin = 'round'
  ctx.textAlign = c.align
  if (fx.box) {
    ctx.fillStyle = 'rgba(5,8,12,' + (c.plate ?? 72) / 100 + ')'
    ctx.beginPath()
    ctx.roundRect(0, 0, surface.width, surface.height, size * 0.16)
    ctx.fill()
  }
  if (fx.rule) {
    ctx.fillStyle = '#ffc15b'
    ctx.fillRect(pad * 0.65, pad, Math.max(2, size * 0.09), surface.height - pad * 2)
  }
  const x = pad + bar + (c.align === 'center' ? width / 2 : c.align === 'right' ? width : 0)
  if (fx.shadow) {
    ctx.shadowColor = 'rgba(0,0,0,.9)'
    ctx.shadowBlur = size * (fx.stroke ? 0.07 : 0.18)
    ctx.shadowOffsetY = size * 0.05
  }
  ctx.strokeStyle = 'rgba(7,8,12,.96)'
  ctx.lineWidth = size * 0.12
  ctx.fillStyle = c.color
  rows.forEach((row, i) => {
    const y = pad + size * (0.64 + i * 1.26)
    if (fx.stroke) ctx.strokeText(row, x, y, maxWidth)
    ctx.fillText(row, x, y, maxWidth)
  })
  return surface
}
export const ratios = [
  ['source', '原画幅'],
  ['16:9', '16:9 横屏'],
  ['9:16', '9:16 竖屏'],
  ['1:1', '1:1 方形'],
  ['4:5', '4:5 竖幅'],
  ['2.39:1', '2.39:1 宽银幕']
]
export function dimensions(p, cap = 0) {
  let w = p.width,
    h = p.height
  if (p.ratio && p.ratio !== 'source') {
    const [a, b] = p.ratio.split(':').map(Number)
    const long = Math.max(w, h)
    w = (long * a) / Math.max(a, b)
    h = (long * b) / Math.max(a, b)
  }
  const s = cap ? Math.min(1, cap / Math.min(w, h), (cap * 16) / 9 / Math.max(w, h)) : 1
  const even = (n) => Math.max(2, 2 * Math.round((n * s) / 2))
  return [even(w), even(h)]
}
export function bitRate(width, height, quality, fps) {
  const bits = { compact: 2.8, standard: 5, fine: 8 }[quality] || 5
  return Math.round(clamp(width * height * bits * Math.min(1.6, Math.max(1, fps / 30)), 1.6e6, 85e6))
}
