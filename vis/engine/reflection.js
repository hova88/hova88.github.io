import * as T from '../../assets/vendor/three.js'

// Oblique virtual camera shared between the gallery floor and the lake.
// Clip on the waterline so that submerged footings never reflect. The
// projector matrix also contains the asymmetric framing of the player.
export function reflection(m, y = 0, scale = 0.675) {
  const mirror = new T.WebGLRenderTarget(1, 1, {
    generateMipmaps: true,
    minFilter: T.LinearMipmapLinearFilter
  })
  const virtual = new T.PerspectiveCamera()
  const uniforms = { reflected: { value: mirror.texture }, projection: { value: new T.Matrix4() } }
  const flip = new T.Vector3(1, -1, 1),
    target = new T.Vector3(),
    size = new T.Vector2()
  const hidden = []
  const plane = new T.Plane(new T.Vector3(0, 1, 0), -y)
  const clip = new T.Vector4(),
    q = new T.Vector4()
  m.beforeLens = (renderer, scene, camera) => {
    camera.updateMatrixWorld()
    camera.getWorldDirection(target)
    virtual.position.copy(camera.position).multiply(flip)
    virtual.position.y += 2 * y
    target.multiply(flip).add(virtual.position)
    virtual.up.set(0, 1, 0).applyQuaternion(camera.quaternion).multiply(flip)
    virtual.lookAt(target)
    virtual.projectionMatrix.copy(camera.projectionMatrix)
    virtual.updateMatrixWorld()
    uniforms.projection.value.multiplyMatrices(virtual.projectionMatrix, virtual.matrixWorldInverse)
    if (y !== 0) {
      plane.normal.set(0, 1, 0)
      plane.constant = -y
      plane.applyMatrix4(virtual.matrixWorldInverse)
      clip.set(...plane.normal.toArray(), plane.constant)
      const p = virtual.projectionMatrix.elements
      q.set((Math.sign(clip.x) + p[8]) / p[0], (Math.sign(clip.y) + p[9]) / p[5], -1, (1 + p[10]) / p[14])
      clip.multiplyScalar(2 / clip.dot(q))
      p[2] = clip.x
      p[6] = clip.y
      p[10] = clip.z + 1
      p[14] = clip.w
    }
    virtual.projectionMatrixInverse.copy(virtual.projectionMatrix).invert()
    renderer.getDrawingBufferSize(size)
    const ratio = Math.min(scale, 1152 / size.x)
    mirror.setSize(Math.ceil(size.x * ratio), Math.ceil(size.y * ratio))
    const output = renderer.getRenderTarget(),
      shadow = renderer.shadowMap
    const update = shadow.autoUpdate
    const visible = hidden.map((o) => o.visible)
    try {
      hidden.forEach((o) => (o.visible = false))
      shadow.autoUpdate = false
      renderer.setRenderTarget(mirror)
      renderer.render(scene, virtual)
    } finally {
      shadow.autoUpdate = update
      renderer.setRenderTarget(output)
      hidden.forEach((o, i) => (o.visible = visible[i]))
    }
  }
  m.cleanup = () => mirror.dispose()
  return { uniforms, hidden }
}
