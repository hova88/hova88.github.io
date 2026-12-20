import test from 'node:test'
import assert from 'node:assert/strict'
import { active, end, gain, layout, nextFree, pack, split, trim } from '../clip/model.js'

test('edits at fractional frame rates preserve adjacent source positions', () => {
  const fps = 24000 / 1001
  const c = { id: 1, track: 'V1', at: 0, src: 3, len: 90, fadeIn: 0.2, fadeOut: 0.2 }
  const p = { fps, clips: [c] }
  assert.equal(split(p, c, 90, 2), undefined)
  const right = split(p, c, 28, 2)
  assert.equal(right.src, 3 + 28 / fps)
  assert.deepEqual(active(p, 27), [c])
  assert.deepEqual(active(p, 28), [right])
  trim(c, 'right', -99, fps, 12)
  pack(p.clips)
  assert.equal(right.at, 1)
  assert.equal(end(right), 63)
})
test('audio clips cannot extend before frame zero or beyond the media', () => {
  const a = { id: 1, track: 'A2', at: 2, len: 48, src: 1 }
  trim(a, 'left', -25, 24, 3)
  assert.equal(a.at, 0)
  assert.equal(end(a), 50)
  trim(a, 'right', 100, 24, 3)
  assert.equal(end(a), 50)
  const p = { clips: [a, { id: 2, track: 'A2', at: 60, len: 12 }] }
  assert.equal(nextFree(p, 'A2', 4, 10), 50)
  assert.equal(nextFree(p, 'A2', 4, 11), 72)
  assert.equal(nextFree(p, 'A3', 4, 11), 4)
})
test('level envelopes respect per-clip mute and original track solo', () => {
  const c = { track: 'V1', gain: 80, fadeIn: 1, fadeOut: 0.5, at: 60, len: 120 }
  const p = { fps: 30, muted: {} }
  assert.equal(gain(p, c, 60), 0)
  assert.equal(gain(p, c, 75), 0.4)
  assert.equal(gain(p, c, 165), 0.8)
  assert.equal(gain(p, c, 175).toFixed(3), '0.267')
  p.solo = 'A2'
  assert.equal(gain(p, c, 120), 0)
  p.solo = 'A1'
  assert.equal(gain(p, c, 120), 0.8)
  p.muted.A1 = true
  assert.equal(gain(p, c, 120), 0)
  p.muted.A1 = false
  c.muted = true
  assert.equal(gain(p, c, 120), 0)
})
test('overlay respects source aspect ratio at the bottom right', () => {
  assert.deepEqual(layout({ x: 100, y: 100, scale: 50 }, 1920, 1080, 400, 400), [1380, 540, 540, 540])
})
