import { test } from 'node:test'
import assert from 'node:assert/strict'
import { teslafsdv15 } from '../vis/lessons/frontier.js'

const scene = (i, x) => teslafsdv15(i, { [i]: x })
const near = (x, y) => assert.ok(Math.abs(x - y) < 1e-8, x + ' vs ' + y)

test('the two plotted windows coincide with the paths of both moving centres across a six-metre square', () => {
  const m = scene(7, 2.2)
  const own = m.root.getObjectByName('own-centre')
  const other = m.root.getObjectByName('other-centre')
  const before = m.root.children.slice()
  for (let tick = 5; tick <= 40; tick++) {
    const arrival = tick / 10
    m.adjust(arrival)
    assert.equal(m.trace.rows[1][2], arrival.toFixed(1))
    const duration = Math.max(0, 0.8 - Math.abs(arrival - 2))
    near(parseFloat(m.metrics[2][1]), duration)
    assert.equal(m.labels[0].caption.includes('错开'), duration < 0.00001)
    for (const [i, row] of m.trace.rows.entries()) {
      for (let j = 1; j <= 3; j++) {
        m.draw(Number(row[j]) / m.clock.duration)
        if (!i) near(own.position.z, -15 - 3 * (j - 2))
        else near(other.position.x, 3 * (j - 2))
      }
    }
    m.draw(m.clock.rest / m.clock.duration)
    near(own.position.z, -15)
    near(other.position.x, 7.5 * (2 - arrival))
    assert.ok(
      m.root.children.every((o, k) => o === before[k]),
      'the street and cars must not be recreated'
    )
  }
})

test('the height dial changes only the virtual eye, with pitch measured against its full ground baseline', () => {
  const m = scene(4, 6.5)
  const reference = structuredClone(m.secondary)
  const targets = m.root.children.slice()
  for (let height = 2; height <= 16; height += 0.5) {
    m.adjust(height)
    assert.equal(m.eye[1], height)
    const [x, y, z] = m.eye.map((x, i) => x - m.focus[i])
    const angle = (Math.asin(y / Math.hypot(x, y, z)) * 180) / Math.PI
    assert.equal(m.metrics[1][1], angle.toFixed(1) + '°')
    assert.deepEqual(m.secondary, reference)
    assert.ok(m.root.children.every((o, k) => o === targets[k]))
  }
})
