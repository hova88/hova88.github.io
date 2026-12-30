import { clock as elapsed } from './subtitles.js'
import { sheetAsset } from './spread.js'
import { sampleReel, poster } from './reel.js?v=2.7.2'
import { editor } from './editor.js?v=2.7.2'
import { fileSize, fileType } from './delivery.js'
import * as bridge from './bridge.js'
import { icon } from './icons.js'
import { clamp, timecode, parsePosition, windowStart, minorTick } from './time.js'
const $ = (id) => document.getElementById(id)
const movie = document.querySelector('video'),
  modal = $('modal'),
  track = $('track')
const worker = () => new Worker('./media-worker.js?v=2.7.2', { type: 'module' })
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
const nativeCache = new Map()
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
  // A close event is queued, so a keyboard shortcut can reopen the dialog
  // before the previous close handler has run.
  if (!modal.open && cleanup) {
    cleanup()
    cleanup = null
  }
  $('title').textContent = title
  $('message').innerHTML = html
  if (!modal.open) modal.showModal()
}
$('close').onclick = () => modal.close()
modal.onclose = () => {
  if (modal.open) return
  cleanup?.()
  cleanup = null
  $('message').replaceChildren()
}
function help() {
  pause()
  studio.stop()
  dialog('快捷键', $('help').innerHTML)
}
$('keys').onclick = help
function jumpDialog(source, current, rate, limit, go) {
  if (!limit) return
  if (source) pause()
  else studio.stop()
  dialog(
    source ? '跳到原片时间码' : '跳到合成时间码',
    '<form id="jumpForm"><input id="jumpTime" aria-label="目标时间码" class="mono" autocomplete="off" spellcheck="false"><small>输入时:分:秒:帧，或播放器时间（如 49:32.500）。加 f 可直接输入帧号。</small><p id="jumpReport" class="report"></p><button class="primary" id="goTime">跳转</button></form>'
  )
  const input = $('jumpTime')
  input.value = timecode(current, rate)
  function preview() {
    const frame = parsePosition(input.value, rate)
    const ok = Number.isSafeInteger(frame) && frame >= 0 && frame < limit
    $('goTime').disabled = !ok
    $('jumpReport').textContent = ok
      ? timecode(frame, rate) + '  ·  第 ' + frame + ' 帧（从 0 起）  ·  ' + (frame / rate).toFixed(3) + ' s'
      : '请输入有效时间，最后一帧为 ' + timecode(limit - 1, rate)
    return ok ? frame : null
  }
  input.oninput = preview
  $('jumpForm').onsubmit = (e) => {
    e.preventDefault()
    const frame = preview()
    if (frame === null) return
    input.blur()
    modal.close()
    go(frame)
  }
  preview()
  input.focus()
  input.select()
}
$('clock').onclick = () => media && jumpDialog(true, at, fps, total, jump)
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
  const choose = () =>
    ($('download').href = 'https://hova88.github.io/clip/install/v2.3/ClipStudio-' + dl.value + '?v=2.7.2')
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
let awaitingSource, assisted
function resetSource() {
  awaitingSource?.()
  awaitingSource = null
  session++
  link?.abort()
  link = null
  pause()
  media = null
  reader?.terminate()
  assisted?.cancel()
  assisted = null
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
  $('skim').removeAttribute('src')
  if (previewURL) URL.revokeObjectURL(previewURL)
  previewURL = null
  for (const image of nativeCache.values()) image.close()
  nativeCache.clear()
  if (skimCache.length) skimCache.forEach((img) => img.close())
  else grid.forEach((img) => img.close())
  skimCache = []
  lastImage = null
  grid = []
  $('thumbStatus').hidden = true
  peaks = null
  revision++
  base = 0
  at = 0
  offset = 0
  drag = null
  $('noMedia').hidden = true
  $('sourceCC').hidden = true
  $('zoom').value = 0
  $('export').disabled = true
  notice('正在读取本地索引…', 0)
  return session
}
function setup(info, name, demo = false) {
  media = info
  setSourceControls(true)
  if (info.id && file && typeof VideoDecoder !== 'undefined') assisted = previewDecoder(file)
  fps = info.fps
  total = Math.max(1, Math.round(info.seconds * fps))
  span = total
  demo = !!demo
  const legacy = demo && name === 'Afterglow.mp4'
  a = legacy ? 72 : 0
  b = legacy ? 288 : Math.min(total, Math.round(15 * fps))
  at = legacy ? 120 : 0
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
function setSourceControls(ready) {
  for (const id of ['controls', 'trimPanel', 'timeline']) $(id).inert = !ready
  $('trim').classList.toggle('emptySource', !ready)
}
function failed(reason) {
  notice(reason + '。请检查文件或使用本地引擎。', 0)
}
function acceptPreview(data) {
  if (data.id !== revision) {
    data.bitmap?.close()
    return
  }
  if (data.thumbnailsDone) {
    thumbStatus(true)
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
// When the browser supports the codec, let WebCodecs populate the scrub
// cache. FFmpeg still handles accurate stills, playback and native exports.
function previewDecoder(file) {
  const decoder = worker()
  const source = session
  let settle,
    closed = false
  const ready = new Promise((resolve) => {
    settle = resolve
  })
  function cancel() {
    closed = true
    clearTimeout(timer)
    decoder.terminate()
    settle(false)
  }
  function fallback() {
    if (closed) return
    const loaded = assisted?.started
    cancel()
    if (source === session) {
      assisted = null
      if (loaded) loadGrid()
    }
  }
  const timer = setTimeout(fallback, 1800)
  decoder.onerror = fallback
  decoder.onmessage = ({ data }) => {
    if (closed || source !== session) {
      data.bitmap?.close()
      return
    }
    if (data.supported !== undefined) {
      if (!data.supported) {
        fallback()
        return
      }
      clearTimeout(timer)
      settle(true)
    } else if (data.fallback || data.error) {
      if (data.id === undefined || data.id === revision) fallback()
    } else acceptPreview(data)
  }
  decoder.postMessage({ action: 'decoder', file })
  return { ready, decoder, cancel, started: false }
}
async function openFile(blob, demo = false) {
  if (locked) return
  const id = resetSource()
  file = blob
  reader = worker()
  const ready = new Promise((resolve) => {
    awaitingSource = resolve
  })
  reader.onerror = () => {
    if (id === session) {
      failed('当前浏览器不支持媒体处理')
      awaitingSource?.()
    }
  }
  reader.onmessage = ({ data }) => {
    if (id !== session) return
    if (data.error) {
      awaitingSource?.()
      return failed(data.error)
    }
    if (data.info) {
      awaitingSource?.()
      if (!(data.info.seconds > 0 && Number.isFinite(data.info.seconds))) return failed('无法读取时长')
      setup(data.info, blob.name, demo)
      return
    }
    acceptPreview(data)
  }
  movie.src = url = URL.createObjectURL(blob)
  reader.postMessage({ action: 'inspect', file })
  await ready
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
  if (!e.dataTransfer.types.includes('Files')) return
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
    studio.drop(e.dataTransfer)
  }
}

// During rapid scrubbing show the nearest cached still immediately. Only the
// last seek reaches the full-resolution decoder once the pointer settles.
function cachedPreview(frame) {
  const f = fraction(frame)
  const index = clamp(Math.floor(f * grid.length), 0, grid.length - 1)
  let image = skimCache[Math.floor(f * skimCache.length)] || grid[index]
  if (!media.id || (assisted?.started && image)) return image
  let distance = image ? Math.abs((index + 0.5) / grid.length - f) * span : span * 0.16
  for (const [n, bitmap] of nativeCache) {
    if (Math.abs(n - frame) < distance) {
      distance = Math.abs(n - frame)
      image = bitmap
    }
  }
  return image
}
function displayPreview(image) {
  if (!image || (lastImage === image && !$('quick').hidden)) return
  lastImage = image
  const canvas = $('quick')
  if (canvas.width !== image.width || canvas.height !== image.height) {
    canvas.width = image.width
    canvas.height = image.height
  }
  canvas.getContext('2d').drawImage(image, 0, 0)
  canvas.hidden = false
}
function seek(n, fast = false) {
  if (!media) return
  at = clamp(Math.round(n), 0, total - 1)
  if (!fast && (at < offset || at >= offset + span)) center(at)
  update(true)
  clearTimeout(seekTimer)
  stillRequest?.abort()
  if (fast) {
    const img = cachedPreview(at)
    displayPreview(img)
    if (performance.now() - skimTime > 120) {
      skimTime = performance.now()
      if (media.id && !skimRequest && (!assisted?.started || !img)) skimNative(at)
      else if (!media.id && !movie.seeking && !img && movie.fastSeek) movie.fastSeek(at / fps)
    }
    // A 4K seek can occupy the decoder for several frames. Short gaps
    // between pointer events under load aren't a request for a full decode.
    // Keep the skim cache visible until a deliberate hold or pointer release.
    const wait = media.width * media.height > 1920 * 1080 ? 450 : media.id ? 260 : 110
    seekTimer = setTimeout(() => seek(at), wait)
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
  if (nativeCache.has(frame)) return
  const req = (skimRequest = new AbortController())
  try {
    const response = await fetch(sourceURL('thumb', frame / fps), { signal: req.signal })
    if (!response.ok) return
    const img = await createImageBitmap(await response.blob())
    if (req.signal.aborted) {
      img.close()
      return
    }
    nativeCache.set(frame, img)
    if (nativeCache.size > 48) {
      const key = nativeCache.keys().next().value
      nativeCache.get(key).close()
      nativeCache.delete(key)
    }
    if (drag) displayPreview(cachedPreview(at))
  } catch {
  } finally {
    if (skimRequest === req) skimRequest = null
  }
}
movie.onerror = () => {
  if (media && movie.hasAttribute('src')) failed('无法播放此编码')
}
async function nativeStill() {
  stillRequest?.abort()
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
  } finally {
    if (stillRequest === req) stillRequest = null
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
$('sound').onchange = () =>
  ($('format').textContent = $('sound').checked ? 'MP4 / H.264 / AAC' : 'MP4 / H.264')
let trackPixels = 0
function sourceHandles() {
  if (!trackPixels) return
  const range = $('selection')
  range.classList.toggle('narrowRange', ((b - a) / span) * trackPixels < 32)
  range.toggleAttribute('data-start', fraction(a) * trackPixels < 15)
  range.toggleAttribute('data-stop', (1 - fraction(b)) * trackPixels < 15)
  $('left').hidden = a < offset || a >= offset + span
  $('right').hidden = b <= offset || b > offset + span
}
function update(cursorOnly = false) {
  studio.tick(at / fps)
  $('clock').textContent = tc(at)
  const showElapsed = !!media && !Number.isInteger(fps)
  $('elapsed').hidden = !showElapsed
  if (showElapsed) $('elapsed').textContent = elapsed(at / fps)
  $('head').style.left = fraction(at) * 100 + '%'
  $('overview').lastChild.style.left = (at / total) * 100 + '%'
  if (cursorOnly) return
  studio.remember(a, b, autoOut, offset, span, fps)
  if (document.activeElement !== $('in')) $('in').value = tc(a)
  if (document.activeElement !== $('out')) $('out').value = tc(b)
  $('length').textContent = tc(b - a)
  $('selection').style.left = fraction(a) * 100 + '%'
  $('selection').style.width = ((b - a) / span) * 100 + '%'
  sourceHandles()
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
$('newRange').onclick = () => {
  if (!media) return
  pause()
  a = at
  b = Math.min(total, a + Math.round(fps * 15))
  autoOut = true
  update()
  notice('新入点 ' + tc(a) + ' · 按 O 设出点，B 收藏')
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
    if (e.key === 'Escape') el.value = tc(side === 'in' ? a : b)
    if (e.key === 'Enter' || e.key === 'Escape') el.blur()
    if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
      e.preventDefault()
      const n = parsePosition(el.value, fps)
      const delta = (e.key === 'ArrowUp' ? 1 : -1) * (e.shiftKey ? 10 : 1)
      if (Number.isFinite(n)) el.value = tc(clamp(n + delta, 0, total))
    }
  }
  el.onblur = () => {
    const f = parsePosition(el.value, fps)
    if (f === (side === 'in' ? a : b)) el.value = tc(f)
    else if (Number.isSafeInteger(f) && f <= total) mark(side, f, true)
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
function thumbStatus(done = false) {
  const n = grid.filter(Boolean).length
  $('thumbStatus').hidden = !media || !grid.length
  $('thumbStatus').classList.toggle('complete', n === grid.length)
  $('thumbStatus').dataset.short = (done && n !== grid.length ? '部分缺失 ' : '') + n + '/' + grid.length
  const mode =
    span === grid.length
      ? '逐帧缩略图'
      : span / fps > 60 && (!media?.id || assisted?.started)
        ? '关键帧预览'
        : '缩略图'
  $('thumbStatus').title = '拖动时显示缓存预览，松手后按播放头位置解码。'
  $('thumbStatus').textContent =
    n === grid.length ? mode + '就绪' : (done ? '部分缩略图不可用 ' : '加载缩略图 ') + n + ' / ' + grid.length
}
function drawFilm() {
  const { g, w, h } = ctx('film')
  if (!w || !h || !grid.length) return
  const width = w / grid.length
  for (let i = 0; i < grid.length; i++) {
    const img = grid[i]
    if (!img) {
      g.fillStyle = i % 2 ? '#252730' : '#292b36'
      g.fillRect(i * width, 0, width - 1, h)
      continue
    }
    const sw = Math.min(img.width, (img.height * width) / h)
    g.drawImage(img, (img.width - sw) / 2, 0, sw, img.height, i * width, 0, Math.ceil(width) - 1, h)
  }
  thumbStatus()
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
  trackPixels = w
  sourceHandles()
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
    const minor = minorTick(step)
    for (let j = 0; j < step; j += minor) {
      g.fillStyle = j ? '#41454e' : '#878b95'
      g.fillRect(Math.round(x + (j / span) * w), h, 1, j ? -5 : -11)
    }
  }
  drawFilm()
  drawWave()
}
let resumeGrid
function waitUntilSource(signal) {
  return new Promise((resolve) => {
    function wake() {
      signal.removeEventListener('abort', wake)
      resumeGrid = null
      resolve()
    }
    resumeGrid = wake
    signal.addEventListener('abort', wake, { once: true })
  })
}
async function loadGrid() {
  if (!media) return
  const count =
      span <= 24 && track.clientWidth / span >= 32
        ? span
        : Math.min(span, clamp(Math.ceil(track.clientWidth / 105), 6, 24)),
    id = ++revision
  if (skimCache.length) skimCache.forEach((img) => img.close())
  else grid.forEach((img) => img.close())
  skimCache = []
  lastImage = null
  grid = new Array(count)
  peaks = null
  paint()
  if (!media.id) {
    reader.postMessage({
      action: 'view',
      start: offset / fps,
      span: span / fps,
      framesInView: span,
      count,
      id
    })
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
  const assist = assisted
  if (assist && (await assist.ready)) {
    if (id !== revision || signal.aborted || assist !== assisted) return
    assist.started = true
    assist.decoder.postMessage({
      action: 'assisted',
      start: offset / fps,
      span: span / fps,
      framesInView: span,
      count,
      id
    })
    return
  }
  // Fill the whole ruler progressively. Leave decoder and range requests
  // to the playhead while it is moving or seeking to an exact frame.
  const order = [0, count - 1]
  for (let stride = 2; stride < count * 2; stride *= 2) {
    for (let i = 1; i < stride; i += 2) order.push(Math.round((i * (count - 1)) / stride))
  }
  for (const i of new Set(order)) {
    while (id === revision && !signal.aborted && (drag || playing || stillRequest || studio.editing())) {
      if (studio.editing()) await waitUntilSource(signal)
      else await new Promise((resolve) => setTimeout(resolve, 75))
    }
    if (id !== revision || signal.aborted) return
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
  if (id === revision && !signal.aborted) thumbStatus(true)
}
function center(n, start = Math.round(n - span / 2)) {
  offset = clamp(start, 0, total - span)
  // A thumbnail belongs to its original viewport. Never show it beneath a
  // new ruler while the debounced decoder is still catching up.
  revision++
  thumbRequest?.abort()
  if (skimCache.length) skimCache.forEach((img) => img.close())
  else grid.forEach((img) => img.close())
  grid = []
  peaks = lastImage = null
  skimCache = []
  $('thumbStatus').hidden = false
  $('thumbStatus').classList.remove('complete')
  $('thumbStatus').dataset.short = '准备中'
  $('thumbStatus').textContent = '准备缩略图…'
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
  const next = Math.max(1, Math.round(total / Math.max(1, total / 16) ** Number($('zoom').value)))
  if (next === span) return
  const start = windowStart(at, offset, span, next, total)
  span = next
  center(at, start)
}
$('zoom').oninput = (e) => zoom(+e.target.value)
$('minus').onclick = () => zoom(+$('zoom').value - 0.15)
$('plus').onclick = () => zoom(+$('zoom').value + 0.15)
$('fit').onclick = () => zoom(0)
new ResizeObserver(paint).observe(track)
// Background keyframes fill the skim cache after every visible tile has
// been drawn. Give an active UHD scrub priority over that second pass.
function scrubPriority(busy) {
  if (!media || media.width * media.height <= 1920 * 1080) return
  const decoder = media.id ? assisted?.decoder : reader
  decoder?.postMessage({ action: 'scrubbing', busy })
}
for (const el of [track, $('overview')]) {
  let rect
  function move(e) {
    if (!drag || !rect) return
    const pos = clamp((e.clientX - rect.left) / rect.width, 0, 1)
    const n = Math.round(offset + span * pos + dragDelta)
    if (el !== track) {
      if (span < total) center(total * pos)
      seek(total * pos, true)
    } else if (drag === 'left') mark('in', Math.min(n, b - 1), true, true)
    else if (drag === 'right') mark('out', Math.max(n, a + 1), true, true)
    else seek(n, true)
  }
  el.onpointerdown = (e) => {
    if (!media || drag || e.button !== 0) return
    rect = el.getBoundingClientRect()
    scrubPriority(true)
    pause()
    dragDelta = 0
    drag = e.target.id || 'cursor'
    track.dataset.drag = drag
    if (drag === 'left' || drag === 'right') {
      dragDelta = (drag === 'left' ? a : b) - (offset + (span * (e.clientX - rect.left)) / rect.width)
    }
    el.setPointerCapture(e.pointerId)
    move(e)
  }
  el.onpointermove = (e) => {
    if (el.hasPointerCapture(e.pointerId)) move(e)
  }
  el.onlostpointercapture = () => {
    rect = null
    drag = null
    delete track.dataset.drag
    seek(at)
    scrubPriority(false)
  }
}
document.onkeydown = (e) => {
  if (modal.open) return
  if (studio.shortcuts(e)) {
    e.preventDefault()
    return
  }
  if (
    studio.editing() ||
    e.ctrlKey ||
    e.metaKey ||
    e.altKey ||
    (e.target.matches('input,select,textarea') && !modal.contains(e.target))
  )
    return
  const id = {
    ' ': 'play',
    ArrowLeft: 'back',
    ArrowRight: 'next',
    g: 'clock',
    n: 'newRange',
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
function encode({ batch, ...params }) {
  locked = true
  dialog(
    batch
      ? '正在分章导出'
      : params.still !== undefined
        ? '正在生成画面'
        : params.master
          ? '正在写入无损母版'
          : '正在合成',
    '<p id="exportLabel">正在渲染画面并混合音轨</p><progress id="progress" max="1"></progress><output id="pct"></output><button id="cancel">取消</button>'
  )
  const w = new Worker('./render.js?v=2.7.2', { type: 'module' })
  const ctrl = new AbortController()
  let closed = false,
    queue
  cleanup = () => {
    closed = true
    ctrl.abort()
    w.terminate()
    locked = false
  }
  $('cancel').onclick = () => {
    if (!queue) return modal.close()
    const { folder, index } = queue
    cleanup()
    dialog('已停止分章导出', '<p id="batchStopped"></p>')
    $('batchStopped').textContent =
      '已保留 ' + index + ' 个完成的章节 · ' + folder.name + '。再次导出时可选择剩余章节。'
  }
  function fail(text) {
    if (closed || !modal.open) return
    w.terminate()
    queue?.tidy()
    if (queue)
      text +=
        ' 已完成 ' + queue.index + ' 章，保存在“' + queue.folder.name + '”。请检查本章文件后再导出剩余章节。'
    dialog('合成未完成', '<p></p>')
    $('message').firstChild.textContent = text
  }
  async function advance() {
    try {
      if (!queue) {
        const { chapterWriter } = await import('./chapter-export.js')
        queue = await chapterWriter(batch, params.p.fps, params.master, ctrl.signal)
      } else if (await queue.finish()) {
        if (closed || !modal.open) return
        w.terminate()
        dialog(
          '分章导出完成',
          '<strong id="savedName"></strong><small id="savedInfo"></small><button id="locateSaved">打开所在文件夹（系统选择器）</button><small id="savedHelp"></small>'
        )
        $('savedName').textContent = [batch.dir.name, queue.folder.name].filter(Boolean).join(' / ')
        $('savedInfo').textContent =
          params.width +
          ' × ' +
          params.height +
          ' · ' +
          queue.total +
          (params.master ? ' 个无损 MOV' : ' 个 MP4') +
          ' · ' +
          queue.srt +
          ' 份单章 SRT'
        $('locateSaved').hidden = typeof window.showOpenFilePicker !== 'function'
        $('locateSaved').onclick = async (e) => {
          const button = e.currentTarget
          try {
            await window.showOpenFilePicker({ startIn: queue.folder })
          } catch (error) {
            if (button.isConnected && error.name !== 'AbortError')
              $('savedHelp').textContent = '请在所选位置查找上方子文件夹。'
          }
        }
        return
      }
      if (closed || !modal.open) return
      $('exportLabel').textContent = queue.label
      const job = await queue.start()
      if (!closed && modal.open) w.postMessage({ ...params, ...job })
    } catch (error) {
      fail('未能写入分章文件，请核对保存权限和磁盘空间。' + error.message)
    }
  }
  w.onerror = () => fail('浏览器编码失败，请尝试最新版 Chrome 或 Edge。')
  w.onmessage = ({ data }) => {
    if (data.requestPage) {
      const { page, options } = data.requestPage
      import('./page-source.js')
        .then(({ rasterPage }) => rasterPage(sheetAsset(params.assets, data.requestPage).file, page, options))
        .then((image) => {
          if (closed) image.close()
          else w.postMessage({ pageResult: { image } }, [image])
        })
        .catch((e) => {
          if (!closed) w.postMessage({ pageResult: { error: '第 ' + page + ' 页读取失败。' + e.message } })
        })
      return
    }
    if (data.error) return fail(data.error)
    if (data.image) {
      w.terminate()
      const link = URL.createObjectURL(data.image)
      cleanup = () => {
        URL.revokeObjectURL(link)
        locked = false
      }
      dialog(
        '当前帧 · PNG',
        '<img id="framePreview" alt="合成帧"><a class="primary" id="save">保存图片到本机</a>'
      )
      $('framePreview').src = $('save').href = link
      $('save').download = 'Frame-' + params.still + '.png'
      return
    }
    if (data.saved) {
      if (batch) return advance()
      w.terminate()
      // Web File System handles intentionally hide absolute paths. A native
      // picker with a file startIn opens its parent without reading a directory.
      dialog(
        '合成已保存',
        '<strong id="savedName"></strong><small id="savedInfo"></small><button id="viewSaved" class="primary">播放已保存文件</button><button id="locateSaved">打开所在文件夹（系统选择器）</button><small id="savedHelp"></small>'
      )
      const handle = params.handle
      $('savedName').textContent = handle.name
      $('savedInfo').textContent =
        params.width +
        ' × ' +
        params.height +
        (params.master
          ? ' · 无损 MOV · ' + fileSize(data.bytes) + '。请用 VLC 或支持 QuickTime Animation 的软件打开。'
          : ' · 已写入你选择的本机文件夹')
      $('viewSaved').hidden = !!params.master
      $('locateSaved').classList.toggle('primary', !!params.master)
      $('locateSaved').hidden = typeof window.showOpenFilePicker !== 'function'
      $('savedHelp').textContent = $('locateSaved').hidden
        ? '浏览器不提供完整路径，请在刚才选择的文件夹中查找。'
        : '浏览器隐藏完整路径。可在系统文件选择器中查看所在目录，查看后取消即可。'
      $('locateSaved').onclick = async () => {
        try {
          await window.showOpenFilePicker({
            startIn: handle,
            types: [fileType(params.master)]
          })
        } catch (e) {
          if (e.name !== 'AbortError' && $('savedHelp'))
            $('savedHelp').textContent = '系统选择器无法定位该文件，请根据上方文件名查找。'
        }
      }
      $('viewSaved').onclick = async (e) => {
        const button = e.currentTarget
        try {
          const file = await handle.getFile()
          if (!button.isConnected) return
          const video = document.createElement('video')
          video.controls = true
          video.playsInline = true
          const src = URL.createObjectURL(file)
          const release = cleanup
          cleanup = () => {
            URL.revokeObjectURL(src)
            release()
          }
          video.src = src
          button.replaceWith(video)
          video.play().catch(() => {})
        } catch {
          if (button.isConnected) $('savedHelp').textContent = '无法重新读取已保存的文件，请在本机打开。'
        }
      }
      return
    }
    if (data.result) {
      w.terminate()
      result(
        new Blob([data.result], { type: 'video/mp4' }),
        params.name || 'Clip-Studio-' + Date.now() + '.mp4'
      )
    } else {
      const progress = queue ? queue.progress(data.progress) : data.progress
      $('progress').value = progress
      $('pct').textContent =
        Math.round(100 * progress) + '%' + (data.bytes ? '  ·  ' + fileSize(data.bytes) : '')
    }
  }
  if (batch) advance()
  else w.postMessage(params)
}
const studio = editor({
  pause,
  empty: () => {
    resetSource()
    setSourceControls(false)
    $('filename').lastChild.textContent = '原片监看'
    $('filename').title = ''
    $('sample').hidden = true
    $('spec').textContent = ''
    $('sourceCC').hidden = true
    $('noMedia').hidden = false
    notice('')
    a = b = at = 0
    total = span = 1
    $('duration').textContent = tc(0)
    update()
    paint()
  },
  load: (file, demo) => (demo ? openFile(file, true) : importFile(file)),
  jumpDialog,
  review: () => {
    fitClip()
    start(true)
  },
  sourceRange(from, to, cursor = from) {
    if (!media) return
    resumeGrid?.()
    if (from >= total / fps || (to !== undefined && to <= 0))
      return notice('这句台词不在影片时间内，请检查字幕偏移。')
    pause()
    notice('')
    const start = clamp(Math.round(from * fps), 0, total - 1)
    if (to !== undefined) {
      a = start
      b = clamp(Math.round(to * fps), a + 1, total)
      autoOut = false
      update()
    }
    seek(clamp(Math.round(cursor * fps), start, total - 1))
  },
  selection,
  encode,
  dialog,
  resume: () => {
    resumeGrid?.()
    if (media) seek(at)
  }
})
$('export').disabled = true
setSourceControls(false)
const source = new URLSearchParams(location.search).get('source')
$('coverNote').hidden = true
if (token) nativeOpen(false)
else if (source === 'comic') studio.startComic()
else if (source === 'afterglow') sample()
else if (source === 'blank') studio.startClean()
else {
  const reel = sampleReel(source === 'coast', source === 'prologue')
  if (source === 'coast') movie.poster = poster(reel.media[reel.index][0])
  else if (!movie.poster) movie.poster = './ink-cover.jpg'
  $('filename').lastChild.textContent = reel.name
  $('sample').hidden = false
  studio.startDemo(reel)
}
