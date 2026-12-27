import assert from 'node:assert/strict'
import test from 'node:test'
import { timecode, parsePosition, windowStart, minorTick } from '../clip/time.js'
import { active, end, gain, validLanes, followShots, length } from '../clip/model.js'
import { alpha, textEntry, effects } from '../clip/art.js'
import { styleOf, syncPlan, protect } from '../clip/style-tools.js'
import { parseProject, serialize } from '../clip/project.js'
import { exportSpec, previewAlternative } from '../clip/delivery.js'
import { previewBounds, shiftPlan, spacePlan, trimPlan, snapDelta, overlaps } from '../clip/precision.js'

const fixture = (fps = 24) => {
  const src = {
    id: 1,
    track: 'V1',
    at: 0,
    src: 1,
    scale: 100,
    opacity: 100,
    x: 50,
    y: 50,
    len: 144,
    asset: 0,
    gain: 80,
    fadeIn: 1,
    fadeOut: 1
  }
  const v = { ...src, at: 144, len: 4224, id: 2 }
  const music = { ...src, id: 3, track: 'A2', len: 4368 }
  const title = textEntry(4, 'T1', 0, 72, '序幕', 1)
  const cues = Array.from({ length: 20 }, (_, i) => ({
    ...textEntry(5 + i, 'CC', i * 200 + 12, i === 2 ? 10 : 36, '说明 ' + i),
    anchor: i ? 2 : 1
  }))
  const p = {
    fps,
    clips: [src, v, music, title, ...cues],
    muted: {},
    levels: { A1: 80, A2: 55 },
    width: 1920,
    height: 1080
  }
  const assets = [
    { duration: 300, file: new File(['v'], 'source.mp4'), audio: true, width: 1920, height: 1080 }
  ]
  return { p, title, src, music, cues, assets }
}

test('player timestamps and NDF timecodes differ on long fractional sources; zoom retains the cursor', () => {
  const fps = 24000 / 1001
  assert.equal(parsePosition('50:00', fps), Math.round(3000 * fps))
  assert.equal(parsePosition('00:50:00:00', fps), 72000)
  assert.equal(parsePosition('00:50:00.500', fps), Math.round(3000.5 * fps))
  assert.equal(parsePosition('310f', fps), 310)
  for (const s of ['15:60', '00:99:00', '', 'xyz', '00:02:03:24', '-2f'])
    assert(Number.isNaN(parsePosition(s, fps)))
  for (const t of [1, 17199, 72017]) assert.equal(parsePosition(timecode(t, fps), fps), t)
  assert.equal(windowStart(75000, 0, 100000, 10000, 100000), 67500)
  assert.equal(windowStart(1, 0, 10, 100, 100), 0)
  assert.equal(windowStart(9899, 0, 10000, 16, 10000), 9884)
  for (const step of [1, 2, 5, 10, 15, 23, 24, 30, 60, 120, 720, 172800]) {
    const minor = minorTick(step)
    assert(Number.isInteger(minor) && minor >= 1)
    assert.equal(step % minor, 0)
    assert(step / minor <= 12)
  }
})
test('trim a 10-frame title or caption by a single frame with no ripple, validate adjacent clips and audition handles', () => {
  const { p, cues, title } = fixture(24000 / 1001)
  const before = structuredClone(p)
  for (const c of [cues[2], title]) {
    const longer = trimPlan(p, c.id, 'right', 1)
    assert.equal(longer.clip.len, c.len + 1)
    assert.equal(longer.clip.at, c.at)
    const later = trimPlan(p, c.id, 'left', 1)
    assert.equal(later.clip.at, c.at + 1)
    assert.equal(end(later.clip), end(c))
    assert(trimPlan(p, c.id, 'right', -c.len).error)
  }
  assert.match(trimPlan(p, cues[0].id, 'right', 200).error, /重叠/)
  assert.deepEqual(previewBounds(p, [cues[2]], 1, 1.5), [388, 458])
  assert.deepEqual(previewBounds(p, [title], 2, 2), [0, 120])
  assert.deepEqual(before, p)
  const marks = [{ frame: 12 }, { frame: 64 }, { frame: 120 }]
  assert.equal(snapDelta([12], 1, marks, 3).delta, 1)
  assert.equal(snapDelta([44, 60], 3, marks, 3).mark.frame, 64)
  assert.equal(snapDelta([60], 3, marks, 3, false).delta, 3)
  assert.equal(snapDelta([60], 33, marks, 20).delta, 33)
  assert(overlaps([0, 0, 5, 5], [4, 4, 3, 3]))
  assert(!overlaps([0, 0, 5, 5], [5, 4, 3, 3]))
})
test('shift subsets atomically, leave native and independent tracks untouched, reject collisions and report clipping', () => {
  const { p, cues } = fixture()
  const before = structuredClone(p)
  assert.match(shiftPlan(p, [6], -175).error, /重叠/)
  assert.match(shiftPlan(p, [5], -13).error, /片头/)
  assert.match(shiftPlan(p, [24], 600).error, /片尾/)
  const clipped = shiftPlan(p, [5, 6], -25, { crop: true })
  assert.equal(clipped.clipped, 1)
  assert.equal(clipped.moved[0].at, 0)
  assert.equal(clipped.moved[0].len, 23)
  const draft = shiftPlan(
    p,
    cues.map((c) => c.id),
    -5
  )
  assert.equal(draft.moved.length, 20)
  assert.deepEqual(draft.clips.slice(0, 4), before.clips.slice(0, 4))
  assert(draft.moved.every((c, i) => c.at === cues[i].at - 5 && c.len === cues[i].len))
  const q = { ...p, clips: shiftPlan(p, [6, 7], 2, { follow: 'fixed' }).clips.map((c) => ({ ...c })) }
  assert.equal(q.clips[5].anchor, undefined)
  q.clips[1].at += 6
  followShots(q, p)
  assert.equal(q.clips[5].at, cues[1].at + 2)
  assert.equal(q.clips[8].at, cues[4].at + 6)
  assert.deepEqual(p, before)
})
test('gap insert is opt-in per track, maintains source time and gain at fractional FPS, survives project round trip', () => {
  const { p, src, music, title, assets } = fixture(24000 / 1001)
  const before = structuredClone(p)
  const ccOnly = spacePlan(p, 144, 7, ['CC'])
  assert.equal(ccOnly.duration, 4368)
  assert.equal(ccOnly.clips[5].at, p.clips[5].at + 7)
  assert.deepEqual(ccOnly.clips.slice(0, 5), p.clips.slice(0, 5))
  const plan = spacePlan(p, 17, 36, ['V1', 'CC', 'T1'])
  const q = { ...p, clips: plan.clips }
  assert(validLanes(q))
  assert.equal(length(q), 4404)
  assert.equal(plan.divided, 3)
  assert.deepEqual(
    q.clips.find((c) => c.id === music.id),
    music
  )
  assert.equal(active(q, 22).find((c) => c.track === 'V1').gap, true)
  const right = active(q, 53).find((c) => c.track === 'V1')
  assert.equal(right.src, src.src + 17 / p.fps)
  assert.equal(gain(q, right, 53), gain(p, src, 17))
  assert.equal(
    alpha(
      active(q, 53).find((c) => c.track === 'T1'),
      53,
      p.fps
    ),
    alpha(title, 17, p.fps)
  )
  assert.deepEqual(parseProject(serialize(q, assets)).project, q)
  const beginning = spacePlan(p, 0, 24, ['V1'])
  assert.equal(beginning.clips.find((c) => c.id === 5).at, 12)
  assert.equal(beginning.detached, 20)
  assert.deepEqual(p, before)
})
test('partial style sync protects manual colors, copies combinations by value, keeps timeline and legacy presets', () => {
  const { p, cues, assets } = fixture()
  const [ref, a, b] = cues
  ref.y = 67
  ref.fx = { ...effects(ref), box: true, rule: true }
  ref.plate = 45
  a.color = '#ff6755'
  protect(a, ['color'])
  const original = structuredClone(p)
  let plan = syncPlan(ref, cues, ['y', 'color', 'look'])
  assert.equal(plan.protectedCount, 1)
  assert.equal(plan.changes.length, 19)
  assert.equal(plan.changes[0].color, a.color)
  assert.equal(plan.changes[0].y, 67)
  assert.equal(plan.changes[0].plate, 45)
  assert.notEqual(plan.changes[0].fx, ref.fx)
  assert.deepEqual(plan.changes[0].fx, ref.fx)
  assert.equal(plan.changes[1].text, b.text)
  plan = syncPlan(ref, [a], ['color', 'text', 'at'], false)
  const expected = { ...a, color: ref.color }
  delete expected.overrides
  assert.deepEqual(plan.changes[0], expected)
  assert.deepEqual(p, original)
  p.styles = [{ ...styleOf(ref), name: '底板' }]
  p.markers = [{ at: 12, name: '入场' }]
  const json = serialize(p, assets)
  assert.deepEqual(parseProject(json).project, p)
  assert.throws(() => parseProject(json.replace('"box": true', '"box": "no"')))
  assert.throws(() => parseProject(json.replace('"name": "底板"', '"name": "底板", "track": "CC"')))
})
test('a 3:02 1080p sequence at 4K ceiling remains 1080p, with a viable in-memory alternative', () => {
  const { p } = fixture()
  const fine = exportSpec(p, length(p), 2160, 'fine')
  assert.deepEqual([fine.width, fine.height, fine.mb, fine.tooLarge], [1920, 1080, 382, true])
  const alternative = previewAlternative(p, length(p), 2160, 'fine')
  assert.deepEqual([alternative.width, alternative.height, alternative.quality], [1920, 1080, 'standard'])
  assert(!alternative.tooLarge)
  assert.equal(previewAlternative(p, 120000, 0, 'compact'), undefined)
})

test('an adjoining announcement can shorten just the neighbouring edge with explicit opt-in', () => {
  const { p, cues } = fixture()
  const a = cues[0],
    b = cues[1]
  b.at = end(a)
  b.anchor = 1
  const before = structuredClone(p)
  const blocked = shiftPlan(p, [b.id], -5)
  assert.equal(blocked.neighbor.frames, 5)
  assert.match(blocked.error, /重叠/)
  const earlier = shiftPlan(p, [b.id], -5, { trimNeighbor: true })
  assert.equal(earlier.neighbor.clip.len, a.len - 5)
  assert.equal(earlier.neighbor.clip.at, a.at)
  assert.equal(earlier.moved[0].len, b.len)
  const later = shiftPlan(p, [a.id], 2, { trimNeighbor: true })
  assert.equal(later.neighbor.clip.at, b.at + 2)
  assert.equal(end(later.neighbor.clip), end(b))
  assert(shiftPlan(p, [b.id], -36, { trimNeighbor: true }).error)
  assert.deepEqual(p, before)
})

test('legacy colour exceptions are visible and protected before bulk recolouring', () => {
  const { cues } = fixture()
  cues[0].color = '#ffdd78'
  cues[1].color = '#ff605e'
  cues[2].color = '#65b6ff'
  const safe = syncPlan(cues[0], cues, ['color'], true, true)
  assert.equal(safe.common, '#ffffff')
  assert.equal(safe.protectedCount, 2)
  assert.equal(safe.changes.length, 17)
  const all = syncPlan(cues[0], cues, ['color'], false, false)
  assert.equal(all.changes.length, 19)
})

test('a local selects-only project needs no cut and cannot introduce an unreferenced track', () => {
  const { p } = fixture()
  p.clips = []
  p.selections = [{ name: 'long.mkv', size: 5e9, label: '开场', from: 120, to: 205, fps: 24000 / 1001 }]
  const json = serialize(p, [])
  assert.deepEqual(parseProject(json).project, p)
  const file = JSON.parse(json)
  file.version = 'clip/2'
  assert.throws(() => parseProject(JSON.stringify(file)))
  file.version = 'clip/3'
  file.project.selections[0].to = 100
  assert.throws(() => parseProject(JSON.stringify(file)))
  file.project.selections = []
  assert.throws(() => parseProject(JSON.stringify(file)))
})

test('independent effect overrides retain a chapter rule while adding a backing plate', () => {
  const { p, cues, assets } = fixture()
  const [ref, target] = cues
  target.look = 'rule'
  ref.fx = { ...effects(ref), box: true, shadow: false }
  ref.plate = 44
  protect(target, ['rule', 'shadow'])
  const plan = syncPlan(ref, [target], ['rule', 'box', 'shadow', 'plate'])
  const [updated] = plan.changes
  assert.deepEqual(effects(updated), { rule: true, stroke: false, shadow: true, box: true })
  assert.deepEqual(plan.details[0].updated, ['底板', '底板浓度'])
  assert.equal(updated.plate, 44)
  assert.deepEqual(updated.overrides, ['rule', 'shadow'])
  const clear = syncPlan(ref, [updated], ['shadow'], false)
  assert.deepEqual(clear.changes[0].overrides, ['rule'])
  assert.equal(effects(clear.changes[0]).rule, true)
  assert.equal(effects(clear.changes[0]).shadow, false)
  assert.equal(effects(target).box, false)
  p.clips = p.clips.map((c) => (c.id === target.id ? updated : c))
  assert.deepEqual(parseProject(serialize(p, assets)).project, p)
})
