import { pageSize, rasterPage } from './page-source.js'
import { clamp } from './time.js'
import { parsePages } from './motion.js'
import { gutterFile } from './gutter.js'
import { alignment, flatJoin, pairPages, spreadFile, insideEdges, topBand, sheetKey } from './spread.js'

const $ = (id) => document.getElementById(id)
function pixels(image, width = image.width, x = 0) {
  const canvas = new OffscreenCanvas(width, image.height)
  const ctx = canvas.getContext('2d')
  ctx.drawImage(image, -x, 0)
  return ctx.getImageData(0, 0, width, image.height)
}
export async function edgeSample({ file, page }, left = false) {
  const size = await pageSize(file, page)
  const bitmap = await rasterPage(file, page, { edge: Math.min(3200, Math.max(size.width, size.height)) })
  try {
    const width = Math.ceil(bitmap.width * 0.11)
    const { data } = pixels(bitmap, width, left ? bitmap.width - width : 0)
    return { data, width, height: bitmap.height, unit: size.width / bitmap.width, limit: width }
  } finally {
    bitmap.close()
  }
}
export function spreadDesk({ group, ref, range, draw, panels, preview, edit, initial }) {
  const root = $('pagePicker'),
    settings = (group.joins ??= new Map())
  const count = group.pages,
    proof = $('paper')
  const help = $('rangeHelp').textContent
  let paired = false,
    reverse = false,
    current,
    serial = 0
  const hint = (s = '') => {
    if (root.isConnected) $('joinHint').textContent = s
  }
  let dimensions,
    zoomTimer,
    zoomTicket = 0
  const zoom = $('seamZoom'),
    loupe = $('seamLoupe'),
    sample = $('seamSample')
  function clearLoupe() {
    clearTimeout(zoomTimer)
    zoomTicket++
    dimensions = undefined
    loupe.hidden = true
  }
  // A narrow crop of the source pages, independent of the scaled proof.
  // Decode only when the user stops dragging or changing the trim.
  function updateLoupe() {
    const ticket = ++zoomTicket
    clearTimeout(zoomTimer)
    loupe.hidden = !dimensions || zoom.getAttribute('aria-pressed') !== 'true'
    if (loupe.hidden) return
    const { width, height, parts, vector } = dimensions
    const seam = parts[1].x
    const radius = Math.min(vector ? 64 : 120, seam, width - seam)
    const h = Math.min(height, Math.round(radius * 1.1) || 1)
    const center = +$('seamLevel').value / 100
    const top = clamp(Math.round(center * height - h / 2), 0, height - h)
    const box = [(seam - radius) / width, top / height, (2 * radius) / width, h / height]
    const { file, page } = source(current)
    $('seamReadout').textContent = '正在读取…'
    sample.style.opacity = '.4'
    zoomTimer = setTimeout(async () => {
      if (!root.isConnected) return
      try {
        const img = await rasterPage(file, page, { box, edge: 480 })
        if (!root.isConnected || ticket !== zoomTicket) {
          img.close()
          return
        }
        sample.width = img.width
        sample.height = img.height
        sample.getContext('bitmaprenderer').transferFromImageBitmap(img)
        sample.style.opacity = '1'
        $('seamReadout').textContent = '距顶部 ' + Math.round(center * 100) + '%'
      } catch (e) {
        if (root.isConnected && ticket === zoomTicket) $('seamReadout').textContent = '读取失败'
      }
    }, 90)
  }
  zoom.onclick = () => {
    zoom.setAttribute('aria-pressed', zoom.getAttribute('aria-pressed') !== 'true')
    updateLoupe()
    if (!loupe.hidden) loupe.scrollIntoView({ block: 'nearest' })
  }
  $('seamLevel').oninput = updateLoupe
  $('modal').addEventListener('close', clearLoupe, { once: true })
  function source(shot) {
    const first = ref(shot.n)
    if (shot.gutter) return { ...first, file: gutterFile(first.file, shot.gutter) }
    if (!shot.m) return first
    const second = ref(shot.m)
    return { file: spreadFile(first, second, shot), page: 1, parts: [first, second] }
  }
  function shots() {
    return pairPages(parsePages(range.value, count), paired, reverse, settings)
  }
  function updateLabels() {
    root.classList.toggle('paired', paired)
    $('singleMode').setAttribute('aria-pressed', !paired)
    $('spreadMode').setAttribute('aria-pressed', paired)
    $('joinBox').hidden = $('takeBand').hidden = !paired
    $('rangeLabel').textContent = paired ? '配对页码' : '加入页码'
    $('onlyPage').textContent = paired ? '当前双页' : '当前页'
    $('wholeMode').textContent = paired ? '按双页剪入' : '按整页剪入'
    $('panelHelp').textContent = paired
      ? '点画格选中，拖角微调，拖序号移动。可跨中缝拖框补格。'
      : '点画格选中，拖角微调，拖序号移动。拖框补格，可翻页继续。'
    $('rangeHelp').textContent = paired
      ? (reverse ? '每两页一组，先右后左。' : '每两页一组，先左后右。') + '奇数末页单独保留。'
      : help
    $('pairInfo').textContent = current.m ? '左 P' + current.n + '　右 P' + current.m : ''
    $('paperPrev').title = paired ? '上一组' : '上一页'
    $('paperNext').title = paired ? '下一组' : '下一页'
  }
  const index = () => (current.m && reverse ? current.m : current.n)
  function at(n) {
    const from = clamp(Math.round(n) || 1, 1, count)
    if (!paired) return { n: from }
    const first = Math.min(from, count - 1)
    return pairPages([first, first + 1], true, reverse, settings)[0]
  }
  const ids = (shot) => (!shot.m ? [shot.n] : reverse ? [shot.m, shot.n] : [shot.n, shot.m])
  function show(shot) {
    serial++
    current = shot.m
      ? { n: shot.n, m: shot.m, ...alignment(shot) }
      : { n: shot.n, turn: shot.turn, ...(shot.gutter ? { gutter: shot.gutter } : {}) }
    if (shot.section) Object.assign(current, { section: shot.section, startPage: shot.startPage })
    if (shot.m) {
      paired = true
      settings.set(shot.n + ':' + shot.m, alignment(shot))
    }
    updateLabels()
    const n = index()
    $('takeBand').disabled = $('autoJoin').disabled = true
    $('joinBox').hidden = $('takeBand').hidden = !shot.m
    if (paired && !shot.m) $('pairInfo').textContent = '末页单独保留'
    clearLoupe()
    $('paperNumber').value = n
    $('paperPrev').disabled = !neighbor(-1)
    $('paperNext').disabled = !neighbor(1)
    if (edit) {
      for (const [id, n] of [
        ['pageL', shot.n],
        ['pageR', shot.m]
      ]) {
        $(id).type = 'text'
        $(id).value = ref(n).file === ref(3 - n).file ? 'P' + ref(n).page : ref(n).file.name
      }
    } else {
      $('pageL').value = shot.n
      $('pageR').value = shot.m || ''
    }
    if (shot.m) {
      $('trimL').value = shot.left
      $('trimR').value = shot.right
      $('shiftR').value = shot.shift
      $('matchHeight').checked = shot.match
      hint()
    }
    for (const el of [$('flipPair'), $('fineJoin')]) el.disabled = !shot.m
    $('joinDetail').hidden = !shot.m || $('fineJoin').getAttribute('aria-expanded') !== 'true'
    panels.show()
  }
  function refreshControls() {
    const size = dimensions
    show(current)
    if (size) ready(size)
  }
  function ready(size) {
    if (!current.m) return
    $('takeBand').disabled = $('autoJoin').disabled = false
    const unit = size.vector ? 'pt' : 'px'
    hint(
      '内裁 ' +
        current.left +
        ' / ' +
        current.right +
        ' ' +
        unit +
        '　右页位移 ' +
        (current.shift > 0 ? '+' : '') +
        current.shift +
        ' ' +
        unit
    )
    $('pageL').title = ref(current.n).file.name
    $('pageR').title = ref(current.m).file.name
    dimensions = size
    updateLoupe()
  }
  // Follow the actual range, including descending and nonconsecutive groups.
  // Otherwise let the user step around the volume, two scans at a time.
  function selection() {
    try {
      return shots()
    } catch {
      return []
    }
  }
  function neighbor(step) {
    if (paired && !panels.cuts) {
      const list = selection()
      if (list.length > 1) {
        const i = list.findIndex((s) => s.n === current.n && s.m === current.m)
        if (i >= 0) return list[i + step]
      }
    }
    const from = index()
    const n = step > 0 ? from + (paired ? 2 : 1) : Math.max(1, from - (paired ? 2 : 1))
    if (n > count || n === from || (paired && current.m && step > 0 && n === count)) return
    return at(n)
  }
  function move(next) {
    if (!next) return
    if (selection().length <= 1) range.value = ids(next).join(',')
    draw(next)
  }
  function switchMode(on) {
    if (on === paired) return
    paired = on
    let next
    if (!panels.cuts) next = selection()[0]
    if (on && !next?.m) {
      next = at(current.n)
      range.value = ids(next).join(',')
    }
    draw(next || at(current.n))
  }
  function redraw(options) {
    const shot = { ...current, ...options }
    panels.realign(shot, current)
    draw(shot)
  }
  function manual() {
    const n = +$('pageL').value,
      m = +$('pageR').value
    if (![n, m].every((v) => Number.isInteger(v) && v >= 1 && v <= count) || n === m) {
      $('pageL').value = current.n
      $('pageR').value = current.m
      hint('请选择两个不同的页码，范围 1–' + count + '。')
      return
    }
    if (n === current.n && m === current.m) return
    const shot = { n, m, ...(settings.get(n + ':' + m) || flatJoin) }
    range.value = ids(shot).join(',')
    draw(shot)
  }
  $('spreadMode').disabled = count < 2
  if (count < 2) $('spreadMode').title = '请选择两张图片或多页书籍'
  $('singleMode').onclick = () => switchMode(false)
  $('spreadMode').onclick = () => switchMode(true)
  $('paperNumber').max = count
  $('paperPrev').onclick = () => move(neighbor(-1))
  $('paperNext').onclick = () => move(neighbor(1))
  $('paperNumber').onchange = (e) => move(at(+e.target.value))
  $('wholeMode').addEventListener('click', () => {
    if (selection().length <= 1) range.value = ids(current).join(',')
    refreshControls()
  })
  $('onlyPage').onclick = () => {
    if (!current.m) paired = false
    range.value = ids(current).join(',')
    refreshControls()
  }
  $('everyPage').onclick = () => {
    range.value = '1-' + count
    if (paired) draw(at(1))
    else preview()
  }
  range.onchange = () => {
    const config = preview()
    if (!config) return
    if (sheetKey(current) !== sheetKey(config.shots[0])) draw(config.shots[0])
    else refreshControls()
  }
  for (const id of ['pageL', 'pageR']) {
    $(id).max = count
    $(id).onchange = manual
  }
  for (const id of ['paperNumber', 'pageL', 'pageR', 'trimL', 'trimR', 'shiftR'])
    $(id).onkeydown = (e) => {
      if (e.key === 'Enter') e.target.blur()
    }
  $('flipPair').onclick = () => {
    reverse = !reverse
    const { m: n, n: m } = current
    redraw({ n, m, ...(settings.get(n + ':' + m) || flatJoin) })
  }
  $('fineJoin').onclick = (e) => {
    const open = $('joinDetail').hidden
    $('joinDetail').hidden = !open
    e.currentTarget.setAttribute('aria-expanded', open)
    if (edit || !open) $('seamZoom').setAttribute('aria-pressed', open)
    updateLoupe()
  }
  for (const id of ['trimL', 'trimR', 'shiftR', 'matchHeight'])
    $(id).onchange = () => {
      const number = (id) => clamp(Math.round(+$(id).value) || 0, +$(id).min, +$(id).max)
      redraw({
        left: number('trimL'),
        right: number('trimR'),
        shift: number('shiftR'),
        match: $('matchHeight').checked
      })
    }
  $('flatJoin').onclick = () => redraw(flatJoin)
  $('autoJoin').onclick = async () => {
    const ticket = serial
    const active = () => root.isConnected && ticket === serial
    $('autoJoin').disabled = $('autoPanels').disabled = true
    hint('正在检查两侧白边…')
    try {
      const left = await edgeSample(ref(current.n), true)
      if (!active()) return
      const right = await edgeSample(ref(current.m))
      if (!active()) return
      const [a, b] = insideEdges(left, right)
      if (!a && !b) return hint('没有找到连续白边。可用「微调」按像素裁边。')
      redraw({ left: Math.round(a * left.unit), right: Math.round(b * right.unit) })
    } catch (e) {
      if (active()) hint(e.message)
    } finally {
      if (active()) {
        $('autoJoin').disabled = false
        $('autoPanels').disabled = panels.scanning
      }
    }
  }
  $('takeBand').onclick = () => {
    const box = topBand(pixels(proof))
    if (!box) {
      $('panelMode').click()
      return hint('未找到贯通的白色分隔线，请在图上拖框。')
    }
    panels.band(box)
    hint('已加入顶部横格。拖动边角可修正取景。')
  }
  return {
    source,
    show,
    ready,
    shots,
    recall(shot) {
      paired = !!shot.m
      if (selection().length <= 1) range.value = ids(shot).join(',')
      draw(shot)
    },
    setDirection(rtl) {
      reverse = rtl
    },
    get paired() {
      return paired
    },
    get current() {
      return current
    },
    start(shot) {
      if (edit) {
        root.classList.add('editingJoin')
        $('pageL').disabled = $('pageR').disabled = true
        draw({ n: 1, m: 2, ...alignment(edit.join) })
        $('fineJoin').click()
        return
      }
      if (shot) {
        paired = !!shot.m
        draw(shot)
      } else {
        paired = initial && count > 1
        let next
        try {
          next = shots()[0]
        } catch {}
        if (!next || (paired && !next.m)) {
          next = at(next?.n || 1)
          range.value = ids(next).join(',')
        }
        draw(next)
      }
    }
  }
}
