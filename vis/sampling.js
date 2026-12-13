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
  drag(stage, (e) => {
    const model = stage.model
    if (!model?.sheet) return null
    const hit = (event) => {
      const ray = stage.ray(event.clientX, event.clientY)
      return ray.intersectObject(model.sheet, false)[0]?.uv
    }
    if (!hit(e)) return null
    return (event) => {
      if (!stage.model?.sheet) return
      const uv = hit(event) ?? model.closest(stage.ray(event.clientX, event.clientY).ray)
      if (uv) onChange(Math.round(uv.x * 100) / 100, Math.round(uv.y * 100) / 100)
    }
  })
}

// Project the cursor onto a bounded 3-D axis. The pointer need not
// start at the exact centre of the handle. Preserve its initial offset.
export function slide(stage, onChange) {
  drag(stage, (e) => {
    const dial = stage.model?.dial
    const handle = stage.model?.handle || dial
    if (!handle || handle.hidden) return null
    const { axis, at, value } = handle
    const origin = at.getWorldPosition(at.position.clone())
    const projected = origin.clone().project(stage.camera)
    const rect = stage.canvas.getBoundingClientRect()
    const dx = e.clientX - rect.left - ((projected.x + 1) * rect.width) / 2
    const dy = e.clientY - rect.top - ((1 - projected.y) * rect.height) / 2
    if (projected.z > 1 || Math.hypot(dx, dy) > (e.pointerType === 'touch' ? 32 : 23)) return null
    // A pin can fall inside the touch radius of a slide on a small
    // screen. Give the closest visible point the gesture.
    if (handle.besidePins) {
      const limit = Math.min(18, Math.hypot(dx, dy))
      for (const { object } of stage.model.probe.nodes) {
        const pin = object.getWorldPosition(origin.clone()).project(stage.camera)
        if (Math.abs(pin.z) > 1) continue
        const u = ((pin.x - projected.x) * rect.width) / 2
        const v = ((projected.y - pin.y) * rect.height) / 2
        if (Math.hypot(dx - u, dy - v) < limit) return null
      }
    }
    const slider = document.querySelector('#slider')
    const low = Number(slider.min),
      high = Number(slider.max),
      step = Number(slider.step)
    if (dial) {
      // The thumb sweeps a horizontal circle, centred above the car.
      const point = origin.clone()
      return (event) => {
        if (!stage.model?.dial) return
        const ray = stage.ray(event.clientX - dx, event.clientY - dy).ray
        if (Math.abs(ray.direction.y) < 0.02) return
        const t = (origin.y - ray.origin.y) / ray.direction.y
        if (t <= 0) return
        ray.at(t, point)
        if (Math.hypot(point.x, point.z) < 0.33) return
        const bearing = (180 * Math.atan2(point.x, -point.z)) / Math.PI
        // A tiny overshoot past 180° can become -179° in atan2. Project
        // to the nearer endpoint of the semicircle instead of wrapping.
        const mid = (low + high) / 2
        const unwrapped = bearing + 360 * Math.round((mid - bearing) / 360)
        const next = low + step * Math.round((unwrapped - low) / step)
        onChange(Math.min(high, Math.max(low, next)))
      }
    }
    const from = origin.clone().addScaledVector(axis, low - value)
    const to = origin.clone().addScaledVector(axis, high - value)
    // End-on rails have no usable displacement in screen space.
    if (from.clone().project(stage.camera).distanceTo(to.clone().project(stage.camera)) < 0.039) return null
    const p = origin.clone()
    return (event) => {
      if (!stage.model?.handle) return
      const ray = stage.ray(event.clientX - dx, event.clientY - dy).ray
      ray.distanceSqToSegment(from, to, null, p)
      const dist = p.sub(from).dot(axis) / axis.lengthSq()
      const next = low + step * Math.round(dist / step)
      onChange(+Math.min(high, Math.max(low, next)).toFixed(5))
    }
  })
}

function drag(stage, begin) {
  const { canvas } = stage
  let pointer = null,
    apply = null
  const move = (e) => {
    stage.manual = true
    stage.transition = null
    stage.gestureFrame()
    apply(e)
  }
  // Dragging anywhere outside the interactive geometry still orbits.
  // Only claim the pointer that started this particular interaction.
  canvas.addEventListener(
    'pointerdown',
    (e) => {
      if (pointer !== null) {
        e.stopImmediatePropagation()
        return
      }
      if (!e.isPrimary || e.button !== 0) return
      apply = begin(e)
      if (!apply) return
      e.stopImmediatePropagation()
      e.preventDefault()
      pointer = e.pointerId
      canvas.setPointerCapture(pointer)
      move(e)
    },
    true
  )
  canvas.addEventListener(
    'pointermove',
    (e) => {
      if (pointer !== e.pointerId) return
      e.stopImmediatePropagation()
      move(e)
    },
    true
  )
  for (const event of ['pointerup', 'pointercancel', 'lostpointercapture'])
    canvas.addEventListener(
      event,
      (e) => {
        if (pointer !== e.pointerId) return
        pointer = null
        apply = null
        e.stopImmediatePropagation()
      },
      true
    )
}
