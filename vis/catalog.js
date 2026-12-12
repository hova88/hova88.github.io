import { series } from './series.js'
import { tracks } from './audio/timing.js'
import { clock } from './timeline.js'

const filters = document.querySelector('#filters')
const cards = document.querySelectorAll('.chapters li')
const topics = ['perception', 'planning', 'systems']
function filter(group) {
  for (const el of filters.children) el.setAttribute('aria-pressed', String(+el.dataset.group === group))
  let chapters = 0,
    shots = 0,
    seconds = 0
  cards.forEach((el, i) => {
    el.hidden = group !== -1 && +el.dataset.group !== group
    if (!el.hidden) {
      chapters++
      shots += series[i].steps.length
      seconds += tracks[series[i].id].at(-1).stop
    }
  })
  document.querySelector('#library-title span').textContent =
    chapters + ' 章 · ' + shots + ' 幕 · ' + clock(Math.round(seconds))
}
filters.hidden = false
filters.addEventListener('click', (event) => {
  const button = event.target.closest('button')
  if (!button) return
  const group = +button.dataset.group
  filter(group)
  history.replaceState(null, '', location.pathname + (topics[group] ? '#' + topics[group] : ''))
})
const restore = () => filter(topics.indexOf(location.hash.slice(1)))
restore()
window.addEventListener('hashchange', restore)

async function interactiveCover() {
  const art = document.querySelector('.hero-art')
  const reset = document.querySelector('.rotate')
  const hint = reset.querySelector('span')
  const host = art.querySelector('.host')
  const [{ Stage }, { vision }] = await Promise.all([import('./engine/stage.js'), import('./lessons/frontier.js')])
  let visible = true,
    frame,
    stage,
    elapsed = 0,
    last = 0
  function lost() {
    cancelAnimationFrame(frame)
    art.classList.remove('loaded')
    reset.hidden = true
    observer.disconnect()
    stage?.dispose()
    stage = null
  }
  function tick(now) {
    frame = 0
    if (!stage || stage.manual || stage.reduced || document.hidden || !visible) return
    if (now - last > 1000 / 32) {
      elapsed += Math.min(100, now - last)
      last = now
      stage.drift = Math.sin(elapsed / 7380) * 0.24
      stage.paint((0.58 + elapsed / 18000) % 1)
    }
    frame = requestAnimationFrame(tick)
  }
  const start = () => {
    if (!frame && stage) {
      last = performance.now()
      frame = requestAnimationFrame(tick)
    }
  }
  const observer = new IntersectionObserver((entries) => {
    visible = entries[0].isIntersecting
    if (visible) start()
  })
  try {
    stage = new Stage(host, {
      onDrag: () => {
        hint.textContent = '还原视角'
      },
      onLoss: lost
    })
    // Keep wheel scrolling available throughout the gallery, even over the model.
    stage.controls.enableZoom = false
    stage.canvas.style.touchAction = 'pan-y'
    stage.display(vision(20, true))
    stage.paint(0.58)
    art.classList.add('loaded')
    reset.hidden = false
    reset.ariaLabel = '还原三维车身视角'
    reset.addEventListener('click', () => {
      if (!stage) return
      elapsed = 0
      stage.drift = 0
      stage.reset()
      hint.textContent = '拖动旋转'
      start()
    })
    document.addEventListener('visibilitychange', start)
    observer.observe(art)
    start()
  } catch (error) {
    lost()
    if (error.message !== 'WebGL 2') throw error
  }
}
interactiveCover().catch((error) => console.warn('封面使用预渲染画面', error))
