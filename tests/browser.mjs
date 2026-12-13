// Project smoke tests on actual Three.js/WebGL plus a browser without WebGL 2.
// No external accounts or data writes are used.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { series, route, controlText } from '../vis/series.js'
import { tracks } from '../vis/audio/timing.js'
import { browserTest } from './support.mjs'

const expectedText = (model) => model.metrics.map((x) => x.join('')).join('')
const checkWidth = async (page) => {
  const size = await page.evaluate(() => [document.documentElement.scrollWidth, innerWidth])
  assert.ok(size[0] <= size[1], page.url() + ' ' + size)
}

await browserTest(async (browser, origin) => {
  const errors = []
  async function testPage(width = 1290, height = 810) {
    const p = await browser.newPage({ viewport: { width, height }, reducedMotion: 'reduce' })
    p.setDefaultTimeout(75000)
    p.on('pageerror', (err) => {
      errors.push(err.message)
      console.error(p.url(), err)
    })
    p.on('console', (msg) => {
      if (msg.type() === 'error' || msg.text().includes('使用预渲染分镜'))
        errors.push(p.url() + ' ' + msg.text().slice(0, 220))
    })
    p.on('response', (res) => {
      if (res.status() >= 400) errors.push(res.status() + ' ' + res.url())
    })
    return p
  }
  if (!process.argv.includes('--mobile-only')) {
    const gallery = await testPage()
    await gallery.goto(origin + '/vis/')
    await gallery.waitForSelector('.hero-art.loaded')
    assert.equal(await gallery.locator('.chapters li:visible').count(), series.length)
    assert.equal(await gallery.locator('.host canvas').count(), 0)
    await gallery.click('.rotate')
    await gallery.waitForSelector('#studio canvas')
    for (const n of [1, 2, 3, 0]) {
      const button = gallery.locator('.lenses button').nth(n)
      await button.click()
      assert.equal(await button.getAttribute('aria-pressed'), 'true')
    }
    await gallery.mouse.move(585, 351)
    await gallery.mouse.down()
    await gallery.mouse.move(666, 376)
    await gallery.mouse.up()
    assert.equal(await gallery.locator('.lenses button[aria-pressed="true"]').count(), 0)
    const blade = gallery.locator('#blade')
    await gallery.click('[data-lens="4"]')
    assert.equal(await blade.inputValue(), '40')
    assert.equal(await blade.getAttribute('step'), '0.25')
    assert.match(await blade.getAttribute('aria-valuetext'), /乘员舱/)
    assert.equal(gallery.url(), origin + '/vis/#cutaway')
    await blade.press('End')
    assert.equal(await gallery.textContent('#turn-hint'), '双电机底盘')
    await blade.press('Home')
    assert.equal(await gallery.textContent('#turn-hint'), '完整车身')
    await gallery.click('[data-lens="0"]')
    assert.ok(await blade.isHidden())
    assert.equal(gallery.url(), origin + '/vis/')
    await gallery.click('[data-lens="4"]')
    await gallery.keyboard.press('Escape')
    await gallery.waitForSelector('#studio canvas', { state: 'detached' })
    assert.equal(gallery.url(), origin + '/vis/')
    await gallery.goto(origin + '/vis/#systems')
    await gallery.waitForFunction(() => window.scrollY > window.innerHeight / 2)
    assert.equal(
      await gallery.locator('.chapters li:visible').count(),
      series.filter((e) => e.group === 2).length
    )
    for (const i of [0, 1, 2, -1]) {
      await gallery.click('#filters [data-group="' + i + '"]')
      const cards = series.filter((e) => i < 0 || e.group === i)
      assert.equal(await gallery.locator('.chapters li:visible').count(), cards.length)
    }
    assert.ok(gallery.url().endsWith('#library'))
    await gallery.setViewportSize({ width: 320, height: 685 })
    await checkWidth(gallery)
    await gallery.close()
    console.log('Gallery loads a WebGL vehicle and filters all chapters')

    const page = await testPage()
    let scenes = 0
    for (const ep of series) {
      const data = JSON.parse(readFileSync('vis/frames/' + ep.id + '.json'))
      await page.goto(origin + route(ep))
      await page.waitForSelector('#player[data-mode="webgl"]')
      await page.waitForSelector('.host canvas')
      await page.evaluate(() => document.fonts.ready)
      const steps = page.locator('.steps button')
      assert.equal(await steps.count(), ep.steps.length)
      for (const [i, step] of ep.steps.entries()) {
        if (i) await steps.nth(i).click()
        const metrics = page.locator('#metrics')
        const title = await page.textContent('#question')
        assert.equal(title, step.title)
        assert.equal(await page.textContent('#source'), step.evidence)
        const expected = data[i][step.control.value]
        assert.equal(await metrics.textContent(), expectedText(expected), ep.id + ' ' + i + ' metrics')
        assert.equal(await page.textContent('#formula'), expected.math)
        if (expected.trace) {
          await page.click('#learn')
          await page.waitForSelector('#trace table')
          assert.equal(await page.textContent('#trace h3'), expected.trace.title)
          const content = await page
            .locator('#trace tbody tr')
            .evaluateAll((rows) => rows.map((row) => Array.from(row.cells, (cell) => cell.textContent)))
          assert.deepEqual(
            content,
            expected.trace.rows.map((r) => r.map(String))
          )
          await page.keyboard.press('Escape')
        }
        await checkWidth(page)
        assert.equal(
          await page.evaluate(
            () =>
              document.querySelector('#metrics').scrollWidth <=
              document.querySelector('#metrics').clientWidth + 2
          ),
          true,
          ep.id + ' readings fit'
        )
        if (await page.isVisible('#camera')) {
          await page.click('#camera')
          if (ep.id === 'bevfusion' && i === 0) {
            await page.waitForSelector('#depth[open] canvas')
            assert.ok(page.url().endsWith('#ray-2-6616'))
            assert.equal(await page.textContent('#ray-measure'), '10.06')
            assert.equal(await page.textContent('#ray-range'), '11.28')
            assert.equal(await page.textContent('#ray-pixel'), '(293.5, 438.3) px')
            assert.equal(await page.inputValue('#ray-amount'), '0')
            const photo = page.locator('#depth figure')
            await photo.press('ArrowRight')
            assert.notEqual(await page.textContent('#ray-id'), '回波 #6616')
            await photo.press('Enter')
            assert.equal(await page.textContent('#ray-id'), '回波 #6616')
            await page.locator('#ray-amount').press('End')
            assert.equal(await page.getAttribute('#ray-amount', 'aria-valuetext'), '实测点云')
            for (let k = 0; k < 6; k++) {
              await page.click('[data-eye="' + k + '"]')
              assert.ok(page.url().includes('#ray-' + (1 + k) + '-'))
              assert.equal(await page.isVisible('#ray-pin'), true)
            }
            await page.keyboard.press('Escape')
            await page.waitForSelector('#depth canvas', { state: 'detached' })
            assert.equal(page.url(), origin + route(ep))
          } else {
            await page.waitForFunction(() => document.querySelector('#zoom img').naturalWidth === 1600)
            assert.ok((await page.textContent('#zoom p')).includes('投影'))
            await page.keyboard.press('Escape')
          }
        }
        // Change the actual control. Then check that both the state and the reset
        // survive a round trip without hauling any non-defaults to the next test.
        const control = step.control
        const value = control.options
          ? (control.value + 1) % control.options.length
          : control.value === control.max
            ? control.min
            : control.max
        if (control.options) await page.locator('.choices button').nth(value).click()
        else await page.locator('#slider').press(value === control.max ? 'End' : 'Home')
        await page.waitForFunction(() => !document.querySelector('#default').hidden)
        await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))))
        assert.equal(
          await page.textContent('#readout'),
          ep.id === 'bevformer' && i === 2 ? '(1.00, 0.35)' : controlText(control, value)
        )
        assert.doesNotMatch(await metrics.textContent(), /NaN|undefined|Infinity/)
        if (ep.id === 'emma') {
          assert.equal(
            await page.textContent('#outcome strong'),
            ['-15.00 m', '0.48 cm', '2 类', '25.60 m'][i]
          )
        }
        if (ep.id === 'waymo-driver' && (i === 1 || i === 3)) {
          assert.equal(await page.textContent('#outcome strong'), i === 1 ? '-8.00 m/s' : '94.6%')
        }
        if (ep.id === 'vad') {
          // Match the rebuilt loupe, hinge, rotating hand and moving gauge
          // against the actual limits of the four controls.
          assert.equal(await page.textContent('#outcome strong'), ['0.57 cm', '0.950', '2.83 m', '0.000'][i])
          if (i === 0) assert.match(await page.textContent('.markers'), /24 段折线/)
        }
        await page.click('#default')
        await page.waitForFunction(
          (text) => document.querySelector('#metrics').textContent === text,
          expectedText(expected)
        )
        if (ep.id === 'emma') {
          assert.equal(await page.locator('#waypoint').isVisible(), i === 1 || i === 3)
          const waitValue = (v) =>
            page.waitForFunction((s) => document.querySelector('#outcome strong').textContent === s, v)
          if (i === 1) {
            assert.equal(await page.locator('#waypoint option').count(), 23)
            await page.selectOption('#waypoint', '6')
            await waitValue('0.19 cm')
            assert.match(await page.textContent('#formula'), /2\.9,-5\.3\)/)
            await page.locator('.choices button').nth(2).click()
            await page.waitForFunction(() =>
              document.querySelector('#formula').textContent.includes('2.90,-5.30')
            )
            await waitValue('0.19 cm')
            await page.click('#default')
            await waitValue('5.22 cm')
            assert.equal(await page.inputValue('#waypoint'), '11')
          }
          if (i === 3) {
            assert.equal(await page.locator('#waypoint option').count(), 8)
            await waitValue('25.50 m')
            await page.selectOption('#waypoint', '5')
            await waitValue('31.62 m')
            await page.locator('.choices button').nth(1).click()
            await waitValue('32.00 m')
            await page.click('#learn')
            assert.match(await page.textContent('#trace tr.highlight'), /^5619\.20,0\.00/)
            await page.keyboard.press('Escape')
            await page.selectOption('#waypoint', '0')
            await waitValue('25.60 m')
            await page.click('#default')
            await waitValue('25.50 m')
          }
        }
        if (ep.id === 'waymo-world-model') {
          const select = page.locator('#waypoint')
          assert.ok(await select.isVisible())
          const check = (v) =>
            page.waitForFunction((s) => document.querySelector('#outcome strong').textContent === s, v)
          const home = ['3', '0', '2', '2'][i]
          const alt = ['1', '1', '1', '0'][i]
          const rest = ['9.00 m', '未挡', '52.7%', '21.60 px'][i]
          await check(rest)
          assert.equal(await select.inputValue(), home)
          if (i === 0) {
            await page.waitForFunction(() =>
              ['193.7 px', '97.9 px'].every((s) => document.querySelector('.markers').textContent.includes(s))
            )
          }
          await select.selectOption(alt)
          await check(['1.00 m', '遮挡', '79.4%', '0.00 px'][i])
          if (i === 2) {
            await page.locator('.choices button').nth(2).click()
            await check('42.1%')
            await page.waitForFunction(() =>
              document.querySelector('.markers').textContent.includes('15.0 m · 42.1%')
            )
          }
          if (i === 3) {
            await select.selectOption('1')
            await check('15.41 px')
            await page.locator('#slider').press('Home')
            await check('34.70 px')
            await page.click('#learn')
            assert.match(await page.textContent('#trace tr.highlight'), /^右缘/)
            await page.keyboard.press('Escape')
          }
          await page.click('#default')
          await check(rest)
          assert.equal(await select.inputValue(), home)
        }
        if (ep.id === 'xpeng-vla') {
          assert.equal(await page.locator('#waypoint').isVisible(), i === 1 || i === 3)
          const match = (v) =>
            page.waitForFunction((s) => document.querySelector('#outcome strong').textContent === s, v)
          if (i === 1) {
            await match('1.636 m/s²')
            assert.equal(await page.inputValue('#waypoint'), '4')
            await page.selectOption('#waypoint', '2')
            await page.waitForFunction(() =>
              document.querySelector('.markers').textContent.includes('已走 8.25 m')
            )
            await page.click('#learn')
            assert.match(await page.textContent('#trace tr.highlight'), /^1\.8333\.008\.2504\.750$/)
            await page.keyboard.press('Escape')
            await page.locator('#slider').press('End')
            await match('0.947 m/s²')
            assert.equal(await page.inputValue('#waypoint'), '2')
            await page.click('#default')
            await match('1.636 m/s²')
            assert.equal(await page.inputValue('#waypoint'), '4')
          }
          if (i === 3) {
            await match('1.20 m')
            await page.locator('#slider').press('End')
            await match('3.00 m')
            await page.selectOption('#waypoint', '1')
            await match('2.250 m/s²')
            await page.click('#learn')
            assert.match(await page.textContent('#trace tr.highlight'), /^重算2\.250/)
            await page.keyboard.press('Escape')
            await page.click('#default')
            await match('1.20 m')
            assert.equal(await page.inputValue('#waypoint'), '0')
          }
        }
        if (ep.id === 'waymo-driver') {
          assert.equal(await page.locator('#waypoint').isVisible(), i === 1 || i === 3)
          const waitValue = (v) =>
            page.waitForFunction((s) => document.querySelector('#outcome strong').textContent === s, v)
          if (i === 1) {
            await waitValue('4.00 m/s')
            await page.locator('#slider').evaluate((el) => {
              el.value = 90
              el.dispatchEvent(new Event('input', { bubbles: true }))
            })
            await waitValue('0.00 m/s')
            await page.selectOption('#waypoint', '4')
            await waitValue('2.53 m/s')
            await page.click('#learn')
            assert.match(await page.textContent('#trace tr.highlight'), /^0\.50012\.649/)
            await page.keyboard.press('Escape')
            await page.click('#default')
            await waitValue('4.00 m/s')
            assert.equal(await page.inputValue('#waypoint'), '0')
          }
          if (i === 3) {
            await waitValue('95.2%')
            await page.selectOption('#waypoint', '1')
            await waitValue('93.7%')
            await page.locator('.choices button').nth(2).click()
            await waitValue('91.9%')
            await page.click('#learn')
            assert.match(await page.textContent('#trace tr.highlight'), /91\.9%8\.1/)
            await page.keyboard.press('Escape')
            await page.click('#default')
            await waitValue('95.2%')
            assert.equal(await page.inputValue('#waypoint'), '0')
          }
        }
        if (ep.id === 'diffusiondrive') {
          assert.equal(await page.locator('#waypoint').isVisible(), i === 1 || i === 2)
          assert.equal(await page.locator('#barrier').isVisible(), i === 3)
          const waitValue = (v) =>
            page.waitForFunction((s) => document.querySelector('#outcome strong').textContent === s, v)
          if (i === 1) {
            await waitValue('1.86%')
            await page.selectOption('#waypoint', '5')
            await waitValue('100.00%')
            await page.click('#default')
            await waitValue('1.86%')
            assert.equal(await page.inputValue('#waypoint'), '11')
          }
          if (i === 2) {
            await page.selectOption('#waypoint', '12')
            await waitValue('0.314 m')
            await page.click('#learn')
            assert.match(await page.textContent('#trace tr.highlight'), /^12/)
            await page.keyboard.press('Escape')
            await page.click('#default')
            await waitValue('0.827 m')
          }
          if (i === 3) {
            await waitValue('右转')
            await page.click('#barrier')
            await waitValue('直行')
            assert.equal(await page.textContent('#barrier'), '放回路障')
            await page.click('#default')
            await waitValue('右转')
          }
        }
        if (ep.id === 'bevfusion' && i === 2) {
          const check = async (n, expected) => {
            await page.selectOption('#omit', String(n))
            await page.waitForFunction(
              (v) => document.querySelector('#outcome strong').textContent === v,
              expected
            )
          }
          await check(5, '1.0614')
          assert.match(await page.textContent('#intro'), /−0.0670/)
          await check(4, '0.0000')
          await page.click('#learn')
          assert.match(await page.textContent('#trace tr.highlight'), /^1,1/)
          await page.keyboard.press('Escape')
          await check(0, '1.0146')
          await page.click('#default')
          await page.waitForFunction(() => document.querySelector('#omit').value === '-1')
        }
        if (ep.id === 'bevformer' && i === 2) {
          const at = async (selector, key, result) => {
            await page.press(selector, key)
            await page.waitForFunction(
              (v) => document.querySelector('#outcome strong').textContent === v,
              result
            )
          }
          await at('#vertical', 'End', '0.6620')
          await at('#slider', 'End', '0.9500')
          await at('#vertical', 'Home', '0.8500')
          await at('#slider', 'Home', '0.1500')
          await at('#vertical', 'End', '0.5500')
          await page.click('#default')
          await page.waitForFunction(() => document.querySelector('#outcome strong').textContent === '0.4566')
          assert.equal(await page.inputValue('#vertical'), '0.35')
        }
        if (ep.id === 'tesla-fsd-v15' && i === 7) {
          const instant = page.locator('#instant')
          assert.equal(await instant.inputValue(), '2')
          const priorPosition = await page.inputValue('#seek')
          await instant.press('Home')
          await page.waitForFunction(
            () => document.querySelector('#instant').getAttribute('aria-valuetext') === '0.00 秒'
          )
          await page.locator('#slider').press('End')
          await page.waitForFunction(() => document.querySelector('#outcome').textContent.includes('0.0 s'))
          assert.equal(await instant.inputValue(), '0')
          assert.equal(await page.inputValue('#seek'), priorPosition)
          await instant.evaluate((el) => {
            el.value = '0.86'
            el.dispatchEvent(new Event('input', { bubbles: true }))
          })
          await page.waitForFunction(
            () => document.querySelector('#instant').getAttribute('aria-valuetext') === '0.86 秒'
          )
          await page.click('#inside')
          await page.waitForSelector('#driver[open][data-mode="webgl"] #windscreen canvas', {
            timeout: 145000
          })
          assert.equal(await page.textContent('#car-bearing'), '左 54.6°')
          await page.locator('#windscreen').press('Shift+ArrowLeft')
          assert.equal(await page.inputValue('#gaze'), '10')
          assert.equal(page.url(), origin + route(ep) + '#driver-86-100')
          await page.keyboard.press('Escape')
          await page.waitForSelector('#driver canvas', { state: 'detached' })
          assert.equal(await page.inputValue('#seek'), priorPosition)
          assert.equal(await instant.inputValue(), '0.86')
          assert.equal(await page.inputValue('#slider'), '4')
          await instant.press('End')
          await page.waitForFunction(
            () => document.querySelector('#instant').getAttribute('aria-valuetext') === '4.50 秒'
          )
          await page.click('#default')
          await page.waitForFunction(() => document.querySelector('#instant').value === '2')
          assert.equal(await metrics.textContent(), expectedText(expected))
          await page.click('#inside')
          await page.waitForSelector('#driver[open][data-mode="nodal"]')
          assert.equal(await page.textContent('#look-angle'), '正前方')
          await page.click('[data-gaze=left]')
          assert.equal(await page.textContent('#look-angle'), '左 54.5°')
          assert.equal(page.url(), origin + route(ep) + '#driver-200-545')
          await page.click('#driver .dismiss')
          await page.waitForSelector('#driver .plate-face', { state: 'detached' })
          assert.equal(page.url(), origin + route(ep) + '#step-8')
          assert.equal(await page.inputValue('#seek'), priorPosition)
          assert.equal(await instant.inputValue(), '2')
        }
        assert.deepEqual(errors, [])
        scenes++
      }
      await page.click('#learn')
      assert.equal(await page.textContent('#detail'), ep.steps.at(-1).detail)
      assert.equal(await page.locator('#details .references a').count(), ep.refs.length)
      await page.click('#details .dismiss')
      await page.click('#browse')
      assert.equal(await page.locator('#menu a').count(), series.length)
      await page.keyboard.press('Escape')
      await page.keyboard.press('Home')
      assert.equal(await page.textContent('#question'), ep.steps[0].title)
      console.log(ep.name + ' · ' + ep.steps.length + ' live scenes, measurements and controls')
    }
    assert.equal(scenes, series.flatMap((e) => e.steps).length)
    await page.close()
  }
  const phone = await testPage(375, 812)
  const fsd = series.at(-1)
  const path = origin + route(fsd)
  await phone.goto(path + '#step-5')
  await phone.waitForSelector('#player[data-mode="webgl"]')
  await phone.waitForSelector('.scope.secondary')
  await checkWidth(phone)
  assert.ok((await phone.textContent('.scope.secondary')).includes('前视相机'))
  await phone.click('#labels')
  assert.ok(await phone.isVisible('.viewport.no-labels'))
  await phone.click('#overhead')
  await phone.click('#reset')
  await phone.click('#fullscreen')
  await phone.waitForSelector('#player.expanded')
  await phone.click('#fullscreen')
  await phone.waitForSelector('#player:not(.expanded)')
  await phone.click('#speed')
  assert.equal(await phone.textContent('#speed'), '1.25×')
  await phone.keyboard.press('ArrowRight')
  await phone.waitForSelector('[data-step="5"][aria-current]')
  await phone.click('#play')
  await phone.waitForSelector('#intro .now')
  await phone.waitForFunction(
    (t) => +document.querySelector('#seek').value > t + 0.1,
    tracks[fsd.id][5].start
  )
  await phone.click('#play')
  await phone.click('#audio')
  await phone.waitForFunction(
    (t) =>
      +document.querySelector('#seek').value > t + 0.5 &&
      document.querySelector('#audio').getAttribute('aria-pressed') === 'true',
    tracks[fsd.id][5].start
  )
  await phone.click('#play')
  await phone.locator('#seek').press('Home')
  assert.equal(await phone.textContent('#question'), fsd.steps[0].title)
  await phone.locator('#seek').press('End')
  assert.equal(await phone.textContent('#question'), fsd.steps.at(-1).title)
  await phone.setViewportSize({ width: 320, height: 664 })
  await checkWidth(phone)
  await phone.close()
  console.log('Small screens, fullscreen controls, deep links, playback, voice and scrubbing')

  const fallback = await testPage(375, 812)
  await fallback.addInitScript(() => {
    const orig = HTMLCanvasElement.prototype.getContext
    HTMLCanvasElement.prototype.getContext = function (kind, ...rest) {
      return kind === 'webgl2' ? null : orig.call(this, kind, ...rest)
    }
  })
  await fallback.goto(origin + '/vis/')
  await fallback.click('.rotate')
  await fallback.waitForFunction(() => document.querySelector('#studio .host img')?.naturalWidth > 0)
  assert.equal(await fallback.locator('.lenses button:visible').count(), 5)
  const still = async (filename) => {
    await fallback.waitForFunction((file) => {
      const img = document.querySelector('#studio .host img')
      return img?.complete && img.naturalWidth > 0 && img.currentSrc.endsWith(file)
    }, filename)
  }
  await still('hero-tall.webp')
  for (const n of [1, 2, 3]) {
    await fallback.click('[data-lens="' + n + '"]')
    await still('lens-' + n + '-tall.webp')
  }
  await fallback.click('.close-studio')
  await fallback.waitForSelector('#studio .host img', { state: 'detached' })
  await fallback.goto(origin + '/vis/#cutaway')
  await still('section-40-tall.webp')
  const slice = fallback.locator('#blade')
  assert.equal(await slice.getAttribute('step'), '20')
  await slice.press('Home')
  for (const n of [0, 20, 40, 60, 80, 100]) {
    if (n) await slice.press('ArrowRight')
    await still('section-' + n + '-tall.webp')
  }
  await fallback.setViewportSize({ width: 810, height: 375 })
  await still('section-100.webp')
  await fallback.click('.close-studio')
  await fallback.waitForSelector('#studio .host img', { state: 'detached' })
  assert.equal(fallback.url(), origin + '/vis/')
  await fallback.setViewportSize({ width: 375, height: 812 })
  await fallback.goto(origin + '/vis/bevfusion/#ray-2-6616')
  await fallback.waitForSelector('#depth .depth-plane')
  assert.equal(await fallback.textContent('#ray-range'), '11.28')
  assert.equal(await fallback.textContent('#ray-measure'), '10.06')
  await fallback.locator('#ray-amount').press('End')
  assert.equal(await fallback.isVisible('#ray-pin'), true)
  await fallback.keyboard.press('Escape')
  await fallback.waitForSelector('#depth canvas', { state: 'detached' })
  const seat = origin + '/vis/tesla-fsd-v15/'
  await fallback.goto(seat + '#driver-200-240')
  await fallback.waitForSelector('#driver[open][data-mode="nodal"]')
  assert.equal(await fallback.textContent('#look-angle'), '左 24.0°')
  assert.deepEqual(
    await fallback.locator('#driver .plate-face').evaluateAll((images) => images.map((i) => i.naturalWidth)),
    [2323, 2323]
  )
  await fallback.keyboard.press('End')
  assert.equal(await fallback.inputValue('#gaze'), '54.5')
  await fallback.reload()
  await fallback.waitForSelector('#driver[open][data-mode="nodal"]')
  assert.equal(await fallback.textContent('#look-angle'), '左 54.5°')
  await fallback.goto(seat + '#driver-200-0')
  await fallback.waitForFunction(
    () => document.querySelector('#driver[open][data-mode="nodal"] #look-angle')?.textContent === '正前方'
  )
  await fallback.keyboard.press('Escape')
  await fallback.waitForSelector('#player[data-mode=still] .experiment')
  assert.equal(fallback.url(), seat + '#step-8')
  await checkWidth(fallback)
  for (const ep of series) {
    await fallback.goto(origin + route(ep))
    await fallback.waitForSelector('#player[data-mode="still"] .experiment')
    await fallback.waitForFunction(() => document.querySelector('.poster img').naturalWidth > 0)
    await checkWidth(fallback)
    for (const [i, s] of ep.steps.entries()) {
      if (i) await fallback.locator('.steps button').nth(i).click()
      assert.equal(await fallback.textContent('#question'), s.title)
      if (ep.id === 'emma' || ep.id === 'vad') {
        assert.doesNotMatch(await fallback.textContent('#intro'), /拖动|点选|交换相邻|翻倍|转动青色/)
        assert.equal(await fallback.isVisible('#waypoint'), false)
      }
      assert.ok((await fallback.locator('.choices button').count()) > 1)
      await fallback.locator('.choices [aria-pressed="false"]').first().click()
      await fallback.waitForSelector('#default')
      await fallback.click('#default')
      await fallback.waitForFunction(() => document.querySelector('.poster img').naturalWidth > 0)
    }
  }
  const nearEnd = async () => {
    await fallback.locator('#seek').evaluate((el) => {
      el.value = String(+el.max - 0.33)
      el.dispatchEvent(new Event('input', { bubbles: true }))
    })
    await fallback.click('#play')
  }
  // The final episode links to the comparison, rather than looping silently.
  await nearEnd()
  await fallback.waitForSelector('.ending a')
  await fallback.click('.ending a')
  await fallback.waitForURL((url) => url.hash === '#compare')
  await checkWidth(fallback)
  assert.equal(await fallback.locator('#compare .comparison-row a[title]').count(), 5)
  await fallback.goto(origin + route(series[0]))
  await fallback.waitForSelector('#player[data-mode="still"] .experiment')
  await nearEnd()
  await fallback.click('.ending a')
  await fallback.waitForURL((url) => url.pathname === route(series[1]))
  await fallback.waitForSelector('#player.playing')
  assert.equal(await fallback.getAttribute('#continuous', 'aria-pressed'), 'false')

  // Jump almost to the end to check automatic progression without waiting for a chapter.
  await fallback.goto(origin + route(series[0]) + '?play=1')
  await fallback.waitForSelector('#player.playing')
  await nearEnd()
  await fallback.waitForURL((url) => url.pathname === route(series[1]))
  await fallback.waitForSelector('#player.playing')
  await fallback.close()
  const plain = await browser.newPage({ javaScriptEnabled: false })
  await plain.goto(path)
  assert.equal(await plain.locator('#transcript section').count(), fsd.steps.length)
  assert.equal(await plain.isVisible('#transcript'), true)
  await plain.close()
  console.log('Fallback scenes, continuous play and static transcripts')
  assert.deepEqual(errors, [])
})
