// Only locally generated shapes enter this end-to-end workflow.
import assert from 'node:assert/strict'
import { mkdtemp, readFile, writeFile, rm } from 'node:fs/promises'
import { once } from 'node:events'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium } from 'playwright'
import { server } from '../scripts/serve.mjs'
import { makeMobi } from './clip-book-fixtures.mjs'
import { parseProject } from '../clip/project.js'
import { wavHeader } from '../clip/recording.js'
import { pack } from '../clip/kit.js'
import { textEntry } from '../clip/art.js'

const site = server()
const dir = process.env.CAPTURE || (await mkdtemp(join(tmpdir(), 'clip-paper-')))
const file = (name) => join(dir, name)
const errors = []
let browser
try {
  site.listen(0, '127.0.0.1')
  await once(site, 'listening')
  const url = process.env.CLIP_URL || 'http://127.0.0.1:' + site.address().port + '/clip/'
  browser = await chromium.launch({
    executablePath: process.env.CHROMIUM || '/usr/bin/chromium',
    args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream']
  })
  const p = await browser.newPage({ viewport: { width: 1610, height: 1020 } })
  p.setDefaultTimeout(22000)
  p.on('pageerror', (e) => {
    errors.push(e.message)
    console.error(e)
  })
  p.on('request', (r) => {
    if (/^https?:/.test(r.url()) && (new URL(r.url()).origin !== new URL(url).origin || r.method() !== 'GET'))
      errors.push('unexpected request ' + r.method())
  })
  const wait = (s) => p.waitForSelector(s)
  const pick = (id, v) => p.selectOption('#' + id, v)
  const hit = (id) => p.click('#' + id)
  const fill = async (id, v) => {
    await p.fill('#' + id, String(v))
    await p.press('#' + id, 'Tab')
  }
  const capture = async (name, selector = '#modal') => {
    if (!process.env.CAPTURE) return
    await p.mouse.move(2, 2)
    await p.waitForTimeout(150)
    await p.locator(selector).screenshot({ path: file(name + '.png') })
  }
  const save = async (id, name) => {
    const ev = p.waitForEvent('download')
    await hit(id)
    await (await ev).saveAs(file(name))
    return readFile(file(name))
  }
  const project = async (name) => {
    await hit('project')
    const result = parseProject((await save('saveProject', name)).toString())
    return result
  }
  const open = async (name, refs) => {
    await p.goto(url + '?source=comic')
    await wait('#comicStart')
    await hit('startProject')
    await p.setInputFiles('#projectFile', file(name))
    await wait('#pickRefs')
    await p.setInputFiles('#refs', refs)
    await wait('#restore:enabled')
    await hit('restore')
    await wait('.V1.stillPage[data-ready=true]')
  }
  const book = file('geometry.mobi')
  const images = await p.evaluate(() =>
    Array.from({ length: 9 }, (_, i) => {
      const cv = document.createElement('canvas')
      cv.width = 450
      cv.height = 660
      const ctx = cv.getContext('2d')
      ctx.fillStyle = i === 2 ? '#fff' : i === 3 ? '#555' : '#234162'
      ctx.fillRect(0, 0, 450, 660)
      if (i !== 2 && i !== 3) {
        ctx.fillStyle = '#d69239'
        ctx.fillRect(35, 40 + i * 7, 180, 104)
        ctx.fillStyle = '#fcf2e8'
        ctx.fillRect(94, 160, 48, 326)
        if (!i) {
          ctx.fillStyle = '#fff'
          ctx.fillRect(0, 326, 450, 8)
        }
      }
      return cv.toDataURL('image/jpeg', 0.98).split(',')[1]
    })
  )
  await writeFile(
    book,
    makeMobi({
      images: images.map((x) => Buffer.from(x, 'base64')),
      markup: images.map((x, i) => '<img recindex="' + (i + 1) + '">').join('')
    })
  )
  await p.goto(url + '?source=comic&layout=volume')
  await wait('#comicStart')
  await p.setInputFiles('#bookFile', book)
  await wait('#volumeForm')
  await pick('volumePace', 'whole')
  await fill('volumeTurn', '1')
  await p.click('#volumeSeparators summary')
  await hit('findSeparators')
  await wait('#applySeparators:visible')
  assert.equal(await p.locator('[data-omit]').count(), 2)
  assert.equal(await p.inputValue('#volumeOmit'), '')
  await hit('applySeparators')
  assert.equal(await p.inputValue('#volumeOmit'), '3-4')
  await p.click('[data-omit="3"]')
  assert.equal(await p.inputValue('#volumeOmit'), '4')
  await p.click('[data-omit="3"]')
  await p.check('#volumeChapters')
  await fill('volumeStarts', '3')
  assert(await p.isDisabled('#volumeGo'))
  await fill('volumeStarts', '8')
  await p.click('#volumeGutter summary')
  await hit('gutterUseTurn')
  assert.equal(await p.inputValue('#gutterPages'), '1')
  await capture('order')
  await hit('volumeGo')
  await wait('#panels:visible')
  await wait('#autoPanels:enabled')
  assert.equal(await p.getAttribute('#panelNumber', 'max'), '7')
  await pick('pageMotion', 'gentle')
  await hit('commitPages')
  await wait('.V1.stillPage[data-ready=true]')
  const first = (await project('raw.clip.json')).project
  const cuts = first.clips
  assert.deepEqual(
    cuts.map((c) => c.page),
    [1, 2, 5, 6, 7, 8, 9]
  )
  assert.deepEqual(
    first.markers.map((m) => m.at),
    [cuts[0].at, cuts[2].at, cuts[5].at]
  )
  assert.equal(cuts[0].gutter.axis, 'y')
  assert(cuts[0].motion.every((k) => k.angle === 90))
  await hit('editGutter')
  await wait('#gutterApply:enabled')
  await fill('gutterShift', 57)
  assert(await p.isDisabled('#gutterApply'))
  await fill('gutterShift', 0)
  await hit('gutterResult')
  assert.equal(await p.getAttribute('#gutterResult', 'aria-pressed'), 'true')
  await hit('gutterDrag')
  await p.press('#gutterZoom', 'Shift+ArrowDown')
  await p.press('#gutterZoom', 'ArrowUp')
  assert.equal(await p.inputValue('#gutterShift'), '4')
  const r = await p.locator('#gutterZoom').boundingBox()
  await p.mouse.move(r.x + r.width * 0.7, r.y + r.height * 0.45)
  await p.mouse.down()
  await p.mouse.move(r.x + r.width * 0.7, r.y + r.height * 0.55)
  await p.mouse.up()
  assert(+(await p.inputValue('#gutterShift')) > 4)
  await fill('gutterShift', 9)
  await hit('gutterBefore')
  await hit('gutterBefore')
  await capture('gutter')
  await hit('gutterApply')
  const edited = await project('after.clip.json')
  const g = edited.project.clips[0].gutter
  assert.equal(g.shift, -9 / 450)
  assert.equal(g.axis, 'y')
  await hit('undo')
  assert.deepEqual((await project('before.clip.json')).project.clips[0].gutter, cuts[0].gutter)
  await hit('redo')
  await hit('editGutter')
  await wait('#gutterApply:enabled')
  assert.equal(await p.inputValue('#gutterShift'), '9')
  await hit('gutterReset')
  assert.equal((await project('off.clip.json')).project.clips[0].gutter, undefined)
  assert.equal(JSON.parse(await readFile(file('off.clip.json'))).version, 'clip/4')
  const doc = JSON.parse(await readFile(file('after.clip.json')))
  const q = doc.project
  q.clips.push(
    ...q.clips.map((c, i) => ({
      ...textEntry(100 + i, 'CC', c.at + 3, c.len - 5, '第' + (i + 1) + '镜', 4),
      anchor: c.id
    }))
  )
  q.clips.push({ ...textEntry(200, 'T1', cuts[5].at, cuts[5].len, '尾声') })
  q.script = '自由讲述'
  await writeFile(file('story.clip.json'), JSON.stringify(doc))
  await open('story.clip.json', [book])
  await hit('shotGuide')
  await p.fill('#shotQuery', '@3')
  await hit('guidePace')
  assert.equal(await p.inputValue('#pacePart'), '1')
  await p.click('[data-rate="90"]')
  assert(await p.isDisabled('#paceConfirm'))
  await p.check('#paceConsent')
  assert(await p.isEnabled('#paceConfirm'))
  await capture('pace')
  await p.click('#paceRead summary')
  assert.match(await p.innerText('#paceCount'), /^第 3 句/)
  await hit('paceNext')
  assert.match(await p.innerText('#paceCount'), /^第 4 句/)
  await hit('pacePlay')
  await p.waitForFunction(() => document.getElementById('paceProgress').value > 0.04)
  await hit('pacePlay')
  assert.equal(await p.getAttribute('#pacePlay', 'aria-pressed'), 'false')
  await hit('paceDensest')
  assert.match(await p.innerText('#paceSpoken'), /第[345]镜/)
  await p.click('[data-rate="125"]')
  assert(!(await p.isChecked('#paceConsent')))
  await capture('trial')
  await p.setViewportSize({ width: 360, height: 740 })
  await capture('pace-small')
  assert(await p.locator('#modal').evaluate((d) => d.scrollWidth <= d.clientWidth + 1))
  assert(await p.locator('#paceLength').evaluate((d) => d.scrollWidth <= d.clientWidth + 1))
  await p.setViewportSize({ width: 1610, height: 1020 })
  await hit('paceBack')
  assert.equal(await p.inputValue('#shotQuery'), '@3')
  await hit('guidePace')
  const span = cuts[5].at - cuts[2].at
  await fill('paceLength', '1f')
  assert(await p.isDisabled('#paceConfirm'))
  await fill('paceLength', span + 12 + 'f')
  await p.check('#paceConsent')
  await hit('paceConfirm')
  const shifted = (await project('scaled.clip.json')).project
  assert.equal(shifted.markers[2].at, cuts[5].at + 12)
  assert.equal(shifted.clips.find((c) => c.track === 'T1').at, cuts[5].at + 12)
  assert.deepEqual(shifted.clips[0].gutter, g)
  assert.equal(shifted.script, q.script)
  await hit('undo')
  assert.deepEqual((await project('undo.clip.json')).project.markers, first.markers)
  await open('scaled.clip.json', [book])
  await hit('editGutter')
  await wait('#gutterApply:enabled')
  assert.equal(await p.inputValue('#gutterShift'), '9')
  console.log('Verified divider review, chapter boundaries, spine adjustment, retiming, undo and relink.')
  await hit('close')
  // An independently recorded chapter is brought back without its media.
  const take = 'VO-20220102-003000-00223aaf.wav'
  const audio = new File([wavHeader(48000, 48000), new Uint8Array(96000)], take)
  const q2 = JSON.parse(await readFile(file('scaled.clip.json')))
  const from = q2.project.markers[2].at
  q2.project.clips = q2.project.clips.filter((c) => ['V1', 'CC'].includes(c.track) && c.at >= from)
  for (const c of q2.project.clips) c.at -= from
  q2.project.markers = []
  q2.assets.push({
    music: true,
    take: true,
    audio: true,
    name: take,
    size: audio.size,
    offset: null,
    duration: 1
  })
  q2.project.clips.push({
    id: 7000,
    track: 'A4',
    asset: q2.assets.length - 1,
    at: 6,
    len: 12,
    src: 0.1,
    gain: 82,
    fadeIn: 0.1,
    fadeOut: 0.05,
    opacity: 100,
    x: 50,
    y: 50,
    scale: 100
  })
  const json = JSON.stringify(q2)
  await writeFile(file('recording.clip.json'), json)
  await writeFile(file(take), new Uint8Array(await audio.arrayBuffer()))
  const zip = await pack([
    { path: 'Start.clip.json', file: new Blob([json]) },
    { path: 'Media/' + take, file: audio }
  ])
  await writeFile(file('voice.clip.zip'), new Uint8Array(await zip.arrayBuffer()))
  const merge = async (name) => {
    await hit('project')
    await hit('mergeVoice')
    await p.setInputFiles('#mergeInput', file(name))
  }
  await merge('recording.clip.json')
  await wait('#mergeMissing')
  assert(await p.isDisabled('#mergeCommit'))
  await p.setInputFiles('#mergeWav', file(take))
  await wait('#mergeCommit:enabled')
  await capture('return')
  await hit('mergeCommit')
  await wait('.A4 .cut')
  const joined = (await project('with-take.clip.json')).project
  assert.equal(joined.clips.length, shifted.clips.length + 1)
  assert.deepEqual(joined.markers, shifted.markers)
  const returned = joined.clips.find((c) => c.track === 'A4')
  assert.deepEqual([returned.at, returned.len, returned.src, returned.gain], [from + 6, 12, 0.1, 82])
  await merge('voice.clip.zip')
  await wait('#mergeNote.error')
  assert.match(await p.innerText('#mergeNote'), /重叠/)
  assert(await p.isDisabled('#mergeCommit'))
  await hit('mergeCancel')
  await hit('undo')
  assert.equal((await project('removed.clip.json')).project.clips.length, shifted.clips.length)
  await merge('voice.clip.zip')
  await wait('#mergeCommit:enabled')
  await hit('mergeCommit')
  await wait('.A4 .cut')
  assert.equal(+(await p.inputValue('#shuttle')), from + 6)
  console.log('Verified A4 merge from a matching chapter, missing WAV, ZIP, conflict protection and undo.')
  assert.deepEqual(errors, [])
} finally {
  await browser?.close()
  site.close()
  if (!process.env.CAPTURE) await rm(dir, { recursive: true, force: true })
}
