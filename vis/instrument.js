import { controlText } from './series.js'

const $ = (selector) => document.querySelector(selector)
const el = (tag, text) => {
  const node = document.createElement(tag)
  node.textContent = text
  return node
}
export function progressBar(input, value) {
  input.value = value
  const amount = (input.value - input.min) / (input.max - input.min)
  input.style.setProperty('--p', 100 * amount + '%')
}
function renderPixels(canvas, source, large = false) {
  const ctx = canvas.getContext('2d')
  ctx.clearRect(0, 0, canvas.width, canvas.height)
  ctx.save()
  ctx.scale(canvas.width / 1600, canvas.height / 900)
  const size = large ? 4 : 9
  for (const { u, v, d } of source.returns ?? []) {
    const hue = 175 + Math.min(50, d) * 0.92
    ctx.fillStyle = 'hsla(' + hue + ',100%,67%,.78)'
    ctx.fillRect(u - size / 2, v - size / 2, size, size)
  }
  const r = large ? 14 : 31
  for (const { u, v } of source.pixels) {
    ctx.beginPath()
    ctx.arc(u, v, r, 0, 2 * Math.PI)
    for (const [x, y] of [
      [0, 1],
      [0, -1],
      [1, 0],
      [-1, 0]
    ]) {
      ctx.moveTo(u + x * r * 0.56, v + y * r * 0.56)
      ctx.lineTo(u + x * r * 1.75, v + y * r * 1.75)
    }
    ctx.lineWidth = large ? 8 : 17
    ctx.strokeStyle = '#100e0ac7'
    ctx.stroke()
    ctx.lineWidth = large ? 4 : 10
    ctx.strokeStyle = '#ff9d39'
    ctx.stroke()
    ctx.fillStyle = '#fff'
    ctx.fillRect(u - size * 0.5, v - size * 0.5, size, size)
  }
  ctx.restore()
}
export function showCamera(inset, secondary) {
  const camera = $('#camera')
  const view = $('.scope.secondary')
  camera.hidden = !inset
  view.hidden = !secondary
  if (secondary) view.children[0].textContent = secondary.label
  if (!inset) return
  camera.querySelector('img').src = inset.image
  camera.setAttribute('aria-label', inset.projection ? '放大相机图像并查看回波深度' : '放大相机图像')
  camera.querySelector('b').textContent = inset.projection ? '查看回波深度' : inset.alt
  renderPixels(camera.querySelector('canvas'), inset)
}
export function zoomCamera(source) {
  const dialog = $('#zoom')
  dialog.querySelector('img').src = source.image
  dialog.querySelector('img').alt = source.alt + ' 原图和投影'
  $('#zoom-title').textContent = source.alt + ' · 1600 × 900'
  renderPixels(dialog.querySelector('canvas'), source, true)
  const pixels = source.pixels.map(({ u, v }) => '(' + u.toFixed(1) + ', ' + v.toFixed(1) + ')').join('  ')
  const total = source.returns ? '入画回波 ' + source.returns.length + ' 个。' : ''
  dialog.querySelector('p').textContent =
    total + (pixels ? '橙色十字为投影点 (u, v)  ' + pixels + ' px' : '选中的目标没有投影到这张图中。')
  dialog.showModal()
}

export function parameter(control, onChange, available) {
  const { options, label, min, max, step } = control
  const parent = $('#parameter')
  parent.replaceChildren()
  $('#label').textContent = label
  $('#readout').hidden = Boolean(options)
  if (options || available) {
    const values = available ?? options.map((_, i) => i)
    const row = el('div', '')
    row.className = 'choices'
    row.setAttribute('role', 'group')
    row.setAttribute('aria-label', label)
    const texts = values.map((value) => controlText(control, value))
    const long = texts.some((t) => t.replace(/[^ -~]/g, 'xx').length > 7)
    const columns = values.length > 5 ? 3 : long && values.length > 3 ? 2 : values.length
    row.style.setProperty('--columns', columns)
    const buttons = values.map((value, i) => {
      const button = el('button', texts[i])
      button.type = 'button'
      button.addEventListener('click', () => onChange(value))
      row.append(button)
      return button
    })
    parent.append(row)
    return (v) => {
      $('#readout').textContent = controlText(control, v)
      buttons.forEach((b, i) => b.setAttribute('aria-pressed', String(v === values[i])))
    }
  }
  const input = document.createElement('input')
  Object.assign(input, { type: 'range', id: 'slider', min, max, step })
  input.setAttribute('aria-labelledby', 'label')
  input.addEventListener('input', () => onChange(input.valueAsNumber))
  const bound = el('div', '')
  bound.className = 'bounds'
  bound.setAttribute('aria-hidden', 'true')
  bound.append(el('span', controlText(control, min)), el('span', controlText(control, max)))
  parent.append(input, bound)
  return (v) => {
    progressBar(input, v)
    $('#readout').textContent = controlText(control, v)
    input.setAttribute('aria-valuetext', controlText(control, v))
  }
}
// The table is built only when requested. Its values come from the simulation
// that drew the current scene, including a reader's manual parameter changes.
export function calculation(trace) {
  const container = $('#trace')
  container.replaceChildren()
  container.hidden = !trace
  if (!trace) return
  const { title, head, rows, selected = -1, note } = trace
  const heading = el('h3', title)
  heading.id = 'trace-title'
  const body = el('div', '')
  body.className = 'table-area'
  const table = document.createElement('table')
  table.setAttribute('aria-labelledby', heading.id)
  const header = table.createTHead().insertRow()
  for (const name of head) {
    const th = el('th', name)
    th.scope = 'col'
    header.append(th)
  }
  const values = table.createTBody()
  rows.forEach((row, k) => {
    const tr = values.insertRow()
    if (k === selected) tr.classList.add('highlight')
    row.forEach((s, i) => {
      const cell = el(i ? 'td' : 'th', s)
      if (!i) cell.scope = 'row'
      tr.append(cell)
    })
  })
  body.append(table)
  container.append(heading, body)
  if (note) container.append(el('p', note))
}
export function readings(model) {
  $('#learn span').textContent = model.trace ? '展开推导与资料' : '了解原理与来源'
  $('#metrics').replaceChildren(
    ...model.metrics.map(([k, v]) => {
      const pair = el('div', '')
      pair.append(el('dt', k), el('dd', v))
      return pair
    })
  )
  $('#formula').textContent = model.math
  $('#legend').replaceChildren(
    ...model.legend.map(([label, color]) => {
      const item = el('span', label)
      item.style.setProperty('--c', '#' + color.toString(16).padStart(6, '0'))
      item.prepend(document.createElement('i'))
      return item
    })
  )
}
