import test from 'node:test'
import assert from 'node:assert/strict'
import { playbackPlan, previewClock, audioPosition } from '../clip/playback.js'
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
      next: future
        .filter((c) => !c.gap && !c.still && !overlay(c))
        .filter((c, i, items) => items.findIndex((d) => d.track === c.track) === i),
      ahead: all.filter((c, i) => all.findIndex((d) => d.track === c.track) === i)
    })
  }
}
test('Coincident music and effects edits leave a warm voice decoder and hand off the clock', () => {
  const cut = 18087
  const clips = ['A2', 'A3', 'A4'].flatMap((track, i) => [
    { track, id: i, at: 0, src: 0, len: cut },
    { track, id: i + 3, at: cut, src: 12.5, len: 15 },
    { track, id: i + 6, at: cut + 15, src: 0, len: 80 }
  ])
  const project = { fps: 24, muted: {}, clips }
  const plan = playbackPlan(project, overlay)
  assert.deepEqual(plan.upcoming(cut - 10).next.map(c => c.id), [3, 4, 5])
  assert.deepEqual(plan.upcoming(cut).next.map(c => c.id), [6, 7, 8])
  const players = new Map([
    [2, { currentTime: (cut - 1) / 24, readyState: 4 }],
    [3, { currentTime: 12.75, readyState: 3 }],
    [5, { currentTime: 12.625, readyState: 4 }]
  ])
  const pos = (t) => audioPosition(project, plan.current(t), players)
  assert.equal(pos(cut - 1), cut - 1)
  assert.equal(pos(cut + 3), cut + 3)
  players.get(5).seeking = true
  assert.equal(pos(cut + 3), cut + 6)
  players.get(5).seeking = false
  project.muted.A4 = true
  assert.equal(pos(cut + 3), cut + 6)
  project.solo = 'A3'
  assert.equal(pos(cut + 3), undefined)
})

test('A clean split continues the decoder, but moving, trimming or swapping the source breaks continuity', () => {
  const take = { track: 'A4', at: 0, id: 1, asset: 0, src: 0.1, len: 10 }
  const tail = { ...take, id: 2, at: 10, src: 0.1 + 10 / 24 }
  const plan = (overrides) => playbackPlan({ fps: 24, clips: [{ ...tail, ...overrides }, take], muted: {} }, overlay)
  assert.equal(plan({}).previousAudio.get(2), 1)
  assert.deepEqual(plan({}).upcoming(0).next, [])
  for (const edit of [{ at: 11 }, { src: tail.src + 1 / 48000 }, { asset: 1 }, { track: 'A3' }]) {
    const changed = plan(edit)
    assert.equal(changed.previousAudio.size, 0)
    assert.equal(changed.upcoming(0).next[0].id, 2)
  }
})

test('Tiny timestamp advances on a stalled device cannot hold playback before minute 15', () => {
  const origin = 900 * 24 - 2
  const clock = previewClock(origin, 24, 0)
  let previous = origin
  for (let t = 0; t < 10000; t += 16) {
    const at = clock(t, origin + (24 * t) / 1e6)
    assert.ok(at >= previous)
    previous = at
  }
  assert.ok(previous >= origin + 230)
  assert.ok(clock(10000, previous + 1) > previous)
})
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
