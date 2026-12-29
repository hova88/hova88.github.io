import test from 'node:test'
import assert from 'node:assert/strict'
import {
  gutterFile,
  gutterPieces,
  gutterSize,
  remapCrop,
  turnGutter,
  validGutter,
  findGutter
} from '../clip/gutter.js'
import { gutterPlan } from '../clip/gutter-ui.js'
import { parseProject, serialize } from '../clip/project.js'
import { applyCamera, turnToFit, validCamera, parsePages } from '../clip/motion.js'
import { flatJoin } from '../clip/spread.js'
import { pageMarkers, pageRanges, planVolume, separatorCandidate } from '../clip/volume.js'
import { paceRange, retimePages } from '../clip/pace.js'
import { textEntry } from '../clip/art.js'
import { mainCuts, length, end } from '../clip/model.js'
const near = (n, k) => assert.ok(Math.abs(n - k) < 1e-8, n + ' ≠ ' + k)
const boxEqual = (a, b) => a.forEach((v, i) => near(v, b[i]))
const size = { width: 1000, height: 600 }
const projectSize = [1920, 1080]
const g = { axis: 'x', from: 0.48, to: 0.51, shift: 0.025 }
const frame = (at, id = at + 1) => ({
  id,
  track: 'V1',
  still: true,
  asset: 0,
  page: 1,
  src: 0,
  at,
  len: 24,
  opacity: 100,
  enter: 0,
  leave: 0,
  scale: 100,
  x: 50,
  y: 50
})
const base = { fps: 24, width: 1920, height: 1080, muted: {}, solo: null }
const source = [{ book: 'mobi', pages: 6, file: { name: 'test.mobi', size: 30000 }, ...size, duration: 1 }]
test('A gutter is a non-destructive view, stable per source, shift and axis', () => {
  const file = source[0].file,
    copy = { ...file }
  assert.equal(gutterFile(file), file)
  const view = gutterFile(file, g)
  assert.equal(view.originalPage, file)
  assert.equal(view, gutterFile(file, { ...g }))
  assert.notEqual(view, gutterFile(file, { ...g, shift: -g.shift }))
  assert.notEqual(view, gutterFile(copy, g))
  assert.deepEqual(gutterSize(size, g), { width: 970, height: 585 })
  assert.deepEqual(gutterSize(size, { ...g, axis: 'y' }), { width: 975, height: 582 })
  for (const error of [
    { axis: 'z' },
    { from: 0.7 },
    { to: 0.9 },
    { shift: 0.15 },
    { shift: Infinity },
    { from: -1 },
    { to: null }
  ]) {
    assert.throws(() => gutterFile(file, { ...g, ...error }))
  }
  for (const axis of ['x', 'y'])
    for (const angle of [90, 180, 270, -90, -270, 360]) {
      const start = { ...g, axis },
        next = turnGutter(start, angle),
        again = turnGutter(next, -angle)
      assert.equal(next.shift, angle % 180 ? -g.shift : g.shift)
      assert.equal(again.axis, start.axis)
      for (const key of ['from', 'to', 'shift']) near(again[key], start[key])
    }
  assert(validGutter(turnGutter({ axis: 'y', from: 0.8, to: 0.9 }, 90)))
})
test('Crops crossing either side cover every destination pixel and restore landmarks', () => {
  for (const axis of ['x', 'y'])
    for (const sign of [-1, 1]) {
      const seam = { ...g, axis, shift: g.shift * sign }
      const flip = (b) => (axis === 'x' ? b : [b[1], b[0], b[3], b[2]])
      for (const b of [
        [0, 0, 1, 1],
        [0.1, 0.2, 0.38, 0.33],
        [0.51, 0.2, 0.21, 0.51],
        [0.25, 0.15, 0.54, 0.55],
        [0.69, 0.08, 0.31, 0.78]
      ]) {
        const original = flip(b)
        const crop = remapCrop(original, null, seam)
        boxEqual(remapCrop(crop, seam, null), original)
        for (const n of [1, 2, 3, 139, 999]) {
          const parts = gutterPieces(seam, crop, n, n)
          let cursor = 0
          for (const part of parts) {
            assert.equal(axis === 'x' ? part.x : part.y, cursor)
            cursor += axis === 'x' ? part.w : part.h
            const [x, y, w, h] = flip(part.box)
            assert(x >= 0 && y >= 0 && x + w <= 1.0000001 && y + h <= 1.0000001)
            assert(x >= g.to - 1e-8 || x + w <= g.from + 1e-8)
          }
          assert.equal(cursor, n)
        }
      }
    }
  assert.throws(() => remapCrop([0.485, 0, 0.01, 1], null, g))
})
test('Apply same-page changes atomically, retaining quarter-turn camera animation', () => {
  const c = frame(0)
  c.crop = [0.1, 0.12, 0.28, 0.7]
  applyCamera(c, 'in')
  turnToFit(c, 90, projectSize, size)
  const before = structuredClone(c)
  const bad = { ...frame(24), crop: [0.481, 0.2, 0.015, 0.06] }
  assert.throws(() => gutterPlan([c, bad], g, size, projectSize))
  assert.deepEqual(c, before)
  const [{ copy }] = gutterPlan([c], g, size, projectSize)
  assert.equal(copy.motion.length, 2)
  assert(validCamera(copy))
  assert.equal(gutterPlan([copy], g, size, projectSize).length, 0)
  const restored = gutterPlan([copy], undefined, size, projectSize)[0].copy
  boxEqual(restored.crop, c.crop)
  assert.equal(restored.gutter, undefined)
  restored.motion.forEach((pose, i) => {
    for (const prop of ['angle', 'scale', 'offsetX', 'offsetY', 'f']) near(pose[prop], c.motion[i][prop])
  })
})
const raster = (width, height, pixel) => {
  const data = new Uint8ClampedArray(width * height * 4)
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) data.set(pixel(x, y), 4 * (y * width + x))
  return { width, height, data }
}
const white = [255, 255, 255, 255],
  ink = [35, 35, 35, 255]
test('Only a narrow centre band with ink on both sides is suggested', () => {
  const pixels = (x) => (x >= 295 && x < 305 ? white : ink)
  const a = findGutter(raster(600, 80, pixels))
  const b = findGutter(
    raster(80, 600, (_, y) => pixels(y)),
    'y'
  )
  const partial = findGutter(
    raster(100, 80, (x) => pixels(x + 250)),
    'x',
    250,
    600
  )
  assert.deepEqual(a, { axis: 'x', from: 295 / 600, to: 305 / 600 })
  assert.deepEqual(b, { ...a, axis: 'y' })
  assert.deepEqual(a, partial)
  for (const fn of [
    () => white,
    () => ink,
    (x) => (x < 310 ? ink : white),
    (x) => (x > 22 && x < 29 ? white : ink),
    (x) => (x > 260 && x < 340 ? white : ink)
  ])
    assert.equal(findGutter(raster(600, 64, fn)), undefined)
})
test('Mixed art and flat colour stay visible, near-uniform covers are review candidates', () => {
  for (const col of [white, ink, [0, 0, 0, 0]])
    assert(separatorCandidate(raster(128, 96, (x) => (x > 3 ? col : white))))
  assert(!separatorCandidate(raster(128, 96, (x) => (x > 8 ? white : ink))))
  assert(!separatorCandidate(raster(128, 96, () => [36, 45, 194, 255])))
  assert(!separatorCandidate({ data: [] }))
})
test('Omitted runs and explicit starts break pairs and marker insertion respects existing chapters', () => {
  const opts = {
    omit: new Set([1, 4, 5, 12]),
    chapters: true,
    starts: new Set([9]),
    paired: true,
    rtl: true,
    cover: true,
    turns: new Set([6]),
    singles: new Set([11])
  }
  assert.equal(pageRanges([7, 4, 2, 5, 6, 2, 1, 9]), '1-2,4-7,9')
  const { pages, parts, sheets } = planVolume(parsePages('1-12', 12), opts)
  assert.equal(parts, 3)
  assert.deepEqual(pages, [2, 3, 6, 7, 8, 9, 10, 11])
  assert.deepEqual(
    sheets.map((s) => [s.n, s.m || 0, s.section, s.startPage]),
    [
      [3, 2, 1, 2],
      [6, 0, 2, 6],
      [8, 7, 2, 7],
      [10, 9, 3, 9],
      [11, 0, 3, 11]
    ]
  )
  const kept = [sheets[0], sheets[0], sheets[2], sheets[3], sheets[4]]
  const existing = [{ at: 48, name: 'keep' }]
  const markers = pageMarkers(
    existing,
    kept,
    kept.map((_, i) => frame(i * 24))
  )
  assert.deepEqual(
    markers.map((m) => m.at),
    [0, 48, 72]
  )
  assert.equal(markers[1].name, 'keep')
  assert.match(markers[2].name, /P9$/)
  assert.deepEqual(existing, [{ at: 48, name: 'keep' }])
  assert.throws(() => planVolume([1], { ...opts, starts: new Set() }))
  assert.throws(() => planVolume([1, 2, 3], opts))
})
function timed() {
  const cuts = [frame(0), frame(24), frame(48), frame(72)]
  applyCamera(cuts[1], 'gentle')
  const cc = cuts.map((c, i) => ({ ...textEntry(10 + i, 'CC', c.at + 2, 20, '细读图画', 4), anchor: c.id }))
  return {
    ...base,
    markers: [
      { at: 24, name: 'A' },
      { at: 72, name: 'B' }
    ],
    clips: cuts.concat(cc),
    script: '细读图画'
  }
}
test('Retiming maps shared boundaries once and keeps gallery, keyframes, and anchored text in sync', () => {
  const p = timed()
  Object.assign(p.clips[1], { enter: 0.25, fadeHead: 2, gutter: g })
  p.clips[2].spread = { ...flatJoin, asset: 0, page: 2 }
  p.clips.push({ ...textEntry(44, 'T1', 24, 24, '注释'), leave: 0.125 })
  const before = structuredClone(p)
  const range = paceRange(p, 2, 3)
  const result = retimePages(p, range, 73),
    cuts = mainCuts(result.project)
  assert.deepEqual(p, before)
  assert.equal(result.map(72), 97)
  assert.equal(result.delta, 25)
  assert.equal(length(result.project), 121)
  assert.equal(result.motion, 1)
  assert.equal(result.cc, 2)
  assert.deepEqual(result.affected, [['T1', 1]])
  assert.equal(result.project.clips[1].fadeHead, 3)
  assert.deepEqual(
    cuts.map((c) => c.at),
    [0, 24, 61, 97]
  )
  assert.equal(cuts[1].motion.at(-1).f, cuts[1].len - 1)
  assert.equal(end(cuts[2]), result.project.markers[1].at)
  assert.deepEqual(cuts[1].gutter, g)
  const raw = serialize(result.project, source)
  assert.equal(JSON.parse(raw).version, 'clip/6')
  assert.deepEqual(parseProject(raw).project, result.project)
  assert.throws(() => parseProject(raw.replace('clip/6', 'clip/5')))
  const both = JSON.parse(raw)
  both.project.clips[2].gutter = g
  assert.throws(() => parseProject(JSON.stringify(both)))
  assert.equal(JSON.parse(serialize(timed(), source)).version, 'clip/4')
})
test('Protect recordings, fixed captions, overlapping cuts, collapsed frames and markers', () => {
  for (const track of ['A4', 'A3', 'V2']) {
    const p = timed()
    const sound = { id: 100, track, at: 20, len: 32 }
    p.clips.push(sound)
    const range = paceRange(p, 2, 3)
    assert.throws(() => retimePages(p, range, 55), /同步/)
    sound.at = 72
    const plan = retimePages(p, range, 55)
    assert.deepEqual(plan.affected, [[track, 1]])
    assert.equal(plan.project.clips.at(-1).len, 32)
    assert.equal(plan.project.clips.at(-1).at, 79)
  }
  const p = timed(),
    range = paceRange(p, 2, 3)
  assert.throws(() => paceRange(p, 0, 2))
  assert.throws(() => retimePages(p, { from: 24, to: 69 }, 41))
  assert.throws(() => retimePages(p, range, 23))
  assert.throws(() => retimePages(p, range, 97))
  p.clips[6].fixed = true
  assert.throws(() => retimePages(p, range, 38), /固定/)
  delete p.clips[6].fixed
  p.clips[1].still = false
  assert.throws(() => retimePages(p, range, 38), /视频/)
  p.clips[1].still = true
  p.markers.push({ at: 25, name: 'c' }, { at: 26, name: 'd' })
  assert.throws(() => retimePages(p, range, 24), /标记/)
  p.markers = []
  Object.assign(p.clips[5], { len: 1, at: 25 })
  assert.throws(() => retimePages(p, range, 24), /一帧/)
})
