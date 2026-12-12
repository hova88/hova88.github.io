import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Group, Vector3 } from '../assets/vendor/three.js'
import { vehicle, ghost } from '../vis/engine/vehicle.js'
import { detailSwitch } from '../vis/engine/detail.js'

test('motion reuses vertices, normals, transforms and material layers and restores the exact still rig', () => {
  const set = new Group()
  const rig = vehicle(set)
  vehicle(set, [1, 0, 0], 0x823219, 0.42, 'estate')
  vehicle(set, [3, 0, 5], undefined, 0.86, 'sport')
  ghost(set)
  rig.travel(2, 0.14)
  const change = detailSwitch(set)
  set.updateMatrixWorld()
  const initial = new Map()
  set.traverse((o) => {
    if (o.isMesh && o.userData.coach)
      initial.set(o, {
        geo: o.geometry,
        material: o.material,
        transform: o.matrixWorld.clone()
      })
  })
  assert.equal(change(false), false)
  assert.equal(change(true), true)
  assert.equal(change(true), false)
  set.updateMatrixWorld()
  const checked = new Set()
  let before = 0,
    after = 0
  for (const [o, { geo, material, transform }] of initial) {
    const low = o.geometry
    assert.ok(o.matrixWorld.equals(transform))
    assert.equal(o.material, material)
    assert.equal(geo.attributes.position, low.attributes.position)
    assert.equal(geo.attributes.normal, low.attributes.normal)
    assert.equal(low.index.count % 3, 0)
    assert.ok(low.index.count > 0)
    before += geo.index.count
    after += low.index.count
    if (checked.has(low)) continue
    checked.add(low)
    const attribute = low.attributes.position
    const v = new Vector3()
    let minHeight = Infinity
    for (const i of low.index.array) {
      if (i >= attribute.count) assert.fail('Out-of-range motion vertex')
      minHeight = Math.min(minHeight, v.fromBufferAttribute(attribute, i).y)
    }
    assert.ok(Number.isFinite(minHeight))
  }
  assert.ok(after < before * 0.36 && after > before * 0.2)
  assert.equal(change(false), true)
  for (const [o, { geo }] of initial) assert.equal(o.geometry, geo)
})
