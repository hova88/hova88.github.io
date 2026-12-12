// All positions are in metres. x is right, -z forward. A positive curvature
// describes a right turn of the rear axle centre. Local wheels spin about x.
export const truckSize = [2.52, 3.15, 7]
export const wheelbase = 2.85,
  axle = 1.64,
  tireRadius = 0.352
export function wheelPose(curvature, x, front) {
  const along = 1 - x * curvature
  const across = front ? wheelbase * curvature : 0
  return { yaw: -Math.atan2(across, along), ratio: Math.hypot(along, across) }
}

// The rider travels toward +x in bicycle coordinates. Gearing gives 2.2 wheel
// revolutions per crank revolution. Solve the two fixed-length leg segments in
// the plane of each pedal. Choose the intersection with the knee in front.
export const bikeWheel = 0.354,
  crank = [0.018, 0.329],
  crankArm = 0.158
export const thigh = 0.431,
  shin = 0.412
export function pedalPose(distance, side) {
  const phase = 0.44 - distance / (bikeWheel * 2.2) + (side > 0 ? 0 : Math.PI)
  const px = crank[0] + crankArm * Math.cos(phase),
    py = crank[1] + crankArm * Math.sin(phase)
  const hip = [-0.144, 1.009, side * 0.123],
    pedal = [px, py, side * 0.123]
  // Modest ankle rotation through the return stroke. Keep the sole
  // attached to the platform, then solve from the ankle, not the pedal.
  const pitch = -0.127 + 0.129 * Math.sin(phase - 0.53)
  const ankle = [
    px - 0.067 * Math.cos(pitch) - 0.082 * Math.sin(pitch),
    py - 0.067 * Math.sin(pitch) + 0.082 * Math.cos(pitch),
    pedal[2]
  ]
  const dx = ankle[0] - hip[0],
    dy = ankle[1] - hip[1]
  const d = Math.hypot(dx, dy)
  const u = (d * d + thigh * thigh - shin * shin) / (2 * d)
  const v = Math.sqrt(Math.max(0, thigh * thigh - u * u))
  const knee = [hip[0] + (u * dx - v * dy) / d, hip[1] + (u * dy + v * dx) / d, pedal[2]]
  return { hip, knee, ankle, pedal, pitch, phase }
}
