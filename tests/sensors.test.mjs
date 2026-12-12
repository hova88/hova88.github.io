import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import {
  PROBE,
  boxMembership,
  planeIndex,
  pillars,
  pointFeatures,
  poolPFN,
  duplicates,
  project,
  liftLidar,
  lssPacket,
  liftAnchor,
  transform,
  beamSample,
  splat,
  decode,
  segmentation,
  fusion,
  anchorsAt,
  views,
  alignSE2,
  bilinear
} from '../vis/lessons/sensors.js'

const file = (f) => readFileSync(new URL('../vis/data/' + f, import.meta.url))
const read = (f) => JSON.parse(file(f + '.json'))
const hash = (f) => createHash('sha256').update(file(f)).digest('hex')
const rig = read('rig'),
  alignment = read('alignment'),
  boxes = read('nuscenes-boxes')
const artifacts = read('model-artifacts'),
  features = read('model-features'),
  manifest = read('manifest')
const packet = { rig, lss: lssPacket(features) }
const raw = file('lidar-frame.bin')
const points = Array.from({ length: raw.length / 20 }, (_, i) =>
  Array.from({ length: 5 }, (_, k) => raw.readFloatLE(i * 20 + 4 * k))
)
const near = (x, y, tolerance = 1e-6) => assert.ok(Math.abs(x - y) < tolerance, x + ' ≈ ' + y)
const probe = points[PROBE]

test('All six images, calibration, raw scan, LSS evidence and 69 labels share one pinned sample', () => {
  for (const [key, path] of Object.entries({
    model_artifacts: 'model-artifacts.json',
    model_features: 'model-features.json',
    rig: 'rig.json',
    alignment: 'alignment.json',
    lidar: 'lidar-frame.bin'
  }))
    assert.equal(hash(path), manifest[key + '_sha256'])
  for (const camera of rig.cameras) assert.equal(hash(camera.image.slice(6)), camera.image_sha256)
  for (const d of [alignment, features, artifacts]) assert.equal(d.sample_token, rig.sample_token)
  assert.equal(boxes.sampleToken, rig.sample_token)
  assert.equal(boxes.boxes.length, 69)
  assert.equal(points.length, 34688)
  assert.equal(PROBE, 6616)
  assert.deepEqual(probe.slice(3), [19, 24])
  const truck = boxes.boxes.find((b) => b.numLidarPoints === 495)
  const [x, y, z] = probe.map((p, i) => p - truck.center[i])
  const a = truck.yaw
  const local = [x * Math.cos(a) + y * Math.sin(a), -x * Math.sin(a) + y * Math.cos(a), z]
  local.forEach((v, i) => assert.ok(Math.abs(v) <= truck.dimensions[i] / 2))
})

test('PointPillars uses half-open limits, 9 inputs per point and channel-wise maxima', () => {
  const { cells, chosen } = pillars(points, 0.4)
  assert.deepEqual(chosen.index, [124, 161])
  assert.equal(cells.size, 4320)
  assert.equal(chosen.ids.length, 46)
  const { rows, avg } = pointFeatures(points, chosen)
  assert.ok(rows.every((row) => row.length === 9))
  for (let k = 4; k <= 6; k++)
    near(
      rows.reduce((s, row) => s + row[k], 0),
      0
    )
  near(Math.hypot(avg[0] - chosen.center[0], avg[1] - chosen.center[1]), 0.09, 0.001)
  assert.deepEqual(
    [0, 1, 2, 3].map((c) => poolPFN(points, chosen, c).winningID),
    [6590, 6645, 6583, 6711]
  )
  const edge = points.slice()
  edge.push([-54, -54, -5, 0], [54, 0, 0, 0], [0, 54, 0, 0], [1, 4, 3, 0])
  const more = pillars(edge, 0.4)
  assert.equal(more.cells.get('0,0').ids.at(-1), points.length)
  assert.equal([...more.cells.values()].flatMap((c) => c.ids).filter((i) => i >= points.length).length, 1)
  assert.ok(duplicates(10.201, 1.6) > 0.55 && duplicates(10.201, 1.6) < 0.8)
  assert.equal(duplicates(10, 11), 0)
})

test('Time-compensated LiDAR projections reproduce all six visible counts and invert the probe', () => {
  for (const [k, cam] of rig.cameras.entries()) {
    const visible = points.reduce((n, p) => n + Number(project(cam, p).visible), 0)
    assert.equal(visible, alignment.camera_projections[k].visible_points)
  }
  const cam = rig.cameras[1],
    pixel = project(cam, probe)
  near(pixel.u, 293.4909, 0.0001)
  near(pixel.v, 438.2861, 0.0001)
  near(pixel.d, 10.05786, 0.0001)
  const back = liftLidar(cam, pixel)
  back.forEach((v, i) => near(v, probe[i], 2e-6))
  const cell = planeIndex(probe, 0.6)
  assert.deepEqual(cell, planeIndex(liftLidar(cam, pixel, 2), 0.6))
  assert.notDeepEqual(cell, planeIndex(liftLidar(cam, pixel, 5), 0.6))
})

test('LSS inverts the network crop and all 18 calibration anchors, then selects a real depth peak', () => {
  for (const gold of alignment.geometry_gold) {
    const [i, r, c] = gold.index,
      k = rig.camera_order.indexOf(gold.camera)
    const q = beamSample(packet, c, r, k).depths[i]
    assert.equal(q.d, gold.depth)
    q.ego.forEach((v, j) => near(v, gold.ego[j], 1e-5))
  }
  const { peak, context, depths } = beamSample(packet, 5, 4, 1, 0)
  near(
    depths.reduce((s, p) => s + p.p, 0),
    1,
    0.001
  )
  assert.equal(peak.d, 12)
  near(peak.p, 0.23327637)
  near(peak.u, 379.8701, 0.0001)
  near(peak.v, 548.0519, 0.0001)
  near(context, -4.73046875)
  near(peak.feature, -1.103506565)
  assert.deepEqual(peak.cell, [127, 108])
})

test('The eight rays in the LSS shot reach one 50 cm cell at different heights, even after changing channel', () => {
  const camera = rig.cameras[1]
  const origin = transform(camera.cam2ego, [0, 0, 0])
  const first = splat(packet, 0, [127, 108]).get('127,108')
  const second = splat(packet, 3, [127, 108]).get('127,108')
  near(first.sum, -3.308852)
  near(second.sum, 0.502291097)
  assert.equal(second.items.length, 8)
  near(second.items[0].ego[2], 4.029798)
  near(second.items.at(-1).ego[2], -1.44009)
  const scale = 0.521
  for (const [row, q] of second.items.entries()) {
    assert.deepEqual([q.k, q.col, q.d, q.row], [1, 5, 12, row])
    assert.deepEqual(q.ego, first.items[row].ego)
    const onPrint = liftAnchor(camera, packet.lss.anchors, q.col, row, q.d * scale)
    for (const axis of [0, 1, 2])
      near(onPrint.ego[axis] - origin[axis], scale * (q.ego[axis] - origin[axis]), 1e-9)
    assert.deepEqual(
      q.ego.slice(0, 2).map((x) => Math.floor(2 * (x + 50))),
      [127, 108]
    )
  }
})

test('Strict geometric mask matches every exported contributor bin. PyTorch long() adds 330 boundary points', () => {
  const expected = decode(artifacts.geometry_contributors.counts)
  const counts = new Uint16Array(expected.length)
  let inside = 0,
    extra = 0
  for (let k = 0; k < 6; k++)
    for (let r = 0; r < 8; r++)
      for (let c = 0; c < 22; c++) {
        for (const q of beamSample(packet, c, r, k).depths) {
          const [x, y, z] = q.ego,
            [i, j] = q.cell
          if (x >= -50 && x < 50 && y >= -50 && y < 50 && z >= -10 && z < 10) {
            counts[40000 * k + 200 * i + j]++
            inside++
            assert.ok(q.valid)
          } else if (q.valid) extra++
        }
      }
  assert.equal(inside, 41832)
  assert.equal(extra, 330)
  assert.equal(expected.length, 240000)
  counts.forEach((value, i) => assert.equal(value, expected[i]))
  const cells = splat(packet)
  assert.equal(
    [...cells.values()].reduce((n, c) => n + c.items.length, 0),
    inside + extra
  )
  const bin = cells.get('127,108')
  assert.equal(bin.items.length, 8)
  near(bin.sum, -3.308852)
  // Reading another channel must neither move the geometry nor change the
  // first result. A cropped query uses the same contributors as a full splat.
  for (const ch of [7, 32, 63]) {
    const window = splat(packet, ch, [127, 108])
    const other = window.get('127,108')
    assert.ok(window.size < cells.size)
    assert.equal(other.items.length, bin.items.length)
    other.items.forEach(({ col, row, k, d, context, p, feature }, i) => {
      assert.equal(bin.items[i].p, p)
      const beam = beamSample(packet, col, row, k, ch)
      const q = beam.depths[d - 4]
      assert.equal(context, beam.context)
      assert.equal(p, q.p)
      assert.equal(feature, q.feature)
    })
    near(
      other.items.reduce((s, q) => s + q.feature, 0),
      other.sum
    )
    near(bin.sum, -3.308852)
  }
})

test('LSS segmentation reproduces diagnostics for all three thresholds and the missing front-camera variant', () => {
  for (const { threshold, tp, fp, fn, iou } of alignment.single_frame_diagnostics) {
    const result = segmentation(artifacts, 'all-cameras', threshold)
    assert.deepEqual([result.tp, result.fp, result.fn], [tp, fp, fn])
    near(result.iou, iou)
  }
  const missing = segmentation(artifacts, 'drop-cam-front')
  near(missing.iou, 75 / (75 + 21 + 327))
})

test('BEV fusion and attention use independent weighted sums, rigid motion and calibrated reference heights', () => {
  const { a, b, out } = fusion()
  near(a, 0.7 * 0.92 - 0.1 * (0.34 + 0.44 + 0.67 + 0.47))
  near(b, 0.48 * 0.81 + 0.1 * (0.12 + 0.39 + 0.28 + 0.09))
  near(out, Math.max(0, 1.2 * (a + b) - 0.1))
  near(fusion(true, false).out, Math.max(0, 1.2 * a - 0.1))
  near(fusion(false, false).out, 0)
  const refs = anchorsAt(91, 120)
  assert.equal(refs.length, 4)
  assert.equal(views(rig, refs).length, 6)
  assert.ok(views(rig, refs).some((v) => v.hit))
  const [x, y] = alignSE2([2, 0], 90, [0.8, -2.4])
  near(x, 0.8)
  near(y, -0.4)
  const { value, weights } = bilinear([0.15, 0.85, 0.55, 0.95], 0.28, 0.35)
  near(
    weights.reduce((s, w) => s + w),
    1
  )
  near(value, (0.15 * 0.72 + 0.85 * 0.28) * 0.65 + (0.55 * 0.72 + 0.95 * 0.28) * 0.35)
})
test('The displayed yaw-only box and the original nuScenes annotation keep separate counts', () => {
  const annotations = read('nuscenes-boxes')
  const truck = annotations.boxes.find((b) => b.token === '83d881a6b3d94ef3a3bc3b585cc514f8')
  const included = points.filter(boxMembership(truck))
  assert.equal(truck.numLidarPoints, 495)
  assert.equal(included.length, 479)
  assert.equal(included.filter(([x, y]) => Math.hypot(x, y) <= 8).length, 0)
  assert.equal(included.filter(([x, y]) => Math.hypot(x, y) <= 34).length, 479)
})
