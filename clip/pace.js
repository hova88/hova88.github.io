import { overlay } from './art.js'
import { mainCuts, end, length, validLanes } from './model.js'
import { resizeCamera, validCamera } from './motion.js'

export const spokenLength = (text) => Array.from(text.replace(/[\s\p{P}]/gu, '')).length

// A single mapping for every boundary keeps the drawing, dialogue and
// markers on the same frame. Never stretch recorded media implicitly.
export function paceRange(p, first, last) {
  const cuts = mainCuts(p)
  if (!Number.isInteger(first) || !Number.isInteger(last) || first < 1 || last < first || last > cuts.length)
    throw Error('请输入有效的起止镜号，范围 1 至 ' + cuts.length + '。')
  return { from: cuts[first - 1].at, to: end(cuts[last - 1]), first, last }
}

export function retimePages(p, { from, to }, target) {
  const span = to - from,
    delta = target - span
  if (![from, to, target].every(Number.isSafeInteger) || from < 0 || span < 1 || target < 1 || to > length(p))
    throw Error('请输入有效时长，如 02:30、00:02:30:12 或 3600f。')
  if (target < span / 2 || target > span * 2) throw Error('单次调速范围为 0.50 至 2.00 倍。')
  const map = (t) => (t <= from ? t : t >= to ? t + delta : from + Math.round(((t - from) * target) / span))
  const selected = mainCuts(p).filter((c) => c.at < to && end(c) > from)
  if (!selected.length || selected[0].at !== from || end(selected.at(-1)) !== to)
    throw Error('章节边界落在镜头中间，请改用镜号范围，或先在标记处分割。')
  if (selected.some((c) => !c.still && !c.gap) || !selected.some((c) => c.still))
    throw Error('请选择书页或图片镜头。已合成的视频请用原画工程调整。')
  const affected = new Map()
  let cc = 0,
    chars = 0,
    motion = 0,
    shifted = 0,
    warn = 0
  const clips = p.clips.map((c) => {
    if (end(c) <= from) return c
    const at = map(c.at),
      len = map(end(c)) - at
    if (len < 1) throw Error('调整会令片段不足一帧，请加长目标时长。')
    if (c.track === 'CC' && c.fixed && (at !== c.at || len !== c.len))
      throw Error('范围内或后方有固定字幕，需先取消固定。')
    const within = c.at < to
    if (c.track !== 'V1' && c.track !== 'CC') {
      if (within && !overlay(c))
        throw Error(c.track + ' 有录音、配乐或视频跨入此范围。请缩短范围，避免改变声画同步。')
      affected.set(c.track, (affected.get(c.track) || 0) + 1)
    }
    if (!within) shifted++
    if (within && c.track === 'CC') {
      cc++
      const n = spokenLength(c.text)
      chars += n
      if (n * p.fps > len * 6) warn++
    }
    if (within && c.motion) motion++
    if (c.at === at && c.len === len) return c
    const copy = { ...c, at, len }
    if (len !== c.len && c.motion) {
      resizeCamera(copy, c.len)
      if (copy.motion.length !== c.motion.length || !validCamera(copy))
        throw Error('调整会使关键帧重合，请加长目标时长。')
    }
    if (len !== c.len && overlay(c)) {
      for (const [fade, offset] of [
        ['enter', 'fadeHead'],
        ['leave', 'fadeTail']
      ]) {
        if (!c[fade]) continue
        // Preserve the starting opacity of a split fade. Bound both the
        // duration and the hidden part to the project's supported range.
        copy[fade] = Math.min(10, +((c[fade] * len) / c.len).toFixed(5))
        if (c[offset])
          copy[offset] = Math.min(Math.floor(p.fps * 604800), Math.round((c[offset] * copy[fade]) / c[fade]))
      }
    }
    return copy
  })
  const project = { ...p, clips }
  if (p.markers) {
    project.markers = p.markers.map((m) => ({ ...m, at: map(m.at) }))
    if (new Set(project.markers.map((m) => m.at)).size !== p.markers.length)
      throw Error('有两个标记将重合，请加长目标时长。')
  }
  if (length(project) > 604800 * p.fps || project.markers?.some((m) => m.at > 604800 * p.fps))
    throw Error('超出工程最大时长。')
  if (!validLanes(project)) throw Error('调整后有片段重叠，未写入。')
  return {
    project,
    delta,
    map,
    cc,
    chars,
    motion,
    shifted,
    warn,
    shots: selected.length,
    affected: [...affected.entries()]
  }
}
