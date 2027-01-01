import { tracks, end, validLanes, duckOptions } from './model.js?v=2.7.2-review'
import { letters, overlay, ratios, textKeys, effectKeys } from './art.js?v=2.7.2'
import { knownSize } from './page-source.js'
import { collection } from './folders.js'
import { validCamera } from './motion.js'
import { validGutter } from './gutter.js'
import { validJoin } from './spread.js'
import { fields } from './style-tools.js?v=2.7.2'
import { adjustments } from './color.js'

const sources = (c) => (c.spread ? [c.asset, c.spread.asset] : [c.asset])
const mediaClips = (p) => p.clips.filter((c) => !letters(c) && !c.gap)
export function projectIds(p) {
  return [...new Set(mediaClips(p).flatMap(sources))]
}
export function serialize(p, assets) {
  // Older readers use a missing field for "off", just like the mixer.
  if (p.duckDb === 0) p = { ...p, duckDb: undefined }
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
const record = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)
function validator(section) {
  return (ok, reason = '参数无效') => {
    if (!ok) throw Error('无法打开工程，' + section + ' · ' + reason + '。')
  }
}
function validStyle(c, advanced, check) {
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
  let source
  try {
    source = JSON.parse(text)
  } catch {
    throw Error('工程 JSON 格式不正确，请检查 .clip.json 文件是否完整。')
  }
  const check = validator('工程文件')
  check(record(source), '内容无效，请选择 .clip.json 文件')
  const { version, assets, project: p } = source
  check(
    ['clip/1', 'clip/2', 'clip/3', 'clip/4', 'clip/5', 'clip/6', 'clip/7'].includes(version),
    '版本无法识别，请确认所选文件或更新 Clip Studio'
  )
  const advanced = version === 'clip/7'
  const gutters = version === 'clip/6' || advanced
  const paired = version === 'clip/5' || gutters
  const modern = version === 'clip/4' || paired
  const maxAssets = paired ? 12000 : modern ? 6000 : 500
  check(Array.isArray(assets), '素材列表缺失或无效')
  check(assets.length <= maxAssets, '素材数量超过 ' + maxAssets + ' 份')
  check(Array.isArray(p?.clips), '片段列表缺失或无效')
  check(p.clips.length <= 6000, '片段数量超过 6000 个，请分章保存')
  check(
    fits(p.fps, 1, 240) &&
      fits(p.width, 1, 8192) &&
      fits(p.height, 1, 8192) &&
      p.muted &&
      typeof p.muted === 'object' &&
      (!p.solo || ['A1', 'A2', 'A3', 'A4'].includes(p.solo)) &&
      (!p.ratio || ratios.some(([r]) => r === p.ratio)),
    '画幅、帧率或轨道设置无效'
  )
  for (const [i, a] of assets.entries()) {
    const check = validator('素材 ' + (i + 1))
    check(record(a))
    check(
      typeof a.name === 'string' &&
        a.name.length <= 512 &&
        Number.isSafeInteger(a.size) &&
        a.size > 0 &&
        fits(a.duration, 0.001, 604800),
      '文件名、大小或时长无效'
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
  if (p.duckDb !== undefined) {
    check(advanced, '口播压低配乐设置 duckDb 需要 clip/7 格式')
    if (p.duckDb === 0) delete p.duckDb
    else check(duckOptions.includes(p.duckDb), 'duckDb 应为数字 0（关闭）或 ' + duckOptions.join('、'))
  }
  if (p.script !== undefined)
    check(modern && typeof p.script === 'string' && p.script.length <= 200000, '文稿无效或超过 20 万字')
  if (p.name !== undefined) check(typeof p.name === 'string' && p.name.length <= 80)
  if (p.markers !== undefined) {
    check(Array.isArray(p.markers) && p.markers.length <= 500, '标记列表无效或超过 500 条')
    const seen = new Set()
    for (const [i, m] of p.markers.entries()) {
      const check = validator('标记 ' + (i + 1))
      check(record(m))
      check(Number.isInteger(m.at) && fits(m.at, 0, 604800 * p.fps) && !seen.has(m.at))
      check(typeof m.name === 'string' && m.name.length <= 48)
      seen.add(m.at)
    }
  }
  if (p.reviewNotes !== undefined) {
    check(Array.isArray(p.reviewNotes) && p.reviewNotes.length <= 500, '审片笔记无效或超过 500 条')
    const seen = new Set()
    for (const [i, note] of p.reviewNotes.entries()) {
      const check = validator('审片笔记 ' + (i + 1))
      check(record(note))
      // Trimming the cut may leave valid notes beyond its current end.
      check(
        Number.isInteger(note.at) && fits(note.at, 0, 604800 * p.fps) && !seen.has(note.at),
        '帧号重复或无效'
      )
      check(
        typeof note.text === 'string' && note.text.length <= 160 && !/[\r\n\u2028\u2029]/.test(note.text),
        '内容须为 160 字以内的单行文本'
      )
      check(typeof note.done === 'boolean', '完成状态无效')
      seen.add(note.at)
    }
  }
  if (p.styles !== undefined) {
    check(Array.isArray(p.styles) && p.styles.length <= 40)
    for (const [i, s] of p.styles.entries()) {
      const check = validator('样式 ' + (i + 1))
      check(record(s))
      check(typeof s.name === 'string' && s.name.length <= 40)
      check(Object.keys(s).every((k) => [...textKeys, 'name', 'fx', 'plate'].includes(k)))
      validStyle(s, advanced, check)
    }
  }
  if (p.selections !== undefined) {
    check(Array.isArray(p.selections) && p.selections.length <= 500)
    for (const [i, ref] of p.selections.entries()) {
      const check = validator('选段 ' + (i + 1))
      check(record(ref))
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
  // Captions can precede the shot they reference. Index without sorting the timeline.
  const parents = new Map()
  for (const c of p.clips) if (c?.track === 'V1') parents.set(c.id, c)
  for (const [i, c] of p.clips.entries()) {
    const check = validator('片段 ' + (i + 1))
    check(record(c))
    check(Number.isSafeInteger(c.id) && c.id > 0 && !ids.has(c.id), '编号重复或无效')
    ids.add(c.id)
    check(tracks.includes(c.track) && c.track !== 'A1', '轨道无效')
    check(
      Number.isInteger(c.at) && c.at >= 0 && Number.isInteger(c.len) && c.len > 0 && end(c) <= 604800 * p.fps,
      '起始帧或时长无效'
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
      validStyle(c, advanced, check)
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
        check(
          c.track === 'CC' && v && !v.gap && c.at >= v.at && end(c) <= end(v),
          '字幕链接失效或超出所连镜头'
        )
      }
      continue
    }
    const a = assets[c.asset]
    if (c.still) {
      check(
        Number.isInteger(c.asset) && a && (a.book || a.image) && !c.anchor && c.src === 0 && validCamera(c),
        '图像引用或运镜参数无效'
      )
      check(Number.isInteger(c.page) && fits(c.page, 1, a.pages || 1), '页码超出素材范围')
      for (const [key, , min, max] of adjustments) check(c[key] === undefined || fits(c[key], min, max))
      continue
    }
    check(!a?.book)
    check(
      Number.isInteger(c.asset) &&
        a &&
        (c.track === 'G1') === !!a.image &&
        (!c.track.startsWith('V') || !a.music),
      '素材引用无效或与轨道不符'
    )
    check(fits(c.scale, 1, 500))
    if (a.image) {
      check(a.width > 0 && a.height > 0)
      continue
    }
    check(
      fits(c.src, 0, a.duration) && c.src + c.len / p.fps <= a.duration + 1 / p.fps + 0.001,
      '入点或时长超出素材范围'
    )
    check(fits(c.gain, 0, 100) && fits(c.fadeIn, 0, 10) && fits(c.fadeOut, 0, 10))
    for (const [key, , min, max] of adjustments) check(c[key] === undefined || fits(c[key], min, max))
  }
  const selectsOnly =
    ['clip/3', 'clip/4', 'clip/5', 'clip/6', 'clip/7'].includes(version) &&
    !p.clips.length &&
    !assets.length &&
    (p.selections?.length || p.script?.trim())
  check(parents.size > 0 || selectsOnly, '主画面缺失')
  check(validLanes(p), '时间线有同轨重叠或主画面缺口')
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
