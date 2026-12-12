import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Group } from '../assets/vendor/three.js'
import { showroom } from '../vis/engine/showroom.js'
import { sectioned, sections } from '../vis/engine/cutaway.js'
import { planeAt, componentAt } from '../vis/section.js'
import { vehicle } from '../vis/engine/vehicle.js'

test('every section on the slider is planar and has a single counterclockwise boundary', () => {
  const model = showroom()
  const body = model.vehicle.children[0]
  const outline = sections(body)
  const show = sectioned(model)
  const cap = model.vehicle.children.at(-1)
  const v = cap.geometry.getAttribute('position')
  assert.equal(planeAt(-10), -2.5)
  assert.equal(planeAt(120), 2.5)
  assert.equal(planeAt(50), 0)
  let crossings = 0
  for (let i = 0; i <= 400; i++) {
    const p = i / 4
    show(p)
    const z = planeAt(p)
    const points = outline(z)
    if (!points.length) {
      assert.equal(cap.visible, false)
      assert.ok(Math.abs(z) > 2.4)
      continue
    }
    crossings++
    assert.ok(cap.visible)
    assert.equal(cap.geometry.drawRange.count, points.length * 3)
    assert.ok(points.length + 2 <= v.count)
    assert.equal(new Set(points.map((p) => p.join('/'))).size, points.length)
    for (let j = 0; j < points.length; j++) {
      const [x, y] = points[j]
      const [a, b] = points[(j + 1) % points.length]
      const [u, w] = points[(j + 2) % points.length]
      assert.ok((a - x) * (w - y) - (b - y) * (u - x) > 0)
      assert.ok(Math.abs(x) <= 1.016 && y > 0 && y < 1.6)
      assert.deepEqual([v.getX(j + 1), v.getY(j + 1), v.getZ(j + 1)], [x, y, z].map(Math.fround))
    }
    assert.equal(v.getZ(0), Math.fround(z))
    assert.equal(v.getX(1), v.getX(points.length + 1))
    assert.equal(v.getY(1), v.getY(points.length + 1))
  }
  assert.ok(crossings > 380)
  model.cleanup()
})

test('transverse section preserves the photographed body, wheel pivots and independent uncut instances', () => {
  const photo = vehicle(new Group())
  const view = showroom()
  const other = showroom()
  const exterior = (m) => m.vehicle.children[0].children
  const count = (car) =>
    car.children[0].children.reduce((n, o) => n + (o.isMesh ? o.geometry.index.count : 0), 0)
  assert.equal(count(photo), count(view.vehicle))
  const look = sectioned(view)
  const [rig, cabin, cap] = view.vehicle.children.slice(-3)
  const wheels = exterior(view).filter((o) => o.name === 'wheel')
  assert.equal(wheels.length, 4)
  assert.deepEqual(
    wheels.map((o) => o.position.toArray()),
    photo.children[0].children.filter((o) => o.name === 'wheel').map((o) => o.position.toArray())
  )
  const panels = (m) => exterior(m).filter((o) => o.isMesh)
  const first = panels(view)[0]
  assert.equal(first.geometry, panels(other)[0].geometry)
  assert.notEqual(first.material, panels(other)[0].material)
  for (const [p, label, skin, drive, seats, edge] of [
    [0, '完整车身', true, false, false, false],
    [20, '前桥与转向机构', true, true, false, true],
    [40, '乘员舱与动力电池', true, true, true, true],
    [60, '乘员舱与动力电池', true, true, true, true],
    [82, '后桥与悬架', true, true, false, true],
    [100, '双电机底盘', false, true, false, false],
    [0, '完整车身', true, false, false, false]
  ]) {
    look(p)
    assert.equal(componentAt(p), label)
    assert.ok(panels(view).every((o) => o.visible === skin))
    assert.ok(wheels.every((o) => o.visible))
    assert.ok(panels(other).every((o) => o.visible))
    assert.deepEqual([rig.visible, cabin.visible, cap.visible], [drive, seats, edge])
  }
  view.cleanup()
  other.cleanup()
})
