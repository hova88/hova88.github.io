import test from 'node:test'
import assert from 'node:assert/strict'
import { Resolution } from '../vis/engine/resolution.js'

test('resolution adapts under sustained pressure, returns to native on pause and recovers gradually', () => {
  const r = new Resolution()
  let t = 100
  const next = (ms) => r.frame(true, (t += ms))
  assert.equal(next(125), 1)
  assert.equal(next(67), 1)
  for (let j = 0; j < 36; j++) assert.equal(next(17), 1)
  for (let j = 0; j < 20; j++) next(92)
  const low = next(84)
  assert.ok(low < 0.64 && low >= 0.44)
  assert.equal(r.frame(false, t), 1)
  assert.equal(next(5300), low)
  for (let j = 0; j < 480; j++) next(16)
  assert.equal(next(16), 1)
})
