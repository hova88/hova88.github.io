import { asSrt } from './subtitles.js'
import { downloadText } from './transcript.js'

import { spokenLines, markedLines, subtitleConflict } from './narration.js'

const $ = (id) => document.getElementById(id)
export function promptCues(root, p, status, mark) {
  const text = $('voiceScript'),
    toggle = $('cueMode'),
    paper = $('cuePaper')
  const bar = $('cueActions'),
    back = $('cueUndo'),
    next = $('cueNext'),
    count = $('cueCountNow')
  const opt = $('cueReview'),
    include = $('includeVoiceCC'),
    note = $('cueWarning')
  const span = $('cueSpan'),
    first = $('cueFirst'),
    last = $('cueLast')
  let enabled = false,
    lines = [],
    marks = [],
    phase = 'ready',
    pending = false,
    local = []
  function refresh() {
    const index = marks.length - 1
    paper.replaceChildren()
    for (let i = Math.max(0, index - 1); i < Math.min(lines.length, index + 7); i++) {
      const line = document.createElement('p')
      line.textContent = lines[i]
      if (i === index) line.className = 'current'
      if (i < index) line.className = 'previous'
      paper.append(line)
    }
    paper.scrollTop = 0
    count.textContent = marks.length + ' / ' + lines.length
    next.textContent = marks.length === lines.length ? '最后一句' : '下一句  ↵'
    next.disabled = marks.length >= lines.length || phase !== 'running' || pending
    back.disabled = marks.length < 2 || pending
  }
  function limits(reset = false) {
    const n = spokenLines(text.value).length
    const tail = last.value === last.max
    first.max = last.max = Math.max(1, n)
    if (reset || first.valueAsNumber > n) first.value = 1
    if (reset || tail || last.valueAsNumber > n) last.value = last.max
    $('cueAll').textContent = '全部 ' + n
  }
  $('cueAll').onclick = () => limits(true)
  text.addEventListener('input', () => {
    if (enabled) limits()
  })
  toggle.onclick = () => {
    enabled = !enabled
    toggle.setAttribute('aria-pressed', enabled)
    if (enabled) {
      limits(true)
      if (text.selectionEnd > text.selectionStart) {
        const from = text.value.slice(0, text.selectionStart)
        first.value = spokenLines(from.slice(0, from.lastIndexOf('\n') + 1)).length + 1
        last.value = Math.max(+first.value, spokenLines(text.value.slice(0, text.selectionEnd)).length)
      }
      status('每行一句，略过空行。可指定本次录制的起止句。按 Enter 开始下一句，录完可加入字幕或另存 SRT。')
    } else status('自动滚动提词，滚速为 0 时手动滚动。')
    setState(phase)
  }
  function prepare() {
    if (!enabled) return true
    lines = spokenLines(text.value)
    if (!lines.length) {
      status('请先输入文稿，每行一句。', true)
      return false
    }
    if (
      !first.value ||
      !last.value ||
      !first.validity.valid ||
      !last.validity.valid ||
      +first.value > +last.value
    ) {
      status('请在 1 到 ' + lines.length + ' 句之间指定本次录制范围。', true)
      return false
    }
    lines = lines.slice(+first.value - 1, +last.value)
    if (!lines.length || lines.length > 6000 || lines.some((s) => s.length > 1200)) {
      status('请填写文稿，每行最多 1200 字，最多 6000 行。也可关闭逐句打点。', true)
      return false
    }
    marks = [0]
    pending = false
    include.checked = true
    local = []
    return true
  }
  function setState(key) {
    phase = key
    const capturing = enabled && ['running', 'paused', 'counting', 'finishing'].includes(key)
    text.hidden = capturing
    paper.hidden = bar.hidden = !capturing
    span.hidden = !enabled || key !== 'ready'
    $('readFlow').hidden = capturing || !span.hidden
    toggle.disabled = key !== 'ready'
    opt.hidden = key !== 'review' || !enabled
    if (capturing) {
      paper.style.fontSize = $('scriptSize').value + 'px'
      refresh()
    }
  }
  $('scriptSize').addEventListener('change', (e) => (paper.style.fontSize = e.target.value + 'px'))
  next.onclick = () => {
    if (phase !== 'running' || pending || marks.length >= lines.length) return
    pending = true
    next.disabled = back.disabled = true
    mark()
  }
  function stamp(seconds) {
    if (!pending) return
    pending = false
    if (Math.round(seconds * p.fps) > Math.round(marks.at(-1) * p.fps)) marks.push(seconds)
    refresh()
  }
  back.onclick = () => {
    if (pending || marks.length < 2) return
    marks.pop()
    refresh()
  }
  const keyboard = (e) => {
    if (
      !root.isConnected ||
      !enabled ||
      !['running', 'paused'].includes(phase) ||
      e.ctrlKey ||
      e.altKey ||
      e.metaKey ||
      e.isComposing ||
      e.target.tagName === 'SELECT'
    )
      return
    if (e.key !== 'Enter' && e.key !== 'Backspace') return
    e.preventDefault()
    e.stopPropagation()
    if (!e.repeat) (e.key === 'Enter' ? next : back).click()
  }
  document.addEventListener('keydown', keyboard, true)
  function review(take, plan) {
    if (!enabled) return plan
    const frames = Math.ceil(take.seconds * p.fps - 1e-7)
    local = markedLines(lines, marks, frames, p.fps)
    const cues = local.map((c) => ({ ...c, at: c.at + (plan.pos || 0) }))
    const issue = plan.error || subtitleConflict(p, cues, plan.create ? 2 : 1)
    note.textContent = plan.error ? '' : issue
    $('includeCount').textContent = '同时加入 ' + cues.length + ' 条字幕'
    include.disabled = !!issue
    $('saveVoiceSRT').onclick = () =>
      downloadText(take.file.name.replace(/\.wav$/i, '.srt'), asSrt(local, p.fps))
    return include.checked && !issue ? { ...plan, cues } : plan
  }
  return {
    prepare,
    setState,
    review,
    stamp,
    reset: () => limits(true),
    get autoScroll() {
      return !enabled
    },
    close() {
      document.removeEventListener('keydown', keyboard, true)
    }
  }
}
