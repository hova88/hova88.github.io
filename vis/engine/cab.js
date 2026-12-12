// Sections of the cab, metres from the same origin as the body and tyres.
// Height, half-width, front depth. A rounded return joins the screen and doors.
import { surface, lerp, clamp, pipe, box, bar, paint, ink, sphere } from './geometry.js'

const belt = [
  [0.378, 1.106, -3.365],
  [0.41, 1.14, -3.417],
  [0.511, 1.165, -3.466],
  [0.717, 1.175, -3.472],
  [0.747, 1.175, -3.464],
  [0.768, 1.176, -3.478],
  [0.991, 1.177, -3.458],
  [1.197, 1.17, -3.422],
  [1.23, 1.17, -3.433],
  [1.29, 1.169, -3.43],
  [1.31, 1.169, -3.447],
  [1.499, 1.166, -3.379],
  [1.526, 1.166, -3.353],
  [1.569, 1.162, -3.361],
  [1.88, 1.142, -3.316],
  [2.36, 1.107, -3.208],
  [2.449, 1.102, -3.176],
  [2.477, 1.1, -3.155],
  [2.51, 1.114, -3.197],
  [2.566, 1.12, -3.182],
  [2.642, 1.114, -3.099],
  [2.786, 1.111, -2.939],
  [2.922, 1.108, -2.745],
  [3.02, 1.097, -2.523],
  [3.077, 1.069, -2.287],
  [3.104, 1.033, -2.126],
  [3.111, 1.019, -2.065]
]
function section(y, k) {
  const i = belt.findIndex((row) => row[0] >= y)
  if (i <= 0) return belt[i === 0 ? 0 : belt.length - 1][k]
  const left = belt[i - 1],
    right = belt[i],
    before = belt[i - 2] || left,
    after = belt[i + 1] || right
  const dy = right[0] - left[0],
    t = (y - left[0]) / dy
  const slope = (a, b) => (b[k] - a[k]) / (b[0] - a[0])
  const mean = (a, b) => (a * b <= 0 ? 0 : (2 * a * b) / (a + b))
  const here = slope(left, right)
  const first = i === 1 ? here : mean(slope(before, left), here)
  const last = i === belt.length - 1 ? here : mean(here, slope(right, after))
  return lerp(left[k], right[k], t * t * (3 - 2 * t)) + t * (1 - t) * dy * ((1 - t) * first - t * last)
}
const front = 0.5,
  side = 0.68,
  tail = -1.742
function skin(s, u, y, pad = 0) {
  const w = section(y, 1)
  const z0 = section(y, 2)
  const rise = 0.046
  const radius = 0.229
  const fillet = 0.24
  let z, x
  if (u < front) {
    const t = u / front
    x = (w - radius) * t
    z = z0 + rise * t * t - pad
  } else if (u < side) {
    const t = (((u - front) / (side - front)) * Math.PI) / 2
    x = w - radius + (radius + pad) * Math.sin(t)
    z = z0 + rise + fillet - (fillet + pad) * Math.cos(t)
  } else {
    const t = (u - side) / (1 - side)
    z = lerp(z0 + rise + fillet, tail, t)
    x = w + pad + 0.012 * Math.sin(t * Math.PI)
    const d = z + 2.506
    if (Math.abs(d) < 0.45 && y < 1.228) {
      y += Math.sqrt(0.45 * 0.45 - d * d) * (1 - clamp((y - 0.378) / 0.85, 0, 1))
    }
  }
  return [s * x, y, z]
}
export function cabin(body, m) {
  const { cab, glass, silver, dark, light, tire, amber } = m
  const liner = paint(0x101010, 0.18, 0.49, { side: 2 })
  const blue = ink(0xa2c5d8)
  const smoked = paint(0x212428, 0.63, 0.195, { side: 2 })
  const lit = paint(0xc2c1b9, 0.92, 0.19, { side: 2 })
  // Continuous windscreen and fairing along the returns. Split at seals
  // and panel breaks, so the highlights break only where the metal does.
  for (const [low, high, rows, mat] of [
    [0.378, 0.511, 6, liner],
    [0.511, 0.747, 5, dark],
    [0.747, 0.768, 2, liner],
    [0.768, 1.23, 10, cab],
    [1.23, 1.31, 2, smoked],
    [1.31, 1.499, 9, cab],
    [1.499, 1.569, 4, liner],
    [1.569, 2.449, 14, glass],
    [2.449, 2.51, 4, liner],
    [2.51, 2.566, 4, cab],
    [2.566, 3.111, 28, cab]
  ]) {
    const corner = 28,
      width = low < 1.23 ? 74 : 39
    surface(
      body,
      2 * width,
      rows,
      (u, v) => {
        const a = Math.abs(2 * u - 1) * width
        const across =
          a < 14
            ? front * (a / 14)
            : a < corner
              ? lerp(front, side, (a - 14) / 14)
              : lerp(side, 1, (a - corner) / (width - corner))
        return skin(u < 0.5 ? -1 : 1, across, lerp(low, high, v))
      },
      mat
    )
  }
  for (const s of [-1, 1]) {
    const patch = (mat, a, b, c, d, relief = 0, n = 45, k = 2, dy = () => 0) =>
      surface(body, n, k, (u, v) => skin(s, lerp(a, b, u), lerp(c, d, v) + dy(u, v), relief), mat)
    const band = (mat, y, h, relief = 0, a = 0, b = 1) => patch(mat, a, b, y, y + h, relief)
    const joint = (u, y0, y1, width = 0.0028, mat = liner, relief = 0.003) =>
      patch(mat, u - width, u + width, y0, y1, relief, 1, 19)
    // Cast front mask. The corner lamps follow the return of the sheet metal.
    patch(liner, 0.429, 0.608, 0.824, 1.202, 0.006, 15, 6, (u, v) => 0.05 * u * (1 - v))
    for (let i = 0; i < 3; i++) {
      patch(smoked, 0.44, 0.593, 0.862 + i * 0.106, 0.956 + i * 0.106, 0.011, 16, 3)
      band(i === 2 ? light : blue, 0.886 + 0.112 * i, 0.019, 0.014, 0.453, 0.57)
    }
    patch(liner, 0, 0.367, 0.468, 0.717, 0.011, 19, 4, (u, v) => 0.059 * u ** 6 * (1 - v))
    for (let k = 0; k < 5; k++) band(smoked, 0.502 + k * 0.042, 0.016, 0.015, 0, 0.339 + 0.0038 * k)
    band(lit, 0.425, 0.016, 0.006, 0, 0.656)
    band(smoked, 0.876, 0.008, 0.005, 0, 0.413)
    band(silver, 1.236, 0.011, 0.005, 0, 0.729)
    band(light, 1.263, 0.026, 0.008, 0, 0.694)
    band(amber, 1.263, 0.026, 0.008, 0.694, 0.721)
    band(dark, 1.486, 0.008, 0.005)
    band(smoked, 2.46, 0.029, 0.006)
    for (const u of [0.032, 0.325, 0.48, 0.612]) band(amber, 2.522, 0.025, 0.006, u, u + 0.034)
    // Split side window, door cut, hinge and flush handle.
    joint(0.664, 1.544, 2.47, 0.014)
    joint(0.893, 1.547, 2.463, 0.0057)
    patch(cab, 0.94, 1, 1.534, 2.47, 0.005, 5, 7)
    for (const u of [0.684, 0.956]) joint(u, 0.86, 2.468, 0.00129)
    joint(0.939, 1.544, 2.45, 0.0034)
    patch(liner, 0.881, 0.923, 1.31, 1.448, 0.018, 3, 3)
    patch(lit, 0.887, 0.924, 1.376, 1.413, 0.021, 5, 1)
    // Wipers touch the curved surface all along the blade.
    const blade = (u, v) =>
      skin(s, 0.053 + 0.407 * u, 1.622 + 0.024 * u + 0.025 * Math.sin(u * Math.PI) + v, 0.014)
    pipe(
      body,
      Array.from({ length: 11 }, (_, j) => blade(j / 10, 0)),
      0.011,
      tire,
      14,
      5
    )
    bar(body, skin(s, 0.158, 1.526, 0.01), blade(0.595, -0.005), 0.012, liner, 6)
    for (const h of [1.915, 2.292]) {
      bar(body, skin(s, 0.643, h), [s * 1.204, h + 0.023, -3.219], 0.017, smoked, 7)
    }
    box(body, [s * 1.206, 2.127, -3.211], [0.116, 0.484, 0.128], smoked, 0.052)
    box(body, [s * 1.206, 2.143, -3.148], [0.096, 0.401, 0.024], silver, 0.012)
    box(body, [s * 1.206, 2.228, -3.274], [0.108, 0.028, 0.007], blue, 0.002)
    // Recessed tyre well follows the axis in truck.js.
    const arc = (t, r) => [0.407 + r * Math.sin(t * Math.PI), -2.506 - r * Math.cos(t * Math.PI)]
    const trim = (mat, r1, r2, x1, x2, k) =>
      surface(
        body,
        43,
        3,
        (u, v) => {
          const [y, z] = arc(u, lerp(r1, r2, v))
          return [s * (lerp(x1, x2, v) + k * Math.sin(v * Math.PI)), y, z]
        },
        mat
      )
    trim(liner, 0.424, 0.436, 0.711, 1.233, 0)
    trim(liner, 0.435, 0.478, 1.226, 1.169, 0.0125)
    trim(lit, 0.444, 0.449, 1.228, 1.222, 0.006)
    box(body, [s * 1.176, 0.536, -3.063], [0.116, 0.283, 0.191], dark, 0.02)
    for (const h of [0.409, 0.572]) box(body, [s * 1.212, h, -3.062], [0.102, 0.032, 0.184], silver, 0.012)
    box(body, [s * 1.173, 0.573, -1.919], [0.117, 0.362, 0.273], liner, 0.021)
    sphere(body, skin(s, 0.123, 0.613, 0.026), 0.016, light)
  }
  box(body, [0, 1.676, -1.75], [2.031, 2.846, 0.04], dark, 0.01)
  box(body, [0, 3.108, -1.901], [2.035, 0.008, 0.332], cab)
  box(body, [0, 0.631, -3.48], [0.479, 0.133, 0.027], silver, 0.01)
  box(body, [0, 1.388, -3.432], [0.059, 0.049, 0.014], silver, 0.005)
}
