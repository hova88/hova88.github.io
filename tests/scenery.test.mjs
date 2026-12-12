import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Group } from '../assets/vendor/three.js'
import { junction } from '../vis/engine/street.js'
import { release } from '../vis/engine/geometry.js'

test('changing a control reuses the intersection without retaining old instance buffers or the previous weather phase', () => {
  const parent = new Group()
  const rain = { signals: true, weather: 1 }
  const one = junction(parent, rain)
  one.position.z = 9
  one.rain.position.y = -2
  const two = junction(parent, rain)
  const dry = junction(parent, { signals: true })
  assert.equal(one.parent, parent)
  assert.equal(two.parent, parent)
  assert.notEqual(one.rain, two.rain)
  assert.equal(two.position.z, 0)
  assert.equal(two.rain.position.y, 0)
  assert.equal(dry.rain, undefined)
  assert.equal(dry.userData.visibility.weather, 0)
  const meshes = (g) => {
    const list = []
    g.traverse((o) => {
      if (o.isMesh) list.push(o)
    })
    return list
  }
  const a = meshes(one),
    b = meshes(two)
  let count = 0,
    freed = 0
  assert.equal(a.length, b.length)
  for (const [i, o] of a.entries()) {
    assert.equal(o.geometry, b[i].geometry)
    assert.equal(o.material, b[i].material)
    for (const data of [o.material, o.geometry])
      data.addEventListener('dispose', () => assert.fail('shared resource disposed'))
    if (o.isInstancedMesh) {
      count++
      assert.notEqual(o.instanceMatrix, b[i].instanceMatrix)
      o.addEventListener('dispose', () => {
        freed++
      })
    }
  }
  assert.ok(count > 0)
  release(one)
  assert.equal(freed, count)
})
