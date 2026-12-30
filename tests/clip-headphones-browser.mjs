import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { once } from 'node:events'
import { chromium } from 'playwright'
import { server } from '../scripts/serve.mjs'
import { wavHeader } from '../clip/recording.js'

const site = server()
const dir = await mkdtemp(join(tmpdir(), 'clip-cue-'))
const silent = join(dir, 'silence.wav')
const frames = 12 * 48000
await writeFile(silent, Buffer.concat([Buffer.from(wavHeader(frames, 48000)), Buffer.alloc(frames * 2)]))
let browser
try {
  site.listen(0, '127.0.0.1')
  await once(site, 'listening')
  const url = process.env.CLIP_URL || 'http://127.0.0.1:' + site.address().port + '/clip/'
  browser = await chromium.launch({
    executablePath: process.env.CHROMIUM || '/usr/bin/chromium',
    args: [
      '--use-fake-device-for-media-stream',
      '--use-fake-ui-for-media-stream',
      '--use-file-for-fake-audio-capture=' + silent
    ]
  })
  const p = await browser.newPage({ viewport: { width: 1440, height: 900 }, acceptDownloads: true })
  p.setDefaultTimeout(20000)
  const issues = []
  p.on('pageerror', (e) => issues.push(e.message))
  p.on('request', (r) => {
    if (/^https?:/.test(r.url()) && (new URL(r.url()).origin !== new URL(url).origin || r.method() !== 'GET'))
      issues.push(r.url())
  })
  await p.addInitScript(() => {
    window.micRequests = 0
    const get = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices)
    navigator.mediaDevices.getUserMedia = (o) => {
      window.micRequests++
      return get(o)
    }
    // Observe the audio bus delivered to the playback device. No signal
    // is connected to the capture graph or to another destination.
    const connect = AudioNode.prototype.connect
    window.analyzers = []
    AudioNode.prototype.connect = function (to, ...args) {
      if (to instanceof AudioDestinationNode && this instanceof AnalyserNode) window.analyzers.push(this)
      return connect.call(this, to, ...args)
    }
    window.peak = () => {
      const s = new Float32Array(2048)
      let max = 0
      for (const a of window.analyzers) {
        a.getFloatTimeDomainData(s)
        for (const n of s) max = Math.max(max, Math.abs(n))
      }
      return max
    }
    window.voiceVideos = () =>
      Array.from(document.querySelectorAll('#voicePreview video, #voicePreview audio'))
    window.nodes = () => window.voiceVideos().map((v) => [v.muted, v.nodes?.lane, v.nodes?.applied, v.paused])
  })
  const click = (id) => p.click('#' + id)
  const state = (key) => p.waitForSelector('#voiceDialog[data-state=' + key + ']')
  const cue = (mode) => p.selectOption('#cueMix', mode)
  const mic = () => p.evaluate(() => window.micRequests)
  const silentBus = async () => {
    await p.waitForFunction(
      () => window.voiceVideos().every((el) => el.muted || el.paused) && window.peak() < 1e-7
    )
  }
  const signal = async () => {
    await p.waitForFunction(
      () =>
        window
          .nodes()
          .some(([muted, lane, level, paused]) => !muted && !paused && lane === 'A2' && level > 0) &&
        window.peak() > 0.0001
    )
  }
  const shot = async (name) => {
    if (process.env.QA_SHOTS) await p.screenshot({ path: join(process.env.QA_SHOTS, 'cue-' + name + '.png') })
  }
  await p.goto(url + '?source=prologue')
  await p.waitForSelector('#reelRecord')
  await click('reelRecord')
  await state('ready')
  await p.waitForSelector('#timedPaper')
  await p.waitForSelector('#cueStrip')
  assert.equal(await p.inputValue('#cueMix'), 'off')
  assert.ok(await p.isDisabled('#cueVolume'))
  await click('timedPlay')
  await state('rehearsing')
  await p.waitForFunction(() => window.voiceVideos().some((v) => v.currentTime > 0.4))
  await silentBus()
  await click('timedPlay')
  await cue('listen')
  await click('timedPlay')
  await state('rehearsing')
  await signal()
  assert.equal(await mic(), 0)
  await p.locator('#cueVolume').evaluate((el) => {
    el.value = '0'
    el.dispatchEvent(new Event('input'))
  })
  await silentBus()
  await p.locator('#cueVolume').evaluate((el) => {
    el.value = '42'
    el.dispatchEvent(new Event('input'))
  })
  assert.equal(await p.innerText('#cueValue'), '42%')
  await signal()
  await p.waitForFunction(() => document.getElementById('voiceClock').textContent !== '00:00:00.0')
  await shot('rehearsal')
  await click('timedPlay')
  await state('ready')
  await silentBus()
  await click('followVoice')
  assert.equal(await p.inputValue('#cueMix'), 'off')
  assert(await p.isDisabled('#cueMix'))
  await click('followVoice')
  await cue('listen')
  await click('timedPick')
  await p.fill('#pickFirst', '14')
  await p.press('#pickFirst', 'Enter')
  await p.waitForFunction(() => document.getElementById('pickLast').value === '14')
  const reference = await p.innerText('#timedClock')
  await click('timedLoop')
  await click('timedPlay')
  await p.waitForFunction(() => document.getElementById('timedHint').textContent === '准备再读')
  assert.equal(await p.innerText('#timedClock'), reference)
  await signal()
  await click('timedPlay')
  await state('ready')
  assert.equal(await p.innerText('#timedClock'), reference)
  assert.equal(await mic(), 0)
  await click('timedPick')
  await p.selectOption('#voiceDelay', '0')
  console.log(
    'Silent default, opt-in playback, live volume, 1-line rehearsal loop and no microphone requests verified.'
  )
  await click('startMic')
  await state('running')
  assert(await p.isHidden('#timedEdit'))
  await p.waitForFunction(() => window.voiceVideos().some((v) => v.currentTime > 0.35))
  await silentBus()
  await click('stopMic')
  await state('review')
  await click('saveTake')
  await click('retryTake')
  await state('ready')
  await cue('record')
  await p.selectOption('#voiceDelay', '3')
  await click('startMic')
  await state('counting')
  await silentBus()
  await state('running')
  await signal()
  await p.waitForTimeout(1000)
  await shot('live')
  await click('pauseMic')
  await state('paused')
  await silentBus()
  await click('pauseMic')
  await state('running')
  await signal()
  await p.waitForTimeout(850)
  await click('stopMic')
  await state('review')
  await silentBus()
  const result = p.waitForEvent('download')
  await click('saveTake')
  const file = join(dir, 'take.wav')
  await (await result).saveAs(file)
  const data = await readFile(file)
  assert.equal(data.subarray(0, 4).toString(), 'RIFF')
  assert.ok(data.length > 48000)
  let peak = 0
  for (let i = 44; i + 1 < data.length; i += 2) peak = Math.max(peak, Math.abs(data.readInt16LE(i)))
  assert.ok(
    peak <= 1,
    'The fake silent microphone should produce silent PCM even with music on. Peak ' + peak
  )
  await p.locator('#listenTake').evaluate((el) => el.play())
  await signal()
  await cue('off')
  await silentBus()
  await p.locator('#listenTake').evaluate((el) => el.pause())
  await click('putTake')
  await p.waitForSelector('.A4 .cut')
  await click('quickRecord')
  await state('ready')
  assert.equal(await p.inputValue('#cueMix'), 'off')
  await cue('listen')
  await click('timedPlay')
  await signal()
  const active = await p.evaluate(() => window.nodes())
  assert.ok(active.some(([muted, lane, g]) => lane === 'A4' && muted && g === 0))
  await click('timedPlay')
  await click('close')
  await p.waitForSelector('#modal', { state: 'hidden' })
  await click('run')
  await p.waitForFunction(() =>
    Array.from(document.querySelectorAll('#screen audio')).some(
      (v) => v.nodes?.lane === 'A4' && !v.paused && !v.muted && v.nodes.applied > 0
    )
  )
  await click('run')
  assert.equal(await mic(), 2)
  console.log(
    'Live cue, pause, review, no A4 bleed, clean PCM peak',
    peak,
    'and normal program routing restored.'
  )
  await p.goto(url)
  await p.waitForSelector('#reelRecord')
  await click('reelRecord')
  await state('ready')
  await cue('record')
  for (const pick of [false, true]) {
    if (pick) await click('timedPick')
    for (const [width, height] of [
      [320, 660],
      [390, 844],
      [768, 900],
      [1280, 720],
      [1440, 900]
    ]) {
      await p.setViewportSize({ width, height })
      await p.locator('#cueStrip').scrollIntoViewIfNeeded()
      const stats = await p.evaluate(() =>
        ['#cueStrip', '.cueRow', '#timedBar', '#voiceDialog', '.voiceDeck', '.timedHead', '#timedActions'].map((s) => {
          const el = document.querySelector(s)
          return [s, el.scrollWidth - el.clientWidth]
        })
      )
      for (const [key, delta] of stats) assert.ok(delta <= 2, key + ' ' + width + ' overflow ' + delta)
      await shot(String(width) + (pick ? '-pick' : ''))
    }
  }
  await click('close')
  assert.deepEqual(issues, [])
  console.log('320–1440px, both prompters, local processing and no page exceptions verified.')
} finally {
  await browser?.close()
  site.close()
  await rm(dir, { recursive: true, force: true })
}
