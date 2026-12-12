// Every panel and tyre keeps its original vertex normals, materials,
// transforms and wheel pivots. Only the index changes at motion resolution.
// Drop rows from the original parametric grid, never weld across two panels.
import { BufferGeometry } from '../../assets/vendor/three.js'

const alternate = new WeakMap()

function reduced(n, minimum = 3, divider = 2.7) {
  const target = Math.min(n, Math.max(minimum, Math.round(n / divider)))
  return Array.from({ length: n + 1 }, (_, i) => Math.round((Math.round((i * target) / n) * n) / target))
}

function grid(part) {
  const { parameters: p, userData } = part
  if (part.type === 'LatheGeometry') return [reduced(p.segments, 32, 2), null, p.points.length]
  if (part.type === 'TubeGeometry')
    return [reduced(p.tubularSegments, 6), reduced(p.radialSegments, 4), p.radialSegments + 1]
  if (userData.grid) {
    const [u, v] = userData.grid
    return [reduced(u, 4), reduced(v, 2, 2.3), v + 1]
  }
}

export function roadMesh(full, parts) {
  const indices = []
  let base = 0
  for (const part of parts) {
    const data = grid(part)
    const raw = part.index.array
    if (!data) {
      for (const i of raw) indices.push(i + base)
    } else {
      const [rows, cols, stride] = data
      const vertex = (i) =>
        base + rows[Math.floor(i / stride)] * stride + (cols ? cols[i % stride] : i % stride)
      for (let k = 0; k < raw.length; k += 3) {
        const a = vertex(raw[k]),
          b = vertex(raw[k + 1]),
          c = vertex(raw[k + 2])
        if (a !== b && b !== c && c !== a) indices.push(a, b, c)
      }
    }
    base += part.attributes.position.count
  }
  if (indices.length >= full.index.count) return
  const lite = new BufferGeometry()
  for (const [key, attr] of Object.entries(full.attributes)) lite.setAttribute(key, attr)
  lite.setIndex(indices)
  full.computeBoundingSphere()
  lite.boundingSphere = full.boundingSphere
  alternate.set(full, lite)
}

export function detailSwitch(root) {
  const parts = []
  root.traverse((node) => {
    const full = node.geometry
    if (full && alternate.has(full)) parts.push([node, full, alternate.get(full)])
  })
  let last = false
  return (moving) => {
    if (last === moving) return false
    for (const [node, full, lite] of parts) node.geometry = moving ? lite : full
    last = moving
    return parts.length > 0
  }
}
