import { serialize, parseProject, matches, extract } from './project.js'
import { icon } from './icons.js'
import { timecode, clamp } from './time.js'
import { tracks, end, length, mainCuts, active, gain, layout, pack, nextFree, trim, split } from './model.js'

const $ = (id) => document.getElementById(id)
const labels = ['画中画', '主画面', '原声', '配乐', '音效']
const node = (tag, cls = '', text = '') => {
  const el = document.createElement(tag)
  el.className = cls
  el.textContent = text
  return el
}
function button(text, title, fn) {
  const el = node('button', '', text)
  el.title = title
  el.setAttribute('aria-label', title)
  el.onclick = fn
  return el
}
let timer
function toast(text) {
  clearTimeout(timer)
  $('toast').textContent = text
  $('toast').hidden = false
  timer = setTimeout(() => ($('toast').hidden = true), 3500)
}
const makeWorker = () => new Worker('./render.js', { type: 'module' })
export function editor(host) {
  const assets = [],
    past = [],
    future = []
  let seq = { fps: 24, width: 1920, height: 1080, clips: [], muted: {}, solo: null }
  let current,
    uid = 0,
    selected = null,
    at = 0,
    run = false,
    raf = 0,
    silent = false,
    dragging = false
  let snap = true,
    adding = false,
    preferredTrack = 'A2',
    scrub = false
  const editing = () => !$('compose').hidden
  const tc = (n) => timecode(n, seq.fps)
  const chosen = () => seq.clips.find((c) => c.id === selected)
  const sourceKeys = $('footKeys').innerHTML
  const duration = () => length(seq)
  const players = new Map()
  const analysis = []
  let analyzing = false
  function pump() {
    if (analyzing || !analysis.length) return
    analyzing = true
    const a = analysis.shift(),
      w = makeWorker()
    function finish() {
      w.terminate()
      analyzing = false
      pump()
    }
    w.onerror = finish
    w.onmessage = ({ data }) => {
      if (data.thumbnail) {
        a.images.push(URL.createObjectURL(data.thumbnail))
        if (a.images.length === 1) bin()
      }
      if (data.peaks) a.peaks = data.peaks
      if (data.done || data.error) {
        if (editing() && !dragging) paintTracks()
        finish()
      }
    }
    w.postMessage({
      asset: { file: a.file },
      start: a.start,
      duration: a.durationForCache || a.duration,
      images: !a.music
    })
  }
  function cache(asset) {
    if (asset.analyzed) return
    asset.analyzed = true
    analysis.push(asset)
    pump()
  }
  function assetFor(file, info = {}) {
    let item = assets.find((a) => a.file === file)
    if (!item) {
      item = {
        id: assets.length,
        name: file.name,
        file,
        url: URL.createObjectURL(file),
        images: [],
        start: 0,
        visible: true
      }
      assets.push(item)
    }
    Object.assign(item, info)
    return item
  }
  function bin() {
    $('assets').replaceChildren()
    const items = assets.filter((a) => a.visible)
    $('assetCount').textContent = items.length
    for (const a of items) {
      const el = button('', a.music ? '加入独立音轨：' + a.name : '打开素材：' + a.name, () => {
        if (a.music) {
          insertAudio(a)
          return
        }
        mode(false)
        if (a !== current) host.load(a.file, a.demo)
      })
      el.className = 'asset'
      el.classList.toggle('current', a === current && !editing())
      const img = node('span', 'thumb')
      if (a.music) icon(img, 'music')
      else if (a.images.length || a.demo)
        img.style.backgroundImage = 'url("' + (a.images[0] || 'afterglow.jpg') + '")'
      else icon(img, 'film')
      const desc = node('span')
      desc.append(
        node('strong', '', a.name),
        node(
          'em',
          '',
          a.music
            ? '音频 · ' + a.duration.toFixed(1) + ' s'
            : a.width
              ? a.width + ' × ' + a.height + (a.demo ? ' · 样片' : '')
              : '视频 · 选取片段'
        )
      )
      el.append(img, desc)
      $('assets').append(el)
    }
  }
  function loadSource(file, info, demo) {
    current = file
      ? assetFor(file, { audio: info.audio, width: info.width, height: info.height, demo, duration: info.seconds })
      : null
    bin()
    const saved = current?.range
    return saved
  }
  function remember(a, b, autoOut) {
    if (current) current.range = [a, b, autoOut]
  }
  function thumb(frame) {
    if (!current || current.images.length || current.demo || !frame) return
    const item = current,
      cv = document.createElement('canvas')
    cv.width = 160
    cv.height = 90
    cv.getContext('2d').drawImage(frame, 0, 0, 160, 90)
    cv.toBlob((blob) => {
      if (blob && !item.images.length) {
        item.images.push(URL.createObjectURL(blob))
        bin()
      }
    }, 'image/jpeg')
  }
  function mode(edit) {
    host.pause()
    stop()
    if (!edit) {
      players.forEach(dispose)
      players.clear()
    }
    $('trim').hidden = edit
    $('compose').hidden = !edit
    $(edit ? 'compose' : 'trim').prepend($('pool'))
    $('trimTab').setAttribute('aria-pressed', !edit)
    $('editTab').setAttribute('aria-pressed', edit)
    $('footKeys').innerHTML = edit
      ? '<kbd>Space</kbd>播放 <kbd>S</kbd>分割 <kbd>D</kbd>复制 <kbd>Delete</kbd>删除 <kbd>Ctrl / ⌘ Z</kbd>撤销'
      : sourceKeys
    bin()
    if (edit) refresh()
    else host.resume()
  }
  $('trimTab').onclick = () => mode(false)
  $('editTab').onclick = () => (seq.clips.length ? mode(true) : add('V1'))
  $('addCut').onclick = () => add('V1')
  $('overlay').onclick = () => add('V2')
  function checkpoint() {
    past.push({ seq: structuredClone(seq), selected, at })
    if (past.length > 80) past.shift()
    future.length = 0
  }
  function history(from, to) {
    if (!from.length) return
    stop()
    to.push({ seq: structuredClone(seq), selected, at })
    const state = from.pop()
    seq = state.seq
    selected = state.selected
    at = state.at
    refresh()
  }
  $('undo').onclick = () => history(past, future)
  $('redo').onclick = () => history(future, past)
  function entry(a, track, pos, len, src = 0) {
    const overlay = track === 'V2'
    return {
      id: ++uid,
      asset: a.id,
      track,
      at: pos,
      len,
      src,
      gain: 100,
      muted: false,
      fadeIn: 0,
      fadeOut: 0,
      scale: overlay ? 32 : 100,
      x: overlay ? 94 : 50,
      y: overlay ? 10 : 50,
      opacity: 100
    }
  }
  async function add(track) {
    if (adding) return false
    const data = host.selection()
    if (!data) {
      toast('请先选择视频')
      return false
    }
    if (track === 'V2' && !mainCuts(seq).length) {
      toast('请先把选段加入主画面，再叠加画中画')
      return false
    }
    host.pause()
    stop()
    adding = true
    try {
      let { file, src, seconds, info, sound } = data
      if (data.extract) {
        file = await data.extract()
        src = 0
      }
      let a = assetFor(file, {
        width: info.width,
        height: info.height,
        audio: info.audio,
        duration: data.extract ? seconds : info.seconds
      })
      if (a.analyzed && (src < a.start || src + seconds > a.start + a.durationForCache + 0.001)) {
        a = { ...a, id: assets.length, images: [], peaks: null, visible: false, analyzed: false }
        assets.push(a)
      }
      if (data.extract) {
        a.visible = false
        a.original = data.file
        a.offset = data.src
      }
      if (!a.analyzed) {
        a.start = a.duration <= 90 ? 0 : src
        a.durationForCache = a.duration <= 90 ? a.duration : seconds
        cache(a)
      }
      checkpoint()
      const cuts = mainCuts(seq)
      if (!cuts.length) {
        seq.fps = info.fps
        seq.width = info.width
        seq.height = info.height
      }
      const frames = Math.max(1, Math.round(seconds * seq.fps))
      const pos = track === 'V1' ? (cuts.length ? end(cuts.at(-1)) : 0) : nextFree(seq, track, at, frames)
      const clip = entry(a, track, pos, frames, src)
      clip.muted = !sound || track === 'V2'
      seq.clips.push(clip)
      selected = clip.id
      at = pos
      mode(true)
      ensureVisible()
      return true
    } catch (e) {
      toast(e.message)
      return false
    } finally {
      adding = false
    }
  }
  function metadata(a) {
    return new Promise((ok, fail) => {
      const probe = document.createElement('audio')
      probe.preload = 'metadata'
      probe.onloadedmetadata = () => {
        if (Number.isFinite(probe.duration) && probe.duration > 0) {
          a.duration = probe.duration
          ok()
        } else fail(Error('音频时长无效'))
      }
      probe.onerror = () => fail(Error('无法读取音频，请使用 WAV、MP3 或 AAC'))
      probe.src = a.url
    })
  }
  async function insertAudio(a, lane) {
    if (!seq.clips.length && !(await add('V1'))) return
    stop()
    const track = lane || preferredTrack
    const len = Math.max(1, Math.min(Math.round(a.duration * seq.fps), duration() - at))
    const pos = nextFree(seq, track, at, len)
    checkpoint()
    const c = entry(a, track, pos, len)
    seq.clips.push(c)
    selected = c.id
    at = pos
    preferredTrack = track === 'A2' ? 'A3' : 'A2'
    mode(true)
    ensureVisible()
  }
  async function imports(list) {
    const files = [...list]
    const audio = files.filter(
      (f) => f.type.startsWith('audio/') || /\.(wav|mp3|flac|ogg|aac|m4a|opus)$/i.test(f.name)
    )
    const video = files.filter(
      (f) =>
        !audio.includes(f) && (f.type.startsWith('video/') || /\.(mkv|mov|mp4|webm|m4v|ts|avi)$/i.test(f.name))
    )
    if (video.length) {
      mode(false)
      video.forEach((f) => assetFor(f))
      bin()
      await host.load(video[0])
    }
    if (!video.length && !audio.length) toast('请选择视频或音频文件')
    for (const f of audio) {
      const item = assetFor(f, { music: true, audio: true })
      try {
        await metadata(item)
        cache(item)
        bin()
        if (!video.length) await insertAudio(item)
      } catch (e) {
        item.visible = false
        bin()
        toast(e.message)
      }
    }
  }
  $('audioOpen').onclick = () => $('audioFile').click()
  $('moreFiles').onclick = $('addFiles').onclick = () => $('files').click()
  for (const id of ['audioFile', 'files'])
    $(id).onchange = (e) => {
      imports(e.target.files)
      e.target.value = ''
    }
  function stop() {
    run = false
    cancelAnimationFrame(raf)
    icon($('run'), 'play')
    players.forEach((v) => v.pause())
    warm.forEach(dispose)
    warm.clear()
    $('meter').style.setProperty('--level', 0)
  }
  // Prime the upcoming cut with a paused element, leaving the current
  // element untouched until the transport reaches the edit point.
  const warm = new Map()
  let mixer
  function startMixer() {
    if (!window.AudioContext) return
    if (!mixer) {
      const context = new AudioContext()
      const bus = context.createGain(),
        meter = context.createAnalyser()
      meter.fftSize = 1024
      bus.connect(meter)
      meter.connect(context.destination)
      mixer = { context, bus, meter, data: new Float32Array(meter.fftSize) }
    }
    if (mixer.context.state === 'suspended') mixer.context.resume().catch(() => {})
  }
  function updateMeter() {
    if (!mixer) return
    const { meter, data } = mixer
    meter.getFloatTimeDomainData(data)
    let peak = 0
    for (const value of data) peak = Math.max(peak, Math.abs(value))
    const db = 20 * Math.log10(Math.max(0.001, peak))
    $('meter').style.setProperty('--level', clamp((db + 60) / 60, 0, 1))
    $('meter').title = '混音峰值 ' + db.toFixed(1) + ' dBFS'
  }
  function dispose(v) {
    v.pause()
    v.nodes?.source.disconnect()
    v.nodes?.level.disconnect()
    v.removeAttribute('src')
    v.load()
    v.remove()
  }
  function volume(v, level) {
    if (!mixer) {
      v.volume = level
      return
    }
    if (!v.nodes) {
      const source = mixer.context.createMediaElementSource(v),
        amp = mixer.context.createGain()
      source.connect(amp)
      amp.connect(mixer.bus)
      amp.gain.value = level
      v.nodes = { source, level: amp }
      v.volume = 1
    }
    v.nodes.level.gain.setTargetAtTime(level, mixer.context.currentTime, 0.008)
  }
  function player(c, t) {
    const v = document.createElement(c.track[0] === 'V' ? 'video' : 'audio')
    v.playsInline = true
    v.preload = 'auto'
    v.src = assets[c.asset].url
    v.currentTime = t
    v.onerror = () => toast('当前格式无法播放，请使用本地引擎选取片段')
    return v
  }
  function sync(force = false) {
    const visible = active(seq, at)
    for (const [id, v] of players) {
      if (!visible.some((c) => c.id === id)) {
        dispose(v)
        players.delete(id)
      }
    }
    const rect = $('screen').getBoundingClientRect()
    for (const c of visible) {
      const a = assets[c.asset]
      let v = players.get(c.id)
      const picture = c.track[0] === 'V',
        fresh = !v
      const t = c.src + (at - c.at) / seq.fps
      if (!v) {
        v = warm.get(c.id) || player(c, t)
        warm.delete(c.id)
        $('screen').append(v)
        players.set(c.id, v)
      }
      if (
        (force && Math.abs(v.currentTime - t) > 0.08 / seq.fps) ||
        (!v.seeking && Math.abs(v.currentTime - t) > 0.14)
      )
        v.currentTime = Math.max(0, t)
      if (picture && (fresh || force)) {
        const [x, y, w, h] = layout(c, rect.width, rect.height, a.width, a.height)
        Object.assign(v.style, {
          left: x + 'px',
          top: y + 'px',
          width: w + 'px',
          height: h + 'px',
          zIndex: c.track === 'V2' ? 2 : 1,
          opacity: seq.muted[c.track] ? 0 : c.opacity / 100
        })
        if (c.track === 'V2') {
          v.classList.toggle('pipVisible', !seq.muted.V2)
          v.onclick = (e) => e.stopPropagation()
          v.onpointerdown = (e) => startPosition(e, c.id)
        }
      }
      volume(v, silent ? 0 : gain(seq, c, at))
      if (run && v.paused && !v.ended)
        v.play().catch((e) => {
          if (e.name !== 'AbortError') toast('预览播放失败')
        })
    }
    if (run) {
      const next = seq.clips
        .filter((c) => c.at > at && c.at - at <= seq.fps * 0.7)
        .sort((a, b) => a.at - b.at)
        .slice(0, 2)
      for (const c of next) if (!warm.has(c.id)) warm.set(c.id, player(c, c.src))
      updateMeter()
    }
  }
  function startPosition(e, id) {
    e.preventDefault()
    stop()
    const v = e.currentTarget,
      c = seq.clips.find((c) => c.id === id),
      origin = { x: c.x, y: c.y }
    selected = id
    paintTracks()
    inspector()
    const rect = $('screen').getBoundingClientRect(),
      size = v.getBoundingClientRect()
    let moved = false
    v.setPointerCapture(e.pointerId)
    v.onpointermove = (move) => {
      if (!moved) {
        checkpoint()
        moved = true
      }
      const dx = rect.width - size.width,
        dy = rect.height - size.height
      if (Math.abs(dx) > 1) c.x = clamp(Math.round(origin.x + (100 * (move.clientX - e.clientX)) / dx), 0, 100)
      if (Math.abs(dy) > 1) c.y = clamp(Math.round(origin.y + (100 * (move.clientY - e.clientY)) / dy), 0, 100)
      sync(true)
    }
    v.onlostpointercapture = () => {
      v.onpointermove = null
      refresh()
    }
  }
  function updateClock() {
    $('pc').textContent = tc(at)
    $('needle').style.left = (at / Math.max(1, duration())) * 100 + '%'
    $('split').disabled = !chosen() || chosen().at >= at || end(chosen()) <= at
  }
  function ensureVisible() {
    const box = $('scroll'),
      x = (at / Math.max(1, duration())) * $('lines').clientWidth
    if (x < box.scrollLeft || x > box.scrollLeft + box.clientWidth - 1)
      box.scrollLeft = Math.max(0, x - box.clientWidth * 0.25)
  }
  function seek(frame, follow = true) {
    stop()
    at = clamp(Math.round(frame), 0, Math.max(0, duration() - 1))
    updateClock()
    sync(true)
    if (follow) ensureVisible()
  }
  function play() {
    if (run) {
      stop()
      return
    }
    if (!duration()) return
    if (at >= duration() - 1) at = 0
    const origin = at,
      start = performance.now()
    startMixer()
    run = true
    icon($('run'), 'pause')
    sync(true)
    function step(now) {
      if (!run) return
      const target = origin + Math.floor((Math.max(0, now - start) * seq.fps) / 1000)
      if (target >= duration()) {
        seek(duration() - 1)
        return
      }
      if (target !== at) {
        at = target
        sync()
        updateClock()
        ensureVisible()
      }
      raf = requestAnimationFrame(step)
    }
    raf = requestAnimationFrame(step)
  }
  $('stage').onclick = $('run').onclick = play
  $('listen').onclick = () => {
    silent = !silent
    icon($('listen'), silent ? 'mute' : 'volume')
    sync()
  }
  $('expand').onclick = () =>
    document.fullscreenElement ? document.exitFullscreen() : $('program').requestFullscreen?.()
  $('stepBack').onclick = () => seek(at - 1)
  $('stepNext').onclick = () => seek(at + 1)
  $('prevCut').onclick = () =>
    seek(
      mainCuts(seq)
        .filter((c) => c.at < at)
        .at(-1)?.at || 0
    )
  $('nextCut').onclick = () => seek(mainCuts(seq).find((c) => c.at > at)?.at ?? duration() - 1)
  function resize() {
    const box = $('stage')
    const scale = Math.min(box.clientWidth / seq.width, box.clientHeight / seq.height)
    $('screen').style.width = seq.width * scale + 'px'
    $('screen').style.height = seq.height * scale + 'px'
    sync(true)
  }
  new ResizeObserver(() => {
    if (editing()) resize()
  }).observe($('stage'))

  function reorder(c, index) {
    const list = mainCuts(seq).filter((x) => x !== c)
    list.splice(clamp(index, 0, list.length), 0, c)
    pack(list)
  }
  function move(dir) {
    const c = chosen()
    if (!c) return
    stop()
    checkpoint()
    if (c.track === 'V1') reorder(c, mainCuts(seq).indexOf(c) + dir)
    else {
      const dest = c.at + dir
      if (dest >= 0 && nextFree(seq, c.track, dest, c.len, c.id) === dest) c.at = dest
    }
    at = c.at
    refresh()
    ensureVisible()
  }
  function duplicate() {
    const c = chosen()
    if (!c) return
    stop()
    checkpoint()
    const d = { ...c, id: ++uid, at: nextFree(seq, c.track, end(c), c.len) }
    seq.clips.push(d)
    if (c.track === 'V1') reorder(d, mainCuts(seq).indexOf(c) + 1)
    selected = d.id
    at = d.at
    refresh()
    ensureVisible()
  }
  function erase() {
    const c = chosen()
    if (!c) return
    stop()
    checkpoint()
    seq.clips = seq.clips.filter((x) => x !== c)
    pack(mainCuts(seq))
    selected = seq.clips.find((x) => x.track === c.track && x.at >= c.at)?.id ?? seq.clips.at(-1)?.id
    refresh()
  }
  function divide() {
    const c = chosen()
    if (!c || at <= c.at || at >= end(c)) return toast('将播放头放在所选片段内部')
    stop()
    checkpoint()
    selected = split(seq, c, at, ++uid).id
    refresh()
  }
  $('copy').onclick = duplicate
  $('remove').onclick = erase
  $('split').onclick = divide
  $('snap').onclick = () => {
    snap = !snap
    $('snap').setAttribute('aria-pressed', snap)
  }
  function detach(c) {
    const track = ['A2', 'A3'].find((t) => nextFree(seq, t, c.at, c.len) === c.at)
    if (!track) return toast('两条独立音轨在此处都有片段，请先移开一段')
    checkpoint()
    const d = { ...c, id: ++uid, track, muted: false }
    seq.clips.push(d)
    c.muted = true
    selected = d.id
    refresh()
  }
  function inspector() {
    const c = chosen(),
      box = $('properties')
    if (box.dataset.item !== String(selected)) {
      box.scrollTop = 0
      box.dataset.item = selected
    }
    box.replaceChildren()
    $('laneName').textContent = c ? c.track : ''
    if (!c) {
      box.append(node('p', 'hint', '回到选片，设置入点和出点，再点击「加入合成」。'))
      return
    }
    const asset = assets[c.asset]
    const name = node('b', 'propName', asset.name)
    name.title = asset.name
    const times = node('div', 'spanTimes mono', tc(c.at) + '  →  ' + tc(end(c)))
    const row = node('div', 'actions')
    const label = c.track === 'V1' ? ['向前移', '向后移'] : ['− 1 帧', '+ 1 帧']
    row.append(
      button(label[0], label[0], () => move(-1)),
      button(label[1], label[1], () => move(1))
    )
    if (c.track === 'V1') {
      row.firstChild.disabled = c.at === 0
      row.lastChild.disabled = c === mainCuts(seq).at(-1)
    }
    box.append(name, times, row)
    function slider(text, key, min, max, step, unit) {
      const line = node('label', 'property', text)
      const input = node('input'),
        value = node('output', 'mono', c[key] + unit)
      Object.assign(input, { type: 'range', min, max, step, value: c[key] })
      input.setAttribute('aria-label', text)
      let changed = false
      input.oninput = () => {
        if (!changed) {
          checkpoint()
          changed = true
        }
        c[key] = Number(input.value)
        value.textContent = input.value + unit
        sync(true)
        $('undo').disabled = false
        $('redo').disabled = true
      }
      input.onchange = () => {
        changed = false
        paintTracks()
      }
      line.append(input, value)
      box.append(line)
    }
    if (asset.audio) {
      const mute = button(c.muted ? '取消静音' : '静音', '片段静音', () => {
        checkpoint()
        c.muted = !c.muted
        refresh()
      })
      mute.classList.toggle('active', c.muted)
      const group = node('div', 'row sub', '音频')
      group.append(mute)
      box.append(group)
      slider('音量', 'gain', 0, 100, 1, '%')
      slider('淡入', 'fadeIn', 0, Math.min(10, Math.ceil(c.len / seq.fps)), 0.1, 's')
      slider('淡出', 'fadeOut', 0, Math.min(10, Math.ceil(c.len / seq.fps)), 0.1, 's')
      if (c.track.startsWith('V')) box.append(button('分离原声到独立音轨', '分离原声', () => detach(c)))
    }
    if (c.track.startsWith('V')) {
      const prior = [...box.children]
      box.append(node('div', 'sub', c.track === 'V2' ? '画面 · 可拖动位置' : '画面'))
      slider('缩放', 'scale', 10, 200, 1, '%')
      slider('水平', 'x', 0, 100, 1, '%')
      slider('垂直', 'y', 0, 100, 1, '%')
      slider('不透明度', 'opacity', 0, 100, 1, '%')
      if (c.track === 'V2') box.append(...prior.slice(3))
    }
  }
  function trackControls() {
    $('labels').replaceChildren(node('span', 'trackTime', '轨道'))
    for (const [i, key] of tracks.entries()) {
      const row = node('div', 'laneBar ' + key)
      const audio = key[0] === 'A'
      const mute = button(audio ? 'M' : seq.muted[key] ? '○' : '●', (audio ? '静音 ' : '隐藏 ') + key, () => {
        checkpoint()
        seq.muted[key] = !seq.muted[key]
        refresh()
      })
      mute.setAttribute('aria-pressed', !!seq.muted[key])
      row.append(node('b', 'mono', key), node('span', '', labels[i]), mute)
      if (audio) {
        const solo = button('S', '独听 ' + key, () => {
          checkpoint()
          seq.solo = seq.solo === key ? null : key
          refresh()
        })
        solo.setAttribute('aria-pressed', seq.solo === key)
        row.append(solo)
      }
      $('labels').append(row)
    }
  }
  function ruler() {
    const canvas = $('ticks'),
      w = canvas.clientWidth
    if (!w) return
    const frames = Math.max(duration(), 1)
    canvas.width = Math.min(16000, w * 2)
    canvas.height = 52
    const ctx = canvas.getContext('2d')
    ctx.scale(canvas.width / w, 2)
    ctx.font = '10px "IBM Plex Mono",monospace'
    const step =
      [
        1,
        2,
        5,
        10,
        ...[1, 2, 5, 10, 20, 30, 60, 120, 300, 600, 900, 1800, 3600].map((n) => Math.round(seq.fps) * n)
      ].find((v) => (v * w) / frames > 100) || frames
    for (let i = 0; i < frames; i += step) {
      const x = (i * w) / frames
      ctx.fillStyle = '#a5abb6'
      ctx.fillText(tc(i), x + 4, 13)
      ctx.fillStyle = '#515764'
      for (let j = 0; j < 10; j++) ctx.fillRect(x + (j * w * step) / frames / 10, 26, 1, j ? -4 : -9)
    }
  }
  function wave(el, c, a) {
    const cv = node('canvas')
    el.append(cv)
    const w = (cv.width = Math.min(
      3600,
      Math.max(16, Math.round((c.len / Math.max(duration(), 1)) * $('lines').clientWidth))
    ))
    cv.height = 48
    const ctx = cv.getContext('2d')
    ctx.fillStyle = 'rgba(204,255,248,.78)'
    const levels = a.peaks
    if (!levels) {
      ctx.fillRect(0, 24, w, 1)
      return
    }
    const max = Math.max(0.001, ...levels)
    for (let x = 0; x < w; x++) {
      const sec = c.src - a.start + (x * c.len) / seq.fps / w
      const i = Math.floor((sec / (a.durationForCache || a.duration)) * levels.length)
      const t = (x * c.len) / seq.fps / w
      const fade = clamp(
        Math.min(c.fadeIn ? t / c.fadeIn : 1, c.fadeOut ? (c.len / seq.fps - t) / c.fadeOut : 1),
        0,
        1
      )
      const amp = Math.max(0.7, ((((levels[i] || 0) / max) * 21 * c.gain) / 100) * fade)
      if (x % 3 !== 2) ctx.fillRect(x, 24 - amp, 1, 2 * amp)
    }
  }
  function paintTracks() {
    const root = $('clips')
    root.replaceChildren()
    const span = Math.max(1, drag?.span || duration())
    for (const key of tracks) {
      const line = node('div', 'lane ' + key)
      line.dataset.lane = key
      root.append(line)
      const clips = seq.clips.filter((c) =>
        key === 'A1' ? c.track === 'V1' && assets[c.asset].audio : c.track === key
      )
      if (!clips.length) {
        const prompt =
          key === 'V2'
            ? '从选片添加画中画'
            : key === 'V1'
              ? '添加主画面'
              : key === 'A1'
                ? '跟随主画面'
                : '＋ 添加' + labels[tracks.indexOf(key)]
        if (key === 'A1') line.append(node('span', 'empty', prompt))
        else {
          const empty = button(prompt, prompt, () => {
            if (key[0] === 'V') mode(false)
            else {
              preferredTrack = key
              $('audioFile').click()
            }
          })
          empty.className = 'empty'
          line.append(empty)
        }
      }
      for (const c of clips) {
        const a = assets[c.asset],
          el = node('div', 'cut')
        el.classList.toggle('tiny', (c.len / span) * $('lines').clientWidth < 24)
        el.dataset.id = c.id
        el.title = a.name + ' · ' + tc(c.len)
        el.classList.toggle('selected', c.id === selected)
        el.classList.toggle(
          'off',
          !!seq.muted[key] || (key[0] === 'A' && (c.muted || (!!seq.solo && seq.solo !== key)))
        )
        el.style.left = (c.at / span) * 100 + '%'
        el.style.width = (c.len / span) * 100 + '%'
        if (key[0] === 'V') {
          const frames = node('div', 'frames')
          const images = a.images.length ? a.images : a.demo ? ['afterglow.jpg'] : []
          if (images.length) {
            const count = clamp(Math.round(((c.len / span) * $('lines').clientWidth) / 72), 1, 36)
            for (let i = 0; i < count; i++) {
              const img = node('img')
              const ratio =
                (c.src - a.start + ((i / count) * c.len) / seq.fps) / (a.durationForCache || a.duration)
              img.src = images[clamp(Math.floor(ratio * images.length), 0, images.length - 1)]
              img.draggable = false
              frames.append(img)
            }
          }
          el.append(frames)
        } else wave(el, c, a)
        el.append(node('span', 'caption', a.name))
        for (const side of ['left', 'right']) {
          const h = node('i', 'grip ' + side)
          h.dataset.side = side
          el.append(h)
        }
        line.append(el)
      }
    }
  }
  function refresh() {
    at = clamp(at, 0, Math.max(0, duration() - 1))
    $('projectSpec').textContent = seq.width + ' × ' + seq.height + '  /  ' + Number(seq.fps.toFixed(3)) + ' fps'
    $('seqDuration').textContent = tc(duration())
    $('count').textContent = mainCuts(seq).length || ''
    $('undo').disabled = !past.length
    $('redo').disabled = !future.length
    $('remove').disabled = $('copy').disabled = !chosen()
    $('deliver').disabled = !mainCuts(seq).length
    inspector()
    trackControls()
    ruler()
    paintTracks()
    updateClock()
    resize()
  }
  function zoom(v) {
    $('magnify').value = v
    $('lines').style.width = Number($('magnify').value) * 100 + '%'
    ruler()
    paintTracks()
    ensureVisible()
  }
  $('magnify').oninput = (e) => zoom(e.target.value)
  $('less').onclick = () => zoom(+$('magnify').value / 1.5)
  $('more').onclick = () => zoom(+$('magnify').value * 1.5)
  $('fitAll').onclick = () => zoom(1)
  new ResizeObserver(() => {
    if (editing()) {
      ruler()
      paintTracks()
    }
  }).observe($('scroll'))
  let drag
  $('lines').onpointerdown = (e) => {
    if (e.button !== 0 || !duration() || e.target.closest('button')) return
    stop()
    const el = e.target.closest('.cut'),
      rect = $('lines').getBoundingClientRect()
    const frame = clamp(Math.floor(((e.clientX - rect.left) * duration()) / rect.width), 0, duration() - 1)
    if (el) selected = Number(el.dataset.id)
    const c = el && chosen()
    drag = {
      x: e.clientX,
      y: e.clientY,
      rect,
      side: e.target.dataset.side,
      orig: c && { ...c },
      before: structuredClone(seq),
      span: duration(),
      frame
    }
    $('lines').setPointerCapture(e.pointerId)
    if (!drag.side) seek(frame, false)
    if (el) {
      inspector()
      paintTracks()
      updateClock()
    }
  }
  $('lines').onpointermove = (e) => {
    if (!drag) return
    const { x, rect, side, orig, before, span, frame } = drag
    const unit = span / rect.width
    const delta = Math.round((e.clientX - x) * unit)
    if (!orig) {
      seek(frame + delta, false)
      return
    }
    const audioMove = !side && orig.track.startsWith('A')
    if (!dragging && Math.abs(e.clientX - x) < 4 && (!audioMove || Math.abs(e.clientY - drag.y) < 5)) return
    if (!dragging) {
      checkpoint()
      dragging = true
    }
    seq = structuredClone(before)
    const c = chosen()
    const others = seq.clips.filter((v) => v.track === c.track && v.id !== c.id)
    const marks = [0, frame, ...seq.clips.filter((v) => v.id !== c.id).flatMap((v) => [v.at, end(v)])]
    function near(n) {
      if (!snap) return n
      const target = marks.reduce((a, b) => (Math.abs(b - n) < Math.abs(a - n) ? b : a))
      return Math.abs(target - n) < unit * 7 ? target : n
    }
    if (side) {
      const list = mainCuts(seq)
      const bound = side === 'left' ? orig.at : end(orig)
      let by = near(bound + delta) - bound
      if (c.track !== 'V1') {
        const prev = Math.max(0, ...others.map(end).filter((n) => n <= orig.at))
        const next = Math.min(Infinity, ...others.map((v) => v.at).filter((n) => n >= end(orig)))
        by = clamp(by, prev - bound, next - bound)
      }
      trim(c, side, by, seq.fps, assets[c.asset].duration)
      if (c.track === 'V1') pack(list)
    } else if (c.track === 'V1') {
      const center = orig.at + c.len / 2 + delta
      reorder(c, others.filter((v) => center > v.at + v.len / 2).length)
    } else {
      const target = Math.max(0, near(orig.at + delta))
      if (audioMove) {
        const lane = document.elementFromPoint(e.clientX, e.clientY)?.closest('.lane')?.dataset.lane
        if ((lane === 'A2' || lane === 'A3') && nextFree(seq, lane, target, c.len, c.id) === target) c.track = lane
      }
      c.at = nextFree(seq, c.track, target, c.len, c.id)
    }
    at = side === 'right' ? end(c) - 1 : c.at
    paintTracks()
    updateClock()
    sync(true)
  }
  $('lines').onlostpointercapture = () => {
    if (!drag) return
    drag = null
    dragging = false
    refresh()
  }
  function saveProject() {
    if (!mainCuts(seq).length) return toast('将片段加入合成后即可保存工程。')
    const json = serialize(seq, assets)
    const a = node('a')
    a.href = URL.createObjectURL(new Blob([json], { type: 'application/json' }))
    a.download = 'Clip-' + Date.now() + '.clip.json'
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 15000)
    toast('工程只包含剪辑设置，请保留本机原始素材。')
  }
  function projectMenu() {
    host.pause()
    stop()
    host.dialog(
      '本地工程',
      '<p>保存片段顺序、音轨、裁切与混音设置。工程文件不包含原视频及音频，重新打开时可多选原文件进行关联。</p><button class="primary" id="saveProject">保存工程</button><button id="loadProject">打开工程</button><input id="projectFile" type="file" accept=".json" hidden>'
    )
    $('saveProject').disabled = !mainCuts(seq).length
    $('saveProject').onclick = () => {
      $('modal').close()
      saveProject()
    }
    $('loadProject').onclick = () => $('projectFile').click()
    $('projectFile').onchange = async (e) => {
      const f = e.target.files[0]
      if (!f) return
      try {
        if (f.size > 4e6) throw Error('工程文件过大')
        const saved = parseProject(await f.text())
        host.dialog(
          '关联工程素材',
          '<p id="missing"></p><button id="pickRefs">从本机选择原素材</button><input type="file" id="refs" multiple hidden><button id="restore" class="primary">载入时间线</button><div id="restoreStatus"></div>'
        )
        const refs = assets.filter((a) => a.visible).map((a) => a.file)
        const abort = new AbortController()
        $('modal').addEventListener('close', () => abort.abort(), { once: true })
        const find = (a) => refs.find((f) => matches(a, f))
        function showMissing() {
          const missing = new Set(saved.assets.filter((a) => !a.demo && !find(a)).map((a) => a.name))
          $('missing').textContent = missing.size
            ? '请关联：' + [...missing].join('、')
            : '素材已就绪。载入后可撤销以返回原时间线。'
          $('restore').disabled = missing.size > 0
          $('pickRefs').hidden = !missing.size
        }
        showMissing()
        $('pickRefs').onclick = () => $('refs').click()
        $('refs').onchange = (e) => {
          refs.push(...e.target.files)
          showMissing()
        }
        $('restore').onclick = async () => {
          $('restore').disabled = true
          const files = []
          try {
            for (const ref of saved.assets) {
              if (abort.signal.aborted) return
              let original = find(ref)
              if (ref.demo) {
                const sample = await fetch('afterglow.mp4', { signal: abort.signal })
                original = new File([await sample.blob()], 'Afterglow.mp4', { type: 'video/mp4' })
              }
              let file = original
              if (ref.offset !== null) {
                $('restoreStatus').textContent = '正在使用本地引擎还原 ' + ref.name
                file = await extract(original, ref, abort.signal)
              }
              files.push({ file, original })
            }
            if (abort.signal.aborted) return
            const mapping = saved.assets.map((a, i) => {
              const { file, original } = files[i]
              const item = assetFor(file, {
                name: original.name,
                demo: a.demo,
                music: a.music,
                audio: a.audio,
                width: a.width,
                height: a.height,
                duration: a.duration,
                original,
                offset: a.offset
              })
              if (a.offset !== null) {
                item.visible = false
                assetFor(original)
              }
              const c = saved.project.clips.find((x) => x.asset === i)
              if (c && !item.analyzed) {
                item.start = c.src
                item.durationForCache = c.len / saved.project.fps
                cache(item)
              }
              return item.id
            })
            checkpoint()
            seq = saved.project
            for (const c of seq.clips) {
              c.asset = mapping[c.asset]
              c.id = ++uid
            }
            selected = mainCuts(seq)[0].id
            at = 0
            $('modal').close()
            mode(true)
            zoom(1)
          } catch (e) {
            if (!abort.signal.aborted) {
              $('restoreStatus').textContent = '还原失败，请检查本地引擎与原素材。' + e.message
              $('restore').disabled = false
            }
          }
        }
      } catch (error) {
        $('modal').close()
        toast(error.message)
      }
    }
  }
  $('project').onclick = projectMenu

  function shortcuts(e) {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
      saveProject()
      return true
    }
    if (e.target.matches('input:not([type=range]),select,textarea')) return false
    if (e.target.matches('input[type=range]') && e.key.startsWith('Arrow')) return false
    if (!editing()) {
      if (e.key === 'Enter' && !e.target.closest('button')) {
        add('V1')
        return true
      }
      return false
    }
    const k = e.key.toLowerCase()
    if ((e.ctrlKey || e.metaKey) && k === 'z') {
      $(e.shiftKey ? 'redo' : 'undo').click()
      return true
    }
    if (e.ctrlKey || e.metaKey || e.altKey) return false
    const id = {
      ' ': 'run',
      arrowleft: 'stepBack',
      arrowright: 'stepNext',
      s: 'split',
      delete: 'remove',
      backspace: 'remove',
      d: 'copy',
      m: 'listen',
      f: 'expand',
      '+': 'more',
      '=': 'more',
      '-': 'less',
      0: 'fitAll',
      '?': 'keys'
    }[k]
    if (!id) return false
    $(id).click()
    return true
  }
  $('deliver').onclick = () => {
    stop()
    host.dialog(
      '导出合成',
      '<p id="summary"></p><label>分辨率 <select id="quality"><option value="0">主画面原分辨率</option><option value="1080">最高 1080p</option><option value="720">最高 720p</option></select></label><p id="estimate"></p><p>浏览器本地编码 · MP4 / H.264<br>按时间线的独听、静音和淡入淡出设置混合音频。监听静音不影响成片。</p><button id="bounce" class="primary">导出并预览</button><button id="streamOut">直接写入本机文件</button>'
    )
    $('summary').textContent =
      tc(duration()) + ' · ' + mainCuts(seq).length + ' 个主镜头 · ' + Number(seq.fps.toFixed(3)) + ' fps'
    const disk = typeof window.showSaveFilePicker === 'function'
    $('streamOut').hidden = !disk
    function dimensions() {
      const cap = +$('quality').value
      const scale = cap ? Math.min(1, cap / seq.height) : 1
      const width = 2 * Math.round((seq.width * scale) / 2),
        height = 2 * Math.round((seq.height * scale) / 2)
      const mb = Math.ceil(
        ((Math.min(55e6, Math.max(2500000, width * height * 5)) + 192000) * duration()) / seq.fps / 8e6
      )
      $('estimate').textContent =
        width +
        ' × ' +
        height +
        ' · 预计 ' +
        mb +
        ' MB' +
        (mb > 350 ? (disk ? '，请直接写入本机文件。' : '，请缩短合成或降低分辨率。') : '')
      $('bounce').disabled = mb > 350
      return { width, height }
    }
    $('quality').onchange = dimensions
    dimensions()
    $('streamOut').onclick = $('bounce').onclick = async (e) => {
      const params = dimensions()
      if (e.currentTarget.id === 'streamOut') {
        try {
          params.handle = await window.showSaveFilePicker({
            suggestedName: 'Clip-Studio-' + Date.now() + '.mp4',
            types: [{ description: 'MP4', accept: { 'video/mp4': ['.mp4'] } }]
          })
        } catch (err) {
          if (err.name !== 'AbortError') $('estimate').textContent = err.message
          return
        }
      }
      const refs = {}
      for (const c of seq.clips) {
        const a = assets[c.asset]
        refs[c.asset] = { file: a.file, audio: a.audio }
      }
      host.encode({ p: seq, assets: refs, ...params })
    }
  }
  window.addEventListener('beforeunload', (e) => {
    if (seq.clips.length) {
      e.preventDefault()
      e.returnValue = ''
    }
  })
  return { loadSource, remember, thumb, imports, shortcuts, editing, stop, source: () => mode(false) }
}
