import assert from 'node:assert/strict'
import { chromium } from 'playwright'
import { execFileSync } from 'node:child_process'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { once } from 'node:events'
import { server } from '../scripts/serve.mjs'

const dir = await mkdtemp(join(tmpdir(), 'clip-edit-'))
const clip = join(dir, 'blue.mp4'),
  song = join(dir, 'music.wav'),
  fx = join(dir, 'fx.wav')
const saved = join(dir, 'edit.clip.json'),
  output = join(dir, 'mix.mp4')
const ff = (...args) => execFileSync('ffmpeg', ['-v', 'error', ...args], { maxBuffer: 4e6 })
let browser
const site = server()
try {
  ff('-f', 'lavfi', '-i', 'color=c=0x237edb:size=640x360:rate=30:duration=2', '-c:v', 'libx264', clip)
  for (const [frequency, path] of [
    [997, song],
    [431, fx]
  ])
    ff('-f', 'lavfi', '-i', 'sine=frequency=' + frequency + ':duration=4', path)
  site.listen(0, '127.0.0.1')
  await once(site, 'listening')
  const url = process.env.CLIP_URL || 'http://127.0.0.1:' + site.address().port + '/clip/'
  const errors = []
  browser = await chromium.launch({ executablePath: process.env.CHROMIUM || '/usr/bin/chromium' })
  const page = async () => {
    const p = await browser.newPage({ viewport: { width: 1280, height: 720 } })
    p.on('pageerror', (e) => errors.push(e.message))
    p.on('request', (r) => {
      if (!['null', new URL(url).origin].includes(new URL(r.url()).origin) || r.method() !== 'GET')
        errors.push(r.url())
    })
    await p.goto(new URL('?source=afterglow', url).href)
    await p.waitForSelector('#export:enabled')
    return p
  }
  let p = await page()
  const click = (id) => p.click('#' + id)
  const point = async (fraction) => {
    const r = await p.locator('#ticks').boundingBox()
    await p.mouse.click(r.x + r.width * fraction + 0.3, r.y + 4)
  }
  const time = async (id, value) => {
    await p.fill('#' + id, value)
    await p.press('#' + id, 'Enter')
  }
  const download = async (id, path) => {
    const pending = p.waitForEvent('download')
    await click(id)
    await (await pending).saveAs(path)
  }
  await time('out', '00:00:05:00')
  await click('addCut')
  await point(0.5)
  await p.keyboard.press('s')
  assert.equal(await p.locator('.V1 .cut').count(), 2)
  await click('undo')
  assert.equal(await p.locator('.V1 .cut').count(), 1)
  await click('redo')
  await click('undo')
  await p.setInputFiles('#file', clip)
  await p.waitForFunction(() => document.getElementById('filename').title === 'blue.mp4')
  await click('addCut')
  await point(0.25)
  await click('trimTab')
  await time('out', '00:00:01:00')
  await click('overlay')
  await point(0)
  await p.setInputFiles('#audioFile', song)
  await p.waitForSelector('.A2 .cut')
  const src = await p.locator('.lane.A2 .cut').boundingBox()
  const dest = await p.locator('.lane.A3').boundingBox()
  const center = src.x + src.width * 0.5
  await p.mouse.move(center, src.y + src.height * 0.5)
  await p.mouse.down()
  await p.mouse.move(center, dest.y + dest.height * 0.5, { steps: 6 })
  await p.mouse.up()
  assert.equal(await p.locator('.lane.A3 .cut').count(), 1)
  await click('undo')
  await p.waitForSelector('.lane.A2 .cut')
  await point(0.5)
  await p.setInputFiles('#audioFile', fx)
  await p.waitForSelector('.A3 .cut')
  await p.click('.laneBar.A1 button:first-of-type')
  await p.locator('input[aria-label=音量]').fill('60')
  await p.locator('input[aria-label=淡入]').fill('0.5')
  await click('project')
  await download('saveProject', saved)
  await p.close()
  p = await page()
  await click('project')
  await click('loadProject')
  await p.setInputFiles('#projectFile', saved)
  await p.setInputFiles('#refs', [clip, song, fx])
  await click('restore')
  await p.waitForSelector('#compose:visible')
  assert.equal(await p.innerText('#seqDuration'), '00:00:04:00')
  await point(0.35)
  await p.waitForSelector('.pipVisible')
  await click('run')
  await p.waitForFunction(() => document.getElementById('pc').textContent.startsWith('00:00:02'))
  await click('run')
  await click('deliver')
  await click('bounce')
  await p.waitForSelector('#save', { timeout: 60000 })
  await download('save', output)
  const info = JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-of', 'json', '-show_streams', output]))
  assert.equal(info.streams.find((s) => s.codec_type === 'video').nb_frames, '96')
  assert(info.streams.some((s) => s.codec_name === 'aac'))
  // The blue insert covers the upper right between 1 and 2 seconds only.
  const frames = ff('-i', output, '-vf', 'fps=2,scale=384:162', '-pix_fmt', 'rgb24', '-f', 'rawvideo', '-')
  const blue = (frame, x) => frames[(frame * 384 * 162 + 50 * 384 + x) * 3 + 2] > 190
  assert(!blue(0, 306) && blue(2, 306) && !blue(2, 170) && blue(4, 170))
  const pcm = ff('-i', output, '-ac', '1', '-ar', '48000', '-f', 'f32le', '-')
  function level(time, freq, samples = pcm) {
    let a = 0,
      b = 0
    for (let i = 0; i < 4800; i++) {
      const value = samples.readFloatLE(4 * (time * 48000 + i))
      a += value * Math.cos((i * 2 * Math.PI * freq) / 48000)
      b += value * Math.sin((i * 2 * Math.PI * freq) / 48000)
    }
    return Math.hypot(a, b) / 2400
  }
  assert(level(0.5, 997) > 0.07 && level(3, 997) > 0.07)
  assert(level(0.5, 431) < 0.002 && level(3, 431) > 0.04)
  assert(level(2, 431) < level(3, 431) * 0.3)
  assert.deepEqual(errors, [])
  console.log(
    'Verified project relinking, picture-in-picture, 96 frames, independent tones, fade-in and local-only processing.'
  )
  // Exercise the bounded-memory writer using a real sandboxed file handle.
  await click('close')
  await p.click('[data-pane=audio]')
  await p.locator('input[aria-label="A2 轨道音量"]').fill('50')
  assert.equal(await p.innerText('.strip[data-lane=A2] output'), '-6.0')
  await p.evaluate(() => {
    window.showSaveFilePicker = async () =>
      (await navigator.storage.getDirectory()).getFileHandle('test.mp4', { create: true })
  })
  await click('deliver')
  await p.selectOption('#quality', '720')
  await click('streamOut')
  await p.waitForFunction(() => document.querySelector('#title').innerText === '合成已保存', null, {
    timeout: 60000
  })
  const written = p.waitForEvent('download')
  await p.evaluate(async () => {
    const f = await (await (await navigator.storage.getDirectory()).getFileHandle('test.mp4')).getFile()
    const a = document.createElement('a')
    a.href = URL.createObjectURL(f)
    a.download = 'test.mp4'
    a.click()
  })
  const path = join(dir, 'written.mp4')
  await (await written).saveAs(path)
  const second = ff('-i', path, '-ac', '1', '-ar', '48000', '-f', 'f32le', '-')
  const ratio = level(3, 997, second) / level(3, 997)
  assert(Math.abs(ratio - 0.5) < 0.035)
  assert(Math.abs(level(3, 431, second) / level(3, 431) - 1) < 0.035)
  console.log(
    'Verified direct file writing and independent fader gain at',
    (20 * Math.log10(ratio)).toFixed(2),
    'dB.'
  )
  assert.deepEqual(errors, [])
} finally {
  await browser?.close()
  site.close()
  await rm(dir, { recursive: true, force: true })
}
