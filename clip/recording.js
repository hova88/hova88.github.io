import { trackCapture } from './voice-track.js'
const dirName = 'clip-voice-v1'
const isTake = (name) => /^VO-[0-9a-f-]+\.wav$/i.test(name)
const filename = () => {
  const d = new Date()
  const local = new Date(d.getTime() - d.getTimezoneOffset() * 60000)
  return (
    'VO-' +
    local.toISOString().slice(0, 19).replaceAll('-', '').replace('T', '-').replaceAll(':', '') +
    '-' +
    crypto.randomUUID().slice(0, 8) +
    '.wav'
  )
}
export function wavHeader(samples, rate) {
  const data = new ArrayBuffer(44)
  const d = new DataView(data)
  const code = (at, s) => [...s].forEach((ch, i) => d.setUint8(at + i, ch.charCodeAt(0)))
  code(0, 'RIFF')
  d.setUint32(4, 36 + samples * 2, true)
  code(8, 'WAVEfmt ')
  d.setUint32(16, 16, true)
  d.setUint16(20, 1, true)
  d.setUint16(22, 1, true)
  d.setUint32(24, rate, true)
  d.setUint32(28, 2 * rate, true)
  d.setUint16(32, 2, true)
  d.setUint16(34, 16, true)
  code(36, 'data')
  d.setUint32(40, samples * 2, true)
  return data
}
const directory = async (create = false) =>
  (await navigator.storage.getDirectory()).getDirectoryHandle(dirName, { create })
export async function loadTake(ref) {
  if (!isTake(ref.name)) return
  try {
    const dir = await directory()
    const f = await (await dir.getFileHandle(ref.name)).getFile()
    if (f.size === ref.size && f.size > 44) return f
  } catch {}
}
export async function listTakes() {
  const takes = []
  try {
    const dir = await directory()
    for await (const item of dir.values()) {
      if (item.kind === 'file' && isTake(item.name)) {
        const f = await item.getFile()
        if (f.size > 44) takes.push(f)
      }
    }
  } catch {}
  return takes.sort((a, b) => b.lastModified - a.lastModified)
}
export async function removeTake(file) {
  if (!isTake(file.name)) throw Error('无法识别录音文件。')
  await (await directory()).removeEntry(file.name)
}
export function saveTake(file) {
  const url = URL.createObjectURL(file)
  const link = document.createElement('a')
  link.download = file.name
  link.href = url
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 30000)
}
export async function beginRecording({
  device,
  process,
  cache,
  signal,
  probe = false,
  onLevel,
  onMark,
  onLimit,
  onInterrupted
}) {
  if (!navigator.mediaDevices?.getUserMedia || !window.AudioContext)
    throw Error('浏览器无法使用麦克风。请使用 HTTPS 或本机工作台。')
  const context = new AudioContext({ sampleRate: 48000, latencyHint: 'playback' })
  const rate = context.sampleRate,
    name = filename()
  let stream,
    node,
    direct,
    dir,
    handle,
    writer,
    stopCallback,
    closing,
    failed,
    disposed = false
  let samples = 0,
    clipped = 0,
    gaps = 0,
    peak = 0,
    lastLevel = -Infinity,
    chain = Promise.resolve(),
    buffered = 0
  const signalPeaks = [],
    chunks = []
  let firstGap,
    wanted = 0,
    started
  let ceiling = 240000000
  const limit = () => samples * 2 >= ceiling
  function release() {
    if (disposed) return
    disposed = true
    direct?.close()
    stream?.getTracks().forEach((t) => t.stop())
    node?.disconnect()
    context.close().catch(() => {})
  }
  async function discard() {
    release()
    if (writer) {
      await writer.abort().catch(() => {})
      writer = null
    }
    if (handle) await dir.removeEntry(name).catch(() => {})
  }
  function flush() {
    if (!writer || !buffered) return
    const data = new Blob(chunks.splice(0))
    buffered = 0
    chain = chain
      .then(() => writer?.write(data))
      .catch((e) => {
        if (!failed) {
          failed = e
          onInterrupted('本地存储空间不足，请更换保存方式。')
        }
      })
  }
  try {
    const resume = context.resume()
    const media = navigator.mediaDevices.getUserMedia({
      audio: {
        sampleRate: { ideal: 48000 },
        channelCount: 1,
        echoCancellation: process,
        noiseSuppression: process,
        autoGainControl: false,
        ...(device ? { deviceId: { exact: device } } : {})
      },
      video: false
    })
    stream = await media
    signal.throwIfAborted()
    await resume
    signal.throwIfAborted()
    if (cache && !probe) {
      try {
        const space = await navigator.storage.estimate?.().catch(() => null)
        const available =
          space && Number.isFinite(space.quota - space.usage) ? space.quota - space.usage - 4e6 : 4000000000
        if (available < 2000000) throw Error('存储空间不足。')
        dir = await directory(true)
        handle = await dir.getFileHandle(name, { create: true })
        writer = await handle.createWritable()
        await writer.write(wavHeader(0, rate))
        ceiling = Math.min(4000000000, available)
      } catch {
        if (writer) await writer.abort().catch(() => {})
        if (handle) await dir.removeEntry(name).catch(() => {})
        writer = null
        handle = null
      }
    }
    signal.throwIfAborted()
    const receive = (data) => {
      if (data.gap) {
        firstGap ??= samples / rate
        gaps += data.gap
      }
      if (data.state === 'stop') {
        stopCallback?.()
        return
      }
      if (data.state === 'mark') {
        onMark?.(samples / rate)
        return
      }
      if (!data.pcm || disposed) return
      if (probe) {
        onLevel(0, data.peak, data.clipped)
        return
      }
      samples += data.pcm.length
      clipped += data.clipped
      peak = Math.max(peak, data.peak)
      signalPeaks.push(data.peak)
      chunks.push(data.pcm)
      buffered += data.pcm.byteLength
      if (buffered >= 131072) flush()
      if (samples - lastLevel >= rate / 60) {
        lastLevel = samples
        onLevel(samples / rate, data.peak, clipped)
      }
      if (!closing && limit()) onLimit()
    }
    const track = stream.getAudioTracks()[0]
    direct = trackCapture(track, rate, receive, onInterrupted)
    if (direct) await context.close()
    else {
      if (!context.audioWorklet) throw Error('请使用支持 AudioWorklet 的浏览器。')
      await context.audioWorklet.addModule(new URL('./voice-processor.js', import.meta.url))
      signal.throwIfAborted()
      node = new AudioWorkletNode(context, 'clip-voice-input', {
        numberOfInputs: 1,
        numberOfOutputs: 1,
        outputChannelCount: [1]
      })
      context.createMediaStreamSource(stream).connect(node)
      node.connect(context.destination)
      track.onended = () => {
        if (!disposed && !closing) onInterrupted('麦克风中断，已停止本次录音。')
      }
      node.onprocessorerror = () => onInterrupted('录音处理器中断。')
      node.port.onmessage = ({ data }) => receive(data)
    }
    if (track.readyState === 'ended') throw Error('输入设备已断开。')
  } catch (e) {
    await discard()
    throw e
  }
  function post(command) {
    if (command === 'start') started = performance.now()
    if ((command === 'stop' || command === 'pause') && started !== undefined) {
      wanted += (performance.now() - started) / 1000
      started = undefined
    }
    if (direct) direct.post(command)
    else node.port.postMessage(command)
  }
  async function complete() {
    let timer
    await new Promise((resolve) => {
      stopCallback = resolve
      post('stop')
      timer = setTimeout(resolve, 1800)
    })
    clearTimeout(timer)
    release()
    if (samples < rate * 0.08) throw Error('录音太短，请重新录制。')
    const header = wavHeader(samples, rate)
    let file
    if (writer) {
      flush()
      await chain
      if (failed) throw failed
      await writer.write({ type: 'write', position: 0, data: header })
      await writer.close()
      writer = null
      file = await handle.getFile()
    } else file = new File([header, ...chunks], name, { type: 'audio/wav' })
    const peaks = new Float32Array(1800)
    for (let i = 0; i < signalPeaks.length; i++) {
      const j = Math.floor((i * peaks.length) / signalPeaks.length)
      peaks[j] = Math.max(peaks[j], signalPeaks[i])
    }
    // Fill short-take waveform gaps rather than reducing the visible peaks
    // to just one pixel on a zoomed-out sequence.
    if (signalPeaks.length < peaks.length)
      for (let i = 0; i < peaks.length; i++)
        peaks[i] = signalPeaks[Math.floor((i * signalPeaks.length) / peaks.length)]
    return {
      file,
      rate,
      samples,
      seconds: samples / rate,
      peaks,
      peak,
      clipped,
      gaps,
      firstGap,
      drift: wanted - samples / rate,
      cached: !!handle
    }
  }
  return {
    rate,
    direct: !!direct,
    cached: !!writer,
    secondsLeft: Math.floor(ceiling / (rate * 2)),
    device: stream.getAudioTracks()[0].label,
    start: () => post('start'),
    pause: () => post('pause'),
    mark: () => post('mark'),
    finish: () =>
      (closing ??= complete().catch(async (e) => {
        await discard()
        throw e
      })),
    discard
  }
}

// Back up only the original takes used by this edit. A long take is piped
// directly into the chosen local folder and never materialized as a buffer.
// Commit the project last, after all of its recorded media has been saved.
export async function saveNarrationFolder(root, { json, takes, script, srt }, signal, progress = () => {}) {
  const stamp = new Date().toISOString().slice(0, 19).replace(/[-:]/g, '')
  const name = 'Clip-' + stamp + '-' + crypto.randomUUID().slice(0, 8)
  signal.throwIfAborted()
  const dir = await root.getDirectoryHandle(name, { create: true })
  async function put(file, data) {
    signal.throwIfAborted()
    progress(file)
    const dest = await dir.getFileHandle(file, { create: true })
    const content = typeof data === 'string' ? new Blob([data]) : data
    const output = await dest.createWritable()
    await content.stream().pipeTo(output, { signal })
    const result = await dest.getFile()
    if (result.size !== content.size) throw Error('写入不完整，请重新备份。')
  }
  for (const file of takes) {
    if (!isTake(file.name)) throw Error('录音文件名无效。')
    await put(file.name, file)
  }
  if (script?.trim()) await put('Script.txt', '\uFEFF' + script)
  if (srt) await put('Subtitles.srt', '\uFEFF' + srt)
  await put('Project.clip.json', json)
  return name
}
