import { test } from 'node:test'
import assert from 'node:assert/strict'
import { PerspectiveCamera, Vector3 } from '../assets/vendor/three.js'
import { vad, windowOnBend, margin, components, shortfall } from '../vis/lessons/vector.js'
import { angle, roadPoint, radius, gap } from '../vis/lessons/motion.js'
import { sceneAt, atControl } from '../vis/timeline.js'
import { tracks } from '../vis/audio/timing.js'
import { series } from '../vis/series.js'
const close = (a, b, tolerance = 1e-9) => assert(Math.abs(a - b) < tolerance, a + ' != ' + b)

test('One metre loupe contains the road circle and a straight chord, with no independent vertical scale', () => {
  for (let n = 2; n <= 24; n++) {
    const { j, center, e, limit, arcLimit, rise, toRoad, bounds } = windowOnBend(n)
    const first = roadPoint((angle * j) / n)
    const last = roadPoint((angle * (j + 1)) / n)
    const chord = gap(first, last)
    close(Math.hypot(limit, e / 2), 0.5)
    close(Math.hypot(arcLimit, rise(arcLimit)), 0.5)
    close(gap(toRoad(0, -e / 2), toRoad(0, rise(0))), e)
    close(gap(center, toRoad(0, 0)), 0)
    for (let i = -50; i <= 50; i++) {
      const x = 0.01 * i
      const low = toRoad(x, -e / 2)
      const high = toRoad(x, rise(x))
      close(gap([radius, 0], high), radius)
      close(gap(first, low) + gap(last, low), chord)
      assert(gap(high, low) <= e + 1e-10)
      const [a, b] = bounds(x)
      assert(a <= b && Math.hypot(a, x) <= 0.50000001 && Math.hypot(b, x) <= 0.50000001)
    }
  }
  close(windowOnBend(6).e / windowOnBend(12).e, 4, 0.002)
})
test('The ramp visualises one hinge, and the centre-spacing rail the other', () => {
  for (let i = 0; i <= 180; i++) {
    const v = i / 100
    const { d, loss } = margin(v)
    close(d, 1.85 - v)
    close(loss, Math.max(0, v - 0.85))
  }
  assert.equal(margin(0.85).loss, 0)
  close(margin(1.1).loss, 0.25)
  close(margin(1.65).loss, 0.8)
  for (let k = 100; k <= 280; k++) close(shortfall(k / 20), Math.max(0, (160 - k) / 20))
  assert.equal(shortfall(8), 0)
  assert.equal(shortfall(6), 2)
})
test('The dial resolves the four metre vector into signed normal and tangential components', () => {
  for (let theta = -45; theta <= 45; theta++) {
    const { x, forward, dot, loss } = components(theta)
    close(Math.hypot(x, forward), 4)
    close(dot, Math.cos((theta * Math.PI) / 180))
    close(loss, (Math.abs(theta) * Math.PI) / 180)
    close(x, -components(-theta).x)
    close(forward, components(-theta).forward)
  }
  close(components(-30).x, -2)
  close(components(15).x, 1.03527618, 1e-7)
})
test('Narrated slider travel is monotone, seekable, bounded and lands on each recorded value', () => {
  const moving = []
  for (const ep of series)
    for (const [k, step] of ep.steps.entries()) {
      const c = step.control
      const track = tracks[ep.id]
      const entry = track[k]
      const sample = (t) => atControl(c, sceneAt(track, t), entry, t)
      if (!c.glide) {
        for (const [t, v] of entry.lines) assert.equal(sample(t), v)
        continue
      }
      moving.push(ep.id + '#' + (k + 1))
      for (let j = 1; j < entry.lines.length; j++) {
        const [start, end] = entry.lines[j],
          from = entry.lines[j - 1][1]
        const dir = Math.sign(end - from)
        const next = entry.lines[j + 1]?.[0] ?? entry.stop
        let last = from
        const seen = new Set()
        for (let i = 0; i < 100; i++) {
          const time = start + ((next - start) * i) / 100
          const value = sample(time)
          seen.add(value)
          assert(value >= c.min && value <= c.max)
          close((value - c.min) / c.step, Math.round((value - c.min) / c.step))
          assert((value - last) * dir >= 0)
          last = value
        }
        assert(seen.size > 4)
        assert.equal(sample(start), from)
        assert.equal(sample(next - 0.01), end)
      }
    }
  for (const link of ['vad#2', 'vad#3', 'vad#4', 'diffusiondrive#2']) assert(moving.includes(link))
})

test('The moving lens clears the edge of a phone and the speaker column on a desktop', () => {
  const m = vad(0, [2])
  // The two camera gates follow the optical centre and budgets in player.css.
  // Positions matter during the pullback as well as in the finished pose.
  const gates = [
    [1440, 900, 0.158, 0.036, 0.679, 0.794, 0.336],
    [360, 361, 0, -0.038, 1.04, 0.82, 0.028]
  ].map(([w, h, shift, lift, wb, hb, left]) => {
    const frame = Math.max(1 / hb, 1.42 / ((w / h) * wb))
    const angle = (360 / Math.PI) * Math.atan(Math.tan((17 * Math.PI) / 180) * frame)
    const camera = new PerspectiveCamera(angle, w / h, 0.035, 450)
    camera.setViewOffset(w, h, -w * shift, h * lift, w, h)
    return { camera, left }
  })
  let n = 2
  const p = new Vector3()
  for (let i = 24; i <= 100; i++) {
    const t = i / 100
    const { value } = sceneAt(tracks.vad, t * (tracks.vad[0].stop - 1e-6))
    if (n !== value) m.adjust((n = value))
    m.draw(t)
    const rim = m.root.getObjectByName('loupe-rim')
    const [eye, target] = m.view(t, t)
    rim.updateWorldMatrix(true, false)
    const positions = rim.geometry.getAttribute('position')
    for (const { camera, left } of gates) {
      camera.position.copy(eye)
      camera.lookAt(target)
      camera.updateMatrixWorld()
      for (let j = 0; j < positions.count; j++) {
        p.fromBufferAttribute(positions, j).applyMatrix4(rim.matrixWorld).project(camera)
        assert(p.x >= 2 * left - 1 && p.x < 0.97 && Math.abs(p.y) < 0.85 && Math.abs(p.z) < 1)
      }
    }
  }
})
