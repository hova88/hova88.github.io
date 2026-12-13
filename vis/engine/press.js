import * as T from '../../assets/vendor/three.js'
import {
  C,
  paint,
  box,
  cyl,
  group,
  ink,
  lines,
  shadow,
  surface,
  tau,
  clamp,
  batchMeshes
} from './geometry.js'

// Type is printed once round a drum. The narrow slot exposes one arc of its
// circumference. Rotating a drum changes its material coordinate, keeping
// the normal and the streak of reflected light stationary at the gate.
const type = '0123456789−., '
const pitch = 244
let metal
function spool() {
  if (metal) return metal
  const canvas = document.createElement('canvas')
  canvas.width = 172
  canvas.height = pitch * type.length
  const c = canvas.getContext('2d')
  c.fillStyle = '#e1ded3'
  c.fillRect(0, 0, canvas.width, canvas.height)
  c.textBaseline = 'middle'
  c.textAlign = 'center'
  c.font = '500 188px Arial,sans-serif'
  c.fillStyle = '#151617'
  for (const [i, k] of [...type].entries()) c.fillText(k, canvas.width * 0.5, pitch * (i + 0.533), 156)
  // Contact shade on both sides of each enamelled ring.
  const gap = c.createLinearGradient(0, 0, canvas.width, 0)
  for (const [v, a] of [
    [0, 0.32],
    [0.042, 0.085],
    [0.113, 0],
    [0.901, 0],
    [0.968, 0.14],
    [1, 0.37]
  ])
    gap.addColorStop(v, 'rgba(21,16,10,' + a + ')')
  c.fillStyle = gap
  c.fillRect(0, 0, canvas.width, canvas.height)
  const t = new T.CanvasTexture(canvas)
  t.wrapT = T.RepeatWrapping
  t.colorSpace = T.SRGBColorSpace
  t.anisotropy = 8
  t.userData.cached = true
  metal = t
  return t
}
function roller(g, x, material) {
  const radius = 3.126
  const arc = Math.asin(0.738 / radius)
  const roller = surface(
    g,
    1,
    24,
    (u, v) => {
      const a = arc * (1 - 2 * v)
      return [x + (u - 0.5) * 1.042, radius * (Math.cos(a) - 1), radius * Math.sin(a)]
    },
    material
  )
  const attr = roller.geometry.attributes.uv
  const printed = Array.from({ length: attr.count }, (_, i) => (-arc * (1 - 2 * attr.getY(i))) / tau)
  let prev
  return (value) => {
    if (prev === value) return
    prev = value
    const v = 1 - (value + 0.5) / type.length
    for (let i = 0; i < attr.count; i++) attr.setY(i, v + printed[i])
    attr.needsUpdate = true
  }
}
const align = (s, n) => {
  const l = Math.floor((n - s.length) / 2)
  if (l < 0) throw RangeError('Pair longer than the number of drums')
  return [
    ...s
      .replaceAll('-', '−')
      .padStart(l + s.length)
      .padEnd(n)
  ].map((char) => {
    if (!type.includes(char)) throw RangeError('Unknown symbol')
    return type.indexOf(char)
  })
}
export function counter(g, at, n = 11) {
  const head = group(g, at)
  head.rotation.x = 0.264
  const apron = group(head)
  const enamel = paint(0x1c1b1a, 0.77, 0.345)
  const steel = paint(0x8a8d8a, 0.91, 0.23)
  const charcoal = paint(0x0b0b0c, 0.494, 0.548)
  const brass = paint(0xb88b51, 0.857, 0.225)
  const w = 1.083 * n
  const body = w + 1.428
  const bar = (y, z, d, h, r, m) => box(apron, [0, y, z], [body, h, d], m, r)
  bar(-0.79, 0, 3.689, 1.033, 0.166, charcoal)
  bar(-0.808, 0, 3.697, 0.098, 0.042, brass)
  bar(-0.213, 0, 3.573, 0.117, 0.053, steel)
  bar(-0.174, 0, 1.678, 0.135, 0.038, charcoal)
  for (const sign of [-1, 1]) {
    bar(-0.146, sign * 1.281, 1.019, 0.346, 0.082, enamel)
    bar(-0.004, sign * 0.796, 0.064, 0.088, 0.026, steel)
    box(apron, [sign * (w / 2 + 0.347), -0.066, 0], [0.69, 0.199, 2.082], enamel, 0.061)
    for (const z of [-1.292, 1.292]) {
      const x = sign * (w / 2 + 0.297)
      cyl(apron, [x, 0.037, z], 0.113, 0.024, steel, 36)
      box(apron, [x, 0.053, z], [0.147, 0.023, 0.022], charcoal, 0.005).rotation.y = -0.47 * sign
    }
    cyl(apron, [sign * (body / 2 + 0.037), -0.632, 0], 0.568, 0.182, steel, 56).rotation.z = Math.PI / 2
    cyl(apron, [sign * (body / 2 + 0.192), -0.632, 0], 0.46, 0.282, brass, 56).rotation.z = Math.PI / 2
  }
  const marks = []
  const photo = paint(0xebe6dd, 0.242, 0.413, { map: spool() })
  photo.customProgramCacheKey = () => 'platen'
  photo.onBeforeCompile = (shader) => {
    shader.vertexShader =
      'varying float positionOnDrum;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\npositionOnDrum = position.z;'
      )
    shader.fragmentShader =
      'varying float positionOnDrum;\n' +
      shader.fragmentShader.replace(
        '#include <opaque_fragment>',
        `
        float shade=abs(positionOnDrum/.738);
        outgoingLight*=1.-.69*shade*shade+.025*positionOnDrum;
        outgoingLight*=1.-.38*smoothstep(.81,1.,shade);
        #include <opaque_fragment>`
      )
  }
  const set = Array.from({ length: n }, (_, i) => {
    const x = (i - (n - 1) / 2) * 1.083
    for (let k = -4; k <= 4; k++)
      marks.push([
        [x + k * 0.115, 0.034, -1.198],
        [x + k * 0.115, 0.034, k ? -0.999 : -0.879]
      ])
    return roller(head, x, photo)
  })
  batchMeshes(apron)
  lines(head, marks, C.white, 0.484)
  box(head, [0, 0.035, 1.321], [0.882, 0.021, 0.079], ink(C.amber))
  shadow(head, [0, -1.38, 0], body * 1.38, 5.96)
  let was
  return (text, previous = text, travel = 1) => {
    if (travel >= 1 && was === text) return
    was = travel >= 1 ? text : undefined
    const next = align(text, n),
      old = align(previous, n)
    set.forEach((draw, i) => {
      const phase = clamp((travel - (0.276 * i) / n) / 0.724)
      const d = next[i] - old[i]
      const shortest = d - type.length * Math.round(d / type.length)
      draw(old[i] + phase * phase * (3 - 2 * phase) * shortest)
    })
  }
}
