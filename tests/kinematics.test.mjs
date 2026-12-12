import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  axle,
  wheelbase,
  wheelPose,
  pedalPose,
  bikeWheel,
  crank,
  crankArm,
  thigh,
  shin
} from '../vis/engine/kinematics.js'
import { steering } from '../vis/lessons/experiments.js'
import { Group, Vector3 } from '../assets/vendor/three.js'
import { vehicle } from '../vis/engine/vehicle.js'
import { cyclist } from '../vis/engine/rider.js'

const near = (x, y) => assert.ok(Math.abs(x - y) < 1e-9, x + ' vs ' + y)

test('front-wheel axes converge on the rear axle centre of curvature', () => {
  const car = vehicle(new Group())
  const wheels = car.children[0].children.filter((c) => c.name === 'wheel')
  assert.equal(wheels.length, 4)
  for (const r of [-35, -24, -12, -4, 4, 8, 13, 24, 36]) {
    const { inner, outer } = steering(Math.abs(r))
    car.travel(0.5, 1 / r)
    for (const w of wheels) {
      const { x, z } = w.position
      const front = z < 0
      const { yaw, ratio } = wheelPose(1 / r, x, front)
      near(Math.abs(x), axle / 2)
      near(Math.abs(z), wheelbase / 2)
      near(w.rotation.y, yaw)
      near(ratio, Math.hypot(r - x, front ? wheelbase : 0) / Math.abs(r))
      if (front) {
        near(-wheelbase / Math.tan(yaw) + x, r)
        near(Math.abs(yaw), x * r > 0 ? inner : outer)
      } else near(yaw, 0)
    }
  }
})

test('cranks remain opposed and limb lengths are fixed through a pedal cycle', () => {
  const rider = cyclist(new Group())
  for (let i = 0; i < 180; i++) {
    const distance = ((2 * Math.PI * i) / 180) * bikeWheel * 2.2
    const poses = [1, -1].map((s) => pedalPose(distance, s))
    rider.travel(distance)
    rider.updateMatrixWorld(true)
    const [frame] = rider.children
    for (const [i, { hip, knee, ankle, pedal }] of poses.entries()) {
      const d = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1])
      near(d(hip, knee), thigh)
      near(d(knee, ankle), shin)
      near(d(pedal, crank), crankArm)
      assert.ok(pedal[1] > 0.16 && knee[0] > hip[0])
      // Inspect the final transforms including counter-lean, mirrored
      // parts and shoe pitch, instead of testing only the IK solution.
      const rig = frame.getObjectByName(i ? 'left' : 'right')
      const check = (part, local, expected) => {
        const world = rig.getObjectByName(part).localToWorld(new Vector3(...local))
        near(world.distanceTo(frame.localToWorld(new Vector3(...expected))), 0)
      }
      check('thigh', [0, thigh, 0], hip)
      check('shin', [0, shin, 0], knee)
      check('shoe', [0, 0, 0], pedal)
      check('shoe', [-0.067, 0.082, 0], ankle)
      check('crank', [0, crankArm, 0], [...pedal.slice(0, 2), i ? -0.101 : 0.101])
    }
    for (const j of [0, 1]) near((poses[0].pedal[j] + poses[1].pedal[j]) / 2, crank[j])
  }
})
