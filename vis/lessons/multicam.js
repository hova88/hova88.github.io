// Timestamps and camera IDs follow NVIDIA Alpamayo2-Edge's trajectory
// input recipe. Lenses and extrinsics are authored for this demonstration.
import * as T from '../../assets/vendor/three.js'
import { exhibit } from '../engine/stage.js'
import { vehicle } from '../engine/vehicle.js'
import { junction, lorry, cyclist } from '../engine/street.js'
import { group } from '../engine/geometry.js'

export const times = [-2, -1, -0.5, -0.1, 0]
export const cameras = [
  { name: '前广角', id: 1, angle: 0, pos: [0, 1.596, -1.12], fov: 60 },
  { name: '前长焦', id: 6, angle: 0, pos: [0, 1.596, -1.12], fov: 18 },
  { name: '左前侧', id: 0, angle: -1.216, pos: [-1.01, 1.361, -0.82], fov: 63 },
  { name: '右前侧', id: 2, angle: 1.216, pos: [1.01, 1.361, -0.82], fov: 63 },
  { name: '左后侧', id: 3, angle: -2.597, pos: [-0.98, 1.289, 0.91], fov: 59 },
  { name: '右后侧', id: 5, angle: 2.597, pos: [0.98, 1.289, 0.91], fov: 59 }
]
export const captures = cameras.flatMap((camera, view) =>
  (view < 2 ? [0, 1, 2, 3, 4] : [1, 3, 4]).map((slot) => ({ camera, view, slot, t: times[slot] }))
)
const textures = []
let ready
export function loadRing() {
  if (!ready) {
    const loader = new T.TextureLoader()
    ready = Promise.all(
      captures.map(async (_, i) => {
        const frame = await loader.loadAsync('/vis/art/multicam/' + (i + 1) + '.webp')
        frame.colorSpace = T.SRGBColorSpace
        frame.anisotropy = 4
        frame.userData.cached = true
        textures[i] = frame
      })
    )
  }
  return ready
}
export const textureAt = (i) => textures[i]
export function record(i) {
  const {
    camera: { angle, pos, fov },
    t
  } = captures[i]
  const m = exhibit(pos, [pos[0] + 13 * Math.sin(angle), 1.18, pos[2] - 13 * Math.cos(angle)])
  m.angle = fov
  m.fog = 0.011
  const world = group(m.root)
  junction(world, { z: -14.23, details: true, signals: true })
  vehicle(m.root)
  const ahead = lorry(world, [-3.85, 0, -8.28 + 4 * t], Math.PI)
  const person = cyclist(world, [0.336 + 4.2 * t, 0, -14.23])
  const following = vehicle(world, [0, 0, 12.23 - 5 * t], 0xac5936, 0, 'estate')
  const cross = vehicle(world, [7.57 - 4.63 * t, 0, -16.01], 0x6d767a, Math.PI / 2, 'sport')
  const oncoming = vehicle(world, [-3.82, 0, 13 + 5.71 * t], 0x373d43, Math.PI)
  world.position.z = t * 5.97
  for (const [actor, rate] of [
    [ahead, 4],
    [person, 4.2],
    [following, 5],
    [cross, 4.63],
    [oncoming, 5.71]
  ])
    actor.travel((t + 2) * rate)
  return m
}
