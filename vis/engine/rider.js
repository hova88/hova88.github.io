import * as T from '../../assets/vendor/three.js'
import { add, bar, batchMeshes, box, C, cyl, group, ink, paint, shadow, sphere, tau } from './geometry.js'
import { bikeWheel, crank, pedalPose } from './kinematics.js'

function section(parent, material, radius, lower = radius) {
  const limb = cyl(parent, [0, 0, 0], lower, 1, material, 12, radius)
  const a = new T.Vector3(),
    b = new T.Vector3(),
    up = new T.Vector3(0, 1, 0)
  return (from, to) => {
    a.fromArray(from)
    b.fromArray(to)
    limb.position.lerpVectors(a, b, 0.5)
    limb.scale.y = a.distanceTo(b)
    limb.quaternion.setFromUnitVectors(up, b.sub(a).normalize())
  }
}

export function cyclist(g, pos) {
  const bike = group(g, pos)
  const graphite = paint(0x152636, 0.16, 0.35),
    silver = paint(0xa5bccb, 0.57, 0.26)
  const jacket = paint(0xe79732, 0.06, 0.47),
    framePaint = paint(0x29869a, 0.43, 0.27)
  const pants = paint(0x203d54, 0.08, 0.61),
    skin = paint(0xbd896a, 0.04, 0.68)
  const stripe = ink(0xffdf9c),
    helmet = paint(0xf3f1e6, 0.11, 0.26)
  const fixed = group(bike)
  const oval = (p, d, m, rz = 0) => {
    const obj = sphere(fixed, p, 1, m)
    obj.scale.set(...d)
    obj.rotation.z = rz
    return obj
  }
  const torus = (g, r, wire, m) => add(g, new T.Mesh(new T.TorusGeometry(r, wire, 8, 44), m))
  const [cx, cy] = crank
  const rear = [-0.533, bikeWheel, 0],
    front = [0.533, bikeWheel, 0]
  const bottom = [cx, cy, 0],
    seat = [-0.139, 0.887, 0],
    steer = [0.309, 0.888, 0]
  // Rear and front triangles, fork, seat post, chain and bars.
  for (const [a, b, r] of [
    [bottom, seat, 0.024],
    [bottom, steer, 0.03],
    [steer, seat, 0.021]
  ])
    bar(fixed, a, b, r, framePaint)
  for (const s of [-1, 1]) {
    const axle = [rear[0], rear[1], s * 0.059]
    bar(fixed, axle, bottom, 0.016, framePaint)
    bar(fixed, axle, seat, 0.014, framePaint)
    bar(fixed, steer, [front[0], front[1], 0.048 * s], 0.018, graphite)
    bar(fixed, [rear[0], bikeWheel + s * 0.04, 0.078], [cx, cy + s * 0.098, 0.078], 0.005, graphite)
  }
  bar(fixed, [0.293, 0.861, 0], [0.343, 1.064, 0], 0.021, silver)
  bar(fixed, [0.343, 1.064, 0], [0.385, 1.074, 0], 0.023, graphite)
  bar(fixed, [0.385, 1.074, -0.26], [0.385, 1.074, 0.26], 0.014, silver)
  bar(fixed, seat, [-0.154, 0.957, 0], 0.023, graphite)
  oval([-0.15, 0.953, 0], [0.109, 0.036, 0.08], graphite)
  torus(fixed, 0.091, 0.009, silver).position.set(cx, cy, 0.079)
  for (const axle of [rear, front]) {
    bar(fixed, [axle[0], axle[1], -0.071], [axle[0], axle[1], 0.071], 0.025, silver)
  }
  oval([-0.244, 0.911, 0], [0.033, 0.017, 0.027], ink(C.red))
  // A leaning rider, with slightly bent elbows and wrists on the grips.
  oval([-0.149, 1.021, 0], [0.124, 0.1, 0.172], pants)
  oval([-0.031, 1.218, 0], [0.146, 0.266, 0.19], jacket, -0.57)
  oval([-0.149, 1.149, 0], [0.074, 0.026, 0.177], stripe, -0.56)
  bar(fixed, [0.093, 1.379, 0], [0.163, 1.49, 0], 0.069, skin)
  oval([0.194, 1.555, 0], [0.113, 0.142, 0.105], skin, -0.2)
  oval([0.168, 1.625, 0], [0.149, 0.08, 0.132], graphite, -0.12)
  oval([0.151, 1.66, 0], [0.164, 0.085, 0.142], helmet, -0.13)
  oval([0.26, 1.57, 0], [0.057, 0.032, 0.11], graphite, -0.08)
  for (let j = -1; j <= 1; j++)
    oval([0.142, 1.732 - 0.012 * Math.abs(j), 0.058 * j], [0.083, 0.009, 0.011], graphite, -0.12)
  for (const s of [-1, 1]) {
    const shoulder = [0.065, 1.356, s * 0.153],
      elbow = [0.155, 1.14, s * 0.24],
      hand = [0.382, 1.08, s * 0.215]
    sphere(fixed, shoulder, 0.066, jacket)
    bar(fixed, shoulder, elbow, 0.056, jacket)
    sphere(fixed, elbow, 0.05, jacket)
    bar(fixed, elbow, hand, 0.043, jacket)
    sphere(fixed, hand, 0.046, graphite)
    bar(fixed, [0.134, 1.631, s * 0.108], [0.216, 1.452, s * 0.068], 0.009, graphite)
  }
  batchMeshes(fixed)

  const wheels = [front, rear].map((p) => {
    const hub = group(bike, p)
    torus(hub, 0.329, 0.025, graphite)
    torus(hub, 0.303, 0.009, silver)
    for (let i = 0; i < 18; i++) {
      const a = (i * tau) / 18
      bar(
        hub,
        [0, 0, i % 2 ? 0.033 : -0.033],
        [0.302 * Math.cos(a), 0.302 * Math.sin(a), 0],
        0.0032,
        silver,
        5
      )
    }
    box(hub, [0.248, 0, 0], [0.022, 0.055, 0.013], stripe)
    return batchMeshes(hub)
  })
  const legs = [-1, 1].map((side) => {
    const thigh = section(bike, pants, 0.079, 0.064)
    const shin = section(bike, pants, 0.059, 0.035)
    const crankArm = section(bike, silver, 0.013)
    const kneecap = sphere(bike, [0, 0, 0], 0.065, pants)
    const foot = group(bike)
    const shoe = sphere(foot, [-0.026, 0.051, 0], 1, helmet)
    shoe.scale.set(0.114, 0.052, 0.051)
    box(foot, [0, 0, 0], [0.084, 0.022, 0.092], graphite)
    return (distance) => {
      const pose = pedalPose(distance, side)
      thigh(pose.hip, pose.knee)
      shin(pose.knee, pose.ankle)
      crankArm([cx, cy, side * 0.101], pose.pedal)
      kneecap.position.fromArray(pose.knee)
      foot.position.fromArray(pose.pedal)
    }
  })
  bike.travel = (distance) => {
    for (const w of wheels) w.rotation.z = -distance / bikeWheel
    for (const leg of legs) leg(distance)
  }
  bike.travel(0)
  bike.traverse((o) => {
    if (o.isMesh) o.castShadow = true
  })
  shadow(bike, [0, 0.03, 0], 2.24, 0.66)
  return bike
}
