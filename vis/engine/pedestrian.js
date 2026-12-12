// Small figures used for scale on the pavements. Coat, sleeves and
// trouser legs have separate silhouettes even when backlit.
import { group, bar, paint, sphere, box, surface, batchMeshes, tau } from './geometry.js'
const styles = new Map()
export function pedestrian(g, at, yaw = 0, style = 0) {
  if (!styles.has(style)) {
    const h = group(g)
    const coat = paint([0x977453, 0x272524, 0x51483d, 0x333a39][style % 4], 0.024, 0.818, { side: 2 })
    const dark = paint(0x211e1b, 0.037, 0.683)
    const skin = paint(style % 2 === 0 ? 0x995e40 : 0x815743, 0.02, 0.68)
    const legs = paint(0x25262a, 0.014, 0.785)
    const leather = paint(0x433227, 0.22, 0.421)
    const round = (p, s, m) => {
      const b = sphere(h, p, 1, m)
      b.scale.set(...s)
      return b
    }
    const body = [
      [0.77, 0.199, 0.151],
      [0.801, 0.187, 0.14],
      [1.132, 0.153, 0.115],
      [1.357, 0.191, 0.141],
      [1.466, 0.207, 0.122],
      [1.51, 0.167, 0.091],
      [1.516, 0.059, 0.061]
    ]
    surface(
      h,
      body.length - 1,
      18,
      (u, v) => {
        const [y, x, z] = body[Math.round(u * (body.length - 1))]
        return [x * Math.cos(v * tau), y, z * Math.sin(v * tau) - 0.078 * (y - 1.19)]
      },
      coat
    )
    bar(h, [0, 1.439, -0.019], [0, 1.601, -0.036], 0.067, skin)
    round([0, 1.626, -0.052], [0.092, 0.119, 0.109], skin)
    round([0, 1.681, -0.021], [0.101, 0.082, 0.126], dark)
    round([0, 1.624, 0.024], [0.101, 0.086, 0.086], dark)
    round([0, 1.627, -0.145], [0.019, 0.025, 0.032], skin)
    const stride = [0.015, 0.199, 0.163, -0.119][style % 4]
    for (const s of [-1, 1]) {
      const hip = [s * 0.09, 0.864, 0]
      const knee = [s * 0.086, 0.468, s * stride * 0.493 - 0.045]
      const heel = [s * 0.097, 0.092, s * stride]
      bar(h, hip, knee, 0.083, legs)
      round(knee, [0.077, 0.075, 0.083], legs)
      bar(h, knee, heel, 0.062, legs)
      round([heel[0], 0.05, heel[2] - 0.071], [0.074, 0.054, 0.133], dark)
      const shoulder = [s * 0.178, 1.409, -0.023]
      const elbow = [s * 0.225, 1.162, 0.027 - s * stride * 0.39]
      const hand = [s * 0.213, 0.908, -0.067 - s * stride * 0.72]
      round(shoulder, [0.069, 0.079, 0.069], coat)
      bar(h, shoulder, elbow, 0.067, coat)
      round(elbow, [0.062, 0.057, 0.059], coat)
      bar(h, elbow, hand, 0.055, coat)
      round([hand[0], 0.882, hand[2]], [0.042, 0.069, 0.046], skin)
    }
    if (style % 2 === 0) {
      box(h, [0.24, 0.569, -0.036], [0.147, 0.323, 0.409], leather, 0.025)
      for (const s of [-1, 1])
        bar(h, [0.24, 0.731, -0.036 + s * 0.119], [0.212, 0.884, -0.073], 0.012, leather)
    }
    batchMeshes(h)
    h.children.forEach((o) => {
      o.castShadow = true
      o.userData.cached = true
    })
    g.remove(h)
    styles.set(style, h)
  }
  const actor = styles.get(style).clone()
  g.add(actor)
  actor.rotation.y = yaw
  actor.position.set(...at)
  return actor
}
