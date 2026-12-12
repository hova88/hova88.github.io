// Decode every audio track and check the actual length against the cue sheet.
import { execFileSync } from 'node:child_process'
import assert from 'node:assert/strict'
import { series } from '../vis/series.js'
import { tracks } from '../vis/audio/timing.js'

let minutes = 0,
  lines = 0
for (const { id } of series) {
  const cues = tracks[id]
  const expected = cues.at(-1).stop
  const audio = execFileSync(
    'ffmpeg',
    [
      '-xerror',
      '-loglevel',
      'error',
      '-i',
      'vis/audio/' + id + '.mp3',
      '-ac',
      '1',
      '-ar',
      '24000',
      '-f',
      's16le',
      'pipe:1'
    ],
    { maxBuffer: 32 * 1024 * 1024 }
  )
  const length = audio.length / 48000
  assert.ok(Math.abs(length - expected) < 0.025, id + ' ' + length + ' ≈ ' + expected)
  const samples = new Int16Array(audio.buffer, audio.byteOffset, audio.length / 2)
  const raw = cues.flatMap((s) => s.lines)
  raw.forEach(([time, , caption], i) => {
    let energy = 0,
      max = 0
    const start = Math.floor(time * 24000),
      end = Math.min(samples.length, Math.floor((raw[i + 1]?.[0] ?? expected) * 24000))
    for (let j = start; j < end; j++) {
      const x = samples[j] / 32768
      energy += x * x
      max = Math.max(max, Math.abs(x))
    }
    assert.ok(Math.sqrt(energy / (end - start)) > 0.008, id + ' silence ' + caption)
    assert.ok(max < 1, id + ' clipped ' + caption)
    lines++
  })
  minutes += length / 60
  console.log(id + '  ' + length.toFixed(2) + ' s  ' + raw.length + ' cues')
}
console.log('Decoded ' + lines + ' cues in ' + minutes.toFixed(2) + ' min')
