import { tracks, mainCuts, end, validLanes } from './model.js'
import { letters, overlay, ratios, textKeys, effectKeys } from './art.js'
import { fields } from './style-tools.js'
import { adjustments } from './color.js'

export function serialize(p, assets) {
  const ids = [...new Set(p.clips.filter((c) => !letters(c) && !c.gap).map((c) => c.asset))]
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
  const clips = p.clips.map((c) => (letters(c) || c.gap ? c : { ...c, asset: ids.indexOf(c.asset) }))
  // New black segments have no source asset. Keep the old format whenever
  // possible, and make older readers reject rather than misread a gap.
  const version = !clips.length || clips.some((c) => c.gap) ? 'clip/3' : 'clip/2'
  return JSON.stringify({ version, assets: list, project: { ...p, clips } }, null, 2)
}
const fits = (n, min, max) => Number.isFinite(n) && n >= min && n <= max
function check(ok) {
  if (!ok) throw Error('无法识别此工程，请选择由 Clip Studio 保存的 .clip.json 文件。')
}
function validStyle(c) {
  check(
    ['sans', 'serif', 'mono'].includes(c.face) &&
      ['shadow', 'stroke', 'plain', 'box', 'rule'].includes(c.look) &&
      ['left', 'center', 'right'].includes(c.align) &&
      /^#[0-9a-f]{6}$/i.test(c.color) &&
      fits(c.size, 1, 30)
  )
  if (c.fx !== undefined)
    check(
      c.fx &&
        Object.keys(c.fx).length === effectKeys.length &&
        effectKeys.every((k) => typeof c.fx[k] === 'boolean')
    )
  if (c.plate !== undefined) check(fits(c.plate, 0, 100))
  for (const key of ['x', 'y', 'opacity']) check(fits(c[key], 0, 100))
  for (const key of ['enter', 'leave']) check(fits(c[key], 0, 10))
}
export function parseProject(text) {
  const { version, assets, project: p } = JSON.parse(text)
  check(
    ['clip/1', 'clip/2', 'clip/3'].includes(version) &&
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
  if (p.markers !== undefined) {
    check(Array.isArray(p.markers) && p.markers.length <= 500)
    const seen = new Set()
    for (const m of p.markers) {
      check(Number.isInteger(m.at) && fits(m.at, 0, 604800 * p.fps) && !seen.has(m.at))
      check(typeof m.name === 'string' && m.name.length <= 48)
      seen.add(m.at)
    }
  }
  if (p.styles !== undefined) {
    check(Array.isArray(p.styles) && p.styles.length <= 40)
    for (const s of p.styles) {
      check(typeof s.name === 'string' && s.name.length <= 40)
      check(Object.keys(s).every((k) => [...textKeys, 'name', 'fx', 'plate'].includes(k)))
      validStyle(s)
    }
  }
  if (p.selections !== undefined) {
    check(Array.isArray(p.selections) && p.selections.length <= 500)
    for (const ref of p.selections) {
      check(
        typeof ref.name === 'string' &&
          ref.name.length <= 512 &&
          Number.isSafeInteger(ref.size) &&
          ref.size > 0
      )
      check(typeof ref.label === 'string' && ref.label.length <= 64)
      check(fits(ref.fps, 1, 240) && Number.isInteger(ref.from) && Number.isInteger(ref.to))
      check(ref.from >= 0 && ref.from < ref.to && ref.to <= 604800 * ref.fps)
    }
  }
  const ids = new Set()
  const parents = new Map(mainCuts(p).map((c) => [c.id, c]))
  for (const c of p.clips) {
    check(Number.isSafeInteger(c.id) && c.id > 0 && !ids.has(c.id))
    ids.add(c.id)
    check(tracks.includes(c.track) && c.track !== 'A1')
    check(
      Number.isInteger(c.at) && c.at >= 0 && Number.isInteger(c.len) && c.len > 0 && end(c) <= 604800 * p.fps
    )
    if (c.gap !== undefined) {
      check(version === 'clip/3' && c.gap === true && c.track === 'V1' && c.asset === undefined && !c.anchor)
      continue
    }
    for (const key of ['fadeHead', 'fadeTail'])
      if (c[key] !== undefined) check(Number.isSafeInteger(c[key]) && fits(c[key], 0, 604800 * p.fps))
    for (const prop of ['opacity', 'x', 'y']) check(fits(c[prop], 0, 100))
    if (overlay(c)) check(fits(c.enter, 0, 10) && fits(c.leave, 0, 10))
    if (letters(c)) {
      check(typeof c.text === 'string' && c.text.length <= 1200)
      validStyle(c)
      if (c.overrides !== undefined)
        check(
          Array.isArray(c.overrides) &&
            c.overrides.length <= Object.keys(fields).length &&
            c.overrides.every((v) => typeof v === 'string' && Object.hasOwn(fields, v))
        )
      if (c.fixed !== undefined)
        check(c.track === 'CC' && typeof c.fixed === 'boolean' && !(c.fixed && c.anchor))
      if (c.anchor) {
        const v = parents.get(c.anchor)
        check(c.track === 'CC' && v && !v.gap && c.at >= v.at && end(c) <= end(v))
      }
      continue
    }
    const a = assets[c.asset]
    check(
      Number.isInteger(c.asset) &&
        a &&
        (c.track === 'G1') === !!a.image &&
        (!c.track.startsWith('V') || !a.music)
    )
    check(fits(c.scale, 1, 500))
    if (a.image) continue
    check(fits(c.src, 0, a.duration) && c.src + c.len / p.fps <= a.duration + 1 / p.fps + 0.001)
    check(fits(c.gain, 0, 100) && fits(c.fadeIn, 0, 10) && fits(c.fadeOut, 0, 10))
    for (const [key, , min, max] of adjustments) check(c[key] === undefined || fits(c[key], min, max))
  }
  const selectsOnly = version === 'clip/3' && !p.clips.length && !assets.length && p.selections?.length
  check((parents.size > 0 || selectsOnly) && validLanes(p))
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
