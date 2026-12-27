// A mono WAV can span hours. Keep a sample-clock envelope, independent of
// packet sizes, frame boundaries, silence inserted for gaps, and later edits.
// Start at 10 ms per column. Fold pairs on demand, at most 1 MiB per take.
export function voiceEnvelope(rate) {
  let stride = Math.max(1, Math.round(rate / 100))
  let used = 0,
    count = 0,
    peak = 0
  let bins = new Float32Array(2048)
  function add(value) {
    if (count === bins.length) {
      if (count < 262144) {
        const larger = new Float32Array(count * 2)
        larger.set(bins)
        bins = larger
      } else {
        for (let i = 0; i < count; i += 2) bins[i / 2] = Math.max(bins[i], bins[i + 1])
        count /= 2
        stride *= 2
        // The just-completed column is half of the first coarser one.
        return false
      }
    }
    bins[count++] = value / 32768
    return true
  }
  return {
    write(pcm) {
      let i = 0
      while (i < pcm.length) {
        const n = Math.min(stride - used, pcm.length - i)
        used += n
        const end = i + n
        while (i < end) peak = Math.max(peak, Math.abs(pcm[i++]))
        if (used === stride && add(peak)) used = peak = 0
      }
    },
    finish() {
      if (used && !add(peak)) add(peak)
      const peaks = bins.slice(0, count)
      return { peaks, peakSpan: (count * stride) / rate }
    }
  }
}

// Read only mono 16-bit RIFF recordings here. Unknown formats retain the
// ordinary media decoder. Walk optional LIST / JUNK chunks before the PCM.
export async function readVoiceEnvelope(file) {
  const view = new DataView(await file.slice(0, 65536).arrayBuffer())
  if (view.byteLength < 44 || view.getUint32(0) !== 0x52494646 || view.getUint32(8) !== 0x57415645) return
  let rate
  for (let i = 12; i + 8 <= view.byteLength;) {
    const id = view.getUint32(i),
      bytes = view.getUint32(i + 4, true)
    i += 8
    if (i + bytes > file.size) return
    if (id === 0x666d7420) {
      if (
        bytes < 16 ||
        i + 16 > view.byteLength ||
        view.getUint16(i, true) !== 1 ||
        view.getUint16(i + 2, true) !== 1 ||
        view.getUint16(i + 12, true) !== 2 ||
        view.getUint16(i + 14, true) !== 16
      )
        return
      rate = view.getUint32(i + 4, true)
      if (rate < 8000 || rate > 384000) return
    }
    if (id === 0x64617461 && rate && bytes && !(bytes % 2)) {
      const envelope = voiceEnvelope(rate)
      const limit = i + bytes,
        chunk = 1 << 20
      for (; i < limit; i += chunk) {
        const data = await file.slice(i, Math.min(i + chunk, limit)).arrayBuffer()
        envelope.write(new Int16Array(data))
      }
      return envelope.finish()
    }
    i += bytes + (bytes % 2)
  }
}

const maxima = new WeakMap()
export function peakMax(peaks) {
  if (maxima.has(peaks)) return maxima.get(peaks)
  let high = 0.001
  for (let i = 0; i < peaks.length; i++) high = Math.max(high, peaks[i])
  maxima.set(peaks, high)
  return high
}

// Max-pool a time range instead of point sampling. A short syllable must
// stay visible even when a whole episode is fitted into one screen.
export function peakBetween(peaks, from, to) {
  const lo = Math.max(0, Math.floor(from * peaks.length))
  const hi = Math.min(peaks.length, Math.ceil(to * peaks.length))
  let peak = 0
  for (let i = lo; i < hi; i++) peak = Math.max(peak, peaks[i])
  return peak
}
