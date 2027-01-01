import assert from 'node:assert/strict'
import { once } from 'node:events'
import { readFile } from 'node:fs/promises'
import { chromium } from 'playwright'
import { server } from '../scripts/serve.mjs'
import { parseProject } from '../clip/project.js'

const site = server().listen(0, '127.0.0.1')
await once(site, 'listening')
let browser
try {
  browser = await chromium.launch({ executablePath: process.env.CHROMIUM || '/usr/bin/chromium' })
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.setDefaultTimeout(10000)
  const key = (k) => page.keyboard.press(k)
  const download = async (action) => {
    const pending = page.waitForEvent('download')
    await action()
    return readFile(await (await pending).path(), 'utf8')
  }
  await page.goto('http://127.0.0.1:' + site.address().port + '/clip/')
  await page.waitForSelector('#reviewFlag')
  const chapters = await page.locator('#markers button').count()
  await key('Space')
  await page.waitForFunction(() => +document.querySelector('#shuttle').value > 4)
  await key('b')
  const point = Number(await page.inputValue('#shuttle'))
  await page.waitForFunction((t) => +document.querySelector('#shuttle').value > t + 5, point)
  await key('Shift+b')
  const row = page.locator('.reviewRow')
  assert.equal(await row.count(), 1)
  const tc = await row.locator('button').first().innerText()
  await row.locator('input[type=text]').fill('复听前一句的尾音')
  await key('Escape')
  await key('Shift+b')
  assert.equal(await row.locator('input[type=text]').inputValue(), '复听前一句的尾音')
  await row.locator('input[type=checkbox]').check()
  assert.equal(await page.innerText('#reviewCount'), '0')
  assert.match(await download(() => page.click('#reviewExport')), /已处理  复听前一句的尾音/)
  await row.getByText('回看', { exact: true }).click()
  await page.waitForFunction(() => +document.querySelector('#shuttle').value > 25)
  await page.waitForFunction((t) => document.querySelector('#pc').textContent === t, tc)
  await page.waitForTimeout(160)
  assert.equal(await page.innerText('#pc'), tc)
  await key('b')
  await key('b')
  assert.equal(await page.innerText('#reviewCount'), '1')
  assert.equal(await page.locator('#reviewPins button').count(), 1)
  assert.equal(await page.locator('#markers button').count(), chapters)
  const { project } = parseProject(await download(() => key('Control+s')))
  assert.equal(project.reviewNotes.length, 1)
  assert.equal(project.reviewNotes[0].text, '复听前一句的尾音')
  assert.equal(project.reviewNotes[0].done, false)
  await key('Shift+r')
  await page.waitForFunction(() => +document.querySelector('#shuttle').value > 25)
  await key('Shift+r')
  assert.equal(await page.innerText('#pc'), tc)
  await page.click('#reviewList')
  await row.getByText('删除', { exact: true }).click()
  await key('Escape')
  await key('Control+z')
  assert.equal(await page.innerText('#reviewCount'), '1')
  const jump = async (frame) => {
    await key('g')
    await page.fill('#jumpTime', frame + 'f')
    await page.click('#goTime')
  }
  await page.locator('.lane.A2 .cut').first().click()
  await jump(48)
  await key('s')
  assert.equal(await page.locator('.lane.A2 .cut').count(), 2)
  await jump(28)
  const player = await page.locator('#screen audio').first().elementHandle()
  await key('Space')
  await page.waitForFunction(() => +document.querySelector('#shuttle').value > 55)
  assert.ok(await player.evaluate((a) => a.isConnected && !a.paused && !a.seeking))
  await key('Space')
  for (const width of [320, 390, 768, 1024, 1280, 1440]) {
    await page.setViewportSize({ width, height: 850 })
    const over = await page.locator('#programBar').evaluate((el) => el.scrollWidth - el.clientWidth)
    assert.ok(over <= 1, 'Monitor toolbar overflows by ' + over + ' at width ' + width)
  }
  assert.deepEqual(errors, [])
  console.log('Verified live review, cue notes, save, undo, export, range replay and small screens.')
} finally {
  await browser?.close()
  site.close()
}
