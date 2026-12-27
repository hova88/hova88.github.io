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
const dir = process.env.CAPTURE || (await mkdtemp(join(tmpdir(), 'clip-auto-')))
const path = (name) => join(dir, name)
const errors = []
let browser, p
try {
  site.listen(0, '127.0.0.1')
  await once(site, 'listening')
  const url = process.env.CLIP_URL || 'http://127.0.0.1:' + site.address().port + '/clip/'
  browser = await chromium.launch({ executablePath: process.env.CHROMIUM || '/usr/bin/chromium' })
  p = await browser.newPage({ viewport: { width: 1480, height: 980 } })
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
  const select = (id, v) => p.selectOption('#' + id, v)
  const capture = async (name) => {
    if (!process.env.CAPTURE) return
    await p.mouse.move(5, 2)
    await p.waitForTimeout(260)
    await p.locator('#modal').screenshot({ path: path(name + '.png') })
  }
  const save = async (id, name) => {
    const ev = p.waitForEvent('download')
    await click(id)
    await (await ev).saveAs(path(name))
  }
  const persist = async (name) => {
    await click('project')
    await save('saveProject', name)
    return parseProject(await readFile(path(name), 'utf8'))
  }
  const go = async (files, spread = true) => {
    await p.goto(url + '?source=comic' + (spread ? '&layout=spread' : ''))
    await wait('#comicStart')
    await p.setInputFiles('#bookFile', files)
    await wait('#autoPanels:enabled')
  }
  const visible = () => wait('.V1.stillPage[data-ready=true]')
  const queue = () => p.locator('#panelQueue button').count()
  const boxes = () =>
    p
      .locator('#panelInk .panelBox')
      .evaluateAll((els) =>
        els.map((e) => ['left', 'top', 'width', 'height'].map((k) => parseFloat(e.style[k]) / 100))
      )
  const finished = async () => {
    await wait('#autoPanels:enabled')
    await wait('#scanStatus:visible')
    console.log(await p.innerText('#scanStatus'))
    assert.deepEqual(errors, [])
  }
  const auto = async () => {
    await click('autoPanels')
    await finished()
  }
  // A landscape and seven smaller cuts. Distinct artwork in each cell
  // makes the edit order independently verifiable from the encoded frames.
  const frames = [
    [3, 2, 2414, 836],
    [1979, 872, 2347, 1876],
    [1209, 871, 1961, 1320],
    [1209, 1357, 1957, 1876],
    [649, 871, 1209, 1873],
    [63, 872, 634, 1242],
    [63, 1276, 632, 1555],
    [62, 1593, 631, 1873]
  ]
  const scans = await p.evaluate((frames) => {
    const sheet = document.createElement('canvas')
    sheet.width = 2418
    sheet.height = 1876
    const ctx = sheet.getContext('2d')
    ctx.fillStyle = '#fff'
    ctx.fillRect(0, 0, sheet.width, sheet.height)
    const palettes = [
      ['#334369', '#efaf78'],
      ['#00636a', '#50beaf'],
      ['#922d51', '#ffbda6'],
      ['#543d96', '#ca8fcd'],
      ['#973921', '#ffa639'],
      ['#39629f', '#afcdeb'],
      ['#7b783e', '#e5cb78'],
      ['#493e60', '#e3b7aa']
    ]
    frames.forEach(([x, y, r, b], i) => {
      ctx.save()
      ctx.translate(x, y)
      const w = r - x,
        h = b - y
      ctx.beginPath()
      ctx.rect(0, 0, w, h)
      ctx.clip()
      const [dark, light] = palettes[i]
      const sky = ctx.createLinearGradient(0, 0, 0, h * 0.84)
      sky.addColorStop(0, dark)
      sky.addColorStop(1, light)
      ctx.fillStyle = sky
      ctx.fillRect(0, 0, w, h)
      ctx.fillStyle = '#fff1c4'
      ctx.beginPath()
      ctx.arc(w * (i ? 0.3 + 0.17 * (i % 3) : 0.5), h * 0.37, Math.min(w, h) * 0.18, 0, Math.PI * 2)
      ctx.fill()
      for (let j = 0; j < 5; j++) {
        ctx.fillStyle = j === 4 ? '#182332' : dark
        ctx.globalAlpha = 0.28 + 0.154 * j
        ctx.beginPath()
        ctx.moveTo(0, h)
        for (let xx = 0; xx <= w + 2; xx += 2) {
          const Y =
            h *
            (0.44 +
              j * 0.092 +
              0.072 * Math.sin(xx / 110 + i + j) +
              0.045 * Math.cos(xx / 39 + j + i) +
              0.018 * Math.cos(xx / 26 + i * 2))
          ctx.lineTo(xx, Y)
        }
        ctx.lineTo(w, h)
        ctx.closePath()
        ctx.fill()
      }
      ctx.globalAlpha = 1
      ctx.strokeStyle = '#272d3a'
      ctx.lineWidth = 7
      ctx.strokeRect(0, 0, w, h)
      ctx.restore()
    })
    // Simulate a small sound effect crossing a white gutter.
    ctx.lineWidth = 26
    ctx.lineCap = 'round'
    ctx.strokeStyle = '#873f3d'
    ctx.beginPath()
    ctx.moveTo(150, 1223)
    ctx.lineTo(126, 1321)
    ctx.moveTo(148, 1284)
    ctx.lineTo(196, 1305)
    ctx.stroke()
    return [0, 1].map((i) => {
      const half = document.createElement('canvas')
      half.width = i ? 1210 : 1219
      half.height = i ? 1876 : 1873
      const c = half.getContext('2d')
      c.fillStyle = 'white'
      c.fillRect(0, 0, half.width, half.height)
      c.drawImage(sheet, i * 1209, 0, 1209, half.height, i, 0, 1209, half.height)
      return half.toDataURL('image/png').split(',')[1]
    })
  }, frames)
  const images = scans.map((s) => Buffer.from(s, 'base64'))
  const files = [path('page-01.png'), path('page-02.png')]
  await Promise.all(images.map((data, i) => writeFile(files[i], data)))
  const mobi = path('volume.mobi'),
    pdf = path('proof.pdf')
  await writeFile(
    mobi,
    makeMobi({
      images: [...images, ...images],
      markup: '<img recindex="1"><img recindex="2"><img recindex="3"><img recindex="4">'
    })
  )
  await writeFile(pdf, makePdf(['1 0 0', '0 0 1']))
  await go(files)
  await click('autoJoin')
  await p.waitForFunction(() => document.getElementById('trimL').value === '10')
  await wait('#autoPanels:enabled')
  await auto()
  await capture('detected')
  const initial = await boxes()
  assert.equal(initial.length, 8, JSON.stringify(initial))
  for (let i = 0; i < 8; i++) {
    const [x, y, r, b] = frames[i]
    const expected = [x / 2418, y / 1876, (r - x) / 2418, (b - y) / 1876]
    assert(
      initial[i].every((v, j) => Math.abs(v - expected[j]) < 0.005),
      JSON.stringify(initial[i])
    )
  }
  assert.equal(await queue(), 8)
  await click('autoPanels')
  await wait('#scanConfirm')
  await click('scanCancel')
  assert.deepEqual(await boxes(), initial)
  await click('autoPanels')
  await select('scanDirection', 'ltr')
  await click('scanConfirm')
  await finished()
  assert.deepEqual(
    await boxes(),
    [0, 5, 6, 7, 4, 2, 3, 1].map((i) => initial[i])
  )
  await click('panelUndo')
  assert.deepEqual(await boxes(), initial)
  await p.locator('#panelInk').click({
    position: await p
      .locator('#panelInk')
      .evaluate((el) => ({ x: el.clientWidth * 0.71, y: el.clientHeight * 0.62 }))
  })
  assert.equal(await p.innerText('#panelIndex'), '3 / 8')
  await click('panelMerge')
  assert.equal(await queue(), 7)
  await click('panelUndo')
  assert.deepEqual(await boxes(), initial)
  await click('panelEarlier')
  assert.deepEqual((await boxes())[1], initial[2])
  await click('panelUndo')
  const grip = await p.locator('#panelInk .current [data-side=se]').boundingBox()
  await p.mouse.move(grip.x + 6, grip.y + 6)
  await p.mouse.down()
  await p.mouse.move(grip.x - 21, grip.y - 18, { steps: 5 })
  await p.mouse.up()
  const adjusted = await boxes()
  assert(adjusted[2][2] < initial[2][2] - 0.02)
  assert.deepEqual(adjusted[3], initial[3])
  await click('panelUndo')
  assert.deepEqual(await boxes(), initial)
  await select('bookFormat', '1920x1080')
  await p.fill('#pageSeconds', '0.25')
  await click('commitPages')
  await visible()
  const data = await persist('eight.clip.json')
  assert.equal(data.assets.length, 2)
  const clips = data.project.clips
  assert.equal(clips.length, 8)
  clips.forEach((c, i) => {
    assert.equal(c.at, 6 * i)
    assert.equal(c.len, 6)
    assert.equal(c.spread.left, 10)
    assert.equal(c.spread.right, 1)
    assert(c.crop.every((v, j) => Math.abs(v - initial[i][j]) < 0.00001))
  })
  console.log(
    'Verified eight exact source crops, scan replacement, reading order, resizing, merging, reordering, undo and contiguous timing.'
  )
  await click('deliver')
  await click('bounce')
  await wait('#save')
  await save('save', 'result.mp4')
  await click('close')
  const info = JSON.parse(
    execFileSync('ffprobe', ['-v', 'error', '-show_streams', '-of', 'json', path('result.mp4')])
  ).streams[0]
  assert.equal(+info.nb_frames, 48)
  const rgb = execFileSync('ffmpeg', [
    '-v',
    'error',
    '-i',
    path('result.mp4'),
    '-vf',
    'crop=16:16:(iw-16)/2:(ih-16)/2,scale=1:1',
    '-pix_fmt',
    'rgb24',
    '-f',
    'rawvideo',
    '-'
  ])
  const pixel = (i) => Array.from(rgb.subarray(i * 3, i * 3 + 3))
  for (let i = 0; i < 8; i++) {
    const a = pixel(6 * i),
      b = pixel(6 * i + 5)
    assert(a.every((v, j) => Math.abs(v - b[j]) < 10))
    if (i > 0)
      assert(
        a.some((v, j) => Math.abs(v - pixel(6 * i - 1)[j]) > 10),
        'Expected a cut on ' + 6 * i
      )
  }
  console.log('Verified all eight shots and seven exact cuts in the 48-frame MP4.')
  await go(mobi)
  await auto()
  assert.equal(await queue(), 8)
  await click('paperNext')
  await wait('#autoPanels:enabled')
  await auto()
  assert.equal(await queue(), 16)
  await select('scanLayout', 'pages')
  await click('scanConfirm')
  await finished()
  assert.equal(await queue(), 17)
  await click('panelUndo')
  assert.equal(await queue(), 16)
  await click('commitPages')
  await visible()
  const volume = await persist('four-pages.clip.json')
  assert.equal(volume.assets.length, 1)
  assert.deepEqual(
    volume.project.clips.map((c) => c.page),
    [...Array(8).fill(1), ...Array(8).fill(3)]
  )
  await go(files, false)
  await auto()
  assert.equal(await queue(), 5)
  const chapter = path('panels.pdf')
  // Physical PDF pages, with the same colour across the upper fold and
  // asymmetric lower columns. A page turn must cancel stale work.
  await writeFile(
    chapter,
    makePdf([0, 1], (side) => {
      const cells = side
        ? [
            [0, 0, 365, 244],
            [0, 260, 365, 210],
            [380, 0, 198, 470]
          ]
        : [
            [22, 0, 253, 112],
            [22, 128, 253, 133],
            [22, 277, 253, 193],
            [290, 0, 310, 470]
          ]
      return '0.4 0.3 0.3 rg 0 490 600 410 re f\n' + cells.map((box) => box.join(' ') + ' re f\n').join('')
    })
  )
  await go(chapter, false)
  await p.evaluate(() => {
    document.getElementById('autoPanels').click()
    document.getElementById('paperNext').click()
  })
  await wait('#autoPanels:enabled')
  assert.equal(await p.inputValue('#paperNumber'), '2')
  assert.equal(await queue(), 0)
  await click('paperPrev')
  await wait('#autoPanels:enabled')
  await click('spreadMode')
  await wait('#autoPanels:enabled')
  await auto()
  assert.equal(await queue(), 8)
  await select('scanLayout', 'top')
  await click('scanConfirm')
  await finished()
  assert.equal(await queue(), 8)
  assert.equal((await boxes())[0][2], 1)
  await go(pdf, false)
  await auto()
  assert.equal(await queue(), 0)
  assert(await p.isDisabled('#commitPages'))
  await click('panelFull')
  await click('autoPanels')
  await click('scanConfirm')
  await finished()
  assert.equal(await queue(), 1)
  assert.deepEqual(errors, [])
  console.log(
    'Verified single-page images, MOBI multi-spread drafts, PDF page-turn cancellation, panorama detection, unframed fallback and local-only processing.'
  )
} catch (e) {
  if (process.env.CAPTURE && p) await p.screenshot({ path: path('error.png') }).catch(() => {})
  throw e
} finally {
  await browser?.close()
  site.close()
  if (!process.env.CAPTURE) await rm(dir, { recursive: true, force: true })
}
