import { anchorCaption, end, length, mainCuts, validLanes, split, pack, trim, followShots } from './model.js'
import { overlay } from './art.js'

// All proposed edits are in half-open, integer project frames. A rejected
// edit returns a reason and never mutates the sequence or the undo stack.
export function collision(clips) {
  const last = new Map()
  for (const c of [...clips].sort((a, b) => a.at - b.at)) {
    const prev = last.get(c.track)
    if (prev && end(prev) > c.at) return { a: prev, b: c, frames: Math.min(end(prev), end(c)) - c.at }
    last.set(c.track, c)
  }
}
export function collisionMessage(clips) {
  const conflict = collision(clips)
  if (!conflict) return ''
  const { a, b, frames } = conflict
  const label = (c) => (c.text ? '「' + c.text.replace(/\s+/g, ' ').slice(0, 12) + '」' : '片段')
  return a.track + ' ' + label(a) + ' 与' + label(b) + '重叠 ' + frames + ' 帧'
}
export function shiftPlan(p, ids, delta, { crop = false, follow = 'keep', trimNeighbor = false } = {}) {
  const chosen = new Set(ids)
  const stop = length(p)
  const selected = p.clips.filter((c) => chosen.has(c.id))
  if (!selected.length || !Number.isSafeInteger(delta) || selected.some((c) => c.track === 'V1'))
    return { error: '请选择要移动的图层或字幕。' }
  const range = [Math.min(...selected.map((c) => c.at)), Math.max(...selected.map(end))]
  if (range[0] + delta < 0 && !crop)
    return { error: '超出片头 ' + -(range[0] + delta) + ' 帧，请减少提前量或先留出空段。' }
  if (range[1] + delta > stop && !crop && selected.some(overlay))
    return { error: '超出片尾 ' + (range[1] + delta - stop) + ' 帧，请减少延后量或延长合成。' }
  const cuts = mainCuts(p)
  let removed = 0,
    clipped = 0,
    detached = 0
  const moved = [],
    clips = []
  for (const item of p.clips) {
    if (!chosen.has(item.id)) {
      clips.push(item)
      continue
    }
    const c = { ...item, at: item.at + delta }
    if (crop) {
      const out = Math.min(stop, end(c))
      c.at = Math.max(0, c.at)
      c.len = out - c.at
      if (c.len <= 0) {
        removed++
        continue
      }
      if (c.len !== item.len) clipped++
    }
    if (c.track === 'CC') {
      if (follow === 'fixed') c.fixed = true
      if (follow === 'shot') delete c.fixed
      if (delta || follow !== 'keep') {
        const parent = !c.fixed && cuts.find((v) => !v.gap && v.at <= c.at && end(v) >= end(c))
        if (parent) c.anchor = parent.id
        else delete c.anchor
      }
      if (item.anchor && !c.anchor) detached++
    }
    moved.push(c)
    clips.push(c)
  }
  if (!moved.length) return { error: '所有选中项都会移出合成。' }
  const conflict = collision(clips)
  let neighbor
  if (conflict) {
    const { a, b, frames } = conflict
    const first = chosen.has(a.id)
    const other = first ? b : a
    const shifted = first ? a : b
    const earlier = !first && delta < 0 && end(other) <= shifted.at - delta
    const later = first && delta > 0 && other.at >= end(shifted) - delta
    // Only shorten a stationary neighbour when the group crosses ONE
    // edge. Never swallow, reorder or automatically delete a whole cue.
    if (
      a.track === 'CC' &&
      !chosen.has(other.id) &&
      frames < other.len &&
      ((earlier && end(shifted) >= end(other)) || (later && shifted.at <= other.at))
    ) {
      const copy = { ...other, len: other.len - frames }
      if (later) copy.at += frames
      const index = clips.indexOf(other)
      clips[index] = copy
      if (!collision(clips)) neighbor = { clip: copy, frames, side: earlier ? '出点' : '入点' }
      if (!neighbor || !trimNeighbor) clips[index] = other
    }
    if (!neighbor || !trimNeighbor) return { error: collisionMessage(clips) + '，未移动。', neighbor }
  }
  const start = Math.min(...moved.map((c) => c.at))
  const finish = Math.max(...moved.map(end))
  const titles = clips.filter((c) => c.track === 'T1')
  const concurrent = moved.filter(
    (c) => c.track === 'CC' && titles.some((t) => t.at < end(c) && end(t) > c.at)
  ).length
  return { clips, moved, start, finish, removed, clipped, detached, concurrent, neighbor }
}

export function trimPlan(p, id, side, frames, assetDuration) {
  const c = p.clips.find((c) => c.id === id)
  if (!c || !Number.isInteger(frames) || !['left', 'right'].includes(side))
    return { error: '请填写有效的时码。' }
  const copy = { ...c }
  if (c.gap) copy.len += side === 'right' ? frames : -frames
  else trim(copy, side, frames, p.fps, overlay(c) ? length(p) / p.fps : assetDuration)
  if (copy.len < 1 || copy.len !== c.len + (side === 'left' ? -frames : frames))
    return { error: '超出可用范围。出点必须比入点至少晚一帧。' }
  if (
    c.still &&
    (end(copy) > 604800 * p.fps || (c.track === 'V1' && length(p) + copy.len - c.len > 604800 * p.fps))
  )
    return { error: '时长超出工程范围。' }
  const next = { ...p, clips: p.clips.map((v) => (v === c ? copy : v)) }
  if (c.track === 'V1') {
    const cuts = mainCuts(p).map((v) => (v === c ? copy : { ...v }))
    pack(cuts)
    const mapped = new Map(cuts.map((v) => [v.id, v]))
    next.clips = next.clips.map((v) => mapped.get(v.id) || (v.anchor ? { ...v } : v))
    followShots(next, p)
  } else anchorCaption(next, copy)
  const error = collisionMessage(next.clips)
  if (error) return { error }
  return { clips: next.clips, clip: copy }
}

export function previewBounds(p, items, before, after) {
  return [
    Math.max(0, Math.min(...items.map((c) => c.at)) - Math.round(before * p.fps)),
    Math.min(length(p), Math.max(...items.map(end)) + Math.round(after * p.fps))
  ]
}

// A gap in the packed primary lane is a real black/silent segment. Other
// lanes stay put unless explicitly requested. Work on a draft so the
// impact (including detached captions) can be shown before confirmation.
export function spacePlan(p, at, frames, lanes, currentId = 0) {
  if (
    !Number.isSafeInteger(at) ||
    at < 0 ||
    at > length(p) ||
    !Number.isSafeInteger(frames) ||
    frames < 1 ||
    frames + length(p) > 604800 * p.fps
  )
    return { error: '请指定合成范围内的插入点和至少一帧的时长。' }
  const tracks = new Set(lanes)
  if (!tracks.size) return { error: '请选择要留空的轨道。' }
  const draft = structuredClone(p)
  let uid = Math.max(currentId, ...p.clips.map((c) => c.id))
  const affected = new Set()
  let divided = 0,
    detached = 0,
    moved = 0,
    gap
  for (let c of [...draft.clips]) {
    if (!tracks.has(c.track) || end(c) <= at) continue
    if (c.at < at) {
      const left = c
      c = split(draft, c, at, ++uid)
      if (!left.gap) {
        // When an insertion crosses an existing fade, keep both original
        // envelopes in source time on either side of the silence.
        const [rise, fall] = overlay(left) ? ['enter', 'leave'] : ['fadeIn', 'fadeOut']
        const original = p.clips.find((v) => v.id === left.id)
        if (original[rise] * p.fps > left.len + (original.fadeHead || 0)) {
          c[rise] = original[rise]
          c.fadeHead = (original.fadeHead || 0) + left.len
        }
        if (original[fall] * p.fps > c.len + (original.fadeTail || 0)) {
          left[fall] = original[fall]
          left.fadeTail = (original.fadeTail || 0) + c.len
        }
      }
      divided++
    }
    c.at += frames
    affected.add(c.id)
    moved++
  }
  if (tracks.has('V1')) {
    gap = { id: ++uid, track: 'V1', at, len: frames, gap: true }
    draft.clips.push(gap)
  }
  if (!moved && !gap) return { error: '插入点之后，这些轨道没有片段可后移。' }
  if (draft.clips.length > 6000) return { error: '已达到工程片段数量上限。' }
  // A caption left behind must not suddenly belong to a different shot.
  const cuts = new Map(mainCuts(draft).map((c) => [c.id, c]))
  for (const c of draft.clips) {
    if (c.track !== 'CC' || !c.anchor) continue
    const shot = cuts.get(c.anchor)
    const prior = p.clips.find((s) => s.id === c.anchor)
    if (
      shot &&
      c.at >= shot.at &&
      end(c) <= end(shot) &&
      (affected.has(c.id) ? frames : 0) === shot.at - prior.at
    )
      continue
    if (tracks.has('V1') && tracks.has('CC')) {
      anchorCaption(draft, c)
      if (c.anchor) continue
    }
    delete c.anchor
    c.fixed = true
    detached++
  }
  if (!validLanes(draft)) return { error: '留空后轨道冲突。' }
  return { clips: draft.clips, moved, divided, detached, gap, uid, duration: length(draft) }
}

export function snapDelta(bounds, delta, marks, framesPerPixel, enabled = true) {
  if (!enabled || !delta) return { delta }
  const radius = Math.min(6, framesPerPixel * 7)
  let nearest
  for (const bound of bounds) {
    for (const mark of marks) {
      if ((mark.frame - bound) * delta <= 0) continue
      const distance = Math.abs(mark.frame - (bound + delta))
      if (distance <= radius && (!nearest || distance < nearest.distance))
        nearest = { mark, distance, delta: mark.frame - bound }
    }
  }
  return nearest || { delta }
}
export function overlaps(a, b) {
  return a[0] < b[0] + b[2] && b[0] < a[0] + a[2] && a[1] < b[1] + b[3] && b[1] < a[1] + a[3]
}
