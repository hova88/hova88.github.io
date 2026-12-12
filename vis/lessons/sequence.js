// A controlled, synthetic 36 Hz shot used on both sides of the feature
// diagram. scripts/sequence.mjs renders it once so opening the lesson does
// not require eight extra render passes or a synchronous GPU readback.
import * as T from '../../assets/vendor/three.js'
import { exhibit } from '../engine/stage.js'
import { vehicle } from '../engine/vehicle.js'
import { junction, lorry, cyclist } from '../engine/street.js'
import { group, ribbon, C } from '../engine/geometry.js'

export function take(i) {
  const front = i >= 8
  const t = (front ? [0, 3, 7][i - 8] : i) / 36
  const m = front
    ? exhibit([0, 1.489, -1.026], [0, 1.06, -15.5])
    : exhibit([-1.425, 4.87, 8.231], [0.2, 0.64, -2.69])
  m.angle = front ? 48.2 : 37.5
  m.fog = 0.015
  const world = group(m.root)
  junction(world, { z: -12.7, details: true, signals: true })
  const car = vehicle(m.root)
  const bike = cyclist(world, [-4.09 + t * 4, 0, -12.7])
  const van = lorry(world, [-3.77, 0, -21.2 + t * 6], Math.PI)
  ribbon(
    world,
    [
      [0, 0.045, -2.47],
      [0, 0.045, -21]
    ],
    0.123,
    C.ice
  )
  world.position.z = t * 10
  bike.travel(t * 4)
  van.travel(t * 6)
  car.travel(t * 10)
  return m
}

const strip = []
let ready
export function loadSequence() {
  if (ready) return ready
  const loader = new T.TextureLoader()
  ready = Promise.all(
    Array.from({ length: 11 }, async (_, i) => {
      const still = await loader.loadAsync('/vis/art/sequence/' + (i + 1) + '.webp')
      still.colorSpace = T.SRGBColorSpace
      still.anisotropy = 4
      still.userData.cached = true
      strip[i] = still
    })
  )
  return ready
}
export function exposure(i) {
  return strip[i]
}
let features
export function featureField() {
  if (features) return features
  const w = 112,
    h = 63
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  const luma = (frame) => {
    ctx.drawImage(frame.image, 0, 0, w, h)
    const data = ctx.getImageData(0, 0, w, h).data
    return Array.from(
      { length: w * h },
      (_, j) => (0.21 * data[j * 4] + 0.72 * data[j * 4 + 1] + 0.07 * data[j * 4 + 2]) / 255
    )
  }
  const a = luma(exposure(8)),
    b = luma(exposure(10))
  const signal = (x, y) => b[Math.min(h - 1, Math.max(0, y)) * w + Math.min(w - 1, Math.max(0, x))]
  features = []
  for (let i = 0; i < w * h; i++) {
    const x = i % w,
      y = Math.floor(i / w)
    const horizontal = signal(x + 1, y) - signal(x - 1, y)
    const vertical = signal(x, y + 1) - signal(x, y - 1)
    const edge = Math.hypot(horizontal, vertical)
    const change = Math.abs(a[i] - b[i])
    features.push({ u: x / (w - 1), v: y / (h - 1), edge, change, luma: b[i] })
  }
  return features
}
