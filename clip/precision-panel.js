import { node, button } from './ui.js'
import { parsePosition, timecode } from './time.js'
import { end, mainCuts } from './model.js'
import { trimPlan } from './precision.js'
import { icon } from './icons.js'

export function precisionPanel({
  box,
  p,
  c,
  items,
  asset,
  notify,
  trim,
  move,
  shift,
  listen,
  audition,
  changeRoll
}) {
  const clock = (n) => timecode(n, p.fps)
  const count = items.length
  const source = c.track === 'V1' && !c.gap && !c.still
  const start = source ? Math.round(((asset.offset || 0) + c.src) * p.fps) : c.at
  const container = node('div', 'precisionPanel')
  const offsets = node('div', 'timingFields')
  if (count === 1) {
    const entries = []
    if (!c.gap && !(c.still && c.track === 'V1'))
      entries.push(['入点', 'left', start], ['出点', 'right', start + c.len])
    entries.push(['时长', 'length', c.len])
    for (const [label, mode, n] of entries) {
      const line = node('div', 'timingField')
      const input = node('input', 'mono')
      const side = mode === 'length' ? 'right' : mode
      const name = (source ? '原片' : '图层') + label
      const commit = (diff) => {
        input.value = clock(n)
        if (!diff) return
        const draft = trimPlan(p, c.id, side, diff, asset?.duration)
        if (draft.error) return notify(draft.error)
        trim(draft, side)
      }
      input.value = clock(n)
      input.id = 'trim-' + mode
      input.autocomplete = 'off'
      input.spellcheck = false
      input.title = '时:分:秒:帧 · 可输入 12f 表示 12 帧 · ↑ ↓ 逐帧调整'
      input.setAttribute('aria-label', name)
      input.onfocus = () => input.select()
      input.onkeydown = (e) => {
        if (e.key === 'Enter' || e.key === 'Escape') {
          if (e.key === 'Escape') input.value = clock(n)
          input.blur()
        }
        if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
          e.preventDefault()
          const delta = (e.key === 'ArrowUp' ? 1 : -1) * (e.shiftKey ? 10 : 1)
          const current = parsePosition(input.value, p.fps)
          if (Number.isFinite(current)) input.value = clock(Math.max(0, current + delta))
        }
      }
      // Arrow nudges set value in code and do not fire a native change event.
      input.onblur = () => {
        const f = parsePosition(input.value, p.fps)
        if (!Number.isSafeInteger(f)) {
          input.value = clock(n)
          return notify('请输入有效的时分秒帧，或使用 12f 表示 12 帧。')
        }
        commit(f - n)
      }
      const title = node('label', '', label)
      title.htmlFor = input.id
      line.append(
        title,
        button('−', name + (mode === 'length' ? '缩短' : '提前') + '一帧', () => commit(-1)),
        input,
        button('+', name + (mode === 'length' ? '增加' : '延后') + '一帧', () => commit(1))
      )
      offsets.append(line)
    }
  } else {
    offsets.append(node('div', 'rangeInfo mono', clock(items[0].at) + ' → ' + clock(end(items.at(-1)))))
  }
  container.append(offsets)
  if (c.track === 'V1') {
    container.append(
      node(
        'small',
        'timingHint',
        (source ? '原片时码 · ' : '') + '修改时长会联动后续主镜头、原声和链接字幕。'
      )
    )
  }
  const actions = node('div', 'actions timeActions')
  if (c.track !== 'V1') {
    actions.append(
      button('−1 帧', '整体提前一帧 (,)', () => move(-1)),
      button('+1 帧', '整体延后一帧 (.)', () => move(1))
    )
  }
  if (c.track === 'CC') actions.append(button('校时', '批量校时与对齐', shift))
  const play = button('试听', '含前后余量试听 (R)', listen)
  play.id = 'audition'
  play.setAttribute('aria-pressed', !!audition.playing)
  icon(play, 'play')
  actions.append(play)
  container.append(actions)
  const opt = node('details', 'auditionSettings')
  const summary = node('summary')
  const renderSummary = () => {
    const shot =
      c.track === 'CC' && count === 1 && c.anchor && mainCuts(p).findIndex((x) => x.id === c.anchor) + 1
    const binding = shot
      ? '跟随镜头 ' + shot
      : c.fixed
        ? '固定时码'
        : c.track === 'CC' && count === 1
          ? '未链接'
          : ''
    summary.textContent =
      (binding ? binding + '  ·  ' : '') +
      (audition.solo ? '原声' : '试听') +
      ' 前 ' +
      audition.before +
      ' / 后 ' +
      audition.after +
      ' s'
  }
  renderSummary()
  opt.append(summary)
  const row = node('div', 'rollRow')
  for (const [key, label] of [
    ['before', '前'],
    ['after', '后']
  ]) {
    const input = node('input', 'mono')
    Object.assign(input, { type: 'number', min: 0, max: 15, step: 0.1, value: audition[key] })
    input.setAttribute('aria-label', '试听' + label + '余量秒')
    input.onchange = () => {
      if (!input.validity.valid || input.value === '') input.value = audition[key]
      audition[key] = +input.value
      changeRoll(audition)
      renderSummary()
    }
    row.append(label, input)
  }
  const original = node('label', '', '仅原声')
  const check = node('input')
  check.type = 'checkbox'
  check.checked = audition.solo
  check.onchange = () => {
    audition.solo = check.checked
    changeRoll(audition)
    renderSummary()
  }
  original.append(check)
  row.append(original)
  opt.append(row, node('small', 'timingHint', '单位为秒。试听不改变成片混音。'))
  container.append(opt)
  box.append(container)
}
