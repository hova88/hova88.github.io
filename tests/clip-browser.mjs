import assert from 'node:assert/strict'
import { execFileSync, spawn } from 'node:child_process'
import { mkdtemp, readdir, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { once } from 'node:events'
import { chromium } from 'playwright'
import { server } from '../scripts/serve.mjs'

const dir = await mkdtemp(join(tmpdir(), 'clip-check-'))
const input = join(dir, 'source.mp4')
const site = server()
let browser, engine
try {
  execFileSync('ffmpeg', [
    '-loglevel',
    'error',
    '-f',
    'lavfi',
    '-i',
    'testsrc2=size=3840x2160:rate=24000/1001',
    '-f',
    'lavfi',
    '-i',
    'sine=frequency=440',
    '-t',
    '5',
    '-c:v',
    'libx264',
    '-threads',
    '4',
    '-preset',
    'ultrafast',
    '-g',
    '48',
    '-c:a',
    'aac',
    input
  ])
  execFileSync('unzip', ['-q', 'clip/engine.zip', '-d', dir])
  engine = spawn(process.execPath, [join(dir, 'engine.mjs'), input], { stdio: ['ignore', 'pipe', 'inherit'] })
  const [line] = await once(engine.stdout, 'data')
  const local = line.toString().trim().split(' ').at(-1)
  // Check lazy imports as well as scripts exercised by the current test.
  // Shipping a file in the archive alone does not add it to the server allowlist.
  for (const name of await readdir(join(dir, 'clip'))) {
    if (!/\.(js|css)$/.test(name)) continue
    const response = await fetch(new URL(name, local))
    await response.body?.cancel()
    assert.equal(response.status, 200, 'Unavailable packaged module ' + name)
  }
  site.listen(0, '127.0.0.1')
  await once(site, 'listening')
  const web = 'http://127.0.0.1:' + site.address().port + '/clip/'
  browser = await chromium.launch({ executablePath: process.env.CHROMIUM || '/usr/bin/chromium' })
  for (const url of [local, web]) {
    const p = await browser.newPage({ viewport: { width: 1360, height: 768 } })
    const unexpected = []
    p.on('request', (r) => {
      if (![new URL(url).origin, 'null'].includes(new URL(r.url()).origin)) unexpected.push(r.url())
    })
    p.on('pageerror', (e) => unexpected.push(e.message))
    p.on('response', (res) => {
      if (res.status() >= 400 && ['script', 'stylesheet'].includes(res.request().resourceType()))
        unexpected.push(res.status() + ' ' + new URL(res.url()).pathname)
    })
    await p.goto(url)
    assert.deepEqual(unexpected, [])
    if (url === web) await p.setInputFiles('#file', input)
    await p.waitForFunction(() => document.querySelector('#spec').innerText.includes('3840'))
    await p.click('#play')
    await p.waitForFunction(() => document.querySelector('video').currentTime > 0.25)
    await p.click('#play')
    const rect = await p.locator('#track').boundingBox()
    if (url === web) {
      await p.waitForSelector('#thumbStatus.complete')
      await p.waitForFunction(() => !document.querySelector('#monitor video').seeking)
    }
    await p.mouse.move(rect.x + rect.width * 0.15, rect.y + 10)
    await p.mouse.down()
    if (url === web) {
      // A short hold in a UHD drag stays on the skim cache. Release must
      // still request the exact frame immediately.
      await p.waitForSelector('#quick:visible')
      await p.waitForTimeout(180)
      assert(await p.isVisible('#quick'))
    }
    await p.mouse.move(rect.x + rect.width * 0.65, rect.y + 10, { steps: 18 })
    await p.mouse.up()
    if (url === web) {
      await p.waitForSelector('#quick', { state: 'hidden' })
      const time = await p.locator('#monitor video').evaluate((v) => v.currentTime)
      assert(Math.abs(time - 3.25) < 0.06)
    }
    await p.keyboard.press('i')
    await p.keyboard.press('ArrowRight')
    await p.keyboard.press('o')
    assert.equal(await p.innerText('#length'), '00:00:00:01')
    for (const [field, value] of [
      ['#in', '00:00:02:05'],
      ['#out', '00:00:03:11']
    ]) {
      await p.fill(field, value)
      await p.press(field, 'Enter')
    }
    assert.equal(await p.innerText('#length'), '00:00:01:06')
    await p.click('#export')
    await p.waitForSelector('#save', { timeout: 60000 })
    const download = p.waitForEvent('download')
    await p.click('#save')
    const output = join(dir, url === web ? 'web.mp4' : 'native.mp4')
    await (await download).saveAs(output)
    const info = JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-of', 'json', '-show_streams', output]))
    const v = info.streams.find((s) => s.codec_type === 'video')
    assert.deepEqual([v.width, v.height, +v.nb_frames], [3840, 2160, 30])
    assert(info.streams.some((s) => s.codec_name === 'aac'))
    assert.deepEqual(unexpected, [])
    console.log(
      url === web ? 'Browser' : 'Local engine',
      v.width,
      v.height,
      v.nb_frames,
      'frames, AAC, no remote requests'
    )
    await p.close()
  }
} finally {
  await browser?.close()
  site.close()
  engine?.kill('SIGINT')
  await rm(dir, { recursive: true, force: true })
}
