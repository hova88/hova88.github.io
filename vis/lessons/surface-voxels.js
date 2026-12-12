// A grid around the *actual* truck. Each triangle visits just its AABB
// candidates. SAT tests reject neighbours not touched by the triangle.
// Exterior air floods the remaining six-connected empty cells. This keeps
// the outer skin, including the arches, without counting concealed hardware.
import { Box3, Matrix4, Triangle } from '../../assets/vendor/three.js'
import { truckSize } from '../engine/kinematics.js'

export function surfaceVoxels(rig, width) {
  const [breadth, height, length] = truckSize
  const x0 = Math.ceil(breadth / (2 * width)) + 1
  const y0 = 1
  const z0 = Math.ceil(length / (2 * width)) + 1
  const nx = 2 * x0,
    ny = Math.ceil(height / width) + 2,
    nz = 2 * z0
  const cells = new Uint8Array(nx * ny * nz)
  const index = (x, y, z) => x + nx * (y + ny * z)
  const value = (i, start) => (i - start) * width
  const xIndex = (x) => Math.floor(x / width) + x0
  const yIndex = (y) => Math.floor(y / width) + y0
  const zIndex = (z) => Math.floor(z / width) + z0
  const face = new Triangle(),
    box = new Box3(),
    relative = new Matrix4()
  let triangles = 0,
    touched = 0
  function scan() {
    const { a, b, c } = face
    const left = xIndex(Math.min(a.x, b.x, c.x)),
      right = xIndex(Math.max(a.x, b.x, c.x))
    const floor = Math.max(1, yIndex(Math.min(a.y, b.y, c.y))),
      ceil = yIndex(Math.max(a.y, b.y, c.y))
    const near = zIndex(Math.min(a.z, b.z, c.z)),
      far = zIndex(Math.max(a.z, b.z, c.z))
    for (let z = near; z <= far; z++)
      for (let y = floor; y <= ceil; y++)
        for (let x = left; x <= right; x++) {
          const k = index(x, y, z)
          if (cells[k]) continue
          box.min.set(value(x, x0), value(y, y0), value(z, z0))
          box.max.copy(box.min).addScalar(width)
          if (box.intersectsTriangle(face)) {
            cells[k] = 1
            touched++
          }
        }
  }
  rig.updateWorldMatrix(true, true)
  const inverse = rig.matrixWorld.clone().invert()
  rig.traverseVisible((o) => {
    if (!o.isMesh || o.material.isShaderMaterial) return // exclude contact shadow meshes
    const g = o.geometry,
      attrs = g.attributes.position,
      indices = g.index?.array
    relative.multiplyMatrices(inverse, o.matrixWorld)
    const pos = (v, i) => v.fromBufferAttribute(attrs, indices ? indices[i] : i).applyMatrix4(relative)
    for (let i = 0, n = indices?.length ?? attrs.count; i < n; i += 3) {
      pos(face.a, i)
      pos(face.b, i + 1)
      pos(face.c, i + 2)
      scan()
      triangles++
    }
  })
  const stack = [0]
  cells[0] = 2
  const add = (k) => {
    if (cells[k] === 0) {
      stack.push(k)
      cells[k] = 2
    }
  }
  const stride = nx * ny
  while (stack.length) {
    const k = stack.pop(),
      x = k % nx,
      y = Math.floor(k / nx) % ny,
      z = Math.floor(k / stride)
    if (x > 0) add(k - 1)
    if (x < nx - 1) add(k + 1)
    if (y > 0) add(k - nx)
    if (y < ny - 1) add(k + nx)
    if (z > 0) add(k - stride)
    if (z < nz - 1) add(k + stride)
  }
  const offsets = [-1, 1, -nx, nx, -stride, stride]
  const points = []
  for (let z = 1; z < nz - 1; z++)
    for (let y = 1; y < ny - 1; y++)
      for (let x = 1; x < nx - 1; x++) {
        const k = index(x, y, z)
        if (cells[k] === 1 && offsets.some((delta) => cells[k + delta] === 2)) {
          points.push([value(x + 0.5, x0), value(y + 0.5, y0), value(z + 0.5, z0)])
        }
      }
  return { points, triangles, touched }
}
