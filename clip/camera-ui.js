import { node, button } from './ui.js'
import { cameraPresets, poseAt, writePose, pagePreset, removeKey, turnToFit } from './motion.js'
import { icon } from './icons.js'
import { pageSize, knownSize } from './page-source.js'
import { clamp } from './time.js'
export function cameraControls({
  c,
  box,
  file,
  dimensions,
  now,
  jump,
  change,
  sync,
  redraw,
  refresh,
  tc,
  group,
  stop,
  crop
}) {
  const start = c.at,
    end = c.at + c.len - 1
  const frame = () => clamp(now(), start, end)
  function edit(fn) {
    stop()
    change()
    fn()
    if (frame() !== now()) jump(frame())
    refresh()
  }
  const top = node('div', 'actions cameraRow')
  const cropPage = button(c.crop ? '修改分镜' : '框选分镜', '框选分镜或叠加局部特写', crop)
  icon(cropPage, 'crop')
  cropPage.id = 'editCrop'
  top.append(
    cropPage,
    button(c.fill ? '适应画幅' : '填满画幅', '切换适应或填满画幅', () =>
      edit(() => {
        if (raw) turnToFit(c, 0, dimensions, raw, !c.fill)
        else c.fill = !c.fill
      })
    )
  )
  const turn = button('转正 90°', '顺时针旋转 90° 并适配画幅，保留关键帧', () => {
    if (raw) edit(() => turnToFit(c, 90, dimensions, raw))
  })
  turn.id = 'turnPage'
  top.append(turn)
  const resolution = node('small', 'timingHint pageResolution')
  const [outputW, outputH] = dimensions
  let raw = knownSize(file, c.page)
  turn.disabled = !raw
  let lastFactor
  function detail(scale) {
    if (!raw) return
    const width = Math.max(1, Math.round(raw.width * (c.crop?.[2] ?? 1)))
    const height = Math.max(1, Math.round(raw.height * (c.crop?.[3] ?? 1)))
    const factor = Math.round(scale * (c.fill ? Math.max : Math.min)(outputW / width, outputH / height))
    if (lastFactor === factor) return
    lastFactor = factor
    const warn = !raw.vector && !raw.paper && factor > 100
    resolution.classList.toggle('upscaled', warn)
    resolution.textContent = raw.vector
      ? 'PDF · 导出时从原页重绘'
      : raw.paper
        ? '文字页 · 导出时重绘'
        : (c.crop ? '选区 ' : '原图 ') +
          width +
          ' × ' +
          height +
          ' px · ' +
          (warn ? '放大至 ' : '输出 ') +
          factor +
          '%'
    resolution.title = warn
      ? '当前合成中，图像按原始像素的 ' + factor + '% 显示。放大无法恢复原图中没有的细节。'
      : '输出倍率相对于原始像素。扫描件取决于原扫描清晰度。'
  }
  if (!raw)
    pageSize(file, c.page)
      .then((size) => {
        if (!resolution.isConnected) return
        raw = size
        turn.disabled = false
        detail(poseAt(c, frame()).scale)
      })
      .catch(() => {})
  box.append(top, resolution)
  const presets = node('select')
  presets.id = 'cameraPreset'
  presets.setAttribute('aria-label', '运镜预设')
  presets.append(new Option('选择预设…', ''))
  for (const [value, label] of cameraPresets)
    presets.append(new Option(value === 'still' && c.track !== 'V1' ? '定格当前位置' : label, value))
  const preset = (name) => pagePreset(c, name, frame(), dimensions, raw)
  presets.onchange = () => {
    if (presets.value) edit(() => preset(presets.value))
  }
  const presetRow = node('div', 'option')
  presetRow.append(node('span', '', '自动运镜'), presets)
  box.append(presetRow)
  group('关键帧', () => preset('still'))
  const row = node('div', 'cameraKeys')
  const points = () => (c.motion || []).map((k) => k.f + c.at).filter((n) => n >= start && n <= end)
  const prev = button('', '上一关键帧或片头', () =>
    jump(
      points()
        .reverse()
        .find((n) => n < frame()) ?? start
    )
  )
  icon(prev, 'back')
  const next = button('', '下一关键帧或片尾', () => jump(points().find((n) => n > frame()) ?? end))
  icon(next, 'next')
  const key = button('添加关键帧', '为当前帧添加或移除关键帧', () => {
    edit(() => {
      if (points().includes(frame())) removeKey(c, frame())
      else writePose(c, frame(), {}, true)
    })
  })
  key.id = 'cameraKey'
  icon(key, 'diamond')
  row.append(prev, key, next)
  box.append(row)
  const rail = node('div', 'motionRail')
  rail.setAttribute('aria-label', '本镜头运镜关键帧')
  const cursor = node('i')
  rail.append(cursor)
  const pct = (n) => (100 * (n - start)) / Math.max(1, c.len - 1) + '%'
  let last = ''
  function ticks() {
    const list = points()
    const signature = list.join(',')
    if (signature === last) return
    last = signature
    rail.replaceChildren(cursor)
    list.forEach((n) => {
      const k = button('', '跳到关键帧 ' + tc(n), () => jump(n))
      k.style.left = pct(n)
      k.dataset.frame = n
      rail.append(k)
    })
  }
  rail.onclick = (e) => {
    if (e.target.closest('button')) return
    const rect = rail.getBoundingClientRect()
    jump(clamp(start + Math.round(((e.clientX - rect.left) / rect.width) * (c.len - 1)), start, end))
  }
  const ease = node('select')
  ease.id = 'cameraEase'
  ease.setAttribute('aria-label', '关键帧插值')
  for (const [v, label] of [
    ['smooth', '缓入缓出'],
    ['linear', '匀速'],
    ['hold', '定格跳切']
  ])
    ease.append(new Option(label, v))
  ease.value = c.ease || 'smooth'
  ease.onchange = () =>
    edit(() => {
      c.ease = ease.value
    })
  const line = node('div', 'option')
  const counter = node('span', 'mono')
  line.append(counter, ease)
  box.append(rail, line)
  const readers = []
  function slider(key, label, min, max, initial, unit = '%') {
    const field = node('div', 'property cameraProp ' + key)
    const bar = node('input')
    const number = node('input', 'mono')
    Object.assign(bar, { type: 'range', min, max, step: 0.1 })
    Object.assign(number, { type: 'number', min, max, step: 0.1 })
    bar.setAttribute('aria-label', label)
    number.setAttribute('aria-label', label + '数值')
    bar.title = '双击复位 · ' + label
    const read = (pose) => {
      if (document.activeElement === number) return
      const value = +pose[key].toFixed(1)
      bar.value = number.value = value
      bar.style.setProperty('--pct', ((value - min) / (max - min)) * 100 + '%')
    }
    let moving = false
    bar.oninput = () => {
      if (!moving) {
        stop()
        if (now() !== frame()) jump(frame())
        change()
        moving = true
      }
      writePose(c, frame(), { [key]: +bar.value })
      read(poseAt(c, frame()))
      update(true)
      sync()
    }
    bar.onchange = () => {
      moving = false
      redraw()
    }
    bar.ondblclick = () => {
      bar.value = initial
      bar.oninput()
      bar.onchange()
    }
    number.onchange = () => {
      bar.value = number.value || initial
      number.value = bar.value
      bar.oninput()
      bar.onchange()
    }
    number.onkeydown = (e) => {
      if (e.key === 'Enter') number.blur()
    }
    const val = node('span', 'value')
    val.append(number, node('em', '', unit))
    field.append(node('span', '', label), bar, val)
    box.append(field)
    readers.push(read)
  }
  slider('scale', '缩放', 1, 1200, 100)
  slider('offsetX', '平移 X', -1200, 1200, 0)
  slider('offsetY', '平移 Y', -1200, 1200, 0)
  slider('x', '水平对齐', 0, 100, 50)
  slider('y', '垂直对齐', 0, 100, 50)
  slider('angle', '旋转', -180, 180, 0, '°')
  const flips = node('div', 'choices')
  for (const [key, label] of [
    ['flipX', '水平翻转'],
    ['flipY', '垂直翻转']
  ]) {
    const toggle = button(label, label, () =>
      edit(() => {
        c[key] = !c[key]
      })
    )
    toggle.setAttribute('aria-pressed', !!c[key])
    flips.append(toggle)
  }
  box.append(
    flips,
    node(
      'small',
      'timingHint',
      '拖动画面自由平移，滚轮以指针为中心缩放。添加关键帧后，在其他时刻调整会自动加点。'
    )
  )
  let currentTime, activeKeys
  function update(force = false) {
    const t = frame()
    if (!force && currentTime === t && activeKeys === c.motion) return
    currentTime = t
    activeKeys = c.motion
    const list = points(),
      has = list.includes(t)
    prev.disabled = t === start
    next.disabled = t === end
    key.setAttribute('aria-pressed', has)
    key.lastChild.textContent = has ? '移除关键帧' : '添加关键帧'
    cursor.style.left = pct(t)
    ticks()
    counter.textContent = tc(t) + ' · ' + list.length + ' 点'
    const value = poseAt(c, t)
    detail(value.scale)
    readers.forEach((read) => read(value))
  }
  update()
  return update
}
