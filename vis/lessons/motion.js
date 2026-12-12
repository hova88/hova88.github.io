// Each counterfactual is deterministic. Metres, seconds, radians, and ground-plane [x,z].
export const gap = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1])
export const path2 = (n, at) => Array.from({ length: n + 1 }, (_, i) => at(i / n, i))
export const path3 = (points, y = 0.07) => points.map(([x, z]) => [x, y, z])
export const rad = (deg) => (deg * Math.PI) / 180

export function travel(t, speed, decel = 0) {
  const moving = decel > 0 ? Math.min(t, speed / decel) : t
  return speed * moving - 0.5 * decel * moving ** 2
}
export const bicycle = (t, speed, brake = false) => [
  -8 + travel(t, speed, brake ? (speed * speed) / 8.6 : 0),
  -15
]
export const egoAt = (t, a = 0) => [0, -travel(t, 7.5, a)]
export function plan(speed, probability, weight) {
  const options = Array.from({ length: 21 }, (_, i) => {
    const a = i * 0.25
    let loss = 0,
      risk = 0
    for (let j = 1; j <= 6; j++) {
      const t = j * 0.5,
        pos = egoAt(t, a)
      const prox = (stop) => Math.exp(-(gap(pos, bicycle(t, speed, stop)) ** 2) / 8)
      risk += probability * prox(false) + (1 - probability) * prox(true)
      loss += gap(pos, egoAt(t))
    }
    return { a, loss: loss / 6, risk: risk / 6, total: (0.25 * loss + weight * risk) / 6 }
  })
  const best = options.reduce((p, q) => (p.total <= q.total ? p : q))
  return { ...best, options }
}
export const radius = 24
export const angle = Math.PI / 3
export function roadPoint(theta, offset = 0) {
  return [radius - (radius + offset) * Math.cos(theta), -(radius + offset) * Math.sin(theta)]
}
export const sagitta = (n) => radius * (1 - Math.cos(angle / (2 * n)))

export function branch(side, length) {
  if (!side || length <= 9) return [0, -length]
  const arcLength = 3 * Math.PI,
    theta = Math.min((length - 9) / 6, Math.PI / 2)
  return [side * (6 * (1 - Math.cos(theta)) + Math.max(0, length - 9 - arcLength)), -9 - 6 * Math.sin(theta)]
}
export const branchPath = (side, n = 16) => path2(n, (u) => branch(side, u * 25.6))
export const gaussian = (rand) =>
  Math.sqrt(-2 * Math.log(Math.max(rand(), 1e-7))) * Math.cos(2 * Math.PI * rand())

// Deterministic DDIM transition, eta=0. sigma means sqrt(1 - alpha_bar).
export function ddim(noisy, target, sigma, nextSigma) {
  if (sigma === 0) return target
  const eps = (noisy - Math.sqrt(1 - sigma ** 2) * target) / sigma
  return Math.sqrt(1 - nextSigma ** 2) * target + nextSigma * eps
}
export function proposals(n, sigma, random) {
  const tracks = []
  // Generate one complete set of branches before drawing the next.
  // Increasing n thus appends samples without re-rolling existing ones.
  for (let i = 0; i < n; i++)
    for (const side of [-1, 0, 1]) {
      const bias = gaussian(random) * 0.44
      const anchor = branchPath(side)
      const denoised = anchor.map(([x, z], j) => {
        const shift = bias * Math.sin((j * Math.PI) / 19)
        const angle = side * Math.min(Math.PI / 2, Math.max(0, j * 1.6 - 9) / 6)
        return [x + Math.cos(angle) * shift, z + Math.sin(angle) * shift]
      })
      const noisy = anchor.map((p, j) =>
        p.map((x) => (j ? x * Math.sqrt(1 - sigma ** 2) + sigma * 5 * gaussian(random) : 0))
      )
      const next = (a, s, t) => a.map((p, j) => p.map((x, k) => ddim(x, denoised[j][k], s, t)))
      const mid = next(noisy, sigma, sigma * 0.38)
      tracks.push({ side, i, anchor, noisy, mid, final: next(mid, sigma * 0.38, 0) })
    }
  return tracks.sort((a, b) => a.side - b.side)
}
export const barrier = [0.41, -21]
export const barrierSize = [2.94, 0.884]
export function rank(tracks, command, blocked = true) {
  return tracks
    .map((track) => {
      const p = track.final
      const clearance = Math.min(...p.map((pt) => gap(pt, barrier)))
      const bend = p
        .slice(2)
        .reduce(
          (s, [x, z], i) => s + Math.hypot(x - 2 * p[i + 1][0] + p[i][0], z - 2 * p[i + 1][1] + p[i][1]),
          0
        )
      const clearScore = 10 - 3 * (command !== track.side) - 0.08 * bend
      const workScore = clearScore - 4 * Math.exp(-(clearance ** 2) / 3)
      const score = blocked ? workScore : clearScore
      // Test the line continuously against the illustrated footprint.
      // Deliberately kept independent of the soft sampled scoring term.
      let contact = null
      if (blocked)
        for (let j = 1; j < p.length && !contact; j++)
          contact = sightLine(p[j - 1], p[j], barrier, barrierSize)
      return { ...track, clearance, score, clearScore, workScore, contact, bend }
    })
    .sort((a, b) => b.score - a.score)
}

export function integrate(curve, speed = 4, n = 64, dt = 0.1) {
  const path = [[0, 0]]
  let x = 0,
    z = 0,
    theta = 0
  for (let i = 0; i < n; i++) {
    const ds = speed * dt,
      dtheta = ds * curve
    x += ds * Math.sin(theta + dtheta / 2)
    z -= ds * Math.cos(theta + dtheta / 2)
    theta += dtheta
    path.push([x, z])
  }
  return { path, theta }
}
export function ade(groundTruth, candidate) {
  return candidate.slice(1).reduce((s, p, i) => s + gap(p, groundTruth[i + 1]), 0) / (candidate.length - 1)
}
// Segment versus axis-aligned truck footprint, slab intersection.
export function sightLine(start, end, center, dim) {
  let near = 0,
    far = 1
  for (let i = 0; i < 2; i++) {
    const dir = end[i] - start[i],
      low = center[i] - dim[i] / 2,
      high = center[i] + dim[i] / 2
    if (Math.abs(dir) < 1e-9) {
      if (start[i] < low || start[i] > high) return null
    } else {
      const a = (low - start[i]) / dir,
        b = (high - start[i]) / dir
      near = Math.max(near, Math.min(a, b))
      far = Math.min(far, Math.max(a, b))
      if (near > far) return null
    }
  }
  return start.map((x, i) => x + (end[i] - x) * near)
}
export function viewHits(angle) {
  return Array.from({ length: 8 }, (_, i) => Math.cos(rad(angle - i * 45)) >= Math.cos(rad(36)))
}
export function preference(weight) {
  return [22 - 0.18 * weight, 26 - 0.86 * weight]
}
export function conflict(t) {
  const d = 0.8 - Math.abs(t - 2)
  return d > 1e-10 ? d : 0
}
