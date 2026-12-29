import { clamp } from './time.js'
import { panelGrid, panelBox } from './motion.js'
import { node, button } from './ui.js'
import { observePage, releaseThumbs } from './page-thumbs.js'
import { sourceCrop } from './volume.js'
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
  let page, drag, seam, worker
  const scan = $('autoPanels'),
    tools = $('scanTools'),
    status = $('scanStatus')
  const order = $('scanDirection'),
    layout = $('scanLayout'),
    confirm = $('scanConfirm')
  icon(scan, 'grid')
  const belongs = (item) => page && item && sheetKey(item) === sheetKey(page)
  let applied = { direction: order.value, layout: layout.value }
  function stopScan() {
    order.value = applied.direction
    layout.value = applied.layout
    worker?.terminate()
    worker = undefined
    scan.disabled = !page
    scan.removeAttribute('aria-busy')
    order.disabled = layout.disabled = false
    tools.hidden = true
    confirm.hidden = true
  }
  function notice(message) {
    tools.hidden = false
    status.textContent = message
    layout.hidden = !page.m
  }
  function requestScan() {
    if (!page || worker || scan.disabled) return
    const count = draft.items.filter(belongs).length
    if (!count) return detect()
    notice('将替换本页 ' + count + ' 格')
    confirm.hidden = false
  }
  function detect() {
    if (!page || worker || scan.disabled) return
    confirm.hidden = true
    notice('正在识别画格…')
    scan.disabled = order.disabled = layout.disabled = true
    scan.setAttribute('aria-busy', 'true')
    const chosen = { direction: order.value, layout: layout.value }
    const fail = () => {
      stopScan()
      notice('识别失败，可手动框选。')
      preview()
    }
    try {
      const job = (worker = new Worker(new URL('./panel-worker.js', import.meta.url), { type: 'module' }))
      preview()
      const active = () => worker === job && board.isConnected && $('modal').open
      job.onerror = () => {
        if (active()) fail()
      }
      job.onmessage = ({ data: boxes }) => {
        if (!active()) return
        stopScan()
        const kept = draft.items.filter((item) => !belongs(item))
        if (!boxes.length || boxes.length + kept.length > 6000) {
          draft.enabled = true
          show()
          notice(boxes.length ? '超过 6000 格，请先剪入一部分。' : '未找到清晰分隔，可手动拖框。')
          return
        }
        const first = draft.items.findIndex(belongs)
        const insertAt = first < 0 ? kept.length : first
        kept.splice(
          insertAt,
          0,
          ...boxes.map((crop) => ({ ...page, crop, section: draft.items[first]?.section ?? page.section }))
        )
        draft.enabled = true
        replace(kept, insertAt)
        applied = chosen
        order.value = chosen.direction
        layout.value = chosen.layout
        notice('本页识别到 ' + boxes.length + ' 格')
      }
      const options = {
        seam,
        rtl: order.value === 'rtl',
        layout: layout.value,
        rotated: !!page.turn,
        compact: !!page.gutter
      }
      createImageBitmap($('paper'))
        .then((image) => {
          if (!active()) return image.close()
          job.postMessage({ image, options }, [image])
        })
        .catch(() => {
          if (active()) fail()
        })
    } catch {
      fail()
    }
  }
  scan.onclick = order.onchange = layout.onchange = requestScan
  confirm.onclick = detect
  $('scanCancel').onclick = () => {
    stopScan()
    preview()
  }
  $('modal').addEventListener('close', stopScan, { once: true })
  icon($('panelUndo'), 'undo')
  function save() {
    stopScan()
    history.push({ items: draft.items, cursor: draft.cursor, applied })
    if (history.length > 50) history.shift()
  }
  function choose(i) {
    if (!draft.items[i]) return
    draft.cursor = i
    if (!page || sheetKey(draft.items[i]) !== sheetKey(page)) draw(draft.items[i])
    show()
  }
  function replace(items, i, follow = false) {
    const visible = !tools.hidden
    save()
    draft.items = items
    draft.cursor = clamp(i, 0, items.length - 1)
    if (!items.length) draft.cursor = -1
    if (visible && page) notice('本页 ' + items.filter(belongs).length + ' 格')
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
  function neighbor(step) {
    const current = draft.items[draft.cursor]
    if (!current) return -1
    let i = draft.cursor
    while (draft.items[i] && sheetKey(draft.items[i]) === sheetKey(current)) i += step
    if (!draft.items[i]) return -1
    if (step < 0) while (i > 0 && sheetKey(draft.items[i - 1]) === sheetKey(draft.items[i])) i--
    return i
  }
  $('prevSheet').onclick = () => choose(neighbor(-1))
  $('nextSheet').onclick = () => choose(neighbor(1))
  $('panelNumber').onchange = (e) =>
    choose(clamp(Math.round(+e.target.value) || 1, 1, draft.items.length) - 1)
  $('panelNumber').onkeydown = (e) => {
    if (e.key === 'Enter') e.target.blur()
  }
  $('volumeCheck').onclick = () => {
    const { items, cursor } = draft
    let i = items.findIndex((c, j) => c.review && j > cursor)
    if (i < 0) i = items.findIndex((c) => c.review)
    if (i >= 0) choose(i)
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
    $('panelSeek').hidden = items.length < 8
    $('panelNumber').max = items.length
    $('panelNumber').value = cursor + 1
    $('prevSheet').disabled = neighbor(-1) < 0
    $('nextSheet').disabled = neighbor(1) < 0
    const checkCount = items.filter((item) => item.review).length
    const rotated = new Set(items.filter((item) => item.turn).map((item) => item.n)).size
    const compact = new Set(items.filter((item) => item.gutter).map((item) => item.n)).size
    const sections = new Set(items.map((s) => s.section).filter(Boolean)).size
    $('volumeResult').hidden = !(sections || checkCount || rotated || compact || items.length >= 30)
    $('volumeSummary').textContent =
      items.length +
      ' 镜' +
      (sections ? ' · ' + sections + ' 节' : '') +
      (rotated ? ' · ' + rotated + ' 张转正' : '') +
      (compact ? ' · ' + compact + ' 张合缝' : '') +
      (checkCount ? ' · ' + checkCount + ' 组未拆格' : '')
    $('volumeCheck').hidden = !checkCount
    $('panelEarlier').disabled = cursor < 1
    $('panelLater').disabled = cursor < 0 || cursor === items.length - 1
    const next = items[cursor + 1]
    $('panelMerge').disabled = !(
      items[cursor]?.crop &&
      next?.crop &&
      sheetKey(items[cursor]) === sheetKey(next)
    )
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
        observePage(image, file, page, sourceCrop(items[i]), items[i].turn)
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
    if (!e.isPrimary || e.button !== 0 || drag || !page || worker) return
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
    const hit = draft.items.findLastIndex((item) => {
      if (!belongs(item) || !item.crop) return false
      const [x, y, w, h] = item.crop
      return point[0] >= x && point[0] <= x + w && point[1] >= y && point[1] <= y + h
    })
    drag = { i, hit, point, move: move !== undefined ? crop : undefined, el }
  }
  board.onpointermove = (e) => {
    if (!drag || !board.hasPointerCapture(e.pointerId)) return
    drag.box = panelBox(drag.point, locate(e), drag.move)
    Object.assign(drag.el.style, rectStyle(drag.box))
  }
  board.onpointerup = (e) => {
    if (!drag || !board.hasPointerCapture(e.pointerId)) return
    const { box, i, el, hit } = drag
    el.remove()
    drag = null
    if (!box || box[2] < 0.01 || box[3] < 0.01) {
      if (i >= 0 || hit >= 0) choose(i >= 0 ? i : hit)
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
    stopScan()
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
  $('panelMerge').onclick = () => {
    const { items, cursor } = draft
    const a = items[cursor],
      b = items[cursor + 1]
    if (!a?.crop || !b?.crop || sheetKey(a) !== sheetKey(b)) return
    const [x, y, w, h] = a.crop,
      [u, v, s, t] = b.crop
    const left = Math.min(x, u),
      top = Math.min(y, v)
    const crop = [left, top, Math.max(x + w, u + s) - left, Math.max(y + h, v + t) - top]
    const next = items.slice()
    next.splice(cursor, 2, { ...a, crop })
    replace(next, cursor, true)
  }
  $('panelRemove').onclick = () =>
    replace(
      draft.items.filter((_, i) => i !== draft.cursor),
      draft.cursor,
      true
    )
  $('panelClear').onclick = () => replace([], -1)
  $('panelUndo').onclick = () => {
    if (!history.length) return
    const visible = !tools.hidden
    stopScan()
    const { items, cursor, applied: previous } = history.pop()
    Object.assign(draft, { items, cursor })
    applied = previous
    order.value = applied.direction
    layout.value = applied.layout
    if (visible && page) notice('本页 ' + items.filter(belongs).length + ' 格')
    if (draft.cursor >= 0) choose(draft.cursor)
    else show()
  }
  $('panelFull').onclick = () => add([undefined])
  $('modal').addEventListener('close', () => releaseThumbs(strip), { once: true })
  return {
    show,
    stopScan,
    stage(items, append, direction) {
      const kept = append ? draft.items : []
      const offset = kept.reduce((m, s) => Math.max(m, s.section || 0), 0)
      if (offset) items = items.map((s) => (s.section ? { ...s, section: s.section + offset } : s))
      draft.enabled = true
      replace(kept.concat(items), kept.length, true)
      order.value = direction
      layout.value = 'auto'
      applied = { direction, layout: 'auto' }
    },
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
      draft.items = draft.items.map((item) =>
        affected(item)
          ? { ...sheet, crop: item.crop, section: item.section, startPage: item.startPage }
          : item
      )
    },
    get scanning() {
      return !!worker
    },
    ready(n, fold = 0) {
      page = n
      seam = fold
      stopScan()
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
