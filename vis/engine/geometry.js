// World axes: +x right, +y up, -z forward. All distances in metres unless noted.
import * as T from '../../assets/vendor/three.js'

export const C = {
  ice: 0x70e3ff,
  mint: 0x56f3ca,
  amber: 0xffae56,
  hot: 0xff6640,
  gray: 0x70869b,
  white: 0xf6fbfc,
  purple: 0xb69dff,
  blue: 0x4598ff,
  red: 0xff524d,
  steel: 0x35485d
}
export const V = (a) => (a?.isVector3 ? a : new T.Vector3(...a))
export const lerp = (a, b, t) => a + (b - a) * t
export const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(x, b))
export const ease = (x) => {
  const t = clamp(x)
  return t * t * (3 - 2 * t)
}
export const tau = Math.PI * 2
export function random(seed = 12) {
  return () => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0
    return seed / 4294967296
  }
}

export function add(g, obj, xyz) {
  if (xyz) obj.position.copy(V(xyz))
  g.add(obj)
  return obj
}
export const group = (g, xyz) => add(g, new T.Group(), xyz)
export function paint(color, metalness = 0.1, roughness = 0.48, extra = {}) {
  return new T.MeshStandardMaterial({ color, metalness, roughness, ...extra })
}
const translucency = (opacity) => ({ transparent: opacity < 1, opacity, depthWrite: opacity >= 1 })
export function ink(color, opacity = 1, extra = {}) {
  return new T.MeshBasicMaterial({
    color,
    side: T.DoubleSide,
    toneMapped: false,
    ...translucency(opacity),
    ...extra
  })
}
export function mesh(g, geometry, material, at) {
  return add(g, new T.Mesh(geometry, material?.isMaterial ? material : paint(material)), at)
}
export const box = (g, pos, d, m, radius = 0) =>
  mesh(g, radius ? new T.RoundedBoxGeometry(...d, 2, radius) : new T.BoxGeometry(...d), m, pos)
export function cyl(g, pos, r, h, m, segments = 24, r2 = r) {
  return mesh(g, new T.CylinderGeometry(r, r2, h, segments), m, pos)
}
export const sphere = (g, pos, r, m) => mesh(g, new T.SphereGeometry(r, 18, 12), m, pos)
export const marker = (g, pos, r, c) => sphere(g, pos, r, ink(c))
export function bar(g, a, b, r, m, segments = 10) {
  const va = V(a),
    vb = V(b)
  const o = cyl(g, va.clone().lerp(vb, 0.5), r, va.distanceTo(vb), m, segments)
  o.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), vb.clone().sub(va).normalize())
  return o
}
export function pipe(g, path, r, m, n = 32, radial = 6, closed = false) {
  const spline = new T.CatmullRomCurve3(path.map(V), closed)
  return mesh(g, new T.TubeGeometry(spline, n, r, radial, closed), m)
}
export function ring(g, center, radius, thickness, color, opacity = 1, start = 0, angle = tau) {
  const ring = mesh(
    g,
    new T.RingGeometry(radius - thickness, radius, 96, 1, start, angle),
    ink(color, opacity),
    center
  )
  ring.rotation.x = -Math.PI / 2
  return ring
}
export function stroke(g, path, color = C.ice, opacity = 1, dash = 0, segments = false) {
  const geo = new T.BufferGeometry().setFromPoints(path.map(V))
  const options = { color, toneMapped: false, ...translucency(opacity) }
  const mat = dash
    ? new T.LineDashedMaterial({ ...options, dashSize: dash, gapSize: dash * 0.7 })
    : new T.LineBasicMaterial(options)
  const line = segments ? new T.LineSegments(geo, mat) : new T.Line(geo, mat)
  if (dash) line.computeLineDistances()
  return add(g, line)
}
export const lines = (g, paths, color, opacity = 1, dash = 0) => stroke(g, paths.flat(), color, opacity, dash, true)
export function frame(g, pos, dim, c = C.mint, opacity = 1, dash = 0) {
  const [x, y, z] = dim.map((a) => a / 2)
  const corners = [
    [-x, -y, -z],
    [x, -y, -z],
    [x, -y, z],
    [-x, -y, z]
  ]
  const edges = []
  corners.forEach((a, i) => {
    const b = corners[(i + 1) % 4],
      up = ([x, , z]) => [x, y, z]
    edges.push([a, b], [up(a), up(b)], [a, up(a)])
  })
  const f = lines(g, edges, c, opacity, dash)
  f.position.copy(V(pos))
  return f
}
export function surface(g, nu, nv, fn, m, flip = false) {
  const xyz = [],
    uv = [],
    idx = []
  for (let i = 0; i <= nu; i++)
    for (let j = 0; j <= nv; j++) {
      xyz.push(...fn(i / nu, j / nv))
      uv.push(i / nu, j / nv)
      if (i === nu || j === nv) continue
      const a = i * (nv + 1) + j,
        b = a + nv + 1
      if (flip) idx.push(a, a + 1, b, b, a + 1, b + 1)
      else idx.push(a, b, a + 1, b, b + 1, a + 1)
    }
  const geo = new T.BufferGeometry()
  geo.setIndex(idx)
  geo.setAttribute('position', new T.Float32BufferAttribute(xyz, 3))
  geo.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
  geo.computeVertexNormals()
  return mesh(g, geo, m)
}
export const sheet = (g, a, b, c, d, m) => surface(g, 1, 1, (u, v) => [a, b, d, c][u + 2 * v], m)
export function beam(g, p, quad, color, opacity = 0.08) {
  const edge = []
  for (let i = 0; i < 4; i++) {
    const a = quad[i],
      b = quad[(i + 1) % 4]
    sheet(g, p, a, b, p, ink(color, opacity))
    edge.push([p, a], [a, b])
  }
  return lines(g, edge, color, Math.min(1, opacity * 5))
}
export function cells(g, items, opacity = 1, { lit = false, radius = 0 } = {}) {
  const material = lit ? paint(0xffffff, 0.17, 0.45, translucency(opacity)) : ink(0xffffff, opacity)
  const geo = radius ? new T.RoundedBoxGeometry(1, 1, 1, 1, radius) : new T.BoxGeometry()
  const o = new T.InstancedMesh(geo, material, items.length)
  const dummy = new T.Object3D(),
    color = new T.Color()
  for (let i = 0; i < items.length; i++) {
    const [pos, dim, c, angle = 0] = items[i]
    dummy.position.copy(V(pos))
    dummy.scale.copy(V(dim))
    dummy.rotation.y = angle
    dummy.updateMatrix()
    o.setMatrixAt(i, dummy.matrix)
    o.setColorAt(i, color.set(c))
  }
  return add(g, o)
}
export function cloud(g, positions, colors, size = 0.065, opacity = 1) {
  const geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.Float32BufferAttribute(positions.flat(), 3))
  const vertexColors = Array.isArray(colors)
  if (vertexColors)
    geo.setAttribute(
      'color',
      new T.Float32BufferAttribute(
        colors.flatMap((c) => new T.Color(c).toArray()),
        3
      )
    )
  const mat = new T.PointsMaterial({
    size,
    vertexColors,
    color: vertexColors ? 0xffffff : colors,
    sizeAttenuation: true,
    toneMapped: false,
    ...translucency(opacity)
  })
  return add(g, new T.Points(geo, mat))
}
export function grid(g, center, n, step, color = C.steel, opacity = 0.55) {
  const s = (n * step) / 2,
    pairs = []
  for (let i = 0; i <= n; i++) {
    const u = i * step - s
    pairs.push(
      [
        [u, 0, -s],
        [u, 0, s]
      ],
      [
        [-s, 0, u],
        [s, 0, u]
      ]
    )
  }
  const net = lines(g, pairs, color, opacity)
  net.position.copy(V(center))
  return net
}
export function arrow(g, tail, tip, c = C.ice, r = 0.04) {
  const a = V(tail),
    b = V(tip),
    length = a.distanceTo(b)
  if (length < 0.001) return
  const dir = b.clone().sub(a).normalize(),
    m = ink(c),
    h = Math.min(length * 0.4, 7 * r)
  bar(g, a, b.clone().addScaledVector(dir, -h * 0.93), r, m)
  const cone = cyl(g, b.clone().addScaledVector(dir, -h / 2), 0, h, m, 14, 2.9 * r)
  cone.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), dir)
}
export function ribbon(g, path, width, color, opacity = 0.8) {
  return surface(
    g,
    path.length - 1,
    1,
    (u, v) => {
      const i = Math.round(u * (path.length - 1)),
        p = path[i]
      const from = path[Math.max(0, i - 1)],
        to = path[Math.min(path.length - 1, i + 1)]
      const theta = Math.atan2(to[2] - from[2], to[0] - from[0])
      return [p[0] + Math.sin(theta) * (v - 0.5) * width, p[1], p[2] - Math.cos(theta) * (v - 0.5) * width]
    },
    ink(color, opacity)
  )
}
export function shadow(g, pos, width, depth, alpha = 0.7) {
  const mat = new T.ShaderMaterial({
    uniforms: { alpha: { value: alpha } },
    transparent: true,
    depthWrite: false,
    side: T.DoubleSide,
    vertexShader:
      'varying vec2 p;void main(){p=uv*2.0-1.0;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}',
    fragmentShader:
      'uniform float alpha;varying vec2 p;void main(){vec2 a=p*p;gl_FragColor=vec4(0.0,0.0,0.0,alpha*(1.0-smoothstep(.05,1.0,length(a))));}'
  })
  const plane = mesh(g, new T.PlaneGeometry(width, depth), mat, pos)
  plane.rotation.x = -Math.PI / 2
  return plane
}

// Bake rigid detail into a handful of meshes. Share geometry across repeated vehicles.
export function batchMeshes(g) {
  g.updateMatrixWorld(true)
  const base = g.matrixWorld.clone().invert()
  const groups = new Map()
  g.traverse((o) => {
    if (!o.isMesh || o.isInstancedMesh) return
    const source = o.geometry
    const geo = source.index ? source.toNonIndexed() : source.clone()
    geo.applyMatrix4(new T.Matrix4().multiplyMatrices(base, o.matrixWorld))
    for (const key of Object.keys(geo.attributes))
      if (!['position', 'normal'].includes(key)) geo.deleteAttribute(key)
    if (!groups.has(o.material)) groups.set(o.material, [])
    groups.get(o.material).push(geo)
    source.dispose()
  })
  g.clear()
  for (const [m, geos] of groups) {
    const geo = T.mergeGeometries(geos)
    mesh(g, geo, m)
    geos.forEach((x) => x.dispose())
  }
  return g
}
export function release(root) {
  const resources = new Set()
  root.traverse((o) => {
    if (o.userData.cached) return
    if (o.geometry) resources.add(o.geometry)
    if (o.isInstancedMesh) resources.add(o)
    if (o.material) {
      for (const mat of [o.material].flat()) {
        if (mat.map && !mat.map.userData.cached) resources.add(mat.map)
        resources.add(mat)
      }
    }
  })
  resources.forEach((obj) => obj.dispose())
}
