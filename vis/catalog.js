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
let generation = 0,
  stage
const buttons = Array.from(lenses.querySelectorAll('[data-lens]'))
const select = (i) => buttons.forEach((button, k) => button.setAttribute('aria-pressed', String(i === k)))
const host = dialog.querySelector('.host')
function lost() {
  stage?.dispose()
  stage = null
  lenses.hidden = true
  const frame = document.createElement('img')
  frame.src = '/vis/frames/hero.webp'
  frame.alt = '银色轿跑的侧后方'
  host.replaceChildren(frame)
  hint.textContent = '当前显示静帧，实时旋转需要 WebGL 2。'
}
async function interactiveCover(ticket) {
  hint.textContent = '正在准备三维车身…'
  const [{ Stage }, { showroom, views }] = await Promise.all([
    import('./engine/stage.js'),
    import('./engine/showroom.js')
  ])
  if (!dialog.open || generation !== ticket) return
  host.replaceChildren()
  stage = new Stage(host, {
    onLoss: () => {
      if (generation === ticket && dialog.open) lost()
    },
    onDrag: () => select(-1)
  })
  stage.controls.maxPolarAngle = Math.PI * 0.478
  stage.display(showroom())
  const limits = () => {
    stage.controls.minDistance = 3.4
    stage.controls.maxDistance = 19
  }
  limits()
  stage.paint(0)
  select(0)
  hint.textContent = '拖动旋转   ·   双指或滚轮缩放'
  lenses.hidden = false
  buttons.forEach((button, i) => {
    button.onclick = () => {
      stage.pose(...views[i], true)
      limits()
      select(i)
    }
  })
}
open.hidden = false
open.addEventListener('click', async () => {
  if (dialog.open) return
  release()
  dialog.showModal()
  const ticket = generation
  try {
    await interactiveCover(ticket)
  } catch (error) {
    if (generation !== ticket || !dialog.open) return
    lost()
    if (error.message !== 'WebGL 2') console.warn('展台使用预渲染画面', error)
  }
})
dialog.querySelector('.close-studio').onclick = () => dialog.close()
function release() {
  generation++
  stage?.dispose()
  stage = null
  lenses.hidden = true
  buttons.forEach((button) => (button.onclick = null))
  host.replaceChildren()
  hint.textContent = ''
}
dialog.addEventListener('close', () => {
  if (!dialog.open) release()
})
