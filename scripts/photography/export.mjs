import * as T from '../../assets/vendor/three.js'
import { vehicle } from '../../vis/engine/vehicle.js'
import fs from 'node:fs'
// Run from the desired scratch directory. Omit the ground shadow planes
// and export the real vertex normals together with the triangle positions.
const parent = new T.Group()
const car = vehicle(parent)
parent.updateMatrixWorld(true)
const mesh = []
const bytes = []
let offset = 0
const append = (attr) => {
  const array = new Float32Array(attr.count * 3)
  // Right-handed Y-up -> right-handed Z-up
  for (let i = 0; i < attr.count; i++) array.set([attr.getX(i), -attr.getZ(i), attr.getY(i)], i * 3)
  bytes.push(Buffer.from(array.buffer))
}
car.children[0].traverse((o) => {
  if (!o.isMesh) return
  const geo = (o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone()).applyMatrix4(o.matrixWorld)
  if (o.matrixWorld.determinant() < 0) {
    // Mirroring the wheels changes winding. Keep the outside normal.
    for (const attr of [geo.attributes.position, geo.attributes.normal]) {
      for (let i = 0; i < attr.count; i += 3) {
        const v = new T.Vector3().fromBufferAttribute(attr, i)
        attr.setXYZ(i, attr.getX(i + 1), attr.getY(i + 1), attr.getZ(i + 1))
        attr.setXYZ(i + 1, v.x, v.y, v.z)
      }
    }
  }
  const { position, normal } = geo.attributes
  append(position)
  append(normal)
  mesh.push({ name: o.material.name, length: position.count, offset })
  offset += position.count * 6
})
console.log(mesh.length, 'surfaces,', offset / 18, 'triangles')
fs.writeFileSync('body.bin', Buffer.concat(bytes))
fs.writeFileSync('body.json', JSON.stringify(mesh))
