import test from 'node:test'
import assert from 'node:assert/strict'
import { random } from '../vis/engine/geometry.js'
import { branchPath, proposals, rank, barrier, barrierSize } from '../vis/lessons/motion.js'
import { chain, clusters, commonDensity, diffusiondrive } from '../vis/lessons/diffusion.js'

const close = (x, y, d = 1e-8) => assert(Math.abs(x - y) < d, x + ' differs from ' + y)
const sample = (n = 3, sigma = 0.24) => proposals(n, sigma, random(111))
test('Overlap is the integrated minimum of two equal-width Gaussian densities', () => {
  close(commonDensity(0, 1), 1)
  close(commonDensity(2, 1), 0.3173105078629141)
  close(commonDensity(12, 3), 0.0455002638963584)
  close(commonDensity(16, 1), 0)
  for (let j = 1; j <= 16; j++) {
    let prior = 0
    for (let i = 1; i <= 40; i++) {
      const s = i * 0.02
      const { means, width, distance, overlap } = clusters(s, j)
      close(width, s * 5)
      close(means[2][0], -means[0][0])
      close(means[0][1], means[2][1])
      close(means[0][1], branchPath(-1)[j][1] * Math.sqrt(1 - s * s))
      assert(overlap >= prior && overlap <= 1)
      prior = overlap
      if (j <= 5) {
        close(distance, 0)
        close(overlap, 1)
      } else assert(distance > 0)
    }
  }
  close(clusters(0.24, 11).overlap, 0.01857524416)
  close(clusters(0.7, 11).overlap, 0.55270332782)
})
test('Changing sample count never moves existing points, and both DDIM updates retain the same residual', () => {
  for (const sigma of [0.02, 0.24, 0.66, 0.8]) {
    const full = sample(6, sigma)
    for (let n = 1; n <= 6; n++)
      assert.deepEqual(
        sample(n, sigma),
        full.filter((t) => t.i < n)
      )
    for (const t of full) {
      const levels = chain(t, sigma)
      assert.deepEqual(
        levels.map((l) => l.width),
        [sigma, sigma * 0.38, 0]
      )
      for (const level of levels) {
        const { width, points, error, rms } = level
        assert.equal(points.length, 17)
        assert.equal(error[0], 0)
        close(rms, Math.hypot(...error) / 4)
        for (let k = 1; k <= 16; k++)
          for (let a = 0; a < 2; a++) {
            const target = t.final[k][a]
            const eps = (t.noisy[k][a] - Math.sqrt(1 - sigma * sigma) * target) / (sigma * 5)
            close(points[k][a], Math.sqrt(1 - width * width) * target + width * 5 * eps)
          }
      }
    }
  }
})
test('All three suspended tiers plot the same sample that appears on the density surface', () => {
  const values = [3, 0.24, 1, 1]
  const track = sample()[0]
  const m = diffusiondrive(1, values, { target: 11 })
  assert.equal(m.metrics[2][1], '1.86%')
  const trio = diffusiondrive(2, values, { target: m.probe.target })
  assert.equal(trio.probe.nodes.length, 48)
  for (const k of [1, 5, 6, 11, 16]) {
    m.adjust(0.24, k)
    const [x, z] = track.noisy[k]
    assert.equal(m.trace.rows[0][2], x.toFixed(2) + ', ' + (-z).toFixed(2))
    for (const [j, state] of chain(track, 0.24).entries()) {
      trio.adjust(j, k)
      trio.draw(0.3)
      assert.equal(trio.trace.selected, k - 1)
      const p = trio.probe.nodes[k - 1 + 16 * j]
      assert.equal(p.index, k)
      close(p.object.position.x, state.points[k][0])
      close(p.object.position.z, state.points[k][1])
      assert.equal(trio.trace.rows[k - 1][j + 1], p.object.position.x.toFixed(3))
      assert.equal(trio.metrics[2][1], state.error[k].toFixed(3) + ' m')
    }
  }
})
test('A soft obstacle penalty can select a line that intersects the footprint', () => {
  const t = sample()
  const [a] = rank(t, 0)
  const [b] = rank(t, 0, false)
  assert.equal(a.side, 1)
  assert.equal(a.contact, null)
  assert.equal(b.side, 0)
  assert.deepEqual(a.final, t.find((q) => q.side === a.side && q.i === a.i).final)
  const [collision] = rank(sample(5), 0)
  assert.equal(collision.side, 0)
  assert.equal(collision.i, 4)
  close(collision.score, 7.0672169204)
  close(collision.contact[1], barrier[1] + barrierSize[1] / 2)
  assert(Math.abs(collision.contact[0] - barrier[0]) <= barrierSize[0] / 2)
  for (const x of rank(sample(6), 0, false)) {
    assert.equal(x.contact, null)
    close(x.score, x.clearScore)
    close(x.clearScore - x.workScore, 4 * Math.exp((-x.clearance * x.clearance) / 3))
  }
})
