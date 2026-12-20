import {
  Input,
  ALL_FORMATS,
  BlobSource,
  CanvasSink,
  AudioSampleSink,
  AudioSample,
  CanvasSource,
  AudioSampleSource,
  Output,
  Mp4OutputFormat,
  BufferTarget,
  StreamTarget,
  canEncodeAudio
} from '/assets/vendor/media.js'
import { active, end, length, gain, layout } from './model.js'

const rate = 48000
async function read(asset) {
  const input = new Input({ source: new BlobSource(asset.file), formats: ALL_FORMATS })
  const v = await input.getPrimaryVideoTrack(),
    a = await input.getPrimaryAudioTrack()
  const first = await (v || a).getFirstTimestamp()
  return { input, v, a, first }
}
async function analyze({ asset, start, duration, images }) {
  const { input, v, a, first } = await read(asset)
  const from = start + first
  try {
    if (images && v && (await v.canDecode())) {
      const sink = new CanvasSink(v, { width: 176, poolSize: 1 })
      const n = Math.min(8, Math.ceil(duration * 2))
      for (let i = 0; i < n; i++) {
        const item = await sink.getCanvas(from + (duration * (i + 0.25)) / n)
        if (item)
          postMessage({ thumbnail: await item.canvas.convertToBlob({ type: 'image/jpeg', quality: 0.78 }) })
      }
    }
    if (!a || duration > 600 || !(await a.canDecode())) return
    const peaks = new Float32Array(1800)
    const sink = new AudioSampleSink(a)
    for await (const sample of sink.samples(from, from + duration)) {
      const data = new Float32Array(sample.numberOfFrames)
      sample.copyTo(data, { planeIndex: 0, format: 'f32-planar' })
      const base = sample.timestamp - from,
        hz = sample.sampleRate
      sample.close()
      for (let i = 0; i < data.length; i += 8) {
        const j = Math.floor(((base + i / hz) * peaks.length) / duration)
        if (j >= 0 && j < peaks.length) peaks[j] = Math.max(peaks[j], Math.abs(data[i]))
      }
    }
    postMessage({ peaks })
  } finally {
    input.dispose()
  }
}

// Decode monotonically within each edit. Keep only the current audio packet
// and one video frame per active layer, even for long source files.
async function stream(asset, c, p, audible) {
  const { input, v, a, first } = await read(asset)
  const from = first + c.src
  let movie, sound
  if (c.track.startsWith('V') && !p.muted[c.track]) {
    if (!v || !(await v.canDecode())) throw Error('画面无法解码，请先用本地引擎截取该选段。')
    const times = function* () {
      for (let i = 0; i < c.len; i++) yield from + (i + 0.1) / p.fps
    }
    movie = new CanvasSink(v, { poolSize: 1 }).canvasesAtTimestamps(times())
  }
  if (audible && a) {
    if (!(await a.canDecode())) throw Error('音轨无法解码，请改用 WAV 或 AAC。')
    sound = new AudioSampleSink(a).samples(from, from + c.len / p.fps)
  }
  let packet
  async function next() {
    const { value: s } = await sound.next()
    if (!s) {
      packet = null
      return
    }
    const channels = []
    for (let k = 0; k < Math.min(2, s.numberOfChannels); k++) {
      const data = new Float32Array(s.numberOfFrames)
      s.copyTo(data, { planeIndex: k, format: 'f32-planar' })
      channels.push(data)
    }
    packet = {
      start: s.timestamp - from,
      rate: s.sampleRate,
      l: channels[0],
      r: channels[1] || channels[0],
      n: s.numberOfFrames
    }
    s.close()
  }
  return {
    async draw(ctx) {
      if (!movie) return
      const image = (await movie.next()).value?.canvas
      if (!image) throw Error('选段缺少可用画面，请将出点提前一帧。')
      ctx.globalAlpha = c.opacity / 100
      ctx.drawImage(image, ...layout(c, ctx.canvas.width, ctx.canvas.height, image.width, image.height))
      ctx.globalAlpha = 1
    },
    async mix(data, base) {
      if (!sound) return
      if (packet === undefined) await next()
      for (let i = 0; i < data.length / 2 && packet; i++) {
        const t = (base + i) / rate - c.at / p.fps
        while (packet && (t - packet.start) * packet.rate >= packet.n - 0.00001) await next()
        if (!packet || t < packet.start - 0.000001) continue
        const j = Math.max(0, (t - packet.start) * packet.rate),
          k = Math.floor(j),
          f = j - k
        const level = gain(p, c, ((base + i) * p.fps) / rate)
        const m = Math.min(k + 1, packet.n - 1)
        data[2 * i] += level * (packet.l[k] * (1 - f) + packet.l[m] * f)
        data[2 * i + 1] += level * (packet.r[k] * (1 - f) + packet.r[m] * f)
      }
    },
    async close() {
      await movie?.return()
      await sound?.return()
      input.dispose()
    }
  }
}

async function render({ p, assets, width, height, handle }) {
  const frames = length(p),
    fps = p.fps
  const hasSound = (c) => assets[c.asset].audio && !c.muted && c.gain > 0 && gain(p, c, c.at + c.len / 2) > 0
  const audio = p.clips.some(hasSound)
  const bitrate = Math.min(55e6, Math.max(2500000, width * height * 5))
  if (!handle && ((frames / fps) * (bitrate + 192000)) / 8 > 350e6)
    throw Error('合成预估超过 350 MB，请缩短选段或降低输出分辨率。')
  if (audio && !(await canEncodeAudio('aac'))) {
    const { registerAacEncoder } = await import('/assets/vendor/aac.js')
    registerAacEncoder()
  }
  const canvas = new OffscreenCanvas(width, height),
    ctx = canvas.getContext('2d', { alpha: false })
  const target = handle
      ? new StreamTarget(await handle.createWritable(), { chunked: true, chunkSize: 4194304 })
      : new BufferTarget(),
    out = new Output({ format: new Mp4OutputFormat(), target })
  const video = new CanvasSource(canvas, { codec: 'avc', bitrate, keyFrameInterval: 2 })
  out.addVideoTrack(video, { frameRate: fps })
  const music = audio ? new AudioSampleSource({ codec: 'aac', bitrate: 192000 }) : null
  if (audio) out.addAudioTrack(music)
  await out.start()
  const live = new Map()
  for (let i = 0; i < frames; i++) {
    ctx.fillStyle = '#000'
    ctx.fillRect(0, 0, width, height)
    const start = Math.round((i * rate) / fps),
      stop = Math.round(((i + 1) * rate) / fps)
    const data = audio ? new Float32Array((stop - start) * 2) : null
    for (const c of active(p, i).sort((a, b) => a.track.localeCompare(b.track))) {
      if (!live.has(c.id)) live.set(c.id, await stream(assets[c.asset], c, p, hasSound(c)))
      const layer = live.get(c.id)
      await layer.draw(ctx)
      if (audio) await layer.mix(data, start)
      if (i + 1 === end(c)) {
        await layer.close()
        live.delete(c.id)
      }
    }
    await video.add(i / fps, 1 / fps)
    if (audio) {
      for (let k = 0; k < data.length; k++) data[k] = Math.max(-1, Math.min(1, data[k]))
      const sample = new AudioSample({
        data,
        format: 'f32',
        numberOfChannels: 2,
        sampleRate: rate,
        timestamp: start / rate
      })
      await music.add(sample)
      sample.close()
    }
    if (i % 4 === 0) postMessage({ progress: (i + 1) / frames })
  }
  await out.finalize()
  if (handle) postMessage({ saved: true })
  else postMessage({ result: target.buffer }, [target.buffer])
}
onmessage = async ({ data }) => {
  try {
    if (data.asset) {
      await analyze(data)
      postMessage({ done: true })
    } else await render(data)
  } catch (e) {
    postMessage({ error: e.message })
  }
}
