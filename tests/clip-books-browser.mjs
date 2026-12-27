// End-to-end book, motion and narration regression. Uses Chromium's synthetic
// microphone with an original test tone. Real devices are never opened.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtemp, writeFile, readFile, rm, copyFile, mkdir } from 'node:fs/promises'
import { once } from 'node:events'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium } from 'playwright'
import { makeMobi, makePdf } from './clip-book-fixtures.mjs'
import { server } from '../scripts/serve.mjs'
import { serialize, parseProject } from '../clip/project.js'
import { parseSubtitles } from '../clip/subtitles.js'
import { end } from '../clip/model.js'
import { wavHeader } from '../clip/recording.js'

const site = server()
const dir = await mkdtemp(join(tmpdir(), 'clip-books-'))
const path = (name) => join(dir, name)
const ff = (...args) => execFileSync('ffmpeg', ['-v', 'error', '-threads', '2', ...args], { maxBuffer: 40e6 })
const png = path('画面2.png'),
  other = path('画面10.png')
const book = path('第 1 卷.pdf'),
  kindle = path('第 2 卷.mobi'),
  locked = path('保护.mobi')
const mic = path('test-signal.wav')
const errors = []
let browser
try {
  await writeFile(book, makePdf())
  ff('-f', 'lavfi', '-i', 'color=yellow:s=1920x1080:d=0.1', '-frames:v', '1', '-threads', '1', png)
  ff('-f', 'lavfi', '-i', 'color=cyan:s=1920x1080:d=0.1', '-frames:v', '1', '-threads', '1', other)
  const images = await Promise.all([other, png].map((f) => readFile(f)))
  await writeFile(kindle, makeMobi({ images }))
  await writeFile(locked, makeMobi({ images, locked: true }))
  // A long enough input to pause and resume without looping.
  const n = 48000 * 16
  const tone = Buffer.alloc(n * 2)
  for (let i = 0; i < n; i++)
    tone.writeInt16LE(Math.round(0x1500 * Math.sin((2 * Math.PI * 677 * i) / 48000)), 2 * i)
  await writeFile(mic, Buffer.concat([Buffer.from(wavHeader(n, 48000)), tone]))
  site.listen(0, '127.0.0.1')
  await once(site, 'listening')
  const url = process.env.CLIP_URL || 'http://127.0.0.1:' + site.address().port + '/clip/'
  browser = await chromium.launch({
    executablePath: process.env.CHROMIUM || '/usr/bin/chromium',
    args: [
      '--use-fake-ui-for-media-stream',
      '--use-fake-device-for-media-stream',
      '--use-file-for-fake-audio-capture=' + mic
    ]
  })
  const p = await browser.newPage({ viewport: { width: 1500, height: 930 } })
  p.setDefaultTimeout(20000)
  p.on('pageerror', (e) => errors.push(e.message))
  p.on('request', (r) => {
    if (/^https?:/.test(r.url()) && (new URL(r.url()).origin !== new URL(url).origin || r.method() !== 'GET'))
      errors.push(r.method() + ' ' + r.url().split('?')[0])
  })
  await p.addInitScript(() => {
    const media = navigator.mediaDevices
    const open = media.getUserMedia.bind(media)
    window.micTracks = []
    media.getUserMedia = async (opts) => {
      if (window.denyMic) throw new DOMException('Permission denied', 'NotAllowedError')
      const stream = await open(opts)
      window.micTracks.push(...stream.getTracks())
      return stream
    }
  })
  const wait = (selector) => p.waitForSelector(selector)
  const click = (id) => p.click('#' + id)
  const select = (id, value) => p.selectOption('#' + id, value)
  const enter = async (selector, text) => {
    await p.fill(selector, String(text))
    await p.press(selector, 'Enter')
  }
  const camera = (key, value) => enter('.cameraProp.' + key + ' input[type=number]', value)
  const save = async (id, name) => {
    const event = p.waitForEvent('download')
    await click(id)
    const item = await event
    await item.saveAs(path(name))
    return item.suggestedFilename()
  }
  const state = async (name) => {
    await click('project')
    await save('saveProject', name)
    return parseProject(await readFile(path(name), 'utf8'))
  }
  const load = async (name, refs = []) => {
    await p.reload()
    await wait('.lane.CC .cut')
    await click('project')
    await p.setInputFiles('#projectFile', path(name))
    if (refs.length) await p.setInputFiles('#refs', refs)
    await wait('#restore:enabled')
    await click('restore')
  }
  const frame = async (name) => {
    await click('snapshot')
    await wait('#save')
    await save('save', name)
    await click('close')
    return readFile(path(name))
  }
  const go = async (n) => {
    await click('pc')
    await p.fill('#jumpTime', n + 'f')
    await click('goTime')
  }
  const comic = new URL(url)
  comic.searchParams.set('source', 'comic')
  await p.goto(comic.href)
  await wait('#comicStart')
  assert(!(await p.locator('.lane.V1 .cut').count()))
  assert(await p.isDisabled('#deliver'))
  assert(
    !(await p.evaluate(() =>
      performance.getEntriesByType('resource').some((r) => /\.(mp4|m4a)$/.test(r.name))
    ))
  )
  await click('startVoice')
  await wait('#voiceScript')
  assert.equal(await p.evaluate(() => window.micTracks.length), 0)
  await click('close')
  const picker = p.waitForEvent('filechooser')
  await click('startBook')
  await (await picker).setFiles(kindle)
  await wait('#paper:visible')
  await click('panelMode')
  assert(await p.isDisabled('#commitPages'))
  await select('panelGrid', '2x2-r')
  await click('panelEarlier')
  await click('panelRemove')
  await click('panelUndo')
  await click('paperNext')
  await wait('#paper:visible')
  const board = await p.locator('#panelInk').boundingBox()
  const dragBox = async (x, y, u, v) => {
    await p.mouse.move(board.x + x * board.width, board.y + y * board.height)
    await p.mouse.down()
    await p.mouse.move(board.x + u * board.width, board.y + v * board.height, { steps: 5 })
    await p.mouse.up()
  }
  await dragBox(0.9, 0.8, 0.3, 0.1)
  await click('panelFull')
  await click('close')
  await click('arrangePages')
  await wait('#paper:visible')
  assert.equal(await p.locator('#panelQueue button').count(), 6)
  await p.fill('#pageSeconds', '1.25')
  await select('pageMotion', 'in')
  await click('commitPages')
  await wait('.V1.stillPage[data-ready=true]')
  const boardProject = await state('panels.clip.json')
  assert.deepEqual(
    boardProject.project.clips.map((c) => c.page),
    [1, 1, 1, 1, 2, 2]
  )
  const panels = boardProject.project.clips
  assert(panels.every((c) => c.motion.length === 2 && c.len === 30))
  assert.deepEqual(
    panels.slice(0, 4).map((c) => c.crop),
    [
      [0.5, 0, 0.5, 0.5],
      [0, 0, 0.5, 0.5],
      [0, 0.5, 0.5, 0.5],
      [0.5, 0.5, 0.5, 0.5]
    ]
  )
  assert(panels[4].crop.every((n, i) => Math.abs(n - [0.3, 0.1, 0.6, 0.7][i]) < 0.002))
  assert.equal(panels[5].crop, undefined)
  await click('undo')
  await wait('#comicStart')
  await click('redo')
  await wait('.V1.stillPage[data-ready=true]')
  await wait('.pageResolution.upscaled')
  await click('undo')
  await wait('#comicStart')
  await p.click('#pageTiles [data-page="2"]')
  await p.dragAndDrop('#pageTiles [data-page="2"]', '.lane.V1')
  await wait('.V1.stillPage[data-ready=true]')
  assert.equal(await p.evaluate(() => document.querySelector('.V1.stillPage').shot.page), 2)
  console.log(
    'Verified clean comic route, no sample media or auto mic, right-to-left panels, cross-page selection, reorder, draft and undo.'
  )
  const root = path('黑白1-37')
  const padded = Math.max(...images.map((b) => b.length))
  for (const [n, image] of images.entries()) {
    const chapter = join(root, n ? '第 10 卷' : '第 2 卷')
    await mkdir(chapter, { recursive: true })
    await writeFile(join(chapter, '1.png'), Buffer.concat([image, Buffer.alloc(padded - image.length)]))
  }
  await p.reload()
  await wait('#comicStart')
  await p.setInputFiles('#bookDirectory', root)
  await wait('#paper:visible')
  assert.match(await p.innerText('#paperName'), /^第 2 卷/)
  await click('commitPages')
  await wait('.V1.stillPage[data-ready=true]')
  await select('bookChoice', '1')
  await wait('#pageTiles img[src]')
  await click('arrangePages')
  await wait('#paper:visible')
  assert.match(await p.innerText('#paperName'), /^第 10 卷/)
  await click('commitPages')
  await p.waitForFunction(() => document.querySelectorAll('.lane.V1 .cut').length === 2)
  const library = await state('volumes.clip.json')
  assert.deepEqual(
    library.assets.map((a) => a.folder),
    ['第 2 卷', '第 10 卷']
  )
  const previous = await frame('chapter-10.png')
  await p.reload()
  await wait('#comicStart')
  await click('project')
  await p.setInputFiles('#projectFile', path('volumes.clip.json'))
  await wait('#pickRefFolder')
  await p.setInputFiles('#refFolder', root)
  await wait('#restore:enabled')
  await click('restore')
  await wait('.V1.stillPage[data-ready=true]')
  await click('nextCut')
  await wait('.V1.stillPage[data-ready=true]')
  assert.deepEqual(await frame('chapter-restored.png'), previous)
  console.log('Verified natural volume order and a whole-folder relink for same-name, same-size image files.')
  await p.goto(url)
  await wait('.lane.CC .cut')
  await p.setInputFiles('#bookFile', locked)
  await p.waitForFunction(() => document.getElementById('pageStatus').textContent.includes('加密'))
  assert(!(await p.isEnabled('#arrangePages')))
  await p.setInputFiles('#bookFile', [other, png])
  await wait('#paper:visible')
  assert.match(await p.innerText('#paperName'), /^画面2.png/)
  await save('downloadPage', 'original.png')
  assert.deepEqual(await readFile(path('original.png')), await readFile(png))
  await select('bookFormat', 'page')
  await click('everyPage')
  await click('commitPages')
  await wait('.V1.stillPage[data-ready=true]')
  assert.equal(await p.locator('.lane.V1 .cut').count(), 2)
  await frame('image.png')
  function pixels(name) {
    return ff('-i', name, '-pix_fmt', 'rgb24', '-f', 'rawvideo', '-')
  }
  assert(pixels(png).equals(pixels(path('image.png'))), 'A source-sized PNG changed pixels')
  const rect = await p.locator('.V1.stillPage').boundingBox()
  await p.mouse.move(rect.x + 0.35 * rect.width, rect.y + 0.4 * rect.height)
  await p.mouse.wheel(0, -80)
  await p.waitForFunction(
    () => Number(document.querySelector('.cameraProp.scale input[type=number]').value) > 100
  )
  await p.waitForTimeout(250)
  await p.mouse.down()
  await p.mouse.move(rect.x + 0.41 * rect.width, rect.y + 0.5 * rect.height, { steps: 6 })
  await p.mouse.up()
  const shots = await state('test.clip.json')
  assert(shots.project.clips[0].offsetY > 3)
  await load('test.clip.json', [png, other])
  await wait('.V1.stillPage[data-ready=true]')
  console.log(
    'Verified encrypted input rejection, natural ordering, byte-exact source, unchanged PNG pixels, drag and pointer zoom.'
  )
  await click('project')
  await click('newProject')
  await wait('#noMedia')
  await p.click('[data-pane=audio]')
  await click('recordVoice')
  await p.evaluate(() => {
    window.denyMic = true
  })
  await click('startMic')
  await p.waitForFunction(() => document.getElementById('voiceStatus').textContent.includes('没有麦克风权限'))
  await p.evaluate(() => {
    window.denyMic = false
  })
  const script = '夜行列车。\n\n远处亮起了一盏灯。\n灯光落在了第三格。'
  await p.fill('#voiceScript', script)
  await click('close')
  await state('notes.clip.json')
  await load('notes.clip.json')
  await wait('#voiceScript')
  assert.equal(await p.inputValue('#voiceScript'), script)
  assert.equal(await p.evaluate(() => window.micTracks.length), 0)
  await click('checkMic')
  await wait('#voiceDialog[data-state=testing]')
  await p.waitForFunction(() => Number.parseFloat(document.querySelector('#voicePeak').textContent) > -45)
  await click('checkMic')
  assert(await p.evaluate(() => window.micTracks.length === 1 && window.micTracks[0].readyState === 'ended'))
  await select('voiceDelay', '0')
  await click('cueMode')
  await click('startMic')
  await wait('#voiceDialog[data-state=running]')
  await p.waitForTimeout(470)
  await p.keyboard.press('Enter')
  await p.waitForFunction(() => document.querySelector('#cueCountNow').textContent === '2 / 3')
  await click('pauseMic')
  await p.waitForTimeout(160)
  const stamp = await p.innerText('#voiceClock')
  await p.keyboard.press('Enter')
  await p.waitForTimeout(330)
  assert.equal(await p.innerText('#voiceClock'), stamp)
  assert.equal(await p.innerText('#cueCountNow'), '2 / 3')
  await click('pauseMic')
  await p.waitForTimeout(460)
  await click('cueNext')
  await p.waitForFunction(() => document.querySelector('#cueCountNow').textContent === '3 / 3')
  await p.keyboard.press('Backspace')
  await p.waitForTimeout(190)
  await click('cueNext')
  await p.waitForTimeout(550)
  await click('stopMic')
  await wait('#takeReview:visible')
  assert(
    await p.evaluate(
      () => window.micTracks.length === 2 && window.micTracks.every((track) => track.readyState === 'ended')
    )
  )
  assert.match(await p.innerText('#voiceStatus'), /已存入/)
  await save('saveVoiceSRT', 'take.srt')
  const voiceName = await save('saveTake', 'take.wav')
  const wav = await readFile(path('take.wav'))
  await copyFile(path('take.wav'), path(voiceName))
  assert.equal(wav.readUInt32LE(24), 48000)
  assert.equal(wav.readUInt32LE(40), wav.length - 44)
  const voiceFrames = Math.ceil((wav.length - 44) / 4000)
  const srt = parseSubtitles(await readFile(path('take.srt'), 'utf8'))
  assert.equal(srt.length, 3)
  assert.equal(Math.round(srt[2].end * 24), voiceFrames)
  await click('putTake')
  await wait('.lane.A4 .cut')
  await wait('.lane.CC .cut')
  assert.equal(await p.locator('.lane.CC .cut').count(), 3)
  await p.setInputFiles('#file', [book, kindle])
  await wait('#paper:visible')
  assert.equal(await p.inputValue('#sheetTarget'), 'gap')
  await select('voiceFit', 'lines')
  await p.fill('#pageRange', '1-2')
  assert(await p.isDisabled('#commitPages'))
  await p.fill('#pageRange', '1-3')
  await click('panelMode')
  await select('panelGrid', '2x1-r')
  assert(await p.isDisabled('#commitPages'))
  await click('panelFull')
  assert(await p.isEnabled('#commitPages'))
  await click('commitPages')
  await wait('.V1.stillPage[data-ready=true]')
  const placedPanels = (await state('with-panels.clip.json')).project.clips
  assert.deepEqual(
    placedPanels.filter((c) => c.track === 'V1').map((c) => c.at),
    placedPanels.filter((c) => c.track === 'CC').map((c) => c.at)
  )
  assert.equal(placedPanels.filter((c) => c.track === 'A4').length, 1)
  await click('undo')
  await wait('.lane.V1 .gapClip')
  await p.click('[data-pane=books]')
  await click('arrangePages')
  await wait('#paper:visible')
  await select('voiceFit', 'lines')
  await p.fill('#pageRange', '1-3')
  await select('bookFormat', '1920x1080')
  await click('commitPages')
  await wait('.V1.stillPage[data-ready=true]')
  const aligned = await state('dialogue.clip.json')
  const cc = aligned.project.clips.filter((c) => c.track === 'CC')
  const cuts = aligned.project.clips.filter((c) => c.track === 'V1')
  assert.deepEqual(
    cuts.map((c) => c.at),
    cc.map((c) => c.at)
  )
  assert.equal(end(cuts.at(-1)), voiceFrames)
  assert(cc.every((c) => c.fixed))
  assert.equal(aligned.assets.length, 2)
  // Seek faster than a full PDF render. The first paint after each seek
  // must already be the right page, never a blank or the previous page.
  await p.waitForFunction(() =>
    [1, 2, 3].every((i) => document.querySelector('#pageTiles [data-page="' + i + '"] img')?.naturalWidth)
  )
  const preview = await p.evaluate(
    (times) => {
      const slider = document.getElementById('shuttle')
      return [2, 1, 2, 1, 0].map((i) => {
        slider.value = times[i]
        slider.dispatchEvent(new Event('input', { bubbles: true }))
        const cv = document.querySelector('.V1.stillPage')
        const rgba = cv.getContext('2d').getImageData(4, 4, 1, 1).data
        return cv.shot.page === i + 1 && rgba[i] > 210 && rgba[3] === 255
      })
    },
    cuts.map((c) => c.at)
  )
  assert(preview.every(Boolean), 'A fast scrub flashed or showed the wrong page')
  await wait('.V1.stillPage[data-ready=true]')
  console.log(
    'Verified immediate first paint from local posters when scrubbing, followed by full resolution.'
  )
  console.log(
    'Verified permissions, level test, standalone script, 48 kHz narration, pause/resume, undo markers, SRT and frame-matched page cuts.'
  )
  const initialHeight = await p.evaluate(() => document.querySelector('.V1.stillPage').height)
  await camera('scale', 900)
  await p.waitForFunction((h) => document.querySelector('.V1.stillPage')?.height > h, initialHeight)
  await camera('scale', 100)
  // Add an independent region from the base page and a second book in PiP.
  await click('editCrop')
  const area = await wait('#cropArea:visible')
  const r = await area.boundingBox()
  assert(Math.abs(r.width / r.height - 2 / 3) < 0.002)
  await p.mouse.move(r.x + 0.1 * r.width, r.y + 0.18 * r.height)
  await p.mouse.down()
  await p.mouse.move(r.x + 0.86 * r.width, r.y + 0.44 * r.height, { steps: 10 })
  await p.mouse.up()
  await click('ratioProject')
  await click('cropDetail')
  await wait('.G1.stillPage[data-ready=true]')
  await click('cameraKey')
  await camera('x', 4)
  await camera('angle', -10)
  await p.click('.cameraKeys button:last-child')
  await camera('scale', 62)
  await camera('angle', 7)
  assert.equal(await p.locator('.motionRail button').count(), 2)
  await p.click('.cameraKeys button:first-child')
  await p.selectOption('#bookChoice', { label: '第 2 卷.mobi' })
  await wait('#pageTiles [data-page="1"] img[src]')
  await click('arrangePages')
  await wait('#paper:visible')
  await save('downloadPage', 'embedded.png')
  assert.deepEqual(await readFile(path('embedded.png')), images[1])
  await select('sheetTarget', 'V2')
  await p.fill('#pageSeconds', '0.333')
  await click('commitPages')
  await wait('.V2.stillPage[data-ready=true]')
  await click('quickText')
  await p.fill('#layerText', '第一话')
  await p.locator('.lane.A4 .cut').first().click()
  await go(8)
  await click('split')
  assert.equal(await p.locator('.lane.A4 .cut').count(), 2)
  await go(0)
  const saved = await state('edited.clip.json')
  const detail = saved.project.clips.find((c) => c.track === 'G1')
  assert(detail.crop[2] < 1 && detail.crop[3] < 1)
  assert.deepEqual(
    detail.motion.map((k) => k.f),
    [0, detail.len - 1]
  )
  const vo = saved.project.clips.filter((c) => c.track === 'A4')
  assert.equal(vo[1].src, 8 / 24)
  assert.equal(end(vo[1]), voiceFrames)
  assert.equal(saved.assets.length, 3)
  // Simulate the folder chosen by the user with a new private directory.
  // This exercises real streaming file writes without opening a system picker.
  await p.evaluate(async () => {
    const root = await navigator.storage.getDirectory()
    window.dest = await root.getDirectoryHandle('backup-test', { create: true })
    window.showDirectoryPicker = async () => window.dest
  })
  await click('project')
  await click('backupVoice')
  await p.waitForFunction(() => document.querySelector('#backupDetails')?.textContent.includes('已备份至'))
  const backup = await p.evaluate(async (voiceName) => {
    const dirs = []
    for await (const v of window.dest.values()) dirs.push(v)
    const dir = dirs[0]
    const files = []
    for await (const item of dir.values()) files.push(item.name)
    const read = async (name) => (await dir.getFileHandle(name)).getFile()
    const original = await read(voiceName)
    const result = await crypto.subtle.digest('SHA-256', await original.arrayBuffer())
    return {
      files,
      raw: [...new Uint8Array(result)],
      json: await (await read('Project.clip.json')).text(),
      lines: await (await read('Script.txt')).text(),
      srt: await (await read('Subtitles.srt')).text()
    }
  }, voiceName)
  assert.deepEqual(
    backup.files.sort(),
    ['Project.clip.json', 'Script.txt', 'Subtitles.srt', voiceName].sort()
  )
  assert.equal(backup.lines, script)
  assert.equal(parseSubtitles(backup.srt).length, 3)
  assert.deepEqual(parseProject(backup.json), saved)
  assert.deepEqual(backup.raw, [...new Uint8Array(await crypto.subtle.digest('SHA-256', wav))])
  await click('close')
  const original = await frame('preview.png')
  await load('edited.clip.json', [book, kindle])
  for (const lane of ['V1', 'G1', 'V2']) await wait('.' + lane + '.stillPage[data-ready=true]')
  for (const lane of ['T1', 'CC', 'A4']) await wait('.lane.' + lane + ' .cut')
  assert((await frame('reopened.png')).equals(original), 'Page, title or camera changed on reopening')
  await click('quickRecord')
  await select('voiceDelay', '0')
  await click('cueMode')
  await p.fill('#cueFirst', '3')
  await p.fill('#cueLast', '1')
  await click('startMic')
  assert.match(await p.innerText('#voiceStatus'), /指定本次录制范围/)
  await p.fill('#cueFirst', '2')
  await p.fill('#cueLast', '2')
  await click('startMic')
  await wait('#voiceDialog[data-state=running]')
  assert.equal(await p.innerText('#cuePaper .current'), '远处亮起了一盏灯。')
  assert.equal(await p.innerText('#cueCountNow'), '1 / 1')
  await p.waitForTimeout(330)
  await click('stopMic')
  await wait('#takeReview:visible')
  assert(await p.isDisabled('#putTake'))
  await p.selectOption('#takeAt', String(voiceFrames))
  assert.match(await p.innerText('#takeAt option:checked'), /最后一段口播/)
  await save('saveVoiceSRT', 'part.srt')
  const part = parseSubtitles(await readFile(path('part.srt'), 'utf8'))
  assert.deepEqual(
    part.map((c) => c.text),
    ['远处亮起了一盏灯。']
  )
  assert(await p.isEnabled('#putTake'))
  console.log(
    'Verified selected-line recording, append position and streaming backup with a byte-exact original WAV shared by split clips.'
  )
  await click('close')
  await p.click('[data-pane=audio]')
  await click('takeLibrary')
  await wait('.voiceCard')
  assert.equal(await p.locator('.voiceCard').count(), 2)
  await click('close')
  await click('deliver')
  assert.equal(await p.innerText('#actualSize'), '1920 × 1080')
  await click('bounce')
  await p.waitForSelector('#save', { timeout: 120000 })
  await save('save', 'episode.mp4')
  await click('close')
  const movie = path('episode.mp4')
  const probe = JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-show_streams', '-of', 'json', movie]))
  assert.equal(Number(probe.streams[0].nb_frames), voiceFrames)
  assert.equal(probe.streams[0].width, 1920)
  assert.equal(probe.streams[0].height, 1080)
  assert.equal(probe.streams[1].sample_rate, '48000')
  const out = ff('-i', movie, '-vn', '-ac', '1', '-ar', '48000', '-f', 'f32le', '-')
  const samples = new Float32Array(out.buffer, out.byteOffset, out.length / 4)
  function power(hz, from, len) {
    let c = 0,
      s = 0
    for (let n = from; n < from + len; n++) {
      c += samples[n] * Math.cos((2 * Math.PI * hz * n) / 48000)
      s += samples[n] * Math.sin((2 * Math.PI * hz * n) / 48000)
    }
    return Math.hypot(c, s) / len
  }
  for (const at of [4800, 17200, samples.length - 10500]) {
    const voice = power(677, at, 4000)
    assert(voice > 0.03 && voice > 12 * power(977, at, 4000), 'Voice missing near sample ' + at)
  }
  const frames = ff('-i', movie, '-an', '-vf', 'scale=320:180', '-pix_fmt', 'rgb24', '-f', 'rawvideo', '-')
  function rgb(f, x, y) {
    const i = ((f * 180 + y) * 320 + x) * 3
    return [...frames.subarray(i, i + 3)]
  }
  for (const [i, c] of cuts.entries()) {
    for (const at of [c.at, end(c) - 1]) assert(rgb(at, 159, 8)[i] > 200, 'Wrong page at ' + at)
  }
  // Exercise the actual direct-to-file path with a real OPFS writer. Require
  // pixel and PCM identity after decoding in a separate implementation.
  await p.evaluate(() => {
    window.showSaveFilePicker = async (opts) => {
      window.masterType = opts.types[0].accept
      window.masterName = opts.suggestedName
      return (await navigator.storage.getDirectory()).getFileHandle('proof.mov', { create: true })
    }
  })
  await click('deliver')
  assert.equal(await p.inputValue('#movieFormat'), 'mp4')
  await select('movieFormat', 'mov')
  assert.equal(await p.innerText('#movieType'), 'MOV')
  assert(await p.isHidden('#bounce'))
  assert(await p.isHidden('#bitrate'))
  await select('movieFormat', 'mp4')
  assert(await p.isVisible('#bounce'))
  assert(await p.isVisible('#bitrate'))
  await select('movieFormat', 'mov')
  await click('streamOut')
  await p.waitForSelector('#savedName', { timeout: 120000 })
  assert(await p.isHidden('#viewSaved'))
  assert.equal(await p.innerText('#savedName'), 'proof.mov')
  assert.match(await p.evaluate(() => window.masterName), /\.mov$/)
  assert.deepEqual(await p.evaluate(() => window.masterType), { 'video/quicktime': ['.mov'] })
  const direct = p.waitForEvent('download')
  await p.evaluate(async () => {
    const root = await navigator.storage.getDirectory()
    const file = await (await root.getFileHandle('proof.mov')).getFile()
    const link = document.createElement('a')
    link.download = file.name
    link.href = URL.createObjectURL(file)
    link.click()
  })
  const master = path('proof.mov')
  await (await direct).saveAs(master)
  await click('close')
  const [rgbTrack, pcmTrack] = JSON.parse(
    execFileSync('ffprobe', ['-v', 'error', '-show_streams', '-of', 'json', master])
  ).streams
  assert.equal(rgbTrack.codec_name, 'qtrle')
  assert.equal(rgbTrack.pix_fmt, 'rgb24')
  assert.equal(Number(rgbTrack.nb_frames), voiceFrames)
  assert.equal(pcmTrack.codec_name, 'pcm_s16le')
  assert.equal(Number(pcmTrack.nb_frames), voiceFrames * 2000)
  const firstRGB = (input) =>
    ff('-i', input, '-an', '-frames:v', '1', '-pix_fmt', 'rgb24', '-f', 'rawvideo', '-')
  assert(firstRGB(master).equals(firstRGB(path('preview.png'))), 'MOV lost composition pixels')
  const unpacked = ff('-i', master, '-vn', '-ac', '1', '-f', 's16le', '-')
  assert(
    unpacked.subarray(0, wav.length - 44).equals(wav.subarray(44)),
    'MOV changed voice samples across a split'
  )
  assert(!unpacked.subarray(wav.length - 44).some(Boolean), 'Expected silence to the end of the last frame')
  console.log('Verified lossless MOV against composed RGB pixels and original split microphone PCM.')
  const inset = rgb(0, 270, 38)
  assert(inset[0] > 200 && inset[1] > 200 && inset[2] < 60)
  assert(Math.max(...rgb(8, 270, 38)) < 40)
  // Delete only this take's test copy, then verify manual WAV relink.
  await p.evaluate(async (name) => {
    const root = await navigator.storage.getDirectory()
    const library = await root.getDirectoryHandle('clip-voice-v1')
    await library.removeEntry(name)
  }, voiceName)
  await load('edited.clip.json', [book, kindle, path(voiceName)])
  await wait('.lane.A4 .cut')
  assert.deepEqual(errors, [])
  console.log(
    'Verified two books, crop and independent motion, picture-in-picture, title, subtitles, VO split, take library, auto/manual WAV relink, identical PNG, encoded page boundaries and continuous AAC. No uploads.'
  )

  // A low-rate mono fixture keeps this 11-minute regression small on disk.
  // Every 84-second section starts with sound, then goes silent halfway.
  const longVoice = 'VO-20360228-130011-12344321.wav'
  const rate = 8000,
    seconds = 672
  const raw = Buffer.alloc(seconds * rate * 2)
  for (let s = 0; s < seconds; s += 84)
    for (let i = 0; i < 42 * rate; i += 16) raw.writeInt16LE(12000, 2 * (s * rate + i))
  await writeFile(path(longVoice), Buffer.concat([Buffer.from(wavHeader(seconds * rate, rate)), raw]))
  const source = {
    file: { name: longVoice, size: raw.length + 44 },
    duration: seconds,
    music: true,
    take: true,
    audio: true
  }
  for (const parts of [1, 8]) {
    const length = seconds / parts
    const project = {
      name: '长口播',
      fps: 24,
      width: 1920,
      height: 1080,
      muted: {},
      clips: [{ id: 1, track: 'V1', gap: true, at: 0, len: seconds * 24 }]
    }
    for (let j = 0; j < parts; j++)
      project.clips.push({
        id: j + 2,
        track: 'A4',
        asset: 0,
        src: length * j,
        at: length * j * 24,
        len: length * 24,
        gain: 100,
        muted: false,
        fadeIn: 0,
        fadeOut: 0,
        x: 50,
        y: 50,
        opacity: 100,
        scale: 100
      })
    await writeFile(path('long.clip.json'), serialize(project, [source]))
    await load('long.clip.json', [path(longVoice)])
    await p.waitForFunction((count) => {
      const waves = document.querySelectorAll('.lane.A4 .cut canvas')
      if (waves.length !== count) return false
      return [...waves].every((cv) => {
        const ctx = cv.getContext('2d')
        const step = cv.width / (8 / count)
        for (let x = step / 4; x < cv.width; x += step) {
          const hasPeak = (pos) => ctx.getImageData(pos, 14, 5, 1).data.some((v) => v !== 0)
          if (!hasPeak(x) || hasPeak(x + step / 2)) return false
        }
        return true
      })
    }, parts)
    await p.locator('#magnify').fill('48')
    for (const second of [609, 658, 21, 63]) {
      const loud = second % 84 < 42
      await p.evaluate((time) => {
        const scroll = document.getElementById('scroll')
        scroll.scrollLeft =
          (time / 672) * document.getElementById('lines').clientWidth - scroll.clientWidth / 2
      }, second)
      await p.waitForFunction(
        ({ loud }) => {
          const scroller = document.getElementById('scroll')
          const center = scroller.getBoundingClientRect().left + scroller.clientWidth / 2
          const cv = [...document.querySelectorAll('.lane.A4 canvas.voiceWindow')].find((c) => {
            const rect = c.getBoundingClientRect()
            return !c.hidden && rect.left <= center && rect.right > center
          })
          if (!cv || cv.width > scroller.clientWidth + 802) return false
          const rect = cv.getBoundingClientRect()
          const x = Math.floor(((center - rect.left) * cv.width) / rect.width)
          return (
            cv
              .getContext('2d')
              .getImageData(x, 14, 5, 1)
              .data.some((v) => v !== 0) === loud
          )
        },
        { loud }
      )
    }
  }
  assert.deepEqual(errors, [])
  console.log(
    'Verified full and split 11-minute WAV waveforms after relink, 48x zoom and scrolling to both ends.'
  )
} finally {
  await browser?.close()
  site.close()
  await rm(dir, { recursive: true, force: true })
}
