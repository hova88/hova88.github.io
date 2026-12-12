import test from 'node:test'
import assert from 'node:assert/strict'
import { fusion } from '../vis/lessons/sensors.js'

const close = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-9, actual + ' ≠ ' + expected)
test('Ablation removes the product at one spatial position on both channels before the affine map', () => {
  for (const visual of [true, false]) {
    for (const lidar of [true, false]) {
      const base = fusion(visual, lidar)
      for (let k = 0; k < 9; k++) {
        const trial = fusion(visual, lidar, k)
        const a = base.a - (visual ? base.visual[k] * base.wc[k] : 0)
        const b = base.b - (lidar ? base.lidar[k] * base.wl[k] : 0)
        close(trial.a, a)
        close(trial.b, b)
        close(trial.baseline, base.out)
        close(trial.out, Math.max(0, 1.2 * (a + b) - 0.1))
      }
    }
  }
})
test('A negative neighbour can raise the output on removal, and a centre can cause clipping', () => {
  const sample = fusion(true, true, 5)
  close(sample.vision[5], -0.067)
  close(sample.depth[5], 0.028)
  close(sample.baseline, 1.01456)
  close(sample.out, 1.06136)
  close(fusion(true, true, 4).out, 0)
  close(fusion(false, true, 4).out, 0.0056)
  for (const corner of [0, 2, 6, 8]) close(fusion(true, true, corner).out, 1.01456)
})
