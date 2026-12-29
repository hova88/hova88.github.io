import { paceRange, retimePages, spokenLength } from './pace.js'
import { promptLines } from './timed-reader.js'
import { mainCuts, length, end } from './model.js'
import { sections, upcoming } from './sections.js'
import { parsePosition, timecode } from './time.js'

const $ = (id) => document.getElementById(id)

export function paceDialog({ p, at, dialog, apply, back }) {
  const cuts = mainCuts(p),
    parts = sections(p)
  if (!cuts.length) return
  dialog('调整讲解节奏', $('pacePanel').innerHTML)
  const part = $('pacePart'),
    first = $('paceFirst'),
    last = $('paceLast'),
    speed = $('paceSpeed'),
    target = $('paceLength')
  const msg = $('paceNote'),
    confirm = $('paceConfirm'),
    consent = $('paceConsent')
  const tc = (t) => timecode(t, p.fps)
  first.max = last.max = cuts.length
  const cursor = Math.min(cuts.length, upcoming(cuts, at) + 1)
  first.value = last.value = cursor
  for (const [i, s] of parts.entries()) part.add(new Option(s.name, '' + i))
  const nearest = parts.findIndex((s) => s.from <= at && s.to > at)
  part.value = nearest < 0 ? 'all' : '' + nearest
  $('paceBack').hidden = !back
  $('paceBack').onclick = back
    ? () => {
        rehearse(null)
        back()
      }
    : null
  const rehearse = trialReader(p, at)
  let current,
    frames,
    mode = 'rate'
  function range() {
    if (part.value === 'shots') return paceRange(p, +first.value, +last.value)
    if (part.value === 'all') return paceRange(p, 1, cuts.length)
    return parts[+part.value]
  }
  function controls() {
    const invalid = !current || !current.delta
    confirm.disabled = invalid || (!consent.checked && !!current?.affected.length)
    confirm.textContent = invalid ? '应用调整' : '应用至 ' + current.shots + ' 镜'
  }
  function update() {
    rehearse(null)
    current = null
    $('paceRisk').hidden = true
    consent.checked = false
    msg.classList.remove('error')
    $('paceInput').textContent = $('paceOutput').textContent = '—'
    $('paceStats').textContent = ''
    $('paceShots').hidden = part.value !== 'shots'
    try {
      const scope = range()
      if (!scope) throw Error('请选择要调整的范围。')
      const { from, to } = scope
      const span = to - from
      if (mode === 'rate') {
        frames = Math.round((span * 100) / Number(speed.value))
        target.value = tc(frames)
      } else {
        frames = parsePosition(target.value, p.fps)
        if (Number.isFinite(frames) && frames > 0) speed.value = Math.round((span * 100) / frames)
      }
      const factor = mode === 'rate' ? speed.value / 100 : span / frames
      $('paceValue').textContent = Number.isFinite(factor) ? factor.toFixed(2) + '×' : '—'
      speed.style.setProperty('--pct', (speed.value - 50) / 1.5 + '%')
      for (const b of $('paceRates').querySelectorAll('button'))
        b.setAttribute('aria-pressed', String(+b.dataset.rate === Math.round(factor * 100)))
      $('paceInput').textContent = tc(span)
      const plan = retimePages(p, scope, frames)
      const rate = Math.round((plan.chars * 60 * p.fps) / frames)
      $('paceOutput').textContent = tc(length(plan.project))
      $('paceStats').textContent = [
        plan.shots + ' 镜',
        plan.motion + ' 段运镜',
        plan.cc + ' 句',
        ...(rate ? ['约 ' + rate + ' 字/分钟'] : [])
      ].join('  ·  ')
      const shift = plan.delta
      const later = plan.shifted
        ? '后续 ' + plan.shifted + ' 个片段' + (shift > 0 ? '推后' : '提前') + ' ' + Math.abs(shift) + ' 帧。'
        : ''
      msg.textContent = shift
        ? '字幕、运镜和标记同步调整。' +
          later +
          (plan.warn ? plan.warn + ' 句超过每秒 6 字。' : '') +
          '可撤销。'
        : '可输入分:秒、时:分:秒:帧，或帧数加 f。小于 1× 会留出更多口播时间。'
      if (shift && plan.affected.length) {
        $('paceRisk').hidden = false
        $('paceList').textContent =
          '同时移动或调整 ' +
          plan.affected.map(([lane, n]) => lane + ' ' + n + ' 段').join('、') +
          '。保留录音和视频原速。'
      }
      rehearse(plan, scope)
      current = plan
    } catch (e) {
      msg.textContent = e.message
      msg.classList.add('error')
    }
    controls()
  }
  target.oninput = () => {
    mode = 'target'
    update()
  }
  target.onblur = () => {
    if (mode === 'target' && current) target.value = tc(frames)
  }
  first.oninput =
    last.oninput =
    part.onchange =
    speed.oninput =
      () => {
        mode = 'rate'
        update()
      }
  for (const b of $('paceRates').querySelectorAll('button'))
    b.onclick = () => {
      speed.value = b.dataset.rate
      mode = 'rate'
      update()
    }
  consent.onchange = controls
  confirm.onclick = () => {
    if (!current || confirm.disabled) return
    $('modal').close()
    apply(current)
  }
  update()
}

// Test the proposed timing without moving the playhead, requesting a
// microphone, or building a second timeline. A changed rate restarts the
// current line, even if the user jumped there from the densest cue.
function trialReader(p, at) {
  const cues = p.clips.filter((c) => c.track === 'CC').sort((a, b) => a.at - b.at)
  if (!cues.length) return () => {}
  const style = promptLines(cues, p.script)
  const chars = cues.map((c) => spokenLength(c.text))
  const root = $('paceRead'),
    spoken = $('paceSpoken'),
    following = $('paceFollowing'),
    play = $('pacePlay'),
    prev = $('pacePrev'),
    next = $('paceNext'),
    fast = $('paceDensest'),
    status = $('paceCount'),
    left = $('paceLeft'),
    progress = $('paceProgress')
  let map,
    range,
    index = -1,
    first,
    last,
    dense,
    raf,
    run = false,
    frame,
    stamp
  const start = (i) => map(Math.max(range.from, cues[i].at))
  const stop = (i) => map(Math.min(range.to, end(cues[i])))
  function pause() {
    cancelAnimationFrame(raf)
    run = false
    play.setAttribute('aria-pressed', 'false')
    play.textContent = '试读'
  }
  function display(f) {
    frame = f
    while (index < last && f >= stop(index)) index++
    const a = start(index),
      b = stop(index)
    const waiting = f < a
    const key = [index, waiting].join()
    if (stamp !== key) {
      stamp = key
      const rate = (chars[index] * p.fps) / (map(end(cues[index])) - map(cues[index].at))
      status.textContent = '第 ' + (index + 1) + ' 句 · ' + rate.toFixed(1) + ' 字/秒'
      status.classList.toggle('dense', rate > 6)
      spoken.textContent = style[index]
      spoken.classList.toggle('ready', waiting)
      following.textContent = index < last ? style[index + 1] : ''
      prev.disabled = index <= first
      next.disabled = index >= last
    }
    left.textContent = (waiting ? '准备 ' : '剩 ') + ((waiting ? a - f : b - f) / p.fps).toFixed(1) + ' s'
    progress.value = Math.max(0, Math.min(1, (f - a) / (b - a)))
  }
  function jump(i) {
    pause()
    index = Math.min(last, Math.max(first, i))
    display(start(index))
  }
  play.onclick = () => {
    if (run) return pause()
    if (frame >= stop(last)) jump(first)
    run = true
    play.setAttribute('aria-pressed', 'true')
    play.textContent = '暂停'
    const t = performance.now(),
      base = frame
    function tick(now) {
      if (!run || !root.isConnected || !root.open || !$('modal').open) return pause()
      const f = base + Math.floor((Math.max(0, now - t) * p.fps) / 1000)
      if (f >= stop(last)) {
        display(stop(last))
        pause()
        play.textContent = '再读'
        return
      }
      if (frame !== f) display(f)
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
  }
  prev.onclick = () => jump(index - 1)
  next.onclick = () => jump(index + 1)
  fast.onclick = () => jump(dense)
  root.ontoggle = () => {
    if (!root.open) pause()
  }
  return (plan, scope) => {
    pause()
    root.hidden = !plan?.cc
    if (root.hidden) return
    const changed = scope.from !== range?.from || scope.to !== range?.to
    range = scope
    map = plan.map
    first = upcoming(cues, scope.from)
    last = first + plan.cc - 1
    dense = first
    let peak = -1
    for (let i = first; i <= last; i++) {
      const n = chars[i] / (map(end(cues[i])) - map(cues[i].at))
      if (n > peak) {
        peak = n
        dense = i
      }
    }
    $('paceHint').textContent = '最快 ' + (peak * p.fps).toFixed(1) + ' 字/秒 · 免开麦'
    stamp = null
    const cursor = at >= scope.from && at < scope.to ? upcoming(cues, at) : first
    jump(changed ? cursor : index)
  }
}
