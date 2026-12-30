import test from 'node:test'
import assert from 'node:assert/strict'
import { sections, captionRange, upcoming } from '../clip/sections.js'
import { hitTime, trackWindow } from '../clip/timeline-view.js'
import { wordingPlan } from '../clip/wording.js'
import { phraseMap, promptLines } from '../clip/timed-reader.js'
import { volumeSheets, volumeShots, narrationRows, wideLeaves } from '../clip/volume.js'
import { turnToFit, applyCamera, validCamera, pagePreset } from '../clip/motion.js'
import { pageLayout } from '../clip/model.js'
import { masterSpace } from '../clip/delivery.js'

test('The prompter can hold a phrase across cuts without changing cues or hiding script corrections', () => {
  const lines = ['可看到这张画，', '我倒想让他俩', '在海边再多待一会儿。', '还要等，', '好久。', '别动！', '飞了。']
  const cues = lines.map((s, i) => ({ text: s.replace(/[，。]$/u, ''), at: 48 * i, len: 48 }))
  const original = structuredClone(cues)
  const script = lines.join('\n')
  const groups = (parts = []) => phraseMap(cues, promptLines(cues, script), parts, 24)
  assert.deepEqual(groups(), [0, 0, 0, 3, 3, 5, 6])
  assert.deepEqual(groups([{ from: 48 }]), [0, 1, 1, 3, 3, 5, 6])
  assert.deepEqual(cues, original)
  cues[3].len = 36
  assert.equal(groups()[4], 4)
  cues[1].text = '我想'
  assert.deepEqual(promptLines(cues, script), lines.with(1, '我想'))
  assert.deepEqual(promptLines(cues, script + '\n加一句。'), cues.map((c) => c.text))
  const short = Array.from({ length: 6 }, (_, i) => ({ at: i * 24, len: 24 }))
  assert.deepEqual(phraseMap(short, ['一', '二', '三', '四', '五', '六'], [], 24), [0, 0, 0, 3, 3, 3])
  assert.deepEqual(phraseMap(short, ['a'.repeat(39), '二', '三\n四', '五', '“六？”', '七'], [], 24), [0, 1, 2, 3, 4, 5])
})

test('Inline wording links one matched cue, keeping blank lines, original punctuation policy and cue IDs', () => {
  const cues = [{ id: 18, text: '看这张', at: 42, len: 51 }, { id: 21, text: '哎，它敢', at: 95, len: 28 }]
  const old = structuredClone(cues)
  const source = ' 看这张，\r\n\r\n\t哎，它敢。  \r\n'
  const form = wordingPlan(cues, source, 1)
  assert.equal(form.original, '哎，它敢。')
  assert.equal(form.linked, true)
  assert.deepEqual(form.revise('嘿，它就敢。'), {
    text: '嘿，它就敢',
    script: ' 看这张，\r\n\r\n\t嘿，它就敢。  \r\n',
    changed: true
  })
  assert.equal(form.revise('哎，它敢。').changed, false)
  assert.equal(form.revise('嘿！').text, '嘿！')
  assert.equal(form.revise('嘿，它就敢。', false).script, source)
  assert.ok(form.revise('\n').error)
  assert.ok(form.revise('。').error)
  assert.ok(form.revise('我\n猜你。').error)
  assert.ok(form.revise('一'.repeat(1201)).error)
  const dual = wordingPlan(cues, '独立文稿\n没有对应', 1)
  assert.equal(dual.linked, false)
  assert.equal(dual.revise('改字幕').script, '独立文稿\n没有对应')
  assert.equal(dual.revise('只改\n字幕').text, '只改\n字幕')
  assert.equal(wordingPlan(cues, '', 0).linked, false)
  assert.equal(wordingPlan(cues, source + '\n其他', 0).linked, false)
  assert.ok(wordingPlan(cues, ' '.repeat(199990) + '看这张\n哎，它敢', 0).revise('字'.repeat(25)).error)
  assert.deepEqual(cues, old)
})

test('Chapter boundaries exclude the out-point and intersect clipped captions without mutating timing', () => {
  const p = {
    clips: [{ at: 0, len: 120 }],
    markers: [
      { at: 120, name: 'past' },
      { at: 83, name: 'B' },
      { at: 13, name: 'A' }
    ]
  }
  const before = structuredClone(p)
  assert.deepEqual(sections(p), [
    { from: 0, to: 13, name: '片头' },
    { from: 13, to: 83, name: 'A' },
    { from: 83, to: 120, name: 'B' }
  ])
  assert.deepEqual(p, before)
  const cues = [
    { at: 0, len: 7 },
    { at: 7, len: 30 },
    { at: 45, len: 38 },
    { at: 83, len: 13 }
  ]
  assert.deepEqual(captionRange(cues, 13, 64), [
    { at: 0, len: 24 },
    { at: 32, len: 19 }
  ])
  assert.deepEqual(captionRange(cues, 37, 83), [{ at: 8, len: 38 }])
  assert.deepEqual(
    [0, 7, 36, 37, 44, 45, 83, 95, 96].map((f) => upcoming(cues, f)),
    [0, 1, 1, 2, 2, 2, 3, 3, 4]
  )
  assert.deepEqual(promptLines([{ text: '回来' }, { text: '走吧' }], '回来，\n\n走吧。'), [
    '回来，',
    '走吧。'
  ])
  assert.deepEqual(promptLines([{ text: '改过' }], '旧行。'), ['改过'])
})
test('Time-aligned cursor picking includes a one-frame cut, respects gaps, and bounds virtualized strips', () => {
  const list = Array.from({ length: 4000 }, (_, i) => ({ at: i * 7, len: i % 2 ? 5 : 1 }))
  assert.equal(hitTime(list, -1), null)
  for (const c of list) {
    assert.equal(hitTime(list, c.at), c)
    assert.equal(hitTime(list, c.at + c.len - 1), c)
    assert.equal(hitTime(list, c.at + c.len), null)
  }
  const w = trackWindow(200000, 1200, 94000, 28000, list.length)
  assert(w.covers(94000, 1200))
  assert(!w.covers(96300, 1200))
  assert(w.intersects({ at: 13160, len: 10 }))
  assert(!w.intersects({ at: 999, len: 10 }))
  assert(list.filter((c) => w.intersects(c)).length <= 62)
})
test('Pair by reading direction, keep the cover, skip discontinuities and isolate rotated pages', () => {
  const ids = [1, 2, 3, 4, 5, 6, 7, 8, 11, 14, 13]
  const options = { paired: true, cover: true, rtl: true, turns: new Set([6]) }
  const shots = volumeSheets(ids, options)
  assert.deepEqual(
    shots.map((c) => [c.n, c.m || 0]),
    [
      [1, 0],
      [3, 2],
      [5, 4],
      [6, 0],
      [8, 7],
      [11, 0],
      [13, 14]
    ]
  )
  assert.equal(shots[3].turn, 90)
  assert.deepEqual(
    volumeSheets([1, 2], { ...options, rtl: false, cover: false }).map((c) => [c.n, c.m]),
    [[1, 2]]
  )
  const sizes = ids.map((n) => ({ n, width: n === 6 ? 1464 : 1220, height: 1920 }))
  assert.deepEqual(wideLeaves(sizes), [6])
  assert.deepEqual(wideLeaves(sizes.slice(0, 4)), [])
  assert.deepEqual(volumeShots({ n: 4 }, [], 0, 'each'), [{ n: 4, review: true }])
  assert.deepEqual(volumeShots({ n: 4 }, [], 0, 'whole'), [{ n: 4 }])
})
test('Narration grouping keeps a full spread and tall panels intact, and only combines within each side', () => {
  const a = [0, 0, 1, 0.4],
    b = [0.76, 0.42, 0.24, 0.22],
    c = [0.5, 0.42, 0.25, 0.22],
    d = [0.24, 0.42, 0.25, 0.22],
    e = [0, 0.42, 0.23, 0.55]
  const boxes = [a, b, c, d, e],
    before = structuredClone(boxes)
  const rows = narrationRows(boxes, 0.5)
  assert.equal(rows.length, 4)
  assert.deepEqual([rows[0], rows[2], rows[3]], [a, d, e])
  assert.equal(rows[1][0], 0.5)
  assert.equal(rows[1][2], 0.5)
  assert.deepEqual(boxes, before)
  assert.equal(volumeShots({ n: 4, m: 3 }, boxes, 0.5, 'each').length, 5)
})
test('Quarter turns preserve the unflattened normalized crop and relative movement, including vertical output', () => {
  for (const dims of [
    [1920, 1080],
    [1080, 1920],
    [1080, 1080]
  ]) {
    const c = { at: 0, len: 120, track: 'V1', crop: [0.1, 0, 0.8, 0.7] }
    applyCamera(c, 'gentle')
    const s = { width: 1300, height: 1800 }
    const before = structuredClone(c)
    turnToFit(c, 90, dims, s)
    assert(validCamera(c))
    assert.equal(c.angle, 90)
    const k = (Math.min(dims[0] / 1040, dims[1] / 1260) * c.scale) / 100
    assert(Math.abs(k - Math.min(dims[0] / 1260, dims[1] / 1040)) < 1e-6)
    assert(c.motion.every((k) => k.angle === 90))
    turnToFit(c, -90, dims, s)
    assert.equal(c.angle, 0)
    assert(Math.abs(c.motion[0].scale - before.motion[0].scale) < 1e-6)
  }
})
test('A motion preset keeps a corrected scan upright and pans to the visible left and right edges', () => {
  const dims = [1920, 1080],
    size = { width: 1210, height: 1880 }
  const c = { at: 0, len: 100, track: 'V1' }
  applyCamera(c, 'still')
  turnToFit(c, 90, dims, size)
  pagePreset(c, 'left', 0, dims, size)
  assert(c.fill && validCamera(c))
  for (const k of c.motion) {
    assert.equal(k.angle, 90)
    const [x, , width, height] = pageLayout(k, c.fill, ...dims, size.width, size.height)
    const edge = x + width / 2 + (k.f === 0 ? height : -height) / 2
    assert(Math.abs(edge - (k.f === 0 ? 1920 : 0)) < 1e-6)
  }
  turnToFit(c, 0, dims, size, false)
  assert(!c.fill)
  pagePreset(c, 'gentle', 0, dims, size)
  assert.equal(c.motion[0].angle, 90)
  assert.equal(c.motion[1].angle, 90)
  assert(Math.abs(c.motion[0].scale / c.motion[1].scale - 0.96) < 1e-6)
  for (let n = 0; n < 3; n++) turnToFit(c, 90, dims, size)
  assert.equal(c.motion[1].angle, 0)
  assert(Math.abs(c.motion[1].scale - 100) < 1e-6)
})
test('Lossless size warning includes moving frames late in the original sequence', () => {
  const moving = { at: 480, track: 'V1', len: 96, still: true, motion: [{}, {}] }
  const p = { fps: 24, clips: [moving] }
  const size = masterSpace(p, 48, 1920, 1080, false, 500)
  assert.equal(size, masterSpace({ ...p, clips: [{ ...moving, at: 0 }] }, 48, 1920, 1080, false))
  assert(size > masterSpace(p, 48, 1920, 1080, false) * 2)
})
