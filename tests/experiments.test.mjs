import { test } from 'node:test'
import assert from 'node:assert/strict'
import { traverse, slice, scoreMask } from '../vis/lessons/occupancy.js'
import {
  travel,
  plan,
  egoAt,
  bicycle,
  gap,
  sagitta,
  ddim,
  proposals,
  rank,
  integrate,
  ade,
  sightLine,
  preference,
  viewHits,
  conflict
} from '../vis/lessons/motion.js'
import {
  replay,
  delayedTurn,
  footprint,
  pdms,
  tests,
  roundedMap,
  waypointText,
  laneBlockage,
  steering,
  approach,
  rerun,
  parkingScores,
  clipClock
} from '../vis/lessons/experiments.js'
import { random } from '../vis/engine/geometry.js'

const near = (a, b, eps = 1e-7) => assert.ok(Math.abs(a - b) < eps, a + ' ≈ ' + b)
test('Occ3D ray traversal stops at first surface, handles corner ties and separates visibility from ground truth', () => {
  assert.deepEqual(traverse(0, 0, 0, 2), [
    [0, 0],
    [0, 1],
    [0, 2]
  ])
  assert.deepEqual(traverse(2, 2, 0, 0), [
    [2, 2],
    [1, 1],
    [0, 0]
  ])
  assert.deepEqual(traverse(0, 0, 0, 0), [[0, 0]])
  const a = slice(),
    b = slice(4.8)
  assert.equal(a.length, 29 * 48)
  const at = (j) => a.find((v) => v.i === 0 && v.j === j)
  assert.deepEqual([at(17).seen, at(17).solid], [true, false])
  assert.deepEqual([at(18).seen, at(18).solid], [true, true])
  assert.deepEqual([at(19).seen, at(19).solid], [false, true])
  assert.deepEqual([at(38).seen, at(38).solid], [false, false])
  assert.ok(b.every((v, i) => v.seen || !a[i].seen))
  assert.equal(a.filter((v) => v.j >= 40 && v.seen && v.solid).length, 0)
  assert.equal(b.filter((v) => v.j >= 40 && v.seen && v.solid).length, 2)
  assert.equal(scoreMask(b, true).valid, b.length)
  assert.notEqual(scoreMask(b, false).iou, scoreMask(b, true).iou)
})

test('UniAD and VAD teaching cases obey the time at intersection and the arc error bound', () => {
  near(travel(10, 6, 2), 9)
  near(gap(egoAt(2), bicycle(2, 4)), 0)
  near(gap(egoAt(1), bicycle(1, 4)), 8.5)
  const initial = plan(4, 0.7, 0),
    changed = plan(4, 0.7, 12)
  assert.equal(initial.a, 0)
  assert.equal(changed.a, 2.75)
  assert.ok(initial.risk > changed.risk)
  near(changed.total, changed.loss * 0.25 + changed.risk * 12)
  near(sagitta(2), 24 * (1 - Math.cos(Math.PI / 12)))
  assert.ok(sagitta(2) > sagitta(6) && sagitta(6) > sagitta(18))
})

test('NAVSIM keeps the logs fixed, separates steering delay from plan, and reproduces v1 weighted penalties', () => {
  assert.deepEqual(replay(4, 0).logged, replay(4, 2).logged)
  assert.deepEqual(replay(4, 2).ego, [0, -9])
  assert.deepEqual(delayedTurn(0.5, 0.5).point, [0, -3])
  near(delayedTurn(4, 0).theta, 24 / 25)
  near(gap(delayedTurn(4, 0).point, delayedTurn(4, 0.5).point), 2.61, 0.01)
  assert.ok(footprint(1.04).compliant)
  assert.ok(!footprint(1.05).compliant)
  tests.forEach((config, i) => near(pdms(config).score, [11 / 12, 6 / 12, 0, 11 / 24][i]))
})

test('EMMA text coordinates preserve direction, units and decimal precision', () => {
  for (const d of [0, 1, 2]) {
    const q = roundedMap(d)
    assert.ok(Math.max(...q.errors) <= Math.SQRT2 * 0.5 * 10 ** -d)
  }
  for (const side of [-1, 0, 1]) {
    const { points, tokens } = waypointText(side)
    assert.equal(tokens.length, 8)
    assert.ok(points.every(([, z]) => z < 0))
    near(Math.sign(points.at(-1)[0]), side)
  }
  assert.deepEqual(
    laneBlockage(1.4).map((l) => l.pass),
    [false, true]
  )
})

test('DiffusionDrive teaching denoiser has deterministic anchors and a consistent two-step DDIM solution', () => {
  near(ddim(0.1, 0.2, 0.25, 0), 0.2)
  const tracks = proposals(3, 0.24, random(12))
  assert.equal(tracks.length, 9)
  for (const { noisy, mid, final } of tracks) {
    assert.deepEqual(noisy[0], [0, 0])
    for (let i = 0; i < 17; i++)
      for (let d = 0; d < 2; d++) near(ddim(noisy[i][d], final[i][d], 0.24, 0.24 * 0.38), mid[i][d])
  }
  assert.deepEqual(tracks, proposals(3, 0.24, random(12)))
  for (const side of [-1, 1]) assert.equal(rank(tracks, side)[0].side, side)
})

test('Waymo counterfactuals and Alpamayo motion examples separate measured geometry from prediction error', () => {
  near(24 - travel(3, 8, 2), 9)
  const sight = (x) => sightLine([0, -0.81], [-6, -15], [x, -7.1], [2.52, 7])
  assert.equal(sight(-7), null)
  assert.ok(sight(-3))
  const straight = integrate(0),
    left = integrate(-0.05),
    right = integrate(0.05)
  assert.equal(straight.path.length, 65)
  near(straight.path.at(-1)[1], -25.6)
  near(right.theta, 1.28)
  near(right.path[64][0], -left.path[64][0])
  near(ade(right.path, right.path), 0)
  assert.ok(ade(left.path, right.path) > 0)
})

test('XPENG chapter demonstrates one common centre of rotation and isolated control delay', () => {
  for (const radius of [4, 6.5, 11, 14]) {
    const { inner, outer, equivalent } = steering(radius)
    assert.ok(inner > equivalent && outer < equivalent)
    near(2.85 / Math.tan(inner) + 0.82, radius)
    near(2.85 / Math.tan(outer) - 0.82, radius)
  }
  const { target, seconds, brake } = approach(13)
  near(travel(seconds, 6, brake), target)
  near(rerun(0.2).error, 1.2)
  near(rerun(0.4).remaining, -0.4)
})

test('FSD teaching parameters change field overlap, route ranking and parking preference without conflating playback with delay', () => {
  assert.equal(viewHits(0).filter(Boolean).length, 1)
  assert.equal(viewHits(25).filter(Boolean).length, 2)
  assert.deepEqual(viewHits(180), viewHits(-180))
  assert.ok(preference(4)[0] < preference(4)[1])
  assert.ok(preference(9)[0] > preference(9)[1])
  assert.deepEqual(
    [0, 1, 2].map((k) => parkingScores(k).chosen),
    [0, 0, 1]
  )
  near(clipClock(8).fullBatch, 8 / 36)
  near(clipClock(8).firstTime, 7 / 36)
  near(clipClock(8).interval, 1 / 36)
  near(conflict(2.2), 0.6)
  assert.equal(conflict(2.8), 0)
})
