import { timecode } from './time.js'
import { end, mainCuts, nextFree } from './model.js'

export function takePlan(p, seconds, pos, extend = false) {
  if (!Number.isFinite(seconds) || seconds <= 0) return { error: '录音时长无效。' }
  const frames = Math.max(1, Math.ceil(seconds * p.fps - 1e-7))
  const stop = pos + frames
  const last = mainCuts(p).at(-1)
  if (
    !Number.isSafeInteger(pos) ||
    pos < 0 ||
    stop > p.fps * 604800 ||
    p.clips.length + (last ? 1 : 2) > 6000
  )
    return { error: '录音超出工程范围。' }
  if (nextFree(p, 'A4', pos, frames) !== pos) return { error: '此处有口播。请改用下一段空位或先调整原录音。' }
  const extra = last ? Math.max(0, stop - end(last)) : 0
  const canExtend = !!(extra && last.still)
  const description = !last
    ? '新建与录音等长的黑场，之后可放入书页。'
    : extra
      ? canExtend && extend
        ? '将延长最后一张图 ' + extra + ' 帧。'
        : '超过主画面的 ' + extra + ' 帧将保留音频，主画面为空。'
      : '保留所有画面和已有音轨。'
  return {
    frames,
    pos,
    stop,
    canExtend,
    extend: canExtend && extend ? extra : 0,
    create: !last,
    description: timecode(pos, p.fps) + ' → ' + timecode(stop, p.fps) + ' · ' + description
  }
}

export const spokenLines = (script) =>
  script
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)

// Worklet timestamps are relative to recorded samples, excluding all pauses.
// Round boundaries once so consecutive cues always share an edit point.
export function markedLines(lines, marks, frames, fps, pos = 0) {
  const ranges = []
  let end = 0
  for (let i = 0; i < marks.length && i < lines.length; i++) {
    const at = Math.round(marks[i] * fps)
    if (at >= frames || at < end || at < 0) continue
    end = Math.min(frames, Math.round((marks[i + 1] ?? frames / fps) * fps))
    if (end > at) ranges.push({ at: pos + at, len: end - at, text: lines[i] })
  }
  return ranges
}
export function subtitleConflict(p, cues, additions) {
  if (p.clips.length + additions + cues.length > 6000) return '加入字幕后将超过工程的 6000 个片段上限。'
  if (!cues.length) return ''
  const last = cues.at(-1)
  if (p.clips.some((c) => c.track === 'CC' && c.at < last.at + last.len && c.at + c.len > cues[0].at)) {
    return '与已有字幕重叠。可以单独保存 SRT。'
  }
  return ''
}
