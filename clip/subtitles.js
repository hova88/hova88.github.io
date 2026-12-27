// All file timestamps stay in seconds until the edit is placed on a frame grid.
// The out point is always exclusive, including when a subtitle spans a cut.
import { clamp } from './time.js'
export const isSidecar = (f) => /\.(srt|ass|ssa|vtt)$/i.test(f.name)
export function clock(seconds, comma = false) {
  const ms = Math.max(0, Math.round(seconds * 1000))
  const pair = (x) => String(x).padStart(2, '0')
  return (
    pair(Math.floor(ms / 3600000)) +
    ':' +
    pair(Math.floor(ms / 60000) % 60) +
    ':' +
    pair(Math.floor(ms / 1000) % 60) +
    (comma ? ',' : '.') +
    String(ms % 1000).padStart(3, '0')
  )
}
function stamp(text) {
  const m = /^(?:(\d{1,3}):)?(\d\d?):(\d\d)[.,](\d{1,3})$/.exec(text.trim())
  if (!m || +m[2] > 59 || +m[3] > 59) return NaN
  return Number(m[1] || 0) * 3600 + Number(m[2]) * 60 + Number(m[3]) + Number('0.' + m[4])
}
export function plain(s, ass = false) {
  if (ass) {
    // Discard ASS vector paths and positioning tags, retain dialogue and line breaks.
    let drawing = false
    s = s
      .split(/(\{[^}]*\})/g)
      .map((part, i) => {
        if (!(i % 2)) return drawing ? '' : part
        for (const m of part.matchAll(/\\p(\d+)/g)) drawing = +m[1] !== 0
        return ''
      })
      .join('')
      .replace(/\\[Nn]/g, '\n')
      .replace(/\\h/g, ' ')
  }
  return s
    .replace(/<\/?(?:b|i|u|s|c|v|ruby|rt|lang|font|br)(?:[ .][^>]*)?\/?>/gi, (t) => (/^<br/i.test(t) ? '\n' : ''))
    .replace(/<\d\d:\d\d[:.\d]+>/g, '')
    .replace(/\{\\[^}]*\}/g, '')
    .replace(
      /&(lt|gt|amp|nbsp|quot|apos);/g,
      (_, k) => ({ lt: '<', gt: '>', amp: '&', nbsp: ' ', quot: '"', apos: "'" })[k]
    )
    .replace(/[\u0000-\u0008\u000b-\u001f]/g, '')
    .replace(/\n{2,}/g, '\n')
    .trim()
    .slice(0, 1200)
}
// Sweep the boundaries once. Simultaneous bilingual lines become one editable cue.
export function normalize(cues) {
  const events = []
  for (const c of cues) {
    if (!c.text || !(c.start >= 0 && c.end > c.start && c.end <= 604800)) continue
    if (events.length >= 60000) throw Error('字幕超过 30,000 句，请分段导入。')
    events.push([c.start, true, c], [c.end, false, c])
  }
  events.sort((a, b) => a[0] - b[0])
  const active = new Set(),
    out = []
  let t = 0
  for (const [at, incoming, cue] of events) {
    if (at > t && active.size) {
      const text = [...new Set([...active].map((x) => x.text))].join('\n').slice(0, 1200)
      const prev = out.at(-1)
      if (prev && prev.end === t && prev.text === text) prev.end = at
      else out.push({ start: t, end: at, text })
    }
    if (incoming) active.add(cue)
    else active.delete(cue)
    if (active.size > 80) throw Error('同一时间的字幕图层过多。')
    t = at
  }
  return out
}
export function parseSubtitles(input) {
  const source = input
    .replace(/^\uFEFF/, '')
    .replace(/\r\n?/g, '\n')
    .trim()
  const list = []
  if (/^\s*Dialogue\s*:/im.test(source) && !/^\s*[\d:]+[.,]\d+\s*-->/m.test(source)) {
    let keys = ['layer', 'start', 'end', 'style', 'name', 'marginl', 'marginr', 'marginv', 'effect', 'text']
    for (const line of source.split('\n')) {
      if (/^\s*Format:.*\bStart\b.*\bEnd\b.*\bText\b/i.test(line)) {
        keys = line
          .slice(line.indexOf(':') + 1)
          .toLowerCase()
          .split(',')
          .map((x) => x.trim())
      }
      if (!/^\s*Dialogue\s*:/i.test(line)) continue
      const parts = line.slice(line.indexOf(':') + 1).split(',')
      if (parts.length < keys.length) continue
      list.push({
        start: stamp(parts[keys.indexOf('start')]),
        end: stamp(parts[keys.indexOf('end')]),
        text: plain(parts.slice(keys.indexOf('text')).join(','), true)
      })
    }
  } else {
    const lines = source.split('\n')
    const timing = /^\s*([\d:]+[.,]\d{1,3})\s*-->\s*([\d:]+[.,]\d{1,3})(?:\s|$)/
    for (let i = 0; i < lines.length; i++) {
      const m = timing.exec(lines[i])
      if (!m) continue
      const text = []
      while (i + 1 < lines.length && lines[i + 1].trim() && !timing.test(lines[i + 1])) {
        if (/^\d+$/.test(lines[i + 1].trim()) && timing.test(lines[i + 2] || '')) break
        text.push(lines[++i])
      }
      list.push({ start: stamp(m[1]), end: stamp(m[2]), text: plain(text.join('\n')) })
    }
  }
  const cues = normalize(list)
  if (!cues.length) throw Error('没有读到带时间码的文本，请检查 SRT、VTT 或 ASS 文件。')
  return cues
}
export async function readSidecar(file) {
  if (file.size > 6e6) throw Error('字幕文件过大，请选择 6 MB 以内的文本字幕。')
  const bytes = new Uint8Array(await file.arrayBuffer())
  let text
  if (bytes[0] === 255 && bytes[1] === 254) text = new TextDecoder('utf-16le').decode(bytes)
  else if (bytes[0] === 254 && bytes[1] === 255) text = new TextDecoder('utf-16be').decode(bytes)
  else {
    try {
      text = new TextDecoder('utf-8', { fatal: true }).decode(bytes)
    } catch {
      text = new TextDecoder('gb18030').decode(bytes)
    }
  }
  return { name: file.name, cues: parseSubtitles(text), offset: 0 }
}
export function cueIndex(cues, time) {
  let lo = 0,
    hi = cues.length
  while (lo < hi) {
    const mid = (lo + hi) >>> 1
    if (cues[mid].end <= time) lo = mid + 1
    else hi = mid
  }
  return lo
}
export function inRange(track, start, frames, fps, at = 0) {
  if (!track) return []
  const from = start - (track.offset || 0) / 1000,
    list = [],
    cues = track.cues
  for (let i = cueIndex(cues, from); i < cues.length && cues[i].start < from + frames / fps; i++) {
    const c = cues[i]
    const a = clamp(Math.round((c.start - from) * fps), 0, frames)
    const b = clamp(Math.round((c.end - from) * fps), 0, frames)
    if (b > a) list.push({ at: at + a, len: b - a, text: c.text })
  }
  return list
}
export function asSrt(cues, fps) {
  return cues
    .filter((c) => c.text.trim())
    .sort((a, b) => a.at - b.at)
    .map((c, i) =>
      [
        String(i + 1),
        clock(c.at / fps, true) + ' --> ' + clock((c.at + c.len) / fps, true),
        c.text.trim().replace(/\n+/g, '\r\n'),
        ''
      ].join('\r\n')
    )
    .join('\r\n')
}
export function sidecarMatches(file, video) {
  const base = (f) => f.name.replace(/\.[^.]+$/, '').toLowerCase()
  const parent = (f) => f.webkitRelativePath?.split('/').slice(0, -1).join('/')
  return (
    (base(file) === base(video) || base(file).startsWith(base(video) + '.')) &&
    (!parent(file) || !parent(video) || parent(file) === parent(video))
  )
}
