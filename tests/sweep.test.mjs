import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { boxMembership, PROBE } from '../vis/lessons/sensors.js'
import { sweepIndex } from '../vis/lessons/sweep.js'

const { boxes } = JSON.parse(readFileSync('vis/data/nuscenes-boxes.json'))
const raw = readFileSync('vis/data/lidar-frame.bin')
const points = Array.from({ length: raw.length / 20 }, (_, i) =>
  Array.from({ length: 5 }, (_, k) => raw.readFloatLE(20 * i + 4 * k))
)
const box = boxes.find((b) => b.numLidarPoints === 495)
const sweep = sweepIndex(points, box)

test('moving the range in either direction agrees with an inclusive, yaw-only box recount', () => {
  assert.deepEqual([8, 13, 34, Infinity].map(sweep.totals), [
    [20523, 0],
    [25243, 311],
    [31852, 479],
    [34688, 479]
  ])
  const within = boxMembership(box)
  for (const r of [
    65,
    55,
    39,
    28,
    20,
    13,
    12,
    11,
    8,
    0,
    ...[PROBE, 1000, 0].map((id) => sweep.samples[id].distance)
  ]) {
    const kept = points.filter(([x, y]) => Math.hypot(x, y) <= r)
    assert.deepEqual(sweep.totals(r), [kept.length, kept.filter(within).length])
  }
})

test('the sweep selects the nearest bearing per real channel, even at a sector or turn boundary', () => {
  const angles = [
    0,
    -0.00003,
    0.00003,
    Math.PI,
    -Math.PI,
    -2 * Math.PI,
    ...Array.from({ length: 23 }, (_, i) => sweep.headingAt(i / 22))
  ]
  for (const angle of angles) {
    const sin = Math.sin(angle)
    const cos = Math.cos(angle)
    for (const r of [8, 13, 34, 65]) {
      const expected = new Map()
      for (const [id, [x, y, , , channel]] of points.entries()) {
        if (Math.hypot(x, y) > r) continue
        const offset = Math.abs(Math.atan2(-x * cos - y * sin, y * cos - x * sin))
        if (offset < (expected.get(channel)?.offset ?? 0.0065)) expected.set(channel, { id, offset })
      }
      const selection = sweep.beamAt(angle, r)
      assert.equal(selection.length, expected.size)
      for (const { id, channel } of selection) {
        assert.equal(id, expected.get(channel).id)
        expected.delete(channel)
      }
      assert.equal(expected.size, 0)
    }
  }
})

test('the point tracked into the next chapter is the return at 58% of the sweep', () => {
  const hit = sweep.samples[PROBE]
  assert.ok(hit.truck)
  assert.equal(hit.distance.toFixed(2), '11.28')
  const angle = sweep.headingAt(0.58)
  assert.ok(sweep.beamAt(angle, 34).includes(hit))
  assert.ok(!sweep.beamAt(angle, 8).includes(hit))
  assert.deepEqual(sweep.beamAt(sweep.headingAt(0), 34), sweep.beamAt(sweep.headingAt(1), 34))
})
