// Pure projection for the driver's seat. Positive yaw is to the left.
// A wide picture includes lamp and vehicle together. A narrower display
// crops the angular field without compressing or stretching the image.
export const directions = [0, 64]
export const tilt = -3
export const radians = Math.PI / 180
export function verticalAngle(aspect) {
  return Math.min(64, (2 * Math.atan(Math.tan(43 * radians) / aspect)) / radians)
}
export function focalLength(w, h) {
  return (0.5 * h) / Math.tan(0.5 * verticalAngle(w / h) * radians)
}
// Project a point in world space, ignoring occlusion. Image bounds alone
// cannot tell whether its surface is visible or whether anyone noticed it.
export function imagePoint(eye, yaw, aspect, point, pitch = tilt, fov = verticalAngle(aspect)) {
  const phi = yaw * radians
  const t = pitch * radians
  const [x, y, z] = point.map((v, i) => v - eye[i])
  const forward = -x * Math.sin(phi) - z * Math.cos(phi)
  const depth = forward * Math.cos(t) + y * Math.sin(t)
  const radius = depth * Math.tan(fov * radians * 0.5)
  return {
    x: (x * Math.cos(phi) - z * Math.sin(phi)) / (radius * aspect),
    y: (y * Math.cos(t) - forward * Math.sin(t)) / radius,
    depth
  }
}
export function framed({ eye }, yaw, aspect, point) {
  const { x, y, depth } = imagePoint(eye, yaw, aspect, point)
  return depth > 0 && Math.abs(x) <= 1 && Math.abs(y) <= 1
}

// The eye stays exactly still at two seconds. Intersect each view ray
// with two perpendicular-to-axis picture planes. Each panel subtends
// 90° and is twice as wide as its distance to the nodal point. Applying
// the inverse eye rotation first in CSS produces the same pinhole view
// as the live perspective camera, without rasterising an unchanged city.
export function transformPanel(f, axis, yaw) {
  return (
    'perspective(' +
    f +
    'px) translateZ(' +
    f +
    'px) rotateX(' +
    tilt +
    'deg) rotateY(' +
    (axis - yaw) +
    'deg) translateZ(-' +
    f +
    'px)'
  )
}
export function panels(figure) {
  const layers = directions.map((axis, i) => {
    const img = new Image()
    img.alt = ''
    img.className = 'plate-face'
    img.src = '/vis/art/driver/panel-' + axis + '.webp'
    img.setAttribute('aria-hidden', 'true')
    img.draggable = false
    // The 26° overlap straddles the A pillar. Blend along that rail.
    if (i) img.style.maskImage = 'linear-gradient(to right,#000 75%,transparent 87%)'
    figure.append(img)
    return img
  })
  let last
  return {
    ready: Promise.all(layers.map((img) => img.decode())),
    paint(yaw) {
      const f = focalLength(figure.clientWidth, figure.clientHeight)
      if (!f || !Number.isFinite(f)) return
      if (f !== last) {
        figure.style.setProperty('--plane', f + 'px')
        last = f
      }
      layers.forEach((img, i) => (img.style.transform = transformPanel(f, directions[i], yaw)))
    },
    close() {
      layers.forEach((img) => img.remove())
    }
  }
}
