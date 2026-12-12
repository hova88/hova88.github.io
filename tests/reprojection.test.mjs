import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { PerspectiveCamera, Vector3 } from '../assets/vendor/three.js'
import { compose } from '../vis/engine/depth.js'
import { transform, PROBE } from '../vis/lessons/sensors.js'
import {
  planeDepth,
  pickReturn,
  projectReturns,
  reconstruction,
  projectionSource
} from '../vis/lessons/reprojection.js'

const rig = JSON.parse(readFileSync('vis/data/rig.json'))
const raw = readFileSync('vis/data/lidar-frame.bin')
const points = Array.from({ length: raw.length / 20 }, (_, i) =>
  Array.from({ length: 5 }, (_, k) => raw.readFloatLE(20 * i + 4 * k))
)
const near = (x, y) => assert.ok(Math.abs(x - y) < 0.000001, x + ' ≈ ' + y)
const front = projectReturns(rig.cameras[1], points)
const source = projectionSource({ rig, points }, 1, front)

test('one physical sample keeps its sensor, pixel and depth through the inspection lens', () => {
  assert.equal(source.index, 1)
  assert.equal(source.shot(1).hits, front)
  const hit = pickReturn(front)
  assert.equal(hit.id, PROBE)
  assert.deepEqual(
    [hit.horizontal, hit.d].map((x) => x.toFixed(2)),
    ['11.28', '10.06']
  )
  assert.deepEqual(
    [hit.u, hit.v, hit.d].map((x) => x.toFixed(1)),
    ['293.5', '438.3', '10.1']
  )
  assert.equal(pickReturn(front, front[18].id), front[18])
  for (let k = 0; k < 6; k++) {
    const { hits, camera } = source.shot(k)
    assert.equal(source.shot(k).hits, hits)
    assert.equal(camera, rig.cameras[k])
    assert.equal(hits.length, [3704, 3067, 3079, 4097, 4826, 3379][k])
    assert.ok(hits.includes(pickReturn(hits)))
    assert.equal(
      hits.some((hit) => hit.id === PROBE),
      k === 1
    )
  }
})

test('all six point sets coincide with the camera frame on the last exposure and stay on their calibrated rays', () => {
  for (let k = 0; k < 6; k++) {
    const { camera, hits } = source.shot(k)
    const [[fx, , cx], [, fy, cy]] = camera.cam2img
    for (const hit of hits) {
      const point = points[hit.id]
      const actual = transform(camera.lidar2cam, point)
      near(hit.horizontal, Math.hypot(point[0], point[1]))
      const [x, y, z] = reconstruction(camera, hit, 1)
      near(actual[0], x)
      near(actual[1], -y)
      near(actual[2], -z)
      for (const amount of [0, 0.089, 0.34, 0.67, 1]) {
        const [x, y, z] = reconstruction(camera, hit, amount)
        near((fx * x) / -z + cx, hit.u)
        near((fy * y) / z + cy, hit.v)
        near(-z, (1 - amount) * planeDepth + amount * actual[2])
      }
    }
  }
})

test('off-axis projection matches every pixel on the original plate and frames the return on a dolly out', () => {
  const lens = new PerspectiveCamera(41, 1, 0.019, 224)
  for (let k = 0; k < 6; k++) {
    const { hits, camera } = source.shot(k)
    for (const [w, h] of [
      [1440, 670],
      [375, 536],
      [320, 780],
      [858, 214],
      [842, 762]
    ]) {
      const ratio = Math.min((0.932 * h) / 900, (0.935 * w) / 1600)
      for (const t of [0, 0.16, 0.34, 0.77, 1]) {
        // Sweep the whole frame using the four corners and a regular set of
        // measured samples. Include the nearest and the farthest returns.
        const subset = hits.filter((_, i) => i % 71 === 0)
        subset.push(
          hits.reduce((a, b) => (a.d < b.d ? a : b)),
          hits.reduce((a, b) => (a.d > b.d ? a : b))
        )
        for (const q of [
          [0, 0],
          [1600, 900],
          [0, 900],
          [1600, 0]
        ]
          .map(([u, v]) => ({ u, v, d: 112 }))
          .concat(subset)) {
          const p = new Vector3(...reconstruction(camera, q, t))
          compose(lens, camera, p, t, w, h)
          p.project(lens)
          if (!t) {
            near((1 + p.x) * w * 0.5, w * 0.5 + (q.u - 800) * ratio)
            near((1 - p.y) * h * 0.5, h * 0.5 + (q.v - 450) * ratio)
          }
          assert.ok(
            Math.abs(p.x) < 0.96 && Math.abs(p.y) < 0.96 && Math.abs(p.z) < 1,
            [w, h, t, p.x, p.y, p.z].join(' ')
          )
        }
      }
    }
  }
})
