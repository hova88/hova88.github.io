import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtemp, writeFile, readFile, rm } from 'node:fs/promises'
import { once } from 'node:events'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium } from 'playwright'
import { server } from '../scripts/serve.mjs'
import { makeMobi, makePdf } from './clip-book-fixtures.mjs'
import { parseProject } from '../clip/project.js'
const site = server()
const dir = await mkdtemp(join(tmpdir(), 'clip-spread-'))
const path = (name) => join(dir, name)
const errors = []
let browser, p
try {
  site.listen(0, '127.0.0.1')
  await once(site, 'listening')
  const url = process.env.CLIP_URL || 'http://127.0.0.1:' + site.address().port + '/clip/'
  browser = await chromium.launch({ executablePath: process.env.CHROMIUM || '/usr/bin/chromium' })
  p = await browser.newPage({ viewport: { width: 1460, height: 934 } })
  p.setDefaultTimeout(16000)
  p.on('pageerror', (e) => {
    console.log(e)
    errors.push(e.message)
  })
  p.on('request', (r) => {
    if (/^https?:/.test(r.url()) && (new URL(r.url()).origin !== new URL(url).origin || r.method() !== 'GET'))
      errors.push(r.method() + ' foreign')
  })
  const wait = (selector) => p.waitForSelector(selector)
  const click = (id) => p.click('#' + id)
  const val = (id) => p.inputValue('#' + id)
  const select = (id, v) => p.selectOption('#' + id, v)
  const capture = async (name) => {
    if (!process.env.CAPTURE) return
    await p.mouse.move(5, 2)
    await p.waitForTimeout(140)
    await p.screenshot({ path: join(process.env.CAPTURE, name + '.png') })
  }
  const save = async (id, name) => {
    const ev = p.waitForEvent('download')
    await click(id)
    const d = await ev
    await d.saveAs(path(name))
  }
  const persist = async (name) => {
    await click('project')
    await save('saveProject', name)
    const raw = await readFile(path(name), 'utf8')
    assert.equal(JSON.parse(raw).version, 'clip/5')
    return parseProject(raw)
  }
  const go = async (direct = false) => {
    await p.goto(url + '?source=comic' + (direct ? '&layout=spread' : ''))
    await wait('#comicStart')
  }
  const view = () => wait('.V1.stillPage[data-ready=true]')
  const restore = async (name, refs) => {
    await p.reload()
    await wait('#comicStart')
    await click('project')
    await p.setInputFiles('#projectFile', path(name))
    await wait('#pickRefs')
    await p.setInputFiles('#refs', refs)
    await wait('#restore:enabled')
    await click('restore')
    await view()
  }
  const frame = async (name) => {
    await click('snapshot')
    await wait('#save')
    await save('save', name)
    await click('close')
    return readFile(path(name))
  }
  const raw = (name, line = []) =>
    execFileSync(
      'ffmpeg',
      [
        '-v',
        'error',
        '-threads',
        '1',
        '-i',
        path(name),
        ...line,
        '-frames:v',
        '1',
        '-pix_fmt',
        'rgb24',
        '-f',
        'rawvideo',
        '-'
      ],
      { maxBuffer: 32e6 }
    )
  const sources = await p.evaluate(() => {
    // Two print calibration targets with different scanner margins, a
    // continuous upper panel, lower panels, and marks crossing the gutter.
    return [0, 1].map((i) => {
      const can = document.createElement('canvas')
      can.width = i ? 1210 : 1219
      can.height = i ? 1876 : 1873
      const ctx = can.getContext('2d')
      ctx.fillStyle = '#fff'
      ctx.fillRect(0, 0, can.width, can.height)
      ctx.translate(i ? -1208 : 0, 0)
      ctx.beginPath()
      ctx.rect(i ? 1209 : 0, 0, 1209, can.height)
      ctx.clip()
      ctx.save()
      ctx.beginPath()
      ctx.rect(0, 0, 2418, 835)
      ctx.clip()
      const sky = ctx.createLinearGradient(0, 0, 0, 835)
      sky.addColorStop(0, '#24406c')
      sky.addColorStop(1, '#fcaf74')
      ctx.fillStyle = sky
      ctx.fillRect(0, 0, 2418, 835)
      ctx.fillStyle = '#ffdeac'
      ctx.beginPath()
      ctx.arc(1209, 413, 204, 0, 2 * Math.PI)
      ctx.fill()
      for (let j = 0; j < 4; j++) {
        ctx.fillStyle = ['#a77265', '#77546a', '#3e415a', '#1b263d'][j]
        ctx.beginPath()
        ctx.moveTo(0, 840)
        for (let x = 0; x <= 2420; x += 3)
          ctx.lineTo(
            x,
            490 + 85 * j + 60 * Math.sin(x / 141 + 2 * j) + 56 * Math.cos(x / 236) + 31 * Math.sin(x / 54 + j)
          )
        ctx.lineTo(2420, 835)
        ctx.closePath()
        ctx.fill()
      }
      ctx.restore()
      const sample = (x, y, w, h, color, n) => {
        ctx.fillStyle = color
        ctx.fillRect(x, y, w, h)
        ctx.fillStyle = '#ffebc5'
        ctx.font = 'bold 81px sans-serif'
        ctx.fillText(n, x + 38, y + 102)
        ctx.strokeStyle = '#fff3'
        ctx.lineWidth = 4
        for (let i = 0; i < 18; i++) {
          ctx.beginPath()
          ctx.moveTo(x + 1, y + (h * (i + 1)) / 19)
          ctx.lineTo(x + w - 1, y + h - 14 - i * 4)
          ctx.stroke()
        }
      }
      sample(44, 871, 565, 524, '#396874', '01')
      sample(44, 1428, 565, 423, '#ae6056', '02')
      sample(642, 871, 567, 980, '#263147', '03')
      sample(1209, 871, 705, 980, '#70596a', '04')
      sample(1947, 871, 420, 980, '#285563', '05')
      return can.toDataURL('image/png').split(',')[1]
    })
  })
  const images = sources.map((s) => Buffer.from(s, 'base64'))
  const files = [path('page-01.png'), path('page-02.png')]
  await Promise.all(images.map((data, i) => writeFile(files[i], data)))
  const mobi = path('volume.mobi'),
    pdf = path('proof.pdf')
  await writeFile(mobi, makeMobi({ images, markup: '<img recindex="1"><img recindex="2">' }))
  await writeFile(pdf, makePdf(['1 0 0', '0 1 0', '0 0 1', '1 1 0', '1 0 1']))
  await go()
  await capture('entry')
  const pick = p.waitForEvent('filechooser')
  await click('startSpread')
  await (await pick).setFiles(files)
  await wait('#paper:visible')
  assert.equal(await val('pageL'), '1')
  assert.equal(await val('pageR'), '2')
  assert.equal(await p.innerText('#commitPages'), '加入 1 个镜头')
  await click('flipPair')
  await wait('#paper:visible')
  assert.equal(await val('pageL'), '2')
  await click('flipPair')
  await wait('#paper:visible')
  await click('autoJoin')
  await p.waitForFunction(() => document.getElementById('trimL').value === '10')
  await wait('#paper:visible')
  assert.equal(await val('trimR'), '1')
  await click('fineJoin')
  await capture('joined')
  await save('downloadPage', 'joined.png')
  const rgb = raw('joined.png')
  assert.equal(rgb.length, 2418 * 1876 * 3)
  const sourceRGB = files.map((_, i) => raw('page-0' + (i + 1) + '.png'))
  for (let y = 0; y < 1873; y++) {
    const actual = rgb.subarray(y * 2418 * 3, (y + 1) * 2418 * 3)
    for (let i = 0; i < 2; i++) {
      const at = (y * (i ? 1210 : 1219) + i) * 3
      assert(
        actual.subarray(i * 1209 * 3, (i + 1) * 1209 * 3).equals(sourceRGB[i].subarray(at, at + 1209 * 3)),
        'Unexpected pixels on scanline ' + y
      )
    }
  }
  await click('takeBand')
  await wait('#panelQueue button img[src]')
  await capture('band')
  await save('savePanelPng', 'panel.png')
  const band = raw('panel.png')
  assert(Math.abs(band.length / (2418 * 3) - 835) < 3)
  assert(band.equals(rgb.subarray(0, band.length)))
  await select('bookFormat', '1920x1080')
  await select('pageMotion', 'in')
  await p.fill('#pageSeconds', '0.5')
  await click('commitPages')
  await view()
  await capture('timeline')
  const data = await persist('joined.clip.json')
  assert.equal(data.assets.length, 2)
  const clip = data.project.clips[0]
  assert.equal(clip.len, 12)
  assert.equal(clip.spread.left, 10)
  assert.equal(clip.motion.length, 2)
  assert.equal(clip.crop[2], 1)
  const before = await frame('first.png')
  await restore('joined.clip.json', files.slice().reverse())
  assert.deepEqual(await frame('restored.png'), before)
  await click('editSpread')
  await wait('#paper:visible')
  await p.fill('#shiftR', '3')
  await p.press('#shiftR', 'Enter')
  await wait('#paper:visible')
  await p.waitForFunction(() => document.getElementById('seamReadout').textContent.includes('25%'))
  await p.locator('#seamLevel').press('ArrowRight')
  await p.waitForFunction(() => document.getElementById('seamReadout').textContent.includes('26%'))
  await capture('edit')
  await click('commitPages')
  await view()
  const adjusted = await persist('adjusted.clip.json')
  assert.equal(adjusted.project.clips[0].spread.shift, 3)
  await click('undo')
  await view()
  assert.deepEqual(await frame('undo.png'), before)
  console.log(
    'Checked trimmed pixels, upper band, normalized crop, movement, both image references, shift, restore and undo.'
  )
  await click('deliver')
  await click('bounce')
  await wait('#save')
  await save('save', 'cut.mp4')
  await click('close')
  const info = JSON.parse(
    execFileSync('ffprobe', ['-v', 'error', '-show_streams', '-of', 'json', path('cut.mp4')])
  ).streams[0]
  assert.equal(+info.nb_frames, 12)
  const compare = raw('first.png'),
    encoded = raw('cut.mp4')
  let mae = 0
  for (let i = 0; i < compare.length; i++) mae += Math.abs(compare[i] - encoded[i])
  assert(mae / compare.length < 6)
  console.log('Verified 12-frame H.264 export, mean RGB error', mae / compare.length)
  await go(true)
  await p.setInputFiles('#bookFile', pdf)
  await wait('#paper:visible')
  await click('everyPage')
  await click('flipPair')
  await wait('#paper:visible')
  await click('paperNext')
  await wait('#paper:visible')
  assert.equal(await val('pageL'), '4')
  assert.equal(await val('pageR'), '3')
  await click('paperNext')
  await wait('#paper:visible')
  assert.equal(await val('paperNumber'), '5')
  assert(await p.isHidden('#takeBand'))
  assert(await p.isDisabled('#paperNext'))
  await click('paperPrev')
  await wait('#paper:visible')
  assert.equal(await val('pageL'), '4')
  await click('commitPages')
  await view()
  const paired = await persist('volume.clip.json')
  assert.equal(paired.assets.length, 1)
  assert.deepEqual(
    paired.project.clips.map((c) => [c.page, c.spread?.page]),
    [
      [2, 1],
      [4, 3],
      [5, undefined]
    ]
  )
  const full = await frame('pdf.png')
  await restore('volume.clip.json', [pdf])
  assert.deepEqual(await frame('pdf-reopen.png'), full)
  console.log('Verified whole PDF right-to-left pairing and the odd final page.')
  await go()
  await p.setInputFiles('#bookFile', mobi)
  await wait('#paper:visible')
  await click('spreadMode')
  await wait('#paper:visible')
  await click('autoJoin')
  await p.waitForFunction(() => document.getElementById('trimL').value === '10')
  await wait('#paper:visible')
  await save('downloadPage', 'mobi.png')
  assert(raw('mobi.png').equals(rgb))
  await click('panelMode')
  const box = await p.locator('#panelInk').boundingBox()
  await p.mouse.move(box.x + box.width * 0.2, box.y + box.height * 0.1)
  await p.mouse.down()
  await p.mouse.move(box.x + box.width * 0.8, box.y + box.height * 0.4, { steps: 8 })
  await p.mouse.up()
  await wait('#panelQueue img[src]')
  await click('panelFull')
  await p.click('#panelQueue button:first-child')
  await click('flipPair')
  await wait('#paper:visible')
  await p.waitForSelector('#panelQueue button:nth-child(2) img[src]')
  assert((await p.innerText('#panelQueue button:last-child')).includes('P2+1'))
  await click('panelUndo')
  await wait('#paper:visible')
  assert.equal(await val('pageL'), '1')
  assert.equal(await val('trimL'), '10')
  await click('commitPages')
  await view()
  const project = await persist('mobi.clip.json')
  assert.equal(project.assets.length, 1)
  assert.equal(project.project.clips.length, 2)
  assert(Math.abs(project.project.clips[0].crop[2] - 0.6) < 0.01)
  assert(!project.project.clips[1].crop)
  assert.deepEqual(errors, [])
  console.log(
    'Checked native MOBI spreads, manual cross-gutter framing, whole spread and local-only requests.'
  )
} catch (e) {
  if (p && process.env.CAPTURE)
    await p.screenshot({ path: join(process.env.CAPTURE, 'fail.png') }).catch(() => {})
  console.log('Test directory', dir)
  throw e
} finally {
  await browser?.close()
  site.close()
  if (!process.env.CAPTURE) await rm(dir, { recursive: true, force: true })
}
