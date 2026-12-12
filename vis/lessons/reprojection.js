// Work in camera coordinates throughout. The photo has no measured depth.
// We give the display plane a distance so its rays can be viewed from the side.
import { project, ray, PROBE } from './sensors.js'
export const planeDepth = 4.15
export const sensorSize = [1600, 900]
export function projectReturns(camera, points) {
  const hits = []
  for (let id = 0; id < points.length; id++) {
    const q = project(camera, points[id])
    if (q.visible) hits.push({ id, ...q, horizontal: Math.hypot(points[id][0], points[id][1]) })
  }
  return hits
}
// THREE looks along -Z. Intrinsics use image rows pointing downward.
export function reconstruction(camera, hit, t) {
  const [x, y, d] = ray(camera, hit.u, hit.v, planeDepth + t * (hit.d - planeDepth))
  return [x, -y, -d]
}
export function pickReturn(hits, id = PROBE) {
  let best,
    dist = Infinity
  for (const hit of hits) {
    if (hit.id === id) return hit
    const r = (hit.u - 800) ** 2 + (hit.v - 522) ** 2 + Math.max(0, hit.d - 18) ** 2 * 160
    if (r < dist) {
      dist = r
      best = hit
    }
  }
  return best
}
export function projectionSource(packet, index, hits) {
  const cache = new Map(hits ? [[index, hits]] : [])
  return {
    index,
    shot(k) {
      const camera = packet.rig.cameras[k]
      if (!cache.has(k)) cache.set(k, projectReturns(camera, packet.points))
      return { camera, image: packet.images?.[k], hits: cache.get(k) }
    }
  }
}

export function inspection(packet, index) {
  const projection = projectionSource(packet, index)
  const { camera, hits } = projection.shot(index)
  return {
    projection,
    image: '/vis' + camera.image,
    alt: camera.name,
    pixels: hits.filter((h) => h.id === PROBE),
    returns: hits
  }
}
export async function stillLenses(states) {
  const [{ getPacket }, { photos }] = await Promise.all([import('./sensors.js'), import('./optics.js')])
  const packet = await getPacket('bevfusion')
  await photos(packet)
  for (const [i, state] of Object.entries(states)) state.inset = inspection(packet, +i)
}
