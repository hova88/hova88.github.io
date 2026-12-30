import { tracks, mainCuts, end, validLanes, duckOptions } from './model.js?v=2.7.1'
import { letters, overlay, ratios, textKeys, effectKeys } from './art.js?v=2.7.1'
import { knownSize } from './page-source.js'
import { collection } from './folders.js'
import { validCamera } from './motion.js'
import { validGutter } from './gutter.js'
import { validJoin } from './spread.js'
import { fields } from './style-tools.js?v=2.7.1'
import { adjustments } from './color.js'

const sources = (c) => (c.spread ? [c.asset, c.spread.asset] : [c.asset])
const mediaClips = (p) => p.clips.filter((c) => !letters(c) && !c.gap)
export function projectIds(p) {
  return [...new Set(mediaClips(p).flatMap(sources))]
}
export function serialize(p, assets) {
  const media = mediaClips(p)
  const ids = projectIds(p)
  const indices = new Map(ids.map((id, i) => [id, i]))
  const stills = new Set(media.filter((c) => c.still).flatMap(sources))
  const list = ids.map((id) => {
    const a = assets[id],
      original = a.original || a.file
    return {
      name: original.name,
      size: original.size,
      ...(stills.has(id) && collection(original) ? { folder: collection(original) } : {}),
      demo: !!a.demo,
      music: !!a.music,
      image: !!a.image,
      ...(a.book ? { book: a.book, pages: a.pages } : {}),
      ...(a.take ? { take: true } : {}),
      offset: a.offset ?? null,
      width: a.width || (a.image && knownSize(a.file)?.width) || 0,
      height: a.height || (a.image && knownSize(a.file)?.height) || 0,
      audio: !!a.audio,
      duration: a.duration
    }
  })
  const clips = p.clips.map((c) =>
    letters(c) || c.gap
      ? c
      : {
          ...c,
          asset: indices.get(c.asset),
          ...(c.spread ? { spread: { ...c.spread, asset: indices.get(c.spread.asset) } } : {})
        }
  )
  // Pick the oldest compatible format. Readers that only know single
  // pages must reject a spread instead of silently dropping its right side.
  const modern =
    clips.some((c) => c.still || c.track === 'A4') ||
    list.some((a) => a.take) ||
    p.script !== undefined ||
    p.levels?.A4 !== undefined ||
    p.solo === 'A4' ||
    p.muted.A4 !== undefined
  const inscription = (s) =>
    s.vertical !== undefined ||
    s.spacing !== undefined ||
    s.seal !== undefined ||
    s.overrides?.some((key) => key === 'vertical' || key === 'spacing')
  const version =
    p.duckDb !== undefined ||
    clips.some((c) => c.albumRank !== undefined || (letters(c) && inscription(c))) ||
    p.styles?.some(inscription)
      ? 'clip/7'
      : clips.some((c) => c.gutter)
        ? 'clip/6'
        : clips.some((c) => c.spread)
          ? 'clip/5'
          : modern
            ? 'clip/4'
            : !clips.length || clips.some((c) => c.gap)
              ? 'clip/3'
              : 'clip/2'
  return JSON.stringify({ version, assets: list, project: { ...p, clips } }, null, 2)
}
const fits = (n, min, max) => Number.isFinite(n) && n >= min && n <= max
function check(ok) {
  if (!ok) throw Error('无法识别此工程，请选择由 Clip Studio 保存的 .clip.json 文件。')
}
function validStyle(c, advanced) {
  if (c.vertical !== undefined) check(advanced && typeof c.vertical === 'boolean')
  if (c.spacing !== undefined) check(advanced && fits(c.spacing, 0, 80))
  if (c.seal !== undefined)
    check(
      advanced &&
        c.track === 'T1' &&
        typeof c.seal === 'string' &&
        !/[\r\n]/.test(c.seal) &&
        Array.from(c.seal).length <= 4
    )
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
  const advanced = version === 'clip/7'
  const gutters = version === 'clip/6' || advanced
  const paired = version === 'clip/5' || gutters
  const modern = version === 'clip/4' || paired
  check(
    ['clip/1', 'clip/2', 'clip/3', 'clip/4', 'clip/5', 'clip/6', 'clip/7'].includes(version) &&
      Array.isArray(assets) &&
      assets.length <= (paired ? 12000 : modern ? 6000 : 500) &&
      Array.isArray(p?.clips) &&
      p.clips.length <= 6000
  )
  check(
    fits(p.fps, 1, 240) &&
      fits(p.width, 1, 8192) &&
      fits(p.height, 1, 8192) &&
      p.muted &&
      typeof p.muted === 'object' &&
      (!p.solo || ['A1', 'A2', 'A3', 'A4'].includes(p.solo)) &&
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
    if (a.folder !== undefined) check(modern && typeof a.folder === 'string' && a.folder.length <= 512)
    check(a.offset === null || fits(a.offset, 0, 604800))
    if (!a.music)
      check(
        (modern && a.image && a.width === 0 && a.height === 0) ||
          (fits(a.width, 1, a.image ? 100000000 : 16384) && fits(a.height, 1, a.image ? 100000000 : 16384))
      )
    if (a.image) check(!a.audio && (a.pages === undefined || a.pages === 1) && !a.music && a.offset === null)
    if (a.book !== undefined)
      check(
        !a.demo &&
          modern &&
          ['mobi', 'pdf'].includes(a.book) &&
          !a.image &&
          !a.music &&
          !a.audio &&
          a.offset === null &&
          Number.isInteger(a.pages) &&
          fits(a.pages, 1, 1000000)
      )
    if (a.take !== undefined)
      check(
        modern &&
          a.take === true &&
          a.music &&
          a.audio &&
          !a.demo &&
          a.offset === null &&
          /^VO-[0-9a-f-]+\.wav$/i.test(a.name)
      )
  }
  if (p.levels !== undefined) {
    check(p.levels && typeof p.levels === 'object' && !Array.isArray(p.levels))
    for (const [key, level] of Object.entries(p.levels))
      check(['A1', 'A2', 'A3', 'A4'].includes(key) && fits(level, 0, 100))
  }
  if (p.duckDb !== undefined) check(advanced && duckOptions.includes(p.duckDb))
  if (p.script !== undefined) check(modern && typeof p.script === 'string' && p.script.length <= 200000)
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
      validStyle(s, advanced)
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
    if (c.albumRank !== undefined)
      check(advanced && c.track === 'V1' && Number.isInteger(c.albumRank) && fits(c.albumRank, 1, 6000))
    if (c.gutter !== undefined) check(gutters && c.still && !c.spread && validGutter(c.gutter))
    if (c.spread !== undefined) {
      const s = c.spread
      check(paired && c.still && validJoin(s))
      const other = assets[s.asset]
      check(
        Number.isInteger(s.asset) &&
          other &&
          (other.book || other.image) &&
          Number.isInteger(s.page) &&
          fits(s.page, 1, other.pages || 1) &&
          (c.asset !== s.asset || c.page !== s.page)
      )
    }
    if (c.still !== undefined)
      check(modern && c.still === true && ['G1', 'V1', 'V2'].includes(c.track) && !c.gap)
    if (c.track === 'A4') check(modern)
    if (c.gap !== undefined) {
      check(
        ['clip/3', 'clip/4', 'clip/5', 'clip/6', 'clip/7'].includes(version) &&
          c.gap === true &&
          c.track === 'V1' &&
          c.asset === undefined &&
          !c.anchor
      )
      continue
    }
    for (const key of ['fadeHead', 'fadeTail'])
      if (c[key] !== undefined) check(Number.isSafeInteger(c[key]) && fits(c[key], 0, 604800 * p.fps))
    for (const prop of ['opacity', 'x', 'y']) check(fits(c[prop], 0, 100))
    if (overlay(c)) check(fits(c.enter, 0, 10) && fits(c.leave, 0, 10))
    if (letters(c)) {
      check(typeof c.text === 'string' && c.text.length <= 1200)
      validStyle(c, advanced)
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
    if (c.still) {
      check(
        Number.isInteger(c.asset) && a && (a.book || a.image) && !c.anchor && c.src === 0 && validCamera(c)
      )
      check(Number.isInteger(c.page) && fits(c.page, 1, a.pages || 1))
      for (const [key, , min, max] of adjustments) check(c[key] === undefined || fits(c[key], min, max))
      continue
    }
    check(!a?.book)
    check(
      Number.isInteger(c.asset) &&
        a &&
        (c.track === 'G1') === !!a.image &&
        (!c.track.startsWith('V') || !a.music)
    )
    check(fits(c.scale, 1, 500))
    if (a.image) {
      check(a.width > 0 && a.height > 0)
      continue
    }
    check(fits(c.src, 0, a.duration) && c.src + c.len / p.fps <= a.duration + 1 / p.fps + 0.001)
    check(fits(c.gain, 0, 100) && fits(c.fadeIn, 0, 10) && fits(c.fadeOut, 0, 10))
    for (const [key, , min, max] of adjustments) check(c[key] === undefined || fits(c[key], min, max))
  }
  const selectsOnly =
    ['clip/3', 'clip/4', 'clip/5', 'clip/6', 'clip/7'].includes(version) &&
    !p.clips.length &&
    !assets.length &&
    (p.selections?.length || p.script?.trim())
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
