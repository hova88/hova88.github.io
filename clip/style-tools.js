import { effects, textKeys, effectKeys } from './art.js?v=2.7.0'

export const fields = {
  x: '水平位置',
  y: '垂直位置',
  align: '对齐',
  face: '字体',
  vertical: '竖排',
  spacing: '竖排字距',
  size: '字号',
  color: '颜色',
  opacity: '不透明度',
  enter: '淡入',
  leave: '淡出',
  rule: '竖线',
  stroke: '描边',
  shadow: '阴影',
  box: '底板',
  plate: '底板浓度'
}
export const colors = [
  ['白色', '#ffffff'],
  ['暖黄', '#ffdd78'],
  ['朱红', '#ff605e'],
  ['天蓝', '#65b6ff'],
  ['薄荷', '#6ce6be'],
  ['淡紫', '#c8a9ff']
]
export const effectFields = [...effectKeys, 'plate']
const expanded = (keys) => new Set([...keys].flatMap((key) => (key === 'look' ? effectFields : [key])))
export function setEffect(c, key, enabled) {
  c.fx = { ...effects(c), [key]: enabled }
  c.look = ['rule', 'stroke', 'box', 'shadow'].find((k) => c.fx[k]) || 'plain'
}
export function styleOf(c) {
  const style = {}
  for (const key of [...textKeys, 'fx', 'plate'])
    if (c[key] !== undefined) style[key] = structuredClone(c[key])
  return style
}
export function identical(a, b, key) {
  if (effectKeys.includes(key)) return effects(a)[key] === effects(b)[key]
  if (key === 'vertical') return !!a.vertical === !!b.vertical
  if (key === 'spacing') return (a.spacing ?? 12) === (b.spacing ?? 12)
  if (key === 'plate') return (a.plate ?? 72) === (b.plate ?? 72)
  if (key !== 'look') return a[key] === b[key]
  const left = effects(a),
    right = effects(b)
  return (a.plate ?? 72) === (b.plate ?? 72) && Object.keys(left).every((k) => left[k] === right[k])
}
export function protect(c, keys, on = true) {
  if (c.track !== 'CC') return
  const set = expanded(c.overrides || [])
  for (const key of expanded(keys)) {
    if (!Object.hasOwn(fields, key)) continue
    if (on) set.add(key)
    else set.delete(key)
  }
  if (set.size) c.overrides = [...set]
  else delete c.overrides
}

// A style operation can only copy whitelisted visual attributes. Never
// merge cue contents, timing, asset IDs or shot bindings from a preset.
export function syncPlan(reference, targets, keys, preserve = true, keepVariants = false) {
  // Version 1/2 projects have no override metadata. When requested, retain
  // non-majority colours among targets. With no majority, ask before replacing.
  const palette = new Map()
  for (const target of targets) {
    if (target.track !== 'CC' || target.id === reference.id) continue
    const color = target.color.toLowerCase()
    palette.set(color, (palette.get(color) || 0) + 1)
  }
  const total = [...palette.values()].reduce((n, v) => n + v, 0)
  const common = [...palette].find(([, n]) => n > total / 2)?.[0]
  const variable = palette.size > 1
  const changes = [],
    details = []
  const requested = [...expanded(keys)].filter((key) => Object.hasOwn(fields, key))
  let protectedCount = 0
  for (const c of targets) {
    if (c.id === reference.id || c.track !== 'CC') continue
    const copy = { ...c }
    const overrides = expanded(c.overrides || [])
    const updated = []
    let skipped = false
    for (const key of requested) {
      if (
        (key === 'color' && variable && keepVariants && c.color.toLowerCase() !== common) ||
        (preserve && overrides.has(key))
      ) {
        skipped = true
        continue
      }
      const differs = !identical(copy, reference, key)
      if (differs) {
        if (effectKeys.includes(key)) setEffect(copy, key, effects(reference)[key])
        else if (reference[key] === undefined) delete copy[key]
        else copy[key] = reference[key]
        if (key === 'enter') delete copy.fadeHead
        if (key === 'leave') delete copy.fadeTail
      }
      const unlock = !preserve && overrides.has(key)
      if (unlock) protect(copy, [key], false)
      if (differs || unlock) updated.push(fields[key] + (unlock ? '（解除保护）' : ''))
    }
    if (updated.length) {
      changes.push(copy)
      details.push({ cue: c, updated })
    }
    if (skipped) protectedCount++
  }
  return { changes, details, protectedCount, variable, common }
}
