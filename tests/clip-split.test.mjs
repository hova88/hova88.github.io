import test from 'node:test'
import assert from 'node:assert/strict'
import { alpha, textEntry } from '../clip/art.js'
import { divideCaptions, gain, split } from '../clip/model.js'
import { parseProject, serialize } from '../clip/project.js'
import { spacePlan } from '../clip/precision.js'

function bed(track) {
  return {
    id: 1, track, asset: 0, src: 1, at: 0, len: 120,
    fadeIn: 2, fadeOut: 2, gain: 100, x: 50, y: 50, opacity: 100, scale: 100
  }
}
test('a split anywhere in an audio ramp preserves the gain even between frame boundaries', () => {
  for (const fps of [24, 24000 / 1001]) {
    const original = bed('A2')
    const p = { fps, clips: [{ ...original }], muted: {} }
    const tail = split(p, p.clips[0], 12, 2)
    if (fps === 24) assert.equal(gain(p, tail, 12), 0.25)
    split(p, tail, 24, 3)
    split(p, p.clips[2], 112, 4)
    split(p, p.clips[2], 108, 5)
    for (const c of p.clips)
      for (let f = c.at; f < c.at + c.len; f += 0.25)
        assert.equal(gain(p, c, f), gain(p, original, f))
  }
})
test('dividing a shot and linked subtitle retains their overlapping fades in a legacy project', () => {
  const shot = { ...bed('V1'), len: 48 }
  const text = { ...textEntry(2, 'CC', 1, 46, '台词'), enter: 2, leave: 2, anchor: 1 }
  const p = { fps: 24, clips: [shot, text], muted: {}, width: 320, height: 180 }
  const before = structuredClone(p)
  const right = split(p, shot, 12, 3)
  divideCaptions(p, shot, right, () => 4)
  assert.equal(p.clips[3].anchor, right.id)
  for (const c of p.clips)
    for (let f = c.at; f < c.at + c.len; f++)
      if (c.track === 'CC') assert.equal(alpha(c, f, 24), alpha(before.clips[1], f, 24))
      else assert.equal(gain(p, c, f), gain(p, before.clips[0], f))
  const data = serialize(p, [{ file: new File(['v'], 'v.mp4'), duration: 3, width: 320, height: 180 }])
  assert.equal(JSON.parse(data).version, 'clip/2')
  assert.deepEqual(parseProject(data).project, p)
})
test('inserting silence after a split resumes the original fade at its source position', () => {
  const original = bed('A4')
  const p = { fps: 24, muted: {}, clips: [{ ...original }] }
  split(p, p.clips[0], 10, 2)
  const plan = spacePlan(p, 22, 8, ['A4'])
  assert.equal(plan.divided, 1)
  for (const c of plan.clips)
    for (let f = c.at; f < c.at + c.len; f++)
      assert.equal(gain(p, c, f), gain(p, original, f >= 30 ? f - 8 : f))
})
