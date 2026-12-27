import { clamp } from './time.js'
import { panelGrid, panelBox } from './motion.js'
import { node, button } from './ui.js'
import { observePage, releaseThumbs } from './page-thumbs.js'
import { sheetKey } from './spread.js'
import { icon } from './icons.js'

const $ = (id) => document.getElementById(id)
const rectStyle = ([x, y, w, h]) => ({
  left: x * 100 + '%',
  top: y * 100 + '%',
  width: w * 100 + '%',
  height: h * 100 + '%'
})

// A sheet can produce many cuts in reading order. The draft contains only
// page numbers and normalized rectangles, never full-resolution canvases.
export function panelStrip({ group, ref, draw, preview }) {
  const board = $('panelInk'),
    strip = $('panelQueue')
  const draft = (group.draft ??= { items: [], cursor: -1, enabled: false })
  const history = []
  let page, drag
  icon($('panelUndo'), 'undo')
  function save() {
    history.push({ items: draft.items, cursor: draft.cursor })
    if (history.length > 50) history.shift()
  }
  function choose(i) {
    draft.cursor = i
    if (!page || sheetKey(draft.items[i]) !== sheetKey(page)) draw(draft.items[i])
    show()
  }
  function replace(items, i, follow = false) {
    save()
    draft.items = items
    draft.cursor = clamp(i, 0, items.length - 1)
    if (!items.length) draft.cursor = -1
    if (follow && draft.cursor >= 0) choose(draft.cursor)
    else show()
  }
  function add(rects) {
    if (!page) return
    const { items } = draft
    if (items.length + rects.length > 6000) {
      $('pagePlan').textContent = '最多保留 6000 个镜头，请先剪入一部分。'
      return
    }
    const next = items.concat(rects.map((crop) => ({ ...page, crop })))
    replace(next, next.length - 1)
  }
  function move(step) {
    const { items, cursor } = draft
    const next = items.slice()
    const i = cursor + step
    if (!next[i]) return
    next.splice(i, 0, ...next.splice(cursor, 1))
    replace(next, i, true)
  }
  function marks() {
    board.replaceChildren()
    if (!draft.enabled || !page) return
    draft.items.forEach((item, i) => {
      const { crop } = item
      if (sheetKey(item) !== sheetKey(page) || !crop) return
      const el = node('div', 'panelBox')
      el.dataset.index = i
      Object.assign(el.style, rectStyle(crop))
      const tag = node('b', '', String(i + 1))
      tag.dataset.move = i
      el.append(tag)
      if (i === draft.cursor) {
        el.classList.add('current')
        for (const side of ['nw', 'ne', 'sw', 'se']) {
          const handle = node('i')
          handle.dataset.side = side
          el.append(handle)
        }
      }
      board.append(el)
    })
  }
  function show() {
    const { items, cursor, enabled } = draft
    $('panelMode').setAttribute('aria-pressed', enabled)
    $('wholeMode').setAttribute('aria-pressed', !enabled)
    $('panels').hidden = board.hidden = !enabled
    $('wholePages').hidden = enabled
    const paired = $('spreadMode').getAttribute('aria-pressed') === 'true'
    $('savePanelPng').hidden = !enabled || cursor < 0
    $('secondsLabel').textContent = enabled ? '每格秒数' : paired ? '每组秒数' : '每页秒数'
    $('voiceFit').options[1].textContent = enabled
      ? '每句一格 · 对齐字幕'
      : paired
        ? '每句一组 · 对齐字幕'
        : '每句一页 · 对齐字幕'
    $('voiceFit').options[2].textContent = enabled ? '指定每格秒数' : paired ? '指定每组秒数' : '指定每页秒数'
    $('panelMode').textContent = '框选分镜' + (!enabled && items.length ? ' · ' + items.length : '')
    $('panelEarlier').disabled = cursor < 1
    $('panelLater').disabled = cursor < 0 || cursor === items.length - 1
    $('panelClear').disabled = $('panelRemove').disabled = !items.length
    $('panelUndo').disabled = !history.length
    $('panelIndex').textContent = items.length ? cursor + 1 + ' / ' + items.length : '未框选'
    releaseThumbs(strip)
    strip.replaceChildren()
    marks()
    if (enabled && items.length) {
      // Keep the strip bounded even for long chapters.
      const start = Math.max(0, cursor - 20),
        stop = Math.min(items.length, cursor + 21)
      let active
      for (let i = start; i < stop; i++) {
        const { n, m, crop } = items[i],
          { file, page } = ref(items[i])
        const label =
          '镜头 ' + (i + 1) + ' · 第 ' + n + (m ? ' + ' + m : '') + ' 页' + (crop ? '' : ' · 整页')
        const el = button('', label, () => choose(i))
        el.setAttribute('aria-pressed', cursor === i)
        const image = node('img', 'pageThumb')
        observePage(image, file, page, crop)
        el.append(image, node('span', 'mono', String(i + 1) + ' · P' + n + (m ? '+' + m : '')))
        strip.append(el)
        if (i === cursor) active = el
      }
      if (active) strip.scrollLeft = active.offsetLeft - (strip.clientWidth - active.offsetWidth) / 2
    }
    preview()
  }
  function locate(e) {
    const r = board.getBoundingClientRect()
    return [clamp((e.clientX - r.left) / r.width, 0, 1), clamp((e.clientY - r.top) / r.height, 0, 1)]
  }
  board.onpointerdown = (e) => {
    if (!e.isPrimary || e.button !== 0 || drag || !page) return
    e.preventDefault()
    board.setPointerCapture(e.pointerId)
    const side = e.target.dataset.side,
      move = e.target.dataset.move
    const i = side ? draft.cursor : move !== undefined ? +move : -1
    let point = locate(e)
    const crop = draft.items[i]?.crop
    if (side) {
      point = [crop[0] + (side.includes('w') ? crop[2] : 0), crop[1] + (side.includes('n') ? crop[3] : 0)]
    }
    const el = node('div', 'panelBox proposed')
    board.append(el)
    drag = { i, point, move: move !== undefined ? crop : undefined, el }
  }
  board.onpointermove = (e) => {
    if (!drag || !board.hasPointerCapture(e.pointerId)) return
    drag.box = panelBox(drag.point, locate(e), drag.move)
    Object.assign(drag.el.style, rectStyle(drag.box))
  }
  board.onpointerup = (e) => {
    if (!drag || !board.hasPointerCapture(e.pointerId)) return
    const { box, i, el } = drag
    el.remove()
    drag = null
    if (!box || box[2] < 0.01 || box[3] < 0.01) {
      if (i >= 0) choose(i)
      return
    }
    if (i < 0) add([box])
    else
      replace(
        draft.items.map((item, index) => (i === index ? { ...draft.items[i], crop: box } : item)),
        i
      )
  }
  board.onlostpointercapture = () => {
    drag?.el.remove()
    drag = null
  }
  $('wholeMode').onclick = () => {
    draft.enabled = false
    show()
  }
  $('panelMode').onclick = () => {
    draft.enabled = true
    show()
  }
  $('panelGrid').onchange = (e) => {
    if (e.target.value) add(panelGrid(e.target.value))
    e.target.value = ''
  }
  $('panelEarlier').onclick = () => move(-1)
  $('panelLater').onclick = () => move(1)
  $('panelRemove').onclick = () =>
    replace(
      draft.items.filter((_, i) => i !== draft.cursor),
      draft.cursor,
      true
    )
  $('panelClear').onclick = () => replace([], -1)
  $('panelUndo').onclick = () => {
    if (!history.length) return
    Object.assign(draft, history.pop())
    if (draft.cursor >= 0) choose(draft.cursor)
    else show()
  }
  $('panelFull').onclick = () => add([undefined])
  $('modal').addEventListener('close', () => releaseThumbs(strip), { once: true })
  return {
    show,
    band(crop) {
      draft.enabled = true
      add([crop])
    },
    get selected() {
      return draft.items[draft.cursor]
    },
    realign(sheet, previous) {
      const affected = (item) => sheetKey(item) === sheetKey(previous)
      if (!draft.items.some(affected)) return
      save()
      draft.items = draft.items.map((item) => (affected(item) ? { ...sheet, crop: item.crop } : item))
    },
    ready(n) {
      page = n
      drag = null
      $('panelFull').textContent = n?.m ? '＋ 双页' : '＋ 整页'
      $('panelFull').disabled = $('panelGrid').disabled = !n
      marks()
    },
    get cuts() {
      return draft.enabled ? draft.items : null
    },
    done() {
      if (draft.enabled) delete group.draft
    }
  }
}
