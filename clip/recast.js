import { mainCuts, end, validLanes } from './model.js?v=2.7.2'

// Match each incoming picture to a complete cut. Never shift the film or
// stretch existing material to accommodate a different number of pages.
export function pictureSlots(p, assets, first, count, keepSound = true) {
  const cuts = mainCuts(p)
  let range
  if (Array.isArray(first)) {
    if (
      !count ||
      count !== first.length ||
      first.some((n, i) => !Number.isInteger(n) || n < 1 || n > cuts.length || (i && n <= first[i - 1]))
    )
      throw Error('请按时间顺序选择不重复的镜号。')
    range = first.map((n) => cuts[n - 1])
  } else {
    if (!Number.isInteger(first) || first < 1 || first > cuts.length)
      throw Error('起始镜号应在 1 到 ' + cuts.length + ' 之间。')
    const left = cuts.length - first + 1
    if (!Number.isInteger(count) || count < 1 || count > left)
      throw Error('从第 ' + first + ' 镜起只能换 ' + left + ' 镜。请减少页数或改起始镜号。')
    range = cuts.slice(first - 1, first - 1 + count)
  }
  const audio = range.filter((c) => !c.still && !c.gap && assets[c.asset]?.audio)
  let conflict = ''
  if (keepSound && audio.length) {
    // A3 can carry detached sound with no change to existing track faders.
    const occupied = p.clips.filter((c) => c.track === 'A3').sort((a, b) => a.at - b.at)
    let j = 0
    for (const c of audio) {
      while (j < occupied.length && end(occupied[j]) <= c.at) j++
      if (occupied[j]?.at < end(c)) {
        conflict = '音效轨已有片段。请先移开冲突片段，或取消保留这段原声。'
        break
      }
    }
    if (!conflict && p.clips.length + audio.length > 6000) conflict = '分离原声后超过 6000 个片段。'
    if (!conflict && (p.solo === 'A1' || p.solo === 'A3')) conflict = '请先关闭原声或音效的独听，再保留原声。'
    if (!conflict && (p.muted.A3 || (p.levels?.A3 ?? 100) !== 100))
      conflict = '请先取消音效轨静音并将其音量恢复到 0 dB，再保留原声。'
  }
  return { range, audio, conflict, from: range[0].at, to: end(range.at(-1)) }
}

export function replacePictures(p, plan, pictures, keepSound, nextId) {
  if (plan.conflict) throw Error(plan.conflict)
  if (pictures.length !== plan.range.length) throw Error('所选画面与镜头数量不符，请重新选择。')
  const remap = new Map()
  for (const [i, old] of plan.range.entries()) {
    const shot = pictures[i]
    Object.assign(shot, { at: old.at, len: old.len })
    if (old.albumRank) shot.albumRank = old.albumRank
    remap.set(old.id, shot)
  }
  const clips = p.clips.map((c) => {
    if (remap.has(c.id)) return remap.get(c.id)
    if (c.track === 'CC' && remap.has(c.anchor)) return { ...c, anchor: remap.get(c.anchor).id }
    return c
  })
  if (keepSound) {
    for (const c of plan.audio)
      clips.push({
        asset: c.asset,
        at: c.at,
        len: c.len,
        src: c.src,
        fadeIn: c.fadeIn,
        fadeOut: c.fadeOut,
        ...(c.fadeHead !== undefined ? { fadeHead: c.fadeHead } : {}),
        ...(c.fadeTail !== undefined ? { fadeTail: c.fadeTail } : {}),
        scale: 100,
        x: 50,
        y: 50,
        opacity: 100,
        id: nextId(),
        track: 'A3',
        gain: (c.gain * (p.levels?.A1 ?? 100)) / 100,
        muted: !!(c.muted || p.muted.A1)
      })
  }
  const result = { ...p, clips }
  delete result.demo
  if (!validLanes(result)) throw Error('换画后轨道有重叠，请检查放置范围。')
  return result
}
