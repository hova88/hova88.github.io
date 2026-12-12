// A generic electric fastback interior for the cutaway only. Like the
// rest of this model it is a scale illustration, not a marque's CAD.
import * as T from '../../assets/vendor/three.js'
import { add, bar, batchMeshes, box, cyl, group, paint, pipe, surface, tau } from './geometry.js'

const sides = [-1, 1]
const rounded = (x, n = 0.46) => Math.sign(x) * Math.abs(x) ** n
function cushion(parent, rows, mat, segments = 28) {
  return surface(
    parent,
    segments,
    rows.length - 1,
    (u, v) => {
      const [height, radius, depth, z = 0] = rows[Math.round(v * (rows.length - 1))]
      const a = u * tau
      return [rounded(Math.cos(a)) * radius, height, z + rounded(Math.sin(a)) * depth]
    },
    mat,
    true
  )
}

function chair(parent, m, x, z, rear) {
  const g = group(parent, [x, 0.451, z])
  if (rear) g.scale.set(0.956, 0.874, 0.882)
  const { trim, light, dark, wood, alloy } = m
  for (const s of sides) box(g, [0.165 * s, 0.026, 0.023], [0.026, 0.039, 0.418], alloy)
  cushion(
    g,
    [
      [0.036, 0, 0],
      [0.037, 0.183, 0.166],
      [0.058, 0.213, 0.222],
      [0.132, 0.215, 0.202],
      [0.135, 0, 0]
    ],
    dark
  )
  cushion(
    g,
    [
      [0.074, 0.177, 0.193],
      [0.08, 0.211, 0.219],
      [0.115, 0.217, 0.229],
      [0.144, 0.211, 0.227],
      [0.146, 0.158, 0.197],
      [0.14, 0.107, 0.146],
      [0.14, 0, 0]
    ],
    light
  )
  for (const s of sides) {
    pipe(
      g,
      [
        [-0.13 * s, 0.153, -0.19],
        [-0.154 * s, 0.154, -0.073],
        [-0.148 * s, 0.143, 0.078],
        [-0.126 * s, 0.152, 0.164]
      ],
      0.0046,
      trim,
      16
    )
    box(g, [0.226 * s, 0.149, 0.146], [0.017, 0.086, 0.056], dark, 0.008)
  }
  const back = group(g, [0, 0.114, 0.151])
  back.rotation.x = 0.31
  for (const s of sides) {
    bar(back, [0.093 * s, 0.454, 0], [0.093 * s, 0.576, 0], 0.011, alloy, 9)
    const bol = group(back, [s * 0.172, 0.018, -0.028])
    bol.rotation.z = 0.057 * s
    cushion(
      bol,
      [
        [0, 0.026, 0.021],
        [0.038, 0.044, 0.059],
        [0.093, 0.053, 0.073],
        [0.212, 0.051, 0.082],
        [0.271, 0.044, 0.077],
        [0.349, 0.046, 0.066],
        [0.419, 0.051, 0.051],
        [0.477, 0.017, 0.021]
      ],
      light,
      18
    )
  }
  cushion(
    back,
    [
      [0.006, 0.135, 0.051, 0.024],
      [0.061, 0.187, 0.048, 0.024],
      [0.248, 0.188, 0.049, 0.036],
      [0.408, 0.193, 0.038, 0.041],
      [0.481, 0.161, 0.029, 0.046],
      [0.521, 0.125, 0.021, 0.034],
      [0.531, 0, 0]
    ],
    dark
  )
  cushion(
    back,
    [
      [0, 0.158, 0.041],
      [0.068, 0.168, 0.058],
      [0.124, 0.164, 0.051, -0.01],
      [0.278, 0.155, 0.051, 0.01],
      [0.383, 0.16, 0.047],
      [0.442, 0.161, 0.04, -0.006],
      [0.495, 0.144, 0.032],
      [0.513, 0.086, 0.021],
      [0.514, 0, 0]
    ],
    light
  )
  for (const elev of [0.218, 0.236, 0.254, 0.272]) {
    pipe(
      back,
      [
        [-0.108, elev, -0.038],
        [0, elev, -0.044],
        [0.108, elev, -0.038]
      ],
      0.0017,
      trim,
      9,
      5
    )
  }
  for (const s of sides) {
    pipe(
      back,
      [
        [s * 0.122, 0.041, -0.065],
        [s * 0.127, 0.127, -0.066],
        [s * 0.111, 0.278, -0.044],
        [s * 0.113, 0.42, -0.05],
        [s * 0.074, 0.49, -0.033]
      ],
      0.0037,
      trim,
      24
    )
    pipe(
      back,
      [
        [s * 0.174, 0.044, -0.093],
        [s * 0.165, 0.194, -0.111],
        [s * 0.147, 0.34, -0.098],
        [s * 0.147, 0.405, -0.083],
        [s * 0.141, 0.472, -0.052]
      ],
      0.0027,
      wood,
      21
    )
  }
  const rest = group(back, [0, 0.529, 0.006])
  rest.rotation.x = -0.25
  cushion(
    rest,
    [
      [0, 0.057, 0.02],
      [0.008, 0.118, 0.048],
      [0.03, 0.137, 0.064],
      [0.115, 0.133, 0.063],
      [0.139, 0.122, 0.048],
      [0.15, 0.085, 0.037],
      [0.153, 0, 0]
    ],
    light,
    24
  )
  cushion(
    rest,
    [
      [0.023, 0.136, 0.065],
      [0.032, 0.138, 0.065]
    ],
    trim,
    24
  )
}

export function cabin(car) {
  const m = {
    trim: paint(0x866749, 0.08, 0.507, { side: 2 }),
    light: paint(0xb59c82, 0.03, 0.61, { side: 2 }),
    dark: paint(0x282624, 0.057, 0.657, { side: 2 }),
    wood: paint(0x906443, 0.17, 0.353, { side: 2 }),
    alloy: paint(0xc1c6c3, 0.9, 0.211, { side: 2 }),
    glass: paint(0x12171c, 0.61, 0.14, { side: 2 })
  }
  const { dark, light, trim, wood, alloy, glass } = m
  const g = group(car)
  box(g, [0, 0.441, 0.193], [1.582, 0.042, 2.737], dark, 0.021)
  box(g, [0, 0.468, 0.172], [1.362, 0.024, 2.515], dark)
  box(g, [0, 0.606, 1.634], [1.392, 0.327, 0.112], dark, 0.02)
  box(g, [0, 0.87, 1.527], [1.371, 0.086, 0.324], dark, 0.019)
  box(g, [0, 1.004, 1.56], [1.372, 0.225, 0.129], dark, 0.055)
  box(g, [0, 0.914, 1.389], [1.36, 0.011, 0.031], wood, 0.005)
  for (const s of sides) {
    const x = 0.425 * s
    chair(g, m, x, -0.164, false)
    chair(g, m, x, 0.776, true)
    box(g, [s * 0.81, 0.688, 0.092], [0.121, 0.45, 2.291], dark, 0.052)
    for (const z of [-0.423, 0.682]) {
      box(g, [s * 0.754, 0.782, z], [0.054, 0.058, 1.03], wood, 0.017)
      box(g, [s * 0.722, 0.756, z], [0.024, 0.01, 1.02], alloy)
      box(g, [s * 0.731, 0.66, z + 0.12], [0.067, 0.061, 0.548], trim, 0.024)
      bar(g, [s * 0.708, 0.748, z - 0.056], [s * 0.698, 0.74, z - 0.194], 0.014, alloy)
    }
    box(g, [s * 0.714, 0.692, 1.281], [0.133, 0.381, 0.612], dark, 0.064)
    box(g, [s * 0.712, 0.893, 1.221], [0.147, 0.044, 0.535], wood, 0.015)
  }
  box(g, [0, 0.57, -0.348], [0.242, 0.184, 1.022], dark, 0.033)
  box(g, [0, 0.674, -0.32], [0.232, 0.027, 0.934], wood, 0.013)
  box(g, [0, 0.712, -0.056], [0.24, 0.082, 0.421], light, 0.036)
  // Soft rear console, top stitching and two recessed cup holders.
  box(g, [0, 0.537, 0.756], [0.262, 0.147, 0.661], dark, 0.025)
  box(g, [0, 0.621, 0.75], [0.261, 0.036, 0.641], wood, 0.013)
  box(g, [0, 0.707, 0.901], [0.254, 0.144, 0.391], trim, 0.03)
  box(g, [0, 0.779, 0.901], [0.262, 0.042, 0.409], light, 0.021)
  for (const s of sides) {
    bar(g, [0.103 * s, 0.798, 0.739], [0.103 * s, 0.798, 1.061], 0.0035, trim)
    const x = 0.056 * s
    cyl(g, [x, 0.639, 0.563], 0.049, 0.006, alloy, 24)
    cyl(g, [x, 0.643, 0.563], 0.044, 0.007, dark, 24)
    for (let j = 0; j < 2; j++) box(g, [x, 0.54 + j * 0.021, 0.424], [0.091, 0.008, 0.009], alloy)
  }
  // The dash follows the base of the screen. The wheel is inclined so
  // that the upper rim sits forward of the hub.
  box(g, [0, 0.712, -0.903], [1.544, 0.296, 0.277], dark, 0.066)
  box(g, [0, 0.804, -0.769], [1.512, 0.043, 0.096], wood, 0.015)
  box(g, [0, 0.782, -0.715], [1.513, 0.009, 0.018], alloy)
  box(g, [0, 0.843, -0.755], [0.311, 0.171, 0.026], glass, 0.009)
  const hub = group(g, [-0.414, 0.796, -0.592])
  hub.rotation.x = -0.308
  add(hub, new T.Mesh(new T.TorusGeometry(0.164, 0.017, 10, 36), dark))
  box(hub, [0, 0, 0], [0.128, 0.089, 0.084], dark, 0.028)
  bar(hub, [0, 0, 0], [0, 0, -0.244], 0.037, dark)
  for (const s of sides) bar(hub, [s * 0.043, 0, 0], [s * 0.164, 0, 0], 0.012, alloy)
  bar(hub, [0, 0, 0], [0, -0.165, 0], 0.013, alloy)
  return batchMeshes(g, true)
}
