import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { Input, BlobSource, ALL_FORMATS } from 'mediabunny'
import { sampleReel, composeReel, reelAsset, sampleFile, reelForSource, poster, sampleScript } from '../clip/reel.js'
import { captionStyles, textEntry, verticalLayout } from '../clip/art.js'
import { parseProject, serialize } from '../clip/project.js'
import { end, gain, length, mainCuts, musicEnvelope } from '../clip/model.js'
import { albumCamera, albumOrder, inkProfile, distinctPages, samplePages } from '../clip/album.js'
import { pictureSlots, replacePictures } from '../clip/recast.js'
import { validCamera, poseAt } from '../clip/motion.js'
import { styleOf, syncPlan, protect } from '../clip/style-tools.js'

const close = (v, expected) => assert(Math.abs(v - expected) < 1e-6, v + ' vs ' + expected)
function example(legacy = false, full = false, reel = sampleReel(legacy, full)) {
  let id = 0
  const next = () => ++id
  const assets = reel.media.map(([name], i) => ({
    ...reelAsset(reel, i),
    id: i,
    file: { name, size: 2400 }
  }))
  const movie = (a, track, at, len) => ({
    id: next(),
    track,
    at,
    len,
    asset: a.id,
    src: 0,
    opacity: 100,
    x: 50,
    y: 50,
    scale: 100,
    muted: false,
    gain: 100,
    fadeIn: 0,
    fadeOut: 0
  })
  const edit = composeReel(reel, assets, movie, (...args) => textEntry(next(), ...args))
  const p = { fps: 24, muted: {}, solo: null, ...edit }
  return { assets, p, next, reel, cuts: mainCuts(p), movie }
}

test('The new default keeps source audio, the page reveal, two seconds of waves and a free voice track', async () => {
  const { p, assets, cuts, reel } = example(false, false, reelForSource(null))
  assert.equal(reel, reelForSource('reading'))
  for (const [key, old] of [['ink', sampleReel()], ['coast', sampleReel(true)], ['prologue', sampleReel(false, true)]])
    assert.equal(reelForSource(key), old)
  assert.equal(length(p), 1090)
  assert.deepEqual(p.markers.map((m) => m.at), [0, 164, 622, 787])
  assert.equal(cuts.length, 11)
  assert.equal(p.clips.filter((c) => c.track === 'A4').length, 0)
  assert.equal(p.clips.filter((c) => c.track === 'T1' && c.vertical).length, 4)
  assert.equal(p.clips.filter((c) => c.track === 'A2' && c.len === length(p)).length, 1)
  const lines = p.clips.filter((c) => c.track === 'CC')
  assert.equal(lines.length, 20)
  assert.equal(sampleScript(p.script), true)
  assert.deepEqual(p.script.split('\n'), lines.map((c) => c.text))
  assert.equal(lines[6].at - end(lines[5]), 14)
  assert.equal(lines[6].at, cuts[2].at)
  assert.equal(length(p) - end(lines.at(-1)), 48)
  assert.deepEqual(parseProject(serialize(p, assets)).project, p)
  let bytes = 0
  const size = async (path) => {
    const file = await readFile(new URL('../clip/' + path, import.meta.url))
    bytes += file.length
    return file
  }
  for (const [i, a] of assets.entries()) {
    const [name, src] = reel.media[i]
    const file = await size(src)
    const input = new Input({ source: new BlobSource(new Blob([file])), formats: ALL_FORMATS })
    try {
      const video = await input.getPrimaryVideoTrack()
      const audio = await input.getPrimaryAudioTrack()
      assert(audio)
      close(await audio.getDurationFromMetadata(), a.duration)
      if (a.music) {
        assert.equal(video, null)
        continue
      }
      await size(poster(name))
      assert.equal(await video.getDisplayWidth(), 1280)
      assert.equal(await video.getDisplayHeight(), 720)
      assert.equal((await video.computePacketStats()).packetCount, cuts[i].len)
      close(await video.getDurationFromMetadata(), a.duration)
      const cc = lines.filter((c) => c.anchor === cuts[i].id)
      const cues = a.subtitles[0].cues
      assert(cc.length > 0 && cc.length === cues.length)
      for (const [j, c] of cc.entries()) {
        assert(c.at >= cuts[i].at && end(c) <= end(cuts[i]))
        assert.equal(c.text, cues[j].text)
        close((c.at - cuts[i].at) / 24, cues[j].start)
        close((end(c) - cuts[i].at) / 24, cues[j].end)
      }
    } finally {
      input.dispose()
    }
  }
  await size('read-cover.jpg')
  assert(bytes < 6 * 1024 ** 2)
})
test('Ink has a real frame for each edit, diegetic audio, a separate score and bounded source captions', async () => {
  const { p, assets, cuts, reel } = example()
  const captions = p.clips.filter((c) => c.track === 'CC')
  assert.equal(length(p), 648)
  assert.equal(cuts.length, 8)
  assert.equal(p.clips.filter((c) => c.track === 'A4').length, 0)
  assert.equal(p.clips.filter((c) => c.track === 'T1' && c.vertical && c.seal).length, 3)
  assert.deepEqual(
    p.script.split('\n'),
    captions.map((c) => c.text)
  )
  assert.deepEqual(
    p.markers.map((m) => m.at),
    [0, 240, 504]
  )
  let bytes = 0
  for (const [i, a] of assets.entries()) {
    const file = await readFile(new URL('../clip/' + reel.media[i][1], import.meta.url))
    bytes += file.length
    const input = new Input({ source: new BlobSource(new Blob([file])), formats: ALL_FORMATS })
    try {
      const video = await input.getPrimaryVideoTrack()
      const audio = await input.getPrimaryAudioTrack()
      assert(audio)
      close(await audio.getDurationFromMetadata(), a.duration)
      if (!a.music) {
        assert.equal(await video.getDisplayWidth(), 1280)
        assert.equal(await video.getDisplayHeight(), 720)
        const stats = await video.computePacketStats()
        assert.equal(stats.packetCount, cuts[i].len)
        close(await video.getDurationFromMetadata(), a.duration)
        const c = captions[i]
        assert.equal(c.anchor, cuts[i].id)
        assert(c.at >= cuts[i].at && end(c) <= end(cuts[i]))
        bytes += (await readFile(new URL('../clip/ink' + i + '.jpg', import.meta.url))).length
      } else {
        assert.equal(video, null)
        assert.equal(a.duration * p.fps, length(p))
      }
    } finally {
      input.dispose()
    }
  }
  assert(bytes < 6 * 1024 ** 2)
  await assert.rejects(sampleFile('../private.mp4'), /找不到/)
})
test('The 72 s prologue has independent 1080p sources, multi-cue captions and seven art positions', async () => {
  const { p, assets, cuts, reel } = example(false, true)
  assert.equal(length(p), 1728)
  assert.deepEqual([p.width, p.height, cuts.length, assets.length], [1920, 1080, 17, 18])
  assert.deepEqual(
    cuts.flatMap((c, i) => (c.albumRank ? [i + 1] : [])),
    [3, 4, 8, 9, 11, 12, 14]
  )
  const captions = p.clips.filter((c) => c.track === 'CC')
  assert.equal(captions.length, 24)
  assert.deepEqual(
    p.script.split('\n').filter(Boolean),
    captions.map((c) => c.text)
  )
  assert.deepEqual(
    p.markers.map((m) => m.at),
    [0, 504, 1264]
  )
  assert.equal(p.clips.filter((c) => c.track === 'A4').length, 0)
  assert.equal(p.clips.filter((c) => c.track === 'T1' && c.vertical && c.seal).length, 3)
  assert.deepEqual(parseProject(serialize(p, assets)).project, p)
  for (const [i, a] of assets.entries()) {
    const source = new URL('../clip/' + reel.media[i][1], import.meta.url)
    const file = await readFile(source)
    const input = new Input({ source: new BlobSource(new Blob([file])), formats: ALL_FORMATS })
    try {
      const audio = await input.getPrimaryAudioTrack()
      assert(audio)
      assert(Math.abs((await audio.getDurationFromMetadata()) - a.duration) < 1 / 1000)
      if (a.music) continue
      const v = await input.getPrimaryVideoTrack()
      assert.deepEqual([await v.getDisplayWidth(), await v.getDisplayHeight()], [1920, 1080])
      assert.equal((await v.computePacketStats()).packetCount, cuts[i].len)
      close(await v.getDurationFromMetadata(), a.duration)
      const subtitles = captions.filter((c) => c.anchor === cuts[i].id)
      const lines = a.subtitles[0].cues
      assert(lines.length)
      assert.equal(subtitles.length, lines.length)
      for (const [j, c] of subtitles.entries()) {
        assert(c.at >= cuts[i].at && end(c) <= end(cuts[i]))
        assert.equal(c.text, lines[j].text)
        close((c.at - cuts[i].at) / 24, lines[j].start)
        close((end(c) - cuts[i].at) / 24, lines[j].end)
      }
    } finally {
      input.dispose()
    }
  }
})

test('old demo keeps its original media names, four cuts and pre-inscription format', () => {
  const { p, assets, cuts } = example(true)
  assert.deepEqual(
    cuts.map((c) => c.len),
    [108, 144, 112, 128]
  )
  assert.equal(assets[1].file.name, '海边道口.mp4')
  assert.equal(assets.at(-1).file.name, '海浪.m4a')
  const data = serialize(p, assets)
  assert.equal(JSON.parse(data).version, 'clip/2')
  assert.deepEqual(parseProject(data).project, p)
})
test('a saved inscription, spacing, score setting and picture choices fail closed in older formats', () => {
  const { p, assets } = example()
  const data = serialize(p, assets)
  assert.equal(JSON.parse(data).version, 'clip/7')
  assert.deepEqual(parseProject(data).project, p)
  for (const patch of [
    (d) => (d.version = 'clip/6'),
    (d) => (d.project.duckDb = 80),
    (d) => (d.project.clips[0].albumRank = -1),
    (d) => (d.project.clips.find((c) => c.track === 'T1').spacing = 110),
    (d) => (d.project.clips.find((c) => c.track === 'T1').seal = '壹贰叁肆伍'),
    (d) => (d.project.clips.find((c) => c.track === 'CC').seal = '壹')
  ]) {
    const d = JSON.parse(data)
    patch(d)
    assert.throws(() => parseProject(JSON.stringify(d)))
  }
})
test('vertical lines run right-to-left without changing breaks at export resolution; local seals stay local', () => {
  const c = textEntry(7, 'T1', 0, 48, '山川\n风月', 4)
  c.seal = '未寄'
  const a = verticalLayout(c, 1280, 720)
  const b = verticalLayout(c, 3840, 2160)
  assert.deepEqual(a.glyphs, b.glyphs)
  assert(a.glyphs[0].x > a.glyphs[2].x)
  assert(a.glyphs[1].y > a.glyphs[0].y)
  assert.deepEqual(a.seal, ['未', '寄'])
  assert.equal(styleOf(c).seal, undefined)
  const long = verticalLayout({ ...c, text: '墨'.repeat(270), size: 24 }, 720, 1280)
  assert(long.w <= 720 && long.h <= 1280)
  const cue = textEntry(8, 'CC', 0, 48, '不改内容')
  protect(cue, ['spacing'])
  const plan = syncPlan(c, [cue], ['spacing', 'vertical', 'seal', 'text'])
  const copy = plan.changes[0]
  assert(copy.vertical && !copy.seal && copy.spacing === undefined)
  assert.equal(copy.text, cue.text)
  assert.equal(copy.size, captionStyles[0].size)
})

test('non-adjacent album slots keep every cut, detached level, trim, anchor, title and independent lane', () => {
  const { p, assets, cuts, next } = example()
  p.levels = { A1: 64 }
  cuts[2].gain = 80
  cuts[2].fadeIn = 0.4
  cuts[2].fadeTail = 3
  const before = structuredClone(p)
  const plan = pictureSlots(p, assets, [3, 5, 6], 3)
  const pics = plan.range.map(({ len }, i) => {
    const asset =
      assets.push({
        file: { name: 'local' + i + '.jpg', size: 100 },
        width: 1240,
        height: 1820,
        image: true,
        duration: 1
      }) - 1
    const c = {
      id: next(),
      asset,
      track: 'V1',
      at: 0,
      len,
      src: 0,
      still: true,
      page: 1,
      opacity: 100,
      enter: 0,
      leave: 0
    }
    albumCamera(c, { move: 'detail' })
    return c
  })
  const q = replacePictures(p, plan, pics, true, next)
  assert.deepEqual(p, before)
  assert(!q.demo)
  assert.equal(q.script, p.script)
  assert.equal(length(q), length(p))
  assert.deepEqual(q.markers, p.markers)
  const shots = mainCuts(q)
  const times = (cuts) => cuts.map(({ at, len }) => [at, len])
  assert.deepEqual(times(shots), times(cuts))
  const foley = q.clips.filter((c) => c.track === 'A3')
  assert.deepEqual(times(foley), times(plan.range))
  for (const [i, c] of foley.entries()) {
    const old = plan.range[i]
    for (let f = c.at; f < end(c); f++) close(gain(q, c, f), gain(p, old, f))
    assert.equal(c.albumRank, undefined)
  }
  const same = (q) => q.clips.filter((c) => ['T1', 'A2'].includes(c.track))
  assert.deepEqual(same(q), same(p))
  for (const [i, c] of q.clips.filter((c) => c.track === 'CC').entries()) {
    assert.equal(c.anchor, shots[i].id)
    assert(c.at >= shots[i].at && end(c) <= end(shots[i]))
  }
  const saved = parseProject(serialize(q, assets))
  assert.equal(mainCuts(saved.project).filter((c) => c.still).length, 3)
  assert.equal(saved.assets.length, 12)
})
test('ambiguous or destructive mappings are refused before editing', () => {
  const { p, assets, cuts, movie } = example()
  assert.throws(() => pictureSlots(p, assets, 7, 3))
  assert.throws(() => pictureSlots(p, assets, 0, 1))
  for (const seq of [[], [1, 1], [2, 1], [3, 9], [-1, 3]])
    assert.throws(() => pictureSlots(p, assets, seq, seq.length))
  p.clips.push(movie(assets[1], 'A3', cuts[1].at, cuts[1].len))
  assert.equal(pictureSlots(p, assets, [1, 3], 2).conflict, '')
  assert.match(pictureSlots(p, assets, 2, 2).conflict, /已有片段/)
  assert.equal(pictureSlots(p, assets, 2, 2, false).conflict, '')
  p.solo = 'A1'
  assert.match(pictureSlots(p, assets, 1, 1).conflict, /独听/)
  p.solo = null
  p.levels = { A3: 50 }
  assert.match(pictureSlots(p, assets, 1, 1).conflict, /音量/)
})
test('album suggestions sample across the whole book, skip near-duplicates and never imply a story match', () => {
  const { cuts } = example()
  assert.deepEqual(albumOrder(cuts, 8), [2, 4, 5])
  assert.deepEqual(albumOrder(cuts, 2), [2, 5])
  assert.deepEqual(albumOrder(cuts, 2, true), [0, 1])
  assert.deepEqual(albumOrder(cuts, 0), [])
  assert.deepEqual(samplePages(3, 24), [0, 1, 2])
  assert.deepEqual(samplePages(100, 2), [25, 75])
  const profile = (index, fn) => ({
    index,
    ...inkProfile(Uint8ClampedArray.from({ length: 4096 }, (_, i) => fn(Math.floor(i / 4))))
  })
  const page = profile(1, (i) => (i % 32) * 8)
  assert.deepEqual(
    distinctPages([
      profile(0, () => 255),
      page,
      profile(2, (i) => (i % 32) * 8 + 3),
      profile(3, (i) => Math.floor(i / 32) * 8)
    ]),
    [1, 3]
  )
  for (const move of ['still', 'gentle', 'retreat', 'detail', 'drift', 'sweep', 'down', 'hold']) {
    for (const len of [1, 3, 167]) {
      const c = { track: 'V1', at: 412, len }
      albumCamera(c, { move, x: 2, y: 70 })
      assert(validCamera(c))
      if (len === 1 || move === 'still' || move === 'hold') assert.equal(c.motion, undefined)
      else {
        assert.equal(c.motion[1].f, len - 1)
        assert.notDeepEqual(poseAt(c, c.at), poseAt(c, end(c) - 1))
      }
    }
  }
})
test('music ducking is sample-continuous, seekable, honours A4 mute/solo, and never changes dialogue or effects', () => {
  const { p, assets, movie } = example()
  const score = p.clips.find((c) => c.track === 'A2')
  assert.equal(musicEnvelope(p), undefined)
  const takes = [100, 143, 280, 480].map((f) => movie(assets[8], 'A4', f, 36))
  p.clips.push(...takes.toReversed())
  const env = musicEnvelope(p)
  const down = 10 ** (-9 / 20)
  const samples = [
    [401, 1],
    [492, down],
    [90, 1],
    [100, down],
    [139, down],
    [286, down],
    [317, undefined],
    [179, down],
    [179 + 24 * 0.225, (1 + down) / 2],
    [190, 1],
    [100 - 24 * 0.09, (1 + down) / 2],
    [0, 1]
  ]
  for (const [t, v] of samples) {
    if (v === undefined) assert(env(t) > down && env(t) < 1)
    else close(env(t), v)
  }
  for (const c of [mainCuts(p)[1], takes[0], movie(assets[1], 'A3', 85, 36)])
    close(gain(p, c, 105, env), gain(p, c, 105))
  for (const t of [100, 107.125, 142, 178.999, 480]) close(gain(p, score, t, env), 0.92 * down)
  assert.equal(gain(p, score, 220, env), 0.92)
  takes[0].muted = true
  close(musicEnvelope(p)(110), 1)
  assert.equal(musicEnvelope({ ...p, muted: { A4: true } }), undefined)
  assert.equal(musicEnvelope({ ...p, levels: { A4: 0 } }), undefined)
  assert.equal(musicEnvelope({ ...p, solo: 'A2' }), undefined)
  assert.equal(musicEnvelope({ ...p, duckDb: undefined }), undefined)
})
