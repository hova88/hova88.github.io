import { takePlan, punchPlan } from './narration.js'
import { timedReader } from './timed-reader.js?v=2.7.2-talk'
import { cueControls } from './headphones.js?v=2.7.2'
import { promptCues } from './prompter.js'
import { beginRecording, saveTake, removeTake, listTakes } from './recording.js'
import { node, button } from './ui.js'
import { clamp, timecode } from './time.js'
import { mainCuts, nextFree } from './model.js?v=2.7.2'
const $ = (id) => document.getElementById(id)
const clock = (s) =>
  [Math.floor(s / 3600), Math.floor(s / 60) % 60, Math.floor(s) % 60]
    .map((n) => String(n).padStart(2, '0'))
    .join(':') +
  '.' +
  (Math.floor(s * 10) % 10)
const reason = (e) => {
  if (['NotAllowedError', 'SecurityError'].includes(e.name))
    return '没有麦克风权限。请在地址栏的站点权限中允许麦克风，再重试。'
  if (['NotFoundError', 'OverconstrainedError'].includes(e.name))
    return '没有找到可用麦克风，请连接设备后重试。'
  if (e.name === 'NotReadableError') return '麦克风正在被占用或系统无法访问，请检查输入设备。'
  if (e.name === 'QuotaExceededError') return '本机存储空间不足，未能写入录音。'
  return e.message
}
export function voiceDialog({ p, at, selection, dialog, monitor, setCue, restore, script, insert, keep }) {
  dialog('口播录音 · A4', $('voicePanel').innerHTML)
  const modal = $('modal'),
    root = $('voiceDialog'),
    notes = $('voiceStatus'),
    area = $('voiceScript')
  const status = (text, error = false) => {
    notes.textContent = text
    notes.classList.toggle('error', error)
  }
  const start = $('startMic'),
    pause = $('pauseMic'),
    finish = $('stopMic'),
    device = $('micDevice'),
    review = $('takeReview')
  const checkMic = $('checkMic'),
    audio = $('listenTake'),
    delay = $('voiceDelay'),
    input = $('scriptFile'),
    follow = $('followVoice')
  const hasPicture = !!mainCuts(p).length
  const screen = $('voicePreview')
  if (hasPicture) monitor(screen, at, false)
  else {
    screen.hidden = true
    follow.checked = false
    follow.disabled = true
  }
  area.value = p.script || ''
  function count() {
    $('wordCount').textContent = area.value.replace(/\s/g, '').length + ' 字'
  }
  count()
  area.oninput = (e) => {
    count()
    // When an entire manuscript is pasted, start reading at its first line.
    if (e.data?.length > 60 && e.data.length >= area.value.length - 2) {
      area.setSelectionRange(0, 0)
      area.scrollTop = 0
    }
  }
  const fromCC = $('fromCC')
  if (p.demo) status('当前画面为示例。要从头制作讲解，请先导入书页或在左上角新建空白工程。')
  const cues = p.clips.filter((c) => c.track === 'CC').sort((a, b) => a.at - b.at)
  fromCC.disabled = !cues.length
  function put(s) {
    if (area.value.trim() && !confirm('替换当前提词稿？现有字幕会保留。')) return
    if (s.length > area.maxLength) {
      status('文稿超过 20 万字，请分段打开。', true)
      return
    }
    area.value = s
    reader.reset()
    area.scrollTop = 0
    count()
  }
  fromCC.onclick = () => put(cues.map((c) => c.text).join('\n\n'))
  $('loadText').onclick = () => input.click()
  input.onchange = async () => {
    const f = input.files[0]
    input.value = ''
    if (!f) return
    if (f.size > 1e6) return status('请分段导入文稿，每次不超过 1 MB。', true)
    try {
      const bytes = await f.arrayBuffer()
      let text
      try {
        text = new TextDecoder('utf-8', { fatal: true }).decode(bytes)
      } catch {
        text = new TextDecoder('gb18030').decode(bytes)
      }
      if (root.isConnected) put(text)
    } catch {
      status('无法读取文稿，请粘贴文字。', true)
    }
  }
  $('scriptSize').onchange = (e) => (area.style.fontSize = e.target.value + 'px')
  let speed = 0,
    scroll = 0,
    lastY = 0
  const rate = $('scrollSpeed')
  rate.oninput = () => {
    speed = +rate.value
    $('speedText').textContent = speed ? speed + ' px/s' : '手动'
    rate.style.setProperty('--pct', speed + '%')
  }
  rate.oninput()
  $('scriptTop').onclick = () => (area.scrollTop = scroll = lastY = 0)
  let phase = 'ready',
    mic,
    take,
    link,
    elapsed = 0,
    ctrl,
    downloaded = false,
    placed = false,
    reasonStopped = '',
    timer,
    scrollId,
    lastTime
  const live = () => root.isConnected && modal.open
  const reader = promptCues(root, p, status, () => mic.mark())
  const timed = timedReader({
    p,
    cues,
    origin: at,
    selection,
    revise(cue, result) {
      script(result.script, cue, result.text)
      area.value = result.script
      count()
    },
    change: state,
    status,
    monitor: (frame, running) => {
      if (phase === 'rehearsing') $('voiceClock').textContent = clock(Math.max(0, frame - timed.at) / p.fps)
      if (hasPicture) monitor(screen, frame, running)
    }
  })
  const headphones = cueControls(root, follow, hasPicture && setCue, status)
  const editMode = () => ['ready', 'review'].includes(phase)
  function state(key, label) {
    if (phase === 'rehearsing' || key === 'rehearsing') {
      $('voiceClock').textContent = clock(0)
      $('voiceClock').title = key === 'rehearsing' ? '本轮试读用时' : '本次录音时长'
    }
    phase = root.dataset.state = key
    reader.setState(key)
    $('voiceState').textContent = label
    const recording = key === 'running' || key === 'paused'
    start.hidden = recording || key === 'review'
    start.disabled = key !== 'ready'
    checkMic.disabled = key !== 'ready' && key !== 'testing'
    checkMic.textContent = key === 'testing' ? '结束试音' : '试音'
    pause.hidden = !recording
    pause.textContent = key === 'paused' ? '继续' : '暂停'
    finish.hidden = !recording
    review.hidden = key !== 'review'
    $('micOptions').hidden = key === 'review'
    for (const el of $('micOptions').querySelectorAll('input,select'))
      el.disabled = !editMode() || (el === follow && !hasPicture)
    area.readOnly = !editMode()
    $('loadText').disabled = !editMode()
    fromCC.disabled = !editMode() || !cues.length
    timed.setState(key)
    headphones(key)
    $('close').disabled = key === 'finishing'
    start.textContent =
      key === 'opening'
        ? '正在连接…'
        : key === 'finishing'
          ? '整理录音…'
          : key === 'counting'
            ? label
            : '开始录音'
  }
  async function devices() {
    try {
      const old = device.value
      const list = await navigator.mediaDevices.enumerateDevices()
      if (!live()) return
      device.replaceChildren(new Option('系统默认麦克风', ''))
      for (const d of list.filter((x) => x.kind === 'audioinput' && x.deviceId && x.deviceId !== 'default'))
        device.append(new Option(d.label || '输入 ' + device.options.length, d.deviceId))
      if ([...device.options].some((o) => o.value === old)) device.value = old
    } catch {}
  }
  devices()
  let warned = false
  function meter(sec, peak, clipped) {
    elapsed = sec
    if (!live()) return
    const db = 20 * Math.log10(Math.max(0.0001, peak))
    $('voiceClock').textContent = clock(sec)
    $('voiceMeter').style.setProperty('--amount', clamp((db + 60) / 60, 0, 1))
    $('voicePeak').textContent = (db <= -60 ? '−∞' : db.toFixed(1)) + ' dB'
    $('voicePeak').classList.toggle('over', db > -1)
    if (clipped > 0 && !warned && ['running', 'testing'].includes(phase)) {
      warned = true
      status('检测到过载，请降低麦克风输入音量。', true)
    }
    if (phase === 'running') {
      const target = Math.min(timed.pick ? timed.pick.to - 1 : Infinity, timed.at + Math.floor(sec * p.fps))
      timed.step(target)
      if (follow.checked) monitor(screen, target, true)
    }
  }
  function scrollText() {
    if (phase !== 'running' || !live() || timed.enabled || !reader.autoScroll) return
    if (area.scrollTop !== lastY) scroll = area.scrollTop
    scroll = Math.min(
      Math.max(0, area.scrollHeight - area.clientHeight),
      scroll + speed * Math.max(0, elapsed - lastTime)
    )
    area.scrollTop = scroll
    lastY = area.scrollTop
    lastTime = elapsed
    scrollId = requestAnimationFrame(scrollText)
  }
  function run() {
    if (phase === 'counting' && timed.pick) {
      timed.step(timed.at)
      if (follow.checked) monitor(screen, timed.at, false)
    }
    state('running', '录音中')
    lastTime = elapsed
    scroll = lastY = area.scrollTop
    mic.start()
    scrollId = requestAnimationFrame(scrollText)
  }
  function halt() {
    cancelAnimationFrame(scrollId)
    if (hasPicture)
      monitor(
        screen,
        Math.min(
          timed.pick ? timed.pick.to - 1 : Infinity,
          timed.at + Math.floor((follow.checked ? elapsed : 0) * p.fps)
        ),
        false
      )
  }
  const takeAt = $('takeAt')
  const extend = $('extendStill')
  function impact() {
    const pick = timed.pick
    const spec = pick
      ? punchPlan(p, pick, take)
      : takePlan(p, take.seconds, Number(takeAt.value), extend.checked)
    const replacing = !!spec.affected?.length && !spec.error
    $('replaceRow').hidden = !replacing
    $('putTake').textContent = replacing ? '替换所选 A4 口播' : '加入 A4 口播'
    $('extendRow').hidden = !spec.canExtend
    $('voiceImpact').textContent = spec.error || spec.description
    $('voiceImpact').classList.toggle('error', !!spec.error)
    $('putTake').disabled = !!spec.error || (replacing && !$('replaceVoice').checked)
    return reader.review(take, spec)
  }
  function present() {
    state('review', '录音完成')
    const n = Math.ceil(take.seconds * p.fps - 1e-7)
    const at = timed.at
    takeAt.disabled = !!timed.pick
    $('replaceVoice').checked = false
    takeAt.replaceChildren(
      new Option((timed.enabled ? '提词起点 · ' : '播放头 · ') + timecode(at, p.fps), at)
    )
    if (!timed.pick && at) takeAt.append(new Option('从片头开始', 0))
    const free = nextFree(p, 'A4', at, n)
    const last = p.clips.reduce((t, c) => (c.track === 'A4' ? Math.max(t, c.at + c.len) : t), 0)
    if (!timed.pick && last && last !== at)
      takeAt.append(new Option('接在最后一段口播后 · ' + timecode(last, p.fps), last))
    if (!timed.pick && free !== at && free !== last)
      takeAt.append(new Option('下一段空位 · ' + timecode(free, p.fps), free))
    link = URL.createObjectURL(take.file)
    audio.src = link
    const warning =
      reasonStopped ||
      (take.gaps
        ? '输入缺失约 ' +
          Math.round(take.gaps * 1000) +
          ' 毫秒，已留静音以保持时序。首处在 ' +
          clock(take.firstGap) +
          '，请试听或重录。'
        : Math.abs(take.drift) > 0.12
          ? '设备计时偏差约 ' + Math.round(Math.abs(take.drift) * 1000) + ' 毫秒，请试听确认。'
          : take.peak < 0.0001
            ? '没有检测到声音，请检查麦克风。'
            : take.clipped
              ? '声音出现过载，请试听确认。'
              : '')
    const gap = $('listenGap')
    gap.hidden = !take.gaps
    gap.onclick = () => {
      audio.currentTime = Math.max(0, take.firstGap - 1)
      audio.play().catch(() => {})
    }
    status(
      [
        warning,
        take.rate / 1000 + ' kHz · 单声道 WAV',
        take.cached ? '已存入此浏览器录音库，换设备前请保存 WAV。' : '仅当前会话可用。请先保存 WAV 备份。'
      ]
        .filter(Boolean)
        .join(' '),
      !!warning
    )
    impact()
    previewTake()
  }
  async function complete(msg = '') {
    if (!mic || !['running', 'paused'].includes(phase)) return
    state('finishing', '正在写入')
    reasonStopped = msg
    halt()
    try {
      take = await mic.finish()
      mic = null
      if (!live()) return
      present()
    } catch (e) {
      mic = null
      if (live()) {
        state('ready', '录音未保存')
        status(reason(e), true)
      }
    }
  }
  area.addEventListener('paste', () => {
    if (area.value && area.selectionEnd - area.selectionStart !== area.value.length) return
    requestAnimationFrame(() => {
      area.setSelectionRange(0, 0)
      area.scrollTop = 0
    })
  })
  function interrupt(msg) {
    if (!live()) return
    if (phase === 'running' || phase === 'paused') return complete(msg)
    if (!['counting', 'testing', 'probing'].includes(phase)) return
    clearTimeout(timer)
    mic?.discard().catch(() => {})
    mic = null
    state('ready', '准备录音')
    if (hasPicture) monitor(screen, timed.at, false)
    status(msg, !!msg.includes('中断'))
  }
  checkMic.onclick = async () => {
    if (phase === 'testing') {
      interrupt('试音结束，麦克风已释放。')
      return
    }
    if (phase !== 'ready') return
    state('probing', '连接输入')
    status('等待麦克风授权…')
    ctrl = new AbortController()
    warned = false
    try {
      mic = await beginRecording({
        device: device.value,
        process: $('denoise').checked,
        probe: true,
        signal: ctrl.signal,
        onLevel: meter,
        onInterrupted: interrupt
      })
      if (!live()) {
        await mic.discard()
        return
      }
      state('testing', '正在试音')
      status('请读一两句，观察输入电平。试音不会保存，10 秒后自动结束。')
      devices()
      mic.start()
      timer = setTimeout(() => interrupt('试音结束，可切换输入设备或开始录音。'), 10000)
    } catch (e) {
      if (live()) {
        state('ready', '未连接')
        status(reason(e), true)
      }
    }
  }
  start.onclick = async () => {
    if (phase !== 'ready' || !reader.prepare()) return
    if (timed.pick) {
      const spec = punchPlan(p, timed.pick)
      if (spec.error) return status(spec.error, true)
    }
    if (timed.until !== undefined && timed.until < 0.08)
      return status('距段尾不足 80 毫秒，请选择较早的句子或取消自动停止。', true)
    if (
      area.selectionStart === area.value.length &&
      area.scrollTop > 0 &&
      area.scrollTop + area.clientHeight >= area.scrollHeight - 120
    ) {
      area.setSelectionRange(0, 0)
      area.scrollTop = 0
    }
    state('opening', '连接输入')
    status('等待麦克风授权…')
    reasonStopped = ''
    warned = false
    ctrl = new AbortController()
    meter(0, 0, 0)
    try {
      mic = await beginRecording({
        device: device.value,
        process: $('denoise').checked,
        cache: $('storeVoice').checked,
        signal: ctrl.signal,
        onLevel: meter,
        onMark: reader.stamp,
        until: timed.until,
        onLimit: (reached) => complete(reached ? '' : '单次录音已达到储存上限，已自动结束。'),
        onInterrupted: interrupt
      })
      if (!live()) {
        await mic.discard()
        return
      }
      devices()
      status(
        mic.device +
          ' · ' +
          mic.rate / 1000 +
          ' kHz · ' +
          (mic.cached ? '仅本机留存' : '使用临时内存，请录后另存 WAV。') +
          ' · 最长约 ' +
          clock(mic.secondsLeft).slice(0, 8)
      )
      let n = +delay.value
      if (follow.checked) timed.countIn(n)
      function countDown() {
        if (!live()) return
        if (n <= 0) return run()
        state('counting', n-- + ' 秒后开始')
        timer = setTimeout(countDown, 1000)
      }
      countDown()
    } catch (e) {
      if (live()) {
        state('ready', '未连接')
        status(reason(e), true)
      }
    }
  }
  pause.onclick = () => {
    if (phase === 'paused') run()
    else if (phase === 'running') {
      state('paused', '已暂停')
      mic.pause()
      halt()
    }
  }
  finish.onclick = () => complete()
  // Audition the new take against the chosen position. Its clock is a
  // local WAV clock, unlike the absolute frame numbers used by the monitor.
  let reviewId
  function previewTake() {
    cancelAnimationFrame(reviewId)
    if (!live() || !take || phase !== 'review') return
    const last = Math.max(0, Math.ceil(take.seconds * p.fps - 1e-7) - 1)
    const position = +takeAt.value + clamp(Math.floor(audio.currentTime * p.fps), 0, last)
    timed.step(position)
    const running = !audio.paused && !audio.ended
    if (hasPicture && follow.checked) monitor(screen, position, running)
    if (running) reviewId = requestAnimationFrame(previewTake)
  }
  audio.onplay = audio.onseeked = audio.onpause = audio.onended = previewTake
  function releaseAudio() {
    cancelAnimationFrame(reviewId)
    audio.pause()
    audio.removeAttribute('src')
    if (link) URL.revokeObjectURL(link)
    link = null
  }
  $('retryTake').onclick = () => {
    if (!take.cached && !downloaded && !confirm('这条临时录音没有保存，确认放弃并重录？')) return
    releaseAudio()
    take = null
    downloaded = false
    area.scrollTop = 0
    if (hasPicture) monitor(screen, timed.at, false)
    meter(0, 0, 0)
    state('ready', '准备录音')
    status('准备录制下一条。')
  }
  $('saveTake').onclick = () => {
    saveTake(take.file)
    downloaded = true
  }
  takeAt.onchange = () => {
    impact()
    previewTake()
  }
  extend.onchange = $('replaceVoice').onchange = impact
  $('putTake').onclick = () => {
    const plan = impact()
    if (plan.error || $('putTake').disabled) return
    releaseAudio()
    placed = true
    close()
    insert(take, plan)
    timed.placed()
  }
  const oldClose = $('close').onclick
  function close() {
    if (phase === 'finishing') return
    if (phase === 'running' || phase === 'paused') {
      complete()
      return
    }
    if (
      !placed &&
      take &&
      !downloaded &&
      !take.cached &&
      !confirm('临时录音还没有加入时间线或保存。确定关闭？')
    )
      return
    modal.close()
    cleanup()
  }
  const cancel = (e) => {
    e.preventDefault()
    close()
  }
  let closed = false
  function cleanup() {
    if (closed || live()) return
    closed = true
    clearTimeout(timer)
    cancelAnimationFrame(scrollId)
    ctrl?.abort()
    mic?.discard().catch(() => {})
    releaseAudio()
    reader.close()
    timed.close()
    modal.removeEventListener('cancel', cancel)
    modal.removeEventListener('close', cleanup, true)
    $('close').disabled = false
    $('close').onclick = oldClose
    window.removeEventListener('beforeunload', protect)
    restore()
    if (area.value !== (p.script || '')) script(area.value)
    if (take && !placed && take.cached) keep(take)
  }
  function protect(e) {
    if (!editMode() || (!placed && take && !downloaded && !take.cached) || area.value !== (p.script || '')) {
      e.preventDefault()
      e.returnValue = ''
    }
  }
  window.addEventListener('beforeunload', protect)
  $('close').onclick = close
  modal.addEventListener('cancel', cancel)
  modal.addEventListener('close', cleanup, true)
  state('ready', '准备录音')
  timed.init()
}

export async function takeLibrary({ dialog, load, used }) {
  dialog(
    '此设备的录音库',
    '<small>仅列出当前浏览器、此站点保留的 WAV。清除站点数据会移除副本。请先保存需要带走的录音。</small><div id="takes" role="status">正在读取录音…</div>'
  )
  const root = $('takes')
  const list = await listTakes()
  if (!root.isConnected) return
  let audio, link
  function revoke() {
    audio?.pause()
    if (link) URL.revokeObjectURL(link)
  }
  $('modal').addEventListener('close', revoke, { once: true })
  root.replaceChildren()
  for (const f of list) {
    const card = node('div', 'voiceCard')
    const name = node('b', '', f.name)
    const size = node('span', 'mono', (f.size / 1e6).toFixed(2) + ' MB')
    const actions = node('div', 'choices')
    actions.append(
      button('试听', '试听 ' + f.name, () => {
        if (audio?.parentElement === card) {
          revoke()
          audio.remove()
          return
        }
        revoke()
        audio?.remove()
        audio = node('audio')
        audio.controls = true
        audio.src = link = URL.createObjectURL(f)
        card.append(audio)
        audio.play().catch(() => {})
      }),
      button('保存', '保存 ' + f.name, () => saveTake(f)),
      button('加入 A4', '载入口播 ' + f.name, () => {
        $('modal').close()
        load(f)
      }),
      button('移除', '移除本机副本 ' + f.name, async () => {
        if (used(f)) {
          status.textContent = '当前工程仍在使用这条录音。请保留副本。'
          return
        }
        if (!confirm('永久删除此浏览器中的 ' + f.name + '？旧工程重开时需要手动关联 WAV 备份。')) return
        try {
          await removeTake(f)
          if (audio?.parentElement === card) revoke()
          card.remove()
        } catch {
          status.textContent = '无法移除本地录音。'
        }
      })
    )
    const status = node('small')
    card.append(name, size, actions, status)
    root.append(card)
  }
  if (!list.length) root.textContent = '暂无本机录音。录音时勾选「本机留存」，完成后会出现在这里。'
}
