import test from 'node:test'
import assert from 'node:assert/strict'
import { ALL_FORMATS, AudioSample, AudioSampleSink, BlobSource, Input } from 'mediabunny'
import { trackWave, waveColumns } from '../clip/track-wave.js'
import { wavHeader } from '../clip/recording.js'
import { peakBetween } from '../clip/voice-wave.js'
import { previewOf, previewIndex, attachPreviews } from '../clip/kit-cache.js'

test('Standalone audio crosses ten minutes without expanding the movie scan or peak budget', async () => {
  const duration = 753.625
  const rate = 8000
  const pcm = new Int16Array(rate * duration)
  pcm[111 * rate + 1] = 16384
  pcm[pcm.length - 1] = -32768
  const source = new BlobSource(new Blob([wavHeader(pcm.length, rate), pcm]))
  const input = new Input({ source, formats: ALL_FORMATS })
  try {
    const sink = new AudioSampleSink(await input.getPrimaryAudioTrack())
    const columns = waveColumns(duration, true)
    assert.equal(columns, 75363)
    const wave = await trackWave(sink.samples(0, duration), 0, duration, columns)
    assert.equal(wave.peakSpan, duration)
    assert.equal(peakBetween(wave.peaks, 111 / duration, 112 / duration), 0.5)
    assert.equal(peakBetween(wave.peaks, 0.5, 0.99), 0)
    assert.equal(wave.peaks.at(-1), 1)
  } finally {
    input.dispose()
  }
  assert.equal(waveColumns(duration, false), 0)
  assert.equal(waveColumns(600, false), 1800)
  assert.equal(waveColumns(7200, true) * Float32Array.BYTES_PER_ELEMENT, 1024 * 1024)
})

test('Stereo peaks survive packet boundaries, priming and gaps without padding progress with silence', async (t) => {
  let now = 0
  t.mock.method(performance, 'now', () => (now += 600))
  const block = (timestamp, frames, i) => {
    const data = new Float32Array(frames * 2)
    data[i * 2 + 1] = -0.75
    return new AudioSample({ timestamp, data, format: 'f32', numberOfChannels: 2, sampleRate: 48000 })
  }
  const samples = [
    block(0.99, 480, 479), // Entire packet before the cut
    block(1, 24000, 16385), // Right channel only, after the scratch buffer's boundary
    block(2.5, 960, 777),
    block(3, 480, 0) // Exactly at the exclusive end
  ]
  const partial = []
  const wave = await trackWave(samples, 1, 2, 200, (prefix) => partial.push(prefix))
  assert.deepEqual(partial.map((p) => p.peaks.length), [50, 152])
  assert.equal(partial[0].peakSpan, 0.5)
  assert.equal(partial[0].peaks[34], 0.75)
  assert.deepEqual([...wave.peaks.keys()].filter((i) => wave.peaks[i]), [34, 151])
  for (const sample of samples)
    assert.throws(() => sample.copyTo(new Float32Array(48000), { planeIndex: 0 }), /closed/i)
  assert.equal(await trackWave([], 0, 1, 1800), undefined)
})

test('Long waveform cache accepts only complete, bounded indexes for the original media', async () => {
  const duration = 3600
  const peaks = new Float32Array(waveColumns(duration, true))
  peaks[0] = 1
  peaks[peaks.length - 1] = 0.5
  const audio = { music: true, audio: true, start: 0, duration, durationForCache: duration, peaks }
  assert.equal(previewOf(audio), undefined)
  audio.previewReady = true
  assert.equal(previewOf({ ...audio, peaks: peaks.subarray(0, 1800) }), undefined)
  const index = previewIndex()
  const path = 'Media/long.wav'
  const file = new Blob(['audio'])
  await index.add(path, 17, file, previewOf(audio))
  const saved = index.file()
  const part = { file }
  const members = new Map([[path, { part, crc: 17 }]])
  const malformed = JSON.parse(await saved.text())
  malformed.records[0].wave = malformed.records[0].wave.slice(4)
  await attachPreviews(new Blob([JSON.stringify(malformed)]), members)
  assert.equal(part.preview, undefined)
  await attachPreviews(saved, members)
  assert.equal(part.preview.peaks.length, peaks.length)
  assert.equal(part.preview.peaks.at(-1), 128)
})
