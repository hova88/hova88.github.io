import { end, mainCuts } from './model.js'
import { sections, upcoming } from './sections.js'
import { wavHeader } from './recording.js'

const lines = (p) => p.clips.filter((c) => c.track === 'CC').sort((a, b) => a.at - b.at)
const pictureEnd = (p) => {
  const last = mainCuts(p).at(-1)
  return last ? end(last) : 0
}

// Compare the complete caption track inside each possible target, not just
// titles, durations or the first few words. Source and destination can use a
// different number of picture clips, dimensions, source files and styles.
const wording = (c) => c.text.normalize('NFC').trim()

function destinations(p) {
  const stop = pictureEnd(p),
    cc = lines(p)
  if (!stop || !cc.length) throw Error('请先打开带字幕的目标工程。')
  const parts = sections(p).filter((s) => s.from < stop)
  if (!parts.length) parts.push({ from: 0, to: stop, name: '整片' })
  const endings = new Map(parts.map((s, i) => [Math.min(stop, s.to), i]))
  // A full recording of a volume can span several adjacent markers in
  // a compilation. Check only intervals with both endpoints on boundaries
  // and exactly the requested duration. Never match a partial script.
  return (span, source) => {
    const matches = []
    if (!source.length) return matches
    for (const [i, part] of parts.entries()) {
      const from = part.from,
        to = from + span
      const last = endings.get(to)
      if (last === undefined) continue
      const start = upcoming(cc, from)
      if (cc[start + source.length]?.at < to) continue
      const exact = source.every((line, j) => {
        const cue = cc[start + j]
        if (!cue || cue.at >= to) return false
        const a = Math.max(cue.at, from)
        return (
          a - from === line.at && Math.min(end(cue), to) - a === line.len && wording(cue) === wording(line)
        )
      })
      if (!exact) continue
      const name =
        from === 0 && to === stop ? '整片' : i === last ? part.name : part.name + ' 至 ' + parts[last].name
      matches.push({ from, to, name })
      if (matches.length > 1) break
    }
    return matches
  }
}

export function planVoiceMerge(p, sources) {
  const matchesFor = destinations(p)
  const refs = new Map(),
    rows = [],
    entries = []
  let empty = 0
  for (const { project: q, assets } of sources) {
    const takes = q.clips.filter((c) => c.track === 'A4')
    if (!takes.length) {
      empty++
      continue
    }
    const label = q.name || '录音工程'
    if (q.fps !== p.fps) throw Error(label + ' 的帧率不同，不能逐帧对齐。')
    const stop = pictureEnd(q)
    if (!stop || takes.some((c) => end(c) > stop)) throw Error(label + ' 的口播超出主画面，未写入。')
    const matches = matchesFor(stop, lines(q))
    if (!matches.length)
      throw Error(label + ' 的时长、字幕内容或时间点不一致。请选择相同节奏的原工程或分章工程。')
    if (matches.length !== 1) throw Error(label + ' 对应多个相同的章节，无法唯一定位。')
    const target = matches[0]
    for (const c of takes) {
      const a = assets[c.asset]
      if (!a?.take) throw Error(label + ' 的 A4 含其他音频，仅支持在 Studio 中录制的 WAV。')
      const ref = refs.get(a.name)
      if (ref && (ref.size !== a.size || ref.duration !== a.duration))
        throw Error('录音文件同名但内容不一致，请分开核对。')
      refs.set(a.name, a)
      entries.push({ name: a.name, cut: { ...c, at: target.from + c.at } })
    }
    rows.push({
      ...target,
      label,
      count: takes.length,
      muted: takes.filter((c) => c.muted).length,
      first: target.from + Math.min(...takes.map((c) => c.at)),
      last: target.from + Math.max(...takes.map(end))
    })
  }
  if (!entries.length) throw Error('所选工程还没有 A4 口播。录音确认加入时间线后，请另存工程再导入。')
  if (entries.length + p.clips.length > 6000) throw Error('合并将超过 6000 个片段，请减少所选工程。')
  const existing = p.clips.filter((c) => c.track === 'A4').sort((a, b) => a.at - b.at)
  entries.sort((a, b) => a.cut.at - b.cut.at)
  let cursor = 0,
    previous
  for (const { cut } of entries) {
    if (previous && cut.at < end(previous)) throw Error('所选的录音工程之间有重叠，请只保留一个版本。')
    while (existing[cursor] && end(existing[cursor]) <= cut.at) cursor++
    if (existing[cursor]?.at < end(cut))
      throw Error('与当前 A4 口播重叠。请先移开冲突片段或减少导入范围，原录音已保留。')
    previous = cut
  }
  return { entries, refs, rows: rows.sort((a, b) => a.from - b.from), empty }
}

// Clip Studio records PCM16, mono. Reading only the 44-byte header
// avoids decoding an entire chapter just to validate a supplied backup.
export async function verifyVoiceFile(file, ref) {
  const bad = () => Error('录音与保存的工程不符，请检查 ' + ref.name + '。')
  if (file.name !== ref.name || file.size !== ref.size || file.size <= 44 || file.size % 2) throw bad()
  const header = await file.slice(0, 44).arrayBuffer()
  const rate = new DataView(header).getUint32(24, true)
  const samples = (file.size - 44) / 2
  if (rate < 8000 || rate > 384000 || Math.abs(samples - ref.duration * rate) > 1.0001) throw bad()
  const expected = new Uint8Array(wavHeader(samples, rate))
  if (!new Uint8Array(header).every((b, i) => b === expected[i])) throw bad()
  return samples / rate
}
