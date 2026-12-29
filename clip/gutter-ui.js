import {
  gutterKey,
  gutterSize,
  gutterPieces,
  sampleGutter,
  turnGutter,
  remapCrop,
  validGutter
} from './gutter.js'
import { readingTurn } from './volume.js'
import { pageSize, rasterPage, uprightBitmap } from './page-source.js'
import { validCamera, turnToFit } from './motion.js'
const $ = (id) => document.getElementById(id)
const clamp = (n, a, b) => Math.min(b, Math.max(a, n))

// Until every target has passed validation keep the live project alone.
export function gutterPlan(shots, next, size, dimensions) {
  if (next !== undefined && !validGutter(next)) throw Error('合缝范围无效。')
  return shots
    .filter((c) => gutterKey(c.gutter) !== gutterKey(next))
    .map((c) => {
      const copy = structuredClone(c)
      const turn = readingTurn(c)
      if (turn) turnToFit(copy, -turn, dimensions, gutterSize(size, c.gutter))
      if (copy.crop) copy.crop = remapCrop(copy.crop, c.gutter, next)
      if (next) copy.gutter = { ...next }
      else delete copy.gutter
      if (turn) turnToFit(copy, turn, dimensions, gutterSize(size, next))
      if (!validCamera(copy)) throw Error('合缝后选区过小。请调整边界或只应用当前镜头。')
      return { c, copy }
    })
}

export async function gutterDialog({ c, file, related, dimensions, dialog, commit }) {
  dialog(
    '页内合缝 · P' + c.page,
    '<div id="gutterDialog"><div class="gutterBoard"><canvas id="gutterPaper" aria-label="原页与合缝范围"></canvas><div class="gutterView"><button id="gutterBefore" aria-pressed="false">原页</button><button id="gutterResult" aria-pressed="false">合缝全图</button><button id="gutterDrag" title="也可按住 Shift 在放大区拖动" aria-pressed="false">拖动对齐</button><span id="gutterHint"></span></div><canvas id="gutterZoom" tabindex="0" aria-label="接缝放大预览。方向键微调对齐，按住 Shift 每次移动 5 格。"></canvas></div>' +
      '<div class="sheetOptions"><b>移除页内白缝</b><small>用于已经合在一张图中的跨页。请确认中间没有分格线、人物或文字。</small>' +
      '<fieldset id="gutterFields" disabled><div id="gutterAxis" class="choices"><button id="gutterV">竖缝</button><button id="gutterH">横缝</button></div>' +
      '<div class="gutterValues"><label><span id="gutterFromName">左边界</span><input type="number" id="gutterFrom" step="1"></label><label><span id="gutterToName">右边界</span><input type="number" id="gutterTo" step="1"></label></div>' +
      '<div class="choices"><button id="gutterMinus" title="向前移动一格">−1</button><button id="gutterAuto">识别白缝</button><button id="gutterPlus" title="向后移动一格">+1</button></div>' +
      '<label class="gutterAdjust"><span id="gutterAdjustName">右半向下</span><input type="number" id="gutterShift" step="1" value="0"><button type="button" id="gutterZero">归零</button></label>' +
      '<label class="gutterDepth">检查位置<input type="range" min="0" max="1000" id="gutterLocation" value="500"></label><label class="check" id="gutterScope"><input type="checkbox" id="gutterAll"> <span id="gutterCount"></span></label></fieldset>' +
      '<div class="report" id="gutterStatus" role="status">正在读取原页…</div><button id="gutterApply" disabled class="primary">应用合缝</button><button id="gutterReset" hidden>恢复原页</button><small>仅更新所选镜头。可撤销，原文件保持不变。</small></div></div>'
  )
  const root = $('gutterDialog'),
    modal = $('modal'),
    view = $('gutterPaper'),
    zoom = $('gutterZoom'),
    pos = $('gutterLocation')
  const shift = $('gutterShift'),
    from = $('gutterFrom'),
    to = $('gutterTo'),
    status = $('gutterStatus'),
    apply = $('gutterApply'),
    reset = $('gutterReset')
  const fields = $('gutterFields'),
    turn = readingTurn(c),
    old = turnGutter(c.gutter, turn)
  const all = $('gutterAll'),
    before = $('gutterBefore'),
    result = $('gutterResult'),
    adjust = $('gutterDrag')
  const alive = () => root.isConnected && modal.open
  let raw, bitmap
  try {
    raw = await pageSize(file, c.page)
    bitmap = uprightBitmap(await rasterPage(file, c.page, { edge: 3072, limit: 8200000 }), turn)
  } catch (err) {
    if (alive()) status.textContent = err.message
    return
  }
  if (!alive()) {
    bitmap.close()
    return
  }
  modal.addEventListener('close', () => bitmap.close(), { once: true })
  const { width: w, height: h } = bitmap
  const ww = Math.round(turn % 180 ? raw.height : raw.width),
    hh = Math.round(turn % 180 ? raw.width : raw.height)
  let axis = old?.axis || 'x',
    original = false,
    combined = false,
    aligning = false,
    activeHint = ''
  const vertical = () => axis === 'x',
    full = () => (vertical() ? ww : hh)
  const target = () => (all.checked ? related : [c])
  const limit = () => Math.max(1, Math.floor(full() * 0.16))
  const limits = () => [Math.ceil(full() * 0.1), Math.floor(full() * 0.9)]
  const cross = () => (vertical() ? hh : ww)
  const number = () => ({
    axis,
    from: from.valueAsNumber / full(),
    to: to.valueAsNumber / full(),
    ...(+shift.value ? { shift: +shift.value / cross() } : {})
  })
  const current = () => {
    const g = number()
    return validGutter(g) && [from, to, shift].every((i) => Number.isSafeInteger(i.valueAsNumber)) ? g : null
  }
  const light = '#c1afff',
    shade = '#18181b'
  const W = 844,
    H = 256,
    k = Math.min(2, Math.max(1.15, (1.25 * W) / w))
  function render() {
    const g = current(),
      v = vertical()
    const a = g ? Math.round(g.from * (v ? w : h)) : 0,
      b = g ? Math.round(g.to * (v ? w : h)) : 0
    const ctx = view.getContext('2d'),
      z = zoom.getContext('2d')
    if (view.width !== w || view.height !== h) {
      view.width = w
      view.height = h
    }
    const joined = combined && g && !original
    if (joined) {
      const next = gutterSize(bitmap, g)
      ctx.fillStyle = '#0e0e11'
      ctx.fillRect(0, 0, w, h)
      const x = Math.floor((w - next.width) / 2),
        y = Math.floor((h - next.height) / 2)
      for (const part of gutterPieces(g, [0, 0, 1, 1], next.width, next.height)) {
        const [left, top, sw, sh] = part.box
        ctx.drawImage(bitmap, left * w, top * h, sw * w, sh * h, x + part.x, y + part.y, part.w, part.h)
      }
    } else ctx.drawImage(bitmap, 0, 0)
    const p = +pos.value / 1000
    pos.style.setProperty('--pct', p * 100 + '%')
    if (g && !original && !joined) {
      ctx.fillStyle = '#a180ff69'
      ctx.fillRect(v ? a : 0, v ? 0 : a, v ? b - a : w, v ? h : b - a)
      ctx.fillStyle = light
      for (const edge of [a, b])
        ctx.fillRect(v ? edge : 0, v ? 0 : edge, v ? Math.max(1, w / 720) : w, v ? h : Math.max(1, h / 720))
      ctx.strokeStyle = light
      ctx.lineWidth = Math.max(2, w / 460)
      ctx.strokeRect(
        v ? a - w * 0.075 : w * p - w * 0.105,
        v ? h * p - h * 0.065 : a - h * 0.12,
        v ? w * 0.15 + b - a : w * 0.21,
        v ? h * 0.13 : h * 0.24 + b - a
      )
    }
    if (zoom.width !== W || zoom.height !== H) {
      zoom.width = W
      zoom.height = H
    }
    z.fillStyle = shade
    z.fillRect(0, 0, W, H)
    const offset = v ? h * p : w * p
    z.imageSmoothingEnabled = false
    const line = g ? (a + b) / 2 : (v ? w : h) * 0.5
    if (original || !g) {
      z.drawImage(bitmap, W / 2 - k * (v ? line : offset), H / 2 - k * (v ? offset : line), k * w, k * h)
    } else {
      for (const edge of [a, b]) {
        z.save()
        z.beginPath()
        z.rect(v && edge === b ? W / 2 : 0, !v && edge === b ? H / 2 : 0, v ? W / 2 : W, v ? H : H / 2)
        z.clip()
        const here = offset + (edge === a ? 1 : -1) * (g.shift || 0) * (v ? h : w) * 0.5
        z.drawImage(bitmap, W / 2 - k * (v ? edge : here), H / 2 - k * (v ? here : edge), k * w, k * h)
        z.restore()
      }
      z.fillStyle = light
      if (v) {
        z.fillRect(W / 2 - 1, 0, 2, 14)
        z.fillRect(W / 2 - 1, H - 14, 2, 14)
      } else {
        z.fillRect(0, H / 2 - 1, 14, 2)
        z.fillRect(W - 14, H / 2 - 1, 14, 2)
      }
    }
    const list = target(),
      suffix = list.length + ' 镜'
    reset.hidden = !list.some((s) => s.gutter)
    apply.textContent = '应用合缝 · ' + suffix
    reset.textContent = '取消合缝 · ' + list.filter((s) => s.gutter).length + ' 镜'
    apply.disabled = !g
    status.classList.toggle('error', !g)
    status.textContent = g
      ? activeHint +
        '移除 ' +
        (to.valueAsNumber - from.valueAsNumber) +
        (raw.vector ? ' 点' : ' px') +
        '　' +
        (ww - (v ? to.valueAsNumber - from.valueAsNumber : Math.abs(+shift.value))) +
        ' × ' +
        (hh - (v ? Math.abs(+shift.value) : to.valueAsNumber - from.valueAsNumber))
      : !Number.isSafeInteger(shift.valueAsNumber) || Math.abs(+shift.value) > +shift.max
        ? '错位量须为 ' + shift.min + ' 至 ' + shift.max + ' 的整数。'
        : '两条边界须在 ' + from.min + ' 至 ' + from.max + ' 之间，宽度 1 至 ' + limit() + '。'
    before.setAttribute('aria-pressed', String(original))
    result.disabled = adjust.disabled = !g
    result.setAttribute('aria-pressed', String(!!joined))
    adjust.setAttribute('aria-pressed', String(aligning))
    zoom.style.cursor = aligning ? (v ? 'ns-resize' : 'ew-resize') : ''
    $('gutterHint').textContent = aligning
      ? v
        ? '上下拖动对齐右半 · ↑ ↓ 微调'
        : '左右拖动对齐下半 · ← → 微调'
      : joined
        ? '点全图查看接缝'
        : '点原图定位 · 拖放大区查看'
  }
  function changeAxis(next, g) {
    axis = next
    const v = vertical()
    $('gutterV').setAttribute('aria-pressed', String(v))
    $('gutterH').setAttribute('aria-pressed', String(!v))
    $('gutterFromName').textContent = v ? '左边界' : '上边界'
    $('gutterToName').textContent = v ? '右边界' : '下边界'
    $('gutterAdjustName').textContent = v ? '右半下移 ±' : '下半右移 ±'
    shift.min = -Math.floor(cross() * 0.1)
    shift.max = Math.floor(cross() * 0.1)
    shift.value = Math.round((g?.shift || 0) * cross())
    const [min, max] = limits()
    for (const i of [from, to]) {
      i.min = min
      i.max = max
    }
    const candidate = g || sampleGutter(bitmap, axis)
    activeHint = g ? '' : candidate ? '已识别 · ' : '未识别，先手动定位 · '
    from.value = candidate ? Math.round(candidate.from * full()) : Math.round(0.495 * full())
    to.value = candidate
      ? Math.max(+from.value + 1, Math.round(candidate.to * full()))
      : Math.max(+from.value + 1, Math.round(0.505 * full()))
    original = false
    render()
  }
  function move(delta) {
    const [min, max] = limits()
    if (!current()) return
    const n = clamp(delta, min - +from.value, max - +to.value)
    from.value = +from.value + n
    to.value = +to.value + n
    activeHint = ''
    original = false
    render()
  }
  view.onclick = (e) => {
    const r = view.getBoundingClientRect(),
      x = (e.clientX - r.left) / r.width,
      y = (e.clientY - r.top) / r.height
    pos.value = 1000 * (vertical() ? y : x)
    if (combined && !original) return render()
    move(Math.round((vertical() ? x : y) * full() - (+from.value + +to.value) / 2))
  }
  let drag
  function align(delta) {
    shift.value = clamp(Math.round(delta), +shift.min, +shift.max)
    original = false
    activeHint = ''
    render()
  }
  zoom.onkeydown = (e) => {
    const delta = vertical() ? { ArrowUp: -1, ArrowDown: 1 }[e.key] : { ArrowLeft: -1, ArrowRight: 1 }[e.key]
    if (!delta || !current()) return
    e.preventDefault()
    e.stopPropagation()
    align(+shift.value + delta * (e.shiftKey ? 5 : 1))
  }
  zoom.onpointerdown = (e) => {
    if (!e.isPrimary || e.button !== 0) return
    zoom.focus({ preventScroll: true })
    zoom.setPointerCapture(e.pointerId)
    drag = {
      v: +pos.value,
      shift: +shift.value,
      x: e.clientX,
      y: e.clientY,
      adjust: (aligning || e.shiftKey) && current(),
      id: e.pointerId
    }
  }
  zoom.onpointermove = (e) => {
    if (!drag || drag.id !== e.pointerId) return
    const r = zoom.getBoundingClientRect()
    const distance = vertical() ? ((e.clientY - drag.y) * H) / r.height : ((e.clientX - drag.x) * W) / r.width
    const delta = distance / k / (vertical() ? h : w)
    if (drag.adjust) align(drag.shift + cross() * delta)
    else {
      pos.value = drag.v - 1000 * delta
      render()
    }
  }
  zoom.onlostpointercapture = () => (drag = null)
  before.onclick = () => {
    original = !original
    render()
  }
  result.onclick = () => {
    combined = !combined || original
    original = false
    render()
  }
  adjust.onclick = () => {
    original = false
    aligning = !aligning
    render()
    if (aligning) zoom.focus({ preventScroll: true })
  }
  $('gutterV').onclick = () => changeAxis('x')
  $('gutterH').onclick = () => changeAxis('y')
  $('gutterMinus').onclick = () => move(-1)
  $('gutterPlus').onclick = () => move(1)
  $('gutterAuto').onclick = () => changeAxis(axis)
  $('gutterCount').textContent = '同时调整本页的全部 ' + related.length + ' 镜'
  $('gutterScope').hidden = related.length < 2
  pos.oninput = all.onchange = render
  $('gutterZero').onclick = () => {
    shift.value = 0
    original = false
    render()
  }
  shift.oninput =
    to.oninput =
    from.oninput =
      () => {
        original = false
        activeHint = ''
        render()
      }
  function accept(next) {
    try {
      const plan = gutterPlan(target(), next, raw, dimensions)
      if (plan.length) commit(plan)
      modal.close()
    } catch (e) {
      status.textContent = e.message
      status.classList.add('error')
    }
  }
  apply.onclick = () => {
    if (!current()) return
    const same =
      old?.axis === axis &&
      +from.value === Math.round(old.from * full()) &&
      +to.value === Math.round(old.to * full()) &&
      +shift.value === Math.round((old.shift || 0) * cross())
    accept(same ? c.gutter : turnGutter(current(), -turn))
  }
  reset.onclick = () => accept()
  fields.disabled = false
  changeAxis(axis, old)
}
