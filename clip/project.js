import { tracks, mainCuts, end } from './model.js'
import * as bridge from './bridge.js'

export function serialize(p, assets) {
  const ids = [...new Set(p.clips.map((c) => c.asset))]
  const list = ids.map((id) => {
    const a = assets[id],
      original = a.original || a.file
    return {
      name: original.name,
      size: original.size,
      demo: !!a.demo,
      music: !!a.music,
      offset: a.offset ?? null,
      width: a.width || 0,
      height: a.height || 0,
      audio: !!a.audio,
      duration: a.duration
    }
  })
  const clips = p.clips.map((c) => ({ ...c, asset: ids.indexOf(c.asset) }))
  return JSON.stringify({ version: 'clip/1', assets: list, project: { ...p, clips } }, null, 2)
}
const fits = (n, min, max) => Number.isFinite(n) && n >= min && n <= max
function check(ok) {
  if (!ok) throw Error('无法识别此工程，请选择由 Clip Studio 保存的 .clip.json 文件。')
}
export function parseProject(text) {
  const { version, assets, project: p } = JSON.parse(text)
  check(
    version === 'clip/1' &&
      Array.isArray(assets) &&
      assets.length <= 500 &&
      Array.isArray(p?.clips) &&
      p.clips.length <= 2000
  )
  check(
    fits(p.fps, 1, 240) &&
      fits(p.width, 1, 8192) &&
      fits(p.height, 1, 8192) &&
      p.muted &&
      (!p.solo || tracks.includes(p.solo))
  )
  for (const a of assets) {
    check(
      typeof a.name === 'string' &&
        a.name.length <= 512 &&
        Number.isSafeInteger(a.size) &&
        a.size > 0 &&
        fits(a.duration, 0.001, 604800)
    )
    check(a.offset === null || fits(a.offset, 0, 604800))
    if (!a.music) check(fits(a.width, 1, 16384) && fits(a.height, 1, 16384))
  }
  const ids = new Set()
  for (const c of p.clips) {
    check(Number.isSafeInteger(c.id) && !ids.has(c.id) && Number.isInteger(c.asset) && assets[c.asset])
    ids.add(c.id)
    check(tracks.includes(c.track) && c.track !== 'A1' && (!c.track.startsWith('V') || !assets[c.asset].music))
    check(Number.isInteger(c.at) && c.at >= 0 && Number.isInteger(c.len) && c.len > 0 && end(c) <= 604800 * p.fps)
    check(
      fits(c.src, 0, assets[c.asset].duration) &&
        c.src + c.len / p.fps <= assets[c.asset].duration + 1 / p.fps + 0.001
    )
    for (const prop of ['gain', 'opacity', 'x', 'y']) check(fits(c[prop], 0, 100))
    check(fits(c.scale, 10, 200) && fits(c.fadeIn, 0, 10) && fits(c.fadeOut, 0, 10))
  }
  check(mainCuts(p).length > 0)
  for (const lane of tracks) {
    let stop = 0
    for (const c of p.clips.filter((c) => c.track === lane).sort((a, b) => a.at - b.at)) {
      check(c.at >= stop && (lane !== 'V1' || c.at === stop))
      stop = end(c)
    }
  }
  return { assets, project: p }
}
export function matches(a, file) {
  return a.size === file.size && a.name === file.name
}
export async function extract(original, ref, signal) {
  const ctrl = new AbortController(),
    stop = () => ctrl.abort()
  signal.addEventListener('abort', stop, { once: true })
  try {
    const { id } = await bridge.attach(original, ctrl, stop)
    const res = await fetch(bridge.base + id + '/export', {
      method: 'POST',
      signal: ctrl.signal,
      redirect: 'error',
      credentials: 'omit',
      body: JSON.stringify({ start: ref.offset, end: ref.offset + ref.duration, size: 0, sound: true })
    })
    if (!res.ok) throw Error('本地引擎无法还原选段')
    return new File([await res.blob()], ref.name, { type: 'video/mp4' })
  } finally {
    signal.removeEventListener('abort', stop)
    ctrl.abort()
  }
}
