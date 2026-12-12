import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { spans, toTruck, centerAt, scoreAt } from '../vis/lessons/detection.js'
import { routeCosts } from '../vis/lessons/shoot.js'
import { reads } from '../vis/lessons/attention.js'
import { boxMembership } from '../vis/lessons/sensors.js'
import { rise } from '../vis/engine/relief.js'

const file = (key) => readFileSync(new URL('../vis/data/' + key, import.meta.url))
const vehicle = JSON.parse(file('nuscenes-boxes.json')).boxes.find((b) => b.numLidarPoints === 495)
const rig = JSON.parse(file('rig.json'))
const near = (a, b, e = 1e-9) => assert.ok(Math.abs(a - b) < e, a + ' ≠ ' + b)

test('The full-size truck cutout preserves all in-box returns after aligning the long axis', () => {
  const source = file('lidar-frame.bin')
  const data = new Float32Array(source.buffer, source.byteOffset, source.byteLength / 4)
  const contains = boxMembership(vehicle)
  const {
    center,
    dimensions: [l, w, h],
    yaw
  } = vehicle
  const c = Math.cos(yaw),
    s = Math.sin(yaw)
  let count = 0
  for (let i = 0; i < data.length; i += 5) {
    const p = data.subarray(i, i + 3)
    const [x, y, z] = toTruck(vehicle, p)
    near(center[0] + c * x + s * z, p[0])
    near(center[1] + s * x - c * z, p[1])
    near(center[2] + y - h / 2, p[2])
    const inside = Math.abs(x) <= l / 2 && Math.abs(z) <= w / 2 && y >= 0 && y <= h
    assert.equal(inside, contains(p))
    if (inside) count++
  }
  assert.equal(count, 479)
})

test('The NMS threshold changes the decision precisely between 0.72 and 0.73 and leaves both rulers fixed', () => {
  const length = vehicle.dimensions[0]
  const { shared, either, iou } = spans(length, 0.72)
  near(shared[1] - shared[0], 8.601)
  near(either[1] - either[0], 11.801)
  near(iou, 8.601 / 11.801)
  for (let i = 25; i <= 95; i++) {
    const t = spans(length, i / 100)
    assert.deepEqual(t.shared, shared)
    assert.deepEqual(t.either, either)
    near(t.second[0] - t.first[0], 1.6)
    assert.equal(t.suppressed, i <= 72)
  }
  assert.equal(spans(length, iou).suppressed, false)
})

test('All 33 mountain positions use 41 point samples on each fixed trajectory and preserve mirror symmetry', () => {
  for (let i = -16; i <= 16; i++) {
    const x = i / 4
    const routes = routeCosts(x)
    const mirror = routeCosts(-x).reverse()
    for (const [j, { side, readings, score }] of routes.entries()) {
      assert.equal(readings.length, 41)
      near(score, mirror[j].score)
      let sum = 0
      for (const [k, p] of readings.entries()) {
        const u = Math.min(k / 24, 1)
        near(p.x, side * 3.64 * (3 * u * u - 2 * u * u * u))
        near(p.z, -k / 2)
        const cost = Math.exp(-((p.x - x) ** 2 + (p.z + 13) ** 2) / 8)
        near(p.value, cost)
        near(p.h, rise * cost)
        sum += cost
      }
      near(sum, score)
    }
  }
  const normal = routeCosts(-1.5)
  assert.deepEqual(
    normal.map((t) => t.score.toFixed(3)),
    ['5.815', '7.567', '0.403']
  )
  const tied = routeCosts(0)
  assert.equal(tied[0].score, tied[2].score)
  assert.ok(tied[0].score < tied[1].score)
})

test('The peak is a cell, the query starts at its centre and a residual of one cell is 60 cm', () => {
  const peak = scoreAt(0, 0)
  near(peak, 0.93)
  for (let i = -5; i <= 7; i++) for (let j = -5; j <= 5; j++) if (i || j) assert.ok(scoreAt(i, j) < peak)
  for (let i = -10; i <= 30; i++) {
    const { query, shift, x, anchor } = centerAt(i / 20)
    near(query, 84.5)
    near(anchor, -3.3)
    near(shift, i * 0.03)
    near(x, -54 + (84 + 0.5 + i / 20) * 0.6)
    near(x - anchor, shift)
  }
  near(centerAt(-0.5).x, -3.6)
  near(centerAt(0.45).x, -3.03)
  near(centerAt(1.5).x, -2.4)
  near(centerAt(1).x - centerAt(0).x, 0.6)
})

test('Spatial cross-attention allocates a complete group to every hit view, including partial hits', () => {
  const double = []
  for (let col = 64; col <= 132; col++) {
    const base = reads(rig, col, 1)
    assert.equal(base.cameras.length, 6)
    assert.equal(base.anchors.length, 4)
    assert.ok(base.hits.length >= 1)
    if (base.hits.length === 2) double.push(col)
    for (let option = 0; option <= 3; option++) {
      const { count, hits, perView, total } = reads(rig, col, option)
      assert.equal(count, 4 * (option + 1))
      assert.equal(perView, count * 8 * 4)
      assert.equal(total, perView * hits.length)
      assert.deepEqual(hits, base.hits)
    }
  }
  assert.deepEqual(double, [87, 88, 89, 110, 111])
  const example = reads(rig, 91, 1)
  assert.equal(example.hits[0].pixels.filter((p) => p.visible).length, 3)
  assert.equal(example.total, 256)
  assert.equal(reads(rig, 91, 3).total, 512)
  assert.equal(reads(rig, 87, 3).total, 1024)
})
