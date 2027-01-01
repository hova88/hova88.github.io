import assert from 'node:assert/strict'
import test from 'node:test'
import { textEntry } from '../clip/art.js'
import { pack, unpack } from '../clip/kit.js'
import { musicEnvelope } from '../clip/model.js'
import { parseProject, serialize } from '../clip/project.js'

function fixture(shots = 1) {
  const clip = {
    src: 0,
    x: 50,
    y: 50,
    scale: 100,
    opacity: 100,
    gain: 100,
    fadeIn: 0,
    fadeOut: 0,
    len: 48
  }
  const clips = Array.from({ length: shots }, (_, i) => ({
    ...clip,
    id: i + 1,
    track: 'V1',
    at: i * clip.len,
    asset: 0
  }))
  clips.push({ ...clip, id: shots + 1, track: 'A4', at: 0, len: shots * clip.len, asset: 1 })
  const project = { clips, muted: {}, fps: 24, width: 1920, height: 1080, duckDb: 9 }
  const sources = [
    { file: new File(['video'], 'v.mp4'), duration: 2, width: 1920, height: 1080 },
    { file: new File(['voice'], '旁白.wav'), duration: shots * 2, audio: true, music: true }
  ]
  return { doc: JSON.parse(serialize(project, sources)), sources }
}

test('a compact or indented kit with explicit zero ducking opens and resaves with ducking off', async () => {
  const { doc, sources } = fixture(1200)
  doc.project.duckDb = 0
  for (const spaces of [0, 2]) {
    const json = JSON.stringify(doc, null, spaces)
    const archive = await pack([
      { path: 'Start.clip.json', file: new Blob([json]) },
      ...sources.map(({ file }) => ({ file, path: 'Media/' + file.name }))
    ])
    const [manifest] = await unpack([new File([archive], 'edit.zip')])
    const { project } = parseProject(await manifest.file.text())
    assert.equal(project.clips.length, 1201)
    assert.equal(musicEnvelope(project), undefined)
    const saved = serialize(project, sources)
    assert.equal(Object.hasOwn(JSON.parse(saved).project, 'duckDb'), false)
    assert.deepEqual(parseProject(saved).project, project)
  }
})

test('only supported numeric ducking settings are accepted, and older schema rules still apply', () => {
  const { doc, sources } = fixture()
  for (const db of [6, 9, 12, 15]) {
    doc.project.duckDb = db
    const { project } = parseProject(JSON.stringify(doc))
    assert.equal(project.duckDb, db)
    assert.equal(musicEnvelope(project)(24), 10 ** (-db / 20))
  }
  for (const value of [null, false, '0', -1, 1, 80]) {
    doc.project.duckDb = value
    assert.throws(() => parseProject(JSON.stringify(doc)), /duckDb/)
  }
  doc.project.duckDb = 0
  assert.equal(JSON.parse(serialize(doc.project, sources)).version, 'clip/4')
  assert.equal(doc.project.duckDb, 0)
  doc.version = 'clip/6'
  assert.throws(() => parseProject(JSON.stringify(doc)), /duckDb/)
})

test('invalid project data reports the affected part without exposing raw content', () => {
  const { doc } = fixture()
  const parse = () => parseProject(JSON.stringify(doc))
  assert.throws(() => parseProject('{"script":"private note"'), (e) =>
    /JSON/.test(e.message) && !e.message.includes('private note')
  )
  assert.throws(() => parseProject('null'), /工程/)
  assert.throws(() => parseProject('{"version":"clip/99"}'), /版本/)
  doc.project.clips[1].len += 2
  assert.throws(parse, /片段 2.*时长/)
  doc.project.clips[1] = null
  assert.throws(parse, /片段 2/)
  doc.assets[1].duration = -1
  assert.throws(parse, /素材 2/)
})

test('a caption may precede its shot, and broken links identify its location in the file', () => {
  const { doc } = fixture()
  const cc = { ...textEntry(3, 'CC', 0, 48, '台词'), anchor: 1 }
  doc.project.clips.unshift(cc)
  assert.deepEqual(parseProject(JSON.stringify(doc)).project.clips[0], cc)
  cc.len++
  assert.throws(() => parseProject(JSON.stringify(doc)), /片段 1.*字幕链接/)
})

test('review notes survive a shorter cut and are optional in older documents', () => {
  const { doc, sources } = fixture()
  delete doc.project.duckDb
  const old = serialize(doc.project, sources)
  assert.equal(parseProject(old).project.reviewNotes, undefined)
  const notes = [
    { at: 0, text: '确认开头', done: true },
    { at: 604800 * doc.project.fps, text: '音'.repeat(160), done: false }
  ]
  const saved = serialize({ ...doc.project, reviewNotes: notes }, sources)
  assert.equal(JSON.parse(saved).version, JSON.parse(old).version)
  assert.deepEqual(parseProject(saved).project.reviewNotes, notes)
})

test('review notes reject duplicate frames, invalid entries and oversized lists', () => {
  const { doc } = fixture()
  const note = { at: 0, text: '试听', done: false }
  const notes = Array.from({ length: 500 }, (_, at) => ({ ...note, at }))
  const parse = (reviewNotes) => {
    doc.project.reviewNotes = reviewNotes
    return parseProject(JSON.stringify(doc)).project.reviewNotes
  }
  assert.deepEqual(parse(notes), notes)
  for (const value of [
    null,
    {},
    [null],
    [...notes, { ...note, at: 500 }],
    [note, note],
    ...[
      { at: -1 },
      { at: 0.5 },
      { at: 604800 * doc.project.fps + 1 },
      { text: 1 },
      { text: '音'.repeat(161) },
      { text: 'a\nb' },
      { text: 'a\rb' },
      { done: 'false' },
      { done: undefined }
    ].map((patch) => [{ ...note, ...patch }])
  ])
    assert.throws(() => parse(value), /审片笔记/)
})
