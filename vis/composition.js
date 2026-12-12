// Intended first lines, set by hand for each shot. The unbroken title is
// still read as a single heading and can reflow at larger text sizes.
const lines = {
  pointpillars: ['这辆卡车', '格子中心', '一个通道', '把每根柱', '两只框，'],
  lss: ['六张照片，', '一个像素，', '不同高度', '拿掉前视，', '把路线投到'],
  bevfusion: ['同一回波', '偏两度，', '拼接之后，', '从热图峰值'],
  bevformer: ['地图上的一格', '车动了，', '参考点落在', '地图查询'],
  occ3d: ['一个框', '蓝色、橙色和灰色', '换个方向', '错在看不见的地方，'],
  uniad: ['同一个人，', '未来可以有', '路径相交', '一次减速怎样'],
  vad: ['几段直线才能', '车还在路内，', '方向错一点，', '同一时刻，'],
  navsim: ['你踩下刹车，', '画出的弯，', '车心还在线内，', '为什么一次越界'],
  emma: ['相机拍到了路，', '小数点后', '同一道施工口，', '坐标字符串'],
  diffusiondrive: ['车在路口', '为什么不从', '一次更新，', '最顺的一条'],
  'waymo-world-model': ['要是刚才', '把卡车挪开，', '给同一场景', '相机和点云'],
  alpamayo: ['六路相机，', '看到相同的路，', '曲率如何', '六条中有一条'],
  'xpeng-vla': ['把一次接人', '目标不变，', '转一个弯，', '再走同一段路，'],
  'waymo-driver': ['车上的传感器', '横穿的车，', '雨下大时，', '里程相同，'],
  'tesla-fsd-v15': [
    '从多路视频里',
    '同一份视觉特征，',
    '路线偏好如何',
    '常去的车位',
    '车顶没有',
    '第八帧，',
    '显示晚一点，',
    '绿灯亮了，'
  ]
}
export function titleLines(target, ep, n) {
  const start = lines[ep.id]?.[n]
  const title = ep.steps[n].title
  target.textContent = title
  if (!start || !title.startsWith(start)) {
    target.style.removeProperty('--run')
    return
  }
  const suffix = document.createElement('span')
  suffix.textContent = title.slice(start.length)
  target.replaceChildren(start, suffix)
  const measure = (str) =>
    Array.from(str).reduce((em, letter) => em + (/[a-z0-9 ]/i.test(letter) ? 0.6 : 1), 0)
  target.style.setProperty('--run', Math.max(7.25, measure(start) + 0.55, measure(suffix.textContent) + 0.55))
}

// The main stage shows only a single result. All values and the underlying
// calculation are available together in the notes.
const highlight = {
  'lss:1': 1,
  'lss:4': -1,
  'occ3d:0': 0,
  'bevformer:0': 1,
  'bevformer:3': 0,
  'navsim:0': 1,
  'navsim:2': 1,
  'emma:1': 1,
  'alpamayo:1': 0,
  'xpeng-vla:1': 1,
  'xpeng-vla:2': -1,
  'xpeng-vla:3': 1,
  'tesla-fsd-v15:4': 1,
  'tesla-fsd-v15:5': 0
}
export function outcome(model, ep, n) {
  const parent = document.querySelector('#outcome')
  const k = highlight[ep.id + ':' + n] ?? 2
  const values =
    ep.id === 'pointpillars' && n === 2
      ? model.metrics.slice(1)
      : k < 0
        ? model.metrics.slice(0, ep.id === 'lss' ? 3 : 2)
        : [model.metrics[k]]
  parent.replaceChildren(
    ...values.map(([name, value]) => {
      const group = document.createElement('span')
      const number = document.createElement('strong')
      number.textContent = value
      group.append(name, number)
      return group
    })
  )
  const plot = document.querySelector('#passage')
  plot.hidden = !(ep.id === 'tesla-fsd-v15' && n === 7 && model.trace)
  if (plot.hidden) return
  // Same 4.5-second scale as the crossing lines on the road. Emphasise just
  // the intersection, even when one approach is earlier than the other.
  const pct = (t) => (100 * t) / 4.5 + '%'
  const [own, other] = model.trace.rows
  const from = Math.max(+own[1], +other[1])
  const to = Math.min(+own[3], +other[3])
  if (!plot.childElementCount) buildPassage(plot, [own, other], pct, model.clock)
  for (const [i, row] of [own, other].entries()) {
    const band = plot.children[i].querySelector('span')
    band.setAttribute('aria-label', row[1] + ' – ' + row[3] + ' 秒')
    band.style.setProperty('--enter', pct(row[1]))
    band.style.setProperty('--leave', pct(row[3]))
  }
  if (!model.clock) plot.querySelector('#instant')?.remove()
  plot.style.setProperty('--from', pct(from))
  plot.style.setProperty('--to', pct(Math.max(from, to)))
}

function buildPassage(plot, rows, pct, clock) {
  for (const row of rows) {
    const line = document.createElement('div')
    line.append(row[0], document.createElement('span'))
    plot.append(line)
  }
  const scale = document.createElement('small')
  for (let i = 0; i < 5; i++) {
    const tick = document.createElement('i')
    tick.style.left = pct(i)
    tick.textContent = i === 4 ? '4 s' : String(i)
    scale.append(tick)
  }
  plot.append(scale)
  if (!clock) return
  scale.append(document.createElement('b'))
  const input = document.createElement('input')
  input.id = 'instant'
  input.type = 'range'
  input.min = '0'
  input.max = String(clock.duration)
  input.step = '0.01'
  input.title = '拖动查看这一刻的两车位置'
  input.setAttribute('aria-label', '两车通过路口的模拟时刻')
  plot.append(input)
}

// The time ruler below the two intervals belongs to the simulated crossing.
// It can be scrubbed independently of the narration and its chapter clock.
export function positionRuler(seconds) {
  const input = document.querySelector('#instant')
  if (!input) return
  input.value = seconds
  const text = input.valueAsNumber.toFixed(2)
  input.setAttribute('aria-valuetext', text + ' 秒')
  const plot = input.parentElement
  plot.style.setProperty('--instant', (100 * seconds) / input.max + '%')
  plot.querySelector('small').dataset.time = text + ' s'
}
