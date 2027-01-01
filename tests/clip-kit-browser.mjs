// End-to-end test. Local drawings and Chromium's fake microphone only.
import assert from 'node:assert/strict'
import { mkdtemp, readFile, writeFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { once } from 'node:events'
import { chromium } from 'playwright'
import { server } from '../scripts/serve.mjs'
import { makeMobi } from './clip-book-fixtures.mjs'
import { parseProject } from '../clip/project.js'
import { pack, unpack } from '../clip/kit.js'
import { textEntry } from '../clip/art.js'
import { captionRange } from '../clip/sections.js'
import { asSrt } from '../clip/subtitles.js'

const site = server()
const dir = await mkdtemp(join(tmpdir(), 'clip-kit-'))
const path = (name) => join(dir, name)
let browser
try {
  site.listen(0, '127.0.0.1')
  await once(site, 'listening')
  const url = process.env.CLIP_URL || 'http://127.0.0.1:' + site.address().port + '/clip/'
  browser = await chromium.launch({
    executablePath: process.env.CHROMIUM || '/usr/bin/chromium',
    args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream']
  })
  const p = await browser.newPage({ viewport: { width: 1536, height: 920 } })
  p.setDefaultTimeout(30000)
  const issues = []
  p.on('pageerror', (e) => issues.push(e.message))
  p.on('request', (r) => {
    if (/^https?:/.test(r.url()) && (new URL(r.url()).origin !== new URL(url).origin || r.method() !== 'GET'))
      issues.push(r.method() + ' ' + r.url())
  })
  const wait = (s) => p.waitForSelector(s)
  const click = (id) => p.click('#' + id)
  const pick = (id, value) => p.selectOption('#' + id, value)
  const fill = async (id, value) => {
    await p.fill('#' + id, value)
    await p.press('#' + id, 'Tab')
  }
  const save = async (id, name) => {
    const pending = p.waitForEvent('download')
    await click(id)
    await (await pending).saveAs(path(name))
    return readFile(path(name))
  }
  const saveProject = async () => {
    await click('project')
    return JSON.parse((await save('saveProject', 'edit.clip.json')).toString())
  }
  const images = await p.evaluate(() =>
    Array.from({ length: 8 }, (_, i) => {
      const cv = document.createElement('canvas')
      cv.width = i >= 6 ? 480 : 355
      cv.height = 600
      const ctx = cv.getContext('2d')
      ctx.fillStyle = '#fff'
      ctx.fillRect(0, 0, cv.width, cv.height)
      ctx.fillStyle = '#284768'
      if (i === 6) {
        // The first two frames should be red then blue after a clockwise turn.
        ctx.fillRect(0, 0, 196, 291)
        ctx.fillStyle = '#377d41'
        ctx.fillRect(210, 0, 270, 600)
        ctx.fillStyle = '#af2636'
        ctx.fillRect(0, 300, 196, 300)
      } else if (i < 7) ctx.fillRect(0, 0, cv.width, cv.height)
      ctx.fillStyle = '#122232'
      ctx.fillRect(20 + i, 34, 20, 18)
      return cv.toDataURL('image/png').split(',')[1]
    })
  )
  const book = makeMobi({
    images: images.map((s) => Buffer.from(s, 'base64')),
    markup: images.map((_, i) => '<img recindex="' + (i + 1) + '">').join('')
  })
  const prefix = 'Clip-' + book.length + '-001-of-001'
  const saveZip = async (name, entries) => {
    const data = await pack(entries.map(([path, bytes]) => ({ path, file: new Blob([bytes]) })))
    await writeFile(path(name), Buffer.from(await data.arrayBuffer()))
  }
  await saveZip(prefix + '.zip', [[prefix + '.bin', book]])
  await p.goto(url + '?source=comic')
  await wait('#comicStart')
  const picker = p.waitForEvent('filechooser')
  await click('startVolume')
  await (await picker).setFiles(path(prefix + '.zip'))
  await wait('#volumeForm')
  await pick('volumePace', 'each')
  await click('volumeFind')
  await wait('#volumeApply')
  await click('volumeApply')
  assert.equal(await p.inputValue('#volumeTurn'), '7')
  assert.equal(await p.locator('[data-turn="8"]').getAttribute('aria-pressed'), 'false')
  await fill('volumeRange', '7')
  await click('volumeGo')
  await wait('#autoPanels:enabled')
  assert.match(await p.innerText('#volumeSummary'), /3 镜.*1 张转正/)
  assert(await p.locator('#paper').evaluate((c) => c.width > c.height))
  const png = await save('savePanelPng', 'panel.png')
  assert(png.readUInt32BE(16) > png.readUInt32BE(20))
  await pick('bookFormat', '1920x1080')
  await click('commitPages')
  await wait('.V1.stillPage[data-ready=true]')
  await click('editCrop')
  await wait('#cropApply:enabled')
  assert(await p.locator('#cropPage').evaluate((c) => c.width > c.height))
  await p.click('#story summary')
  await click('storyAdd')
  await click('cropReset')
  await click('storyAdd')
  assert.equal(await p.locator('.storyRow').count(), 2)
  await click('storyApply')
  const divided = await saveProject()
  assert.equal(divided.project.clips.length, 4)
  assert.equal(divided.project.clips.at(-1).angle, 90)
  await click('undo')
  await click('editCrop')
  await wait('#cropApply:enabled')
  await click('cropApply')
  const data = await saveProject(),
    q = data.project
  assert.deepEqual(
    q.clips.map((c) => c.angle),
    [90, 90, 90]
  )
  assert(q.clips[0].crop[1] < q.clips[1].crop[1])
  q.name = 'Fixture'
  const lines = ['甲', '乙', '丙']
  const captions = lines.map((s, i) => ({ ...textEntry(11 + i, 'CC', i * 24, 24, s), anchor: q.clips[i].id }))
  q.clips.forEach((c, i) => {
    c.at = i * 24
    c.len = 24
  })
  q.clips.push(...captions)
  q.markers = [
    { at: 0, name: '01 A' },
    { at: 34, name: 'B' }
  ]
  q.script = lines.join('\n')
  const raw = JSON.stringify(data)
  parseProject(raw)
  await saveZip('duo.zip', [
    ['Chapters/Other.clip.json', raw],
    ['Media/' + data.assets[0].name, book],
    ['Start.clip.json', raw]
  ])
  const load = async (name) => {
    await p.goto(url + '?source=comic')
    await wait('#comicStart')
    await p.setInputFiles('#file', path(name))
    await wait('#restore:enabled')
    assert(await p.isHidden('#pickRefs'))
    if (name === 'duo.zip') {
      assert.equal(await p.locator('#kitProject option:checked').textContent(), 'Start.clip.json')
      assert.equal(await p.locator('#kitProject option').count(), 2)
    }
    await click('restore')
    await wait('.V1.stillPage[data-ready=true]')
  }
  await load('duo.zip')
  const retakes = [
    '试读稿　补录清单',
    '试读 1.00×\t24 fps\t全卷 3 句\t补录 2 句',
    '全卷编号\t全卷时间\t节\t节内编号\t节内时间\t镜号\t帧数\t节名\t口播稿',
    '@1\t00:00:00,000\t01\t@1\t00:00:00,000\t#001\t24\t01 A\t甲。',
    '@3\t00:00:02,000\t02\t@1\t00:00:00,583\t#003\t24\tB\t丙。'
  ].join('\r\n')
  const setList = (s) =>
    p.setInputFiles('#pickListFile', { name: 'queue.txt', mimeType: 'text/plain', buffer: Buffer.from(s) })
  await click('quickRecord')
  if (await p.isHidden('#timedPaper')) await click('timedMode')
  await click('timedPick')
  await setList(retakes)
  await wait('#retakeStrip')
  await click('nextRetake')
  assert.equal(await p.inputValue('#pickFirst'), '3')
  await setList(retakes.replace('丙。', '丁。'))
  await wait('#voiceStatus.error')
  assert.equal(await p.inputValue('#pickLast'), '3')
  await fill('pickFirst', '1')
  assert.equal(await p.inputValue('#pickLast'), '1')
  await pick('retakeChoice', '2')
  assert.equal(await p.inputValue('#pickFirst'), '3')
  assert.equal(await p.inputValue('#pickLast'), '3')
  await click('timedPlay')
  assert(await p.isHidden('#retakeStrip'))
  await click('timedPlay')
  await click('close')
  async function record(first, last, partial = false) {
    await click('quickRecord')
    if (await p.isHidden('#timedPaper')) await click('timedMode')
    await click('timedPick')
    await fill('pickFirst', first)
    await fill('pickLast', last)
    await pick('voiceDelay', '0')
    await click('startMic')
    await wait('#voiceDialog[data-state=running]')
    if (partial) {
      await p.waitForTimeout(230)
      await click('stopMic')
    }
    await wait('#voiceDialog[data-state=review]')
  }
  await record('1', '3')
  await click('putTake')
  await wait('.A4 .cut')
  await record('2', '2')
  assert(await p.isDisabled('#putTake'))
  assert(await p.isDisabled('#takeAt'))
  assert.equal((await save('saveTake', 'retake.wav')).length, 96044)
  await p.check('#replaceVoice')
  await click('putTake')
  const count = (n) => p.waitForFunction((n) => document.querySelectorAll('.A4 .cut').length === n, n)
  await count(3)
  await click('quickRecord')
  if (await p.isHidden('#timedPaper')) await click('timedMode')
  await click('timedPick')
  await wait('#retakeStrip')
  assert.match(await p.locator('#retakeChoice option').nth(1).textContent(), /✓/)
  await click('clearRetakes')
  assert(await p.isHidden('#retakeStrip'))
  await click('close')
  await click('undo')
  await count(1)
  await click('redo')
  await count(3)
  const saved = await saveProject()
  const lane = (d) =>
    d.project.clips
      .filter((c) => c.track === 'A4')
      .sort((a, b) => a.at - b.at)
      .map((c) => [c.at, c.len, c.src])
  assert.deepEqual(lane(saved), [
    [0, 24, 0],
    [24, 24, 0],
    [48, 24, 2]
  ])
  assert.deepEqual(saved.project.markers, q.markers)
  assert.equal(saved.project.script, q.script)
  await record('1', '3', true)
  assert(await p.isDisabled('#putTake'))
  assert(await p.isHidden('#replaceRow'))
  await click('close')
  await click('project')
  await click('saveKit')
  const bytes = await save('kitSave', 'packed.zip')
  const media = await unpack([new File([bytes], 'packed.zip')])
  assert.equal(media.filter((e) => e.path.endsWith('.wav')).length, 2)
  assert.equal(media.filter((e) => e.path.endsWith('.mobi')).length, 1)
  await load('packed.zip')
  assert.deepEqual(lane(await saveProject()), lane(saved))
  await p.evaluate(() => (window.showDirectoryPicker = async () => navigator.storage.getDirectory()))
  await click('deliver')
  await pick('renderRange', 'chapters')
  await pick('quality', '720')
  await click('streamOut')
  await wait('#savedInfo')
  assert.match(await p.innerText('#savedInfo'), /2 个 MP4.*2 份/)
  const output = await p.evaluate(async () => {
    const dir = await navigator.storage.getDirectory()
    const files = {}
    for await (const folder of dir.values()) {
      if (folder.kind !== 'directory' || !folder.name.includes('分章')) continue
      for await (const f of folder.values()) {
        const file = await f.getFile()
        if (f.name.endsWith('.srt')) files[f.name] = await file.text()
        else {
          const vid = document.createElement('video')
          vid.src = URL.createObjectURL(file)
          await new Promise((resolve, reject) => {
            vid.onloadedmetadata = resolve
            vid.onerror = reject
          })
          files[f.name] = Math.round(vid.duration * 24)
          URL.revokeObjectURL(vid.src)
        }
      }
    }
    return files
  })
  for (const [key, a, b] of [
    ['01 A', 0, 34],
    ['02 B', 34, 72]
  ]) {
    assert.equal(output[key + '.mp4'], b - a)
    assert.equal(output[key + '.srt'], asSrt(captionRange(captions, a, b), 24))
  }
  assert.deepEqual(issues, [])
  console.log(
    'Local split ZIP, upright crops, archive restore, precise retakes, undo and chapter MP4 + SRT verified.'
  )
} finally {
  await browser?.close()
  site.close()
  await rm(dir, { recursive: true, force: true })
}
