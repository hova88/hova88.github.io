import * as T from '../../assets/vendor/three.js'
import { C, V, ink, group, mesh, marker, ring, ease, stroke } from '../engine/geometry.js'
import { relief, rise } from '../engine/relief.js'
import { direct, exhibit } from '../engine/stage.js'
import { vehicle } from '../engine/vehicle.js'
import { report, f } from '../engine/illustrate.js'
import { sweep } from '../engine/diagram.js'

const cost = (x, z, centre) => Math.exp(-((x - centre) ** 2 + (z + 13) ** 2) / 8)
const offset = (side, i) => side * 3.64 * ease(i / 24)
const coordinates = (side, i, centre) => {
  const x = offset(side, i),
    z = -i * 0.5
  const value = cost(x, z, centre)
  return { x, z, value, h: rise * value }
}
export function routeCosts(centre) {
  return [-1, 0, 1].map((side) => {
    const readings = Array.from({ length: 41 }, (_, i) => coordinates(side, i, centre))
    return { side, readings, score: readings.reduce((s, p) => s + p.value, 0) }
  })
}

function thread(m, i) {
  const g = m.root
  const colour = ink(C.white)
  const dots = new T.InstancedMesh(new T.SphereGeometry(0.071, 12, 8), colour, 41)
  g.add(dots)
  dots.frustumCulled = false
  const transform = new T.Matrix4()
  const guide = marker(g, [0, 0, 0], 0.134, C.white)
  const halo = marker(g, [0, 0, 0], 0.206, C.white)
  halo.material.depthWrite = false
  halo.material.transparent = true
  halo.material.opacity = 0.241
  let curve, rail
  const end = new T.Vector3()
  m.label(end, '', C.mint, [i === 0 ? -76 : i === 1 ? -37 : 0, -16])
  const label = m.labels.at(-1)
  m.animate((t) => {
    if (!curve) return
    const s = (t * 3) % 1
    curve.getPoint(s, guide.position)
    guide.scale.setScalar(ease(s * 14) * ease((1 - s) * 28))
    halo.position.copy(guide.position)
    halo.scale.copy(guide.scale)
  })
  return ({ readings, score }, lowest) => {
    const active = score === lowest
    const tint = active ? 0x86f4db : 0xdad5c9
    label.caption = f(score, 3)
    label.color = tint
    colour.color.set(tint)
    halo.material.color.set(tint)
    guide.material.color.set(tint)
    const path = readings.map(({ x, h, z, value }, k) => {
      const p = new T.Vector3(x, h + 0.118, z)
      const size = (active ? 1.113 : 0.774) + 0.851 * value
      transform.makeScale(size, size, size).setPosition(p)
      dots.setMatrixAt(k, transform)
      return p
    })
    end.copy(path.at(-1))
    dots.instanceMatrix.needsUpdate = true
    curve = new T.CatmullRomCurve3(path, false, 'catmullrom')
    const geom = new T.TubeGeometry(curve, 123, active ? 0.044 : 0.021, 7)
    if (!rail) rail = mesh(g, geom, colour)
    else {
      rail.geometry.dispose()
      rail.geometry = geom
    }
  }
}

export function shoot(x) {
  const m = exhibit([14.927, 18.976, 10.87], [0, 0.42, -9.932]),
    g = m.root
  m.angle = 39
  direct(
    m,
    [0, [18.819, 10.619, 6.74], [0, 1.02, -9.454]],
    [0.38],
    [0.697, [8.284, 24.816, 4.12], [0, 0.367, -10.348]],
    [1, [7.651, 19.952, 9.387], [0, 0.418, -10.021]]
  )
  sweep(g, [0, -0.717, -9.42], 22)
  const render = relief(g)
  vehicle(g, [0, 0.035, 0.51])
  const top = group(g)
  const level = rise + 0.36
  stroke(
    g,
    [
      [-4, level, -13],
      [4, level, -13]
    ],
    C.amber,
    0.754
  )
  for (const x of [-4, 4]) {
    stroke(
      g,
      [
        [x, level, -12.73],
        [x, level, -13.27]
      ],
      C.amber,
      0.874
    )
  }
  const grip = marker(top, [0, 0, 0], 0.176, C.white)
  ring(top, [0, 0, 0], 0.393, 0.026, C.amber)
  ring(top, [0, 0, 0], 0.491, 0.012, C.white, 0.765)
  stroke(
    top,
    [
      [0, -0.421, 0],
      [0, 0.284, 0]
    ],
    C.white,
    0.886
  )
  const draw = [0, 1, 2].map((i) => thread(m, i))
  m.adjust = (centre) => {
    render(centre)
    const routes = routeCosts(centre)
    const lowest = Math.min(...routes.map((t) => t.score))
    top.position.set(centre, level, -13)
    m.handle = { at: grip, axis: V([1, 0, 0]), value: centre }
    for (const [i, t] of routes.entries()) draw[i](t, lowest)
    m.trace = {
      title: '三条路线的逐点代价',
      head: ['前进 m', '向左', '直行', '向右'],
      rows: routes[0].readings.map((p, i) => [f(-p.z, 1), ...routes.map((r) => f(r.readings[i].value, 5))]),
      note: '每条路径沿纵向每隔 0.5 m 取一点，共 41 项。每列在舍入前相加。曲面的高度和颜色都表示同一项代价，粗等值线间隔 0.1，细线间隔 0.025。'
    }
    report(
      m,
      routes.map(({ score }, i) => [['向左', '直行', '向右'][i], f(score, 3)]),
      'J(τ) = Σ C(xₜ, yₜ)',
      [
        ['低代价轨迹', C.mint],
        ['高代价区', C.hot]
      ]
    )
  }
  m.adjust(x)
  return m
}
