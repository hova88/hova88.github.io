// Coordinates are metres in the synthetic street. These numbers specify
// an illustrative pinhole, not the calibration of a Waymo vehicle.
import { travel } from './motion.js'
export const camera = { width: 960, height: 540, focal: 810, forward: 0.81, level: 1.54 }
export const door = { height: 2.198, centre: 1.937, face: -34, truck: -37.4835 }
export function exposures(seconds, decel) {
  const measure = (d) => {
    const depth = -door.face - camera.forward - d
    const height = (camera.focal * door.height) / depth
    return { d, depth, height }
  }
  const recorded = measure(seconds * 8)
  const action = measure(travel(seconds, 8, decel))
  return { seconds, recorded, action, delta: recorded.d - action.d }
}
import {
  Vector3,
  Raycaster,
  BufferGeometry,
  Float32BufferAttribute,
  Mesh,
  MeshBasicMaterial,
  DoubleSide
} from '../../assets/vendor/three.js'
import { truckSize, bikeWheel } from '../engine/kinematics.js'
import { sightLine } from './motion.js'

export const visor = new Vector3(0, camera.level, -camera.forward)
export const checks = [
  ['头盔', [0.181, 1.666, 0]],
  ['后轮轴', [-0.533, bikeWheel, 0]],
  ['前轮轴', [0.533, bikeWheel, 0]]
]
// Two distinct queries. The footprint ignores height, door recesses and
// gaps under the body. The second test follows the ray through the truck
// triangles as drawn. Neither test infers what a network would recognise.
export function intercept(truck, rider) {
  const { x, z } = truck.position
  const ray = new Raycaster()
  rider.updateMatrixWorld(true)
  truck.updateMatrixWorld(true)
  return checks.map(([name, pos]) => {
    const point = new Vector3(...pos).applyMatrix4(rider.children[0].matrixWorld)
    const end = point.clone().sub(visor)
    const distance = end.length()
    ray.far = distance
    ray.set(visor, end.divideScalar(distance))
    const hit = ray.intersectObject(truck, true)[0] ?? null
    const foot = sightLine([visor.x, visor.z], [point.x, point.z], [x, z], [truckSize[0], truckSize[2]])
    const stop = foot
      ? Math.hypot(foot[0] - visor.x, foot[1] - visor.z) / Math.hypot(point.x - visor.x, point.z - visor.z)
      : 1
    return { name, point, distance, hit, foot: foot ? distance * stop : null }
  })
}
// The optical centre and beam origin coincide in this deliberately simple
// experiment. We inject a bias along z, leaving lateral positions fixed.
// This is an axial translation, not an error along each individual ray.
export const scanner = { width: 960, height: 540, focal: 1024, z: 10, y: door.centre, columns: 23, rows: 21 }
export const stencil = [
  ['中心', 11, 10],
  ['右缘', 22, 10],
  ['右上角', 22, 20]
]

export function scan(truck) {
  truck.updateMatrixWorld(true)
  const cast = new Raycaster()
  const { z, y, columns, rows } = scanner
  // Only triangles reaching the last seven centimetres can win the
  // first-hit test here. Keep all three vertices of straddling faces,
  // then verify the bound for every sample.
  const vertices = []
  truck.traverse((o) => {
    if (!o.isMesh) return
    const {
      index,
      attributes: { position }
    } = o.geometry
    const ps = [new Vector3(), new Vector3(), new Vector3()]
    const size = index?.count ?? position.count
    for (let i = 0; i < size; i += 3) {
      for (let k = 0; k < 3; k++)
        ps[k].fromBufferAttribute(position, index ? index.getX(i + k) : i + k).applyMatrix4(o.matrixWorld)
      if (Math.max(ps[0].z, ps[1].z, ps[2].z) < 3.43) continue
      for (const p of ps) vertices.push(p.x, p.y, p.z)
    }
  })
  const surface = new Mesh(new BufferGeometry(), new MeshBasicMaterial({ side: DoubleSide }))
  surface.geometry.setAttribute('position', new Float32BufferAttribute(vertices, 3))
  const origin = new Vector3(0, y, z)
  const hits = []
  for (let row = 0; row < rows; row++)
    for (let col = 0; col < columns; col++) {
      const direction = new Vector3((col / 11 - 1) * 1.18, (row / 10 - 1) * 1.156, 3.4835 - z)
      cast.set(origin, direction.normalize())
      const hit = cast.intersectObject(surface, false)[0]
      if (!hit || hit.point.z < 3.43)
        throw new Error('Expected a return on the rear doors at ' + col + ',' + row)
      hits.push(hit.point)
    }
  surface.geometry.dispose()
  surface.material.dispose()
  return hits
}
export function pixel(point, bias = 0) {
  const d = scanner.z - point.z - bias
  const u = scanner.width / 2 + (scanner.focal * point.x) / d
  const v = scanner.height / 2 - (scanner.focal * (point.y - scanner.y)) / d
  return { u, v, d }
}
export function misalignment(points, bias) {
  let sum = 0,
    squares = 0
  const image = points.map((p) => {
    const actual = pixel(p)
    const shifted = pixel(p, bias)
    const error = Math.hypot(shifted.u - actual.u, shifted.v - actual.v)
    sum += (shifted.d - actual.d) ** 2
    squares += error ** 2
    return { actual, shifted, error }
  })
  const selected = stencil.map(([name, col, row]) => {
    const src = row * scanner.columns + col
    return { name, src, ...image[src] }
  })
  return {
    image,
    selected,
    depthRMSE: Math.sqrt(sum / points.length),
    pixelRMSE: Math.sqrt(squares / points.length)
  }
}
export const densities = [0.006, 0.032, 0.062]
export const sights = [
  ['车尾', [0.55, 0.99, -5]],
  ['骑行者', [-1.228, 1.666, -15]],
  ['卡车', [-3.864, 2.087, -25]]
]
export const transmission = (rho, d) => Math.exp(-((rho * d) ** 2))
