// A low electric shooting brake, in metres. The coachwork, apertures and
// shut lines all use the same longitudinal section curves. The chassis is
// symmetric about x = 0. Travel is along local -Z.
import { box, clamp, ease, group, lerp, pipe, sphere, surface } from './geometry.js'
import { tireRadius, wheelbase } from './kinematics.js'

const nose = -2.081,
  tail = 2.099
const sill = 0.129,
  axle = wheelbase / 2,
  opening = tireRadius + 0.039
const aPillar = -0.947,
  dPillar = 1.751
const sides = [-1, 1]
const sq = (x) => x * x
const knots = (n, fn) => Array.from({ length: n + 1 }, (_, j) => fn(j / n))
function hermite(rows, x, col = 1) {
  if (x <= rows[0][0]) return rows[0][col]
  let i = 1
  while (i < rows.length && rows[i][0] < x) i++
  if (i === rows.length) return rows.at(-1)[col]
  const a = rows[i - 1],
    b = rows[i],
    l = rows[i - 2] || a,
    r = rows[i + 1] || b
  const span = b[0] - a[0],
    u = (x - a[0]) / span
  const m = (b[col] - l[col]) / (b[0] - l[0])
  const n = (r[col] - a[col]) / (r[0] - a[0])
  return lerp(a[col], b[col], ease(u)) + span * u * (1 - u) * (m * (1 - u) - n * u)
}

// z, half breadth, shoulder, top of the bonnet / luggage deck.
const sections = [
  [nose, 0.905, 0.671, 0.738],
  [-1.937, 0.949, 0.729, 0.775],
  [-1.683, 0.981, 0.784, 0.791],
  [-1.44, 0.987, 0.802, 0.802],
  [-1.104, 0.968, 0.806, 0.832],
  [-0.746, 0.947, 0.8, 0.879],
  [-0.13, 0.934, 0.807, 0.92],
  [0.46, 0.942, 0.827, 0.932],
  [0.97, 0.968, 0.856, 0.941],
  [1.374, 0.996, 0.89, 0.953],
  [1.574, 0.994, 0.903, 0.957],
  [1.819, 0.975, 0.91, 0.964],
  [tail, 0.935, 0.902, 0.971]
]
const width = (z) => hermite(sections, z)
const rail = (z) => hermite(sections, z, 2)
const halfDeck = (z) => width(z) - 0.12
const deck = (z, u) => lerp(hermite(sections, z, 3), rail(z) + 0.068, ease(Math.abs(u)))
const sideRoll = [
  [0, 0],
  [0.031, 0.004],
  [0.061, 0.003],
  [0.13, -0.004],
  [0.36, -0.017],
  [0.58, -0.025],
  [0.765, -0.042],
  [0.821, -0.041],
  [0.875, -0.036],
  [0.919, -0.038],
  [1, -0.054]
]
const flare = [
  [0, 0],
  [0.391, 0.005],
  [0.414, 0.0065],
  [0.423, 0.006],
  [0.43, 0.004],
  [0.484, 0],
  [0.52, 0]
]
function outer(z, y) {
  const t = clamp((rail(z) - y) / (rail(z) - sill))
  const r = Math.hypot(Math.max(0, y - tireRadius), Math.abs(z) - axle)
  const lower = hermite(sideRoll, t) * (1 - 0.47 * ease((Math.abs(z) - 0.78) / 0.42))
  return width(z) + lower + hermite(flare, r) * ease(t * 15) * (1 - ease((t - 0.77) * 4))
}
const flank = (s, z, y, offset = 0) => [s * (outer(z, y) + offset), y, z]
function shoulder(s, z, v) {
  return [s * (width(z) - 0.12 * v ** 1.85), rail(z) + 0.068 * (1 - sq(1 - v)), z]
}
const shoulderJoin = 0.148
function roofSection(s, z, t) {
  if (t < shoulderJoin) return shoulder(s, z, t / shoulderJoin)
  const u = (1 - t) / (1 - shoulderJoin)
  return [s * halfDeck(z) * u, deck(z, u), z]
}

function flankPanels(body, m, s) {
  // The apertures are cut into the skin. A radial arc, plus two vertical
  // returns, lead into the dark wheel house. Small returns catch the skylight.
  const span = (a, b, n) => {
    for (const [low, high, k] of [
      [sill, tireRadius, 10],
      [tireRadius, 0, 22]
    ]) {
      surface(
        body,
        n,
        k,
        (u, v) => {
          const z = lerp(a, b, u)
          return flank(s, z, lerp(low, high || rail(z), v))
        },
        m.body,
        s > 0
      )
    }
    surface(
      body,
      n,
      4,
      (u, v) => {
        const z = lerp(a, b, u)
        return flank(s, z, sill - 0.006 * v, -0.24 * ease(v))
      },
      m.lower
    )
  }
  span(nose, -axle - opening, 15)
  span(-axle + opening, axle - opening, 53)
  span(axle + opening, tail, 16)
  for (const hub of [-axle, axle]) {
    const arch = (u, v, rad = opening) => {
      const a = Math.PI * u
      const z = hub - Math.cos(a) * rad,
        y = tireRadius + Math.sin(a) * rad
      return flank(s, z, lerp(y, rail(z), v))
    }
    surface(body, 56, 15, arch, m.body, s > 0)
    const shape = (t, dr = 0) => {
      if (t < 0 || t > 1) {
        const z = hub + (t < 0 ? -1 : 1) * (opening + dr)
        return flank(s, z, lerp(tireRadius, sill, (t < 0 ? -t : t - 1) * 4))
      }
      return arch(t, 0, opening + dr)
    }
    const finish = (u, v) => {
      const [x, y, z] = shape(1.5 * u - 0.25, -0.004 * v)
      return [x - s * 0.005 * v * v, y, z]
    }
    surface(body, 96, 3, finish, m.body)
    surface(
      body,
      96,
      2,
      (u, v) => {
        const [x, y, z] = finish(u, 1)
        return [x - 0.304 * s * v, y, z]
      },
      m.well
    )
    surface(
      body,
      96,
      1,
      (u, v) => {
        const [, y, z] = finish(u, 1)
        return [s * 0.646, lerp(y, 0.162, v), z]
      },
      m.well
    )
  }
  const lo = -axle + opening,
    hi = axle - opening
  const underside = (u, v) => {
    const z = lerp(lo, hi, u),
      h = lerp(0.127, 0.19 + 0.022 * ease(u), v)
    return flank(s, z, h, 0.0025 + 0.012 * Math.sin(Math.PI * v))
  }
  surface(body, 38, 5, underside, m.lower)
  surface(body, 38, 2, (u, v) => underside(u, 0.65 + v * 0.119), m.alloy)
  // A single rolled shoulder, continuous over the two wheel openings.
  surface(body, 120, 14, (u, v) => shoulder(s, lerp(nose, tail, u), v), m.body)
  surface(
    body,
    118,
    26,
    (u, v) => {
      const z = lerp(nose, tail, u)
      return [s * halfDeck(z) * v, deck(z, v), z]
    },
    m.deck ?? m.body
  )
  // Flush glass-to-aluminium belt reveal.
  pipe(
    body,
    knots(72, (t) => shoulder(s, lerp(aPillar, dPillar, t), 0.961)),
    0.0048,
    m.seal,
    72,
    5
  )
  // Door cuts end at the rolled edge. The third one follows the rear arch.
  for (const i of [0, 1, 2]) {
    const seam = (v) =>
      [
        -0.96 + 0.056 * v + 0.026 * Math.sin(Math.PI * v),
        0.198 + 0.025 * v,
        1.255 - 0.284 * ease(v * 1.84) - 0.019 * v
      ][i]
    const path = knots(44, (t) => {
      const z = seam(t)
      return flank(s, z, lerp(0.185, rail(z), 1 - t), 0.0007)
    }).reverse()
    for (let j = 1; j <= 12; j++) path.push(shoulder(s, seam(0), j / 12))
    pipe(body, path, 0.0027, m.seal, 55, 5)
  }
  for (const z of [0.03, 1.055]) {
    const y = rail(z) - 0.074
    const handle = (u, v, pad = 0) => {
      const h = lerp(-1, 1, v),
        d = Math.sqrt(1 - 0.98 * sq(h))
      const at = z + lerp(-1, 1, u) * (0.074 + 0.009 * d)
      return flank(s, at, y + 0.011 * h + (at - z) * 0.033, 0.002 + pad)
    }
    surface(body, 9, 7, handle, m.seal)
    surface(body, 9, 5, (u, v) => handle(0.024 + u * 0.952, 0.11 + 0.701 * v, 0.0014), m.body)
  }
}

// The curved top and the side glass share a single swept aluminium rail.
// A fixed longitudinal station at each corner makes the lower edge watertight.
const glassRise = [
  [aPillar, 0],
  [-0.7, 0.204],
  [-0.442, 0.374],
  [-0.184, 0.485],
  [0.119, 0.53],
  [0.371, 0.525],
  [0.69, 0.481],
  [1.03, 0.392],
  [1.365, 0.246],
  [1.616, 0.087],
  [dPillar, 0]
]
const tourer = [
  [aPillar, 0],
  [-0.71, 0.218],
  [-0.37, 0.553],
  [-0.18, 0.676],
  [0.067, 0.718],
  [0.434, 0.701],
  [1.12, 0.66],
  [1.325, 0.642],
  [1.474, 0.562],
  [1.624, 0.292],
  [dPillar, 0]
]
const sport = [
  [aPillar, 0],
  [-0.724, 0.118],
  [-0.4, 0.309],
  [-0.13, 0.412],
  [0.143, 0.445],
  [0.437, 0.419],
  [0.728, 0.343],
  [1.066, 0.173],
  [1.283, 0.068],
  [1.45, 0.024],
  [dPillar, 0]
]
export function canopyProfile(variant) {
  const profile = variant === 'estate' ? tourer : variant === 'sport' ? sport : glassRise
  const lift = (z) => Math.max(0, hermite(profile, z))
  const swept = (z) => lift(z) / (variant === 'estate' ? 0.82 : 0.53)
  function roof(s, z, t) {
    const h = lift(z),
      k = swept(z)
    const p = z + lerp(-0.361, 0.262, (z - aPillar) / (dPillar - aPillar)) * (1 - t * t)
    const x = (halfDeck(p) - 0.205 * k) * t
    const y = deck(p, x / halfDeck(p)) + h * (1.047 - 0.117 * sq(t)) + 0.001
    return [x * s, y, p]
  }
  function sideLight(s, z, v) {
    const h = lift(z),
      k = swept(z)
    const [x, y] = roof(1, z, 1)
    const b = halfDeck(z)
    const lx = b - 0.145 * k,
      ly = rail(z) + 0.068 + 0.814 * h
    if (v < 0.72) {
      const u = v / 0.72
      return [s * lerp(b, lx, u * 0.819 + sq(u) * 0.181), lerp(rail(z) + 0.068, ly, u) + 0.0008, z]
    }
    const u = clamp((v - 0.72) / 0.28)
    const curve = (a, b, c, d) =>
      lerp(a, b, u) * sq(1 - u) + lerp(b, c, u) * 2 * u * (1 - u) + lerp(c, d, u) * u * u
    return [s * curve(lx, lx - 0.018 * k, x + 0.031 * k, x), curve(ly, ly + 0.047 * k, y - 0.004 * k, y), z]
  }
  return { roof, sideLight }
}
function canopy(body, m, s, variant) {
  const { roof, sideLight } = canopyProfile(variant)
  if (variant === 'estate') {
    pipe(
      body,
      knots(36, (t) => {
        const [x, y, z] = roof(s, -0.21 + 1.61 * t, 0.79)
        return [x, y + 0.017 + 0.043 * Math.sin(Math.PI * t), z]
      }),
      0.021,
      m.alloy,
      36,
      8
    )
    surface(
      body,
      32,
      19,
      (u, v) => {
        const [x, y, z] = roof(s, lerp(-0.216, 1.431, u), v)
        return [x, y + 0.007, z]
      },
      m.body
    )
  }
  const at = (u) => lerp(aPillar, dPillar, u)
  surface(body, 102, 36, (u, v) => roof(s, at(u), v), m.glass)
  surface(body, 91, 12, (u, v) => sideLight(s, at(u), 0.755 * v), m.glassSide)
  surface(body, 92, 9, (u, v) => sideLight(s, at(u), 0.755 + v * 0.245), m.body)
  const seam = (z, r) => {
    pipe(
      body,
      knots(36, (t) => roof(s, z, t)),
      r,
      m.seal,
      36,
      5
    )
  }
  for (const z of [aPillar, -0.317, 1.174, dPillar]) seam(z, 0.0035)
  for (const [v, r, mat] of [
    [0, 0.009, m.seal],
    [0.75, 0.0065, m.seal],
    [0.98, 0.004, m.seal]
  ]) {
    pipe(
      body,
      knots(70, (u) => sideLight(s, at(u), v)),
      r,
      mat,
      72,
      6
    )
  }
  // Front and rear pillars intersect the glass at an angle.
  for (const [start, stop, rake, mat] of [
    [-0.93, -0.878, 0.066, m.seal],
    [0.163, 0.235, 0.068, m.seal],
    [1.455, 1.735, -0.126, m.body]
  ]) {
    surface(
      body,
      6,
      20,
      (u, v) => {
        const z = lerp(start + rake * v, stop + (stop > 1.7 ? 0 : rake * v), u)
        const a = sideLight(s, z, v * 0.78)
        a[0] += s * 0.003
        return a
      },
      mat
    )
    pipe(
      body,
      knots(19, (t) => {
        const a = sideLight(s, start + rake * t, 0.747 * t)
        a[0] += s * 0.003
        return a
      }),
      0.003,
      m.seal,
      16,
      5
    )
  }
  // Small camera mirrors with a dark underside and a silver cap.
  const mirror = group(body, [s * 0.884, 0.93, -0.698])
  pipe(
    mirror,
    [
      [s * -0.066, -0.019, 0],
      [s * 0.03, 0.011, 0.022],
      [s * 0.122, 0.053, 0.065]
    ],
    0.016,
    m.lower,
    9,
    9
  )
  const face = sphere(mirror, [s * 0.132, 0.064, 0.071], 1, m.seal)
  face.scale.set(0.099, 0.039, 0.053)
  face.rotation.y = -s * 0.178
  const rim = sphere(mirror, [s * 0.135, 0.074, 0.065], 1, m.body)
  rim.scale.set(0.097, 0.032, 0.05)
  rim.rotation.y = -s * 0.178
  const lens = sphere(mirror, [s * 0.134, 0.065, 0.11], 1, m.glassSide)
  lens.scale.set(0.069, 0.023, 0.012)
  lens.rotation.y = -s * 0.18
}

// Independent sections through the front and rear fascia. Taper the leading
// edges in plan too, so the light strip follows the same bend as the bonnet.
const frontShape = [
  [sill, 0.35],
  [0.151, 0.35],
  [0.168, 0.348],
  [0.179, 0.285],
  [0.2, 0.246],
  [0.268, 0.234],
  [0.296, 0.248],
  [0.325, 0.29],
  [0.378, 0.323],
  [0.447, 0.342],
  [0.516, 0.345],
  [0.557, 0.34],
  [0.574, 0.33],
  [0.59, 0.313],
  [0.618, 0.31],
  [0.639, 0.321],
  [0.654, 0.319],
  [0.671, 0.307]
]
const backShape = [
  [sill, 0.171],
  [0.171, 0.204],
  [0.239, 0.265],
  [0.292, 0.303],
  [0.321, 0.302],
  [0.355, 0.301],
  [0.405, 0.321],
  [0.49, 0.323],
  [0.637, 0.298],
  [0.732, 0.274],
  [0.78, 0.261],
  [0.807, 0.269],
  [0.823, 0.302],
  [0.834, 0.319],
  [0.85, 0.32],
  [0.871, 0.33],
  [0.902, 0.348]
]
function fascia(body, m, dir) {
  const front = dir === -1,
    z = front ? nose : tail,
    h = rail(z)
  const profile = front ? frontShape : backShape
  function bow(x, y, offset = 0) {
    const u = Math.abs(x),
      w = outer(z, y)
    const taper = 1 - 0.094 * sq(u) - 0.906 * u ** 6
    const depth = hermite(profile, y) * taper
    const slope = (w - outer(z - dir * 0.001, y)) * 1000
    const spread = slope * depth * u ** 5
    return [x * (1 + u * (1 - u)) * w + Math.sign(x) * spread, y, z + dir * (depth + offset)]
  }
  const strip = (mat, a, b, low, high, n, k, offset = 0, shape = (u) => lerp(a, b, u)) =>
    surface(body, n, k, (u, v) => bow(shape(u, v), lerp(low, high, v), offset), mat)
  const segments = front
    ? [
        [sill, 0.178, m.lower],
        [0.178, 0.577, m.body],
        [0.577, 0.639, m.seal],
        [0.639, h, m.body]
      ]
    : [
        [sill, 0.304, m.lower],
        [0.304, 0.777, m.body],
        [0.777, 0.869, m.seal],
        [0.869, h, m.body]
      ]
  for (const [l, r, mat] of segments) strip(mat, -1, 1, l, r, 64, Math.max(3, Math.ceil((r - l) / 0.012)))
  for (const s of sides) {
    for (const [a, b, n] of [
      [0, shoulderJoin, 16],
      [shoulderJoin, 1, 27]
    ]) {
      surface(
        body,
        n,
        17,
        (t, v) => {
          const from = roofSection(s, z, lerp(a, b, t))
          const u = from[0] / width(z)
          // Invert the horizontal fascia taper to meet the matching x.
          let lo = 0,
            hi = 1
          for (let i = 0; i < 15; i++) {
            const f = (hi + lo) * 0.5
            if (bow(f, h)[0] < Math.abs(from[0])) lo = f
            else hi = f
          }
          const q = s * (hi + lo) * 0.5
          const to = bow(q, h)
          const w = v * (1.889 - 0.889 * v)
          const prev = roofSection(s, z - dir * 0.001, lerp(a, b, t))
          const run = Math.abs(to[2] - z)
          const derivative = (k) => (from[k] - prev[k]) * 1000 * run
          const crown = lerp(from[1], to[1], v ** (front ? 3.06 : 5.2)) + derivative(1) * w * sq(1 - v)
          const lip = front
            ? -0.003 * Math.sin(Math.PI * v) ** 2
            : 0.021 * ease(v * 1.23) * ease((1 - v) * 5.3)
          return [
            lerp(from[0], to[0], w) + derivative(0) * w * sq(1 - v),
            crown + lip * (1 - Math.abs(u) ** 6),
            lerp(z, to[2], w)
          ]
        },
        m.body
      )
    }
    // The end lamps return onto the quarter panels; the belt and the lower
    // diffuser taper to a point just short of the wheel opening.
    const wrap = (mat, bottom, top, reach, rise, endScale, out) => {
      surface(
        body,
        22,
        4,
        (u, v) => {
          const at = z - dir * reach * u
          const d = lerp(1, endScale, u * u)
          const y = lerp(bottom, top, 0.5) + (v - 0.5) * (top - bottom) * d + rise * u
          return flank(s, at, y, out)
        },
        mat
      )
    }
    if (front) {
      wrap(m.seal, 0.577, 0.639, 0.198, 0.071, 0.02, 0.0025)
      wrap(m.day, 0.612, 0.624, 0.167, 0.064, 0.19, 0.004)
      wrap(m.lower, sill, 0.178, 0.257, 0.003, 0.77, 0.003)
      // Inset matrix headlamp and the satin rim around the air curtain.
      for (let i = 0; i < 9; i++) {
        const from = s * (0.337 + 0.0445 * i)
        strip(m.lens, from, from + s * 0.038, 0.584, 0.604, 3, 2, 0.003)
      }
      strip(m.day, s * 0.331, s * 0.998, 0.612, 0.624, 40, 2, 0.006)
      strip(m.day, s * 0.51, s * 0.994, 0.606, 0.609, 30, 1, 0.006)
      strip(m.well, 0, 0, 0.18, 0.318, 23, 9, 0.002, (u, v) => s * lerp(0, 0.647 + 0.134 * v, u))
      strip(
        m.seal,
        0,
        0,
        0.203,
        0.472,
        12,
        15,
        0.003,
        (u, v) => s * lerp(0.664 + 0.102 * v, 0.769 + 0.028 * v, u)
      )
      strip(m.alloy, 0, 0, 0.213, 0.455, 3, 15, 0.005, (u, v) => s * (0.669 + 0.107 * v + 0.009 * u))
      for (let i = 0; i < 5; i++) {
        const y = 0.205 + 0.019 * i
        strip(m.lower, 0, s * 0.668, y, y + 0.006, 21, 1, 0.011)
      }
      // The upper seam sits on the shoulder, not in mid-air above the bonnet.
      pipe(
        body,
        knots(36, (t) => shoulder(s, lerp(nose, aPillar, t), 0.883 + 0.081 * t)),
        0.0029,
        m.seal,
        36,
        4
      )
    } else {
      wrap(m.seal, 0.777, 0.869, 0.243, 0.047, 0.016, 0.0025)
      wrap(m.ruby, 0.814, 0.856, 0.228, 0.048, 0.02, 0.004)
      wrap(m.stop, 0.837, 0.848, 0.199, 0.038, 0.22, 0.005)
      wrap(m.lower, sill, 0.304, 0.274, -0.059, 0.326, 0.004)
      strip(
        m.seal,
        0,
        0,
        0.258,
        0.358,
        25,
        7,
        0.004,
        (u, v) => s * lerp(0.61 - 0.156 * v, 0.927 + 0.02 * v, u)
      )
      strip(m.stop, s * 0.646, s * 0.862, 0.337, 0.345, 14, 1, 0.007)
      for (let j = 0; j < 4; j++) {
        const start = 0.11 + 0.135 * j
        strip(m.well, s * start, s * (start + 0.019), 0.149, 0.275, 3, 12, 0.017)
      }
      strip(m.seal, s * 0.604, s * 0.963, 0.77, 0.858, 26, 9, 0.004)
      strip(m.stop, s * 0.56, s * 0.919, 0.8, 0.805, 26, 1, 0.009)
    }
  }
  if (front) {
    strip(m.diode, -0.33, 0.33, 0.614, 0.619, 18, 1, 0.006)
    strip(m.seal, -0.043, 0.043, 0.589, 0.637, 5, 3, 0.012)
    strip(m.lens, -0.023, 0.023, 0.594, 0.631, 5, 2, 0.016)
  } else {
    strip(m.ruby, -1, 1, 0.814, 0.856, 89, 4, 0.007)
    strip(m.stop, -1, 1, 0.837, 0.848, 88, 1, 0.011)
    strip(m.redHot, -1, 1, 0.844, 0.847, 86, 1, 0.012)
    strip(m.lower, -0.254, 0.254, 0.402, 0.547, 24, 6, 0.003)
    for (const t of [-0.027, 0, 0.027]) {
      strip(m.alloy, t - 0.003, t + 0.003, 0.66, 0.686, 1, 2, 0.004)
      strip(m.alloy, t - 0.003, t + 0.003, 0.45, 0.468, 1, 2, 0.007)
    }
  }
}
export function coachwork(body, m, variant) {
  for (const s of sides) {
    flankPanels(body, m, s)
    canopy(body, m, s, variant)
    fascia(body, m, s)
  }
  box(body, [0, 0.2, 0], [1.32, 0.134, 4.33], m.well, 0.056)
}
