import { end, length } from './model.js'

// A marker starts a half-open interval. Reuse the exact same boundaries for
// chapter playback, recording, movie export and local subtitle files.
export function sections(p) {
  const stop = length(p)
  if (!stop) return []
  const markers = (p.markers || []).filter((m) => m.at < stop).sort((a, b) => a.at - b.at)
  if (!markers.length) return []
  if (markers[0].at > 0) markers.unshift({ at: 0, name: '片头' })
  return markers.map(({ at, name }, i) => ({
    from: at,
    to: markers[i + 1]?.at ?? stop,
    name: name.trim() || '标记 ' + (i + 1)
  }))
}

export function captionRange(cues, from, to) {
  return cues
    .filter((c) => c.at < to && end(c) > from)
    .map((c) => {
      const start = Math.max(c.at, from)
      return { ...c, at: start - from, len: Math.min(end(c), to) - start }
    })
}

// A numeric prefix keeps order stable even for duplicate or empty marker
// names. Reserve space for extensions, including on filesystems using UTF-8.
export function chapterJobs(parts, from, to) {
  const pad = Math.max(2, String(parts.length).length)
  return parts.flatMap((part, i) => {
    const a = Math.max(part.from, from)
    const b = Math.min(part.to, to)
    if (b <= a) return []
    const label = Array.from(part.name.replace(/[\\/:*?"<>|\x00-\x1f]/g, '-'))
      .slice(0, 48)
      .join('')
      .trim()
      .replace(/[. ]+$/, '')
    const prefix = String(i + 1).padStart(pad, '0')
    const clean = label.replace(new RegExp('^' + prefix + '\\s+'), '')
    const name = prefix + (clean ? ' ' + clean : '')
    return [{ from: a, to: b, name }]
  })
}

// First cue that has not ended yet. This includes the next line in a pause.
export function upcoming(cues, frame) {
  let lo = 0,
    hi = cues.length
  while (lo < hi) {
    const mid = (lo + hi) >>> 1
    if (end(cues[mid]) <= frame) lo = mid + 1
    else hi = mid
  }
  return lo
}
