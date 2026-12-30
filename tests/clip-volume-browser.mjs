// Long book workflow test. The source is generated geometry, the capture
// device is Chromium's fake device, and no media leaves the browser.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtemp, readFile, writeFile, rm } from 'node:fs/promises'
import { once } from 'node:events'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium } from 'playwright'
import { server } from '../scripts/serve.mjs'
import { makeMobi } from './clip-book-fixtures.mjs'
import { parseProject } from '../clip/project.js'
import { textEntry } from '../clip/art.js'
import { wavHeader } from '../clip/recording.js'
import { asSrt } from '../clip/subtitles.js'
import { captionRange } from '../clip/sections.js'

const site = server()
const dir = process.env.CAPTURE || (await mkdtemp(join(tmpdir(), 'clip-volume-')))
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
    Array.from({ length: 18 }, (_, i) => {
      const cv = document.createElement('canvas')
      cv.width = i === 5 ? 472 : 360
      cv.height = 600
      const ctx = cv.getContext('2d')
      ctx.fillStyle = '#fff'
      ctx.fillRect(0, 0, cv.width, cv.height)
      ctx.fillStyle = '#202a40'
      if (i === 0 || i === 5 || i === 17) ctx.fillRect(0, 0, cv.width, cv.height)
      else {
        ctx.fillRect(0, 0, cv.width, 226)
        ctx.fillRect(4, 235, 160, 363)
        ctx.fillRect(173, 235, 183, 177)
        ctx.fillRect(173, 422, 183, 176)
      }
      ctx.fillStyle = '#9c6d47'
      ctx.fillRect(50 + i, 20 + i, 114, 100)
      ctx.fillStyle = '#b77c51'
      ctx.font = 'bold 52px serif'
      ctx.fillText('P' + (i + 1), 48, 192)
      return cv.toDataURL('image/jpeg', 0.96).split(',')[1]
    })
  )
  await writeFile(
    book,
    makeMobi({
      images: images.map((d) => Buffer.from(d, 'base64')),
      markup: images.map((_, i) => '<img recindex="' + (i + 1) + '">').join('')
    })
  )
  await p.goto(url + '?source=comic&layout=volume')
  await wait('#comicStart')
  await p.setInputFiles('#bookFile', book)
  await wait('#volumeForm')
  await pick('volumeBinding', 'pair')
  await pick('volumePace', 'each')
  await hit('volumeFind')
  await wait('#volumeApply')
  assert.equal(await p.locator('#widthProof button[data-turn]').count(), 1)
  await p.locator('#widthProof button[data-turn="6"]').click()
  assert.equal(await p.inputValue('#volumeTurn'), '6')
  await fill('volumeRange', '1-4')
  assert(await p.isDisabled('#volumeGo'))
  await fill('volumeRange', '1-18')
  await capture('widths')
  await hit('volumeGo')
  await wait('#panels:visible')
  await wait('#autoPanels:enabled')
  const count = await p.inputValue('#panelNumber')
  assert.equal(count, '1')
  const staged = +(await p.getAttribute('#panelNumber', 'max'))
  assert(staged > 30)
  await hit('nextSheet')
  await wait('#autoPanels:enabled')
  assert.equal(await p.inputValue('#pageL'), '3')
  assert.equal(await p.inputValue('#pageR'), '2')
  await fill('panelNumber', staged)
  await wait('#autoPanels:enabled')
  await hit('prevSheet')
  await wait('#autoPanels:enabled')
  await hit('volumeMode')
  await fill('volumeRange', '1-18,1-18,1-18,1-18')
  await hit('volumeGo')
  await hit('volumePause')
  await wait('#volumeProgress')
  await hit('volumeCancel')
  await hit('volumeExit')
  assert.equal(+(await p.getAttribute('#panelNumber', 'max')), staged)
  await hit('volumeMode')
  await fill('volumeRange', '6-7')
  await pick('volumeMerge', 'replace')
  await hit('volumeGo')
  await wait('#panels')
  assert.equal(await p.getAttribute('#panelNumber', 'max'), '5')
  await hit('panelUndo')
  await wait('#autoPanels:enabled')
  assert.equal(+(await p.getAttribute('#panelNumber', 'max')), staged)
  await pick('paperMatte', 'blur')
  await pick('pageMotion', 'gentle')
  await pick('bookFormat', '1920x1080')
  await hit('commitPages')
  await wait('.V1.stillPage[data-ready=true]')
  await wait('#turnPage:enabled')
  await hit('turnPage')
  await pick('cameraPreset', 'in')
  const seed = await project('small.clip.json')
  assert.equal(seed.project.clips.length, staged)
  assert.equal(seed.project.clips[0].angle, 90)
  assert(seed.project.clips.every((c) => c.matte === 'blur'))
  const turned = seed.project.clips.find((c) => c.page === 6)
  assert(turned.motion.every((k) => k.angle === 90))
  const all = new Set(seed.project.clips.flatMap((c) => [c.page, c.spread?.page]).filter(Boolean))
  assert.equal(all.size, 18)
  console.log(
    'Verified turn candidates, RTL pair order, scan cancellation and draft undo on',
    staged,
    'shots.'
  )
  const root = JSON.parse(await readFile(file('small.clip.json'), 'utf8'))
  const base = seed.project.clips.find((c) => c.spread)
  const { motion, ...still } = base
  const video = Array.from({ length: 1000 }, (_, i) => ({ ...still, id: i + 1, at: i * 72, len: 72 }))
  const lines = video.map((v, i) => ({
    ...textEntry(i + 1001, 'CC', v.at, 72, '句 ' + (i + 1), 4),
    anchor: v.id
  }))
  const q = root.project
  q.width = 512
  q.height = 288
  q.fps = 24
  q.clips = [...video, ...lines]
  q.script = lines.map((l) => l.text + '。').join('\n')
  q.markers = [
    { name: '前段', at: 0 },
    { name: '试读区间', at: 125 },
    { name: '尾段', at: 175 }
  ]
  await writeFile(file('large.clip.json'), JSON.stringify(root))
  await open('large.clip.json', [book])
  await hit('shotGuide')
  await wait('#shotRows button')
  assert.equal(await p.locator('#shotRows button').count(), 12)
  await p.fill('#shotQuery', 'P' + base.spread.page)
  assert.match(await p.innerText('#shotCount'), /1000 镜/)
  await p.fill('#shotQuery', '@993')
  await p.press('#shotQuery', 'Enter')
  assert.equal(await p.inputValue('#shuttle'), String(992 * 72))
  await p.keyboard.press('j')
  await p.fill('#shotQuery', '句 999')
  await p.press('#shotQuery', 'Enter')
  assert.equal(await p.inputValue('#shuttle'), String(998 * 72))
  await hit('shotGuide')
  await p.check('#zoomToPart')
  await p.locator('#chapterLinks button[data-at="125"]').click()
  assert.equal(await p.inputValue('#shuttle'), '125')
  assert(Number(await p.inputValue('#magnify')) > 1000)
  await p.keyboard.press('0')
  assert.equal(await p.inputValue('#magnify'), '1')
  await p.keyboard.press('Shift+z')
  assert(Number(await p.inputValue('#magnify')) > 1000)
  assert.equal(await p.inputValue('#shuttle'), '125')
  await hit('fitAll')
  await hit('shotGuide')
  await p.uncheck('#zoomToPart')
  await p.fill('#shotQuery', '1')
  await p.press('#shotQuery', 'Enter')
  assert.equal(await p.inputValue('#shuttle'), '0')
  console.log('Verified bounded shot picker, page, shot, subtitle search and mid-shot marker jumps.')
  const visible = async () => p.locator('#clips .cut').count()
  assert((await visible()) < 20)
  const lane = await p.locator('.lane.V1').boundingBox()
  for (const share of [0.52, 0.68, 0.31, 0.78, 0.45]) {
    const x = Math.floor(lane.x + lane.width * share)
    await p.mouse.click(x, lane.y + 0.76 * lane.height)
    const id = +(await p.getAttribute('.lane.V1 .primaryCut', 'data-id'))
    assert.equal(id, Math.floor((1000 * (x - lane.x)) / lane.width) + 1)
  }
  await p.keyboard.press('z')
  await p.waitForFunction(
    () => document.querySelector('.lane.V1 .primaryCut').getBoundingClientRect().width > 200
  )
  await p.evaluate(() => (document.getElementById('scroll').scrollLeft = Number.MAX_SAFE_INTEGER))
  await wait('.lane.V1 [data-id="1000"]')
  assert((await visible()) < 40)
  await p.keyboard.press('0')
  await capture('long', 'body')
  console.log(
    'Verified 1,000 cuts, 1,000 anchored captions, five mouse picks, zoom and final cut visibility.'
  )
  await hit('quickRecord')
  await wait('#timedPaper')
  await pick('timedRange', '2')
  assert(await p.isChecked('#timedStop'))
  await hit('timedPlay')
  await wait('#voiceDialog[data-state=rehearsing]')
  await p.waitForTimeout(360)
  await hit('timedPlay')
  assert.equal(await p.innerText('#timedClock'), '00:00:05:05')
  await pick('voiceDelay', '0')
  await hit('startMic')
  await wait('#voiceDialog[data-state=running]')
  await p.waitForTimeout(240)
  await hit('pauseMic')
  await wait('#voiceDialog[data-state=paused]')
  const paused = await p.innerText('#timedClock')
  await p.waitForTimeout(220)
  assert.equal(await p.innerText('#timedClock'), paused)
  await hit('pauseMic')
  await wait('#voiceDialog[data-state=review]')
  const wav = await save('saveTake', 'voice.wav')
  assert.equal(wav.readUInt32LE(24), 48000)
  assert.equal((wav.length - 44) / 2, 100000)
  assert.equal(await p.inputValue('#takeAt'), '125')
  await p.locator('#listenTake').evaluate((audio) => {
    audio.currentTime = 1
  })
  await p.waitForFunction(() => document.getElementById('timedClock').textContent === '00:00:06:05')
  await hit('putTake')
  await wait('.A4 .cut')
  const changed = (await project('review.clip.json')).project
  const take = changed.clips.find((c) => c.track === 'A4')
  assert.equal(take.at, 125)
  assert.equal(take.len, 50)
  assert.equal(changed.script, q.script)
  assert.deepEqual(
    changed.clips.filter((c) => c.track === 'CC'),
    lines
  )
  console.log(
    'Verified sample-bounded pause, review and automatic stop at frame 175 without changing subtitles.'
  )

  // A diagnostic ramp proves a range starts at its own first sample even
  // when it is inside an existing long WAV. The end is exclusive.
  const n = 48000 * 10
  const pcm = Buffer.alloc(n * 2)
  for (let i = 0; i < n; i++) pcm.writeInt16LE((i % 16000) - 8000, i * 2)
  const wave = Buffer.concat([Buffer.from(wavHeader(n, 48000)), pcm])
  await writeFile(file('index.wav'), wave)
  root.assets.push({
    name: 'index.wav',
    size: wave.length,
    offset: null,
    music: true,
    demo: false,
    image: false,
    audio: true,
    width: 0,
    height: 0,
    duration: 10
  })
  q.clips.push({
    id: 2001,
    track: 'A2',
    asset: 1,
    at: 0,
    len: 240,
    src: 0,
    x: 50,
    y: 50,
    scale: 100,
    gain: 100,
    opacity: 100,
    fadeIn: 0,
    fadeOut: 0
  })
  await writeFile(file('mixed.clip.json'), JSON.stringify(root))
  await open('mixed.clip.json', [book, file('index.wav')])
  await p.evaluate(() => {
    window.showSaveFilePicker = async () =>
      (await navigator.storage.getDirectory()).getFileHandle('range.mov', { create: true })
  })
  await hit('deliver')
  await pick('renderRange', 'continuous')
  await pick('batchLast', '1')
  assert(await p.isHidden('#batchCaptions'))
  const part = (await save('saveSRT', 'joined.srt')).toString()
  assert.equal(part.trim(), asSrt(captionRange(lines, 0, 175), 24).trim())
  await pick('renderRange', 'custom')
  await p.fill('#renderIn', '125f')
  for (const invalid of ['05:09:xx', '125f', '1f', '123000f']) {
    await p.fill('#renderOut', invalid)
    assert(await p.isDisabled('#bounce'))
    assert(await p.isDisabled('#streamOut'))
    assert(await p.isDisabled('#saveSRT'))
  }
  await p.fill('#renderOut', '00:00:07:07')
  assert(await p.isEnabled('#bounce'))
  const precise = (await save('saveSRT', 'precise.srt')).toString()
  assert.equal(precise.trim(), asSrt(captionRange(lines, 125, 175), 24).trim())
  await pick('renderRange', 'chapter-1')
  const srt = (await save('saveSRT', 'range.srt')).toString()
  assert.equal(srt.trim(), asSrt(captionRange(lines, 125, 175), 24).trim())
  await pick('movieFormat', 'mov')
  await capture('export')
  await hit('streamOut')
  await wait('#savedName')
  const dl = p.waitForEvent('download')
  await p.evaluate(async () => {
    const f = await (await (await navigator.storage.getDirectory()).getFileHandle('range.mov')).getFile()
    const a = document.createElement('a')
    a.href = URL.createObjectURL(f)
    a.download = 'range.mov'
    a.click()
  })
  await (await dl).saveAs(file('range.mov'))
  const metadata = JSON.parse(
    execFileSync('ffprobe', ['-loglevel', 'error', '-show_streams', '-of', 'json', file('range.mov')])
  ).streams
  assert.equal(+metadata.find((s) => s.codec_type === 'video').nb_frames, 50)
  const samples = execFileSync('ffmpeg', [
    '-v',
    'error',
    '-i',
    file('range.mov'),
    '-map',
    '0:a',
    '-f',
    's16le',
    '-'
  ])
  assert.equal(samples.length, 100000 * 4)
  let delta = 0
  for (let i = 0; i < 100000; i++)
    delta = Math.max(delta, Math.abs(samples.readInt16LE(4 * i) - pcm.readInt16LE((250000 + i) * 2)))
  assert(delta <= 1, 'Wrong audio segment, max error ' + delta)
  console.log('Verified 50 MOV frames, 100,000 absolute audio samples and zero-based clipped SRT.')
  assert.deepEqual(errors, [])
} finally {
  await browser?.close()
  site.close()
  if (!process.env.CAPTURE) await rm(dir, { recursive: true, force: true })
}
