import test from 'node:test'
import assert from 'node:assert/strict'
import { playbackPlan, previewClock } from '../clip/playback.js'
import { active, end, length } from '../clip/model.js'
import { overlay } from '../clip/art.js'

function check(p, times) {
  const plan = playbackPlan(p, overlay)
  assert.equal(plan.duration, length(p))
  for (const t of times) {
    const expected = active(p, t)
    const future = p.clips
      .filter((c) => c.at > t && c.at <= t + Math.ceil(p.fps * 1.25))
      .sort((a, b) => a.at - b.at)
    const all = future.filter((c) => c.still && !p.muted[c.track])
    assert.deepEqual(plan.current(t), expected)
    assert.deepEqual(plan.upcoming(t), {
      next: future.filter((c) => !c.gap && !c.still && !overlay(c)).slice(0, 2),
      ahead: all.filter((c, i) => all.findIndex((d) => d.track === c.track) === i)
    })
  }
}
test('Playback matches the editor at every frame, including out points, gaps, and reverse jumps', () => {
  const clips = []
  const add = (track, at, len, on = {}) => clips.unshift({ track, at, len, id: clips.length + 1, ...on })
  for (let n = 0; n < 10; n++) {
    add('CC', n * 24 + 3, 12)
    add('V1', n * 24, 24, n % 3 === 0 ? { gap: true } : { still: n % 3 === 1 })
    add('V2', n * 24 + 5, 12, { still: n % 3 === 2 })
    add('G1', n * 24, 24, { still: true })
    add('A4', n * 24 + 3, 20)
  }
  add('A2', 1, 235)
  add('T1', 15, 17)
  add('A3', 43, 18)
  const times = Array.from({ length: 249 }, (_, i) => i)
  check({ clips, fps: 24000 / 1001, muted: { G1: true } }, [
    ...times,
    ...times.reverse(),
    ...times.map((i) => (i * 47) % 242)
  ])
})
test('Long timelines preserve the active layers in project order across cuts and sparse seeks', () => {
  const p = { clips: [], fps: 24, muted: {} }
  for (let i = 0; i < 1119; i++) {
    p.clips.push({ id: i, at: i * 96, len: 96, track: 'V1', still: i >= 17 })
    p.clips.unshift({ id: i + 1200, at: i * 96 + 4, len: 57, track: 'CC' })
    if (i % 2) p.clips.push({ id: i + 2400, at: i * 96 + 68, len: 20, track: 'CC' })
  }
  p.clips.push({ id: 7000, track: 'A2', at: 0, len: 1728 })
  const times = [0, 1, 109, 1727, 1728, 67211, 100001, 107423, 107424, 0, 1, 155, 3003, 3004]
  check(p, times)
  const plan = playbackPlan(p, overlay)
  assert.equal(plan.current(1), plan.current(3))
  const counts = new Array(4).fill(0)
  for (let t = 0; t < plan.duration; t++) counts[plan.current(t).length]++
  assert.equal(counts[0], 0)
  assert.equal(
    counts.reduce((total, n, i) => total + n * i, 0),
    p.clips.reduce((total, c) => total + end(c) - c.at, 0)
  )
})

test('Speech or score clocks hold sync under load and fall back without rewinding on a seek, stall or stop', () => {
  const clock = previewClock(120, 24, 1000)
  assert.equal(clock(998), 120)
  assert.equal(clock(1150, 120.6), 120)
  assert.equal(clock(1190, 121.2), 121)
  assert.equal(clock(1250, 121.2), 121)
  assert.equal(clock(1320, 121.2), 124)
  assert.equal(clock(1380, 120), 125)
  assert.equal(clock(1400, 999), 126)
  assert.equal(clock(1500, 127.9), 127)
  assert.equal(clock(1600), 130)
  assert.equal(clock(1650, 129.8), 130)
  assert.equal(clock(1850), 134)
  const video = previewClock(0, 24000 / 1001, 0)
  for (let i = 0; i < 500; i++) assert.equal(video((i * 1001) / 24), i)
})
