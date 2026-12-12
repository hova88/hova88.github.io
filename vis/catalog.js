import { componentAt } from './section.js'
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
  history.replaceState(null, '', location.pathname + location.search + '#' + (topics[group] || 'library'))
})
function restore() {
  const group = topics.indexOf(location.hash.slice(1))
  filter(group)
  if (group >= 0) document.querySelector('#library').scrollIntoView({ block: 'start', behavior: 'instant' })
}
restore()
window.addEventListener('hashchange', restore)

// The still loads without WebGL. Only allocate GPU resources on request.
const dialog = document.querySelector('#studio')
const art = document.querySelector('.hero-art')
const open = document.querySelector('.rotate')
const hint = document.querySelector('#turn-hint')
const lenses = document.querySelector('.lenses')
const image = art.querySelector('img')
image
  .decode()
  .then(() => art.classList.add('loaded'))
  .catch(() => {})
const host = dialog.querySelector('.host')
const buttons = [...lenses.querySelectorAll('[data-lens]')]
const select = (i) => buttons.forEach((el, j) => el.setAttribute('aria-pressed', String(j === i)))
const blade = dialog.querySelector('#blade')
const slice = dialog.querySelector('.slice')
const link = dialog.querySelector('.axle')
const title = dialog.querySelector('#studio-label')
const cutaway = 4
let generation = 0,
  stage,
  views,
  section,
  change,
  frame,
  motion = 0,
  current = 0,
  position = 0
let resumeHash = ''
function cancelMotion() {
  cancelAnimationFrame(motion)
  motion = 0
  stage?.playback(false)
}
function stamp(cutting) {
  const dest = cutting ? '#cutaway' : resumeHash
  if (location.hash !== dest) history.replaceState(null, '', location.pathname + location.search + dest)
}
function still(path, subtitle) {
  const base = '/vis/frames/' + path
  frame.alt = subtitle
  frame.previousElementSibling.srcset = base + '-tall.webp'
  frame.src = base + '.webp'
}
function move(n) {
  position = n
  blade.value = n
  blade.style.setProperty('--progress', n + '%')
  const part = componentAt(n)
  blade.setAttribute('aria-valuetext', part + '，距车头 ' + Math.round(n) + '%')
  const line = (stage ? '' : '静帧 · ') + part
  if (hint.textContent !== line) hint.textContent = line
  if (stage) {
    change(n)
  } else {
    still('studio/section-' + n, part + ' · 电动底盘剖面示意')
  }
}
function sweep() {
  const started = performance.now()
  const sync = (now) => {
    const t = Math.min(1, Math.max(0, (now - started - 160) / 1840))
    move(40 * t * t * (3 - 2 * t))
    if (t === 1) {
      cancelMotion()
      stage.paint(0)
    } else {
      stage.paint(0, now)
      motion = requestAnimationFrame(sync)
    }
  }
  stage.playback(true)
  motion = requestAnimationFrame(sync)
}
function look(i, smooth = true) {
  cancelMotion()
  const cutting = i === cutaway,
    entered = current !== cutaway
  current = i
  select(i)
  stamp(cutting)
  slice.hidden = link.hidden = !cutting
  dialog.classList.toggle('cutting', cutting)
  title.textContent = cutting ? '电动底盘示意' : 'Vis'
  if (stage) {
    if (cutting && !change) {
      stage.detail(false)
      change = section(stage.model)
    }
    if (!cutting) change?.(0)
    stage.pose(...views[i], smooth)
    stage.controls.minDistance = 3.4
    stage.controls.maxDistance = 19
    stage.fit()
  } else if (!cutting) {
    still(i ? 'studio/lens-' + i : 'hero', '银色轿跑 · ' + buttons[i].textContent)
  }
  if (cutting) {
    blade.step = stage ? '0.25' : '20'
    const animate = smooth && entered && stage && !stage.reduced
    move(animate ? 0 : entered ? 40 : position)
    if (animate) sweep()
  } else {
    hint.textContent = stage ? '拖动旋转   ·   双指或滚轮缩放' : '预渲染视角 · 实时旋转需要 WebGL 2'
  }
  lenses.hidden = false
  if (!motion) stage?.request()
}
function stills() {
  cancelMotion()
  stage?.dispose()
  stage = change = null
  const picture = document.createElement('picture')
  const portrait = document.createElement('source')
  portrait.media = '(max-aspect-ratio: 9/7)'
  frame = document.createElement('img')
  picture.append(portrait, frame)
  host.replaceChildren(picture)
  if (current === cutaway) position = Math.round(position / 20) * 20
  look(current, false)
}
function release() {
  generation++
  cancelMotion()
  stage?.dispose()
  stage = change = frame = null
  current = position = 0
  lenses.hidden = slice.hidden = link.hidden = true
  dialog.classList.remove('cutting')
  title.textContent = 'Vis'
  host.replaceChildren()
  hint.textContent = ''
}
async function enter(i = 0) {
  if (dialog.open) return
  release()
  const ticket = generation
  resumeHash = location.hash === '#cutaway' ? '' : location.hash
  hint.textContent = '正在准备三维车身…'
  dialog.showModal()
  title.focus({ preventScroll: true })
  const live = () => dialog.open && ticket === generation
  try {
    const [{ Stage }, showroom, parts] = await Promise.all([
      import('./engine/stage.js'),
      import('./engine/showroom.js'),
      import('./engine/cutaway.js')
    ])
    if (!live()) return
    section = parts.sectioned
    views = showroom.views
    stage = new Stage(host, {
      onLoss: () => {
        if (live()) stills()
      },
      onDrag: () => {
        cancelMotion()
        if (current !== cutaway) select(-1)
      }
    })
    stage.controls.maxPolarAngle = Math.PI * 0.478
    stage.display(showroom.showroom())
    look(i, false)
    stage.paint(0)
  } catch (error) {
    if (!live()) return
    if (i === cutaway) {
      current = cutaway
      position = 40
    }
    stills()
    if (error.message !== 'WebGL 2') console.warn('展台使用预渲染画面', error)
  }
}
buttons.forEach((button, i) => (button.onclick = () => look(i)))
blade.onpointerdown = cancelMotion
blade.oninput = () => {
  cancelMotion()
  stage?.gestureFrame()
  move(blade.valueAsNumber)
  stage?.request()
}
dialog.querySelector('.close-studio').onclick = () => dialog.close()
dialog.addEventListener('close', () => {
  if (dialog.open) return
  if (location.hash === '#cutaway') stamp(false)
  release()
})
open.hidden = false
open.addEventListener('click', () => enter())
function follow() {
  if (location.hash === '#cutaway') enter(cutaway)
  else if (dialog.open) dialog.close()
}
window.addEventListener('hashchange', follow)
follow()
