import * as T from '../../assets/vendor/three.js'
export { cyclist } from './rider.js'
export { lorry } from './truck.js'
import {
  bar,
  batchMeshes,
  box,
  cells,
  cyl,
  group,
  ink,
  lines,
  marker,
  mesh,
  paint,
  random,
  tau
} from './geometry.js'
import { mineral, atmosphere } from './paving.js'

const signs = [-1, 1]
const broad = 4.25
function stonework(parent, items, kind, cast = false) {
  const o = cells(parent, items)
  o.material.dispose()
  o.material = mineral(kind, 0xffffff)
  o.receiveShadow = true
  o.castShadow = cast
  return o
}
function concrete(street, x, z, s, d, crossing) {
  // Shape in plan, extruded 16 cm. Four quarter circles form the kerbs.
  const shape = new T.Shape()
  const r = crossing ? 1.51 : 0
  const line = (a, b) => shape.lineTo(x + s * a, -z - d * b)
  shape.moveTo(x + s * r, -z)
  line(96, 0)
  line(96, 124)
  line(0, 124)
  for (let i = 0; i <= 15; i++) {
    const u = (-Math.PI * 0.5 * i) / 15
    line(r * (1 - Math.cos(u)), r * (1 + Math.sin(u)))
  }
  shape.closePath()
  const geo = new T.ExtrudeGeometry(shape, {
    steps: 1,
    depth: 0.143,
    bevelEnabled: true,
    bevelSegments: 2,
    bevelThickness: 0.012,
    bevelSize: 0.012
  })
  geo.rotateX(-Math.PI / 2)
  geo.translate(0, -0.025, 0)
  const walk = mesh(street, geo, mineral('walk', 0x484745))
  walk.receiveShadow = true
  walk.castShadow = true
}
function signal(fixture, x, z, side, paired = false, repeated = false) {
  const frame = group(fixture, [x, 0.135, z])
  frame.rotation.y = side > 0 ? 0 : Math.PI
  const anode = paint(0x54544f, 0.712, 0.37),
    black = paint(0x1e1f20, 0.324, 0.452),
    smoked = paint(0x211f1b, 0.56, 0.12)
  const steps = [
    [0.171, 0.15, 0.355],
    [0.332, 0.12, 0.08],
    [0.366, 0.087, 0.11],
    [2.131, 0.053, 3.621],
    [3.31, 0.077, 0.053],
    [4.4, 0.074, 0.062]
  ]
  if (!repeated) for (const [y, r, h] of steps) cyl(frame, [0, y, 0], r, h, anode, 14)
  for (const at of [3.26, 4.39]) bar(frame, [0, at, 0], [0, at, 0.236], 0.041, anode)
  box(frame, [0, 3.826, 0.229], [0.524, 1.329, 0.148], anode, 0.067)
  box(frame, [0, 3.826, 0.292], [0.48, 1.291, 0.163], black, 0.071)
  for (let i = 0; i < 3; i++) {
    const y = 4.174 - i * 0.349
    cyl(frame, [0, y, 0.366], 0.151, 0.084, black, 26).rotation.x = Math.PI / 2
    cyl(frame, [0, y, 0.41], 0.129, 0.018, i === 2 ? ink(0x92ffbf) : smoked, 27).rotation.x = Math.PI / 2
    const visor = new T.CylinderGeometry(0.153, 0.169, 0.141, 24, 1, true, -Math.PI * 0.475, Math.PI * 0.95)
    const cap = mesh(frame, visor, black, [0, y, 0.445])
    cap.rotation.x = -Math.PI / 2
    if (i === 2) {
      const dot = marker(frame, [0, y, 0.427], 0.114, 0x66ed9e)
      dot.scale.z = 0.26
      if (paired) dot.material.color.setRGB(0.42, 4.64, 1.374)
    }
  }
}

// Long, deeply recessed bays, glass above a bronze sill and regularly spaced
// sun fins. Set the tall buildings back so they do not cover the experiment.
function avenue(g, z, center, planting) {
  const rand = random(147)
  const sun = [],
    bays = [],
    structure = [],
    lamps = []
  const inks = [0x777470, 0x5a544c, 0xa8a198, 0x777168, 0x696862]
  for (const sign of signs) {
    let depth = z - 8.951
    for (let j = 0; j < 7; j++) {
      const h = 6.4 + rand() * 11.37
      const width = 8 + rand() * 9.327,
        foot = 6.57 + width / 2 + rand() * 1.71
      const length = 7.21 + rand() * 6.93
      const x = center + sign * foot,
        y = depth - length / 2
      const front = x - (sign * width) / 2
      const col = inks[(sign > 0 ? j + 2 : j) % inks.length]
      structure.push([[x, h / 2, y], [width, h, length], col])
      structure.push([[front, 2.972, y], [1.454, 0.235, length + 0.058], 0x45423d])
      structure.push([[x, 2.956, depth], [width, 0.266, 1.209], col])
      structure.push([[front - sign * 0.302, 3.15, y], [0.483, 0.084, length + 0.076], 0xa19c94])
      bays.push([[front - sign * 0.049, 1.54, y], [0.133, 2.613, length - 0.22], 0x201f1f])
      bays.push([[x, 1.54, depth + 0.047], [width - 0.48, 2.601, 0.106], 0x242220])
      if (j % 2 === 0)
        lamps.push([[front - sign * 0.368, 2.809, y], [0.038, 0.022, length * 0.871], 0xf1bd85])
      for (let k = -4; k <= 4; k++) {
        const at = y + (k * length) / 9
        structure.push([[front - sign * 0.073, 1.451, at], [0.347, 2.834, 0.072], 0x343434])
        structure.push([[x + (k * width) / 9, 1.471, depth + 0.067], [0.076, 2.894, 0.349], 0x383839])
      }
      for (let floor = 4.55; floor < h - 1; floor += 3.43) {
        bays.push([[front - sign * 0.033, floor, y], [0.088, 1.902, length - 0.781], 0x37342f])
        bays.push([[x, floor, depth + 0.019], [width - 0.971, 1.854, 0.067], 0x47453f])
      }
      for (let k = 0; k < 17; k++) {
        const at = y + ((k - 8) * (length - 0.314)) / 17
        const dx = x + ((k - 8) * (width - 0.471)) / 17
        sun.push([[front - sign * 0.122, (h + 3.255) / 2, at], [0.51, h - 3.222, 0.116], col])
        sun.push([[dx, (h + 3.258) / 2, depth + 0.139], [0.11, h - 3.235, 0.54], col])
      }
      depth -= length + 1.426 + rand() * 2.665
    }
  }
  stonework(g, structure, 'block', true)
  stonework(g, sun, 'block', true)
  const windows = cells(g, bays, 1, { lit: true })
  windows.material.metalness = 0.793
  windows.material.roughness = 0.197
  windows.receiveShadow = true
  cells(g, lamps)
  if (planting) grasses(g, z, center)
}

// A small number of long tapered blades in raised planted beds. The bends
// vary per blade. Their silhouettes stay fine even in the front camera.
function grasses(g, z, center) {
  const rand = random(32)
  const patches = group(g)
  const p = [],
    c = [],
    tri = []
  for (const s of signs) {
    for (let j = 0; j < 6; j++) {
      const x = center + s * 5.478,
        depth = z - 8.8 - j * 9.61
      box(patches, [x, 0.269, depth], [1.034, 0.263, 3.777], paint(0x746b5d), 0.042)
      box(patches, [x, 0.406, depth], [0.926, 0.035, 3.667], ink(0x211f1d))
      for (let i = 0; i < 728; i++) {
        const X = x + (rand() - 0.5) * 0.845,
          Z = depth + (rand() - 0.5) * 3.537
        const a = tau * rand()
        const b = rand() * 0.239
        const h = 0.213 + rand() * 0.511
        const w = 0.016 + rand() * 0.02
        const u = b * Math.sin(a),
          v = b * Math.cos(a)
        const k = p.length / 3
        p.push(
          X - w,
          0.418,
          Z,
          X + w,
          0.418,
          Z,
          X + u * 0.41,
          0.418 + h * 0.7,
          Z + v * 0.41 + w,
          X + u * 0.41,
          0.418 + h * 0.7,
          Z + v * 0.41 - w,
          X + u,
          0.421 + h,
          Z + v
        )
        const shade = 0.31 + 0.69 * rand()
        for (const mult of [0.13, 0.15, 0.57, 0.53, 1])
          c.push(0.4 * mult * shade, 0.262 * mult * shade, 0.112 * mult * shade)
        tri.push(k, k + 1, k + 2, k + 1, k + 3, k + 2, k + 2, k + 3, k + 4)
      }
    }
  }
  const geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.Float32BufferAttribute(p, 3))
  geo.setAttribute('color', new T.Float32BufferAttribute(c, 3))
  geo.setIndex(tri)
  mesh(patches, geo, ink(0xffffff, 1, { vertexColors: true }))
}

// A chapter uses the same few intersections for every position of a dial.
// Keep the static meshes/materials, with independent transforms per scene.
// Wheel motion, traffic, shot-specific overlays and rain stay independent.
const sets = new Map()
export function junction(
  g,
  {
    z = -15,
    center = -1.85,
    crossing = true,
    details = true,
    signals = false,
    weather = 0,
    planting = true
  } = {}
) {
  const key = JSON.stringify([z, center, crossing, details, signals, weather, planting])
  let source = sets.get(key)
  if (!source) {
    source = build(z, center, crossing, details, signals, weather, planting)
    source.traverse((o) => {
      o.userData.cached = true
    })
    sets.set(key, source)
  }
  const street = source.clone()
  if (weather > 0) street.rain = street.getObjectByName('drops')
  g.add(street)
  return street
}

function build(z, center, crossing, details, signals, weather, planting) {
  const street = new T.Group()
  street.name = 'avenue'
  street.userData.visibility = { details, z, weather }
  const lineColor = 0xc0b9aa,
    yellow = 0xa48252
  const paintwork = [],
    edge = [],
    metal = []
  const d = crossing ? broad : 0
  const posts = group(street)
  // Use a single asphalt slab across the intersection to avoid a seam in
  // highlights. All measurements below are in the same world as the cars.
  stonework(street, [[[0, -0.159, z], [186, 0.306, 201], 0x383736]], 'road')
  for (const sign of signs) {
    const x = center + sign * broad
    for (const e of signs) {
      const far = z + e * (d + 53)
      concrete(street, x, z + e * d, sign, e, crossing)
      edge.push([[x + sign * 0.115, 0.138, far], [0.208, 0.014, 102.92], 0x78746c])
      paintwork.push([[x - sign * 0.438, 0.003, far], [0.079, 0.011, 102.65], lineColor])
      paintwork.push([
        [center + sign * 0.104, 0.004, far + e * (crossing ? 1.56 : 0)],
        [0.067, 0.009, 101.12],
        yellow
      ])
      for (let j = 0; j < 20; j++) {
        const at = z + e * (d + 2.07 + j * 4.607)
        edge.push([[x + sign * 0.121, 0.149, at], [0.244, 0.007, 0.021], 0x363530])
        if (j % 2 === 0) {
          metal.push([[x - sign * 0.243, 0.004, at], [0.258, 0.014, 0.587], 0x262724])
          for (let i = 0; i <= 5; i++)
            metal.push([[x - sign * 0.242, 0.013, at + (i - 2.5) * 0.084], [0.209, 0.014, 0.018], 0x484640])
          edge.push([[x + sign * 1.58, 0.137, at + 0.07], [0.057, 0.004, 4.425], 0x59524b])
        }
      }
      if (crossing) {
        const flank = x + sign * 49
        edge.push([[flank, 0.14, z + e * (d + 0.104)], [94.97, 0.018, 0.187], 0x77736b])
        paintwork.push([[flank, 0.004, z + e * 3.786], [94.87, 0.011, 0.085], lineColor])
        paintwork.push([[flank + sign * 1.92, 0.006, z + e * 0.105], [92.94, 0.011, 0.062], yellow])
        for (let j = 1; j <= 17; j++)
          edge.push([[x + sign * (2.48 * j), 0.153, z + e * (d + 0.108)], [0.021, 0.008, 0.221], 0x353332])
      }
    }
    if (crossing) {
      const crossingColor = 0x77726b
      for (let k = 0; k < 10; k++)
        paintwork.push([
          [center - 3.55 + k * 0.79, 0.008, z + sign * 5.62],
          [0.382, 0.012, 1.937],
          crossingColor
        ])
      paintwork.push([[center + sign * 1.976, 0.005, z + sign * 7.416], [3.54, 0.015, 0.176], 0xbcb5a6])
      for (let k = 0; k < 9; k++)
        paintwork.push([
          [center + sign * 5.69, 0.011, z - 3.25 + k * 0.81],
          [1.932, 0.015, 0.398],
          crossingColor
        ])
      const paired = signals === 'paired'
      // Two facing heads per support. Place the near pole on the
      // approach side of the stripes, clear of the transverse stop bar.
      const signalAt = z - sign * (paired && sign < 0 ? 8.55 : 5.097)
      const signalX = x + sign * (paired && sign < 0 ? 0.64 : 0.61)
      if (signals) signal(posts, signalX, signalAt, -sign, paired)
      if (paired) signal(posts, signalX, signalAt, sign, true, true)
      paintwork.push([[center + sign * 7.416, 0.005, z - sign * 1.976], [0.176, 0.015, 3.54], 0xbcb5a6])
      for (let k = -2; k <= 2; k++)
        metal.push([[x + sign * 0.976 + k * 0.216, 0.164, z - sign * 5.786], [0.071, 0.026, 0.806], 0x89745c])
    }
    if (details)
      for (let k = 0; k < 4; k++) {
        const at = z - d - 6.77 - k * 18.6
        const steel = paint(0x514e48, 0.693, 0.342)
        const root = [x + sign * 0.778, 0.132, at]
        cyl(posts, [root[0], 3.423, at], 0.036, 6.586, steel, 12, 0.076)
        cyl(posts, [root[0], 0.435, at], 0.092, 0.62, steel, 12)
        bar(posts, [root[0], 6.68, at], [root[0] - sign * 1.304, 6.68, at], 0.036, steel)
        box(posts, [root[0] - sign * 1.398, 6.677, at], [0.83, 0.085, 0.178], steel, 0.033)
      }
  }
  stonework(street, edge, 'walk')
  stonework(street, paintwork, 'stripe')
  const grates = cells(street, metal, 1, { lit: true })
  grates.material.metalness = 0.525
  grates.receiveShadow = true
  if (posts.children.length) {
    batchMeshes(posts)
    posts.children.forEach((o) => {
      o.castShadow = true
    })
  }
  if (details) avenue(street, z, center, planting)
  atmosphere(street, weather)
  if (weather > 0) {
    const rand = random(53)
    const drops = Array.from({ length: 1906 }, () => {
      const x = rand() * 40 - 20,
        y = rand() * 16,
        z = -35 + rand() * 46
      return [
        [x, y, z],
        [x + 0.022, y - 0.175, z - 0.03]
      ]
    })
    lines(street, drops, 0xb4c7d1, weather * 0.479).name = 'drops'
  }
  return street
}
