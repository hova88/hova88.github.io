// Standalone soundtracks can be much longer than their first timeline cut.
// Keep up to 100 columns/second, at most 1 MiB per source. Keep the existing
// short-preview format and avoid reading the soundtrack of an entire movie.
export function waveColumns(duration, audioOnly) {
  if (!Number.isFinite(duration) || duration <= 0 || duration > (audioOnly ? 604800 : 600)) return 0
  return audioOnly && duration > 90 ? Math.min(262144, Math.ceil(duration * 100)) : 1800
}

// A decoder packet may straddle either edit boundary. Pool by timestamp, not
// by packet index, so that gaps, encoder priming and stereo pans stay intact.
export async function trackWave(samples, from, duration, columns, progress) {
  const peaks = new Float32Array(columns)
  const data = new Float32Array(16384)
  const scale = columns / duration
  let last = 0,
    next = performance.now() + 500,
    received = false
  for await (const sample of samples) {
    try {
      const { numberOfFrames, sampleRate, numberOfChannels } = sample
      const base = sample.timestamp - from
      for (let frameOffset = 0; frameOffset < numberOfFrames; frameOffset += data.length) {
        const frameCount = Math.min(data.length, numberOfFrames - frameOffset)
        for (let planeIndex = 0; planeIndex < numberOfChannels; planeIndex++) {
          sample.copyTo(data, { planeIndex, frameOffset, frameCount, format: 'f32-planar' })
          for (let i = 0; i < frameCount; i++) {
            const j = Math.floor((base + (frameOffset + i) / sampleRate) * scale)
            if (j < 0 || j >= columns) continue
            const level = Math.abs(data[i])
            if (level > peaks[j] && Number.isFinite(level)) peaks[j] = level
            received = true
          }
        }
      }
      // Send immutable prefixes, never trailing placeholder silence. Skip
      // intermediate repaints entirely for fast decodes and short assets.
      const n = Math.floor((base + numberOfFrames / sampleRate) * scale)
      if (progress && n < columns && n - last >= columns / 10 && performance.now() >= next) {
        progress({ peaks: peaks.slice(0, n), peakSpan: n / scale, partial: true })
        last = n
        next = performance.now() + 500
      }
    } finally {
      sample.close()
    }
  }
  if (received) return { peaks, peakSpan: duration }
}
