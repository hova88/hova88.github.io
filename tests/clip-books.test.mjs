import assert from 'node:assert/strict'
import test from 'node:test'
import { makeMobi } from './clip-book-fixtures.mjs'
import { palmText, pageRefs, textPages, huffDecoder, openMobi } from '../clip/mobi.js'
import { rasterSize, fullPage, paperSize, isBook, isImage } from '../clip/page-source.js'
import {
  applyCamera,
  writePose,
  poseAt,
  removeKey,
  validCamera,
  parsePages,
  pageLengths,
  maxZoom,
  zoomPose,
  panelGrid,
  panelBox
} from '../clip/motion.js'
import { end, split, trim, nextFree, gain, layout, pageLayout } from '../clip/model.js'
import { trimPlan, spacePlan } from '../clip/precision.js'
import { alpha, textEntry } from '../clip/art.js'
import { serialize, parseProject } from '../clip/project.js'
import { takePlan, markedLines, spokenLines, subtitleConflict } from '../clip/narration.js'
import { wavHeader } from '../clip/recording.js'
import { asSrt, parseSubtitles } from '../clip/subtitles.js'

const page = () => ({
  id: 1,
  track: 'V1',
  at: 0,
  len: 90,
  still: true,
  page: 2,
  asset: 0,
  src: 0,
  x: 50,
  y: 50,
  scale: 100,
  opacity: 100,
  enter: 0,
  leave: 0
})
const project = () => ({
  name: '短篇',
  clips: [page()],
  fps: 24,
  width: 3840,
  height: 2160,
  muted: {},
  solo: null
})
const assets = [
  {
    book: 'mobi',
    pages: 3,
    file: { name: '黑白卷 01.mobi', size: 13429200 },
    width: 2800,
    height: 4200,
    duration: 1
  }
]
test('Page selection supports revisits, reverse order and full-width punctuation, with a fixed expansion budget', () => {
  assert.deepEqual(parsePages('1，3 至 5、9-6, 2,1', 9), [1, 3, 4, 5, 9, 8, 7, 6, 2, 1])
  for (const s of ['', '0', '2,,3', '../4', '4..5', '1-6001', '3.5', '-2', '9000'])
    assert.throws(() => parsePages(s, 8000))
  assert(isBook({ name: '卷001.MOBI' }) && isBook({ name: 'P.AZW3' }) && isBook({ name: '漫画.Pdf' }))
  assert(isImage({ name: '1.JPEG' }))
  assert(!isBook({ name: 'chapter.pdf.txt' }))
})
test('PalmDOC literals, overlap copies, space compression, trailing records and bad back references', () => {
  const text = (b, f = 0) => Buffer.from(palmText(Uint8Array.from(b), 2, f)).toString()
  assert.equal(text([65, 66, 67, 0x80, 27, 0xc1]), 'ABCABCABC A')
  assert.equal(text([3, 195, 169, 49, 0x61]), 'é1a')
  assert.equal(text([97, 1, 2, 0x83], 2), 'a')
  assert.equal(text([97, 0], 1), 'a')
  for (const raw of [[7, 1], [128], [128, 1], [0x80, 33]]) assert.throws(() => text(raw))
})
test('HUFF/CDIC dictionaries handle nested phrases, reject cycles and damaged tables', async () => {
  const table = Buffer.alloc(16 + 1024 + 256)
  table.write('HUFF')
  table.writeUInt32BE(16, 8)
  table.writeUInt32BE(1040, 12)
  for (let i = 0; i < 256; i++) table.writeUInt32BE((255 << 8) | 136, 16 + 4 * i)
  const block = Buffer.alloc(36)
  block.write('CDIC')
  block.writeUInt32BE(16, 4)
  block.writeUInt32BE(2, 8)
  block.writeUInt32BE(1, 12)
  block.writeUInt16BE(4, 16)
  block.writeUInt16BE(8, 18)
  block.writeUInt16BE(0x8002, 20)
  block.write('ab', 22)
  block.writeUInt16BE(2, 24)
  block[26] = block[27] = 255
  const fn = huffDecoder([table, block])
  assert.equal(Buffer.from(fn(Buffer.from([254, 255]))).toString(), 'ababab')
  const book = await openMobi(
    new Blob([makeMobi({ markup: Buffer.from([254, 255]), compression: 17480, extra: [table, block] })])
  )
  assert.deepEqual(book.lines(1), ['ababab'])
  block[26] = 254
  assert.throws(() => huffDecoder([table, block])(Buffer.from([254])))
  assert.throws(() => huffDecoder([table, block.subarray(0, 24)]))
})
test('Read local MOBI illustrations in spine order without interpreting URLs or returning thumbnails', async () => {
  const images = [
    Buffer.from([255, 216, 255, 1, 2, 3]),
    Buffer.from([137, 80, 78, 71, 1, 2, 3]),
    Buffer.from('unrelated')
  ]
  const markup =
    '<img src="https://example.invalid/x"><img src="kindle:embed:0002?mime=image/png"><img recindex=00001>'
  assert.deepEqual(pageRefs(markup), [2, 1])
  const book = await openMobi(new Blob([makeMobi({ images, markup })]))
  assert.equal(book.pages, 2)
  assert.equal(book.image(1).type, 'image/png')
  assert.deepEqual(Buffer.from(await book.image(1).arrayBuffer()), images[1])
  assert.deepEqual(Buffer.from(await book.image(2).arrayBuffer()), images[0])
  const locked = makeMobi({ images, locked: true })
  await assert.rejects(openMobi(new Blob([locked])), /加密/)
  await assert.rejects(openMobi(new Blob([locked.subarray(0, 80)])), /目录无效/)
  await assert.rejects(openMobi(new Blob(['xx'])), /不是标准/)
})
test('Unillustrated MOBI text reflows into bounded CJK sheets with scripts removed', async () => {
  const markup =
    '<head><title>ignored</title></head><script>bad()</script><p>始 &amp; 終</p>' +
    '<p>一二三四五六七八九十</p>'.repeat(40)
  const book = await openMobi(new Blob([makeMobi({ markup })]))
  assert.equal(book.pages, 2)
  assert.equal(book.lines(1)[0], '始 & 終')
  assert.equal(book.lines(1).length, 21)
  assert.equal(book.image(1), undefined)
  assert.deepEqual(textPages('a'.repeat(41) + ' time flies')[0], ['a'.repeat(41), 'time flies'])
})
test('Export raster sizes are independent of poster size and never claim detail above a bitmap source', () => {
  const page = { width: 1200, height: 1800 }
  assert.deepEqual(paperSize('page', page), [1200, 1800])
  assert.deepEqual(paperSize('page', { ...page, vector: true }), [2560, 3840])
  assert.deepEqual(rasterSize(page, fullPage, { width: 3840, height: 2160 }), [1200, 1800])
  assert.deepEqual(
    rasterSize(page, [0.2, 0.2, 0.5, 0.3], { width: 3840, height: 2160, zoom: 12 }),
    [600, 540]
  )
  assert.deepEqual(
    rasterSize({ ...page, vector: true }, [0.2, 0.2, 0.4, 0.15], { width: 3840, height: 2160 }),
    [3840, 2160]
  )
  const [w, h] = rasterSize({ ...page, vector: true }, fullPage, {
    width: 3840,
    height: 2160,
    fill: true,
    zoom: 12
  })
  assert(w * h <= 40010000 && w > 3000 && h < 12000)
  assert.deepEqual(layout({ scale: 100, x: 50, y: 50 }, 3840, 2160, 1440, 2160), [1200, 0, 1440, 2160])
})
test('Manual positions, rotation, linear interpolation, hold and removing keyframes', () => {
  const c = page()
  writePose(c, 0, { angle: 30 })
  assert.equal(c.angle, 30)
  assert(!c.motion)
  writePose(c, 0, { scale: 90 }, true)
  writePose(c, 60, { scale: 175, x: 85, angle: -20 })
  assert.equal(maxZoom(c), 1.75)
  assert.equal(poseAt(c, 30).angle, 5)
  c.ease = 'hold'
  assert.equal(poseAt(c, 59).angle, 30)
  c.ease = 'linear'
  assert.equal(poseAt(c, 12).angle, 20)
  removeKey(c, 60)
  removeKey(c, 0)
  assert(!c.motion)
  assert.equal(c.scale, 90)
})
test('A split retains each original camera sample, even inside hold or smooth interpolation', () => {
  for (const ease of ['smooth', 'linear', 'hold'])
    for (const frame of [1, 6, 23, 30, 63, 89]) {
      const p = project(),
        c = p.clips[0]
      applyCamera(c, 'in')
      c.ease = ease
      writePose(c, 30, { x: 3, y: 0, scale: 207, angle: 87 })
      const before = structuredClone(c)
      const second = split(p, c, frame, 2)
      assert.equal(second.src, 0)
      for (let i = 0; i < 90; i++) assert.deepEqual(poseAt(i < frame ? c : second, i), poseAt(before, i))
      assert.equal(parseProject(serialize(p, assets)).project.clips.length, 2)
    }
})
test('Trimming stretches motion, and inserting an explicit gap keeps the rest of the trajectory', () => {
  const p = project(),
    c = p.clips[0]
  applyCamera(c, 'down')
  const edit = trimPlan(p, c.id, 'right', 44, 1)
  assert.deepEqual(
    edit.clip.motion.map((k) => k.f),
    [0, 133]
  )
  assert.deepEqual(
    c.motion.map((k) => k.f),
    [0, 89]
  )
  assert.equal(poseAt(edit.clip, 133).y, 100)
  const plan = spacePlan(p, 45, 24, ['V1'])
  assert(!plan.error)
  const right = plan.clips.find((c) => c.at === 69)
  assert.deepEqual(poseAt(right, 69), poseAt(c, 45))
  trim(c, 'right', -89, p.fps, 1)
  assert(validCamera(c))
})
test('One hour of spoken cues has no accumulated rounding error even at fractional frame rates', () => {
  for (const fps of [24, 25, 30000 / 1001, 60000 / 1001]) {
    const samples = 3600 * 48000 + 307
    const frames = Math.ceil((samples / 48000) * fps)
    const marks = Array.from({ length: 410 }, (_, i) => i * 8.72)
    const cues = markedLines(marks.map(String), marks, frames, fps, 17)
    assert.equal(end(cues.at(-1)), frames + 17)
    for (let i = 1; i < cues.length; i++) assert.equal(cues[i].at, end(cues[i - 1]))
    const even = pageLengths(1513, 24, frames)
    assert.equal(
      even.reduce((n, len) => n + len, 0),
      frames
    )
    assert(Math.max(...even) - Math.min(...even) <= 1)
    assert.deepEqual(
      pageLengths(
        cues.length,
        1,
        frames,
        cues.map((c) => c.at - 17)
      ),
      cues.map((c) => c.len)
    )
    assert.throws(() => pageLengths(5, 1, 4))
    assert.throws(() => pageLengths(6, 1, 120, [0, 10]))
    assert.throws(() => pageLengths(2, 1, 120, [0, 120]))
  }
})
test('Recording plan protects A4, neighbouring CC and existing lanes, holds the last still only on request', () => {
  const p = project()
  const before = structuredClone(p)
  const spec = takePlan(p, 3.02, 22)
  assert.equal(spec.frames, 73)
  assert.equal(spec.canExtend, true)
  assert.equal(spec.extend, 0)
  assert.equal(takePlan(p, 3.02, 22, true).extend, 5)
  assert.deepEqual(p, before)
  assert(takePlan({ ...p, clips: [] }, 0.22, 0).create)
  p.clips.push({ id: 7, track: 'A4', at: 18, len: 8 })
  assert(takePlan(p, 0.9, 6).error)
  assert.equal(nextFree(p, 'A4', 6, 22), 26)
  assert.equal(takePlan(p, 1, 26).pos, 26)
  assert(takePlan(p, 0, 26).error)
  const lines = spokenLines('一\r\n\n二\n 第三句 \n')
  assert.deepEqual(lines, ['一', '二', '第三句'])
  const cues = markedLines(lines, [0, 0.25, 0.5], 21, p.fps)
  assert.deepEqual(
    cues.map((c) => c.len),
    [6, 6, 9]
  )
  assert.equal(subtitleConflict(p, cues, 1), '')
  p.clips.push(textEntry(2, 'CC', 20, 12, '保留的字幕'))
  assert.match(subtitleConflict(p, cues, 1), /重叠/)
  assert.equal(subtitleConflict(p, cues.slice(0, 2), 1), '')
  assert.deepEqual(
    parseSubtitles(asSrt(cues, p.fps)).map((c) => c.end),
    [0.25, 0.5, 0.875]
  )
})
test('Mono RIFF metadata uses complete 16-bit sample counts and correct stream duration', () => {
  const n = 48000 * 3600 + 123
  const header = Buffer.from(wavHeader(n, 48000))
  assert.equal(header.length, 44)
  assert.equal(header.toString('ascii', 0, 4), 'RIFF')
  assert.equal(header.readUInt32LE(4), 36 + 2 * n)
  assert.equal(header.toString('ascii', 8, 16), 'WAVEfmt ')
  assert.equal(header.readUInt16LE(20), 1)
  assert.equal(header.readUInt16LE(22), 1)
  assert.equal(header.readUInt32LE(24), 48000)
  assert.equal(header.readUInt32LE(28), 96000)
  assert.equal(header.readUInt16LE(34), 16)
  assert.equal(header.readUInt32LE(40), n * 2)
})
test('Clip 4 stores one original for all layers and preserves voice, fades, script, grades, crops and keyframes', () => {
  const p = project(),
    c = p.clips[0]
  applyCamera(c, 'in')
  Object.assign(c, { crop: [0.12, 0.2, 0.44, 0.35], angle: 90, flipX: true, contrast: 50 })
  const voice = {
    id: 4,
    track: 'A4',
    asset: 1,
    at: 2,
    len: 72,
    src: 0.4,
    gain: 78,
    opacity: 100,
    x: 50,
    y: 50,
    scale: 100,
    fadeIn: 0.3,
    fadeOut: 0.2
  }
  p.clips.push({ ...c, id: 2, track: 'V2' }, { ...c, id: 3, track: 'G1' }, voice, {
    ...textEntry(5, 'CC', 0, 66, '第一句'),
    fixed: true
  })
  p.script = '第一句\n尾声'
  p.levels = { A4: 80 }
  const refs = assets.concat({
    file: { size: 480044, name: 'VO-20261227-102030-abcd0123.wav' },
    duration: 5,
    audio: true,
    music: true,
    take: true
  })
  const raw = serialize(p, refs)
  const result = parseProject(raw)
  assert.equal(JSON.parse(raw).version, 'clip/4')
  assert.equal(result.assets.length, 2)
  assert.deepEqual(result.project, p)
  assert.equal(gain(p, voice, 20), 0.8 * 0.78)
  assert.equal(alpha(c, 0, 24), 1)
  assert.equal(gain({ ...p, muted: { A4: true } }, voice, 20), 0)
  assert.equal(gain({ ...p, solo: 'A2' }, voice, 20), 0)
  assert.equal(
    parseProject(serialize({ ...project(), clips: [], script: '只有讲稿' }, [])).project.script,
    '只有讲稿'
  )
  for (const patch of [
    { page: 0 },
    { page: 4 },
    { page: 1.2 },
    { src: 2 },
    { motion: [{ f: 0 }] },
    { flipY: 4 },
    { scale: 1201 },
    { crop: [0.1, 0.2, 0.901, 0.2] },
    { crop: [0, 0, 0, 0.8] },
    { angle: -181 },
    { track: 'A1' },
    { motion: [c.motion[0], c.motion[0]] }
  ]) {
    const broken = JSON.parse(raw)
    Object.assign(broken.project.clips[0], patch)
    assert.throws(() => parseProject(JSON.stringify(broken)))
  }
  for (const version of ['clip/1', 'clip/2', 'clip/3'])
    assert.throws(() => parseProject(raw.replace('clip/4', version)))
})
test('Free positioning works at exact fit and wheel zoom keeps the pointer stationary', () => {
  const c = page()
  c.offsetX = 8
  c.offsetY = -10
  const first = pageLayout(c, false, 1000, 500, 2000, 1000)
  assert.deepEqual(first, [80, -50, 1000, 500])
  const zoomed = { ...c, ...zoomPose(c, 200, 40, 25) }
  const last = pageLayout(zoomed, false, 1000, 500, 2000, 1000)
  assert.equal((400 - first[0]) / first[2], (400 - last[0]) / last[2])
  assert.equal((125 - first[1]) / first[3], (125 - last[1]) / last[3])
  writePose(c, 0, {}, true)
  writePose(c, 20, zoomed)
  const middle = poseAt(c, 10)
  assert.equal(middle.offsetX, 17)
  assert.equal(middle.offsetY, -2.5)
})

test('Microphone rate conversion is continuous across arbitrary input blocks and resets on pause', async () => {
  const { rateConverter } = await import('../clip/voice-track.js')
  for (const rate of [16000, 32000, 44100, 48000, 88200, 96000]) {
    const make = () => rateConverter(rate, 48000)
    const n = rate + 107
    const raw = Float32Array.from({ length: n }, (_, i) => 0.7 * Math.sin((2 * Math.PI * 677 * i) / rate))
    const whole = make()(raw, true)
    assert.equal(whole.length, Math.round((n * 48000) / rate))
    const conv = make()
    const part = new Float32Array(whole.length)
    let offset = 0
    for (let i = 0; i < n; i += 173) {
      const out = conv(raw.subarray(i, i + 173), false)
      part.set(out, offset)
      offset += out.length
    }
    part.set(conv(new Float32Array(), true), offset)
    assert.deepEqual(part, whole)
    assert.deepEqual(conv(raw, true), whole)
    let squared = 0
    for (let i = 80; i < whole.length - 80; i++)
      squared += (whole[i] - 0.7 * Math.sin((2 * Math.PI * 677 * i) / 48000)) ** 2
    assert(Math.sqrt(squared / whole.length) < 0.001)
  }
})

test('A device timestamp gap stays silent at the correct sample and pauses never add silence', async (t) => {
  const { trackCapture } = await import('../clip/voice-track.js')
  const data = Object.getOwnPropertyDescriptor(globalThis, 'AudioData')
  const processor = Object.getOwnPropertyDescriptor(globalThis, 'MediaStreamTrackProcessor')
  let now = 0,
    push
  t.mock.method(performance, 'now', () => now)
  class Frames {
    get readable() {
      return {
        getReader: () => ({
          read: () =>
            new Promise((done) => {
              push = done
            }),
          cancel: async () => push({ done: true })
        })
      }
    }
  }
  const events = []
  let source
  try {
    globalThis.MediaStreamTrackProcessor = Frames
    globalThis.AudioData = class {}
    source = trackCapture(
      {},
      48000,
      (msg) => events.push(msg),
      (reason) => events.push(reason)
    )
    async function deliver(millis) {
      now = millis + 10
      push({
        done: false,
        value: {
          numberOfChannels: 1,
          sampleRate: 48000,
          numberOfFrames: 480,
          timestamp: millis * 1000,
          copyTo: (buffer) => buffer.fill(0.5),
          close() {}
        }
      })
      await Promise.resolve()
    }
    source.post('start')
    await deliver(0)
    await deliver(30)
    source.post('mark')
    source.post('pause')
    await deliver(40)
    now = 100
    source.post('start')
    await deliver(100)
    source.post('stop')
    await deliver(110)
    assert.deepEqual(
      events.map((item) => item.state || item.pcm.length),
      [480, 960, 480, 'mark', 'pause', 480, 'stop']
    )
    assert.equal(events[1].gap, 0.02)
    assert(events[1].pcm.every((x) => x === 0))
    assert(events[0].pcm.every((x) => x === 16384))
  } finally {
    source?.close()
    if (data) Object.defineProperty(globalThis, 'AudioData', data)
    else delete globalThis.AudioData
    if (processor) Object.defineProperty(globalThis, 'MediaStreamTrackProcessor', processor)
    else delete globalThis.MediaStreamTrackProcessor
  }
})

test('Panels retain reading order, reverse drags and clamped moves without mutating their source', () => {
  assert.deepEqual(panelGrid('2x1-r'), [
    [0.5, 0, 0.5, 1],
    [0, 0, 0.5, 1]
  ])
  assert.deepEqual(
    panelGrid('1x4').map((c) => c[1]),
    [0, 0.25, 0.5, 0.75]
  )
  assert.throws(() => panelGrid('4x999999'))
  const pageBox = panelBox([1, 1], [0.5, 0.25])
  assert.deepEqual(pageBox, [0.5, 0.25, 0.5, 0.75])
  assert.deepEqual(panelBox([1, 1], [0, 0], pageBox), [0, 0, 0.5, 0.75])
  assert.deepEqual(pageBox, [0.5, 0.25, 0.5, 0.75])
  for (const mode of ['2x1-r', '2x1', '1x2', '1x4', '2x2', '2x2-r']) {
    const boxes = panelGrid(mode)
    assert.equal(
      boxes.reduce((total, [, , w, h]) => total + w * h, 0),
      1
    )
    assert(boxes.every((crop) => validCamera({ ...page(), crop })))
    const round = project()
    round.clips = boxes.map((crop, i) => ({ ...page(), id: i + 1, crop, at: i * 90 }))
    const after = parseProject(serialize(round, assets)).project
    assert.deepEqual(
      after.clips.map((c) => c.crop),
      boxes
    )
  }
})

test('Dropped chapters handle all directory batches and relink same-size, same-name pages to the intended volume', async () => {
  const { collection, referenceIndex, droppedDirectory, albums } = await import('../clip/folders.js')
  const dir = (name, ...batches) => ({
    name,
    isDirectory: true,
    createReader: () => ({ readEntries: (ok) => ok(batches.shift() || []) })
  })
  const scan = (name, id) => ({ name, isFile: true, file: (cb) => cb({ name, size: 128, id }) })
  const root = dir(
    '漫画',
    [dir('第 1 卷', [scan('1.png', 1)], [scan('2.png', 2)])],
    [dir('第 2 卷', [scan('1.png', 3)])]
  )
  const files = await droppedDirectory({ items: [{ webkitGetAsEntry: () => root }] })
  assert.equal(files.length, 3)
  assert.equal(albums(files).length, 2)
  const refs = files.map((f) => ({ name: f.name, size: f.size, folder: collection(f) }))
  const byFile = referenceIndex(refs)
  byFile.add(files.filter((f) => f.id !== 1))
  assert(!byFile.find({ name: '1.png', size: 128, folder: '第 1 卷' }))
  byFile.add(files)
  assert.equal(byFile.find({ name: '1.png', size: 128, folder: '第 2 卷' }).id, 3)
  assert.equal(byFile.find({ name: '1.png', size: 128, folder: '第 1 卷' }).id, 1)
  assert.equal(byFile.find({ name: '2.png', size: 128 }).id, 2)
  assert(!byFile.find({ name: '1.png', size: 128 }))
  assert(!byFile.find({ name: '1.png', size: 120, folder: '第 1 卷' }))
  const source = {
    ...assets[0],
    file: files.find((f) => f.id === 1),
    book: undefined,
    pages: undefined,
    image: true
  }
  const saved = serialize({ ...project(), clips: [{ ...page(), page: 1 }] }, [source])
  assert(!saved.includes('漫画'))
  assert.equal(parseProject(saved).assets[0].folder, '第 1 卷')
})

test('Inset presets animate the current pose without replacing a detail or PiP layer with a full-page shot', () => {
  for (const track of ['V2', 'G1']) {
    const c = { ...page(), track, scale: 32, x: 92, y: 5, angle: -4, crop: [0.1, 0.2, 0.6, 0.5], offsetX: -3 }
    const first = poseAt(c, 0)
    applyCamera(c, 'in', 0)
    assert.deepEqual(poseAt(c, 0), first)
    assert.deepEqual(poseAt(c, 89), { ...first, scale: 40 })
    const middle = poseAt(c, 44)
    applyCamera(c, 'still', 44)
    assert.deepEqual(poseAt(c, 0), middle)
    assert(!c.motion)
    assert.deepEqual(c.crop, [0.1, 0.2, 0.6, 0.5])
    applyCamera(c, 'left', 0)
    assert.equal(poseAt(c, 0).x, 100)
    assert.equal(poseAt(c, 89).x, 0)
    assert.equal(poseAt(c, 89).scale, middle.scale)
  }
})

test('Voice peaks follow exact PCM positions across gap blocks, odd chunks and a WAV round trip', async () => {
  const { voiceEnvelope, readVoiceEnvelope, peakBetween, peakMax } = await import('../clip/voice-wave.js')
  const pcm = new Int16Array(48000 * 12 + 137)
  pcm[479] = -32768
  pcm[480] = 4096
  pcm[48000 * 7 + 25] = -16384
  pcm[pcm.length - 1] = 8192
  const env = voiceEnvelope(48000)
  let i = 0
  for (const n of [2, 581, 72000, 240, 43500, 388, pcm.length]) {
    env.write(pcm.subarray(i, i + n))
    i += n
  }
  const recorded = env.finish()
  assert.equal(recorded.peakSpan, 12.01)
  assert.equal(peakMax(recorded.peaks), 1)
  assert.deepEqual(
    [...recorded.peaks].filter((v) => v),
    [1, 0.125, 0.5, 0.25]
  )
  assert.equal(recorded.peaks[700], 0.5)
  assert.equal(peakBetween(recorded.peaks, 0.02, 0.56), 0)
  assert.equal(peakBetween(recorded.peaks, 0.57, 0.61), 0.5)
  const header = wavHeader(pcm.length, 48000)
  const wav = new Blob([header, pcm])
  assert.deepEqual(await readVoiceEnvelope(wav), recorded)
  // Odd-sized non-audio chunks have an alignment byte.
  const h = new DataView(header)
  h.setUint32(4, wav.size + 10 - 8, true)
  const extra = new Uint8Array([74, 85, 78, 75, 1, 0, 0, 0, 12, 0])
  const padded = new Blob([header.slice(0, 36), extra, header.slice(36), pcm])
  assert.deepEqual(await readVoiceEnvelope(padded), recorded)
  assert.equal(await readVoiceEnvelope(wav.slice(0, -4)), undefined)
  h.setUint16(22, 2, true)
  assert.equal(await readVoiceEnvelope(new Blob([header, pcm])), undefined)
})

test('Very long narration uses bounded peaks, including the last partial window', async () => {
  const { voiceEnvelope, peakMax } = await import('../clip/voice-wave.js')
  const env = voiceEnvelope(8000)
  const block = new Int16Array(80 * 1024)
  block[37] = -32768
  env.write(block)
  block.fill(0)
  for (let i = 1; i < 256; i++) env.write(block)
  env.write(new Int16Array([0, 0, 2048]))
  const result = env.finish()
  assert.equal(result.peaks.length, 131073)
  assert.equal(result.peaks.at(-1), 1 / 16)
  assert.equal(result.peaks[0], 1)
  assert.equal(peakMax(result.peaks), 1)
  assert.equal(result.peakSpan, 2621.46)
})
