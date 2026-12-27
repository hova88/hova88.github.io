// Capture from the input clock when the browser exposes raw microphone
// frames. In particular, a busy monitor must not pace recording through
// the speaker device. Other browsers use the AudioWorklet fallback.

// Fixed-rate, windowed sinc interpolation. One continuous sequence spans
// all packets between start and pause. Output length is rounded once per
// sequence, not once per packet, including for unusual microphone rates.
export function rateConverter(input, output) {
  if (input === output) return (block) => block
  const radius = 16,
    phases = 256,
    width = 2 * radius
  const cutoff = 0.95 * Math.min(1, output / input)
  const kernel = Array.from({ length: phases + 1 }, (_, p) => {
    const w = new Float32Array(width)
    let total = 0
    for (let i = 0; i < width; i++) {
      const t = i - radius + 1 - p / phases
      const a = (Math.PI * t) / radius,
        x = Math.PI * cutoff * t
      const window = 0.42 + 0.5 * Math.cos(a) + 0.08 * Math.cos(a * 2)
      w[i] = window * (x ? Math.sin(x) / x : 1)
      total += w[i]
    }
    return w.map((x) => x / total)
  })
  let read = 0,
    written = 0,
    tail = new Float32Array(width)
  return function convert(block, last = false) {
    const data = new Float32Array(width + block.length)
    data.set(tail)
    data.set(block, width)
    const offset = read - width
    read += block.length
    const count = last
      ? Math.round((read * output) / input)
      : Math.max(0, Math.ceil(((read - radius) * output) / input))
    const result = new Float32Array(Math.max(0, count - written))
    for (let j = 0; j < result.length; j++, written++) {
      const at = (written * input) / output
      const floor = Math.floor(at)
      const taps = kernel[Math.round((at - floor) * phases)]
      const start = floor - offset - radius + 1
      let value = 0
      for (let i = 0; i < width; i++) value += (data[start + i] ?? 0) * taps[i]
      result[j] = value
    }
    tail.set(data.subarray(data.length - width))
    if (last) {
      tail.fill(0)
      read = written = 0
    }
    return result
  }
}

function downmix(frame) {
  const out = new Float32Array(frame.numberOfFrames)
  frame.copyTo(out, { format: 'f32-planar', planeIndex: 0 })
  if (frame.numberOfChannels === 1) return out
  const temp = new Float32Array(frame.numberOfFrames)
  for (let i = 1; i < frame.numberOfChannels; i++) {
    frame.copyTo(temp, { format: 'f32-planar', planeIndex: i })
    for (let j = 0; j < out.length; j++) out[j] += temp[j]
  }
  for (let j = 0; j < out.length; j++) out[j] /= frame.numberOfChannels
  return out
}

export function trackCapture(track, rate, emit, interrupt) {
  if (!globalThis.MediaStreamTrackProcessor || !globalThis.AudioData) return
  let reader
  try {
    reader = new MediaStreamTrackProcessor({ track, maxBufferSize: 256 }).readable.getReader()
  } catch {
    return
  }
  const actions = []
  let active = false,
    closed = false,
    done = false,
    origin,
    convert,
    hz,
    previous
  const empty = new Float32Array()
  function send(data, final = false) {
    if (!convert) return
    const mono = convert(data, final)
    if (!mono.length) return
    const pcm = new Int16Array(mono.length)
    let peak = 0,
      clipped = 0
    for (let i = 0; i < mono.length; i++) {
      const s = mono[i]
      peak = Math.max(peak, Math.abs(s))
      if (Math.abs(s) >= 0.999) clipped++
      pcm[i] = Math.round(Math.min(1, Math.max(-1, s)) * (s < 0 ? 32768 : 32767))
    }
    emit({ pcm, peak, clipped })
  }
  function command(action) {
    if (action === 'start') {
      active = true
      return
    }
    if (action !== 'mark') {
      if (active) send(empty, true)
      active = false
    }
    emit({ state: action })
  }
  function interval(from, to, take) {
    let t = from
    while (actions.length && actions[0].at <= to) {
      const { at, action } = actions.shift()
      const point = Math.max(t, at)
      if (active && point > t) take(t, point)
      t = point
      command(action)
    }
    if (active && t < to) take(t, to)
  }
  function process(frame) {
    if (hz !== frame.sampleRate) {
      if (active) send(empty, true)
      hz = frame.sampleRate
      convert = rateConverter(hz, rate)
    }
    const duration = (frame.numberOfFrames * 1e6) / hz
    const now = performance.now() * 1000
    // AudioData timestamp is usually relative to performance.timeOrigin.
    // Some devices have their own epoch, so establish the offset once.
    if (origin === undefined)
      origin = Math.abs(now - frame.timestamp) < 3e6 ? 0 : now - frame.timestamp - duration
    const from = frame.timestamp + origin
    const to = from + duration
    if (previous !== undefined && from - previous > 2000) {
      // Preserve the source clock across actual missing input blocks.
      // No later words should move up in the edit because a device stalled.
      if (from - previous > 2000000 && active) {
        command('pause')
        done = true
        interrupt('输入中断超过 2 秒，已结束录音。请检查设备。')
        return
      }
      interval(previous, from, (a, b) => {
        const gap = (b - a) / 1e6
        if (gap > 2) return
        send(empty, true)
        emit({ gap, pcm: new Int16Array(Math.round(gap * rate)), peak: 0, clipped: 0 })
      })
    }
    previous = to
    if (!active && !actions.length) return
    const samples = downmix(frame)
    const index = (t) => Math.min(samples.length, Math.max(0, Math.round(((t - from) * hz) / 1e6)))
    interval(from, to, (a, b) => send(samples.subarray(index(a), index(b))))
  }
  async function consume() {
    try {
      while (!closed && !done) {
        const packet = await reader.read()
        if (packet.done) break
        try {
          if (!closed) process(packet.value)
        } finally {
          packet.value.close()
        }
      }
    } catch {}
    if (closed || done) return
    done = true
    if (active) send(empty, true)
    active = false
    if (actions.some((item) => item.action === 'stop')) emit({ state: 'stop' })
    else interrupt('麦克风中断，已停止本次录音。')
  }
  consume()
  return {
    post(action) {
      if (done || (!active && !actions.length && action === 'stop')) command(action)
      else actions.push({ action, at: performance.now() * 1000 })
    },
    close() {
      closed = true
      reader.cancel().catch(() => {})
    }
  }
}
