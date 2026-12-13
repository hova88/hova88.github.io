// Labels are kept in the same left-to-right order as their projected pins.
// Remove the fixed advances and solve the isotonic least-squares problem
// for the remaining white space. A label moves only as far as necessary.
export function lineUp(items, left, right, gap = 9) {
  const row = items.slice().sort((a, b) => a.x - b.x)
  const groups = []
  let prefix = 0
  for (const [i, item] of row.entries()) {
    const offset = item.x - prefix - item.width / 2
    groups.push({ offset, count: 1, from: i })
    while (groups.length > 1 && groups.at(-2).offset > groups.at(-1).offset) {
      const b = groups.pop(),
        a = groups.at(-1)
      a.offset = (a.count * a.offset + b.count * b.offset) / (a.count + b.count)
      a.count += b.count
    }
    prefix += item.width + gap
  }
  if (prefix - gap > right - left) return []
  let advance = 0
  const choices = []
  for (const { offset, count, from } of groups) {
    const start = Math.max(left, Math.min(right - prefix + gap, offset))
    for (let j = 0; j < count; j++) {
      const item = row[from + j]
      choices.push({ ...item, origin: Math.round(start + advance) })
      advance += item.width + gap
    }
  }
  return choices
}

// Minimum screen y along a projected path within the label's span.
// Away from its edges, add a ramp so a steep segment moves the label
// smoothly as the camera swings past it. Piecewise linear extrema occur
// only at vertices or horizontal crossings of the two span boundaries.
export function pathCeiling(points, left, right) {
  let low = Infinity
  for (const [i, [x, y]] of points.entries()) {
    low = Math.min(low, y + 2 * Math.max(0, left - x, x - right))
    if (!i) continue
    const [u, v] = points[i - 1]
    if (x === u) continue
    for (const edge of [left, right]) {
      const t = (edge - u) / (x - u)
      if (t > 0 && t < 1) low = Math.min(low, v + t * (y - v))
    }
  }
  return low
}

// Renderer-independent projections for one small group of coordinates. By
// drawing each stem from the same continuous row, the time sequence isn't
// confused with a vertical axis, even when two samples are a metre apart.
export function pinRow(m, indices, rise = 31, above = []) {
  m.layoutTags = (stage, w, h) => {
    const { camera, tags, exclusion, topEdge, bottomEdge } = stage
    const row = []
    for (const i of indices) {
      const { at, caption } = m.labels[i]
      const el = tags[i]
      if (el.textContent !== caption) el.textContent = caption
      const width = el.offsetWidth
      if (!width) continue
      const p = (
        at.isObject3D ? at.getWorldPosition(camera.position.clone()) : camera.position.clone().fromArray(at)
      ).project(camera)
      const x = w * (0.5 + 0.5 * p.x),
        y = h * (0.5 - 0.5 * p.y)
      m.labels[i].hidden = p.z > 1 || p.z < -1 || x < exclusion || x > w || y < 0 || y > h
      if (!m.labels[i].hidden) row.push({ x, y, i, width, height: el.offsetHeight })
    }
    if (!row.length) return
    const top = Math.ceil(Math.max(...row.map((o) => o.height)) + 13 + topEdge)
    const limit = Math.floor(h - bottomEdge - 19)
    const placed = lineUp(row, Math.ceil(exclusion + 11), Math.floor(w - 13))
    let baseline = Math.min(...row.map((o) => o.y)) - rise
    if (above.length) {
      const projected = above
        .map((point) => point.getWorldPosition(camera.position.clone()).project(camera))
        .filter((q) => Math.abs(q.z) <= 1)
        .map((q) => [w * (0.5 + 0.5 * q.x), h * (0.5 - 0.5 * q.y)])
      for (const { origin, width } of placed) {
        baseline = Math.min(baseline, pathCeiling(projected, origin - 9, origin + width + 9) - 14)
      }
    }
    const y0 = Math.round(Math.max(top, Math.min(limit, baseline)))
    for (const { x, y, i, width, origin } of placed) {
      const tag = m.labels[i],
        el = tags[i]
      tag.offset[0] = origin - x
      tag.offset[1] = y0 - y
      const dx = x - origin - width / 2
      const dy = y - y0
      const length = Math.max(0, Math.round(Math.hypot(dx, dy) - 5))
      const stem = dy > 1 ? length + 'px' : '0px'
      const angle = Math.atan2(-dx, dy).toFixed(3) + 'rad'
      if (!el.classList.contains('tethered')) el.classList.add('tethered')
      if (el.stem !== stem) {
        el.style.setProperty('--stem', stem)
        el.stem = stem
      }
      if (el.bearing !== angle) {
        el.style.setProperty('--bearing', angle)
        el.bearing = angle
      }
    }
  }
}
