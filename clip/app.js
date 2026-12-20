import { editor } from './editor.js'
import * as bridge from './bridge.js'
import { icon } from './icons.js'
import { clamp, timecode, parseTime } from './time.js'
const $ = (id) => document.getElementById(id)
const movie = document.querySelector('video'),
  modal = $('modal'),
  track = $('track')
const worker = () => new Worker('./media-worker.js', { type: 'module' })
const token =
  location.hostname === '127.0.0.1' && /^#[a-f0-9]{48}$/.test(location.hash) ? location.hash.slice(1) : null
const api = token ? '/api/' + token + '/' : bridge.base
let connected = false,
  link,
  checking,
  wantEngine = !token && bridge.preferred()
const offline = location.origin === bridge.loopback

let media,
  file,
  url,
  reader,
  fps = 24,
  total = 384,
  at = 0,
  a = 0,
  b = 384,
  offset = 0,
  span = 384
let autoOut = false
let looping = false,
  playing = false,
  base = 0,
  drag,
  clockId,
  revision = 0,
  grid = [],
  peaks,
  noticeTimer,
  cleanup,
  session = 0
let skimCache = [],
  lastImage
let skimRequest,
  skimTime = 0,
  dragDelta = 0
let viewTimer,
  seekTimer,
  stillRequest,
  thumbRequest,
  previewURL,
  locked = false
const tc = (n) => timecode(n, fps),
  fraction = (n) => (n - offset) / span
const sourceURL = (name, t = 0) => api + media.id + '/' + name + '?time=' + t
function notice(text, ms = 3200) {
  clearTimeout(noticeTimer)
  $('notice').hidden = !text
  $('notice').textContent = text
  if (text && ms) noticeTimer = setTimeout(() => notice(''), ms)
}
function dialog(title, html) {
  $('title').textContent = title
  $('message').innerHTML = html
  if (!modal.open) modal.showModal()
}
$('close').onclick = () => modal.close()
modal.onclose = () => {
  cleanup?.()
  cleanup = null
  $('message').replaceChildren()
}
function help() {
  pause()
  studio.stop()
  dialog('快捷键', $('help').innerHTML)
  $('example').onclick = () => {
    modal.close()
    studio.source()
    sample()
  }
}
$('keys').onclick = help
function engineStatus() {
  $('engine').classList.toggle('on', connected || !!token)
  $('engine').querySelector('span').textContent =
    connected || token ? '引擎已连接' : checking ? '连接中…' : '本地引擎'
}
async function connect() {
  if (token || !wantEngine) return false
  if (checking) return checking
  checking = bridge.check()
  engineStatus()
  connected = (await checking) && wantEngine
  checking = null
  if (connected) bridge.remember(true)
  engineStatus()
  return connected
}
function engineDialog() {
  if (token) return dialog('本地引擎已连接', '旧版终端引擎正在运行。请通过「导入视频」打开电影。')
  if (connected) {
    dialog(
      '本地引擎已连接',
      '<p>直接拖入视频或点击「导入视频」。引擎按需读取当前文件，不会将视频发送到外网。</p><a class="primary" target="_blank" rel="noopener" href="' +
        bridge.loopback +
        '/">管理启动与退出</a>' +
        (offline ? '' : '<button id="disconnect">下次导入改用浏览器模式</button>')
    )
    if ($('disconnect'))
      $('disconnect').onclick = () => {
        bridge.remember(false)
        wantEngine = connected = false
        engineStatus()
        modal.close()
      }
    return
  }
  dialog('安装 Clip 本地引擎', $('install').innerHTML)
  const platform = navigator.userAgentData?.platform || navigator.platform
  const dl = $('platform')
  if (/Mac/i.test(platform)) dl.value = 'mac-arm64.zip'
  if (/Linux/i.test(platform))
    dl.value = /arm64|aarch64/i.test(navigator.platform) ? 'linux-arm64.zip' : 'linux-x64.zip'
  const choose = () => ($('download').href = 'https://hova88.github.io/clip/install/v2/ClipStudio-' + dl.value)
  dl.onchange = choose
  choose()
  $('download').onclick = () => {
    bridge.remember(true)
    wantEngine = true
  }
  $('retry').onclick = async () => {
    wantEngine = true
    $('retry').textContent = '正在连接…'
    if (await connect()) {
      modal.close()
      notice('本地引擎已连接，可直接拖入电影。')
    } else if ($('retry')) $('retry').textContent = '未连接，请检查引擎与浏览器权限后重试'
  }
}
$('engine').onclick = engineDialog
engineStatus()
if (!token && wantEngine) connect()
if (location.hash === '#engine') history.replaceState(null, '', location.pathname + location.search)
window.addEventListener('focus', () => {
  if (wantEngine && !link) connect()
})
window.addEventListener('pagehide', () => link?.abort())
async function importFile(blob) {
  if (locked || !blob) return
  if (!wantEngine) return openFile(blob)
  const id = resetSource()
  notice('正在连接本地引擎…', 0)
  const ok = await connect()
  if (id !== session) return
  if (ok) {
    const controller = (link = new AbortController())
    try {
      notice('正在读取本机媒体索引…', 0)
      const info = await bridge.attach(blob, controller, () => {
        if (id !== session) return
        connected = false
        engineStatus()
        notice('本机连接已断开，请重新导入视频。', 0)
      })
      if (id === session && !controller.signal.aborted) {
        file = blob
        setup(info, blob.name)
      }
      return
    } catch {
      if (id !== session) return
      controller.abort()
      connected = false
      engineStatus()
    }
  }
  await openFile(blob)
  notice('本地引擎未能读取，已尝试浏览器模式。', 4800)
}
function resetSource() {
  session++
  link?.abort()
  link = null
  pause()
  media = null
  reader?.terminate()
  stillRequest?.abort()
  skimRequest?.abort()
  $('quick').hidden = true
  thumbRequest?.abort()
  clearTimeout(viewTimer)
  clearTimeout(seekTimer)
  movie.removeAttribute('src')
  movie.removeAttribute('poster')
  movie.load()
  if (url) URL.revokeObjectURL(url)
  url = file = null
  $('skim').hidden = true
  if (skimCache.length) skimCache.forEach((img) => img.close())
  else grid.forEach((img) => img.close())
  skimCache = []
  lastImage = null
  grid = []
  peaks = null
  revision++
  base = 0
  at = 0
  offset = 0
  drag = null
  $('zoom').value = 0
  $('export').disabled = true
  notice('正在读取本地索引…', 0)
  return session
}
function setup(info, name, demo = false) {
  media = info
  fps = info.fps
  total = Math.max(1, Math.round(info.seconds * fps))
  span = total
  a = demo ? 72 : 0
  b = demo ? 288 : Math.min(total, Math.round(15 * fps))
  at = demo ? 120 : 0
  const range = studio.loadSource(file, info, demo)
  autoOut = !demo
  if (range) {
    ;[a, b, autoOut] = range
    at = a
  }
  $('filename').lastChild.textContent = name
  $('filename').title = name
  $('sample').hidden = !demo
  $('spec').textContent = info.width + ' × ' + info.height + '   /   ' + Number(fps.toFixed(3)) + ' fps'
  $('sound').disabled = !info.audio
  $('sound').checked = !!info.audio
  $('export').disabled = false
  $('format').textContent = info.audio ? 'MP4 / H.264 / AAC' : 'MP4 / H.264'
  $('duration').textContent = tc(total)
  notice('')
  if (token && !demo && !info.id) notice('拖入文件使用浏览器解码。点击「导入视频」可使用 FFmpeg。', 5000)
  if (movie.error && !info.id) failed('无法播放此编码')
  update()
  paint()
  loadGrid()
  seek(at)
}
function failed(reason) {
  notice(reason + '。请检查文件或使用本地引擎。', 0)
}
async function openFile(blob, demo = false) {
  if (locked) return
  const id = resetSource()
  file = blob
  reader = worker()
  reader.onerror = () => failed('当前浏览器不支持媒体处理')
  reader.onmessage = ({ data }) => {
    if (id !== session) return
    if (data.error) return failed(data.error)
    if (data.info) {
      if (!(data.info.seconds > 0 && Number.isFinite(data.info.seconds))) return failed('无法读取时长')
      setup(data.info, blob.name, demo)
      return
    }
    if (data.id !== revision) {
      data.bitmap?.close()
      return
    }
    if (data.bitmap) {
      studio.thumb(data.bitmap)
      if (!skimCache.length) skimCache = new Array(grid.length * data.stride)
      skimCache[data.i] = data.bitmap
      if (data.i % data.stride === Math.floor(data.stride / 2)) {
        grid[Math.floor(data.i / data.stride)] = data.bitmap
        drawFilm()
      }
    }
    if (data.peaks) {
      peaks = data.peaks
      drawWave()
    }
  }
  movie.src = url = URL.createObjectURL(blob)
  reader.postMessage({ action: 'inspect', file })
}
async function sample() {
  const id = session
  try {
    const res = await fetch('afterglow.mp4')
    if (!res.ok) throw Error()
    const blob = await res.blob()
    if (id === session) openFile(new File([blob], 'Afterglow.mp4', { type: 'video/mp4' }), true)
  } catch {
    notice('样片读取失败，请导入本地视频')
  }
}
async function nativeOpen(choose) {
  try {
    const r = await fetch(api + (choose ? 'choose' : 'current'), { method: choose ? 'POST' : 'GET' })
    if (!r.ok) throw Error(await r.text())
    const info = await r.json()
    if (info.id) {
      resetSource()
      setup(info, info.name)
    } else if (!choose) sample()
  } catch (e) {
    notice(e.message, 8000)
  }
}
$('open').onclick = () => (token ? nativeOpen(true) : $('file').click())
$('file').onchange = (e) => {
  if (e.target.files.length) studio.imports(e.target.files)
  e.target.value = ''
}
document.ondragover = (e) => {
  e.preventDefault()
  if (!modal.open) $('drop').hidden = false
}
document.ondragleave = (e) => {
  if (!e.relatedTarget) $('drop').hidden = true
}
document.ondrop = (e) => {
  e.preventDefault()
  $('drop').hidden = true
  if (!modal.open && e.dataTransfer.files.length) {
    studio.imports(e.dataTransfer.files)
  }
}

// During rapid scrubbing show the nearest cached still immediately. Only the
// last seek reaches the full-resolution decoder once the pointer settles.
function seek(n, fast = false) {
  if (!media) return
  at = clamp(Math.round(n), 0, total - 1)
  if (!fast && (at < offset || at >= offset + span)) center(at)
  update(true)
  clearTimeout(seekTimer)
  stillRequest?.abort()
  if (fast) {
    const img =
      skimCache[Math.floor(fraction(at) * skimCache.length)] ??
      grid[clamp(Math.floor(fraction(at) * grid.length), 0, grid.length - 1)]
    if (img && (lastImage !== img || $('quick').hidden)) {
      lastImage = img
      const canvas = $('quick')
      if (canvas.width !== img.width || canvas.height !== img.height) {
        canvas.width = img.width
        canvas.height = img.height
      }
      canvas.getContext('2d').drawImage(img, 0, 0)
      canvas.hidden = false
    }
    if (performance.now() - skimTime > 85) {
      skimTime = performance.now()
      if (media.id && !skimRequest) skimNative(at)
      else if (!media.id && !movie.seeking && !img && movie.fastSeek) movie.fastSeek(at / fps)
    }
    seekTimer = setTimeout(() => seek(at), 110)
    return
  }
  skimRequest?.abort()
  if (media.id) return nativeStill()
  movie.currentTime = (at + 0.15) / fps
  if (!movie.seeking) $('quick').hidden = true
}
movie.onloadedmetadata = () => {
  if (media && !media.id) seek(at)
}
movie.onseeked = () => {
  if (!media?.id && (!drag || Math.abs(movie.currentTime * fps - at) < span / Math.max(1, grid.length)))
    $('quick').hidden = true
}
async function skimNative(frame) {
  const req = (skimRequest = new AbortController())
  try {
    const response = await fetch(sourceURL('thumb', frame / fps), { signal: req.signal })
    if (!response.ok) return
    const img = await createImageBitmap(await response.blob())
    if (!req.signal.aborted && drag) {
      const canvas = $('quick')
      canvas.width = img.width
      canvas.height = img.height
      canvas.getContext('2d').drawImage(img, 0, 0)
      canvas.hidden = false
    }
    img.close()
  } catch {
  } finally {
    skimRequest = null
  }
}
movie.onerror = () => {
  if (media && movie.hasAttribute('src')) failed('无法播放此编码')
}
async function nativeStill() {
  const req = (stillRequest = new AbortController())
  try {
    const r = await fetch(sourceURL('still', at / fps), { signal: req.signal })
    if (!r.ok) throw Error()
    const blob = await r.blob()
    if (req.signal.aborted) return
    if (previewURL) URL.revokeObjectURL(previewURL)
    $('skim').src = previewURL = URL.createObjectURL(blob)
    $('skim').onload = () => studio.thumb($('skim'))
    $('skim').hidden = false
    $('quick').hidden = true
  } catch {
    if (!req.signal.aborted) failed('读取预览失败')
  }
}
function pause() {
  playing = looping = false
  clearTimeout(seekTimer)
  cancelAnimationFrame(clockId)
  movie.pause()
  if (media?.id && movie.hasAttribute('src')) {
    movie.removeAttribute('src')
    movie.load()
    if (!drag) nativeStill()
  }
  icon($('play'), 'play')
  $('preview').classList.remove('active')
}
function tick() {
  if (!playing) return
  at = clamp(Math.floor((base + movie.currentTime) * fps + 0.0001), 0, total - 1)
  if (looping && at >= b) {
    if (media.id) {
      pause()
      start(true)
      return
    }
    movie.currentTime = a / fps
    at = a
  }
  if (at > offset + span || at < offset) center(at)
  update(true)
  clockId = requestAnimationFrame(tick)
}
async function start(loop = false) {
  if (!media) return
  clearTimeout(seekTimer)
  stillRequest?.abort()
  $('quick').hidden = true
  if (loop || at === total - 1) at = loop ? a : 0
  if (media.id) {
    base = at / fps
    movie.crossOrigin = 'anonymous'
    movie.src = sourceURL('play', base)
  } else movie.currentTime = at / fps
  playing = true
  looping = loop
  $('preview').classList.toggle('active', loop)
  icon($('play'), 'pause')
  try {
    await movie.play()
    if (!playing) return
    $('skim').hidden = true
    cancelAnimationFrame(clockId)
    tick()
  } catch (e) {
    if (e.name !== 'AbortError') {
      pause()
      failed('无法播放')
    }
  }
}
movie.onended = () => {
  const repeat = looping
  pause()
  if (repeat) start(true)
}
$('play').onclick = $('monitor').onclick = () => (playing ? pause() : start())
$('preview').onclick = () => {
  const repeat = !looping
  pause()
  if (repeat) start(true)
}
function jump(n) {
  pause()
  seek(n)
}
$('back').onclick = () => jump(at - 1)
$('next').onclick = () => jump(at + 1)
$('home').onclick = () => jump(a)
$('end').onclick = () => jump(b)
$('full').onclick = () =>
  document.fullscreenElement ? document.exitFullscreen() : $('source').requestFullscreen?.()
$('volume').onclick = () => {
  movie.muted = !movie.muted
  if (!movie.volume) movie.volume = 1
}
$('level').oninput = (e) => {
  movie.muted = false
  movie.volume = +e.target.value
}
movie.onvolumechange = () => {
  const v = movie.muted ? 0 : movie.volume
  $('level').value = v
  icon($('volume'), v ? 'volume' : 'mute')
}
$('sound').onchange = () => ($('format').textContent = $('sound').checked ? 'MP4 / H.264 / AAC' : 'MP4 / H.264')
function update(cursorOnly = false) {
  $('clock').textContent = tc(at)
  $('head').style.left = fraction(at) * 100 + '%'
  $('overview').lastChild.style.left = (at / total) * 100 + '%'
  if (cursorOnly) return
  studio.remember(a, b, autoOut)
  if (document.activeElement !== $('in')) $('in').value = tc(a)
  if (document.activeElement !== $('out')) $('out').value = tc(b)
  $('length').textContent = tc(b - a)
  $('selection').style.left = fraction(a) * 100 + '%'
  $('selection').style.width = ((b - a) / span) * 100 + '%'
  $('overview').firstChild.style.left = (offset / total) * 100 + '%'
  $('overview').firstChild.style.width = (span / total) * 100 + '%'
}
function mark(side, n, move = false, fast = false) {
  if (!media) return
  if (side === 'in') {
    // A new film starts with a provisional 15-second range. Respect explicit out points.
    if (autoOut && n >= b && n < total) b = Math.min(total, n + Math.round(15 * fps))
    if (n >= b) {
      notice('入点必须早于出点，可先重置选区。')
      update()
      return
    }
    a = clamp(n, 0, total - 1)
  } else {
    if (n <= a) {
      notice('出点必须晚于入点。')
      update()
      return
    }
    autoOut = false
    b = clamp(n, 1, total)
  }
  if (move) seek(side === 'in' ? a : b, fast)
  update()
}
$('setIn').onclick = () => mark('in', at)
$('setOut').onclick = () => mark('out', at)
$('reset').onclick = () => {
  notice('')
  a = 0
  b = total
  update()
}
for (const side of ['in', 'out']) {
  const el = $(side)
  el.onfocus = () => {
    pause()
    el.select()
  }
  el.onkeydown = (e) => {
    if (e.key === 'Enter') el.blur()
  }
  el.onblur = () => {
    const f = parseTime(el.value, fps)
    if (Number.isFinite(f) && f <= total) mark(side, f, true)
    else {
      notice('请输入有效的时:分:秒:帧')
      update()
    }
  }
  for (const [key, delta] of [
    ['Less', -1],
    ['More', 1]
  ]) {
    $(side + key).onclick = () => {
      pause()
      mark(side, (side === 'in' ? a : b) + delta, true)
    }
  }
}

function ctx(id) {
  const canvas = $(id),
    dpr = Math.min(2, devicePixelRatio)
  const w = canvas.clientWidth,
    h = canvas.clientHeight
  canvas.width = w * dpr
  canvas.height = h * dpr
  const g = canvas.getContext('2d')
  g.scale(dpr, dpr)
  return { g, w, h }
}
function drawFilm() {
  const { g, w, h } = ctx('film')
  if (!w || !h || !grid.length) return
  const width = w / grid.length
  const fallback = grid.find(Boolean)
  if (fallback)
    for (let i = 0; i < grid.length; i++) {
      if (!grid[i]) {
        g.globalAlpha = 0.32
        g.drawImage(fallback, i * width, 0, width - 1, h)
        g.globalAlpha = 1
      }
    }
  grid.forEach((img, i) => {
    const sw = Math.min(img.width, (img.height * width) / h)
    g.drawImage(img, (img.width - sw) / 2, 0, sw, img.height, i * width, 0, Math.ceil(width) - 1, h)
  })
}
function drawWave() {
  const { g, w, h } = ctx('wave')
  g.fillStyle = '#62c4b4'
  if (!peaks) {
    g.fillRect(0, h / 2, w, 1)
    return
  }
  const scale = (h * 0.44) / Math.max(0.01, ...peaks)
  for (let x = 0; x < w; x += 2) {
    const y = Math.max(0.6, peaks[Math.floor((x / w) * peaks.length)] * scale)
    g.fillRect(x, h / 2 - y, 1.3, y * 2)
  }
}
function paint() {
  const { g, w, h } = ctx('ruler')
  const step =
    [
      1,
      2,
      5,
      10,
      15,
      ...[1, 2, 5, 10, 15, 30, 60, 120, 300, 600, 900, 1800, 3600, 7200].map((n) => n * Math.round(fps))
    ].find((n) => (n / span) * w >= 105) || span
  g.font = '11px "IBM Plex Mono",monospace'
  for (let n = Math.floor(offset / step) * step; n <= offset + span; n += step) {
    const x = fraction(n) * w
    g.fillStyle = '#a9adb7'
    if (x + 87 <= w) g.fillText(tc(n), x + 2, 13)
    for (let j = 0; j < 10; j++) {
      g.fillStyle = j ? '#41454e' : '#878b95'
      g.fillRect(Math.round(x + ((j * step) / 10 / span) * w), h, 1, j ? -5 : -11)
    }
  }
  drawFilm()
  drawWave()
}
async function loadGrid() {
  if (!media) return
  const count = clamp(Math.ceil(track.clientWidth / 105), 6, 24),
    id = ++revision
  if (skimCache.length) skimCache.forEach((img) => img.close())
  else grid.forEach((img) => img.close())
  skimCache = []
  lastImage = null
  grid = new Array(count)
  peaks = null
  paint()
  if (!media.id) {
    reader.postMessage({ action: 'view', start: offset / fps, span: span / fps, count, id })
    return
  }
  thumbRequest?.abort()
  const { signal } = (thumbRequest = new AbortController())
  if (media.audio && span / fps <= 90) {
    fetch(sourceURL('wave', offset / fps) + '&seconds=' + span / fps, { signal })
      .then((r) => r.arrayBuffer())
      .then((data) => {
        if (id !== revision || !data.byteLength) return
        peaks = new Float32Array(1500)
        const audio = new Int16Array(data)
        for (let i = 0; i < audio.length; i++) {
          const k = Math.floor((i * peaks.length) / audio.length)
          peaks[k] = Math.max(peaks[k], Math.abs(audio[i]))
        }
        drawWave()
      })
      .catch(() => {})
  }
  for (let i = 0; i < count && id === revision; i++) {
    try {
      const res = await fetch(sourceURL('thumb', (offset + (span * (i + 0.5)) / count) / fps), { signal })
      if (!res.ok) break
      const bitmap = await createImageBitmap(await res.blob())
      if (id !== revision) {
        bitmap.close()
        return
      }
      grid[i] = bitmap
      drawFilm()
    } catch {
      break
    }
  }
}
function center(n) {
  offset = clamp(Math.round(n - span / 2), 0, total - span)
  update()
  paint()
  clearTimeout(viewTimer)
  viewTimer = setTimeout(loadGrid, 180)
}
function fitClip() {
  if (!media) return
  const limit = Math.max(1, total / 16)
  const frames = clamp(Math.ceil((b - a) * 1.35), Math.min(16, total), total)
  $('zoom').value = limit > 1 ? Math.log(total / frames) / Math.log(limit) : 0
  span = frames
  center((a + b) / 2)
  if (at < offset || at >= offset + span) jump(a)
}
$('focus').onclick = fitClip
function zoom(v) {
  $('zoom').value = clamp(v, 0, 1)
  span = Math.max(1, Math.round(total / Math.max(1, total / 16) ** Number($('zoom').value)))
  center(at)
}
$('zoom').oninput = (e) => zoom(+e.target.value)
$('minus').onclick = () => zoom(+$('zoom').value - 0.15)
$('plus').onclick = () => zoom(+$('zoom').value + 0.15)
$('fit').onclick = () => zoom(0)
new ResizeObserver(paint).observe(track)
for (const el of [track, $('overview')]) {
  function move(e) {
    const r = el.getBoundingClientRect()
    const pos = clamp((e.clientX - r.left) / r.width, 0, 1)
    const n = Math.round(offset + span * pos + dragDelta)
    if (el !== track) {
      if (span < total) center(total * pos)
      seek(total * pos, true)
    } else if (drag === 'left') mark('in', Math.min(n, b - 1), true, true)
    else if (drag === 'right') mark('out', Math.max(n, a + 1), true, true)
    else seek(n, true)
  }
  el.onpointerdown = (e) => {
    if (!media) return
    pause()
    dragDelta = 0
    drag = e.target.id || 'cursor'
    if (drag === 'left' || drag === 'right') {
      const r = track.getBoundingClientRect()
      dragDelta = (drag === 'left' ? a : b) - (offset + (span * (e.clientX - r.left)) / r.width)
    }
    el.setPointerCapture(e.pointerId)
    move(e)
  }
  el.onpointermove = (e) => {
    if (el.hasPointerCapture(e.pointerId)) move(e)
  }
  el.onlostpointercapture = () => {
    drag = null
    seek(at)
  }
}
document.onkeydown = (e) => {
  if (modal.open) return
  if (studio.shortcuts(e)) {
    e.preventDefault()
    return
  }
  if (studio.editing() || e.ctrlKey || e.metaKey || e.altKey || e.target.matches('input,select')) return
  const id = {
    ' ': 'play',
    ArrowLeft: 'back',
    ArrowRight: 'next',
    i: e.shiftKey ? 'home' : 'setIn',
    o: e.shiftKey ? 'end' : 'setOut',
    r: 'preview',
    f: 'full',
    m: 'volume',
    '+': 'plus',
    '=': 'plus',
    '-': 'minus',
    0: 'fit',
    z: 'focus',
    '?': 'keys'
  }[e.key.length === 1 ? e.key.toLowerCase() : e.key]
  if (id) {
    e.preventDefault()
    $(id).click()
  }
}

// The only destination for a rendered clip is a local object URL.
function result(blob, name) {
  const link = URL.createObjectURL(blob)
  cleanup = () => {
    URL.revokeObjectURL(link)
    locked = false
  }
  dialog(
    '片段已导出 · ' + (blob.size / 1048576).toFixed(2) + ' MB',
    '<video controls playsinline></video><a class="primary" id="save">保存到本地</a>'
  )
  $('message').querySelector('video').src = link
  $('save').href = link
  $('save').download = name
}
$('export').onclick = async () => {
  if (!media || locked) return
  pause()
  locked = true
  const name = $('filename').title.replace(/\.[^.]+$/, '') + '-' + tc(a).replaceAll(':', '-') + '.mp4'
  const options = { start: a / fps, end: b / fps, sound: $('sound').checked, size: +$('size').value }
  dialog(
    '正在本地编码',
    '<p>仅导出 ' +
      tc(b - a) +
      ' 的选段，原片留在本机。</p><progress max="1"></progress><button id="cancel">取消导出</button>'
  )
  $('cancel').onclick = () => modal.close()
  const abort = new AbortController()
  let encoder
  cleanup = () => {
    encoder?.terminate()
    abort.abort()
    locked = false
  }
  function fail(msg) {
    encoder?.terminate()
    dialog('导出未完成', '<p></p><p>请尝试较短选段、降低分辨率或使用本地引擎。</p>')
    $('message').firstChild.textContent = msg
  }
  if (media.id) {
    try {
      const r = await fetch(sourceURL('export'), {
        method: 'POST',
        body: JSON.stringify(options),
        signal: abort.signal
      })
      if (!r.ok || r.headers.get('content-type') !== 'video/mp4') throw Error('FFmpeg 导出失败')
      const blob = await r.blob()
      if (!abort.signal.aborted) result(blob, name)
    } catch (e) {
      if (!abort.signal.aborted) fail(e.message)
    }
    return
  }
  encoder = worker()
  encoder.onerror = () => fail('编码器不可用')
  encoder.onmessage = ({ data }) => {
    if (data.error) return fail(data.error)
    if (data.result) {
      encoder.terminate()
      result(new Blob([data.result], { type: 'video/mp4' }), name)
    } else $('message').querySelector('progress').value = data.progress
  }
  encoder.postMessage({ action: 'encode', file, ...options })
}
function selection() {
  if (!media || locked) return
  const params = { file, src: a / fps, seconds: (b - a) / fps, info: media, sound: $('sound').checked }
  if (media.id)
    params.extract = async () => {
      const abort = new AbortController()
      locked = true
      const name = $('filename').title
      dialog(
        '准备本地选段',
        '<p>本地引擎正在从原片提取所选画面和原声，不会复制整部电影。</p><progress></progress><button id="stopCut">取消</button>'
      )
      $('stopCut').onclick = () => modal.close()
      cleanup = () => {
        abort.abort()
        locked = false
      }
      try {
        const r = await fetch(sourceURL('export'), {
          method: 'POST',
          signal: abort.signal,
          body: JSON.stringify({ start: a / fps, end: b / fps, sound: true, size: 0 })
        })
        if (!r.ok) throw Error('本地选段提取失败')
        const blob = await r.blob()
        return new File([blob], name, { type: 'video/mp4' })
      } finally {
        if (modal.open) modal.close()
      }
    }
  return params
}
function encode(params) {
  locked = true
  dialog(
    '正在合成',
    '<p>正在渲染画面并混合音轨</p><progress id="progress" max="1"></progress><output id="pct"></output><button id="cancel">取消</button>'
  )
  const w = new Worker('./render.js', { type: 'module' })
  cleanup = () => {
    w.terminate()
    locked = false
  }
  $('cancel').onclick = () => modal.close()
  function fail(text) {
    w.terminate()
    dialog('合成未完成', '<p></p>')
    $('message').firstChild.textContent = text
  }
  w.onerror = () => fail('浏览器编码失败，请尝试最新版 Chrome 或 Edge。')
  w.onmessage = ({ data }) => {
    if (data.error) return fail(data.error)
    if (data.saved) {
      w.terminate()
      dialog('合成已保存', '<p></p>')
      $('message').firstChild.textContent = params.handle.name
      return
    }
    if (data.result) {
      w.terminate()
      result(new Blob([data.result], { type: 'video/mp4' }), 'Clip-Studio-' + Date.now() + '.mp4')
    } else {
      $('progress').value = data.progress
      $('pct').textContent = Math.round(100 * data.progress) + '%'
    }
  }
  w.postMessage(params)
}
const studio = editor({
  pause,
  load: (file, demo) => (demo ? openFile(file, true) : importFile(file)),
  selection,
  encode,
  dialog,
  resume: () => {
    if (media) seek(at)
  }
})
$('export').disabled = true
if (token) nativeOpen(false)
else sample()
