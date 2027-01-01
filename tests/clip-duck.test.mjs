import test from 'node:test'
import assert from 'node:assert/strict'
import { gain, musicEnvelope } from '../clip/model.js'
import { duckHint } from '../clip/mixer.js'

const clip = (track, at, len) => ({ track, at, len, gain: 100 })
function mix(...takes) {
  return {
    fps: 24,
    muted: {},
    levels: { A2: 37, A4: 75 },
    duckDb: 9,
    clips: [clip('A2', 0, 31182), ...takes]
  }
}
test('the mixer explains a score held down across an entire long-form narration', () => {
  const p = mix(clip('A4', 18087, 13095), clip('A4', 0, 18087))
  const original = structuredClone(p)
  assert.match(duckHint(p), /A4.*A2.*全程.*9 dB/)
  const envelope = musicEnvelope(p)
  for (const frame of [0, 18086.99, 18087, 31181.99])
    assert.equal(gain(p, p.clips[0], frame, envelope), 0.37 * 10 ** (-9 / 20))
  assert.deepEqual(p, original)
})
test('the hint follows the same short-gap merging and ramp boundaries as the actual mix', () => {
  // At 24 fps the 180 ms attack and 450 ms release bridge 15 frames, but not 16.
  const p = mix(clip('A4', 0, 120), clip('A4', 135, 31047))
  assert.match(duckHint(p), /全程/)
  assert.equal(musicEnvelope(p)(131), 10 ** (-9 / 20))
  p.clips[1].len--
  assert.doesNotMatch(duckHint(p), /全程/)
  assert.equal(musicEnvelope(p)(130), 1)
  p.clips[1].len++
  p.clips[2].len--
  assert.doesNotMatch(duckHint(p), /全程/)
})
test('ducking status accounts for both muted tracks and individual clips, solo and zero levels', () => {
  const p = mix(clip('A4', 0, 31182))
  assert.doesNotMatch(duckHint({ ...p, duckDb: 0 }), /全程/)
  assert.match(duckHint({ ...p, solo: 'A2' }), /独听/)
  for (const track of ['A4', 'A2']) {
    const message = new RegExp('开启 ' + track)
    assert.match(duckHint({ ...p, muted: { [track]: true } }), message)
    assert.match(duckHint({ ...p, levels: { [track]: 0 } }), message)
    for (const patch of [{ muted: true }, { gain: 0 }]) {
      const clips = p.clips.map((c) => (c.track === track ? { ...c, ...patch } : c))
      assert.match(duckHint({ ...p, clips }), message)
    }
  }
})
