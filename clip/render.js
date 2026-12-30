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
import { matteSurface } from './page-matte.js'
import { end, length, gain, musicEnvelope, layout, pageLayout, tracks } from './model.js?v=2.7.1'
import { alpha, letters, overlay, place, textSurface, bitRate } from './art.js?v=2.7.1'
import { poseAt, maxZoom } from './motion.js'
import { previewMB, audibleSource } from './delivery.js'
import { gradingSurface, hasGrade } from './color.js'
import { readVoiceEnvelope } from './voice-wave.js'

const rate = 48000
// A folder can hold many large films. Read only metadata and a single
// keyframe per visible tile, without walking the timeline or audio.
async function poster(file) {
  const input = new Input({ source: new BlobSource(file), formats: ALL_FORMATS })
  try {
    const v = await input.getPrimaryVideoTrack()
    if (!v) return
    const first = await v.getFirstTimestamp()
    const stop = await v.getDurationFromMetadata()
    const duration = stop > first && Number.isFinite(stop) ? stop - first : 0
    postMessage({ info: { width: await v.getDisplayWidth(), height: await v.getDisplayHeight(), duration } })
    if (!(await v.canDecode())) return
    const sink = new CanvasSink(v, { width: 236, poolSize: 1 })
    const item = await sink.getCanvas(first)
    if (item) postMessage({ poster: await item.canvas.convertToBlob({ type: 'image/jpeg', quality: 0.82 }) })
  } finally {
    input.dispose()
  }
}
async function read(asset) {
  const input = new Input({ source: new BlobSource(asset.file), formats: ALL_FORMATS })
  const v = await input.getPrimaryVideoTrack(),
    a = await input.getPrimaryAudioTrack()
  // An audio-only AAC file can start with a negative timestamp for
  // encoder priming. HTMLMediaElement treats 0 as the start of the edit.
  // Keeping that priming in the mix delays each music cue by a whole packet.
  const first = v ? await v.getFirstTimestamp() : Math.max(0, await a.getFirstTimestamp())
  return { input, v, a, first }
}
async function analyze({ asset, start, duration, images }) {
  if (asset.take) {
    const wave = await readVoiceEnvelope(asset.file)
    if (wave) {
      postMessage(wave, [wave.peaks.buffer])
      return
    }
  }
  const { input, v, a, first } = await read(asset)
  const from = start + first
  try {
    if (images && v && (await v.canDecode())) {
      const sink = new CanvasSink(v, { width: 176, poolSize: 1 })
      const n = Math.min(8, Math.ceil(duration * 2))
      // Decode forward once for a reel of short cuts. The centre of a
      // thumbnail strip represents the shot even when it fades in from black.
      const times = Array.from({ length: n }, (_, i) => from + (duration * (i + 0.5)) / n)
      for await (const item of sink.canvasesAtTimestamps(times)) {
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
// PDF.js lives in the page realm with its parser and renderer workers.
// Request one cropped, print-resolution image per active book shot. Its
// lifetime is the shot, not the length of the book or the project.
let answerPage
async function renderPage(c, w, h, fps) {
  const options = { box: c.crop, width: w, height: h, fill: c.fill, zoom: maxZoom(c) }
  const frame = await new Promise((resolve, reject) => {
    answerPage = (msg) => (msg.error ? reject(Error(msg.error)) : resolve(msg.image))
    postMessage({
      requestPage: { asset: c.asset, page: c.page, spread: c.spread, gutter: c.gutter, options }
    })
  })
  const styled = hasGrade(c) ? gradingSurface() : null
  const source = styled ? styled.draw(frame, c, frame.width, frame.height) : frame
  let surface = source
  if (styled) {
    // A WebGL drawing buffer may be discarded when an animation frame ends.
    surface = await createImageBitmap(source)
    styled.close()
    frame.close()
  }
  const matte =
    c.track === 'V1' && c.matte && c.matte !== 'black' ? matteSurface(surface, w / h, c.matte) : null
  return {
    draw(ctx, i) {
      const pose = poseAt(c, i)
      const [x, y, width, height] = pageLayout(pose, c.fill, w, h, surface.width, surface.height)
      ctx.save()
      ctx.globalAlpha = alpha(c, i, fps)
      if (matte) ctx.drawImage(matte, 0, 0, w, h)
      ctx.translate(x + width / 2, y + height / 2)
      ctx.rotate((pose.angle * Math.PI) / 180)
      ctx.scale(c.flipX ? -1 : 1, c.flipY ? -1 : 1)
      ctx.imageSmoothingQuality = 'high'
      ctx.drawImage(surface, -width / 2, -height / 2, width, height)
      ctx.restore()
    },
    close() {
      surface.close()
    }
  }
}
function artwork(asset, c, ctx, fps) {
  const { width: w, height: h } = ctx.canvas
  if (c.still) return renderPage(c, w, h, fps)
  if (letters(c)) {
    const surface = textSurface(c, w, h)
    return {
      draw(ctx, i) {
        ctx.globalAlpha = alpha(c, i, fps)
        ctx.drawImage(surface, ...place(c, w, h, surface.width, surface.height))
        ctx.globalAlpha = 1
      },
      close() {
        surface.width = 1
      }
    }
  }
  return createImageBitmap(asset.file).then((img) => ({
    draw(ctx, i) {
      ctx.globalAlpha = alpha(c, i, fps)
      ctx.drawImage(img, ...layout(c, w, h, img.width, img.height))
      ctx.globalAlpha = 1
    },
    close() {
      img.close()
    }
  }))
}

async function stream(asset, c, p, audible, offset = 0) {
  const { input, v, a, first } = await read(asset)
  const from = first + c.src
  let movie, sound
  if (c.track.startsWith('V') && !p.muted[c.track]) {
    if (!v || !(await v.canDecode())) throw Error('画面无法解码，请先用本地引擎截取该选段。')
    const times = function* () {
      for (let i = offset; i < c.len; i++) yield from + (i + 0.1) / p.fps
    }
    movie = new CanvasSink(v, { poolSize: 1 }).canvasesAtTimestamps(times())
  }
  if (audible && a) {
    if (!(await a.canDecode())) throw Error('音轨无法解码，请改用 WAV 或 AAC。')
    const seek = Math.max(0, offset - 1) / p.fps
    sound = new AudioSampleSink(a).samples(from + seek, from + c.len / p.fps)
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
    async draw(ctx, i, grade) {
      if (!movie) return
      const image = (await movie.next()).value?.canvas
      if (!image) throw Error('选段缺少可用画面，请将出点提前一帧。')
      ctx.globalAlpha = c.opacity / 100
      const [x, y, w, h] = layout(c, ctx.canvas.width, ctx.canvas.height, image.width, image.height)
      const source = hasGrade(c)
        ? grade().draw(
            image,
            c,
            Math.max(1, Math.min(image.width, Math.ceil(w))),
            Math.max(1, Math.min(image.height, Math.ceil(h)))
          )
        : image
      ctx.drawImage(source, x, y, w, h)
      ctx.globalAlpha = 1
    },
    async mix(data, base, envelope) {
      if (!sound) return
      if (packet === undefined) await next()
      for (let i = 0; i < data.length / 2 && packet; i++) {
        const t = (base + i) / rate - c.at / p.fps
        while (packet && (t - packet.start) * packet.rate >= packet.n - 0.00001) await next()
        if (!packet || t < packet.start - 0.000001) continue
        const j = Math.max(0, (t - packet.start) * packet.rate),
          k = Math.floor(j),
          f = j - k
        const level = gain(p, c, ((base + i) * p.fps) / rate, envelope)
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

async function render(
  { p, assets, width, height, handle, quality = 'standard', still, from = 0, to = length(p) },
  makeMaster
) {
  const snapshot = Number.isInteger(still)
  const canvas = new OffscreenCanvas(width, height),
    ctx = canvas.getContext('2d', { alpha: false })
  let filter
  const grade = () => (filter ??= gradingSurface())
  if (snapshot) {
    from = still
    to = still + 1
  }
  if (!(Number.isSafeInteger(from) && Number.isSafeInteger(to) && from >= 0 && from < to && to <= length(p)))
    throw Error('导出区间超出时间线。')
  const frames = to - from,
    fps = p.fps
  const base = Math.round((from * rate) / fps)
  const within = (c) => c.at < to && end(c) > from
  const hasSound = (c) => !snapshot && within(c) && audibleSource(p, assets, c)
  const audio = p.clips.some(hasSound)
  const envelope = audio && musicEnvelope(p)
  const master = makeMaster?.({ width, height, fps, frames, audio, rate })
  const bitrate = bitRate(width, height, quality, fps)
  if (!snapshot && !handle && ((frames / fps) * (bitrate + 192000)) / 8 > previewMB * 1e6)
    throw Error('预览会占用超过 350 MB 内存，请直接写入本机文件或降低码率。')
  if (!master && audio && !(await canEncodeAudio('aac'))) {
    const { registerAacEncoder } = await import('/assets/vendor/aac.js')
    registerAacEncoder()
  }
  let target, out, video, music
  if (!snapshot && !master) {
    target = handle
      ? new StreamTarget(await handle.createWritable(), { chunked: true, chunkSize: 4194304 })
      : new BufferTarget()
    out = new Output({ format: new Mp4OutputFormat(), target })
    video = new CanvasSource(canvas, { codec: 'avc', bitrate, keyFrameInterval: 2 })
    out.addVideoTrack(video, { frameRate: fps })
    music = audio ? new AudioSampleSource({ codec: 'aac', bitrate: 192000 }) : null
    if (audio) out.addAudioTrack(music)
    await out.start()
  }
  const live = new Map()
  const layers = p.clips.filter(within).sort((a, b) => a.at - b.at)
  let cursor = 0,
    changed = true
  // Keep animation, fades and gain on the original timeline. Only the
  // output clocks start from zero, also for cuts inside a long audio bed.
  for (let i = from; i < to; i++) {
    const frame = i - from
    const start = Math.round((frame * rate) / fps),
      stop = Math.round(((frame + 1) * rate) / fps)
    const data = audio ? new Float32Array((stop - start) * 2) : null
    // Only visit new and live layers. Thousands of later subtitles should
    // not add per-frame work while the first clip is encoding.
    while (cursor < layers.length && layers[cursor].at <= i) {
      const c = layers[cursor++]
      if (c.gap || end(c) <= i || (overlay(c) && p.muted[c.track])) continue
      const layer = overlay(c)
        ? await artwork(assets[c.asset], c, ctx, fps)
        : await stream(assets[c.asset], c, p, hasSound(c), i - c.at)
      live.set(c.track, { c, layer })
      if (!c.track.startsWith('A')) changed = true
    }
    // Static panels may be held for many seconds. Keep the composited
    // canvas until a visual edit, fade or move actually changes a pixel.
    // Still submit every frame and mix every audio sample at the project rate.
    const redraw =
      changed ||
      [...live.values()].some(({ c }) => {
        if (c.track.startsWith('A')) return false
        if (!overlay(c) || c.motion?.length > 1) return true
        return (c.enter || c.leave) && alpha(c, i, fps) !== alpha(c, i - 1, fps)
      })
    if (redraw) {
      ctx.fillStyle = '#000'
      ctx.fillRect(0, 0, width, height)
    }
    changed = false
    for (let j = tracks.length - 1; j >= 0; j--) {
      const item = live.get(tracks[j])
      if (!item) continue
      const { layer, c } = item
      if (redraw) await layer.draw(ctx, i, grade)
      if (audio && layer.mix) await layer.mix(data, base + start, envelope)
      if (i + 1 === to || i + 1 === end(c)) {
        if (!c.track.startsWith('A')) changed = true
        await layer.close()
        live.delete(c.track)
      }
    }
    if (snapshot) {
      const image = await canvas.convertToBlob({ type: 'image/png' })
      filter?.close()
      postMessage({ image })
      return
    }
    if (master) {
      // RGB goes straight to the local master. Held frames re-use the last
      // bitmap, while narration stays on the sample clock for every frame.
      await master.add(redraw ? ctx.getImageData(0, 0, width, height).data : null, data)
      if (frame % 4 === 0) postMessage({ progress: (frame + 1) / frames, bytes: master.size })
      continue
    }
    await video.add(frame / fps, 1 / fps)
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
    if (frame % 4 === 0) postMessage({ progress: (frame + 1) / frames })
  }
  if (master) await master.finish()
  else await out.finalize()
  filter?.close()
  if (handle) postMessage({ saved: true, bytes: master?.size })
  else postMessage({ result: target.buffer }, [target.buffer])
}
onmessage = async ({ data }) => {
  if (data.pageResult) {
    const done = answerPage
    answerPage = null
    done?.(data.pageResult)
    return
  }
  let masterStream
  try {
    if (data.poster) {
      await poster(data.poster)
      postMessage({ done: true })
    } else if (data.asset) {
      await analyze(data)
      postMessage({ done: true })
    } else if (data.master) {
      if (!data.handle || data.still !== undefined) throw Error('无损母版需要直接写入本机文件。')
      const { masterWriter } = await import('./master.js')
      masterStream = await data.handle.createWritable()
      await render(data, (options) => masterWriter(masterStream, options))
    } else await render(data)
  } catch (e) {
    await masterStream?.abort().catch(() => {})
    const storageFailure = ['QuotaExceededError', 'NotAllowedError', 'NoModificationAllowedError'].includes(
      e.name
    )
    postMessage({ error: (data.handle && storageFailure ? '请检查磁盘空间和写入权限。' : '') + e.message })
  }
}
