import test from 'node:test'
import assert from 'node:assert/strict'
import { reviewBounds, reviewRows, reviewText } from '../clip/review.js'

test('Cut reviews center on a frame and stay within a short composition', () => {
  assert.deepEqual(reviewBounds(30, 24, 800), [0, 78])
  assert.deepEqual(reviewBounds(100, 24000 / 1001, 800), [52, 148])
  assert.deepEqual(reviewBounds(799, 24, 800), [751, 800])
  assert.deepEqual(reviewBounds(0, 24, 1), [0, 1])
})

test('Fixed review points use the current cue, stay separate from chapters and survive trimming', () => {
  const p = {
    fps: 24,
    clips: [
      { track: 'CC', at: 24, len: 48, text: '新一句' },
      { track: 'CC', at: 0, len: 24, text: '开头' }
    ],
    markers: [{ at: 24, name: '第二章' }],
    reviewNotes: [72, 24, 96].map((at) => ({ at, text: '换气', done: at === 24 }))
  }
  const before = structuredClone(p)
  assert.deepEqual(reviewRows(p, 96).map((r) => r.subtitle), ['新一句', '此处无字幕', '超出当前片长'])
  assert.match(reviewText(p, 96), /00:00:01:00  已处理  换气\n    新一句/)
  assert.deepEqual(p, before)
})
