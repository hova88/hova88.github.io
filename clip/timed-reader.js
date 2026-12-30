import { timecode, clamp } from './time.js'
import { sections, upcoming } from './sections.js'
import { length, end } from './model.js?v=2.7.2'
import { spokenLines, punchPlan } from './narration.js'
import { retakeControls } from './retakes.js?v=2.7.2-talk'
import { editWording, tidy } from './wording.js?v=2.7.2-talk'
import { node } from './ui.js'
const $ = (id) => document.getElementById(id)

// CC is authoritative. One corrected line should not remove the breathing
// marks from the rest of a chapter. Do not guess offsets across an insertion.
export function promptLines(cues, script) {
  const lines = spokenLines(script || '')
  return cues.map((c, i) =>
    lines.length === cues.length && tidy(c.text) === tidy(lines[i]) ? lines[i] : c.text
  )
}

// Display-only phrases. Every span keeps its cue index, time and hit target.
// Precompute once per script, never scan the full film on a frame tick.
export function phraseMap(cues, lines, parts, fps) {
  const stops = new Set(parts.map((s) => upcoming(cues, s.from)))
  const byLine = []
  let first = 0,
    width = 0
  for (const [i, text] of lines.entries()) {
    const count = Array.from(text).length
    const prev = lines[i - 1]
    if (
      i === 0 ||
      stops.has(i) ||
      i - first >= 3 ||
      width + count > 39 ||
      cues[i].at - end(cues[i - 1]) >= fps * 0.35 ||
      /[。…！？!?.；;]["'”’」』）)\]]*$/u.test(prev) ||
      /[\r\n]/.test(prev + text) ||
      /^[-—「“]/u.test(text)
    ) {
      first = i
      width = 0
    }
    width += count
    byLine.push(first)
  }
  return byLine
}

export function timedReader({ p, cues, selection = [], origin, change, monitor, status, revise }) {
  const toggle = $('timedMode'),
    range = $('timedRange'),
    stop = $('timedStop')
  const play = $('timedPlay'),
    loop = $('timedLoop'),
    prev = $('timedPrev'),
    next = $('timedNext'),
    home = $('timedHome')
  const paper = $('timedPaper'),
    body = $('timedLines')
  const join = $('timedJoin'),
    edit = $('timedEdit')
  const pick = $('timedPick'),
    span = $('pickSpan'),
    info = $('pickInfo')
  const first = $('pickFirst'),
    last = $('pickLast')
  first.max = last.max = Math.max(1, cues.length)
  let chosen, savedStart
  const total = length(p),
    parts = sections(p)
  const segments = [
    { from: origin, to: parts.find((r) => r.to > origin)?.to || total, name: '播放头' },
    ...(parts.length ? parts : origin ? [{ from: 0, to: total, name: '片头' }] : [])
  ]
  const mainPicture = p.clips.some((c) => c.track === 'V1')
  let enabled = false,
    phase = 'ready',
    lines,
    phrases,
    joined = true,
    frame = origin,
    start = origin,
    current = -1,
    stamp,
    raf
  const retakes = retakeControls({
    p,
    cues,
    choose,
    status,
    current: () => chosen,
    ready: () => enabled && phase === 'ready' && !!chosen
  })
  const section = () => chosen || segments[+range.value]
  const bound = () => (chosen || stop.checked ? section().to : total)
  const tc = (f) => timecode(f, p.fps)
  const step = (f) => {
    frame = clamp(f, 0, Math.max(0, total - 1))
    const i = chosen ? clamp(upcoming(cues, frame), chosen.first, chosen.last) : upcoming(cues, frame)
    const active = cues[i]?.at <= frame
    const cue = cues[i],
      gap = cue && !active ? cue.at - frame : 0
    const stopAt = phase === 'review' && !chosen ? total : bound()
    const done = frame >= stopAt
    const key = [i, active, phase, done, stopAt, frame === section().from].join()
    if (stamp !== key) {
      current = i
      stamp = key
      const ready = phase === 'ready'
      edit.hidden = !ready && phase !== 'rehearsing'
      edit.disabled = !cue || done || cue.at >= stopAt
      prev.disabled = !ready || i <= 0 || (!chosen && end(cues[i - 1]) <= section().from)
      const nextLine = cues[active ? i + 1 : i]
      next.disabled = !ready || !nextLine || (!chosen && nextLine.at >= bound())
      home.disabled = !ready || frame === section().from
      $('timedCount').textContent = Math.min(cues.length, i + 1) + ' / ' + cues.length
      body.replaceChildren()
      const flow = joined && !join.hidden
      body.classList.toggle('joined', flow)
      // Start one phrase above, even as the highlight moves to a second
      // or third fragment. Never highlight text outside a punch-in.
      const first = flow && i < cues.length ? phrases[i] : i
      const from = flow ? (first > 0 ? phrases[first - 1] : 0) : Math.max(0, i - 1)
      let group, last
      for (let j = from; j < Math.min(cues.length, first + 8); j++) {
        if (!chosen && cues[j].at >= stopAt) break
        if (flow && (!group || phrases[j] !== last)) {
          last = phrases[j]
          group = node('p', last < first ? 'past' : last === first ? 'inPhrase' : '')
          body.append(group)
        }
        const row = node(flow ? 'span' : 'p', j < i ? 'past' : j === i ? (active ? 'speaking' : 'soon') : '', lines[j])
        row.dataset.index = j
        if (chosen && (j < chosen.first || j > chosen.last)) row.className = 'past'
        if (ready && (chosen || end(cues[j]) > section().from)) {
          row.tabIndex = 0
          row.setAttribute('role', 'button')
          row.title = chosen
            ? '仅补第 ' + (j + 1) + ' 句 · Shift 连选'
            : '定位到 ' + tc(Math.max(section().from, cues[j].at))
          row.onclick = (event) => {
            if (!chosen) return go(cues[j].at)
            choose(j, event.shiftKey ? chosen.first : j)
          }
          row.onkeydown = (event) => {
            if (event.key === 'Enter' || event.key === ' ') {
              event.preventDefault()
              row.onclick(event)
            }
          }
        }
        const parent = flow ? group : body
        // Do not run Latin words together at a subtitle boundary.
        if (flow && j > last && /[a-z0-9]$/i.test(lines[j - 1]) && /^[a-z0-9]/i.test(lines[j]))
          parent.append(' ')
        parent.append(row)
      }
      body.scrollTop = 0
      if (flow) revealPhrase()
    }
    $('timedClock').textContent = tc(frame)
    $('timedHint').textContent =
      done || !cue || cue.at >= stopAt
        ? '本段已读完'
        : gap
          ? '准备  ' + (gap / p.fps).toFixed(1) + ' 秒'
          : '本句还剩  ' + ((end(cue) - frame) / p.fps).toFixed(1) + ' 秒'
    $('timedProgress').style.transform =
      'scaleX(' + (active && cue ? (frame - cue.at + 1) / cue.len : 0) + ')'
  }
  function revealPhrase() {
    const span = body.querySelector('.speaking, .soon')
    if (!span || !body.clientHeight) return
    const box = span.getBoundingClientRect()
    const viewport = body.getBoundingClientRect()
    const overflow = box.bottom - viewport.top - body.clientHeight * 0.8
    if (overflow > 0) body.scrollTop += Math.min(overflow, box.top - viewport.top)
  }
  join.onclick = () => {
    joined = !joined
    join.setAttribute('aria-pressed', String(joined))
    stamp = undefined
    step(frame)
  }
  function go(f) {
    if (phase !== 'ready') return
    start = clamp(f, section().from, bound() - 1)
    step(start)
    monitor(start, false)
  }
  function choose(a, b) {
    const lo = clamp(Math.min(a, b), 0, cues.length - 1)
    const hi = clamp(Math.max(a, b), lo, cues.length - 1)
    chosen = { from: cues[lo].at, to: end(cues[hi]), first: lo, last: hi }
    first.value = lo + 1
    last.value = hi + 1
    const spec = punchPlan(p, chosen)
    info.textContent = spec.error || spec.description
    info.classList.toggle('error', !!spec.error)
    $('pickLength').textContent = ((chosen.to - chosen.from) / p.fps).toFixed(2) + ' 秒'
    stamp = undefined
    setState('ready')
    go(chosen.from)
    status(spec.error || '点句子单选，Shift 连选。录音到末句自动停止，试听确认后才会写入。', !!spec.error)
  }
  function fieldsChanged(e) {
    const a = +first.value - 1,
      b = +last.value - 1
    // A one-line jump should stay one line in both directions. Keeping
    // the old end on a backwards jump could replace a whole chapter.
    if (e.target === first && chosen.first === chosen.last && first.value && first.validity.valid)
      return choose(a, a)
    if (!first.value || !last.value || !first.validity.valid || !last.validity.valid || a > b) {
      const resolved = e.target === last ? b : a
      if (Number.isInteger(resolved) && resolved >= 0 && resolved < cues.length)
        return choose(resolved, resolved)
      first.value = chosen.first + 1
      last.value = chosen.last + 1
      return status('请输入 1 到 ' + cues.length + ' 之间的字幕编号。', true)
    }
    choose(a, b)
  }
  first.onchange = last.onchange = fieldsChanged
  for (const input of [first, last])
    input.onkeydown = (e) => {
      if (e.key === 'Enter') input.blur()
    }
  pick.onclick = () => {
    if (!enabled || phase !== 'ready') return
    if (chosen) {
      chosen = undefined
      stamp = undefined
      setState('ready')
      go(savedStart)
      return status('已退出补录，回到原提词位置。')
    }
    savedStart = start
    const i = Math.min(upcoming(cues, start), cues.length - 1)
    const ids = selection.map((c) => cues.indexOf(c)).filter((n) => n >= 0)
    const contiguous = ids.length && ids.at(-1) - ids[0] + 1 === ids.length
    choose(contiguous ? ids[0] : i, contiguous ? ids.at(-1) : i)
    if (ids.length && !contiguous) status('所选字幕不连续。已取当前一句，请确认连续的起止编号。')
  }
  const setState = (key) => {
    phase = key
    toggle.disabled = key !== 'ready'
    paper.hidden = $('timedBar').hidden = !enabled
    $('timedActions').hidden = !enabled || key !== 'ready'
    info.hidden = !enabled || !chosen || key === 'review'
    $('loadPickList').hidden = !enabled || !chosen || key !== 'ready'
    retakes.sync()
    if (!enabled) return
    pick.hidden = !mainPicture || key !== 'ready'
    pick.setAttribute('aria-pressed', !!chosen)
    pick.textContent = chosen ? '退出补录' : '选句补录'
    span.hidden = !chosen
    first.disabled = last.disabled = key !== 'ready'
    range.hidden = stop.parentNode.hidden = !!chosen
    $('voiceScript').hidden = $('readFlow').hidden = true
    $('loadText').disabled = $('fromCC').disabled = true
    range.disabled = stop.disabled = key !== 'ready'
    loop.parentElement.hidden = play.hidden = !['ready', 'rehearsing'].includes(key)
    play.textContent = key === 'rehearsing' ? '结束试读' : '试读'
    step(key === 'ready' ? start : frame)
  }
  function readLines() {
    lines = promptLines(cues, $('voiceScript').value)
    phrases = phraseMap(cues, lines, parts, p.fps)
    join.hidden = !phrases.some((first, i) => first !== i)
    join.setAttribute('aria-pressed', String(joined))
    stamp = undefined
  }
  edit.onclick = () => {
    if (!enabled || edit.disabled || edit.hidden) return
    const index = current
    if (phase === 'rehearsing') {
      cancelAnimationFrame(raf)
      change('ready', '准备录音')
      // A selected punch-in always starts at its original first cue.
      go(chosen ? chosen.from : cues[index].at)
    }
    editWording({
      cues,
      index,
      fps: p.fps,
      script: $('voiceScript').value,
      apply(result) {
        revise(cues[index], result)
        retakes.revised(index)
        readLines()
        step(start)
        status('已改第 ' + (index + 1) + ' 条。可以直接试读，返回剪辑台可撤销。')
      }
    })
  }
  const set = (on) => {
    enabled = on
    if (!on && chosen) {
      chosen = undefined
      start = savedStart
    }
    toggle.setAttribute('aria-pressed', String(enabled))
    if (on) {
      if ($('cueMode').getAttribute('aria-pressed') === 'true') $('cueMode').click()
      readLines()
      body.style.fontSize = $('scriptSize').value + 'px'
    }
    change('ready', '准备录音')
    if (on) {
      go(start)
      status('跟随现有字幕。选标记区间或点击一句开始，试读无需麦克风。录音只加入 A4。')
    } else {
      monitor(origin, false)
      status('已回到原播放头。文稿和字幕均保留。')
    }
  }
  toggle.hidden = !cues.length
  toggle.onclick = () => set(!enabled)
  $('cueMode').addEventListener(
    'click',
    () => {
      if (enabled) set(false)
    },
    true
  )
  $('scriptSize').addEventListener('change', (e) => {
    body.style.fontSize = e.target.value + 'px'
    if (enabled && joined && !join.hidden) {
      body.scrollTop = 0
      revealPhrase()
    }
  })
  segments.forEach(({ from, to, name }, i) => {
    const label = name + '  ·  ' + tc(from)
    const opt = new Option(label, String(i))
    opt.title = label + ' → ' + tc(to)
    range.append(opt)
  })
  range.onchange = () => {
    stop.checked = range.selectedIndex > 0
    go(section().from)
    status(
      '入点 ' +
        tc(start) +
        ' · 段尾 ' +
        tc(section().to) +
        '。' +
        (stop.checked ? '将自动停在段尾。' : '可手动停止。')
    )
  }
  stop.onchange = () => {
    go(start >= bound() ? section().from : start)
    status(stop.checked ? '录到 ' + tc(bound()) + ' 自动停止。' : '手动停止，可连续录制多段。')
  }
  prev.onclick = () => (chosen ? choose(current - 1, current - 1) : go(cues[current - 1].at))
  next.onclick = () =>
    chosen ? choose(current + 1, current + 1) : go(cues[cues[current].at <= frame ? current + 1 : current].at)
  home.onclick = () => go(section().from)
  function finish() {
    cancelAnimationFrame(raf)
    change('ready', '准备录音')
    go(start)
    status('已回到试读起点。点击开始录音才会连接麦克风。')
  }
  play.onclick = () => {
    if (phase === 'rehearsing') return finish()
    if (phase !== 'ready') return
    change('rehearsing', '正在试读')
    status('试读中，未连接麦克风。结束后回到本次入点。')
    monitor(start, true)
    let zero = performance.now()
    let resting = false
    function tick(now) {
      if (phase !== 'rehearsing' || !paper.isConnected) return
      if (resting) {
        if (!loop.checked) return finish()
        if (now < zero) {
          raf = requestAnimationFrame(tick)
          return
        }
        resting = false
        zero = now
        step(start)
        monitor(start, true)
      }
      const f = start + Math.floor((Math.max(0, now - zero) * p.fps) / 1000)
      if (f >= bound()) {
        if (!loop.checked) return finish()
        // Re-prime at the selected frame with a silent half-second to breathe.
        // Recording and automatic punch-out never go through this rehearsal loop.
        resting = true
        zero = now + 500
        monitor(start, false)
        step(start)
        $('timedHint').textContent = '准备再读'
        raf = requestAnimationFrame(tick)
        return
      }
      if (f !== frame) {
        step(f)
        monitor(f, true)
      }
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
  }
  return {
    init() {
      if (
        selection.length ||
        (cues.length &&
          (p.clips.some((c) => c.albumRank) || cues.length >= 20) &&
          parts.length &&
          p.script?.trim())
      )
        set(true)
    },
    get enabled() {
      return enabled
    },
    get at() {
      return enabled ? start : origin
    },
    get pick() {
      return enabled ? chosen : undefined
    },
    countIn(seconds) {
      if (!enabled || !chosen || seconds <= 0) return
      const zero = performance.now()
      function tick(now) {
        if (phase !== 'counting' || !paper.isConnected) return
        const remaining = Math.max(0, seconds - Math.max(0, now - zero) / 1000)
        const cursor = Math.max(0, start - Math.ceil(remaining * p.fps))
        step(cursor)
        monitor(cursor, cursor > 0)
        if (remaining) raf = requestAnimationFrame(tick)
      }
      raf = requestAnimationFrame(tick)
    },
    get until() {
      return enabled && (chosen || stop.checked) ? (bound() - start) / p.fps : undefined
    },
    step(f) {
      if (enabled) step(f)
    },
    setState,
    placed: retakes.placed,
    close() {
      paper.querySelector('#wording')?.close()
      cancelAnimationFrame(raf)
    }
  }
}
