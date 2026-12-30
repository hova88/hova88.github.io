import test from 'node:test'
import assert from 'node:assert/strict'
import { planVoiceMerge, verifyVoiceFile } from '../clip/voice-merge.js'
import { wavHeader } from '../clip/recording.js'
import { pack, unpack } from '../clip/kit.js'

const a = { name: 'VO-20240508-112233-fed1a2bc.wav', take: true, duration: 2, size: 192044 }
const v = (at, len = 48) => ({ at, len, track: 'V1' })
const title = (at, text = '录音') => ({ at, len: 36, track: 'CC', text })
const mic = (at = 6) => ({
  asset: 0,
  track: 'A4',
  at,
  len: 18,
  src: 0.25,
  gain: 75,
  fadeIn: 0.2,
  fadeOut: 0.1,
  fadeHead: 1,
  fadeTail: 2
})
const edit = () => ({
  fps: 24,
  clips: [v(0, 26), v(26, 22), v(48), title(0, '片头'), title(48)],
  markers: [
    { name: '第一节', at: 0 },
    { name: '第二节', at: 48 }
  ]
})
const segment = (text = '录音') => ({
  assets: [a],
  project: { fps: 24, clips: [v(0), title(0, text), mic()] }
})
test('Narration returns to the matching cue interval across different edits and dimensions', () => {
  const p = edit()
  const b = segment(),
    c = segment('片头')
  b.project.clips.push({ ...mic(30), len: 11, muted: true })
  const inputs = [b, c, { project: edit() }],
    before = structuredClone({ p, inputs })
  const plan = planVoiceMerge(p, inputs)
  assert.deepEqual({ p, inputs }, before)
  assert.deepEqual(
    plan.entries.map((s) => s.cut),
    [mic(6), mic(54), { ...mic(78), len: 11, muted: true }]
  )
  assert.equal(plan.refs.size, 1)
  assert.equal(plan.empty, 1)
  assert.deepEqual(
    plan.rows.map((r) => [r.name, r.first, r.last, r.muted]),
    [
      ['第一节', 6, 24, 0],
      ['第二节', 54, 89, 1]
    ]
  )
  const same = edit()
  same.clips = same.clips.filter((c) => c.track === 'CC').concat(v(0, 96), mic(32))
  assert.equal(planVoiceMerge(p, [{ assets: [a], project: same }]).entries[0].cut.at, 32)
})
test('Return of A4 is all or nothing for retimed, duplicate, overlapping or incompatible edits', () => {
  const p = edit()
  const error = (patch, expect) => {
    const b = segment()
    patch(b)
    assert.throws(() => planVoiceMerge(p, [b]), expect)
  }
  error((b) => (b.project.fps = 30), /帧率/)
  error((b) => (b.project.clips[1].at = 1), /时间点/)
  error((b) => (b.project.clips[1].text = '录音有变动'), /时间点/)
  error((b) => (b.project.clips[0].len = 47), /时长/)
  error((b) => (b.project.clips[2].at = 36), /超出/)
  error((b) => (b.assets = [{}]), /WAV/)
  error((b) => b.project.clips.pop(), /还没有/)
  assert.throws(() => planVoiceMerge(p, [segment(), segment()]), /重叠/)
  const copy = segment('片头')
  copy.assets = [{ ...a, size: a.size + 40 }]
  assert.throws(() => planVoiceMerge(p, [segment(), copy]), /同名/)
  p.clips.push(mic(53))
  assert.throws(() => planVoiceMerge(p, [segment()]), /重叠/)
  p.clips.pop()
  p.clips.push(mic(36))
  assert.equal(planVoiceMerge(p, [segment()]).entries[0].cut.at, 54)
  p.clips[3].text = '录音'
  assert.throws(() => planVoiceMerge(p, [segment()]), /唯一/)
})
test('A read-only header check works for a long mono take and detects a truncated or mislabelled backup', async () => {
  const wav = new File([wavHeader(96000, 48000), new Uint8Array(a.size - 44)], a.name)
  assert.equal(await verifyVoiceFile(wav, a), 2)
  await assert.rejects(verifyVoiceFile(new File([wav.slice(0, 45)], a.name), a))
  await assert.rejects(verifyVoiceFile(new File([wav], 'other.wav'), a))
  await assert.rejects(verifyVoiceFile(wav, { ...a, duration: 1.5 }))
  await assert.rejects(verifyVoiceFile(new File([new Uint8Array(a.size)], a.name), a))
  let bytes = 0
  const large = { name: a.name, size: 44 + 48000 * 2 * 1200 }
  const source = {
    ...large,
    slice(l, r) {
      bytes += r - l
      return new Blob([wavHeader(48000 * 1200, 48000)])
    }
  }
  assert.equal(await verifyVoiceFile(source, { ...large, duration: 1200 }), 1200)
  assert.equal(bytes, 44)
})
test('Voice-only import does not unpack an unrelated video or book in a project ZIP', async () => {
  const entries = [
    'Start.clip.json',
    'Media/' + a.name,
    'Media/story.mobi',
    'Media/film.mp4',
    'Media/voice.wav'
  ].map((path) => ({ path, file: new Blob(['local']) }))
  const zipped = new File([await pack(entries)], 'a.clip.zip')
  assert.equal((await unpack([zipped])).length, 5)
  const limited = await unpack([zipped], () => {}, true)
  assert.deepEqual(
    limited.map((e) => e.path),
    entries.slice(0, 2).map((e) => e.path)
  )
})

test('A multi-chapter recording must match a unique contiguous span of whole sections', () => {
  const p = edit()
  p.clips.push(v(96), v(144), title(96, '下半场'), title(144, '片尾'))
  p.markers.push({ at: 96, name: '第三节' }, { at: 144, name: '第四节' })
  const source = segment()
  source.project.clips.push(v(48), title(48, '下半场'), mic(55))
  const plan = planVoiceMerge(p, [source])
  assert.deepEqual(
    plan.entries.map((e) => e.cut),
    [mic(54), mic(103)]
  )
  assert.deepEqual([plan.rows[0].from, plan.rows[0].to, plan.rows[0].name], [48, 144, '第二节 至 第三节'])
  source.project.clips.at(-2).at++
  assert.throws(() => planVoiceMerge(p, [source]), /时间点/)
  source.project.clips.at(-2).at--
  p.markers[3].at--
  assert.throws(() => planVoiceMerge(p, [source]), /时长/)
  p.markers[3].at++
  p.clips.push(title(90, 'extra'))
  assert.throws(() => planVoiceMerge(p, [source]), /时长/)
  p.clips.pop()
  p.clips.push(v(192), title(192, '下半场'))
  p.clips.find((c) => c.text === '片尾').text = '录音'
  p.markers.push({ at: 192, name: '第五节' })
  assert.throws(() => planVoiceMerge(p, [source]), /唯一/)
})
