import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { Box3, Group, Vector3 } from '../assets/vendor/three.js'
import { series } from '../vis/series.js'
import { direct, exhibit } from '../vis/engine/stage.js'
import { vehicle } from '../vis/engine/vehicle.js'
import { cameras, captures } from '../vis/lessons/multicam.js'

function photo(path, w, h, dir = 'vis/art/') {
  const data = readFileSync(dir + path + '.webp')
  assert.equal(data.toString('ascii', 0, 4), 'RIFF')
  assert.equal(data.readUInt32LE(4) + 8, data.length)
  assert.equal(data.toString('ascii', 8, 12), 'WEBP')
  const kind = data.toString('ascii', 12, 16)
  const dimensions =
    kind === 'VP8X'
      ? [data.readUIntLE(24, 3) + 1, data.readUIntLE(27, 3) + 1]
      : kind === 'VP8L'
        ? [1 + (data.readUInt32LE(21) & 16383), 1 + ((data.readUInt32LE(21) >> 14) & 16383)]
        : [data.readUInt16LE(26) & 16383, data.readUInt16LE(28) & 16383]
  assert.deepEqual(dimensions, [w, h], path)
  return createHash('sha256').update(data).digest('hex')
}

test('catalogue and social previews use a dedicated shot for every chapter', () => {
  const html = readFileSync('vis/index.html', 'utf8')
  const exposures = series.map(({ id }) => {
    const page = readFileSync('vis/' + id + '/index.html', 'utf8')
    const path = '/vis/art/chapters/' + id + '.webp'
    assert.ok(html.includes('src="' + path + '"'))
    assert.ok(page.includes('property="og:image" content="https://hova88.github.io' + path + '"'))
    return photo('chapters/' + id, 1344, 800)
  })
  assert.equal(new Set(exposures).size, series.length)
  photo('portrait', 1188, 2048)
  photo('dawn', 2880, 1620)
})

test('two square projections cover the turn from the windscreen to the side window', () => {
  assert.notEqual(photo('driver/panel-0', 2323, 2323), photo('driver/panel-64', 2323, 2323))
})

test('all 3D chapter stills use the same projection frame', () => {
  for (const { id } of series) {
    const steps = JSON.parse(readFileSync('vis/frames/' + id + '.json'))
    for (const states of steps)
      for (const { file } of Object.values(states))
        photo(file.replace(/\.webp$/, ''), 1040, 671, 'vis/frames/')
  }
})

test('the four lenses and six section views have both tall and wide exposures', () => {
  const files = [
    'hero',
    ...[1, 2, 3].map((i) => 'studio/lens-' + i),
    ...[0, 20, 40, 60, 80, 100].map((i) => 'studio/section-' + i)
  ]
  const images = files.flatMap((file) => [
    photo(file, 2352, 1000, 'vis/frames/'),
    photo(file + '-tall', 912, 2320, 'vis/frames/')
  ])
  assert.equal(new Set(images).size, 20)
  assert.equal(readdirSync('vis/frames/studio').length, images.length - 2)
})

test('time samples include 8 virtual views, 3 forward exposures and the 22-frame input recipe', () => {
  const strip = Array.from({ length: 11 }, (_, i) => photo('sequence/' + (i + 1), 1024, 576))
  assert.equal(new Set(strip).size, 11)
  assert.deepEqual(
    cameras.map((c) => c.id),
    [1, 6, 0, 2, 3, 5]
  )
  for (const camera of cameras) {
    const samples = captures.filter((c) => c.camera === camera)
    const expected = [1, 6].includes(camera.id) ? [-2, -1, -0.5, -0.1, 0] : [-1, -0.1, 0]
    assert.deepEqual(
      samples.map((c) => c.t),
      expected
    )
  }
  assert.equal(captures.length, 22)
  assert.equal(new Set(captures.map((_, i) => photo('multicam/' + (i + 1), 640, 360))).size, 22)
})

test('camera direction tracks animated targets without mutating the resting view', () => {
  const scene = exhibit([0, 2, 2], [0, 0, 0])
  const target = new Vector3(1, 1, 1)
  direct(scene, [0], [0.5, [2, 4, 6], (t) => [t, 0, -2]], [1, [2, 6, 8], target])
  const view = (p) => scene.view(p, 0.125).map((v) => v.toArray())
  assert.deepEqual(view(0), [scene.eye, scene.focus])
  assert.deepEqual(view(0.25), [
    [1, 3, 4],
    [0.0625, 0, -1]
  ])
  assert.deepEqual(view(0.5), [
    [2, 4, 6],
    [0.125, 0, -2]
  ])
  assert.deepEqual(view(1), [
    [2, 6, 8],
    [1, 1, 1]
  ])
  scene.view(1, 0)[1].set(9, 9, 9)
  assert.deepEqual(target.toArray(), [1, 1, 1])
})

test('the photographed body is at road scale and every car has an independent wheel rig', () => {
  const parent = new Group(),
    silver = vehicle(parent),
    other = vehicle(parent, [0, 0, -8], 0x994833)
  const bounds = new Box3().setFromObject(silver.children[0])
  const { x: w, y: h, z: l } = bounds.getSize(new Vector3())
  assert.ok(w >= 1.85 && w < 2.4 && h > 1.2 && h < 1.8 && l > 4.4 && l < 5.2, JSON.stringify({ w, h, l }))
  assert.ok(Math.abs(bounds.min.y) < 0.012)
  const angle = (c) => c.children[0].children.find((o) => o.name === 'wheel' && o.position.z < 0).rotation.y
  other.travel(1, 1 / 8)
  assert.ok(Math.abs(angle(other)) > 0.1)
  assert.equal(angle(silver), 0)
})
