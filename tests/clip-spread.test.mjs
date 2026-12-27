import assert from 'node:assert/strict'
import test from 'node:test'
import {
  flatJoin,
  pairPages,
  spreadSize,
  intersections,
  spreadFile,
  insideEdges,
  topBand
} from '../clip/spread.js'
import { serialize, parseProject } from '../clip/project.js'

const a = { width: 1219, height: 1873 },
  b = { width: 1210, height: 1876 }
const join = { ...flatJoin, left: 10, right: 1 }
test('Pair selected pages in order, including reversals, revisits and a single tail', () => {
  const options = new Map([['2:1', join]])
  const pages = [1, 2, 4, 3, 1]
  assert.deepEqual(pairPages(pages, true, true, options), [
    { n: 2, m: 1, ...join },
    { n: 3, m: 4, ...flatJoin },
    { n: 1 }
  ])
  assert.deepEqual(
    pairPages(pages, false, true, options),
    pages.map((n) => ({ n }))
  )
  assert.throws(() => pairPages([5, 5], true, false, options))
  const file = { name: 'a.pdf' }
  const l = { file, page: 3 },
    r = { file, page: 4 }
  assert.equal(spreadFile(l, r, join), spreadFile(l, r, { ...join }))
  assert.notEqual(spreadFile(l, r, join), spreadFile(l, r, flatJoin))
  assert.notEqual(spreadFile(l, r, join), spreadFile(r, l, join))
})
test('Every cross-gutter crop tiles the output without a line of overlap or a missing column', () => {
  const size = spreadSize(a, b, join)
  assert.equal(size.width, 2418)
  assert.equal(size.height, 1876)
  for (const w of [5, 180, 605, 1920, 2011, 3840]) {
    const [l, r] = intersections(size, [0.22, 0.13, 0.56, 0.41], w, 144)
    assert.equal(l.x, 0)
    assert.equal(l.w, r.x)
    assert.equal(l.w + r.w, w)
    assert.equal(r.h, 144)
    assert.equal(l.h, 144)
    assert.equal(r.box[0], 1 / b.width)
    assert(Math.abs(l.box[0] + l.box[2] - 1209 / a.width) < 1e-8)
  }
  const right = intersections(size, [0.5, 0, 0.5, 1], 1209, 1876)
  assert.deepEqual(right, [{ index: 1, x: 0, y: 0, w: 1209, h: 1876, box: [1 / 1210, 0, 1 - 1 / 1210, 1] }])
})
test('Height match retains aspect ratio, shifts leave padding, invalid trims are rejected', () => {
  const size = spreadSize(
    { width: 200, height: 400 },
    { width: 180, height: 200 },
    { ...flatJoin, right: 10, shift: -8, match: true }
  )
  assert.equal(size.width, 540)
  assert.equal(size.height, 408)
  assert.deepEqual(
    intersections(size, [0, 0, 1, 1], 540, 408).map(({ x, y, w, h }) => [x, y, w, h]),
    [
      [0, 8, 200, 400],
      [200, 0, 340, 400]
    ]
  )
  for (const edit of [
    { left: -2 },
    { left: a.width },
    { right: b.width },
    { shift: 2000 },
    { shift: 1.5 },
    { match: 1 }
  ])
    assert.throws(() => spreadSize(a, b, { ...join, ...edit }))
})
test('Gutter detection leaves ink and solid blank paper alone and finds the first continuous white rule', () => {
  const target = (white) => {
    const width = 220,
      height = 260,
      data = new Uint8ClampedArray(4 * width * height)
    for (let i = 0; i < width * height; i++) {
      if (white(i % width, Math.floor(i / width))) data.fill(255, 4 * i, 4 * i + 3)
      data[i * 4 + 3] = 255
    }
    return { width, height, data }
  }
  const blank = target(() => true),
    art = target(() => false)
  assert.deepEqual(insideEdges(blank, art), [0, 0])
  assert.deepEqual(
    insideEdges(
      target((x) => x >= 211),
      target((x) => x < 4)
    ),
    [9, 4]
  )
  assert.equal(topBand(blank), undefined)
  assert.equal(topBand(art), undefined)
  assert.equal(topBand(target((x, y) => y === 40 || (x < 190 && y >= 50))), undefined)
  assert.deepEqual(topBand(target((x, y) => y < 3 || (y >= 120 && y < 134))), [0, 3 / 260, 1, 117 / 260])
})
test('Alternate asset indices, repeated spreads and a single page survive a project round trip', () => {
  const clip = {
    id: 1,
    track: 'V1',
    at: 0,
    len: 24,
    still: true,
    page: 1,
    asset: 7,
    src: 0,
    x: 50,
    y: 50,
    scale: 100,
    opacity: 100,
    enter: 0,
    leave: 0,
    spread: { asset: 3, page: 2, ...join },
    crop: [0, 0, 1, 0.46]
  }
  const project = {
    name: '讲解',
    clips: [clip, { ...clip, id: 2, at: 24 }],
    fps: 24,
    width: 1920,
    height: 1080,
    muted: {},
    solo: null
  }
  const assets = {
    3: { book: 'mobi', pages: 3, file: { name: '03.mobi', size: 333333 }, ...b, duration: 1 },
    7: { image: true, file: { name: '07.png', size: 50000 }, ...a, duration: 1 }
  }
  const raw = serialize(project, assets)
  const saved = parseProject(raw)
  assert.equal(JSON.parse(raw).version, 'clip/5')
  assert.deepEqual(
    saved.assets.map((a) => a.name),
    ['07.png', '03.mobi']
  )
  for (const c of saved.project.clips) {
    assert.equal(c.asset, 0)
    assert.deepEqual(c.spread, { asset: 1, page: 2, ...join })
    assert.deepEqual(c.crop, clip.crop)
  }
  assert.equal(clip.spread.asset, 3)
  for (const bad of [{ asset: 2 }, { page: 4 }, { asset: 0, page: 1 }, { shift: -40000 }]) {
    const json = JSON.parse(raw)
    Object.assign(json.project.clips[0].spread, bad)
    assert.throws(() => parseProject(JSON.stringify(json)))
  }
  assert.throws(() => parseProject(raw.replace('clip/5', 'clip/4')))
  const older = serialize({ ...project, clips: [{ ...clip, spread: undefined }] }, assets)
  assert.equal(JSON.parse(older).version, 'clip/4')
  assert.equal(parseProject(older).assets.length, 1)
})
