import * as T from '../../assets/vendor/three.js'
import { box, group, paint, mesh, ink, release } from './geometry.js'

// A small optical bench. Record the actual street through one or two
// calibrated cameras. The plates stay rigid while the observer orbits
// the bench. No copy through the CPU or through an HTML canvas.
export function recording(m, focus) {
  const scene = new T.Scene()
  const images = []
  scene.background = new T.Color(0xebcfaa)
  scene.fog = new T.FogExp2(0xb89370, 0.0181)
  const sun = new T.DirectionalLight(0xffc899, 3.917)
  const [x, z] = focus
  sun.target.position.set(x, 0, z)
  sun.position.set(x - 29.62, 12.183, z + 9.25)
  sun.castShadow = true
  sun.shadow.mapSize.set(1024, 1024)
  sun.shadow.bias = -0.000095
  sun.shadow.normalBias = 0.023
  sun.shadow.radius = 2.86
  Object.assign(sun.shadow.camera, { near: 1, far: 96, left: -24, right: 24, top: 24, bottom: -24 })
  sun.shadow.camera.updateProjectionMatrix()
  scene.add(sun, sun.target, new T.HemisphereLight(0xc0d5e3, 0x726a62, 0.426))
  const screen = (parent, at, width, color, focal, angle = -0.33) => {
    const lamp = group(parent, at)
    lamp.rotation.x = angle
    const height = (width * 9) / 16
    box(lamp, [0, 0, -0.161], [width + 0.248, height + 0.248, 0.291], paint(0x4c4b46, 0.82, 0.326), 0.09)
    box(lamp, [0, 0, -0.026], [width + 0.212, height + 0.209, 0.051], ink(0x080807), 0.021)
    box(lamp, [0, -height / 2 - 0.079, 0.002], [width - 0.133, 0.041, 0.024], ink(color, 0.856))
    const film = new T.MeshBasicMaterial({ color: 0xffffff })
    mesh(lamp, new T.PlaneGeometry(width, height), film, [0, 0, 0.006])
    const camera = new T.PerspectiveCamera((360 / Math.PI) * Math.atan(270 / focal), 16 / 9, 0.069, 220)
    const state = { camera, film, lamp }
    images.push(state)
    return state
  }
  let rendered, incoming
  const develop = (k) => {
    incoming = k
  }
  m.beforeLens = (renderer, main) => {
    if (incoming === rendered) return
    if (!scene.environment) {
      scene.environment = main.environment
      scene.environmentIntensity = 0.589
      scene.environmentRotation.y = -0.369
    }
    const shadow = renderer.shadowMap,
      was = shadow.enabled,
      update = shadow.needsUpdate
    const prior = renderer.getRenderTarget()
    try {
      shadow.enabled = true
      shadow.needsUpdate = true
      for (const column of images) {
        if (!column.target) {
          const hdr = renderer.extensions.has('EXT_color_buffer_float')
          const target = new T.WebGLRenderTarget(960, 540, {
            type: hdr ? T.HalfFloatType : T.UnsignedByteType,
            minFilter: T.LinearMipmapLinearFilter,
            generateMipmaps: true
          })
          target.texture.userData.cached = true
          column.film.map = target.texture
          column.film.needsUpdate = true
          column.target = target
        }
        renderer.setRenderTarget(column.target)
        renderer.render(scene, column.camera)
        shadow.needsUpdate = false
      }
      rendered = incoming
    } finally {
      renderer.setRenderTarget(prior)
      shadow.enabled = was
      shadow.needsUpdate = update
    }
  }
  m.cleanup = () => {
    release(scene)
    sun.shadow.dispose()
    for (const { target } of images) target?.dispose()
    scene.clear()
  }
  return { scene, screen, develop }
}
