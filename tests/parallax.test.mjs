import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Group, Vector3, PerspectiveCamera, Raycaster } from '../assets/vendor/three.js'
import { lorry, cyclist } from '../vis/engine/street.js'
import {
  exposures,
  door,
  camera,
  intercept,
  scan,
  pixel,
  scanner,
  misalignment,
  transmission,
  densities,
  sights
} from '../vis/lessons/parallax.js'

const close = (a, b, eps = 1e-7) => assert.ok(Math.abs(a - b) < eps, a + ' != ' + b)
const lens = ({ focal, width, height }) =>
  new PerspectiveCamera((360 / Math.PI) * Math.atan(height / (2 * focal)), width / height, 0.069, 220)
test('The physical door projects to both height brackets at every marked second', () => {
  const eye = lens(camera)
  for (let i = 0; i <= 16; i++)
    for (let t = 0; t <= 3; t++) {
      const { recorded, action, delta } = exposures(t, i / 4)
      assert.ok(delta >= 0)
      close(delta, recorded.d - action.d)
      for (const reading of [recorded, action]) {
        eye.position.set(0, camera.level, -camera.forward - reading.d)
        eye.updateMatrixWorld()
        const [top, bottom] = [0.5, -0.5].map((k) =>
          new Vector3(0.612, door.centre + k * door.height, door.truck + 3.4835).project(eye)
        )
        close(((top.y - bottom.y) * camera.height) / 2, reading.height)
        assert.ok(Math.max(Math.abs(top.y), Math.abs(bottom.y)) < 1)
      }
    }
  const m = exposures(3, 2)
  assert.equal(m.delta, 9)
  assert.equal(m.recorded.height.toFixed(1), '193.7')
  assert.equal(m.action.height.toFixed(1), '97.9')
  assert.equal(exposures(3, 4).action.d, 8)
})
test('A visible helmet can share the view with a wheel still behind the truck', () => {
  const g = new Group()
  const truck = lorry(g, [-5.25, 0, -7.1])
  const rider = cyclist(g, [-6, 0, -15])
  const [helmet, back, front] = intercept(truck, rider)
  assert.equal(helmet.hit, null)
  assert.ok(helmet.foot < helmet.distance && helmet.foot > 0)
  assert.ok(back.foot < back.hit.distance && back.hit.distance < back.distance)
  assert.equal(front.hit, null)
  truck.position.x = -7
  assert.ok(intercept(truck, rider).every((r) => !r.hit))
  truck.position.x = -3
  assert.ok(intercept(truck, rider).every((r) => r.hit))
})
test('The three witness marks use the same depth as the level weather camera', () => {
  const eye = new PerspectiveCamera()
  eye.position.set(-0.504, 1.954, 0)
  eye.lookAt(-0.504, 1.954, -16.671)
  eye.updateMatrixWorld()
  const depth = sights.map(([, p]) => -new Vector3(...p).applyMatrix4(eye.matrixWorldInverse).z)
  assert.deepEqual(depth, [5, 15, 25])
  const values = densities.map((rho) => depth.map((d) => (transmission(rho, d) * 100).toFixed(1)))
  assert.deepEqual(values, [
    ['99.9', '99.2', '97.8'],
    ['97.5', '79.4', '52.7'],
    ['90.8', '42.1', '9.0']
  ])
})
const truck = lorry(new Group(), [0, 0, 0])
const readings = scan(truck)
test('The sampled door, trim and centre gap have distinct depths and agree with full-mesh raycasts', () => {
  assert.equal(readings.length, 483)
  assert.ok(new Set(readings.map((p) => p.z.toFixed(4))).size >= 4)
  const eye = new Vector3(0, scanner.y, scanner.z)
  for (const p of readings) {
    const cast = new Raycaster(eye, p.clone().sub(eye).normalize())
    const hit = cast.intersectObject(truck, true)[0]
    close(p.distanceTo(hit.point), 0, 2e-6)
  }
})
test('Projection matches the actual camera even with shifted returns on the far side', () => {
  const eye = lens(scanner)
  eye.position.set(0, scanner.y, scanner.z)
  eye.updateMatrixWorld()
  for (const bias of [-1.5, -0.5, 0, 0.5, 1.5]) {
    for (const p of readings) {
      const { u, v } = pixel(p, bias)
      const q = p.clone()
      q.z += bias
      q.project(eye)
      close(u, (1 + q.x) * 480)
      close(v, (1 - q.y) * 270)
      assert.ok(v >= 0 && v < 540 && u >= 0 && u < 960)
    }
  }
})
test('The optical centre can remain registered despite a depth bias at every sample', () => {
  for (let value = -30; value <= 30; value++) {
    const bias = value * 0.05
    const { depthRMSE, pixelRMSE, selected } = misalignment(readings, bias)
    close(depthRMSE, Math.abs(bias))
    close(selected[0].error, 0)
    if (!value) assert.equal(pixelRMSE, 0)
    else assert.ok(selected[2].error > selected[1].error && selected[1].error > 0)
  }
  assert.equal(misalignment(readings, 0.5).selected[2].error.toFixed(2), '21.60')
  assert.equal(misalignment(readings, -0.5).selected[2].error.toFixed(2), '18.52')
})
