// One frozen instant. Only the camera yaw changes. Do not move the
// opposing car to match a hypothetical marker on the overhead ruler.
import { icon } from './icons.js'
import { progressBar } from './instrument.js'
import { framed, focalLength, panels, radians, tilt } from './driver-optics.js'
import { duration, locate, green } from './lessons/approach.js'

const clamp = (x, lo = 0, hi = 1) => Math.max(lo, Math.min(x, hi))
function ease(x) {
  const u = clamp(x)
  return u * u * (3 - 2 * u)
}

const tenth = (x) => Math.round(x * 10) / 10
const describe = (x) => (x ? '左 ' + x.toFixed(1) + '°' : '正前方')
export function openDriver({ second, angle = null, live }) {
  const dialog = document.querySelector('#driver')
  if (dialog.open) return
  const $ = (key) => dialog.querySelector(key)
  const screen = $('#windscreen'),
    wait = $('#driver-wait'),
    turn = $('#gaze'),
    control = $('#look-play')
  const inputs = [...dialog.querySelectorAll('[data-gaze]')]
  const signal = new AbortController()
  const on = (el, event, fn) => el.addEventListener(event, fn, { signal: signal.signal })
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches
  let at = second,
    state = locate(at)
  let stage,
    model,
    plates,
    ready = false,
    yaw = 0,
    animation = 0,
    gesture = null,
    released = false,
    ended = false
  const href = () => location.pathname + location.search
  function address() {
    const hash = '#driver-' + Math.round(at * 100) + '-' + Math.round(yaw * 10)
    if (location.hash !== hash) history.replaceState(null, '', href() + hash)
  }
  function playButton() {
    const label = animation ? '暂停转动' : ended ? '再次演示' : '演示转头'
    control.innerHTML = icon(animation ? 'pause' : ended ? 'replay' : 'play', 18)
    control.setAttribute('aria-label', label)
    control.title = label
  }
  function stop() {
    cancelAnimationFrame(animation)
    animation = 0
    stage?.playback(false)
    playButton()
  }
  function describeView() {
    const aspect = screen.clientWidth / screen.clientHeight
    const vehicle = framed(state, yaw, aspect, state.vehicle)
    const lamp = framed(state, yaw, aspect, green)
    const note = vehicle
      ? lamp
        ? '绿灯和铜色车都在画面里。'
        : '铜色车出现在左窗。试着转回前方。'
      : '向左看，找一找铜色车。'
    if ($('#field-note').textContent !== note) $('#field-note').textContent = note
  }
  function show(value, save = true) {
    yaw = tenth(clamp(value, 0, 64))
    progressBar(turn, yaw)
    const readout = describe(yaw)
    $('#look-angle').textContent = readout
    turn.setAttribute('aria-valuetext', readout)
    if (stage) {
      model.look(yaw, tilt)
      stage.request()
    } else plates?.paint(yaw)
    describeView()
    if (save) address()
  }
  function direction(button) {
    return button.dataset.gaze === 'left' ? tenth(state.bearing) : 0
  }
  function preset(value) {
    stop()
    if (stage) stage.gestureFrame()
    ended = false
    show(value)
    playButton()
  }
  function configure(guide) {
    ready = true
    wait.hidden = true
    dialog.dataset.mode = stage ? 'webgl' : 'nodal'
    $('#still-time').textContent =
      at === second
        ? '模拟第 ' + at.toFixed(2) + ' 秒 · ' + (stage ? '时间暂停' : '定点环视')
        : '预渲染环视 · 固定在第 2.00 秒'
    $('#car-bearing').textContent = describe(tenth(state.bearing))
    $('#reticle').style.setProperty('--vehicle', String(1 - state.bearing / 64))
    show(yaw)
    if (stage) stage.paint(at / duration)
    if (!reduced && angle === null && guide) roll()
    else playButton()
  }
  async function direct(guide) {
    try {
      const [{ Stage }, { pilot }] = await Promise.all([
        import('./engine/stage.js'),
        import('./lessons/pilot.js')
      ])
      if (released || !dialog.open) return
      model = pilot()
      stage = new Stage(screen, { interactive: false, onLoss: () => nodal(false) })
      stage.current = at / duration
      stage.display(model)
      configure(guide)
    } catch {
      if (released || !dialog.open) return
      if (at === 2 && plates) unavailable()
      else nodal(guide)
    }
  }
  function unavailable() {
    stop()
    ready = false
    stage?.dispose()
    stage = null
    wait.hidden = false
    wait.textContent = '驾驶席暂时无法载入，请检查连接后重试。'
    $('#still-time').textContent = '路口模拟'
    dialog.dataset.mode = 'unavailable'
  }
  async function nodal(guide) {
    if (released) return
    if (stage) {
      stop()
      stage.dispose()
      stage = null
    }
    at = 2
    state = locate(at)
    plates = panels(screen)
    try {
      await plates.ready
      if (!released) configure(guide)
    } catch {
      if (released) return
      plates.close()
      if (live) direct(guide)
      else unavailable()
    }
  }
  function roll() {
    if (!ready || animation) return
    ended = false
    const start = performance.now(),
      from = yaw,
      target = state.bearing
    // Start at the green light, move across the rail, rest on the
    // other vehicle, then return just enough to fit both on wide screens.
    const wide = screen.clientWidth / screen.clientHeight >= 1.46
    const pan = (now) => {
      const t = (now - start) * 0.001
      const origin = from * (1 - ease(t / 1.07))
      const desired = origin + target * ease((t - (from ? 1.74 : 1.24)) / 3.98)
      const frame = desired - (wide ? (target - 23.6) * ease((t - 6.87) / 2.42) : 0)
      show(frame, false)
      if (t < (wide ? 9.32 : 6.56)) {
        animation = requestAnimationFrame(pan)
      } else {
        ended = true
        address()
        stop()
      }
    }
    stage?.playback(true)
    animation = requestAnimationFrame(pan)
    playButton()
  }
  const resize = new ResizeObserver(() => {
    plates?.paint(yaw)
    describeView()
  })
  function release() {
    if (released) return
    released = true
    stop()
    signal.abort()
    resize.disconnect()
    stage?.dispose()
    stage = null
    plates?.close()
    if (dialog.open) dialog.close()
    delete dialog.dataset.mode
    if (location.hash.startsWith('#driver')) history.replaceState(null, '', href() + '#step-8')
  }
  on(dialog, 'close', () => {
    if (!dialog.open) release()
  })
  on(dialog, 'stop-driver', release)
  on(control, 'click', () => {
    if (animation) {
      stop()
      address()
    } else roll()
  })
  on(turn, 'pointerdown', () => {
    stop()
    address()
  })
  on(turn, 'input', () => preset(turn.valueAsNumber))
  on(dialog, 'keydown', (event) => {
    if (!ready || event.target === turn || event.metaKey || event.ctrlKey || event.altKey) return
    const dx = event.shiftKey ? 10 : 1
    const move = { ArrowLeft: yaw + dx, ArrowRight: yaw - dx, Home: 0, End: state.bearing }
    if (!(event.key in move)) return
    event.preventDefault()
    preset(move[event.key])
  })
  on(screen, 'pointerdown', (event) => {
    if (!ready || !event.isPrimary || event.button !== 0) return
    stop()
    address()
    screen.setPointerCapture(event.pointerId)
    gesture = { x: event.clientX, from: yaw }
  })
  on(screen, 'pointermove', (event) => {
    if (!gesture || !event.isPrimary || !ready) return
    stage?.gestureFrame()
    const width = screen.clientWidth
    const f = focalLength(screen.clientWidth, screen.clientHeight)
    const theta = (x) => Math.atan((x - width * 0.5) / f) / radians
    const rect = screen.getBoundingClientRect()
    ended = false
    show(gesture.from + theta(event.clientX - rect.left) - theta(gesture.x - rect.left), false)
  })
  on(screen, 'lostpointercapture', (event) => {
    if (event.isPrimary && gesture) {
      gesture = null
      address()
      playButton()
    }
  })
  on(document, 'visibilitychange', () => {
    if (document.hidden && animation) {
      stop()
      address()
    }
  })
  inputs.forEach((b) => on(b, 'click', () => preset(direction(b))))
  dialog.showModal()
  $('#driver-title').focus({ preventScroll: true })
  delete dialog.dataset.mode
  wait.textContent = '正在载入驾驶席…'
  wait.hidden = false
  yaw = angle ?? 0
  if (!live || second === 2) nodal(true)
  else direct(true)
  resize.observe(screen)
}
