// A native select gives a keyboard user the same spatial ablation as
// tapping either 3 × 3 layer. Keep a real orbit or pinch separate from a tap.
export function cellPicker(canvas, listener) {
  const select = document.createElement('select')
  select.id = 'omit'
  select.setAttribute('aria-label', '移去一个位置，同时关闭两路的该格输入')
  const experiment = document.querySelector('.experiment')
  experiment.append(select)
  select.hidden = true
  select.addEventListener('change', () => listener(Number(select.value)))
  tap(canvas, select, (x, y) => listener(null, x, y))
  return function show(data, index, showText = true) {
    select.hidden = !data
    if (!data) return
    if (!showText && select.length && select.value === String(index)) return
    if (!select.length) {
      select.add(new Option('移去一格', '-1'))
      data.cells.forEach((name, i) => select.add(new Option('移去' + name, String(i))))
    }
    select.options[0].text = index === -1 ? '移去一格' : '全部保留'
    select.value = String(index)
    if (showText) document.querySelector('#intro').textContent = data.description
  }
}

function tap(canvas, select, listener) {
  let down = null
  canvas.addEventListener(
    'pointerdown',
    (e) => {
      down =
        !select.hidden && e.isPrimary && e.button === 0
          ? { x: e.clientX, y: e.clientY, id: e.pointerId }
          : null
    },
    true
  )
  canvas.addEventListener(
    'pointermove',
    (e) => {
      if (down && Math.hypot(e.clientX - down.x, e.clientY - down.y) > 6) down = null
    },
    true
  )
  canvas.addEventListener(
    'pointercancel',
    () => {
      down = null
    },
    true
  )
  canvas.addEventListener(
    'pointerup',
    (e) => {
      const hit = down
      down = null
      if (!select.hidden && hit?.id === e.pointerId && Math.hypot(e.clientX - hit.x, e.clientY - hit.y) <= 6)
        listener(e.clientX, e.clientY)
    },
    true
  )
}
// The same future point stays selected across the two diffusion views.
// EMMA switches between the independent road graph and trajectory lists.
export function waypointControls(stage, listener, toggle) {
  let obstacle
  if (toggle) {
    obstacle = document.createElement('button')
    obstacle.id = 'barrier'
    obstacle.type = 'button'
    obstacle.hidden = true
    obstacle.addEventListener('click', toggle)
    document.querySelector('.experiment').append(obstacle)
  }
  const select = document.createElement('select')
  select.id = 'waypoint'

  document.querySelector('.experiment').append(select)
  select.hidden = true
  select.addEventListener('change', () => listener(+select.value))
  tap(stage.canvas, select, (x, y) => {
    const nodes = stage.model?.probe?.nodes
    if (!nodes) return
    const rect = stage.canvas.getBoundingClientRect()
    let best = 18,
      chosen
    for (const { object, index } of nodes) {
      const q = object.getWorldPosition(object.position.clone()).project(stage.camera)
      if (q.z > 1 || q.z < -1) continue
      const distance = Math.hypot(
        x - rect.left - ((q.x + 1) * rect.width) / 2,
        y - rect.top - ((1 - q.y) * rect.height) / 2
      )
      if (distance < best) {
        best = distance
        chosen = index
      }
    }
    if (chosen != null) listener(chosen)
  })
  return (model) => {
    if (obstacle) obstacle.hidden = !model?.barrier
    if (obstacle && !obstacle.hidden) {
      const label = model.barrier.blocked ? '撤走路障' : '放回路障'
      if (obstacle.textContent !== label) obstacle.textContent = label
    }
    select.hidden = !model?.probe
    if (select.hidden) return
    const { target, count = 16, description = '追踪哪一个未来路点', choices } = model.probe
    if (select.length !== count || select.getAttribute('aria-label') !== description) {
      select.setAttribute('aria-label', description)
      select.replaceChildren(
        ...Array.from({ length: count }, (_, i) =>
          choices ? new Option(choices[i], String(i)) : new Option('第 ' + (i + 1) + ' 点', String(i + 1))
        )
      )
    }
    if (select.value !== String(target)) select.value = String(target)
  }
}
