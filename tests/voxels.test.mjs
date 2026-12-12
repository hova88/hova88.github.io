import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Group } from '../assets/vendor/three.js'
import { lorry } from '../vis/engine/truck.js'
import { surfaceVoxels } from '../vis/lessons/surface-voxels.js'
import { occ3d } from '../vis/lessons/occupancy.js'

test('truck sampling preserves symmetry, opens the ground clearance at 20 cm and agrees with the lesson', () => {
  const truck = lorry(new Group(), [-2.54, 0, 0])
  const widths = [0.2, 0.4, 0.8]
  const counts = [
    [3332, 2152],
    [742, 548],
    [146, 126]
  ]
  for (const [option, width] of widths.entries()) {
    const { points, touched, triangles } = surfaceVoxels(truck, width)
    const keys = new Set(points.map((v) => v.join(',')))
    assert.equal(triangles, 65464)
    assert.equal(keys.size, points.length)
    assert.deepEqual([touched, points.length], counts[option])
    for (const [x, y, z] of points) {
      assert.ok(keys.has([-x, y, z].join(',')))
      assert.ok(y >= width / 2)
    }
    const nearGround = points.filter(([, y]) => y < width)
    assert.ok(nearGround.length > 0)
    if (width === 0.2) assert.ok(nearGround.every(([x]) => Math.abs(x) > 0.8))
    if (width === 0.8) assert.ok(nearGround.some(([x]) => Math.abs(x) < 0.6))
    const { trace, metrics } = occ3d(0, [option])
    assert.equal(trace.selected, option)
    assert.deepEqual(trace.rows[option].slice(2), counts[option])
    assert.equal(+metrics[0][1], points.length)
  }
})

test('voxel grid is attached to the lorry and ignores world placement, viewing scale and shadow planes', () => {
  const stage = new Group()
  const truck = lorry(stage)
  const expected = surfaceVoxels(truck, 0.4)
  for (const child of truck.children) if (child.material?.isShaderMaterial) child.visible = false
  stage.position.set(17.43, 0.23, 32.07)
  stage.rotation.set(0.41, 0.08, -0.2)
  truck.rotation.y = 1.12
  truck.scale.set(1.12, 1.1, 1.21)
  assert.deepEqual(surfaceVoxels(truck, 0.4), expected)
})
