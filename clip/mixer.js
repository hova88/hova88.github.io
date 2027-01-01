import { duckOptions, duckingPlan, length } from './model.js?v=2.7.2-review'

// The analyser nodes read the same post-fader signals as the monitor.
// Track levels are part of the project. The monitor switch is local to playback.
const lanes = ['A1', 'A2', 'A3', 'A4']
const names = ['原声', '配乐', '音效', '口播']
const $ = (id) => document.getElementById(id)
const dbLabel = (level) => (level ? (20 * Math.log10(level / 100)).toFixed(1) : '−∞')
function peak(meter, data) {
  meter.getFloatTimeDomainData(data)
  let signal = 0
  for (const sample of data) signal = Math.max(signal, Math.abs(sample))
  return 20 * Math.log10(Math.max(0.001, signal))
}
function draw(element, db) {
  element.style.setProperty('--level', Math.max(0, Math.min(1, (db + 60) / 60)))
  element.title = db <= -60 ? '无信号' : db.toFixed(1) + ' dBFS'
}
export function duckHint(p) {
  if (!p.duckDb) return '轨道增益 · dB'
  if (p.solo) return '独听时暂停压低'
  const plan = duckingPlan(p)
  if (!plan) return '录入口播或开启 A4 后生效'
  if (p.muted.A2 || p.levels?.A2 === 0 || !p.clips.some((c) => c.track === 'A2' && !c.muted && c.gain > 0))
    return '添加配乐或开启 A2 后生效'
  const [first] = plan.groups
  if (first.from === 0 && first.to === length(p)) return `A4 口播让 A2 全程降低 ${p.duckDb} dB`
  return '按 A4 片段压低 A2，短暂停顿保持压低'
}
export function audioPanel({ project, checkpoint, update, refresh, choose }) {
  const strips = lanes.map((lane, i) => {
    const root = $('channel').content.firstElementChild.cloneNode(true)
    root.dataset.lane = lane
    root.querySelector('b').textContent = lane
    root.querySelector('span').textContent = names[i]
    const [mute, solo] = root.querySelectorAll('button')
    const fader = root.querySelector('input'),
      value = root.querySelector('output')
    const meter = root.querySelector('i')
    fader.setAttribute('aria-label', lane + ' 轨道音量')
    fader.title = '双击复位至 0 dB'
    mute.title = '整轨静音 ' + lane
    solo.title = '整轨独听 ' + lane
    mute.setAttribute('aria-label', mute.title)
    solo.setAttribute('aria-label', solo.title)
    mute.onclick = () => {
      checkpoint()
      const p = project()
      p.muted[lane] = !p.muted[lane]
      refresh()
    }
    solo.onclick = () => {
      checkpoint()
      const p = project()
      p.solo = p.solo === lane ? null : lane
      refresh()
    }
    let changing = false
    function readout() {
      const db = dbLabel(+fader.value)
      value.textContent = db
      fader.setAttribute('aria-valuetext', db + ' dB')
      fader.style.setProperty('--pct', fader.value + '%')
    }
    fader.oninput = () => {
      if (!changing) {
        checkpoint()
        changing = true
      }
      const p = project()
      p.levels ??= {}
      p.levels[lane] = +fader.value
      readout()
      duckLabel()
      update()
    }
    fader.onchange = () => {
      changing = false
    }
    fader.ondblclick = () => {
      fader.value = 100
      fader.oninput()
      fader.onchange()
    }
    $('mixStrips').append(root)
    return {
      lane,
      meter,
      sync() {
        const p = project()
        fader.value = p.levels?.[lane] ?? 100
        readout()
        mute.setAttribute('aria-pressed', !!p.muted[lane])
        solo.setAttribute('aria-pressed', p.solo === lane)
        root.classList.toggle('quiet', !!p.muted[lane] || (!!p.solo && p.solo !== lane))
      }
    }
  })
  const duck = $('duckDb')
  for (const db of duckOptions) duck.add(new Option('−' + db + ' dB', String(db)))
  duck.onchange = () => {
    checkpoint()
    const p = project()
    if (+duck.value) p.duckDb = +duck.value
    else delete p.duckDb
    refresh()
  }
  function duckLabel() {
    $('duckHint').textContent = duckHint(project())
  }
  $('mixReset').onclick = () => {
    checkpoint()
    const p = project()
    p.levels = {}
    delete p.duckDb
    for (const lane of lanes) delete p.muted[lane]
    p.solo = null
    refresh()
  }
  $('audioOpen').onclick = choose
  return {
    sync(editing) {
      $('mixPanel').hidden = !editing
      $('audioHint').hidden = editing
      $('mixReset').hidden = !editing
      for (const strip of strips) strip.sync()
      duck.value = String(project().duckDb || 0)
      duckLabel()
    },
    clear() {
      draw($('meter'), -60)
      for (const strip of strips) draw(strip.meter, -60)
      $('peakValue').textContent = '−∞ dBFS'
    },
    tick(mixer) {
      const { meter, data, channels } = mixer
      const db = peak(meter, data)
      draw($('meter'), db)
      if ($('audioPane').hidden) return
      $('peakValue').textContent = (db <= -60 ? '−∞' : db.toFixed(1)) + ' dBFS'
      $('peakValue').classList.toggle('over', db >= -0.3)
      for (const strip of strips) draw(strip.meter, peak(channels[strip.lane], data))
    }
  }
}

export function createMixer() {
  const context = new AudioContext()
  const bus = context.createGain()
  function analyzer(destination) {
    const node = context.createAnalyser()
    node.fftSize = 1024
    node.connect(destination)
    return node
  }
  const meter = analyzer(context.destination)
  bus.connect(meter)
  const channels = Object.fromEntries(lanes.map((lane) => [lane, analyzer(bus)]))
  return { context, bus, meter, channels, data: new Float32Array(meter.fftSize) }
}
