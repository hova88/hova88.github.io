import test from 'node:test'
import assert from 'node:assert/strict'
import {
  normalize,
  parseSubtitles,
  readSidecar,
  clock,
  inRange,
  asSrt,
  sidecarMatches,
  cueIndex
} from '../clip/subtitles.js'
import { matroskaTracks } from '../clip/mkv-text.js'
import { alpha, bitRate, dimensions, textEntry } from '../clip/art.js'
import {
  limitClips,
  followShots,
  anchorCaption,
  divideCaptions,
  split,
  pack,
  trim,
  gain,
  validLanes
} from '../clip/model.js'
import { serialize, parseProject } from '../clip/project.js'
import { looks, setLook, hasGrade } from '../clip/color.js'

test('Chinese SRT, VTT cue settings, overlapping bilingual dialogue and ASS formatting', async () => {
  const vtt =
    'WEBVTT\n\n01:02.500 --> 01:05.000 align:start\n<c.name>海</c> &amp; 风\n\n01:03.500 --> 01:04.200\n<i>Wind</i>'
  assert.deepEqual(parseSubtitles(vtt), [
    { start: 62.5, end: 63.5, text: '海 & 风' },
    { start: 63.5, end: 64.2, text: '海 & 风\nWind' },
    { start: 64.2, end: 65, text: '海 & 风' }
  ])
  const ass = String.raw`[Events]
Format: Start, End, Text
Dialogue: 0:00:02.40,0:00:03.50,{\an8\i1}海风{\i0}\NHello, world
Dialogue: 0:00:04.40,0:00:05.50,{\p1}m 2 2 l 4 4{\p0}`
  assert.deepEqual(parseSubtitles(ass), [{ start: 2.4, end: 3.5, text: '海风\nHello, world' }])
  const utf16 = new File(
    [Buffer.from('\ufeff1\r\n00:00:00,000 --> 00:00:02,002\r\n第一场', 'utf16le')],
    'Test.zh.srt'
  )
  const sub = await readSidecar(utf16)
  assert.deepEqual(sub.cues, [{ start: 0, end: 2.002, text: '第一场' }])
  assert(sidecarMatches(utf16, { name: 'TEST.mkv' }))
  assert(
    !sidecarMatches(
      { name: '01.srt', webkitRelativePath: 'a/01.srt' },
      { name: '01.mkv', webkitRelativePath: 'b/01.mkv' }
    )
  )
  assert.throws(() => parseSubtitles('00:12:99,01 --> 00:22:33,04\nInvalid'))
  assert.equal(clock(59.9999, true), '00:01:00,000')
})
test('caption ranges snap once to a fractional frame grid, clip both ends and preserve gaps', () => {
  const fps = 24000 / 1001
  const frames = [
    [-2, 2],
    [2, 7],
    [15, 31],
    [40, 52]
  ]
  const cues = frames.map(([a, b], i) => ({ start: 2 + a / fps, end: 2 + b / fps, text: '第' + i + '句' }))
  const cut = inRange({ offset: -1000, cues }, 1, 30, fps, 9)
  assert.deepEqual(
    cut.map((c) => [c.at, c.len]),
    [
      [9, 2],
      [11, 5],
      [24, 15]
    ]
  )
  assert.equal(cueIndex(cues, cues[0].end), 1)
  assert.deepEqual(inRange({ cues: parseSubtitles(asSrt(cut, fps)) }, 0, 39, fps), cut)
  assert.deepEqual(
    normalize([
      { start: 0, end: 2, text: '海' },
      { start: 1, end: 3, text: '海' }
    ]),
    [{ start: 0, end: 3, text: '海' }]
  )
})
test('read Matroska text tracks without decoding a video payload', () => {
  const block = (id, ...payload) => {
    const bytes = Buffer.concat(payload.map((n) => (typeof n === 'number' ? Buffer.from([n]) : Buffer.from(n))))
    assert(bytes.length < 127)
    return Buffer.concat([Buffer.from(id, 'hex'), Buffer.from([128 + bytes.length]), bytes])
  }
  const tracks = block(
    '1654ae6b',
    block('ae', block('d7', 2), block('83', 17), block('86', 'S_TEXT/UTF8'), block('22b59c', 'zho'))
  )
  const group = block('a0', block('a1', 130, 255, 246, 0, '内封字幕'), block('9b', 3, 232))
  const mkv = block('18538067', tracks, block('1f43b675', block('e7', 3, 242), group))
  const [track] = matroskaTracks(mkv.length, (a, b) => mkv.subarray(a, b))
  assert.match(track.name, /zho/)
  assert.deepEqual(track.cues, [{ start: 1, end: 2, text: '内封字幕' }])
  assert.throws(() => matroskaTracks(mkv.length - 2, (a, b) => mkv.subarray(a, b)))
  const seek = (offset) => block('114d9b74', block('4dbb', block('53ab', 28, 83, 187, 107), block('53ac', offset)))
  const time = block('e7', 3, 242)
  const cluster = block('1f43b675', time, group)
  const position = seek(0).length + tracks.length
  const head = seek(position + cluster.length)
  const indexed = (relative) => {
    const entry = block('b7', block('f7', 2), block('f1', position), block('f0', relative))
    return block('18538067', head, tracks, cluster, block('1c53bb6b', block('bb', block('b3', 3, 232), entry)))
  }
  for (const [data, full, expected] of [
    [indexed(time.length), false, true],
    [indexed(time.length), true, false],
    [indexed(99), false, false]
  ]) {
    const [item] = matroskaTracks(
      data.length,
      (a, b) => data.subarray(a, b),
      () => {},
      full
    )
    assert.equal(item.indexed, expected)
    assert.deepEqual(item.cues, track.cues)
  }
})
function fixture() {
  const left = {
    track: 'V1',
    asset: 0,
    id: 1,
    src: 1,
    at: 0,
    len: 72,
    gain: 75,
    fadeIn: 0,
    fadeOut: 0,
    scale: 100,
    x: 50,
    y: 50,
    opacity: 100
  }
  const right = { ...left, id: 2, at: 72, len: 20 }
  const cc = textEntry(3, 'CC', 24, 36, '字幕')
  const p = { fps: 24, width: 3840, height: 2160, clips: [left, right, cc], muted: {}, levels: { A1: 50 } }
  anchorCaption(p, cc)
  return { left, right, cc, p }
}
test('captions move and split with their shot and disappear when it is removed', () => {
  const { left, right, p, cc } = fixture()
  const origin = structuredClone(p)
  pack([right, left])
  followShots(p, origin)
  assert.equal(cc.at, 44)
  const before = structuredClone(p)
  trim(left, 'left', 30, 24, 9)
  pack([right, left])
  followShots(p, before)
  assert.deepEqual([cc.at, cc.len], [20, 30])
  const piece = split(p, left, 30, 4)
  divideCaptions(p, left, piece, () => 5)
  assert.deepEqual(
    p.clips.filter((c) => c.track === 'CC').map((c) => [c.at, c.len, c.anchor]),
    [
      [20, 10, 1],
      [30, 20, 4]
    ]
  )
  const saved = structuredClone(p)
  p.clips = p.clips.filter((c) => c !== piece)
  followShots(p, saved)
  assert(!p.clips.some((c) => c.id === 5))
  assert(validLanes(p))
})
test('projects persist captions without file payloads, color, track levels and original references', () => {
  const { left, p } = fixture()
  const original = new File(['local data'], 'movie.mkv')
  assert.equal(gain(p, left, 12), 0.375)
  setLook(left, looks[1][1])
  assert(hasGrade(left))
  const source = JSON.parse(
    serialize(p, [{ original, duration: 8, offset: 9, width: p.width, height: p.height, audio: true }])
  )
  const parsed = () => parseProject(JSON.stringify(source))
  assert.deepEqual(parsed().project, p)
  assert(!JSON.stringify(source).includes('local data'))
  source.version = 'clip/1'
  assert.equal(parsed().assets[0].name, original.name)
  source.project.levels.A2 = 101
  assert.throws(parsed)
  source.project.levels.A2 = 1
  source.project.clips[0].sharpness = 200
  assert.throws(parsed)
  source.project.clips[0].sharpness = 10
  source.project.clips[2].anchor = 2
  assert.throws(parsed)
})
test('output dimensions, fade and bitrate honor orientation and source resolution', () => {
  const { p } = fixture()
  assert.deepEqual(dimensions(p), [3840, 2160])
  p.ratio = '9:16'
  assert.deepEqual(dimensions(p, 1080), [1080, 1920])
  p.ratio = '1:1'
  assert.deepEqual(dimensions(p, 1080), [1080, 1080])
  assert.deepEqual(dimensions({ width: 720, height: 480 }, 1080), [720, 480])
  assert(bitRate(1920, 1080, 'fine', 30) > bitRate(1920, 1080, 'compact', 30))
  const title = textEntry(12, 'T1', 10, 96, '片头')
  assert(alpha(title, 10, 24) < alpha(title, 30, 24))
  assert(alpha(title, 105, 24) < alpha(title, 50, 24))
})

test('optional end-of-video export caps a crossing audio or caption without changing the project', () => {
  const input = [
    { track: 'V1', at: 0, len: 10 },
    { track: 'A2', at: 0, len: 20 },
    { track: 'CC', at: 7, len: 4 },
    { track: 'T1', at: 10, len: 12 }
  ]
  assert.deepEqual(
    limitClips(input, 10).map((c) => c.len),
    [10, 10, 3]
  )
  assert.deepEqual(
    input.map((c) => c.len),
    [10, 20, 4, 12]
  )
})
