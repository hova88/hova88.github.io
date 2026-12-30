import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtemp, copyFile, rm, writeFile, readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { once } from 'node:events'
import { chromium } from 'playwright'
import { server } from '../scripts/serve.mjs'
import { clock, parseSubtitles } from '../clip/subtitles.js'
import { parseProject } from '../clip/project.js'

const dir = await mkdtemp(join(tmpdir(), 'clip-workbench-'))
const paths = [
  'scene.mp4',
  'two.mp4',
  'scene.zh.srt',
  'two.srt',
  'mark.png',
  'project.clip.json',
  'mix.srt',
  'portrait.png',
  'mix.mp4'
].map((x) => join(dir, x))
const [source, other, sidecar, long, mark, saved, srt, png, movie] = paths
const ff = (...args) => execFileSync('ffmpeg', ['-v', 'error', ...args], { maxBuffer: 8e6 })
const site = server()
let browser
try {
  ff('-f', 'lavfi', '-i', 'color=c=0x148eea:s=640x360:d=7:r=24', '-c:v', 'libx264', source)
  await copyFile(source, other)
  ff('-f', 'lavfi', '-i', 'color=c=red:s=80x80', '-threads', '1', '-frames:v', '1', mark)
  await writeFile(
    sidecar,
    '1\n00:00:00,250 --> 00:00:01,250\n第一句\n\n2\n00:00:03,000 --> 00:00:04,000\n海风\nWind\n'
  )
  await writeFile(
    long,
    Array.from({ length: 125 }, (_, i) =>
      [i + 1, clock(i / 20, true) + ' --> ' + clock((i + 1) / 20, true), '台词 ' + (i + 1), ''].join('\n')
    ).join('\n')
  )
  site.listen(0, '127.0.0.1')
  await once(site, 'listening')
  const url = process.env.CLIP_URL || 'http://127.0.0.1:' + site.address().port + '/clip/'
  browser = await chromium.launch({ executablePath: process.env.CHROMIUM || '/usr/bin/chromium' })
  const errors = []
  const p = await browser.newPage({ viewport: { width: 1440, height: 900 } })
  p.setDefaultTimeout(18000)
  p.on('pageerror', (e) => errors.push(e.message))
  p.on('request', (r) => {
    if (![new URL(url).origin, 'null'].includes(new URL(r.url()).origin) || r.method() !== 'GET')
      errors.push(r.url())
  })
  const click = (id) => p.click('#' + id)
  const open = (key) => p.click('[data-pane="' + key + '"]')
  const count = (lane) => p.locator('.lane.' + lane + ' .cut').count()
  const save = async (id, path) => {
    const d = p.waitForEvent('download')
    await click(id)
    await (await d).saveAs(path)
  }
  async function drag(sel, dx, dy = 0) {
    const r = await p.locator(sel).first().boundingBox()
    const x = r.x + r.width / 2,
      y = r.y + r.height / 2
    await p.mouse.move(x, y)
    await p.mouse.down()
    await p.mouse.move(x + dx, y + dy, { steps: 12 })
    await p.mouse.up()
  }
  // Keep the four-cut legacy fixture for its specific drag ranges.
  // The default reel and its editable captions are covered in clip-reel-browser.
  await p.goto(new URL('?source=coast', url).href)
  await p.waitForSelector('#screen .CC')
  assert.equal(await count('V1'), 4)
  assert.equal(await count('CC'), 4)
  await p
    .locator('.asset')
    .nth(3)
    .dragTo(p.locator('.lane.V1'), { targetPosition: { x: 95, y: 14 } })
  await p.waitForFunction(() => document.querySelectorAll('.lane.V1 .cut').length === 5)
  assert.equal(await count('CC'), 5)
  await click('undo')
  const left = (sel) =>
    p
      .locator(sel)
      .first()
      .evaluate((x) => parseFloat(x.style.left))
  await drag('.lane.V1 .cut', 342)
  assert((await left('.lane.V1 .cut')) > 20)
  assert((await left('.lane.CC .cut')) > 35)
  await click('undo')
  await drag('.lane.V1 .cut .grip.right', -92)
  assert(
    await p
      .locator('.lane.CC .cut')
      .first()
      .evaluate((x) => parseFloat(x.style.width) < 6)
  )
  await click('undo')
  const r = await p.locator('#ticks').boundingBox()
  await p.mouse.click(r.x + 0.348 * r.width, r.y + 7)
  await click('split')
  assert.equal(await count('V1'), 5)
  assert.equal(await count('CC'), 5)
  await click('undo')
  const before = await p.locator('#screen .CC').boundingBox()
  await drag('#screen .CC', 45, -74)
  assert((await p.locator('#screen .CC').boundingBox()).y < before.y - 50)
  await click('undo')
  await p.keyboard.press('Shift+f')
  await p.waitForSelector('#export:enabled')
  assert.equal(await p.inputValue('#out'), '00:00:06:00')
  await p.setInputFiles('#file', [source, other, long, sidecar])
  await p.waitForFunction(() => document.querySelector('#filename').title === 'scene.mp4')
  await p.waitForFunction(() => document.querySelectorAll('.asset .thumb[style]').length === 2)
  await p.locator('.asset').nth(1).click()
  await open('sub')
  await p.waitForFunction(() => document.querySelector('#cueCount').textContent === '125')
  assert.equal(await p.locator('.cue').count(), 100)
  await p.fill('#searchCues', '台词 124')
  await p.press('#searchCues', 'Shift+Enter')
  assert.equal(await p.inputValue('#in'), '00:00:06:04')
  await p.fill('#searchCues', '')
  await p.waitForFunction(() => document.querySelector('.cue.now')?.innerText.includes('124'))
  await open('library')
  await p.locator('.asset').first().click()
  await p.waitForFunction(() => document.querySelector('#filename').title === 'scene.mp4')
  await open('sub')
  await p.fill('#searchCues', 'wind')
  await p.click('.cue button+button')
  assert.equal(await p.inputValue('#in'), '00:00:03:00')
  await click('pinHere')
  assert.equal(await p.innerText('#pinCount'), '1')
  await click('addCut')
  await p.waitForSelector('#compose:visible')
  assert.equal(await count('V1'), 1)
  assert.equal(await count('CC'), 1)
  await p.selectOption('#ratio', '9:16')
  await open('color')
  await p.click('#looks button:last-child')
  await p.waitForSelector('#looks canvas')
  assert.equal(await p.inputValue('input[aria-label="饱和度"]'), '-100')
  await open('sub')
  await p.click('.cue button')
  await p.fill('#layerText', '海风\nTHE WIND')
  await save('saveSub', srt)
  assert.deepEqual(parseSubtitles(await readFile(srt, 'utf8')), [{ start: 0, end: 1, text: '海风\nTHE WIND' }])
  await click('quickText')
  await p.fill('#layerText', 'TITLE')
  await p.setInputFiles('#pictureFile', mark)
  await p.waitForSelector('.lane.G1 .cut')
  await click('project')
  await save('saveProject', saved)
  const state = parseProject(await readFile(saved, 'utf8'))
  assert.equal(state.project.ratio, '9:16')
  assert.equal(state.assets.length, 2)
  await click('project')
  await click('newProject')
  await p.waitForSelector('#noMedia')
  assert.equal(await p.innerText('#assetCount'), '0')
  await p.keyboard.press('Control+z')
  await p.waitForSelector('#compose:visible')
  assert.equal(await count('V1'), 1)
  await click('project')
  await click('loadProject')
  await p.setInputFiles('#projectFile', saved)
  await click('restore')
  await p.waitForSelector('#modal', { state: 'hidden' })
  assert.equal(await count('T1'), 1)
  await click('snapshot')
  await p.waitForSelector('#save', { timeout: 60000 })
  await save('save', png)
  await click('close')
  await click('deliver')
  await click('bounce')
  await p.waitForSelector('#save', { timeout: 60000 })
  await save('save', movie)
  const info = JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-of', 'json', '-show_streams', movie]))
    .streams[0]
  assert.deepEqual([info.width, info.height, info.nb_frames], [360, 640, '24'])
  // Both the exported composite and its full-resolution still contain a
  // monochrome background, red graphic and white bilingual caption.
  for (const path of [png, movie]) {
    const rgb = ff('-i', path, '-frames:v', '1', '-pix_fmt', 'rgb24', '-f', 'rawvideo', '-')
    assert.equal(rgb.length, 360 * 640 * 3)
    const color = (x, y) => rgb.subarray((y * 360 + x) * 3, (y * 360 + x) * 3 + 3)
    const [r, g, b] = color(50, 52)
    assert(Math.abs(r - g) + Math.abs(g - b) < 10 && g > 65 && g < 185)
    const logo = color(300, 80)
    assert(logo[0] > 220 && logo[1] < 35 && logo[2] < 35)
    assert(rgb.subarray(3 * 360 * 505).some((x) => x > 220))
  }
  assert.deepEqual(errors, [])
  console.log(
    'Verified populated and empty states, linked edits, local posters, dialogue search, per-frame range selection, captions, title, grade, watermark, undo, restore, PNG and portrait MP4. No uploads.'
  )
} finally {
  await browser?.close()
  site.close()
  await rm(dir, { recursive: true, force: true })
}
