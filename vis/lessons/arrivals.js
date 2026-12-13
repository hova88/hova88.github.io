import { Box3 } from '../../assets/vendor/three.js'
import { wheelbase, wheelPose } from '../engine/kinematics.js'

// Measure the unswung vehicle once. Exclude the contact shadow on the
// ground. Its bounding box is deliberately larger than the bodywork.
let leading
export function noseDistance(car) {
  if (leading === undefined) {
    leading = -new Box3().setFromObject(car.children[0], true).min.z
  }
  return leading
}

// A fifth-degree change of lane, parameterised by the rear axle rather
// than by the centre of the body. Both curvature and heading return to
// zero at the stand and at the two distant ends of the route.
const reach = 11.45,
  offset = 1.034,
  half = wheelbase / 2
function curve(u, enter) {
  const slope = 30 * u * u * (1 - u) ** 2
  const second = 60 * u * (1 - u) * (1 - 2 * u)
  const scale = (enter ? offset : -offset) / reach
  const dx = slope * scale
  const rate = Math.hypot(1, dx)
  return { dx, rate, curvature: (second * scale) / reach / rate ** 3 }
}
export function boarding(u, enter, nose) {
  const p = u * u * u * (10 + u * (6 * u - 15))
  const { dx, curvature } = curve(u, enter)
  const yaw = -Math.atan(dx)
  const rearX = offset * (enter ? p : 1 - p)
  const rearZ = 2 + nose + half + ((enter ? 1 : 0) - u) * reach
  const x = rearX - half * Math.sin(yaw)
  const z = rearZ - half * Math.cos(yaw)
  // Composite Simpson rule for each wheel path, including the distance
  // already travelled on approach. This fixes a spoke to the same place
  // on a pause, a seek and a restart, even through the sign change.
  const rolled = (side, front) => {
    const n = 32
    let sum = 0
    for (let i = 0; i <= n; i++) {
      const q = curve((u * i) / n, enter)
      const factor = i === 0 || i === n ? 1 : i % 2 ? 4 : 2
      sum += factor * q.rate * wheelPose(q.curvature, side, front).ratio
    }
    return (sum * u * reach) / (3 * n) + (enter ? 0 : boarding(1, true, nose).rolled(side, front))
  }
  return { x, z, yaw, curvature, rolled }
}
