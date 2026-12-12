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
        listener(null, e.clientX, e.clientY)
    },
    true
  )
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
