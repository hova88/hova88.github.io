import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Group, Box3, Vector3 } from '../assets/vendor/three.js'
import { vehicle } from '../vis/engine/vehicle.js'
import { passenger } from '../vis/engine/passenger.js'
import { axle, wheelbase, tireRadius } from '../vis/engine/kinematics.js'
import { boarding, noseDistance } from '../vis/lessons/arrivals.js'
import { rerun } from '../vis/lessons/experiments.js'
import { toLine } from '../vis/lessons/station.js'

const near = (a, b, e = 1e-8) => assert.ok(Math.abs(a - b) < e, a + ' vs ' + b)

test('The luggage and soles make contact. The front apron defines zero for every range.', () => {
  const parent = new Group()
  const p = passenger(parent, [3.144, 0.163, 3.641], 1.909)
  p.updateMatrixWorld(true)
  const shape = new Box3().setFromObject(p.children[0], true)
  near(shape.min.y, 0.163)
  assert.ok(shape.min.x > 2.46)
  assert.ok(shape.max.y > 1.84 && shape.max.y < 2)
  const car = vehicle(parent),
    nose = noseDistance(car)
  assert.ok(nose > 2.43 && nose < 2.44)
  for (const distance of [-1, 0, 2, 13, 21]) {
    car.position.z = distance + nose
    car.updateMatrixWorld(true)
    near(new Box3().setFromObject(car.children[0], true).min.z, distance)
  }
})
test('The two moves meet at rest with zero steering and identical spoke phases', () => {
  const car = vehicle(new Group())
  const nose = noseDistance(car)
  const arrive = boarding(1, true, nose),
    leave = boarding(0, false, nose)
  for (const k of ['x', 'z', 'yaw', 'curvature']) near(arrive[k], leave[k])
  near(arrive.z - nose, 2)
  near(arrive.curvature, 0)
  car.travel(arrive.rolled, arrive.curvature)
  for (const wheel of car.children[0].children.filter((w) => w.name === 'wheel')) {
    const x = wheel.position.x,
      front = wheel.position.z < 0
    near(-wheel.rotation.x * tireRadius, leave.rolled(x, front))
    near(wheel.rotation.y, 0)
  }
})
test('All four wheels follow their tangents and roll by the length of their own path', () => {
  const nose = noseDistance(vehicle(new Group()))
  const car = vehicle(new Group())
  const at = (u, enter) => {
    const p = boarding(u, enter, nose)
    car.position.set(p.x, 0, p.z)
    car.rotation.y = p.yaw
    car.travel(p.rolled, p.curvature)
    car.updateMatrixWorld(true)
    return car.children[0].children
      .filter((w) => w.name === 'wheel')
      .map((w) => {
        const tangent = new Vector3(0, 0, -1).applyAxisAngle(new Vector3(0, 1, 0), p.yaw + w.rotation.y)
        return { hub: w.getWorldPosition(new Vector3()), roll: -w.rotation.x * tireRadius, tangent }
      })
  }
  for (const enter of [true, false]) {
    const first = at(0, enter)
    let old = first
    const sum = [0, 0, 0, 0]
    for (let step = 1; step <= 512; step++) {
      const state = at(step / 512, enter)
      for (const [i, now] of state.entries()) {
        const last = old[i],
          offset = now.hub.clone().sub(last.hub)
        sum[i] += offset.length()
        const mean = last.tangent.clone().add(now.tangent).normalize()
        assert.ok(offset.normalize().dot(mean) > 0.99999999)
        near(now.roll - first[i].roll, sum[i], 0.00001)
      }
      old = state
    }
    near(first[0].hub.distanceTo(first[1].hub), wheelbase)
    near(first[0].hub.distanceTo(first[2].hub), axle)
  }
})
test('Sampling at equal times gives the 7:5:3:1 split, at every starting point', () => {
  for (let d = 6; d <= 21; d += 0.5) {
    const { duration, sample } = rerun(0, false, d)
    const points = Array.from({ length: 5 }, (_, i) => sample((i * duration) / 4))
    for (let i = 0; i < 4; i++) {
      near(points[i].velocity, 6 - 1.5 * i)
      near(points[i].range - points[i + 1].range, ((7 - 2 * i) * (d - 2)) / 16)
    }
    near(points[4].velocity, 0)
    near(points[4].range, 2)
    near(points[2].covered, 0.75 * (d - 2))
    near(sample(duration + 3).range, 2)
  }
})
test('Response delay changes the stopping distance or the deceleration, as selected', () => {
  for (let ms = 0; ms <= 500; ms += 25) {
    const delay = ms / 1000,
      same = rerun(delay),
      again = rerun(delay, true)
    near(same.at(delay), 0.006 * ms)
    near(same.sample(delay).velocity, 6)
    near(same.brake, 18 / 11)
    near(same.error, 0.006 * ms)
    near(same.remaining, 2 - 0.006 * ms)
    near(again.error, 0)
    near(again.brake, 18 / (11 - 0.006 * ms))
    near(again.sample(again.duration).range, 2)
  }
})
test('The retakes use the moving nose. The resting position matches the chosen row, even after seeking.', () => {
  // The engraving texture needs a small 2D canvas in browsers.
  globalThis.document = { createElement: () => ({ getContext: () => ({ fillText() {} }) }) }
  try {
    for (const repeat of [false, true]) {
      const m = toLine(13, repeat ? 200 : null)
      const car = m.root.children.find((c) => c.travel)
      const nose = noseDistance(car)
      const z = () => car.position.z - nose
      m.print(0.24)
      m.draw(0)
      near(z(), 13)
      m.draw(1)
      near(z(), repeat ? 0.8 : 2)
      m.draw(0.182)
      assert.ok(z() < 13 && z() > 2)
      m.print(null)
      m.adjust(repeat ? 500 : 13, repeat ? 1 : 2)
      m.draw(0.58)
      near(z(), repeat ? 2 : 4.75)
      assert.equal(m.trace.selected, repeat ? 1 : 2)
      m.adjust(repeat ? 500 : 21)
      m.draw(0.115)
      near(z(), repeat ? -1 : 2)
      near(m.handle.at.getWorldPosition(new Vector3()).z, repeat ? -1 : 21)
      assert.equal(m.probe.target, m.probe.home)
    }
  } finally {
    delete globalThis.document
  }
})
