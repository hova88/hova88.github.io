import test from 'node:test'
import assert from 'node:assert/strict'
import { inspect } from '../clip/inspection.js'
import { shotStarts, cutBoard } from '../clip/storyboard.js'

const cue = (at, text) => ({ track: 'CC', at, len: 24, text })
const take = { track: 'A4', asset: 0, src: 1, at: 0, len: 48 }
const p = { fps: 24, clips: [take, cue(0, '到这儿。'), cue(24, '往回走。')] }
function issues(peaks, threshold) {
  return inspect(p, [{ peaks, peakSpan: 3 }], true, threshold).issues.map(i => i.label)
}
test('Punctuation, source trim and breath sensitivity', () => {
  const peaks = new Uint8Array(300).fill(210, 100)
  peaks.fill(0, 196, 204)
  assert.ok(issues(peaks).includes('句间偏紧'))
  assert.ok(!issues(peaks, 60).includes('句间偏紧'))
  peaks.fill(0, 127, 168)
  assert.ok(issues(peaks).includes('句中停顿'))
  peaks.fill(30, 204)
  assert.ok(issues(peaks).includes('音量变化'))
  peaks.fill(0, 200)
  assert.ok(issues(peaks).includes('字幕下无明显口播'))
  assert.ok(!issues(peaks).includes('音量变化'))
})
test('Incomplete waveforms and adjacent cuts are not missing speech or truncated words', () => {
  assert.equal(inspect(p, []).missing, 1)
  const a = [{ peaks: new Float32Array(300).fill(.7), duration: 3 }]
  const clips = [{ ...take, len: 24 }, { ...take, src: 2, at: 24, len: 24 }]
  assert.deepEqual(inspect({ clips, fps: 24 }, a).issues.map(i => i.at), [47])
  assert.equal(inspect({ clips: [{track:'V1', at:0, len:192, still:true}], fps:24 }, [], true).issues[0].label, '长静帧')
})
test('Board snaps to dialogue, keeps the final frame and divides linked captions', () => {
  const c = { track: 'V1', at: 20, len: 64, id: 1, still: true, enter: 0, leave: 0 }
  const caption = { ...cue(36, '行。'), anchor: 1, id: 2 }
  const project = { clips: [c, caption], fps: 24 }
  const starts = shotStarts(c, 2, 24, [cue(49,'下一句')], true)
  assert.deepEqual(starts, [20, 49])
  assert.deepEqual(shotStarts(c, 2, 24, [], false), [20, 52])
  assert.deepEqual(shotStarts(c, 6, 24, [], false), [])
  let id=2
  cutBoard(project, c, starts, [[.5,0,.5,1],[0,0,.5,1]], () => ++id, () => {})
  const [, , right, tail] = project.clips
  assert.equal(right.at+right.len, 84)
  assert.equal(right.id, tail.anchor)
  assert.equal(caption.len + tail.len, 24)
})
