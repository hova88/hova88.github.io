import * as T from '../../assets/vendor/three.js'
import { plate } from './diagram.js'
import {
  V,
  C,
  clamp,
  group,
  ink,
  marker,
  ring,
  stroke,
  tau,
  box,
  frame,
  ribbon,
  beam,
  samples
} from './geometry.js'

export const f = (v, d = 2) => Number(v).toFixed(d)
export const pct = (v) => f(100 * v, 1) + '%'
export const tint = (a, b, t) => new T.Color(a).lerp(new T.Color(b), clamp(t)).getHex()
export function report(m, metrics, math, legend = []) {
  m.metrics = metrics
  m.math = math
  m.legend = legend
  return m
}
export const circlePath = (center, r, n = 65) =>
  Array.from({ length: n }, (_, i) => [
    center[0] + r * Math.cos((tau * i) / (n - 1)),
    center[1],
    center[2] + r * Math.sin((tau * i) / (n - 1))
  ])
export function animatePath(m, path, c = C.amber, r = 0.084, cycles = 2, phase = 0, parent = m.root) {
  const dot = marker(parent, path[0], r, c)
  const curve = new T.CatmullRomCurve3(path.map(V))
  m.animate((t) => curve.getPoint((cycles * t + phase) % 1, dot.position))
  return dot
}
export function track(m, path, c = C.mint, w = 0.15, withDot = true) {
  const body = ribbon(m.root, path, w, c, 0.88)
  const halo = ribbon(m.root, path, w * 4.4, c, 0.1)
  if (withDot) animatePath(m, path, c, Math.max(0.095, w * 0.65))
  return { body, halo }
}
export function pulse(m, pos, c = C.mint, r = 1, count = 2, parent = m.root) {
  const band = ring(parent, pos, 1, 0.015, c, 0.7)
  m.animate((t) => {
    const a = (t * count) % 1
    band.scale.setScalar(Math.max(0.002, a * r))
    band.material.opacity = Math.min(0.88, (1 - a) * 1.3)
  })
  return band
}
export function viewCone(g, origin, angle, length, aperture, color, opacity = 0.055, pitch = -0.12) {
  const pt = (s, y) => {
    const a = angle + (s * aperture) / 2
    return [
      origin[0] + Math.sin(a) * length,
      origin[1] + length * (y + pitch),
      origin[2] - Math.cos(a) * length
    ]
  }
  const quad = [pt(-1, -0.098), pt(1, -0.098), pt(1, 0.098), pt(-1, 0.098)]
  beam(g, origin, quad, color, opacity)
  return quad
}
export function locator(m, at, color = C.amber, r = 0.11) {
  marker(m.root, at, r, color)
  const p = [at[0], 0.075, at[2]]
  stroke(m.root, [at, p], color, 0.92, r * 0.56)
  ring(m.root, p, r * 2.4, r * 0.29, color)
  pulse(m, p, color, 6 * r)
}

export function heatmap(g, origin, size, values, n, col, hot = -1, amplitude = 0.45) {
  const layer = group(g, origin)
  const step = size / n
  plate(layer, [0, -0.011, 0], size + 0.104, size + 0.104, 0.084, 0.019)
  const samples3d = values.map((v, i) => {
    const x = ((i % n) - (n - 1) / 2) * step,
      z = (Math.floor(i / n) - (n - 1) / 2) * step
    const h = amplitude * Math.abs(v) + 0.029
    return [
      [x, h / 2, z],
      [step * 0.964, h, step * 0.964],
      i === hot ? C.amber : tint(0x252526, col, Math.abs(v) ** 0.64)
    ]
  })
  samples(layer, samples3d, 1, { edge: 0.33 })
  const peak = samples3d[(samples3d.length - 1) / 2][1][1]
  if (peak > 0.04) frame(layer, [0, peak + 0.007, 0], [step * 0.969, 0.004, step * 0.969], C.white, 0.85)
  return layer
}

export function reflectedFrame(m, xyz, dim, c, angle = 0, opacity = 0.8, solid = 0.075) {
  const g = group(m.root, xyz)
  g.rotation.y = angle
  frame(g, [0, 0, 0], dim, c, opacity)
  if (solid) box(g, [0, 0, 0], dim, ink(c, solid))
  return g
}
