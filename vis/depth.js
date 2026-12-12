import * as T from '../assets/vendor/three.js'
import { icon } from './icons.js'
import { projectionScene } from './engine/depth.js'
import { canvasDepth } from './engine/depth-canvas.js'
import { pickReturn } from './lessons/reprojection.js'
import { progressBar } from './instrument.js'
import { ease, clamp } from './engine/geometry.js'

export function openProjection(source, target, fallback) {
  const dialog = document.querySelector('#depth')
  if (dialog.open) return
  const $ = (id) => dialog.querySelector(id)
  const view = $('figure')
  const pin = $('#ray-pin')
  const control = $('#ray-amount')
  const play = $('#ray-play')
  const buttons = Array.from(dialog.querySelectorAll('[data-eye]'))
  const canvas = document.createElement('canvas')
  const context = canvas.getContext('webgl2', { antialias: true, alpha: true })
  const renderer = context
    ? new T.WebGLRenderer({ canvas, context, antialias: true, alpha: true })
    : canvasDepth(view, canvas)
  const signal = new AbortController()
  const watch = (node, name, fn) => node.addEventListener(name, fn, { signal: signal.signal })
  canvas.setAttribute('aria-hidden', 'true')
  view.prepend(canvas)
  let shot,
    scene,
    current,
    selected,
    width = 0,
    height = 0,
    raf = 0,
    progress = 0,
    released = false
  const reduced = matchMedia('(prefers-reduced-motion:reduce)').matches
  function draw(t = progress) {
    const w = view.clientWidth,
      h = view.clientHeight
    if (!w || !h || released || !scene) return
    if (w !== width || h !== height) {
      const scale = Math.min(devicePixelRatio, 2.4, Math.sqrt(3620000 / (w * h)))
      renderer.setDrawingBufferSize(w, h, scale)
      width = w
      height = h
    }
    progress = t
    view.style.setProperty('--feather', 4 + ease(t / 0.65) * 9 + '%')
    const [x, y, z] = scene.draw(selected, t, w, h, renderer.getPixelRatio())
    pin.hidden = Math.abs(z) > 1 || x < 0 || x > w || y < 0 || y > h
    pin.style.transform = 'translate(' + x + 'px,' + y + 'px)'
    if (context) renderer.render(scene.world, scene.lens)
    else renderer.render(scene, shot, t, selected)
    progressBar(control, Math.round(1000 * t))
    control.setAttribute(
      'aria-valuetext',
      t === 0 ? '照片平面' : t === 1 ? '实测点云' : '向实测点展开 ' + Math.round(100 * t) + '%'
    )
  }
  function cue() {
    const label = raf ? '暂停演示' : progress === 1 ? '重新演示' : '演示投影'
    play.setAttribute('aria-label', label)
    play.title = label
    play.innerHTML = icon(raf ? 'pause' : progress === 1 ? 'replay' : 'play', 19)
  }
  function pause() {
    cancelAnimationFrame(raf)
    raf = 0
    cue()
  }
  function roll() {
    const from = progress < 0.998 ? progress : 0
    draw(from)
    const start = performance.now() + (from === 0 ? 925 : 0)
    const frame = (now) => {
      const x = Math.min(1, Math.max(0, (now - start) / (5600 * (1 - from))))
      if (x > 0) draw(from + (1 - from) * ease(x))
      if (x < 1) raf = requestAnimationFrame(frame)
      else pause()
    }
    raf = requestAnimationFrame(frame)
    cue()
  }
  function choose(q) {
    selected = q
    $('#ray-id').textContent = '回波 #' + q.id
    $('#ray-pixel').textContent = '(' + q.u.toFixed(1) + ', ' + q.v.toFixed(1) + ') px'
    $('#ray-range').textContent = q.horizontal.toFixed(2)
    $('#ray-measure').textContent = q.d.toFixed(2)
    const hash = '#ray-' + (current + 1) + '-' + q.id
    if (location.hash !== hash) history.replaceState(null, '', location.pathname + location.search + hash)
    draw()
    cue()
  }
  function change(k, id) {
    pause()
    current = k
    buttons.forEach((b, i) => b.setAttribute('aria-pressed', String(i === k)))
    shot = source.shot(k)
    scene?.dispose()
    scene = projectionScene(shot)
    $('#ray-total').textContent = shot.hits.length.toLocaleString('en-US') + ' 个回波投影 · 1600 × 900'
    choose(pickReturn(shot.hits, id))
  }
  const size = new ResizeObserver(() => draw())
  function release() {
    if (released) return
    released = true
    signal.abort()
    size.disconnect()
    pause()
    if (location.hash.startsWith('#ray')) history.replaceState(null, '', location.pathname + location.search)
    scene?.dispose()
    canvas.remove()
    renderer.dispose()
    renderer.forceContextLoss?.()
    pin.hidden = true
    if (dialog.open) dialog.close()
  }
  watch(canvas, 'webglcontextlost', (e) => {
    e.preventDefault()
    release()
    fallback()
  })
  watch(dialog, 'close', () => {
    if (!dialog.open) release()
  })
  watch(dialog, 'stop-depth', release)
  const arrows = { ArrowLeft: [-1, 0], ArrowUp: [0, -1], ArrowRight: [1, 0], ArrowDown: [0, 1] }
  watch(view, 'keydown', (event) => {
    const direction = arrows[event.key]
    if (!direction && event.key !== 'Enter') return
    event.preventDefault()
    pause()
    choose(direction ? scene.adjacent(selected, ...direction) : pickReturn(shot.hits))
  })
  let touch
  watch(canvas, 'pointerdown', (event) => {
    if (!event.isPrimary || event.button !== 0) return
    pause()
    canvas.setPointerCapture(event.pointerId)
    touch = { start: event.clientX, top: event.clientY, p: progress }
  })
  watch(canvas, 'pointermove', (event) => {
    if (!touch || !event.isPrimary) return
    const dx = event.clientX - touch.start
    if (!touch.drag && Math.abs(dx) < 6) return
    touch.drag = true
    draw(clamp(touch.p + dx / (0.62 * width)))
  })
  watch(canvas, 'lostpointercapture', (event) => {
    if (event.isPrimary) {
      touch = null
      cue()
    }
  })
  watch(canvas, 'pointerup', (event) => {
    if (!touch || !event.isPrimary || touch.drag || Math.abs(touch.top - event.clientY) > 10) return
    const { left, top } = view.getBoundingClientRect()
    const next = scene.hitAt(event.clientX - left, event.clientY - top, width < 640 ? 20 : 14)
    if (next) choose(next)
  })
  watch(play, 'click', () => (raf ? pause() : roll()))
  watch(control, 'pointerdown', pause)
  watch(control, 'input', () => {
    pause()
    draw(control.valueAsNumber / 1000)
    cue()
  })
  watch(document, 'visibilitychange', () => {
    if (document.hidden) pause()
  })
  buttons.forEach((button, k) => watch(button, 'click', () => change(k)))
  try {
    dialog.showModal()
    $('#depth-title').focus({ preventScroll: true })
    change(target?.[0] ?? source.index, target?.[1])
    size.observe(view)
    if (!reduced) roll()
  } catch (error) {
    release()
    throw error
  }
}
