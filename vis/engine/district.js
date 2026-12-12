// Architectural models used at three scales. The districts are invented
// teaching scenes; no buildings, streets or parking records come from maps.
import { box, cells, group, paint, random } from './geometry.js'
import { mineral, atmosphere } from './paving.js'
import { pedestrian } from './pedestrian.js'
import { typeOnPlane } from './diagram.js'

const signs = [-1, 1]
const add = (list, at, dim, c) => list.push([at, dim, c])
function masonry(g, items, kind, cast = false, profile = 'model') {
  if (!items.length) return
  const o = cells(g, items)
  o.material.dispose()
  o.material = mineral(kind, 0xffffff, profile)
  o.receiveShadow = true
  o.castShadow = cast
  return o
}
function environment(parent, x, z, r, weather = 0) {
  const g = group(parent)
  g.name = 'avenue'
  g.userData.visibility = { z, weather, details: false, focus: [x, z], range: r }
  atmosphere(g, weather)
  return g
}
// A repeated facade bay with recessed glazing, a plinth, parapets and a
// small rooftop plant. Bake every site into just a few instanced draws.
export function buildings(g, seed = 47) {
  const rand = random(seed)
  const concrete = [],
    glass = [],
    fixtures = [],
    roofs = [],
    lit = []
  const block = (x, y, z, w, h, d, shade = 0) => {
    const width = Math.min(w, d)
    const pale =
      shade || [0x625e58, 0x706961, 0x625e57, 0x878079, 0x514f49, 0x4d4b49, 0x79726a][Math.floor(rand() * 7)]
    const b = width * 0.034
    const sill = width * 0.058
    const top = h + y
    add(concrete, [x, y + h * 0.5, z], [w - 1.95 * b, h, d - 1.95 * b], 0x333333)
    add(concrete, [x, y + sill * 0.43, z], [w * 1.02, sill, d * 1.02], pale)
    add(glass, [x, y + h * 0.5, z], [w - b, h - sill * 1.5, d - b], 0x262a2a)
    const floors = Math.min(10, Math.max(1, Math.round(h / (width * 0.32))))
    for (let level = 1; level <= floors; level++) {
      add(concrete, [x, y + (h * level) / floors - sill * 0.28, z], [w, sill * 0.48, d], pale)
    }
    const vertical = rand() > 0.28
    for (const s of signs)
      for (const back of [true, false]) {
        const span = back ? w : d
        const count = vertical ? Math.min(13, Math.round(span / (width * 0.138))) : 3
        for (let i = 0; i < count; i++) {
          const offset = (i / (count - 1) - 0.5) * (span - b)
          const cx = x + (back ? offset : s * (w / 2 - b * 0.58))
          const cz = z + (back ? s * (d / 2 - b * 0.58) : offset)
          add(concrete, [cx, y + h * 0.517, cz], [back ? b : b * 1.9, h * 0.962, back ? b * 1.9 : b], pale)
          if (i < count - 1 && rand() < 0.19) {
            const a = span / (count - 1)
            const l = 1 + Math.floor(rand() * floors)
            add(
              lit,
              [
                cx + (back ? a / 2 : s * b * 0.154),
                y + (h * (l - 0.63)) / floors,
                cz + (back ? s * b * 0.154 : a / 2)
              ],
              [back ? a * 0.66 : b * 0.23, (h * 0.114) / floors, back ? b * 0.23 : a * 0.66],
              0xae835b
            )
          }
        }
      }
    add(roofs, [x, top + sill * 0.28, z], [w, sill * 0.58, d], pale)
    add(roofs, [x, top + sill * 0.61, z], [w - 4 * b, sill * 0.14, d - 4 * b], 0x393733)
    const houses = 1 + Math.floor(rand() * 3)
    for (let i = 0; i < houses; i++) {
      const cx = x + (0.205 * i - 0.267) * w
      const cz = z + (rand() - 0.5) * d * 0.58
      add(fixtures, [cx, top + width * 0.103, cz], [w * 0.187, width * 0.136, d * 0.237], 0x737069)
      add(fixtures, [cx, top + width * 0.175, cz], [w * 0.166, width * 0.016, d * 0.207], 0x494845)
      for (let l = 0; l < 5; l++)
        add(
          fixtures,
          [cx + (0.033 * l - 0.066) * w, top + width * 0.189, cz],
          [w * 0.006, width * 0.01, d * 0.2],
          0x92918a
        )
    }
  }
  const finish = () => {
    masonry(g, concrete, 'block', true)
    masonry(g, roofs, 'walk', true)
    if (!glass.length) return
    const wall = cells(g, glass, 1, { lit: true })
    wall.material.metalness = 0.671
    wall.material.roughness = 0.316
    wall.receiveShadow = true
    const plant = cells(g, fixtures, 1, { lit: true })
    plant.castShadow = plant.receiveShadow = true
    if (lit.length) cells(g, lit)
  }
  return { block, finish }
}

export const scale = 2.26
export function district(parent) {
  const cx = 7 * scale,
    cz = -6 * scale
  const g = environment(parent, cx, cz, 32)
  const rand = random(273)
  const s = 14 * scale,
    t = 16 * scale
  const outer = buildings(g, 392)
  masonry(g, [[[cx, -0.187, cz], [224, 0.359, 224], 0x242424]], 'road')
  const slabs = [],
    road = [],
    lines = [],
    kerb = []
  for (let i = -1; i <= 1; i++)
    for (let j = -1; j <= 1; j++) {
      const x = cx + s * i,
        z = cz + t * j
      const centre = !i && !j
      const back = i < 1 && j < 1
      const grey = centre ? 0x625e57 : 0x423f3a
      const w = s - 7,
        d = t - 7
      add(kerb, [x, 0.044, z], [w + 0.47, 0.153, d + 0.47], 0x767471)
      add(slabs, [x, 0.11, z], [w, 0.09, d], grey)
      for (const k of signs) {
        add(lines, [x + k * (w / 2 + 0.57), 0.014, z], [0.098, 0.017, d - 2.8], 0xa29b90)
        add(lines, [x, 0.014, z + k * (d / 2 + 0.57)], [w - 2.8, 0.017, 0.098], 0xa29b90)
        for (let n = 0; n < 9; n++) {
          add(
            road,
            [x + w / 2 + 1.18 + n * 0.584, 0.013, z + k * (d / 2 - 1.06)],
            [0.275, 0.014, 1.16],
            0x999489
          )
          add(
            road,
            [x + k * (w / 2 - 1.17), 0.013, z + d / 2 + 1.19 + n * 0.58],
            [1.16, 0.014, 0.275],
            0x999489
          )
        }
      }
      for (let a = 0; a < 3; a++)
        for (let b = 0; b < 3; b++) {
          const u = x + (a - 1) * 7.449
          const v = z + (b - 1) * 8.534
          const h = centre
            ? a === 0 && b === 0
              ? 8.45
              : 2.96 + rand() * 4.4
            : back
              ? 3.3 + rand() * 8.5
              : 1.86 + rand() * 2.22
          const size = rand() * 1.24
          if (centre && a === 1 && b === 1) {
            const base = box(g, [u, 0.417, v], [5.67, 0.52, 6.972], paint(0x6f6658), 0.074)
            base.receiveShadow = base.castShadow = true
            box(g, [u, 0.69, v], [4.93, 0.02, 6.31], paint(0x26302f, 0.72, 0.133))
          } else if (centre || back || rand() > 0.254) {
            const color = centre ? 0 : [0x494743, 0x474641, 0x514b42, 0x383736][Math.floor(rand() * 4)]
            outer.block(u, 0.147, v, 4.66 + size, h, 5.39 + size, color)
          }
        }
      if (centre)
        for (let i = 0; i < 7; i++) {
          const x = cx - 10.83 + rand() * 20.6
          const z = cz + d / 2 - 1.24
          pedestrian(g, [x, 0.146, z + (i % 2 === 0 ? 0.29 : -0.32)], i % 2 === 0 ? -1.57 : 1.57, (i % 3) + 1)
        }
    }
  masonry(g, slabs, 'walk', true)
  masonry(g, kerb, 'block')
  masonry(g, road.concat(lines), 'stripe')
  outer.finish()
  return g
}

export function garage(parent) {
  const g = environment(parent, 0, -1, 19)
  const floor = [[[0, -0.122, 2], [110, 0.23, 144], 0x3e3e3c]]
  masonry(g, floor, 'road', false, 'garage')
  const slab = [],
    curbs = [],
    fins = [],
    rails = [],
    stripes = []
  const paintLine = (x, z, w, d, c = 0xb4b1a6) => add(stripes, [x, 0.012, z], [w, 0.014, d], c)
  const stops = [],
    reflectors = []
  for (let i = -7; i <= 7; i++) {
    const x = i * 3.21
    for (const s of signs) {
      add(stops, [x + 0.752 * s, 0.094, -5.986], [0.614, 0.157, 0.179], 0x343432)
      add(reflectors, [x + 0.752 * s, 0.181, -5.986], [0.174, 0.014, 0.181], 0xac8c53)
    }
    paintLine(x - 1.605, -3.604, 0.071, 5.819)
    paintLine(x - 1.605, -0.687, 0.541, 0.091)
    paintLine(x - 1.605, -6.516, 0.464, 0.083)
    if (Math.abs(i) === 1) {
      typeOnPlane(g, i < 0 ? 'A' : 'B', [x, 0.04, -1.379], 2.99, 0xe4dfd3, 0.83)
    }
    if (i % 3 === 0) {
      add(slab, [x, 1.681, -8.943], [0.913, 3.43, 1.12], 0x625d54)
      add(rails, [x, 1.942, -8.354], [0.94, 0.31, 0.06], 0x88683d)
      add(curbs, [x, 0.115, -7.344], [2.12, 0.22, 0.64], 0x625a52)
    }
  }
  for (let j = -9; j < 10; j++) paintLine(j * 3.361, 5.346, 1.59, 0.067, 0x998870)
  for (let j = -9; j < 9; j++) {
    const x = j * 3.224
    add(fins, [x, 2.976, -12.441], [0.424, 5.94, 1.693], 0x7b776f)
    for (let i = 0; i < 10; i++) {
      const z = -9 + i * 0.72
      add(fins, [-12.316, 3.631, z + j * 6.48], [1.685, 7.262, 0.183], 0x625e58)
    }
  }
  for (let i = 0; i < 4; i++) {
    add(rails, [0, 0.392 + 0.278 * i, -7.787], [91, 0.056, 0.071], 0x77726d)
  }
  add(curbs, [0, 0.042, -7.365], [98, 0.176, 1.332], 0x64615c)
  add(slab, [0, 1.638, -13.582], [108, 3.476, 0.72], 0x4d4944)
  add(slab, [0, 0.122, -10.49], [96, 0.27, 5.47], 0x635f58)
  add(slab, [0, 0.12, 18.548], [108, 0.27, 2.651], 0x5b5854)
  // A skylight casts broad bands across the parking aisle.
  for (let i = 0; i < 6; i++) add(fins, [-15.31, 5.13, -8.24 + i * 2.686], [11.37, 0.375, 0.91], 0x615d55)
  masonry(g, curbs, 'walk', true)
  masonry(g, slab, 'block', true)
  masonry(g, fins, 'block', true)
  masonry(g, stripes, 'stripe')
  masonry(g, stops, 'walk', true)
  masonry(g, reflectors, 'stripe')
  const rails3 = cells(g, rails, 1, { lit: true })
  rails3.receiveShadow = rails3.castShadow = true
  return g
}
