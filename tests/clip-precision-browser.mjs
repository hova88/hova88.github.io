// Public surface only. A legacy three-minute project uses the site's sample
// assets; the only other sources are synthetic clocks, flat video and tones.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtemp, rm, readFile, writeFile, stat } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { once } from 'node:events'
import { chromium } from 'playwright'
import { server } from '../scripts/serve.mjs'
import { parseProject } from '../clip/project.js'
import { timecode } from '../clip/time.js'
import { textEntry } from '../clip/art.js'
import { shots } from '../clip/reel.js'
import { parseSubtitles } from '../clip/subtitles.js'

const dir = await mkdtemp(join(tmpdir(), 'precision-test-'))
const file = (s) => join(dir, s)
const site = server()
let browser, p
const ff = (...args) =>
  execFileSync('ffmpeg', ['-loglevel', 'error', '-threads', '2', ...args], { maxBuffer: 36e6 })
const errors = []
const click = (sel) => p.click(sel)
const input = (sel, v) => p.fill(sel, String(v))
const val = (sel) => p.inputValue(sel)
const press = (key) => p.keyboard.press(key)
const cue = (i) => p.locator('.cue button:first-child').nth(i)
const cueCut = (i) => p.locator('.lane.CC .cut').nth(i)
const tc = (n) => timecode(n, 24)
const change = async (sel, value) => {
  await input(sel, value)
  await p.press(sel, 'Enter')
}
const save = async (sel, target) => {
  const dl = p.waitForEvent('download')
  await click(sel)
  await (await dl).saveAs(target)
}
const state = async () => {
  await click('#project')
  await save('#saveProject', file('out.clip.json'))
  await p.waitForSelector('#modal', { state: 'hidden' })
  return parseProject(await readFile(file('out.clip.json'), 'utf8')).project
}
const load = async (src, files = []) => {
  await click('#project')
  await p.setInputFiles('#projectFile', src)
  if (files.length) await p.setInputFiles('#refs', files)
  await click('#restore')
  await p.waitForSelector('#modal', { state: 'hidden' })
  await p.waitForSelector('.lane.V1 .cut')
}
const shot = async (name) => {
  if (process.env.CAPTURE_DIR && process.env.CLEAN_SHOTS && name !== 'precision-error') {
    await p.waitForSelector('#toast', { state: 'hidden' })
    await p.waitForSelector('#notice', { state: 'hidden' })
  }
  if (process.env.CAPTURE_DIR) await p.screenshot({ path: join(process.env.CAPTURE_DIR, name + '.png') })
}
const drag = async (item, dx, opts = {}) => {
  const rect = await item.boundingBox()
  const x = rect.x + rect.width / 2,
    y = rect.y + rect.height * 0.6
  if (opts.alt) await p.keyboard.down('Alt')
  await p.mouse.move(x, y)
  await p.mouse.down()
  await p.mouse.move(x + dx, y, { steps: 6 })
  await p.waitForSelector('.dragTime')
  const label = await p.innerText('.dragTime')
  if (opts.shot) await shot(opts.shot)
  if (opts.cancel) await press('Escape')
  await p.mouse.up()
  if (opts.alt) await p.keyboard.up('Alt')
  return label
}
const fps = 24000 / 1001
const base = { src: 0, gain: 80, muted: false, fadeIn: 0, fadeOut: 0, x: 50, y: 50, opacity: 100, scale: 100 }
const clean = (arr) => arr.map(({ id, anchor, ...props }) => props)
const nonText = (p) => clean(p.clips.filter((c) => !['T1', 'CC'].includes(c.track)))
const captions = (p) => p.clips.filter((c) => c.track === 'CC')
async function prepare() {
  const assets = await Promise.all(
    shots.map(async ([name, path], i) => ({
      name,
      demo: true,
      width: i === 4 ? 0 : 1280,
      height: i === 4 ? 0 : 720,
      duration: i === 4 ? 22 : 6,
      offset: null,
      music: i === 4,
      audio: true,
      size: (await stat('clip/' + path)).size
    }))
  )
  const clips = []
  for (let i = 0; i < 31; i++)
    clips.push({ ...base, track: 'V1', id: i + 1, asset: i % 4, at: 144 * i, len: i === 30 ? 48 : 144 })
  for (let i = 0; i < 9; i++)
    clips.push({
      ...base,
      track: 'A2',
      id: i + 40,
      asset: 4,
      at: 504 * i,
      len: Math.min(504, 4368 - 504 * i)
    })
  for (let i = 0; i < 20; i++) {
    const c = textEntry(
      51 + i,
      'CC',
      i === 0 ? 0 : i === 1 ? 110 : i * 200,
      i === 0 ? 110 : i === 1 ? 26 : i === 2 ? 10 : 38,
      ['序幕', '纽约 · 地点', '短句 · 夜车'][i] || '候选说明 ' + (i + 1)
    )
    if (i === 1) c.color = '#ff605e'
    if (i === 2) c.color = '#65b6ff'
    if (i <= 1) c.anchor = 1
    clips.push(c)
  }
  clips.push(textEntry(99, 'T1', 0, 44, '章节标题', 1))
  const project = {
    name: '时序回归',
    width: 1920,
    height: 1080,
    fps: 24,
    muted: {},
    levels: { A1: 80, A2: 54 },
    clips
  }
  await writeFile(file('legacy.clip.json'), JSON.stringify({ version: 'clip/2', assets, project }))
  return project
}
try {
  site.listen(0, '127.0.0.1')
  await once(site, 'listening')
  const original = await prepare()
  const url = process.env.CLIP_URL || 'http://127.0.0.1:' + site.address().port + '/clip/'
  browser = await chromium.launch({ executablePath: process.env.CHROMIUM || '/usr/bin/chromium' })
  p = await browser.newPage({ viewport: { width: 1440, height: 900 } })
  p.on('pageerror', (e) => errors.push(e.message))
  p.on('request', (r) => {
    if (!['null', new URL(url).origin].includes(new URL(r.url()).origin) || r.method() !== 'GET')
      errors.push(r.url())
  })
  p.setDefaultTimeout(14000)
  await p.goto(url)
  await p.waitForSelector('.lane.CC .cut')
  await load(file('legacy.clip.json'))
  assert.equal(await p.innerText('#seqDuration'), tc(4368))
  const restored = await state()
  assert.deepEqual(clean(restored.clips), clean(original.clips))
  assert.deepEqual(restored.levels, original.levels)
  await click('[data-pane=sub]')
  await cue(2).click()
  await p.waitForSelector('.cut.tiny.primaryCut .grip.right')
  assert((await cueCut(2).boundingBox()).width < 8)
  const right = cueCut(2).locator('.grip.right')
  assert((await right.boundingBox()).width >= 12)
  const x = () => p.locator('#needle').evaluate((el) => el.getBoundingClientRect().x)
  const beforeX = await x()
  await click('#more')
  assert(Math.abs((await x()) - beforeX) < 1.5)
  await click('#fitAll')
  await press('z')
  assert(+(await val('#magnify')) > 16)
  const view = await p.locator('#scroll').boundingBox()
  const ticks = await p.locator('#ticks').boundingBox()
  const viewportWidth = await p.locator('#scroll').evaluate((el) => el.clientWidth)
  assert(
    Math.abs(view.x - ticks.x) < 1.5 && Math.abs(ticks.width - viewportWidth) < 2,
    JSON.stringify({ view, ticks, viewportWidth })
  )
  assert((await x()) >= view.x && (await x()) < view.x + view.width)
  const step = (await p.locator('#lines').boundingBox()).width / 4368
  await shot('focus')
  await drag(right, step, { alt: true })
  assert.equal(await val('#trim-right'), tc(411))
  await click('#undo')
  await click('#fitAll')
  await click('#jumpTrim')
  assert(await p.locator('#trim-left:focus').count())
  await press('ArrowUp')
  await press('Enter')
  assert.equal(await val('#trim-left'), tc(401))
  assert.equal(await val('#trim-right'), tc(410))
  await click('#undo')
  await p.focus('#trim-right')
  await press('ArrowUp')
  await press('Escape')
  assert.equal(await val('#trim-right'), tc(410))
  await shot('fine-trim')
  assert.match(await drag(right, 4, { alt: true, shot: 'drag' }), /裁出点.*暂停吸附/)
  assert.equal(await val('#trim-left'), tc(400))
  assert.notEqual(await val('#trim-length'), tc(10))
  await click('#undo')
  await change('#trim-length', '11f')
  assert.equal(await val('#trim-right'), tc(411))
  await click('button[aria-label="图层入点延后一帧"]')
  assert.equal(await val('#trim-left'), tc(401))
  await press(',')
  assert.equal(await val('#trim-left'), tc(400))
  assert.equal(await val('#trim-length'), tc(10))
  await press('n')
  assert.equal(await p.getAttribute('#snap', 'aria-pressed'), 'false')
  await press('n')
  const line = await p.locator('#lines').boundingBox()
  assert.match(await drag(right, (22 * line.width) / 4368, { shot: 'snap' }), /吸附/)
  assert.equal(await val('#trim-right'), tc(432))
  await click('#undo')
  await drag(right, 9, { cancel: true })
  assert.equal(await val('#trim-right'), tc(410))
  await p.locator('.lane.T1 .cut').click()
  await change('#trim-length', '00:00:03:01')
  assert.equal(await val('#trim-right'), tc(73))
  await click('#undo')
  console.log(
    'Verified 5px cue, outside trim handles, one-frame edits, snapped target, bypass, drag cancel, anchored zoom and title duration.'
  )

  await cue(1).click()
  await click('#shiftCC')
  await input('#shiftMs', -5)
  assert(await p.isDisabled('#doShift'))
  assert.match(await p.innerText('#shiftReport'), /重叠 5 帧/)
  await shot('collision')
  await click('#trimNeighbor')
  await shot('neighbor')
  assert(await p.isEnabled('#doShift'))
  assert.match(await p.innerText('#shiftReport'), /相邻字幕/)
  await click('#doShift')
  const resolved = await state()
  assert.deepEqual(
    captions(resolved)
      .slice(0, 2)
      .map(({ at, len }) => [at, len]),
    [
      [0, 105],
      [105, 26]
    ]
  )
  assert.deepEqual(nonText(resolved), nonText(original))
  await click('#undo')
  await cue(2).click()
  await cue(5).click({ modifiers: ['Shift'] })
  assert.equal(await p.innerText('#batchCount'), '已选 4')
  await click('#batchEarlier')
  let saved = await state()
  assert.deepEqual(
    captions(saved).map((v) => v.at),
    captions(original).map((v, i) => v.at - (i >= 2 && i <= 5 ? 1 : 0))
  )
  assert.deepEqual(nonText(saved), nonText(original))
  await click('#undo')
  const multiLabel = await drag(cueCut(4), -2, { alt: true, shot: 'move-group' })
  assert.match(multiLabel, /移动 4 条/)
  const grouped = await state()
  const dt = captions(grouped)[2].at - 400
  assert(dt < 0)
  assert.deepEqual(
    captions(grouped).map((v) => v.at),
    captions(original).map((v, i) => v.at + (i >= 2 && i <= 5 ? dt : 0))
  )
  assert.deepEqual(nonText(grouped), nonText(original))
  await click('#undo')
  await click('#allCC')
  await click('#shiftCC')
  await input('#shiftMs', -5)
  assert(await p.isDisabled('#doShift'))
  await click('#allowCrop')
  assert.match(await p.innerText('#shiftReport'), /裁短 1 条/)
  await click('#close')
  await cue(2).click()
  await press('g')
  await change('#jumpTime', '396f')
  await press('Shift+m')
  await change('#markName', '称呼')
  assert.equal(await p.locator('#markers button').count(), 1)
  assert(await p.isDisabled('#split'))
  await press('s')
  assert.equal(await p.locator('.lane.V1 .cut').count(), 31)
  await click('#shiftCC')
  await p.selectOption('#reference', { label: '标记 · 称呼 · ' + tc(396) })
  await p.selectOption('#binding', 'fixed')
  await shot('alignment')
  await click('#doShift')
  assert.equal(await val('#trim-left'), tc(396))
  await click('.auditionSettings summary')
  await input('input[aria-label="试听前余量秒"]', 0.3)
  await input('input[aria-label="试听后余量秒"]', 0.5)
  await click('.rollRow [type=checkbox]')
  await press('r')
  await p.waitForSelector('#audition[aria-pressed=true]')
  await p.waitForSelector('#audition[aria-pressed=false]')
  assert.equal(await p.innerText('#pc'), tc(396 + 10 + 12 - 1))
  saved = await state()
  assert.equal(captions(saved)[2].fixed, true)
  assert.equal(captions(saved)[2].anchor, undefined)
  assert.deepEqual(nonText(saved), nonText(original))
  assert.deepEqual(saved.levels, original.levels)
  console.log(
    'Verified CC-only batch movements, blocking conflicts, opt-in cropping, marker alignment and padded A1 audition.'
  )

  await cue(2).click()
  await p.locator('.cue input').nth(4).click()
  await click('[data-color="#ffdd78"]')
  await click('[data-effect="rule"]')
  await click('[data-effect="box"]')
  await p.locator('.plate input[type="range"]').fill('56')
  await shot('multi-color')
  await click('#styleLibrary')
  await change('#presetName', '章节 · 暖黄')
  await cue(0).click()
  await p.locator('.y input[type="range"]').fill('76')
  await click('#syncStyle')
  await shot('sync')
  assert.equal(await p.locator('#syncFields input:checked').count(), 3)
  assert.equal(
    await p
      .locator(
        '#syncFields input[name=rule],#syncFields input[name=stroke],#syncFields input[name=box],#syncFields input[name=shadow]'
      )
      .count(),
    4
  )
  await click('#styleChanges summary')
  await p.waitForSelector('#styleDiff div')
  assert.equal(await p.locator('#styleDiff div').count(), 19)
  assert.match(await p.innerText('#styleDiff'), /垂直位置/)
  assert.doesNotMatch(await p.innerText('#styleDiff'), /颜色/)
  await click('#styleChanges summary')
  await click('#commitStyle')
  saved = await state()
  assert(captions(saved).every((c) => c.y === 76))
  assert.deepEqual(
    captions(saved)
      .slice(0, 5)
      .map((c) => c.color),
    ['#ffffff', '#ff605e', '#ffdd78', '#ffffff', '#ffdd78']
  )
  const fx = captions(saved)[2].fx
  assert.deepEqual(fx, { rule: true, stroke: true, box: true, shadow: true })
  assert.equal(captions(saved)[2].plate, 56)
  assert.equal(saved.styles[0].name, '章节 · 暖黄')
  assert.deepEqual(nonText(saved), nonText(original))
  await click('#syncStyle')
  await click('#allStyle')
  assert.match(await p.innerText('#syncReport'), /保护/)
  assert(await p.isChecked('#keepPalette'))
  assert(await p.isDisabled('#commitStyle'))
  await click('#keepPalette')
  assert.match(await p.innerText('#syncReport'), /将修改 1 条/)
  await click('#commitStyle')
  const after = captions(await state())[2]
  assert.equal(after.color, '#ffdd78')
  assert.deepEqual(after.fx, fx)
  await click('#undo')
  await cue(3).click()
  await click('#styleLibrary')
  await click('#presetList button:first-child')
  assert.deepEqual(captions(await state())[3].fx, fx)
  await click('#undo')
  await cue(2).click()
  await click('#safeArea')
  await p.getByRole('button', { name: '亮底可读性预览（不影响导出）' }).click()
  await p.waitForSelector('#overlapNote')
  await shot('light')
  await p.getByRole('button', { name: '暗底可读性预览（不影响导出）' }).click()
  await shot('dark')
  await p.getByRole('button', { name: '原画可读性预览（不影响导出）' }).click()
  await p.locator('#properties').evaluate((el) => (el.scrollTop = 0))
  await shot('style')
  await save('#saveSub', file('edit.srt'))
  const srt = parseSubtitles(await readFile(file('edit.srt'), 'utf8'))
  assert.equal(srt.length, 20)
  assert.equal(srt[2].start, 396 / 24)
  await state()
  await load(file('out.clip.json'))
  const round = await state()
  assert.deepEqual(clean(round.clips), clean(saved.clips))
  assert.deepEqual(round.styles, saved.styles)
  assert.deepEqual(round.markers, saved.markers)
  console.log(
    'Verified selective style sync, protected exceptions, combined effects, presets, SRT and untouched picture and mix after relinking.'
  )

  await click('#deliver')
  await p.selectOption('#quality', '2160')
  await p.selectOption('#bitrate', 'fine')
  assert.equal(await p.innerText('#actualSize'), '1920 × 1080')
  assert.match(await p.innerText('#estimate'), /382 MB/)
  assert(await p.isDisabled('#bounce'))
  assert(await p.isEnabled('#streamOut'))
  await shot('delivery')
  await click('#smaller')
  assert(await p.isEnabled('#bounce'))
  assert.equal(await val('#bitrate'), 'standard')
  assert.equal(await p.innerText('#actualSize'), '1920 × 1080')
  await click('#close')
  await p.evaluate(() => {
    window.realPicker = window.showSaveFilePicker
    window.showSaveFilePicker = undefined
  })
  await click('#deliver')
  await p.selectOption('#quality', '2160')
  await p.selectOption('#bitrate', 'fine')
  assert(!(await p.isVisible('#streamOut')))
  assert.match(await p.innerText('#limit'), /桌面 Chrome 或 Edge/)
  await p.selectOption('#movieFormat', 'mov')
  assert(await p.isHidden('#streamOut'))
  assert(await p.isHidden('#bounce'))
  assert(await p.isHidden('#smaller'))
  assert.match(await p.innerText('#limit'), /无损母版需要直接写入/)
  await p.selectOption('#movieFormat', 'mp4')
  await click('#smaller')
  assert(await p.isEnabled('#bounce'))
  await click('#close')
  await p.evaluate(() => {
    window.showSaveFilePicker = window.realPicker
  })
  await click('#addGap')
  await input('#gapLength', '24f')
  assert(await p.isChecked('#gapTracks input[name=V1]'))
  assert(!(await p.isChecked('#gapTracks input[name=A2]')))
  await shot('space')
  await click('#commitGap')
  assert.equal(await p.innerText('#seqDuration'), tc(4368 + 24))
  assert.equal(await p.locator('.gapClip').count(), 1)
  const spaced = await state()
  assert.deepEqual(
    clean(spaced.clips.filter((c) => c.track === 'A2')),
    clean(original.clips.filter((c) => c.track === 'A2'))
  )
  assert.deepEqual(
    captions(spaced).map((c) => c.at),
    captions(round).map((c) => c.at)
  )
  await click('#undo')
  assert.equal(await p.innerText('#seqDuration'), tc(4368))
  assert.deepEqual(errors, [])
  console.log(
    'Verified 1080p ceiling, 382 MB preview guard, 241 MB alternative and explicit-track black gap.'
  )

  await checkLongSource()
  await checkGapRender()
  assert.deepEqual(errors, [])
} catch (e) {
  if (p && !p.isClosed()) await shot('precision-error')
  if (errors.length) console.error(errors)
  throw e
} finally {
  await browser?.close()
  site.close()
  await rm(dir, { recursive: true, force: true })
}

async function checkLongSource() {
  const long = process.env.LONG_CLIP || file('clock.mp4')
  if (!process.env.LONG_CLIP)
    ff(
      '-f',
      'lavfi',
      '-i',
      'color=c=blue:s=128x72:r=24000/1001:d=3020',
      '-c:v',
      'libx264',
      '-threads',
      '2',
      '-g',
      '48',
      '-preset',
      'ultrafast',
      long
    )
  await p.setInputFiles('#file', long)
  await p.waitForFunction(() => document.querySelector('#spec').textContent.includes('23.976'))
  const initial = [await val('#in'), await val('#out')]
  await press('g')
  await change('#jumpTime', '49:32.500')
  const where = Math.round((49 * 60 + 32.5) * fps)
  assert.equal(await p.innerText('#clock'), timecode(where, fps))
  assert.deepEqual([await val('#in'), await val('#out')], initial)
  const fraction = () => p.locator('#head').evaluate((el) => parseFloat(el.style.left))
  const ratio = await fraction()
  await click('#plus')
  assert(Math.abs((await fraction()) - ratio) < 0.02)
  await press('n')
  await press('ArrowRight')
  await press('o')
  assert.equal(await p.innerText('#length'), tc(1))
  await p.waitForSelector('#selection.narrowRange')
  for (const [side, dx] of [
    ['right', 4],
    ['left', -4]
  ]) {
    const grip = await p.locator('#' + side).boundingBox()
    assert(grip.width >= 13)
    const x = grip.x + grip.width / 2,
      y = grip.y + grip.height / 2
    assert.equal(await p.evaluate(({ x, y }) => document.elementFromPoint(x, y).id, { x, y }), side)
    await p.mouse.move(x, y)
    await p.mouse.down()
    await p.mouse.move(x + dx, y, { steps: 3 })
    await p.mouse.up()
    assert.notEqual(await p.innerText('#length'), tc(1))
    if (side === 'left') {
      assert.equal(await val('#out'), timecode(where + 1, fps))
      await change('#in', timecode(where, fps))
    } else {
      assert.equal(await val('#in'), timecode(where, fps))
      await change('#out', timecode(where + 1, fps))
    }
  }
  assert.equal(await p.innerText('#length'), tc(1))
  await press('b')
  await click('[title="命名候选选段"]')
  await change('#pinLabel', '候选 · 报幕')
  await click('#clock')
  await change('#jumpTime', '00:50:00:00')
  assert.equal(await p.innerText('#clock'), '00:50:00:00')
  await click('#newRange')
  await press('ArrowRight')
  await press('ArrowRight')
  await press('o')
  await click('#pinHere')
  assert.equal(await p.innerText('#pinCount'), '2')
  await p.locator('.pinRow button:first-child').last().click()
  assert.equal(await val('#in'), timecode(where, fps))
  assert.equal(await p.innerText('#length'), tc(1))
  await p.waitForSelector('#thumbStatus.complete', { timeout: 30000 })
  await p.locator('.pinRow [title="聚焦并循环回看"]').first().click()
  await p.waitForSelector('#preview.active')
  await click('#preview')
  await p.waitForSelector('#thumbStatus.complete', { timeout: 30000 })
  assert.match(await p.innerText('#thumbStatus'), /逐帧缩略图/)
  await shot('long')
  const data = await state()
  assert.equal(data.selections[1].label, '候选 · 报幕')
  await load(file('out.clip.json'))
  await click('#trimTab')
  await p.waitForSelector('#export:enabled')
  assert.equal(await p.innerText('#pinCount'), '2')
  await p.locator('.pinRow button:first-child').first().click()
  await p.waitForFunction(() => document.querySelector('#in').value === '00:50:00:00')
  assert.equal(await p.innerText('#length'), tc(2))
  await click('#project')
  await click('#newProject')
  await p.waitForSelector('#modal', { state: 'hidden' })
  await p.setInputFiles('#file', long)
  await p.waitForFunction(() => document.querySelector('#spec').textContent.includes('23.976'))
  await press('g')
  await change('#jumpTime', '50:00')
  const firstFrame = Math.round(3000 * fps)
  await press('n')
  await p.focus('#in')
  await press('ArrowUp')
  await press('Escape')
  assert.equal(await val('#in'), timecode(firstFrame, fps))
  await p.focus('#in')
  await press('Shift+ArrowUp')
  await press('Enter')
  assert.equal(await val('#in'), timecode(firstFrame + 10, fps))
  await press('b')
  const only = await state()
  assert.equal(only.clips.length, 0)
  assert.equal(only.selections[0].from, firstFrame + 10)
  await p.reload()
  await p.waitForSelector('#screen .CC')
  const restoreOnly = async (files = []) => {
    await click('#project')
    await p.setInputFiles('#projectFile', file('out.clip.json'))
    if (files.length) await p.setInputFiles('#refs', files)
    await p.waitForSelector('#restore:enabled')
    assert.equal(await p.innerText('#restore'), '载入选段夹')
    await click('#restore')
    await p.waitForSelector('#modal', { state: 'hidden' })
    await p.waitForSelector('#trim:visible')
  }
  await restoreOnly()
  await p.waitForSelector('.pinRow')
  assert.match(await p.innerText('.pinRow'), /待关联/)
  await click('.pinRow button:first-child')
  await p.setInputFiles('#pinFile', file('legacy.clip.json'))
  await p.waitForFunction(() => document.querySelector('#pinMissing')?.textContent.includes('不符'))
  await p.setInputFiles('#pinFile', long)
  await p.waitForFunction((v) => document.querySelector('#in').value === v, timecode(firstFrame + 10, fps))
  assert.equal(await p.innerText('#pinCount'), '1')
  await p.reload()
  await p.waitForSelector('#screen .CC')
  await restoreOnly([long])
  await p.waitForFunction((v) => document.querySelector('#in').value === v, timecode(firstFrame + 10, fps))
  assert.equal(await p.innerText('#pinCount'), '1')
  console.log('Verified candidate-only save, reload, optional relink, file mismatch and frame boundaries.')
  console.log(
    'Verified long 23.976 fps source, real-time and NDF jump, I/O, one-frame range, stable zoom, named pins, looping and project restore.'
  )
}

async function checkGapRender() {
  const vid = file('tone.mp4'),
    bed = file('bed.wav')
  ff(
    '-f',
    'lavfi',
    '-i',
    'color=c=0x185ba4:s=640x360:d=3:r=24',
    '-f',
    'lavfi',
    '-i',
    'sine=frequency=995:sample_rate=48000:duration=3',
    '-c:v',
    'libx264',
    '-threads',
    '2',
    '-c:a',
    'aac',
    vid
  )
  ff('-f', 'lavfi', '-i', 'sine=frequency=455:sample_rate=48000:duration=4', bed)
  const assets = [
    {
      name: 'tone.mp4',
      size: (await stat(vid)).size,
      width: 640,
      height: 360,
      duration: 3,
      offset: null,
      audio: true
    },
    { name: 'bed.wav', size: (await stat(bed)).size, music: true, duration: 4, offset: null, audio: true }
  ]
  const c = { ...textEntry(3, 'CC', 6, 12, '字幕 · TEST'), anchor: 1 }
  const project = {
    fps: 24,
    width: 640,
    height: 360,
    muted: {},
    clips: [
      { ...base, track: 'V1', id: 1, at: 0, len: 72, asset: 0 },
      { ...base, track: 'A2', id: 2, at: 0, len: 96, asset: 1 },
      c,
      textEntry(4, 'T1', 0, 22, '章节', 1)
    ]
  }
  await writeFile(file('short.clip.json'), JSON.stringify({ version: 'clip/2', project, assets }))
  await load(file('short.clip.json'), [vid, bed])
  await click('[data-pane=sub]')
  await cue(0).click()
  await click('[data-effect=box]')
  await click('[data-effect=rule]')
  await click('[data-color="#ffdd78"]')
  await p.locator('.y input[type=range]').fill('72')
  await p.locator('.x input[type=range]').fill('8')
  await p.waitForSelector('#overlapNote')
  assert.match(await p.innerText('#overlapNote'), /重叠/)
  await shot('overlap')
  await p.locator('.y input[type=range]').fill('92')
  await p.locator('.x input[type=range]').fill('50')
  await p.getByRole('button', { name: '亮底可读性预览（不影响导出）' }).click()
  await click('#snapshot')
  await save('#save', file('snapshot.png'))
  await click('#close')
  await click('#pc')
  await change('#jumpTime', '24f')
  await click('#addGap')
  await click('#gapTracks input[name=V1]')
  await click('#gapTracks input[name=CC]')
  await click('#commitGap')
  const projectWithGap = await state()
  assert.equal(projectWithGap.clips.find((v) => v.gap).at, 24)
  await load(file('out.clip.json'))
  await p.evaluate(() => {
    window.showSaveFilePicker = async () =>
      (await navigator.storage.getDirectory()).getFileHandle('gap.mp4', { create: true })
    window.showOpenFilePicker = async ({ startIn }) => {
      window.locationFile = startIn.name
      throw new DOMException('Cancel', 'AbortError')
    }
  })
  await click('#deliver')
  await click('#streamOut')
  await p.waitForFunction(() => document.querySelector('#title').innerText === '合成已保存', null, {
    timeout: 60000
  })
  await click('#locateSaved')
  assert.equal(await p.evaluate(() => window.locationFile), 'gap.mp4')
  await click('#viewSaved')
  await p.waitForFunction(() => document.querySelector('#message video')?.readyState >= 2)
  const dl = p.waitForEvent('download')
  await p.evaluate(() => {
    const link = document.createElement('a')
    link.href = document.querySelector('#message video').src
    link.download = 'gap.mp4'
    link.click()
  })
  const output = file('gap.mp4')
  await (await dl).saveAs(output)
  const info = JSON.parse(
    execFileSync('ffprobe', ['-v', 'error', '-of', 'json', '-show_streams', output])
  ).streams
  assert.equal(info.find((s) => s.codec_type === 'video').nb_frames, '96')
  assert(info.some((s) => s.codec_name === 'aac'))
  const sample = (path, t = 0) =>
    ff('-ss', String(t), '-i', path, '-frames:v', '1', '-pix_fmt', 'rgb24', '-f', 'rawvideo', '-')
  const still = sample(file('snapshot.png'))
  assert(still[2] > 120 && still[0] < 45)
  const yellowCount = (data) => {
    let n = 0
    for (let i = 640 * 3 * 285; i < data.length; i += 3)
      if (data[i] > 190 && data[i + 1] > 135 && data[i + 2] < 175) n++
    return n
  }
  assert(yellowCount(still) > 10)
  assert.equal(yellowCount(sample(output, 5 / 24)), 0)
  assert(yellowCount(sample(output, 6 / 24)) > 10)
  assert(yellowCount(sample(output, 17 / 24)) > 10)
  assert.equal(yellowCount(sample(output, 18 / 24)), 0)
  assert(sample(output, 23 / 24)[2] > 120)
  assert(sample(output, 24 / 24)[2] < 8)
  assert(sample(output, 47 / 24)[2] < 8)
  assert(sample(output, 48 / 24)[2] > 120)
  const pcm = ff('-i', output, '-ac', '1', '-ar', '48000', '-f', 'f32le', '-')
  function level(seconds, hz) {
    let a = 0,
      b = 0
    for (let i = 0; i < 9600; i++) {
      const k = pcm.readFloatLE((Math.round(seconds * 48000) + i) * 4)
      a += k * Math.sin((i * 2 * Math.PI * hz) / 48000)
      b += k * Math.cos((i * 2 * Math.PI * hz) / 48000)
    }
    return Math.hypot(a, b) / 4800
  }
  for (const t of [0.4, 1.4, 2.4, 3.4]) {
    assert(level(t, 455) > 0.05)
    assert(t === 1.4 ? level(t, 995) < 0.002 : level(t, 995) > 0.05)
  }
  console.log(
    'Verified gap project round trip, exact CC and black frame boundaries, monitoring overlays excluded from export, 96 frames, original silence and uninterrupted music, file handle reveal and replay.'
  )
}
