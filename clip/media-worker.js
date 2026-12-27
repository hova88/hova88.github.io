import {
  Input,
  BlobSource,
  ALL_FORMATS,
  CanvasSink,
  EncodedPacketSink,
  AudioSampleSink,
  Conversion,
  Output,
  Mp4OutputFormat,
  BufferTarget,
  canEncodeAudio
} from '/assets/vendor/media.js'

let source,
  video,
  audio,
  frames,
  packets,
  first,
  revision = 0
async function openSource(file) {
  source = new Input({ source: new BlobSource(file), formats: ALL_FORMATS })
  video = await source.getPrimaryVideoTrack()
  if (!video) throw Error('找不到视频轨道')
  first = await video.getFirstTimestamp()
  packets = new EncodedPacketSink(video)
}
async function inspect(file) {
  await openSource(file)
  audio = await source.getPrimaryAudioTrack()
  const stats = await video.computePacketStats(120)
  // Millisecond timebases (notably Matroska) round individual frame durations.
  const raw = stats.averagePacketRate
  const fps =
    [24000 / 1001, 24, 25, 30000 / 1001, 30, 48, 50, 60000 / 1001, 60, 120].find(
      (rate) => Math.abs(1 / raw - 1 / rate) < 0.000008
    ) ?? raw
  if (!Number.isFinite(fps) || fps <= 0) throw Error('无法解析帧率')
  const end = (await video.getDurationFromMetadata()) ?? (await video.computeDuration())
  return {
    fps,
    seconds: end - first,
    width: await video.getDisplayWidth(),
    height: await video.getDisplayHeight(),
    audio: !!audio,
    codec: await video.getCodec()
  }
}

let resumeSkim, skimPaused
function setScrubbing(busy) {
  if (busy) {
    skimPaused ??= new Promise((resolve) => {
      resumeSkim = resolve
    })
  } else {
    resumeSkim?.()
    resumeSkim = skimPaused = null
  }
}
async function thumbnails({ start, span, framesInView, count, id }) {
  revision = id
  frames ??= new CanvasSink(video, { width: 384, poolSize: 1 })
  const meta = { metadataOnly: true }
  // Decode local windows in order. For long films, give every tile a
  // keyframe first, then fill the remaining positions at low resolution.
  // 24 tiles x 5 samples x 384x216 RGBA stays below 40 MB for 16:9.
  // At frame zoom every tile can already represent a distinct frame.
  // Do not decode that frame five times for the hover cache.
  const stride = (span <= 30 || span > 60) && framesInView >= count * 5 ? 5 : 1
  const n = count * stride
  const all = Array.from({ length: n }, (_, i) => i)
  let received = false
  async function draw(indices, extra = false) {
    const times = []
    for (const i of indices) {
      if (revision !== id) return
      let time = first + start + (span * (i + 0.5)) / n
      if (span > 60) time = (await packets.getKeyPacket(time, meta))?.timestamp ?? time
      times.push(time)
    }
    let cursor = 0
    for await (const item of frames.canvasesAtTimestamps(times)) {
      if (extra && skimPaused) await skimPaused
      if (id !== revision) return
      const i = indices[cursor++]
      if (!item) continue
      const bitmap = await createImageBitmap(item.canvas)
      received = true
      postMessage({ id, i, bitmap, stride }, [bitmap])
    }
  }
  const mid = Math.floor(stride / 2)
  if (span > 60) {
    await draw(all.filter((i) => i % stride === mid))
    const rest = all.filter((i) => i % stride !== mid)
    for (let i = 0; i < rest.length && id === revision; i += 12) {
      if (skimPaused) await skimPaused
      if (id === revision) await draw(rest.slice(i, i + 12), true)
    }
  } else await draw(all)
  return received
}

// Decode audio only for short visible windows, never scan a whole feature film.
async function waveform({ start, span, id }) {
  if (!audio || span > 90 || !(await audio.canDecode())) return
  const peaks = new Float32Array(1500)
  const sink = new AudioSampleSink(audio)
  for await (const buffer of sink.samples(first + start, first + start + span)) {
    if (id !== revision) {
      buffer.close()
      return
    }
    const { timestamp } = buffer
    const channel = new Float32Array(buffer.numberOfFrames)
    buffer.copyTo(channel, { planeIndex: 0, format: 'f32-planar' })
    for (let j = 0; j < channel.length; j += 4) {
      const k = Math.floor(((timestamp - first - start + j / buffer.sampleRate) / span) * peaks.length)
      peaks[k] = Math.max(peaks[k], Math.abs(channel[j]))
    }
    buffer.close()
  }
  postMessage({ id, peaks })
}

async function encode({ file, start, end, size, sound }) {
  const info = await inspect(file)
  if (sound && audio && !(await canEncodeAudio('aac'))) {
    const { registerAacEncoder } = await import('/assets/vendor/aac.js')
    registerAacEncoder()
  }
  const target = new BufferTarget()
  const output = new Output({ format: new Mp4OutputFormat(), target })
  const scale = size ? Math.min(1, size / info.height) : 1
  const width = 2 * Math.round((info.width * scale) / 2),
    height = 2 * Math.round((info.height * scale) / 2)
  // Resolve against packet PTS to avoid including a neighbouring frame due
  // to floating-point rounding at fractional frame rates.
  const snap = async (t) =>
    (await packets.getPacket(first + t + 0.25 / info.fps, { metadataOnly: true }))?.timestamp ?? first + t
  const from = await snap(start)
  const to = end >= info.seconds - 0.5 / info.fps ? first + info.seconds : await snap(end)
  if (!(to > from)) throw Error('请选择至少一帧')
  const bitrate = Math.max(2e6, Math.min(55e6, width * height * 5))
  if (((to - from) * (bitrate + 192000)) / 8 > 350e6)
    throw Error('选段较大，请缩短范围、降低分辨率或使用本地引擎。')
  const conversion = await Conversion.init({
    input: source,
    output,
    tracks: 'primary',
    trim: { start: from, end: to },
    video: { codec: 'avc', width, height, fit: 'fill', bitrate, forceTranscode: true },
    audio: sound
      ? { codec: 'aac', numberOfChannels: 2, bitrate: 192000, forceTranscode: true }
      : { discard: true }
  })
  if (
    !conversion.isValid ||
    !conversion.utilizedTracks.includes(video) ||
    (sound && audio && !conversion.utilizedTracks.includes(audio))
  )
    throw Error('当前浏览器缺少编码器，请使用本地引擎。')
  conversion.onProgress = (progress) => postMessage({ progress })
  await conversion.execute()
  postMessage({ result: target.buffer }, [target.buffer])
}

onmessage = async ({ data }) => {
  try {
    if (data.action === 'scrubbing') return setScrubbing(data.busy)
    if (data.action === 'decoder') {
      await openSource(data.file)
      postMessage({ supported: await video.canDecode() })
    }
    if (data.action === 'assisted') {
      const received = await thumbnails(data)
      if (revision === data.id)
        postMessage(received ? { id: data.id, thumbnailsDone: true } : { id: data.id, fallback: true })
    }
    if (data.action === 'inspect') postMessage({ info: await inspect(data.file) })
    if (data.action === 'view') {
      await Promise.allSettled([thumbnails(data), waveform(data)])
      if (revision === data.id) postMessage({ id: data.id, thumbnailsDone: true })
    }
    if (data.action === 'encode') await encode(data)
  } catch (e) {
    postMessage({ id: data.id, error: e.message })
  }
}
