// All interaction is local. Seeking, scrubbing, changing chapters and linked
// entries share one timeline, including on devices without WebGL 2.
import { number, series, route, poster } from './series.js'
import { icon } from './icons.js'
import { titleLines, outcome, positionRuler } from './composition.js'
import { tracks } from './audio/timing.js'
import { progressBar, parameter, readings, calculation, showCamera, zoomCamera } from './instrument.js'
import { address, clock, sceneAt, atControl, phase, href } from './timeline.js'

const $ = (selector) => document.querySelector(selector)
const ep = series.find((e) => e.id === document.body.dataset.lesson)
const next = series[series.indexOf(ep) + 1]
const defaults = ep.steps.map((s) => s.control.value)
const values = defaults.slice()
const track = tracks[ep.id]
const duration = track.at(-1).stop
const runtime = clock(Math.round(duration))
const steps = Array.from(document.querySelectorAll('.steps button'))
const player = $('#player'),
  view = $('.viewport'),
  seek = $('#seek'),
  posterImage = $('.poster img')
const query = new URL(location.href).searchParams
const audio = new Audio()
audio.preload = 'none'
const rates = [1, 1.25, 1.5, 2, 0.75]
let speed = rates.includes(+query.get('speed')) ? +query.get('speed') : 1
let continuous = query.get('play') === '1',
  autoplay = continuous || query.get('start') === '1',
  sound = query.get('sound') === '1'
let index = -1,
  time = 0,
  playing = false,
  frame = 0,
  updated = 0,
  take = -1,
  activeScript = false
let stage,
  make,
  stills,
  setControl,
  model,
  renderKey,
  earlierInputs,
  renderFrame = 0,
  instant = null,
  sceneChanged = true
let showCell,
  showWaypoints,
  chosenWaypoint,
  blocked = true,
  sampler,
  omitted = -1,
  vertical = 0.35
let toastTimer,
  topDown = false,
  manualAngle = false,
  loadPromise
const clamp = (n, min, max) => Math.min(max, Math.max(min, n))
const status = (message) => {
  $('.status').textContent = message
  $('.status').hidden = !message
}
function toast(message, ms = 2400) {
  clearTimeout(toastTimer)
  $('#toast').textContent = message
  $('#toast').hidden = false
  toastTimer = setTimeout(() => ($('#toast').hidden = true), ms)
}
function button(id, name, label) {
  const target = $(id)
  if (target.title === label) return
  target.title = label
  target.setAttribute('aria-label', label)
  target.innerHTML = icon(name) + (id === '#audio' ? '<span>旁白</span>' : '')
}
// Let the speaker and picture occupy the frame when the viewer sits back.
// Showing controls never depends on hover; keyboard and touch wake them too.
let quietTimer
function revealControls() {
  player.classList.remove('quiet')
  clearTimeout(quietTimer)
  if (playing)
    quietTimer = setTimeout(() => {
      if (playing) player.classList.add('quiet')
    }, 3150)
}
function transport() {
  const ended = time >= duration
  button(
    '#play',
    playing ? 'pause' : ended ? 'replay' : 'play',
    playing ? '暂停（空格）' : ended ? '重播（空格）' : '播放（空格）'
  )
  $('#previous').disabled = index === 0
  $('#next').disabled = index === ep.steps.length - 1
  $('#continuous').setAttribute('aria-pressed', String(continuous))
  $('#speed').textContent = speed + '×'
  $('#speed').setAttribute('aria-label', '切换播放速度，当前 ' + speed + ' 倍')
  $('#audio').hidden = false
  button('#audio', sound ? 'speaker' : 'mute', sound ? '关闭中文旁白' : '开启中文旁白（合成语音）')
  $('#audio').setAttribute('aria-pressed', String(sound))
  if (player.classList.contains('playing') !== playing) {
    player.classList.toggle('playing', playing)
    revealControls()
  }
}
function clockAt(t) {
  time = clamp(t, 0, duration)
  progressBar(seek, time)
  const stamp = time >= duration ? runtime : clock(time)
  if ($('#elapsed').textContent !== stamp || !seek.hasAttribute('aria-valuetext')) {
    $('#elapsed').textContent = stamp
    seek.setAttribute('aria-valuetext', stamp + ' / ' + runtime)
  }
}
function manual(val) {
  if (activeScript) defaults.forEach((value, i) => (values[i] = value))
  pause()
  normalText()
  values[index] = val
  setControl(val, vertical)
  $('#default').hidden =
    instant === null &&
    blocked &&
    chosenWaypoint === undefined &&
    omitted < 0 &&
    vertical === 0.35 &&
    values.every((v, i) => v === defaults[i])
  cancelAnimationFrame(renderFrame)
  renderFrame = requestAnimationFrame(() => {
    renderFrame = 0
    if (!activeScript) display(values)
  })
}
function mountControl() {
  const ctl = ep.steps[index].control
  const available = stills
    ? Object.keys(stills[index])
        .map(Number)
        .sort((a, b) => a - b)
    : undefined
  setControl = sampler && index === 2 ? sampler.coordinates(sampleAt) : parameter(ctl, manual, available)
  setControl(values[index], vertical)
  $('#default').hidden = blocked && chosenWaypoint === undefined && values.every((v, i) => v === defaults[i])
}
// Keep directions valid when WebGL or the context is unavailable. Only
// the rendered states listed in the frame manifest can then be selected.
const stillPrompts = {
  vad: [
    '透过放大镜看一米宽的路面。比较不同的分段方法。每段弦的中点与圆弧之间还有多远？',
    '改变向外偏移量。横杆上的橙线量出剩余距离。距离小于一米时，青色规划点沿斜面升起。',
    '改变方向偏差。白针沿车道切线，青针指向规划方向。走出同样的四米，橙线量出横向差距。',
    '改变两辆车的车心间隔。小于八米时，橙红色的一段表示还差多少。'
  ],
  'waymo-world-model': [
    '同一辆卡车，三秒后的两台相机。改变右侧相机的减速度，比较尾门的高度。地台上的刻度表示原速行驶的时间。',
    '看取景框中心的头盔。移动卡车，对照左边的视线、右边的前视画面和下方两把标尺。',
    '记住远处的卡车轮廓。切换三种天气，对照白车、骑行者和卡车，哪一层先失去细节？',
    '看卡车尾门右上角的回波。试着改变回波到相机的距离，比较橙色圆环和青点在放大镜里的位置。'
  ],
  'xpeng-vla': [
    null,
    '每隔相同的时间记录一次车头位置。调节到线的初始距离，比较减速度和到停时间。五个立柱的高度表示每次测得的车速。',
    null,
    '晚一点响应，再用原来的减速度。以相同的起点和初速，比较停车时前唇到白线的余量。'
  ],
  'waymo-driver': [
    null,
    '把观测时刻固定在两车相距 12 米的瞬间。切换蓝车的方向，看看它每秒 8 米的速度中，有多少沿着白车的视线。',
    null,
    '把各人类对照组的人伤责任理赔率分别定为 100。切换对照组，看同一组比较中 Waymo 的相对值。'
  ],
  emma: [
    '每半秒记一次历史位置。改变历史速度，看看相机视场后的三个坐标如何变化。白车在现在，蓝色轮廓在 1.5 秒前。',
    '看第 11 个路点。改变小数位数，比较读回位置与原始位置的距离。右下方的方格也会改变边长。',
    '改变施工口的宽度。路面上的两条横线分别代表小客车和自行车。哪一条还落在虚线之间？',
    '从起点依次读出八个坐标，每一步都升高一层。改变导航命令，比较左转、直行和右转时第五个坐标的写法。'
  ],
  diffusiondrive: [
    '白点给出三种走法。每条彩线上有 16 个未来位置。改变每支的样本数，看看总数怎样变化。',
    '观察第 11 个路点。提高噪声，左转和直行的两座峰越来越宽，它们的重叠率会怎样变化？',
    '沿金线从上往下看。左转轨迹的第 11 个点经过两次去噪，离目标还有多远？',
    '前方有路障，同一批候选会随导航方向重新打分。比较左转、右转与直行三次选择。'
  ]
}
function normalText() {
  $('.ending').hidden = true
  activeScript = false
  take = -1
  const stillText = stills && stillPrompts[ep.id]?.[index]
  $('#intro').textContent = stillText || ep.steps[index].text
  $('#caption').textContent = ep.steps[index].title
  $('#caption').hidden = false
}
function selectStep(n) {
  if (['emma', 'waymo-driver', 'xpeng-vla', 'waymo-world-model'].includes(ep.id) && index !== n)
    chosenWaypoint = undefined
  instant = null
  omitted = -1
  vertical = 0.35
  showCell?.()
  index = n
  sceneChanged = true
  topDown = manualAngle = false
  $('#overhead').setAttribute('aria-pressed', 'false')
  renderKey = null
  const step = ep.steps[n]
  if ($('#inside')) $('#inside').hidden = n !== 7
  $('#step-no').textContent = number(n + 1) + '   ' + step.tab
  $('#source').textContent = step.evidence
  titleLines($('#question'), ep, n)
  $('#topic').textContent = number(n + 1) + ' · ' + step.evidence
  $('#concept').textContent = step.title
  $('#detail').textContent = step.detail
  $('.lesson').scrollTop = 0
  $('.calculation').hidden = !make && !stills
  steps.forEach((el, i) => {
    if (i === n) el.setAttribute('aria-current', 'step')
    else el.removeAttribute('aria-current')
  })
  posterImage.src = poster(ep, n)
  posterImage.alt = ep.name + ' · ' + step.title
  normalText()
  mountControl()
  transport()
  const url = href(route(ep), n)
  if (location.pathname + location.search + location.hash !== url) history.replaceState(null, '', url)
}
function display(inputs, p, progress = null) {
  if (!make && !stills) return
  const key =
    index + '#' + inputs.join(',') + '/' + omitted + '/' + vertical + '/' + chosenWaypoint + '/' + blocked
  if (renderKey !== key) {
    const value = inputs[index]
    const isVirtual = ep.id === 'tesla-fsd-v15' && index === 4
    if (stills) {
      model = stills[index][value]
      posterImage.src = '/vis/frames/' + model.file
      showCamera(model.inset)
    } else {
      // A model can update its own slider in place. Earlier steps may have
      // supplied different samples or noise when a narration starts or ends.
      const upstream = inputs.slice(0, index).join(',')
      if (!sceneChanged && model?.adjust && upstream === earlierInputs)
        model.adjust(value, model.probe ? chosenWaypoint : vertical)
      else {
        model = make(index, inputs, { omit: omitted, vertical, target: chosenWaypoint, blocked })
        earlierInputs = upstream
      }
      const floatView = isVirtual && !sceneChanged && activeScript
      if (isVirtual && manualAngle) {
        topDown = manualAngle = false
        $('#overhead').setAttribute('aria-pressed', 'false')
      }
      stage.display(model, { preserve: !sceneChanged && !isVirtual, transition: floatView })
      showCamera(model.inset, model.secondary)
    }
    setControl(value, vertical)
    readings(model)
    outcome(model, ep, index)
    renderKey = key
    sceneChanged = false
    $('.experiment').hidden = false
    $('.calculation').hidden = false
  }
  showCell?.(model.ablation, omitted, !activeScript)
  showWaypoints?.(model)
  if (!activeScript && model.barrier)
    $('#intro').textContent = model.barrier.description || ep.steps[index].text
  if (!activeScript && model.sheet)
    $('#intro').textContent =
      '拖动曲面上的交点，四个橙色圆盘会跟着变大或缩小。面积表示权重，支柱高度表示特征值。把点拖到角上试试。'
  if (stage) {
    stage.directed = progress
    // The EMMA counter follows the spoken list and rests on a complete
    // pair when dragging, or whenever reduced motion is requested.
    model.print?.(progress === null || stage.reduced ? null : p)
    stage.drift = progress === null ? 0 : 0.067 * Math.sin(progress * Math.PI)
    if (model.clock) {
      p ??= (instant ?? model.clock.rest) / model.clock.duration
      positionRuler(p * model.clock.duration)
    }
    stage.paint(p ?? 0.58)
  }
}
// During narrated playback each calculation uses the filmed baseline.
// Paused exploration has separate values that carry over to later steps.
function sync(t) {
  if (!$('.ending').hidden) $('.ending').hidden = true
  clockAt(t)
  const cue = sceneAt(track, time)
  if (cue.step !== index) selectStep(cue.step)
  if (!activeScript) {
    instant = null
    activeScript = true
    blocked = true
    chosenWaypoint = undefined
    omitted = -1
    vertical = 0.35
    $('#default').hidden = true
    $('#intro').replaceChildren(
      ...track[index].lines.map(([, , line]) => {
        const span = document.createElement('span')
        span.textContent = line
        return span
      })
    )
  }
  if (take !== cue.i) {
    take = cue.i
    Array.from($('#intro').children).forEach((el, i) => el.classList.toggle('now', i === take))
    $('#caption').textContent = cue.caption
  }
  const inputs = defaults.slice()
  inputs[index] =
    stage && !stage.reduced ? atControl(ep.steps[index].control, cue, track[index], time) : cue.value
  display(inputs, phase(ep.id, cue), cue.progress)
}
function jump(n) {
  if (n < 0 || n >= track.length) return
  cancelAnimationFrame(renderFrame)
  clockAt(track[n].start)
  if (audio.src) audio.currentTime = time
  selectStep(n)
  if (playing) sync(time)
  else display(values)
  updated = performance.now()
}
function pause() {
  stage?.playback(false)
  autoplay = false
  playing = false
  cancelAnimationFrame(frame)
  frame = 0
  audio.pause()
  transport()
}
function finish() {
  pause()
  const params = new URLSearchParams(continuous ? { play: '1' } : { start: '1' })
  if (sound) params.set('sound', '1')
  if (speed !== 1) params.set('speed', String(speed))
  if (continuous && next) return location.assign(route(next) + '?' + params)
  const end = $('.ending')
  if (next) end.querySelector('a').href = route(next) + '?' + params
  end.hidden = false
}
function tick(now) {
  if (!playing) return
  const delta = Math.max(0, now - updated) * 0.001 * speed
  updated = now
  const t = sound ? (audio.ended ? duration : audio.currentTime) : time + delta
  sync(t)
  if (time >= duration) finish()
  else frame = requestAnimationFrame(tick)
}
function narration() {
  if (!audio.src) audio.src = '/vis/audio/' + ep.id + '.mp3'
  audio.playbackRate = speed
  audio.currentTime = time
  audio.play().catch((error) => {
    if (!playing || !sound || error.name === 'AbortError') return
    sound = false
    updated = performance.now()
    transport()
    toast(
      error.name === 'NotAllowedError' ? '浏览器已静音，点按扬声器开启旁白。' : '音频不可用，将继续播放字幕。'
    )
  })
}
function play() {
  if (!make && !stills) {
    autoplay = true
    return
  }
  if (playing) return
  cancelAnimationFrame(renderFrame)
  if (time >= duration) clockAt(0)
  stage?.playback(true)
  playing = true
  sync(time)
  if (sound) narration()
  transport()
  updated = performance.now()
  frame = requestAnimationFrame(tick)
}
const toggle = () => (playing ? pause() : play())

function openDialog(id) {
  pause()
  $(id).showModal()
  $(id).scrollTop = 0
}
function fullLabel(enter) {
  player.classList.toggle('expanded', enter)
  button('#fullscreen', enter ? 'shrink' : 'expand', enter ? '退出全屏' : '全屏查看')
  stage?.fit()
  if (enter) $('#fullscreen').focus({ preventScroll: true })
}
async function fullscreen() {
  if (document.fullscreenElement) {
    await document.exitFullscreen()
    return
  }
  if (player.classList.contains('expanded')) {
    fullLabel(false)
    return
  }
  try {
    if (!player.requestFullscreen) throw Error('inline')
    await player.requestFullscreen()
    fullLabel(true)
  } catch {
    fullLabel(true)
  }
}

function driverAddress() {
  if (ep.id !== 'tesla-fsd-v15') return null
  const match = /^#driver(?:-(\d{1,3})-(\d{1,3}))?$/.exec(location.hash)
  if (!match) return null
  return {
    second: match[1] ? clamp(+match[1] / 100, 0, 4.5) : 2,
    angle: match[2] ? clamp(+match[2] / 10, 0, 64) : null
  }
}
async function inside(target = null) {
  pause()
  if (index !== 7) return
  const second = target?.second ?? $('#instant')?.valueAsNumber ?? 2
  if (target && !stills && second !== 2) {
    instant = second
    $('#default').hidden = false
    if (stage && model?.clock) display(values)
  }
  try {
    const { openDriver } = await import('./driver.js')
    if (index === 7) openDriver({ second, angle: target?.angle ?? null, live: !stills })
  } catch (error) {
    console.warn('驾驶席暂不可用', error)
    toast('暂时无法打开驾驶席，请稍后再试。')
  }
}
const rayAddress = () => {
  const turn = /^#ray(?:-([1-6])-(\d{1,5}))?$/.exec(location.hash)
  return ep.id === 'bevfusion' && turn ? [turn[1] ? +turn[1] - 1 : 1, turn[2] ? +turn[2] : undefined] : null
}
async function enlarge(target = null) {
  pause()
  const source = model?.inset
  if (!source) return
  if (source.projection) {
    try {
      const { openProjection } = await import('./depth.js')
      if (source === model?.inset) openProjection(source.projection, target, () => zoomCamera(source))
      return
    } catch (error) {
      console.warn('相机投影使用静态照片', error)
    }
  }
  zoomCamera(source)
}
function bind() {
  for (const event of ['pointermove', 'pointerdown', 'keydown', 'focusin', 'wheel']) {
    player.addEventListener(event, revealControls, { passive: true })
  }
  $('.ending button').onclick = () => {
    $('.ending').hidden = true
  }
  $('#play').onclick = toggle
  $('#previous').onclick = () => jump(index - 1)
  $('#next').onclick = () => jump(index + 1)
  steps.forEach((el, i) => el.addEventListener('click', () => jump(i)))
  seek.max = duration
  $('#duration').textContent = runtime
  seek.addEventListener('input', () => {
    pause()
    stage?.gestureFrame()
    const t = seek.valueAsNumber
    sync(t >= duration - 0.026 ? duration : t)
    transport()
  })
  $('#continuous').onclick = () => {
    continuous = !continuous
    transport()
    toast(continuous ? '已开启连续播放，结束后进入下一章。' : '本章播放结束后停止。', 1800)
  }
  $('#speed').onclick = () => {
    speed = rates[(rates.indexOf(speed) + 1) % rates.length]
    audio.playbackRate = speed
    transport()
  }
  $('#audio').onclick = () => {
    sound = !sound
    if (!sound) audio.pause()
    else if (playing) narration()
    else play()
    transport()
  }
  $('#passage').addEventListener('input', (event) => {
    if (event.target.id !== 'instant' || !stage || !model.clock) return
    stage.gestureFrame()
    instant = event.target.valueAsNumber
    positionRuler(instant)
    manual($('#slider').valueAsNumber)
  })
  $('#default').onclick = () => {
    blocked = true
    chosenWaypoint = undefined
    instant = null
    omitted = -1
    vertical = 0.35
    defaults.forEach((v, i) => (values[i] = v))
    manual(defaults[index])
  }
  $('#parameter').addEventListener('input', () => stage?.gestureFrame())
  $('#parameter').addEventListener('pointerdown', () => {
    if (playing) pause()
  })
  $('#learn').onclick = () => {
    calculation(model?.trace)
    openDialog('#details')
  }
  $('#browse').onclick = () => {
    openDialog('#menu')
    $('#menu [aria-current]').scrollIntoView({ block: 'center' })
  }
  document.querySelectorAll('dialog').forEach((dialog) => {
    dialog.querySelector('.dismiss').onclick = () => dialog.close()
    dialog.addEventListener('click', (e) => {
      if (e.target !== dialog) return
      const r = dialog.getBoundingClientRect()
      if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom)
        dialog.close()
    })
  })
  if ($('#inside')) $('#inside').onclick = () => inside()
  $('#camera').onclick = () => enlarge()
  $('#share').onclick = async () => {
    const link = location.origin + href(route(ep), index)
    try {
      await navigator.clipboard.writeText(link)
      toast('本幕链接已复制')
    } catch {
      window.prompt('复制本幕链接', link)
    }
  }
  $('#labels').onclick = () => {
    const hidden = view.classList.toggle('no-labels')
    button('#labels', hidden ? 'blind' : 'eye', hidden ? '显示标注' : '隐藏标注')
  }
  $('#reset').onclick = () => {
    topDown = manualAngle = false
    $('#overhead').setAttribute('aria-pressed', 'false')
    stage.reset()
  }
  $('#overhead').onclick = () => {
    topDown = !topDown
    manualAngle = topDown
    $('#overhead').setAttribute('aria-pressed', String(topDown))
    if (topDown) stage.top()
    else stage.reset()
  }
  $('#fullscreen').onclick = fullscreen
  document.addEventListener('fullscreenchange', () => fullLabel(Boolean(document.fullscreenElement)))
  document.addEventListener('keydown', (e) => {
    if (e.altKey || e.metaKey || e.ctrlKey || document.querySelector('dialog[open]')) return
    if (e.key === 'Escape' && player.classList.contains('expanded')) {
      fullLabel(false)
      return
    }
    if (e.target.matches('input,select,textarea')) return
    if (e.code === 'Space' && !e.target.matches('a,button')) toggle()
    else if (e.key === 'ArrowLeft') jump(index - 1)
    else if (e.key === 'ArrowRight') jump(index + 1)
    else if (e.key === 'Home') jump(0)
    else if (e.key === 'End') jump(track.length - 1)
    else return
    e.preventDefault()
  })
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && playing) pause()
  })
  window.addEventListener('pagehide', () => {
    if (playing) pause()
  })
  window.addEventListener('hashchange', () => {
    const target = rayAddress(),
      seat = driverAddress()
    $('#depth[open]')?.dispatchEvent(new Event('stop-depth'))
    $('#driver[open]')?.dispatchEvent(new Event('stop-driver'))
    jump(seat ? 7 : address(location.hash, track.length))
    if (seat) inside(seat)
    else if (target) enlarge(target)
  })
}

function sampleAt(u, v) {
  if (!stage || !model?.sheet) return
  vertical = v
  manual(u)
}
function choosePoint(point) {
  if (!model?.probe || !stage) return
  chosenWaypoint = point === model.probe.home ? undefined : point
  manual(model.probe.value)
}
function toggleBarrier() {
  if (!model?.barrier || !stage) return
  blocked = !model.barrier.blocked
  manual(model.barrier.command)
}
function removeCell(choice, x, y) {
  if (!model?.ablation || !stage) return
  if (choice === null) {
    const hit = model.ablation.hits.get(stage.pick(x, y))
    if (hit === undefined) return
    choice = hit === omitted ? -1 : hit
  }
  omitted = choice
  manual(model.ablation.mode)
}

async function staticMode(lost = false) {
  omitted = -1
  showCell?.()
  showCell = null
  showWaypoints?.()
  showWaypoints = null
  blocked = true
  chosenWaypoint = undefined
  sampler = null
  vertical = 0.35
  if (lost) {
    pause()
    if (!activeScript) normalText()
  }
  instant = null
  make = null
  renderKey = null
  stage?.dispose()
  stage = null
  $('.poster').hidden = false
  $('.tools').hidden = $('#hint').hidden = true
  showCamera()
  $('#mode').hidden = false
  $('#player').dataset.mode = 'still'
  try {
    const res = await fetch('/vis/frames/' + ep.id + '.json')
    if (!res.ok) throw Error('frames')
    stills = await res.json()
    if (!activeScript) normalText()
    // A lost graphics context can leave an arbitrary slider value with no
    // recorded counterpart. Start with the real default still for each scene.
    defaults.forEach((value, i) => (values[i] = value))
    mountControl()
    if (activeScript) sync(time)
    else display(values)
    status('')
    toast('当前使用预渲染分镜，各幕独立。启用 WebGL 2 可自由旋转与缩放。', 4300)
    if (ep.id === 'bevfusion') {
      try {
        const { stillLenses } = await import('./lessons/reprojection.js')
        await stillLenses(stills[0])
        showCamera(model?.inset)
      } catch {
        toast('未载入相机数据，可继续查看预渲染分镜。')
      }
    }
  } catch {
    status('当前仅显示分镜和文字')
    $('.experiment').hidden = true
    $('.calculation').hidden = true
    $('#play').disabled = $('#audio').disabled = true
    seek.disabled = true
  }
}
async function start() {
  bind()
  $('#transcript').hidden = true
  player.hidden = false
  const target = rayAddress(),
    seat = driverAddress()
  jump(seat ? 7 : address(location.hash, track.length))
  // Keep a direct link to the seat light. The resting view only needs
  // two projections. Other instants get their own camera, without first
  // initialising the overhead view and a second graphics context.
  if (seat) {
    player.dataset.mode = 'preview'
    await inside(seat)
    const dialog = $('#driver[open]')
    if (dialog) {
      await new Promise((resolve) => dialog.addEventListener('close', resolve, { once: true }))
      if (index === 7 && !document.querySelector('dialog[open]')) $('#inside').focus({ preventScroll: true })
    }
    delete player.dataset.mode
  }
  try {
    const [{ Stage }, { prepare }] = await Promise.all([import('./engine/stage.js'), import('./model.js')])
    stage = new Stage($('.host'), {
      onLoss: () => {
        loadPromise = staticMode(true)
      },
      onDrag: () => {
        $('.ending').hidden = true
        manualAngle = true
        topDown = false
        $('#overhead').setAttribute('aria-pressed', 'false')
        $('#hint').hidden = true
        pause()
      }
    })
    const build = await prepare(ep)
    const picker = [
      'bevfusion',
      'diffusiondrive',
      'emma',
      'waymo-driver',
      'xpeng-vla',
      'waymo-world-model'
    ].includes(ep.id)
      ? await import('./ablation.js')
      : null
    const plane = [
      'lss',
      'bevfusion',
      'bevformer',
      'vad',
      'emma',
      'waymo-driver',
      'xpeng-vla',
      'waymo-world-model'
    ].includes(ep.id)
      ? await import('./sampling.js')
      : null
    if (!stage) return
    if (plane && ep.id !== 'bevformer') plane.slide(stage, manual)
    if (plane && ep.id === 'bevformer') {
      sampler = plane
      sampler.probe(stage, sampleAt)
      if (index === 2) mountControl()
    }
    if (picker && ep.id === 'bevfusion') showCell = picker.cellPicker(stage.canvas, removeCell)
    if (picker && ep.id !== 'bevfusion')
      showWaypoints = picker.waypointControls(
        stage,
        choosePoint,
        ep.id === 'diffusiondrive' ? toggleBarrier : null
      )
    make = build
    if (activeScript) sync(time)
    else display(values)
    $('.poster').hidden = true
    $('.tools').hidden = $('#hint').hidden = false
    status('')
    player.dataset.mode = 'webgl'
  } catch (error) {
    if (error.message !== 'WebGL 2') console.warn('使用预渲染分镜', error)
    await (loadPromise ?? staticMode())
  }
  if (target) await enlarge(target)
  else if (autoplay) play()
}
start().catch((error) => {
  console.error(error)
  player.hidden = true
  $('#transcript').hidden = false
})
