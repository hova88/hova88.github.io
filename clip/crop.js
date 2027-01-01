import { storyboard } from './storyboard.js'
import { clamp } from './time.js'
import { readingTurn, turnedCrop } from './volume.js'
import { fullPage, rasterPage, pageSize, uprightBitmap } from './page-source.js'
const $ = (id) => document.getElementById(id)
export async function cropDialog({ c, file, dialog, apply, ratio, board }) {
  dialog(
    '框选分镜',
    '<div id="cropDialog"><div class="cropBoard"><div id="cropArea" hidden><canvas id="cropPage"></canvas><div id="cropRegion"><i data-dir="nw"></i><i data-dir="ne"></i><i data-dir="sw"></i><i data-dir="se"></i></div></div><span id="cropWait">读取原页…</span></div>' +
      '<div class="sheetOptions"><details id="story" hidden></details><b>取景范围</b><p>在页上拖框，拖动选区平移，四角改变大小。双击选区可重新框选。</p><div class="choices" id="cropRatios"><button id="ratioFree" aria-pressed="true">自由</button><button id="ratioProject" aria-pressed="false">按合成画幅</button></div><div id="cropFields"></div><button id="cropReset">恢复整页</button><div class="report" id="cropInfo" role="status"></div><button class="primary" id="cropApply" disabled>应用到当前镜头</button><button id="cropDetail" disabled>另建局部特写 · G1</button><small id="detailHint">原镜头不变，裁出的细节叠加在独立图片轨上，可以单独运镜。</small></div></div>'
  )
  const area = $('cropArea'),
    region = $('cropRegion'),
    canvas = $('cropPage'),
    fields = []
  $('cropDetail').hidden = $('detailHint').hidden = c.track === 'G1'
  const turn = readingTurn(c)
  let raw, bitmap
  try {
    raw = await pageSize(file, c.page)
    bitmap = uprightBitmap(await rasterPage(file, c.page, { edge: 2048 }), turn)
    if (turn % 180) raw = { ...raw, width: raw.height, height: raw.width }
  } catch (e) {
    if (area.isConnected) $('cropWait').textContent = e.message
    return
  }
  if (!area.isConnected) {
    bitmap.close()
    return
  }
  canvas.width = bitmap.width
  canvas.height = bitmap.height
  canvas.getContext('bitmaprenderer').transferFromImageBitmap(bitmap)
  $('cropWait').hidden = true
  area.hidden = false
  const ar = raw.width / raw.height
  area.style.setProperty('--pageRatio', ar)
  let box = [...(turnedCrop(c.crop, turn) || fullPage)],
    lock = 0,
    drag
  function paint() {
    const [x, y, w, h] = box
    for (const [i, v] of box.entries()) fields[i].value = +(v * 100).toFixed(3)
    Object.assign(region.style, {
      left: x * 100 + '%',
      top: y * 100 + '%',
      width: w * 100 + '%',
      height: h * 100 + '%'
    })
    region.classList.toggle('full', w === 1 && h === 1)
    const hint = raw.vector
      ? '按输出尺寸重绘 PDF'
      : '选区约 ' + Math.round(raw.width * w) + ' × ' + Math.round(raw.height * h) + ' px'
    $('cropInfo').textContent =
      hint + '\n占原页宽 ' + (w * 100).toFixed(1) + '% · 高 ' + (h * 100).toFixed(1) + '%'
  }
  function constrain(x, y, w, h) {
    if (lock) {
      w = Math.min(w, h * lock, 1, lock)
      w = Math.max(w, Math.max(0.001, 0.001 * lock))
      h = w / lock
    }
    w = clamp(w, 0.001, 1)
    h = clamp(h, 0.001, 1)
    return [clamp(x, 0, 1 - w), clamp(y, 0, 1 - h), w, h]
  }
  function ratioMode(on) {
    lock = on ? ratio / ar : 0
    $('ratioFree').setAttribute('aria-pressed', !on)
    $('ratioProject').setAttribute('aria-pressed', on)
    if (on) {
      const [x, y, w, h] = box
      const [, , nw, nh] = constrain(...box)
      box = constrain(x + (w - nw) / 2, y + (h - nh) / 2, nw, nh)
    }
    paint()
  }
  $('ratioFree').onclick = () => ratioMode(false)
  $('ratioProject').onclick = () => ratioMode(true)
  const labels = ['左侧', '顶部', '宽度', '高度']
  labels.forEach((name, i) => {
    const row = document.createElement('label'),
      input = document.createElement('input')
    Object.assign(input, { type: 'number', min: i < 2 ? 0 : 0.1, max: 100, step: 0.1 })
    input.setAttribute('aria-label', name + '百分比')
    input.onchange = () => {
      if (input.value === '') return paint()
      const v = +input.value / 100
      const next = [...box]
      next[i] = v
      if (i === 2 && lock) next[3] = v / lock
      if (i === 3 && lock) next[2] = v * lock
      box = constrain(...next)
      paint()
    }
    input.onkeydown = (e) => {
      if (e.key === 'Enter') input.blur()
    }
    fields.push(input)
    row.append(name, input, '%')
    $('cropFields').append(row)
  })
  $('cropReset').onclick = () => {
    box = [...fullPage]
    ratioMode(false)
  }
  region.ondblclick = $('cropReset').onclick
  function pos(e) {
    const r = area.getBoundingClientRect()
    return [clamp((e.clientX - r.left) / r.width, 0, 1), clamp((e.clientY - r.top) / r.height, 0, 1)]
  }
  area.onpointerdown = (e) => {
    if (e.button !== 0) return
    e.preventDefault()
    const [x, y] = pos(e)
    const d = e.target.dataset.dir
    const move = e.target === region && !region.classList.contains('full')
    drag = { move, box, x, y }
    if (d) {
      drag.x = box[0] + (d.includes('w') ? box[2] : 0)
      drag.y = box[1] + (d.includes('n') ? box[3] : 0)
    }
    area.setPointerCapture(e.pointerId)
  }
  area.onpointermove = (e) => {
    if (!drag || !area.hasPointerCapture(e.pointerId)) return
    const [x, y] = pos(e)
    if (drag.move) {
      const [a, b, w, h] = drag.box
      box = constrain(a + x - drag.x, b + y - drag.y, w, h)
    } else {
      const dx = x - drag.x,
        dy = y - drag.y
      const [, , w, h] = constrain(0, 0, Math.abs(dx), Math.abs(dy))
      box = constrain(drag.x - (dx < 0 ? w : 0), drag.y - (dy < 0 ? h : 0), w, h)
    }
    paint()
  }
  area.onlostpointercapture = () => {
    if (drag && (box[2] < 0.01 || box[3] < 0.01)) {
      box = drag.box
      paint()
    }
    drag = null
  }
  for (const id of ['cropApply', 'cropDetail']) {
    const el = $(id)
    el.disabled = false
    el.onclick = () => {
      const message = apply(turnedCrop(box, -turn), id === 'cropDetail')
      if (message) {
        $('cropInfo').textContent = message
        $('cropInfo').classList.add('error')
      } else $('modal').close()
    }
  }
  if (board) storyboard({c, canvas, turn, board, ratio, read: () => [...box], select(r) {
    box = r
    ratioMode(false)
  }})
  paint()
}
