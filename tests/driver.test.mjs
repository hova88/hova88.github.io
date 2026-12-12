import test from 'node:test'
import assert from 'node:assert/strict'
import { PerspectiveCamera, Vector3 } from '../assets/vendor/three.js'
import { locate, duration, seat } from '../vis/lessons/approach.js'
import { pilot } from '../vis/lessons/pilot.js'
import {
  framed,
  verticalAngle,
  imagePoint,
  tilt,
  radians,
  directions,
  focalLength
} from '../vis/driver-optics.js'
import { teslafsdv15 } from '../vis/lessons/frontier.js'
const near = (x, y, tol = 1e-7) => assert.ok(Math.abs(x - y) < tol, x + ' ≈ ' + y)
const target = ({ side }) => [side.position, 0.717, -15]
const green = [3.01, 3.611, -21.52]

test('the seat is rigidly attached to the same braking car. The side car is independent of extrapolation', () => {
  const home = pilot()
  const map = teslafsdv15(7, { 7: 2.2 })
  const lens = new PerspectiveCamera(40, 1, 0.035, 450)
  const vehicles = (scene) => scene.root.children.filter((c) => c.travel)
  const ref = vehicles(map)
  const actual = vehicles(home)
  assert.equal(ref.length, 2)
  assert.equal(actual.length, 2)
  assert.equal(map.clock.duration, duration)
  for (const s of [0, 0.43, 0.86, 1, 1.7, 1.9, 2, 2.02, 3.36, 4.5, 0]) {
    const state = locate(s)
    map.adjust(s < 1 ? 3.4 : 2.2)
    home.draw(s / duration)
    home.look(state.bearing, 0)
    home.beforeLens(null, null, lens)
    map.draw(s / duration)
    for (const [j, node] of ref.entries()) {
      near(node.position.distanceTo(actual[j].position), 0)
      near(node.quaternion.angleTo(actual[j].quaternion), 0)
    }
    near(ref[0].position.x, state.side.position)
    near(ref[1].position.z, -state.home.position)
    near(lens.position.distanceTo(new Vector3(...seat).add(ref[1].position)), 0)
    near(new Vector3(...target(state)).project(lens).x, 0)
    for (const key of ['home', 'side']) {
      const elapsed = 0.0001
      if (s > 0)
        near(
          (locate(s + elapsed)[key].position - locate(s - elapsed)[key].position) / (2 * elapsed),
          state[key].speed,
          1e-4
        )
    }
  }
  near(locate(0).home.speed * 3.6, 27)
  assert.equal(locate(2).bearing.toFixed(1), '54.5')
  near(locate(duration).side.speed, 0)
  near(locate(duration).home.speed, 0)
})

test('framing and angular readouts match the real perspective transform on phones and widescreen', () => {
  const camera = new PerspectiveCamera(40, 1, 0.035, 450)
  for (const time of [0, 0.56, 1.1, 1.89, 2, 3.56]) {
    const q = locate(time)
    for (const yaw of [0, 18.3, 24, 36, 54.5, 64]) {
      camera.position.fromArray(q.eye)
      const angle = yaw * radians
      camera.lookAt(
        new Vector3(-Math.sin(angle), Math.tan(tilt * radians), -Math.cos(angle)).add(camera.position)
      )
      camera.updateMatrixWorld(true)
      for (const aspect of [0.64, 0.79, 1, 1.35, 1.9, 2.63]) {
        camera.aspect = aspect
        camera.fov = verticalAngle(aspect)
        camera.updateProjectionMatrix()
        for (const point of [green, target(q), [0.2, 4.5, -25]]) {
          const ref = new Vector3(...point).project(camera)
          const p = imagePoint(q.eye, yaw, aspect, point)
          near(ref.x, p.x)
          near(ref.y, p.y)
          assert.equal(framed(q, yaw, aspect, point), Math.abs(ref.x) <= 1 && Math.abs(ref.y) <= 1)
        }
      }
    }
  }
  const state = locate(2)
  assert.equal(framed(state, 0, 1.78, target(state)), false)
  assert.equal(framed(state, 24, 1.78, target(state)), true)
  assert.equal(framed(state, 24, 1.78, green), true)
  assert.equal(framed(state, 54.5, 1.78, green), false)
})

test('the two 90-degree exposures cover every viewport ray through the full 64-degree turn', () => {
  const { eye } = locate(2)
  const lens = new PerspectiveCamera(40, 1, 0.035, 450)
  lens.position.fromArray(eye)
  for (const [w, h] of [
    [375, 568],
    [412, 490],
    [960, 960],
    [1440, 900],
    [1024, 768],
    [2280, 913],
    [3840, 1152]
  ]) {
    lens.aspect = w / h
    lens.fov = verticalAngle(lens.aspect)
    lens.updateProjectionMatrix()
    near(focalLength(w, h), lens.projectionMatrix.elements[5] * h * 0.5)
    for (let yaw = 0; yaw <= 64; yaw += 1) {
      lens.lookAt(
        new Vector3(-Math.sin(yaw * radians), Math.tan(tilt * radians), -Math.cos(yaw * radians)).add(
          lens.position
        )
      )
      lens.updateMatrixWorld()
      for (let j = 0; j <= 32; j++)
        for (const y of [-1, -0.7, 0, 0.7, 1]) {
          const p = new Vector3(j / 16 - 1, y, 0.99).unproject(lens)
          const choices = directions.map((axis) => imagePoint(eye, axis, 1, p.toArray(), 0, 90))
          const inside = ({ x, y, depth }) => depth > 0 && Math.abs(x) < 1 && Math.abs(y) < 1
          // The second face is fully opaque through 75% of its width.
          const a = inside(choices[0]),
            b = inside(choices[1]) && choices[1].x < 0.5
          assert.ok(a || b, [w, h, yaw, j, y].join(' '))
        }
    }
  }
})
