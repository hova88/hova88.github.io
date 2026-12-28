import { timecode, clamp } from './time.js'
import { sections, upcoming } from './sections.js'
import { length, end } from './model.js'
import { spokenLines } from './narration.js'
import { node } from './ui.js'
const $ = (id) => document.getElementById(id)

// Use manuscript punctuation only when the manuscript still matches the
// timeline. After a rewrite, the timed version always reads the current CC.
export function promptLines(cues, script) {
  const lines = spokenLines(script || '')
  const tidy = (s) => s.trim().replace(/[，、。；：]$/u, '')
  return lines.length === cues.length && cues.every((c, i) => tidy(c.text) === tidy(lines[i]))
    ? lines
    : cues.map((c) => c.text)
}

export function timedReader({ p, cues, origin, change, monitor, status }) {
  const toggle = $('timedMode'),
    range = $('timedRange'),
    stop = $('timedStop')
  const play = $('timedPlay'),
    prev = $('timedPrev'),
    next = $('timedNext'),
    home = $('timedHome')
  const paper = $('timedPaper'),
    body = $('timedLines')
  const total = length(p),
    parts = sections(p)
  const segments = [
    { from: origin, to: parts.find((r) => r.to > origin)?.to || total, name: '播放头' },
    ...(parts.length ? parts : origin ? [{ from: 0, to: total, name: '片头' }] : [])
  ]
  let enabled = false,
    phase = 'ready',
    lines,
    frame = origin,
    start = origin,
    current = -1,
    stamp,
    raf
  const section = () => segments[+range.value]
  const bound = () => (stop.checked ? section().to : total)
  const tc = (f) => timecode(f, p.fps)
  const step = (f) => {
    frame = clamp(f, 0, Math.max(0, total - 1))
    const i = upcoming(cues, frame)
    const active = cues[i]?.at <= frame
    const cue = cues[i],
      gap = cue && !active ? cue.at - frame : 0
    const stopAt = phase === 'review' ? total : bound()
    const done = frame >= stopAt
    const key = [i, active, phase, done, stopAt, frame === section().from].join()
    if (stamp !== key) {
      current = i
      stamp = key
      const ready = phase === 'ready'
      prev.disabled = !ready || i <= 0 || end(cues[i - 1]) <= section().from
      const nextLine = cues[active ? i + 1 : i]
      next.disabled = !ready || !nextLine || nextLine.at >= bound()
      home.disabled = !ready || frame === section().from
      $('timedCount').textContent = Math.min(cues.length, i + 1) + ' / ' + cues.length
      body.replaceChildren()
      for (let j = Math.max(0, i - 1); j < Math.min(cues.length, i + 7); j++) {
        if (cues[j].at >= stopAt) break
        const row = node('p', j < i ? 'past' : j === i ? (active ? 'speaking' : 'soon') : '', lines[j])
        row.dataset.index = j
        if (ready && end(cues[j]) > section().from) {
          row.tabIndex = 0
          row.setAttribute('role', 'button')
          row.title = '定位到 ' + tc(Math.max(section().from, cues[j].at))
          row.onclick = () => go(cues[j].at)
          row.onkeydown = (event) => {
            if (event.key === 'Enter' || event.key === ' ') {
              event.preventDefault()
              row.click()
            }
          }
        }
        body.append(row)
      }
      body.scrollTop = 0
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
  function go(f) {
    if (phase !== 'ready') return
    start = clamp(f, section().from, bound() - 1)
    step(start)
    monitor(start, false)
  }
  const setState = (key) => {
    phase = key
    toggle.disabled = key !== 'ready'
    paper.hidden = $('timedBar').hidden = !enabled
    $('timedActions').hidden = !enabled || key !== 'ready'
    if (!enabled) return
    $('voiceScript').hidden = $('readFlow').hidden = true
    $('loadText').disabled = $('fromCC').disabled = true
    range.disabled = stop.disabled = key !== 'ready'
    play.hidden = !['ready', 'rehearsing'].includes(key)
    play.textContent = key === 'rehearsing' ? '结束试读' : '试读'
    step(key === 'ready' ? start : frame)
  }
  const set = (on) => {
    enabled = on
    toggle.setAttribute('aria-pressed', String(enabled))
    if (on) {
      if ($('cueMode').getAttribute('aria-pressed') === 'true') $('cueMode').click()
      lines = promptLines(cues, $('voiceScript').value)
      stamp = undefined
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
  prev.onclick = () => go(cues[current - 1].at)
  next.onclick = () => go(cues[cues[current].at <= frame ? current + 1 : current].at)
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
    status('试读中 · 合成静音，未连接麦克风。结束后回到本次入点。')
    const zero = performance.now()
    function tick(now) {
      if (phase !== 'rehearsing' || !paper.isConnected) return
      const f = start + Math.floor((Math.max(0, now - zero) * p.fps) / 1000)
      if (f >= bound()) return finish()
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
      if (cues.length >= 20 && !p.demo && parts.length && p.script?.trim()) set(true)
    },
    get enabled() {
      return enabled
    },
    get at() {
      return enabled ? start : origin
    },
    get until() {
      return enabled && stop.checked ? (bound() - start) / p.fps : undefined
    },
    step(f) {
      if (enabled) step(f)
    },
    setState,
    close() {
      cancelAnimationFrame(raf)
    }
  }
}
