import { tracks, mainCuts, end, validLanes } from './model.js'
import { letters, overlay, ratios } from './art.js'
import { adjustments } from './color.js'

export function serialize(p, assets) {
  const ids = [...new Set(p.clips.filter((c) => !letters(c)).map((c) => c.asset))]
  const list = ids.map((id) => {
    const a = assets[id],
      original = a.original || a.file
    return {
      name: original.name,
      size: original.size,
      demo: !!a.demo,
      music: !!a.music,
      image: !!a.image,
      offset: a.offset ?? null,
      width: a.width || 0,
      height: a.height || 0,
      audio: !!a.audio,
      duration: a.duration
    }
  })
  const clips = p.clips.map((c) => (letters(c) ? c : { ...c, asset: ids.indexOf(c.asset) }))
  return JSON.stringify({ version: 'clip/2', assets: list, project: { ...p, clips } }, null, 2)
}
const fits = (n, min, max) => Number.isFinite(n) && n >= min && n <= max
function check(ok) {
  if (!ok) throw Error('无法识别此工程，请选择由 Clip Studio 保存的 .clip.json 文件。')
}
export function parseProject(text) {
  const { version, assets, project: p } = JSON.parse(text)
  check(
    ['clip/1', 'clip/2'].includes(version) &&
      Array.isArray(assets) &&
      assets.length <= 500 &&
      Array.isArray(p?.clips) &&
      p.clips.length <= 6000
  )
  check(
    fits(p.fps, 1, 240) &&
      fits(p.width, 1, 8192) &&
      fits(p.height, 1, 8192) &&
      p.muted &&
      typeof p.muted === 'object' &&
      (!p.solo || ['A1', 'A2', 'A3'].includes(p.solo)) &&
      (!p.ratio || ratios.some(([r]) => r === p.ratio))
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
    if (a.image) check(!a.audio && !a.music && a.offset === null)
  }
  if (p.levels !== undefined) {
    check(p.levels && typeof p.levels === 'object' && !Array.isArray(p.levels))
    for (const [key, level] of Object.entries(p.levels))
      check(['A1', 'A2', 'A3'].includes(key) && fits(level, 0, 100))
  }
  if (p.name !== undefined) check(typeof p.name === 'string' && p.name.length <= 80)
  const ids = new Set()
  const parents = new Map(mainCuts(p).map((c) => [c.id, c]))
  for (const c of p.clips) {
    check(Number.isSafeInteger(c.id) && c.id > 0 && !ids.has(c.id))
    ids.add(c.id)
    check(tracks.includes(c.track) && c.track !== 'A1')
    check(Number.isInteger(c.at) && c.at >= 0 && Number.isInteger(c.len) && c.len > 0 && end(c) <= 604800 * p.fps)
    for (const prop of ['opacity', 'x', 'y']) check(fits(c[prop], 0, 100))
    if (overlay(c)) check(fits(c.enter, 0, 10) && fits(c.leave, 0, 10))
    if (letters(c)) {
      check(
        typeof c.text === 'string' &&
          c.text.length <= 1200 &&
          /^#[0-9a-f]{6}$/i.test(c.color) &&
          fits(c.size, 1, 30)
      )
      check(
        ['sans', 'serif', 'mono'].includes(c.face) &&
          ['shadow', 'stroke', 'plain', 'box', 'rule'].includes(c.look) &&
          ['left', 'center', 'right'].includes(c.align)
      )
      if (c.anchor) {
        const v = parents.get(c.anchor)
        check(c.track === 'CC' && v && c.at >= v.at && end(c) <= end(v))
      }
      continue
    }
    const a = assets[c.asset]
    check(
      Number.isInteger(c.asset) && a && (c.track === 'G1') === !!a.image && (!c.track.startsWith('V') || !a.music)
    )
    check(fits(c.scale, 1, 500))
    if (a.image) continue
    check(fits(c.src, 0, a.duration) && c.src + c.len / p.fps <= a.duration + 1 / p.fps + 0.001)
    check(fits(c.gain, 0, 100) && fits(c.fadeIn, 0, 10) && fits(c.fadeOut, 0, 10))
    for (const [key, , min, max] of adjustments) check(c[key] === undefined || fits(c[key], min, max))
  }
  check(parents.size > 0 && validLanes(p))
  return { assets, project: p }
}
export function matches(a, file) {
  return a.size === file.size && a.name === file.name
}
export async function extract(original, ref, signal) {
  const bridge = await import('./bridge.js')
  signal.throwIfAborted()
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
