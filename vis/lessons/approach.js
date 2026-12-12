// A single right-hand-traffic intersection, in metres. Front is -Z.
// The two cars stop. Only the overhead illustration extrapolates two
// hypothetical constant-speed *points* beyond the stop lines.
export const green = [3.01, 3.611, -21.52]
export const seat = [-0.414, 1.148, -0.121]
export const duration = 4.5
export const approachSpeed = 7.5
export const sideStart = -19.552
export const leftLane = -15
const halt = (start, stop, seconds) => {
  const limit = (2 * (stop - start)) / approachSpeed
  const u = Math.min(1, Math.max(0, seconds / limit))
  return { position: start + (stop - start) * u * (2 - u), speed: approachSpeed * (1 - u) }
}

export function locate(seconds) {
  const home = halt(0, 6.615, seconds)
  const side = halt(sideStart, -11.981, seconds)
  const eye = [seat[0], seat[1], seat[2] - home.position]
  const bearing = (Math.atan2(eye[0] - side.position, eye[2] - leftLane) * 180) / Math.PI
  return { home, side, eye, bearing, vehicle: [side.position, 0.717, leftLane] }
}
