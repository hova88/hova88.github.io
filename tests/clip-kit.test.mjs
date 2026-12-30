import test from 'node:test'
import assert from 'node:assert/strict'
import { deflateRawSync, crc32 } from 'node:zlib'
import { isSplit, pack, unpack, pictureFile, pictureIndex } from '../clip/kit.js'
import { referenceIndex, collection, rememberPath } from '../clip/folders.js'
import { projectIds } from '../clip/project.js'
import { punchPlan, punchRemainder } from '../clip/narration.js'
import { chapterJobs } from '../clip/sections.js'
import { gain } from '../clip/model.js'
import { readingTurn, turnedCrop, sourceCrop, sparseLeaf, volumeShots } from '../clip/volume.js'
import { detectPanels } from '../clip/panel-detect.js'

const zip = async (entries, name = 'backup.zip') => new File([await pack(entries)], name)
const entry = (path, value) => ({ path, file: new Blob([value]) })
const source = '序章/002/细节.png'

test('A ZIP round trip preserves its original bytes, nested paths and source identity', async () => {
  const saved = await zip([
    entry('Start.clip.json', '{}'),
    entry(source, 'one'),
    entry('序章/003/细节.png', 'two'),
    entry('Notes.md', 'skip'),
    entry('Script.txt', 'text'),
    entry('Chapters/一.clip.json', '{}')
  ])
  const log = []
  const items = await unpack([saved], (ratio, name) => log.push([ratio, name]))
  assert.equal(items.length, 4)
  assert.equal(log.at(-1)[0], 1)
  const [a, b] = items.slice(1, 3).map(({ path, file }) => rememberPath(file, path))
  assert.equal(collection(a), '002')
  const refs = [a, b].map((f) => ({ name: f.name, size: f.size, folder: collection(f) }))
  const index = referenceIndex(refs)
  index.add([b, a])
  assert.equal(await index.find(refs[0]).text(), 'one')
  assert.equal(await index.find(refs[1]).text(), 'two')
  assert.equal(a.type, 'image/png')
  assert.deepEqual(
    projectIds({
      clips: [
        { track: 'V1', gap: true },
        { asset: 8, spread: { asset: 4 } },
        { asset: 8 },
        { track: 'CC' },
        { track: 'A4', asset: 5 }
      ]
    }),
    [8, 4, 5]
  )
})

test('CRC, duplicate names, filenames, size limits and encrypted members are checked before use', async () => {
  const item = entry('Media/01.mp4', 'original')
  const archive = Buffer.from(await (await zip([item])).arrayBuffer())
  const open = (b) => unpack([new File([b], 'bad.zip')])
  const modified = Buffer.from(archive)
  modified[modified.indexOf('original')] ^= 255
  await assert.rejects(open(modified), /校验/)
  await assert.rejects(open(archive.subarray(0, -5)), /不完整/)
  const hidden = Buffer.from(archive)
  hidden[hidden.indexOf('Media')] ^= 1
  await assert.rejects(open(hidden), /损坏/)
  const encoded = Buffer.from(archive)
  encoded[encoded.indexOf(Buffer.from([0x50, 0x4b, 1, 2])) + 8] |= 1
  await assert.rejects(open(encoded), /密码/)
  await assert.rejects(zip([item, item]), /重名/)
  for (const path of [
    '../01.png',
    '/ab.jpg',
    'C:/private.jpg',
    'vol/../file.png',
    'vol\\movie.mov',
    'empty//01.jpg',
    'data\0.jpg'
  ]) {
    await assert.rejects(zip([entry(path, 'x')]), /路径/)
  }
  await assert.rejects(pack([{ path: 'large.mp4', file: { size: 2 ** 32 } }]), /容量/)
  await assert.rejects(unpack([await zip([entry('readme.txt', 'notes')])]), /没找到/)
  await assert.rejects(unpack([await zip([item]), await zip([item])]), /一个工程包/)
})

test('An artwork directory lists only images and validates bytes lazily per chosen page', async () => {
  const original = await zip([
    entry(source, 'good'),
    entry('另一张.jpg', 'broken'),
    entry('skip.mp4', 'movie')
  ])
  const data = Buffer.from(await original.arrayBuffer())
  data[data.indexOf('broken')] ^= 1
  const archive = new File([data], 'artwork.zip')
  const items = await pictureIndex(archive)
  assert.deepEqual(
    items.map((x) => x.path),
    [source, '另一张.jpg']
  )
  const photo = await pictureFile(items[0])
  assert.deepEqual([photo.name, photo.type, await photo.text()], ['细节.png', 'image/png', 'good'])
  await assert.rejects(pictureFile(items[1]), /校验失败/)
  await assert.rejects(pictureFile({ ...items[0], size: 97 * 1024 ** 2, method: 8 }), /96 MB/)
  await assert.rejects(pictureFile({ ...items[0], path: 'original.mp4' }), /图像/)
  for (const file of ['Start.clip.json', '01.pdf', '01.mobi', '01.azw3']) {
    const main = await zip([entry(source, 'ok'), entry(file, 'main')])
    assert.deepEqual(await pictureIndex(main), [])
  }
})

test('A standard DEFLATE member is size bounded, verified and opened without extracting other files', async () => {
  const body = Buffer.from('Studio '.repeat(400))
  const compressed = deflateRawSync(body)
  const original = Buffer.from(await (await zip([entry('Start.clip.json', compressed)])).arrayBuffer())
  const i = original.indexOf(Buffer.from([80, 75, 1, 2]))
  const open = () => unpack([new File([original], 'one.zip')])
  for (const at of [0, i + 2]) {
    original.writeUInt16LE(8, at + 8)
    original.writeUInt32LE(crc32(body), at + 14)
    original.writeUInt32LE(body.length, at + 22)
  }
  assert.equal(await (await open())[0].file.text(), body.toString())
  for (const at of [0, i + 2]) original.writeUInt32LE(body.length - 1, at + 22)
  await assert.rejects(open(), /损坏/)
  for (const at of [0, i + 2]) original.writeUInt32LE(513 * 1024 * 1024, at + 22)
  await assert.rejects(open(), /过大/)
})

test('Clip Local Split checks missing and duplicate parts and reassembles reversed PDF chunks', async () => {
  const unit = 24 * 1024 * 1024
  const body = new Blob(['%PDF-', new Uint8Array(unit - 5), 'TAIL'])
  const first = 'Clip-' + body.size + '-001-of-002'
  const last = 'Clip-' + body.size + '-002-of-002'
  const a = await zip([entry(first + '.bin', body.slice(0, unit))], first + '.zip')
  const b = await zip([entry(last + '.bin', body.slice(unit))], last + '.zip')
  assert(isSplit(a))
  await assert.rejects(unpack([b]), /缺少第 1/)
  await assert.rejects(unpack([b, b]), /重复/)
  await assert.rejects(unpack([a, new File([b], 'Clip-999-002-of-002.zip')]), /同一卷/)
  const [{ file }] = await unpack([b, a])
  assert.equal(file.size, body.size)
  assert.equal(file.type, 'application/pdf')
  assert.equal(await file.slice(0, 5).text(), '%PDF-')
  assert.equal(await file.slice(-4).text(), 'TAIL')
})

test('Picture archives survive split transport with monotone progress, both CRCs and no recursion', async () => {
  const inner = await zip([
    entry('图册/墨01.jpg', 'first'),
    entry('图册/002.png', 'last'),
    entry('notes.txt', 'unused'),
    entry('embedded.zip', await zip([entry('nested.jpg', 'ignore')]))
  ])
  const wrap = (blob) => {
    const key = 'Clip-' + blob.size + '-001-of-001'
    return zip([entry(key + '.bin', blob)], key + '.zip')
  }
  const progress = []
  const outer = await wrap(inner)
  const items = await unpack([outer], (value) => progress.push(value))
  assert.deepEqual(
    items.map((v) => v.path),
    ['图册/墨01.jpg', '图册/002.png']
  )
  assert.equal(await items[0].file.text(), 'first')
  assert.equal(items[1].file.type, 'image/png')
  assert.deepEqual(
    progress,
    progress.slice().sort((a, b) => a - b)
  )
  assert.equal(progress.at(-1), 1)
  await assert.rejects(unpack([inner, outer]), /同一卷/)
  const bad = Buffer.from(await inner.arrayBuffer())
  bad[bad.indexOf('first')] ^= 255
  await assert.rejects(unpack([await wrap(new Blob([bad]))]), /校验失败/)
})

test('Unflagged legacy Chinese filenames are decoded while mismatched headers and false UTF-8 are rejected', async () => {
  const raw = Buffer.from(await (await zip([entry('ABCDEFG/01.jpg', 'one')])).arrayBuffer())
  const center = raw.indexOf(Buffer.from([80, 75, 1, 2]))
  for (const pos of [30, center + 46]) raw.set([0xbb, 0xad, 0xbc, 0xaf, 0x2d, 0xc4, 0xab], pos) // 画集-墨 in GBK
  const open = () => unpack([new File([raw], '墨.zip')])
  await assert.rejects(open(), /文件名编码/)
  raw.writeUInt16LE(0, 6)
  raw.writeUInt16LE(0, center + 8)
  assert.equal((await open())[0].path, '画集-墨/01.jpg')
  raw[30] = 0xc5
  await assert.rejects(open(), /损坏/)
})

test('Clockwise scan crops invert even after multiple turns and narration groups in reading space', () => {
  const box = [0.125, 0.25, 0.375, 0.5]
  const expected = [0.25, 0.5, 0.5, 0.375]
  assert.deepEqual(sourceCrop({ turn: 90, crop: box }), expected)
  for (const turn of [90, 180, -90, 270, 0]) assert.deepEqual(turnedCrop(turnedCrop(box, turn), -turn), box)
  assert.equal(readingTurn({ motion: [{ angle: 90 }, { angle: 90 }] }), 90)
  assert.equal(readingTurn({ motion: [{ angle: 90 }, { angle: 45 }] }), 0)
  const sheet = { n: 8, turn: 90 }
  const cols = [
    [0.5, 0, 0.5, 0.375],
    [0, 0, 0.5, 0.375],
    [0, 0.5, 1, 0.5]
  ]
  assert.deepEqual(
    volumeShots(sheet, cols, 0, 'each').map((s) => s.crop),
    cols
  )
  assert.deepEqual(volumeShots(sheet, cols, 0, 'whole'), [sheet])
  assert.deepEqual(
    volumeShots(sheet, cols, 0, 'group').map((s) => s.crop),
    [[0, 0, 1, 0.375], cols[2]]
  )
  const white = new Uint8Array(400).fill(255)
  white.fill(0, 0, 24)
  assert(sparseLeaf({ data: white }))
  for (let i = 0; i < 11; i++) white[i * 4 + 3] = 255
  white.fill(0, 24, 40)
  for (let i = 0; i < 10; i++) white[i * 4 + 3] = 255
  assert(!sparseLeaf({ data: white }))
})

test('Faded gutters in a sideways spread are read right-to-left without cutting a hairline fold', () => {
  const width = 1200,
    height = 950,
    data = new Uint8ClampedArray(width * height * 4).fill(255)
  const paint = (l, t, r, b, v) => {
    for (let y = t; y < b; y++) {
      for (let x = l; x < r; x++) {
        const i = (y * width + x) * 4
        data[i] = data[i + 1] = data[i + 2] = v
      }
    }
  }
  paint(0, 0, width, height, 36)
  paint(0, 300, width, 317, 255)
  paint(296, 0, 300, 300, 226)
  paint(600, 0, 601, 300, 245)
  const result = detectPanels({ width, height, data }, { rotated: true })
  assert.equal(result.length, 3)
  assert.equal(result[0][0], 0.25)
  assert.equal(result[1][0], 0)
  assert.equal(result[2][2], 1)
  assert.equal(detectPanels({ width, height, data }, { rtl: false, rotated: true })[0][0], 0)
})

test('A retake preserves the two outside WAV offsets, gain envelope and all other tracks', () => {
  const voice = {
    track: 'A4',
    id: 1,
    asset: 3,
    src: 1.25,
    at: 11,
    len: 160,
    gain: 71,
    fadeIn: 4,
    fadeOut: 5,
    fadeHead: 7,
    fadeTail: 4
  }
  const movie = { track: 'V1', id: 2, at: 0, len: 300 }
  const p = { clips: [voice, movie, { ...voice, id: 3, track: 'A2' }], fps: 24, muted: {} }
  const unchanged = structuredClone(p)
  const interval = { from: 38, to: 96 }
  const spec = punchPlan(p, interval, { samples: 116000, rate: 48000 })
  assert(!spec.error)
  const [a, b, v, m] = punchRemainder(p, spec, () => 4)
  assert.deepEqual([a.id, a.len, b.id, b.at, b.len], [1, 27, 4, 96, 75])
  assert.equal(b.src, 1.25 + 85 / 24)
  assert.equal(v, movie)
  assert.equal(m, p.clips[2])
  for (let f = 11; f < 171; f += 0.5) {
    if (f >= 38 && f < 96) continue
    assert.equal(gain(p, f < 38 ? a : b, f), gain(p, voice, f))
  }
  assert.deepEqual(p, unchanged)
  const short = punchPlan(p, interval, { samples: 115999, rate: 48000 })
  assert(short.error)
  assert.equal(
    punchRemainder(p, short, () => 5),
    p.clips
  )
  assert.equal(punchPlan(p, { from: 171, to: 200 }).affected.length, 0)
})

test('A retake may cross gaps and multiple old takes but never touches clips on its boundaries', () => {
  const clips = [0, 1, 2, 3, 4].map((i) => ({ id: i + 1, at: 10 * i, track: 'A4', len: 10, src: 0 }))
  const p = { clips: [{ track: 'V1', at: 0, len: 50, id: 6 }, ...clips], fps: 29.97 }
  const plan = punchPlan(p, { from: 10, to: 40 }, { samples: Math.floor((30 * 48000) / p.fps), rate: 48000 })
  assert.deepEqual(
    punchRemainder(p, plan, () => 7),
    [p.clips[0], clips[0], clips[4]]
  )
  assert.equal(punchPlan(p, { from: 0, to: 0 }).affected, undefined)
  const full = { ...p, clips: p.clips.concat(Array(5994).fill({ track: 'V2' })) }
  assert(punchPlan(full, { from: 1, to: 8 }).error)
  assert(!punchPlan(full, { from: 10, to: 40 }).error)
})

test('Chapter names stay local, numbered once and trimmed to the requested half-open range', () => {
  const labels = ['01  A', 'B:/ ?', 'B:/ ?', '长'.repeat(300)]
  const parts = labels.map((name, i) => ({ name, from: 10 * i, to: 10 * i + 10 }))
  const jobs = chapterJobs(parts, 3, 38)
  assert.deepEqual(
    jobs.map((j) => [j.from, j.to]),
    [
      [3, 10],
      [10, 20],
      [20, 30],
      [30, 38]
    ]
  )
  assert.equal(jobs[0].name, '01 A')
  assert.equal(new Set(jobs.map((j) => j.name)).size, 4)
  assert(jobs.every((j) => Buffer.byteLength(j.name) < 220 && !/[:/?]/.test(j.name)))
  assert.deepEqual(chapterJobs(parts, 10, 20), jobs.slice(1, 2))
})

test('A portable kit can restore short audio previews without storing media as a cache entry', async () => {
  const peaks = new Float32Array(1800)
  peaks[30] = 0.4
  peaks[31] = 0.2
  const original = entry('Media/配乐.wav', 'wave bytes')
  const saved = await zip([
    entry('Start.clip.json', '{}'),
    { ...original, preview: { duration: 3, peaks, thumbnails: [] } }
  ])
  const members = await unpack([saved])
  assert.equal(members.length, 2)
  assert.equal(await members[1].file.text(), 'wave bytes')
  assert.equal(members[1].preview.duration, 3)
  assert.deepEqual([...members[1].preview.peaks.slice(29, 33)], [0, 255, 128, 0])
  assert.deepEqual(members[1].preview.thumbnails, [])
  const damaged = new Uint8Array(await saved.arrayBuffer())
  const here = Buffer.from(damaged).indexOf('{"version":1,"records"')
  assert(here > 0)
  damaged[here] ^= 1
  const reread = await unpack([new File([damaged], 'optional.zip')])
  assert.equal(reread[1].preview, undefined)
  assert.equal(await reread[1].file.text(), 'wave bytes')
})

test('An optional preview must match the original media, cannot load URLs and is ignored for voice imports', async () => {
  const content = 'frames'
  const row = {
    path: 'Media/clip.mp4',
    size: content.length,
    crc: crc32(content),
    duration: 8,
    frames: [],
    wave: btoa('x'.repeat(1800))
  }
  for (const bad of [
    { ...row, crc: crc32('changed') },
    { ...row, path: 'Elsewhere/clip.mp4' },
    { ...row, size: row.size + 1 },
    { ...row, frames: ['https://example.org/x.jpg'] },
    { ...row, frames: [btoa('<svg/>')] },
    {
      ...row,
      frames: [btoa(String.fromCharCode(255, 216, 255, 192, 0, 8, 8, 255, 255, 255, 255, 1, 255, 217))]
    },
    { ...row, frames: Array(9).fill('') },
    { ...row, wave: 'A' },
    { ...row, duration: 1e9 }
  ]) {
    const saved = await zip([
      entry('Start.clip.json', '{}'),
      entry(row.path, content),
      entry('Preview.clipcache', JSON.stringify({ version: 1, records: [bad] }))
    ])
    const files = await unpack([saved])
    assert.equal(files.length, 2)
    assert.equal(files[1].preview, undefined)
    assert.equal((await unpack([saved], undefined, true)).length, 1)
  }
})
