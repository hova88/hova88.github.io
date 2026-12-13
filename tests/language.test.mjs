import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  historySamples,
  pair,
  parsePair,
  forwardLeft,
  residual,
  stripFrame
} from '../vis/lessons/lettering.js'
import { roundedMap, waypointText, laneBlockage } from '../vis/lessons/experiments.js'
import { lineUp, pathCeiling } from '../vis/lessons/callouts.js'
import { branch, gap } from '../vis/lessons/motion.js'

const close = (v, expected, tol = 1e-9) => assert.ok(Math.abs(v - expected) <= tol, v + ' != ' + expected)
test('EMMA text uses forward then left, including zero padding without signed zero', () => {
  assert.equal(pair([-2.5, -1], 2), '1.00,2.50')
  assert.equal(pair([0.0031, 0], 2), '0.00,0.00')
  assert.deepEqual(parsePair('12.00,-0.41'), [0.41, -12])
  assert.deepEqual(forwardLeft([5, 7]), [-7, -5])
  for (let n = 100; n <= 500; n++) {
    const v = n / 50,
      history = historySamples(v)
    assert.deepEqual(
      history.map((r) => r.t),
      [-1.5, -1, -0.5]
    )
    history.forEach(({ pos, text, t }) => {
      const [x, z] = parsePair(text)
      assert.equal(x, 0)
      close(z, -v * t)
      close(pos[1], z)
    })
  }
})

test('Every printed road coordinate lies inside its own rounding cell. Adding a decimal can leave a point unchanged', () => {
  const examples = []
  for (let d = 0; d < 3; d++) {
    const map = roundedMap(d)
    assert.equal(map.tokens.length, 23)
    for (let i = 0; i < 23; i++) {
      const r = residual(map, i)
      assert.deepEqual(parsePair(map.tokens[i]), map.points[i])
      assert.deepEqual(r.output, map.tokens[i].split(',').map(Number))
      close(r.scale, 10 ** -d)
      for (let j = 0; j < 2; j++) {
        assert.ok(Math.abs(r.cell[j]) <= 0.5 + 1e-10)
        close(r.output[j] + r.cell[j] * r.scale, r.raw[j])
      }
      close(r.distance, map.errors[i])
      assert.ok(r.distance <= Math.SQRT1_2 * r.scale + 1e-10)
    }
    examples.push((map.errors[10] * 100).toFixed(2))
  }
  assert.deepEqual(examples, ['45.98', '5.22', '0.48'])
  assert.equal(roundedMap(1).tokens[5], '2.9,-5.3')
  assert.equal(roundedMap(2).tokens[5], '2.90,-5.30')
  assert.equal(roundedMap(1).errors[5], roundedMap(2).errors[5])
})

test('A lane gap equal to a single width just admits that width, with zero margin', () => {
  const states = [
    [0.67, 0],
    [0.68, 1],
    [1.91, 1],
    [1.92, 2],
    [3.4, 2]
  ]
  for (const [width, count] of states) {
    const lanes = laneBlockage(width)
    assert.equal(lanes.filter((l) => l.pass).length, count)
    for (const lane of lanes) {
      close(lane.clearance + lane.width, width)
      assert.equal(lane.pass, lane.clearance >= 0)
    }
  }
})

test('Exchanging any two adjacent coordinates changes ground travel and keeps every point', () => {
  for (const side of [-1, 0, 1]) {
    const base = waypointText(side)
    for (let swap = 1; swap <= 7; swap++) {
      const change = waypointText(side, swap)
      const expected = base.tokens.slice()
      expected.splice(swap - 1, 2, base.tokens[swap], base.tokens[swap - 1])
      assert.deepEqual(change.tokens, expected)
      assert.deepEqual(change.points, expected.map(parsePair))
      for (const [j, n] of change.order.entries()) {
        assert.equal(change.tokens[j], base.tokens[n])
        close(change.hops[j], gap(change.points[j], j ? change.points[j - 1] : [0, 0]))
      }
      assert.ok(change.length > base.length)
    }
    for (const invalid of [7.3, 8, -1]) assert.throws(() => waypointText(side, invalid), RangeError)
  }
  close(waypointText(0).length, 25.6)
  close(waypointText(0, 5).length, 32)
  close(waypointText(0, 7).length, 28.8)
  assert.equal(waypointText(0, 5).tokens[4], '19.20,0.00')
  assert.equal(waypointText(-1, 5).length.toFixed(2), '31.62')
})

test('The road strip is one rigid transform in all three directions, independent of reading order', () => {
  for (const side of [-1, 0, 1]) {
    const { onRoad, project } = stripFrame(side)
    const p0 = onRoad(0),
      end = onRoad(25.6)
    close(p0[0], -end[0])
    close(p0[2], end[2])
    assert.ok(p0[0] < end[0])
    for (let j = 0; j <= 120; j++) {
      const d = (25.6 * j) / 120
      const [x, y, z] = onRoad(d, 0, 1.123)
      close(y, 1.123)
      close(Math.hypot(x - p0[0], z - p0[2]), Math.hypot(...branch(side, d)))
      const [u, , v] = onRoad(d, 1.82)
      close(Math.hypot(x - u, z - v), 1.82)
    }
    for (let k = 0; k <= 7; k++) {
      const { points, length } = waypointText(side, k)
      const flat = [[0, 0], ...points].map((p, j) => {
        const [x, , z] = project(p, j * 1.053)
        return [x, z]
      })
      close(
        flat.slice(1).reduce((sum, p, i) => sum + gap(p, flat[i]), 0),
        length
      )
    }
  }
})

test('Nearby history labels keep their horizontal order, a fixed gap and the viewport insets', () => {
  const data = [
    { x: 72, width: 68 },
    { x: 60, width: 60 },
    { x: 195, width: 81 }
  ]
  const result = lineUp(data, 9, 307)
  assert.deepEqual(
    result.map((p) => p.x),
    [60, 72, 195]
  )
  assert.deepEqual(
    data.map((p) => p.x),
    [72, 60, 195]
  )
  const pair = lineUp(
    [
      { x: 90, width: 40 },
      { x: 91, width: 40 }
    ],
    0,
    200,
    5
  )
  assert.deepEqual(
    pair.map((p) => p.origin),
    [48, 93]
  )
  for (const w of [320, 375, 393, 430, 843, 1152]) {
    for (let t = 0; t <= 100; t++) {
      const row = lineUp(
        data.map((o, j) => ({ ...o, x: (t * w) / 100 + j * 2 })),
        9,
        w - 12
      )
      assert.equal(row.length, 3)
      assert.ok(row[0].origin >= 9)
      for (let i = 1; i < row.length; i++)
        assert.ok(row[i].origin >= row[i - 1].origin + row[i - 1].width + 9)
      assert.ok(row[2].origin + row[2].width <= w - 12)
    }
  }
  assert.deepEqual(lineUp(data, 10, 50), [])
})
test('A text label clears the local path even when the two neighbouring samples fold back', () => {
  const path = [
    [0, 146],
    [105, 41],
    [82, 25],
    [115, 0]
  ]
  close(pathCeiling(path, 42, 62), 65)
  close(pathCeiling(path, 80, 99), 25 - (25 * 17) / 33)
  close(pathCeiling(path.slice().reverse(), 80, 99), 25 - (25 * 17) / 33)
  close(
    pathCeiling(
      [
        [11, 95],
        [11, 29],
        [11, 33]
      ],
      9,
      13
    ),
    29
  )
  assert.equal(pathCeiling([], 100, 250), Infinity)
})
