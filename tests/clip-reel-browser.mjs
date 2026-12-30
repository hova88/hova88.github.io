import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtemp, rm, readFile, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { once } from 'node:events'
import { chromium } from 'playwright'
import { server } from '../scripts/serve.mjs'
import { parseProject } from '../clip/project.js'
import { pack, unpack } from '../clip/kit.js'
import { mainCuts } from '../clip/model.js'

const dir = await mkdtemp(join(tmpdir(), 'clip-ink-'))
const file = (name) => join(dir, name)
const site = server()
let browser
try {
  site.listen(0, '127.0.0.1')
  await once(site, 'listening')
  const url = process.env.CLIP_URL || 'http://127.0.0.1:' + site.address().port + '/clip/'
  browser = await chromium.launch({
    executablePath: process.env.CHROMIUM || '/usr/bin/chromium',
    args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream']
  })
  const p = await browser.newPage({ viewport: { width: 1440, height: 900 } })
  p.setDefaultTimeout(21000)
  const issues = []
  p.on('pageerror', (e) => issues.push(e.message))
  p.on('request', (r) => {
    if (/^https?:/.test(r.url()) && (new URL(r.url()).origin !== new URL(url).origin || r.method() !== 'GET'))
      issues.push(r.method() + ' ' + r.url())
  })
  const click = (id) => p.click('#' + id)
  const wait = (s) => p.waitForSelector(s)
  const closed = () => p.waitForSelector('#modal', { state: 'hidden' })
  const lane = (id) => p.locator('.lane.' + id + ' .cut')
  const save = async (id, name) => {
    const pending = p.waitForEvent('download')
    await click(id)
    await (await pending).saveAs(file(name))
    return readFile(file(name))
  }
  const project = async () => {
    await click('project')
    return parseProject((await save('saveProject', 'edit.clip.json')).toString())
  }
  const tracks = async (n) => {
    assert.deepEqual(
      await Promise.all(['V1', 'CC', 'T1', 'A1', 'A2', 'A3', 'A4'].map((t) => lane(t).count())),
      n
    )
  }
  // The long prologue is a direct, optional edit, including the same
  // cue timing and art slots used by the downloadable rehearsal project.
  const fetched = []
  const watch = (request) => {
    if (request.url().includes('/letter/')) fetched.push(request.url())
  }
  p.on('request', watch)
  await p.goto(url + '?source=prologue')
  await wait('#screen .T1')
  assert.equal(await p.locator('#screen .CC').count(), 0)
  await p.locator('#shuttle').evaluate((el) => {
    el.value = 7
    el.dispatchEvent(new Event('input'))
  })
  await wait('#screen .CC')
  await tracks([17, 24, 3, 17, 1, 0, 0])
  assert.equal(await p.innerText('#programLength'), '00:01:12:00')
  assert.equal(await p.innerText('#fileStats').then((s) => s.includes('1920')), true)
  const letter = await project()
  assert.equal(letter.project.script.split('\n').filter(Boolean).length, 24)
  assert.equal(letter.assets.length, 18)
  assert(letter.assets.every((a) => a.demo))
  assert.equal(fetched.filter((x) => x.endsWith('.mp4')).length, 17)
  fetched.length = 0
  // The default landing page must be a functioning multi-track edit.
  const media = []
  const watchDefault = (request) => {
    if (/\.(?:mp4|m4a)$/.test(request.url())) media.push(new URL(request.url()).pathname)
  }
  p.on('request', watchDefault)
  await p.goto(url)
  await wait('#screen .CC')
  await wait('#screen .T1')
  await tracks([11, 20, 4, 11, 1, 0, 0])
  assert.equal(await p.innerText('#projectName'), '浪客行 · 重读')
  assert.equal(await p.innerText('#programLength'), '00:00:45:10')
  assert.equal(media.length, 12)
  assert(media.every((name) => /\/read(?:[0-9]+\.mp4|-score\.m4a)$/.test(name)))
  p.off('request', watchDefault)
  await click('reelPlay')
  await p.waitForFunction(() => +document.getElementById('shuttle').value > 12)
  await click('run')
  await click('reelRecord')
  await wait('#timedPaper')
  assert.equal(await p.locator('#voiceDialog').getAttribute('data-state'), 'ready')
  // Join the very first three cues by changing only a breathing mark.
  // The start of the sentence must remain visible on its third fragment.
  await click('timedMode')
  const original = await p.inputValue('#voiceScript')
  await p.fill('#voiceScript', original.replace('连把刀都没有。', '连把刀都没有，'))
  await click('timedMode')
  await p.selectOption('#timedRange', '1')
  await p.click('#timedLines [data-index="2"]')
  assert.equal(await p.textContent('#timedLines .inPhrase'), '这张画上，连把刀都没有，可我老觉得，刚刚有一刀，从他眼前过去了。')
  assert.equal(await p.textContent('#timedLines .speaking'), '从他眼前过去了。')
  await click('timedMode')
  await p.fill('#voiceScript', original)
  await click('timedMode')
  await p.selectOption('#timedRange', '4')
  await p.click('#timedLines [data-index="18"]')
  const phraseTime = await p.innerText('#timedClock')
  assert.equal(phraseTime, '00:00:39:05')
  assert.equal(await p.textContent('#timedLines .inPhrase'), '可看到这张画，我倒想让他俩在海边再多待一会儿。')
  assert.equal(await p.textContent('#timedLines .speaking'), '我倒想让他俩')
  await click('timedJoin')
  assert.equal(await p.locator('#timedLines .inPhrase').count(), 0)
  assert.equal(await p.innerText('#timedClock'), phraseTime)
  await click('timedJoin')
  await click('timedPick')
  assert.equal(await p.inputValue('#pickFirst'), '19')
  assert.equal(await p.inputValue('#pickLast'), '19')
  await p.click('#timedLines [data-index="19"]', { modifiers: ['Shift'] })
  assert.equal(await p.inputValue('#pickLast'), '20')
  await click('timedJoin')
  assert.equal(await p.inputValue('#pickFirst'), '19')
  assert.equal(await p.inputValue('#pickLast'), '20')
  await click('timedPick')
  assert.equal(await p.innerText('#timedClock'), phraseTime)
  await click('close')
  await closed()
  const reading = await project()
  assert.equal(reading.assets.length, 12)
  assert.equal(reading.project.script.split('\n').length, 20)
  assert.equal(reading.project.clips.filter((c) => c.track === 'CC' && c.anchor).length, 20)
  assert.equal(reading.project.duckDb, 9)
  // Stop on the line heard during rehearsal. No take, no time changes.
  await click('reelRecord')
  await wait('#timedPaper')
  await p.selectOption('#timedRange', '2')
  await p.click('#timedLines [data-index="6"]')
  const birdTime = await p.innerText('#timedClock')
  const retakeList = [
    '重读 · 补录清单',
    '试读 1×\t24 fps\t全卷 20 句\t补录 1 句',
    '全卷编号\t全卷时间\t节\t节内编号\t节内时间\t镜号\t帧数\t节名\t口播稿',
    '@7\t00:00:13,083\t2\t@4\t00:00:06,250\t#3\t28\t谁敢招他\t哎，它敢。'
  ].join('\n')
  await click('timedPick')
  await p.setInputFiles('#pickListFile', {
    name: 'retakes.txt', mimeType: 'text/plain', buffer: Buffer.from(retakeList)
  })
  await wait('#retakeStrip')
  await click('timedPick')
  await click('timedPlay')
  await click('timedEdit')
  await wait('#newWording')
  assert.equal(await p.inputValue('#newWording'), '哎，它敢。')
  assert.equal(await p.isChecked('#linkWording'), true)
  await p.fill('#newWording', '  ')
  assert.equal(await p.isDisabled('#keepWording'), true)
  await p.fill('#newWording', '嘿，它就敢。')
  assert.equal(await p.innerText('#wordingCC'), '字幕　嘿，它就敢。')
  await click('keepWording')
  assert.equal(await p.innerText('#timedClock'), birdTime)
  assert.equal(await p.innerText('#timedLines .speaking'), '嘿，它就敢。')
  assert.equal(await p.locator('#voiceDialog').getAttribute('data-state'), 'ready')
  await click('timedPick')
  await click('timedEdit')
  await p.fill('#newWording', '这句取消')
  await p.press('#newWording', 'Escape')
  await p.waitForSelector('#wording', { state: 'hidden' })
  assert.equal(await p.inputValue('#pickFirst'), '7')
  assert.equal(await p.inputValue('#pickLast'), '7')
  await click('close')
  await closed()
  await click('reelRecord')
  await wait('#timedPaper')
  await click('timedPick')
  await wait('#retakeStrip')
  assert.match(await p.textContent('#retakeChoice'), /嘿，它就敢。/)
  await click('close')
  await closed()
  const expected = structuredClone(reading.project)
  expected.script = original.replace('哎，它敢。', '嘿，它就敢。')
  expected.clips.find((c) => c.text === '哎，它敢。').text = '嘿，它就敢。'
  assert.deepEqual((await project()).project, expected)
  await click('undo')
  assert.deepEqual((await project()).project, reading.project)
  await click('redo')
  assert.deepEqual((await project()).project, expected)
  await click('undo')
  // The older example is still addressable by name and usable in saved projects.
  await p.goto(url + '?source=ink')
  await wait('#screen .CC')
  assert.deepEqual(fetched, [])
  p.off('request', watch)
  await tracks([8, 8, 3, 8, 1, 0, 0])
  assert.equal(await p.innerText('#projectName'), '浪客行 · 预言')
  assert.equal(await p.innerText('#programLength'), '00:00:27:00')
  await click('reelPlay')
  await p.waitForFunction(() => +document.getElementById('shuttle').value > 9)
  await click('run')
  await lane('T1').first().click()
  await wait('#titleSeal')
  assert.equal(await p.inputValue('#titleSeal'), '预言')
  await p.fill('#titleSeal', '一二三四五')
  await p.press('#titleSeal', 'Tab')
  assert.equal(await p.inputValue('#titleSeal'), '一二三四')
  await p.click('#textFlow button:first-child')
  assert(await p.isHidden('#titleSeal'))
  await p.click('#textFlow button:last-child')
  assert.equal(await p.inputValue('#titleSeal'), '一二三四')
  const before = (await project()).project
  assert.equal(before.clips.find((c) => c.track === 'T1').seal, '一二三四')
  await p.click('[data-pane=audio]')
  assert.equal(await p.inputValue('#duckDb'), '9')
  await p.selectOption('#duckDb', '12')
  await click('undo')
  assert.equal(await p.inputValue('#duckDb'), '9')
  await p.click('[data-pane=library]')
  await click('reelRecord')
  await wait('#timedPaper')
  assert.match(await p.innerText('#timedPaper'), /十七岁/)
  assert.equal(await p.innerText('#timedCount'), '1 / 8')
  await click('timedPlay')
  await click('timedPlay')
  await click('close')
  await closed()
  console.log('Ink reel, transport, seal editing, preview and fader history verified.')

  // A silent WAV marks the exact take interval, so the measured change
  // in the exported signal can only come from the score's volume curve.
  const renderMix = async (name, from, muted = false) => {
    const download = p.waitForEvent('download')
    await p.evaluate(
      async ({ from, muted }) => {
        const { wavHeader } = await import('./recording.js')
        const voice = new File([wavHeader(96000, 48000), new Uint8Array(192000)], 'take.wav', {
          type: 'audio/wav'
        })
        const music = new File([await (await fetch('ink-score.m4a')).blob()], 'score.m4a', {
          type: 'audio/mp4'
        })
        const assets = [music, voice].map((file) => ({ file, music: true, audio: true }))
        const audio = { src: 0, gain: 100, fadeIn: 0, fadeOut: 0 }
        const clips = [
          { id: 1, track: 'V1', at: 0, len: 120, gap: true },
          { ...audio, id: 2, track: 'A2', at: 0, len: 120, asset: 0 },
          { ...audio, id: 3, track: 'A4', at: 24, len: 48, asset: 1 }
        ]
        const p = { fps: 24, width: 320, height: 180, duckDb: 9, muted: { A4: muted }, clips }
        const worker = new Worker('render.js', { type: 'module' })
        try {
          const blob = await new Promise((resolve, reject) => {
            worker.onerror = (e) => reject(Error(e.message))
            worker.onmessage = ({ data }) => {
              if (data.error) reject(Error(data.error))
              if (data.result) resolve(new Blob([data.result], { type: 'video/mp4' }))
            }
            worker.postMessage({ p, from, to: 120, width: 320, height: 180, assets })
          })
          const a = document.createElement('a')
          a.href = URL.createObjectURL(blob)
          a.download = 'mix.mp4'
          a.click()
        } finally {
          worker.terminate()
        }
      },
      { from, muted }
    )
    await (await download).saveAs(file(name))
  }
  const pcm = (path) => {
    const out = execFileSync(
      'ffmpeg',
      ['-loglevel', 'error', '-i', path, '-t', '5', '-ac', '1', '-ar', '48000', '-f', 'f32le', 'pipe:1'],
      { maxBuffer: 2e6 }
    )
    return new Float32Array(out.buffer, out.byteOffset, out.byteLength / 4)
  }
  const ref = pcm('clip/ink-score.m4a')
  function measure(name, from, lo, hi, expected) {
    const audio = pcm(file(name))
    let r = 0,
      a = 0,
      m = 0
    for (let t = Math.round(lo * 48000); t < Math.round(hi * 48000); t++) {
      const y = audio[t - from * 2000]
      r += ref[t] ** 2
      a += y * y
      m += ref[t] * y
    }
    const db = 10 * Math.log10(a / r)
    const sync = m / Math.sqrt(r * a)
    assert(Math.abs(db - expected) < 0.35, name + ' ' + lo + 's level ' + db)
    assert(sync > 0.95, name + ' ' + lo + 's correlation ' + sync)
  }
  await renderMix('duck.mp4', 0)
  measure('duck.mp4', 0, 0.08, 0.7, 0)
  measure('duck.mp4', 0, 1.05, 2.9, -9)
  measure('duck.mp4', 0, 3.6, 4.95, 0)
  await renderMix('range.mp4', 36)
  measure('range.mp4', 36, 1.6, 2.9, -9)
  measure('range.mp4', 36, 3.6, 4.95, 0)
  await renderMix('muted.mp4', 0, true)
  measure('muted.mp4', 0, 1.05, 2.9, 0)
  console.log('Mixed AAC decoded in sync, -9 dB only over active take, range and mute verified.')

  const pictures = []
  for (const [i, k] of [2, 4, 6, 4, 7, 5].entries()) {
    const img = await readFile(new URL('../clip/ink' + k + '.jpg', import.meta.url))
    pictures.push({ path: '画集/图 ' + (i + 1) + '.jpg', file: new Blob([img]) })
  }
  const zip = file('test-album.zip')
  await writeFile(zip, new Uint8Array(await (await pack(pictures)).arrayBuffer()))
  const album = async () => {
    await p.setInputFiles('#reelPages', zip)
    await wait('#albumPlay:enabled')
    assert.equal(await p.innerText('#albumTotal'), '3 / 8 镜')
  }
  await album()
  await wait('#albumCount.streamed')
  const proof = await save('albumProof', 'pages.zip')
  assert(proof.length < 24 * 1024 ** 2)
  const pages = await unpack([new File([proof], 'pages.zip')])
  assert.equal(pages.length, 3)
  assert.deepEqual(
    pages.map((p) => p.path.slice(0, 9)),
    ['Shot-0003', 'Shot-0005', 'Shot-0006']
  )
  for (const entry of pages) {
    assert.equal(entry.file.type, 'image/jpeg')
    const b = Buffer.from(await entry.file.arrayBuffer())
    assert.equal(b.readUInt16BE(), 0xffd8)
    assert(!b.includes(Buffer.from('画集')))
  }
  assert.equal(await p.innerText('#albumTotal'), '3 / 8 镜')
  await click('albumClear')
  assert(await p.isDisabled('#albumProof'))
  assert(await p.isDisabled('#albumApply'))
  await click('albumSequence')
  assert.equal(await p.innerText('#albumTotal'), '6 / 8 镜')
  await click('close')
  await closed()
  await tracks([8, 8, 3, 8, 1, 0, 0])
  await album()
  await click('albumAnalyse')
  await wait('#albumApply:enabled')
  assert.match(await p.innerText('#albumNote'), /跳过 1 张/)
  await p.click('#albumImages button:first-child')
  await wait('#albumPlay:enabled')
  await p.selectOption('#albumMove', 'detail')
  await p.locator('#albumZoom').evaluate((el) => {
    el.value = 156
    el.dispatchEvent(new Event('input'))
  })
  const rect = await p.locator('#albumCanvas').boundingBox()
  const x = rect.x + rect.width / 2,
    y = rect.y + rect.height / 2
  await p.mouse.move(x, y)
  await p.mouse.down()
  await p.mouse.move(x - 58, y + 32, { steps: 4 })
  await p.mouse.up()
  const focus = [Number(await p.inputValue('#albumX')), Number(await p.inputValue('#albumY'))]
  assert(focus[0] > 50 && focus[1] < 50, focus.join('/'))
  await click('albumPlay')
  await p.waitForFunction(() => Number(document.querySelector('#albumFrame').value) > 3)
  await click('albumPlay')
  await click('albumApply')
  await closed()
  await wait('.V1.stillPage[data-ready=true]')
  await tracks([8, 8, 3, 5, 1, 3, 0])
  const mapped = (await project()).project
  const spans = (q) => mainCuts(q).map(({ at, len }) => [at, len])
  assert.deepEqual(spans(mapped), spans(before))
  const first = mainCuts(mapped)[2]
  assert(first.still && first.fill && first.motion[1].f === first.len - 1)
  assert.deepEqual([first.motion[1].x, first.motion[1].y], focus)
  assert.equal(first.motion[1].scale, 156)
  assert.equal(mapped.script, before.script)
  assert.equal(mapped.clips.find((c) => c.track === 'T1').seal, '一二三四')
  await click('undo')
  await tracks([8, 8, 3, 8, 1, 0, 0])
  await click('redo')
  await tracks([8, 8, 3, 5, 1, 3, 0])
  await click('project')
  await click('saveKit')
  await save('kitSave', 'work.clip.zip')
  await click('close')
  await p.setInputFiles('#file', file('work.clip.zip'))
  await wait('#restore:enabled')
  await click('restore')
  await closed()
  await tracks([8, 8, 3, 5, 1, 3, 0])
  const reloaded = (await project()).project
  assert.deepEqual(spans(reloaded), spans(before))
  assert.equal(reloaded.clips.filter((c) => c.track === 'CC' && c.anchor).length, 8)
  console.log(
    'Local album, duplicate check, nonadjacent cuts, attached CC, motion, undo and portable reload verified.'
  )

  // A new media selection on a sample must not clear a recording.
  await p.goto(url + '?source=ink')
  await wait('#reelRecord')
  await click('reelRecord')
  await wait('#timedPaper')
  await p.selectOption('#voiceDelay', '0')
  await click('startMic')
  await wait('#voiceDialog[data-state=running]')
  await p.waitForTimeout(800)
  await click('stopMic')
  await wait('#voiceDialog[data-state=review]')
  await click('putTake')
  await wait('.A4 .cut')
  assert.match(await p.innerText('#duckHint'), /A4.*A2/)
  await p.setInputFiles('#file', 'clip/ink0.mp4')
  await wait('#trim:not([hidden])')
  await click('editTab')
  await wait('#compose:not([hidden])')
  await tracks([8, 8, 3, 8, 1, 0, 1])
  const after = await project()
  assert.equal(after.project.duckDb, 9)
  assert.equal(after.project.demo, undefined)
  assert.equal(after.assets.filter((a) => a.take).length, 1)
  console.log('Fake microphone only, protected take on import, saved ducking setting.')
  await p.setViewportSize({ width: 390, height: 844 })
  await p.goto(url + '?source=ink')
  await wait('#reelSwap')
  await album()
  for (const [width, height] of [
    [390, 844],
    [320, 568],
    [844, 390],
    [834, 1194],
    [1280, 720]
  ]) {
    await p.setViewportSize({ width, height })
    const issues = await p.locator('#albumDesk').evaluate((el) => {
      const tiles = Array.from(el.querySelectorAll('#albumImages button'), (e) => e.getBoundingClientRect())
      const overlap = tiles.some((a, i) =>
        tiles.some(
          (b, j) =>
            i < j &&
            Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 &&
            Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1
        )
      )
      return { overflow: el.scrollWidth - el.clientWidth > 1, overlap }
    })
    assert.deepEqual(issues, { overflow: false, overlap: false }, width + 'px gallery')
  }
  await click('close')
  await closed()
  await p.setViewportSize({ width: 1440, height: 900 })
  const delayed = '**/ink6.mp4'
  await p.route(delayed, (route) => route.abort())
  await p.goto(url + '?source=ink')
  await wait('#reelRetry')
  await p.unroute(delayed)
  await click('reelRetry')
  await wait('#screen .CC')
  await tracks([8, 8, 3, 8, 1, 0, 0])
  let release
  const barrier = new Promise((r) => {
    release = r
  })
  await p.route(delayed, async (route) => {
    await barrier
    await route.continue().catch(() => {})
  })
  await p.goto(url + '?source=ink', { waitUntil: 'domcontentloaded' })
  await wait('#reelSkip')
  await click('reelSkip')
  release()
  await p.unroute(delayed)
  await wait('#noMedia')
  await p.waitForTimeout(220)
  assert(await p.isHidden('#reelLoading'))
  assert.equal(await lane('V1').count(), 0)
  assert.deepEqual(issues, [])
  console.log('Mobile fit, failure recovery, cancel, no uploads and no page errors.')
} finally {
  await browser?.close()
  site.close()
  await rm(dir, { recursive: true, force: true })
}
