import { test } from 'node:test'
import assert from 'node:assert/strict'
import { observe, lookTimes, receiver, pace, rateIndex } from '../vis/lessons/measures.js'

const close = (a, b, tol = 1e-9) => assert.ok(Math.abs(a - b) < tol, a + ' != ' + b)
test('The measured speed is the signed derivative of range in the current line of sight', () => {
  for (let deg = 0; deg <= 180; deg += 1) {
    for (const t of lookTimes) {
      const o = observe(deg, t)
      const d = 0.00001
      const derivative = (observe(deg, t + d).range - observe(deg, t - d).range) / (2 * d)
      close(derivative, o.radial, 1e-7)
      close(Math.hypot(o.nx, o.nz), 1)
      close(o.range, Math.hypot(o.x - receiver[0], o.z - receiver[1]))
      close(o.vx ** 2 + o.vz ** 2, pace ** 2)
      close(o.radial ** 2 + o.tangent ** 2, pace ** 2)
      close(o.projection[0] * o.nz - o.projection[1] * o.nx, 0)
      close(o.vx * o.nx + o.vz * o.nz, o.radial)
      if (!t) close(o.viewAngle, deg)
      assert.ok(o.range > 0)
    }
  }
})
test('A car crossing at 8 m/s has zero instantaneous radial speed but gains range within half a second', () => {
  assert.equal(observe(0).radial, 8)
  close(observe(60).radial, 4)
  assert.equal(observe(90).radial, 0)
  const after = observe(90, 0.5)
  close(after.x, 4)
  close(after.z, 0)
  close(after.separation, Math.sqrt(160) - 12)
  close(after.radial, 32 / Math.sqrt(160))
  assert.equal(after.separation.toFixed(2), '0.65')
  assert.equal(after.radial.toFixed(2), '2.53')
  assert.equal(observe(180, 0.5).radial, -8)
  assert.equal(observe(180, 0.5).range, 8)
})
test('The baseline is a rate index, fixed separately for every claim type and human comparison group', () => {
  for (const [k, values] of [
    [0, [4.8, 5.4, 5.7]],
    [1, [6.3, 7.7, 8.1]]
  ]) {
    for (const [i, value] of values.entries()) {
      const r = rateIndex(i, k)
      assert.equal(r.index, value)
      close(r.index + r.percent, r.human)
      assert.equal(r.human, 100)
      assert.equal(r.tenths, value * 10)
    }
  }
  assert.throws(() => rateIndex(3), RangeError)
  assert.throws(() => rateIndex(2, 2), RangeError)
})
