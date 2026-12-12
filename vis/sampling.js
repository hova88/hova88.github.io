import { progressBar } from './instrument.js'

// A pair of native one-percent controls stays in sync with a position on
// the WebGL surface. Keyboard users can traverse the entire closed square.
export function coordinates(onChange) {
  const root = document.querySelector('#parameter')
  const axes = document.createElement('div')
  axes.className = 'coordinates'
  document.querySelector('#label').textContent = '采样坐标'
  const output = document.querySelector('#readout')
  output.hidden = false
  const inputs = ['u', 'v'].map((axis, i) => {
    const label = document.createElement('label')
    const input = document.createElement('input')
    Object.assign(input, { type: 'range', min: 0, max: 1, step: 0.01, id: i ? 'vertical' : 'slider' })
    input.setAttribute('aria-label', (i ? '纵向系数 ' : '横向系数 ') + axis)
    label.append(axis, input)
    axes.append(label)
    input.oninput = () => onChange(...inputs.map((item) => item.valueAsNumber))
    return input
  })
  root.replaceChildren(axes)
  return (u, v) => {
    output.textContent = '(' + u.toFixed(2) + ', ' + v.toFixed(2) + ')'
    for (const [i, el] of inputs.entries()) {
      const value = i ? v : u
      progressBar(el, value)
      el.setAttribute('aria-valuetext', value.toFixed(2))
    }
  }
}

export function probe(stage, onChange) {
  const { canvas } = stage
  let pointer = null
  const hit = (e, edge = false) => {
    if (!stage.model?.sheet) return null
    const target = stage.model.sheet
    const ray = stage.ray(e.clientX, e.clientY)
    return ray.intersectObject(target, false)[0]?.uv ?? (edge ? stage.model.closest(ray.ray) : null)
  }
  const move = ({ x, y }) => {
    stage.manual = true
    stage.transition = null
    stage.gestureFrame()
    onChange(Math.round(x * 100) / 100, Math.round(y * 100) / 100)
  }
  // Begin on the patch to sample it, or outside it for a free orbit.
  // Only claim the pointer that started this particular interaction.
  canvas.addEventListener(
    'pointerdown',
    (e) => {
      if (pointer !== null) {
        e.stopImmediatePropagation()
        return
      }
      if (!e.isPrimary || e.button !== 0) return
      const uv = hit(e)
      if (!uv) return
      e.stopImmediatePropagation()
      e.preventDefault()
      pointer = e.pointerId
      canvas.setPointerCapture(pointer)
      move(uv)
    },
    true
  )
  canvas.addEventListener(
    'pointermove',
    (e) => {
      if (pointer !== e.pointerId) return
      e.stopImmediatePropagation()
      const uv = hit(e, true)
      if (uv) move(uv)
    },
    true
  )
  for (const event of ['pointerup', 'pointercancel', 'lostpointercapture'])
    canvas.addEventListener(
      event,
      (e) => {
        if (pointer !== e.pointerId) return
        pointer = null
        e.stopImmediatePropagation()
      },
      true
    )
}
