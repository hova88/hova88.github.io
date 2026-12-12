import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { browserTest } from './support.mjs'

// Exercise the full Studio UI without an access token or writes to GitHub.
await browserTest(async (browser, origin) => {
  const page = await browser.newPage()
  page.setDefaultTimeout(6000)
  const events = [],
    errors = []
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text())
  })
  page.on('pageerror', (e) => errors.push(e.message))
  let revision = 1,
    next = [],
    owner = false
  const album = 'blog/pulse-of-the-machine/index.html'
  const files = new Map(['index.html', album].map((path) => [path, readFileSync(path, 'utf8')]))
  const images = new Map()
  await page.route('https://api.github.com/**', async (route) => {
    const req = route.request(),
      path = new URL(req.url()).pathname
    const ok = (json) => route.fulfill({ json, headers: { 'Access-Control-Allow-Origin': origin } })
    assert.equal(req.headers().authorization, 'Bearer simulated')
    if (path === '/user') return ok({ login: 'hova88', id: owner ? 40758050 : 11 })
    if (path === '/repos/hova88/hova88.github.io')
      return ok({
        id: 1327878921,
        owner: { id: 40758050 },
        permissions: { push: true },
        default_branch: 'master'
      })
    const [op, hash] = path.split('/git/')[1].split('/')
    if (req.method() === 'GET') {
      if (op === 'ref') return ok({ object: { sha: 'rev' + revision } })
      if (op === 'commits') return ok({ tree: { sha: 'tree' + revision } })
      if (op === 'trees')
        return ok({ tree: [...files.keys()].map((path, i) => ({ path, type: 'blob', sha: 'b' + i })) })
      if (op === 'blobs')
        return ok({
          encoding: 'base64',
          content: Buffer.from([...files.values()][Number(hash.slice(1))]).toString('base64')
        })
    }
    const body = req.postDataJSON()
    events.push([op, body])
    if (op === 'blobs') {
      images.set('asset', body.content)
      return ok({ sha: 'asset' })
    }
    if (op === 'trees') {
      next = body.tree
      assert.equal(body.base_tree, 'tree' + revision)
      return ok({ sha: 'next' })
    }
    if (op === 'commits') {
      assert.deepEqual(body.parents, ['rev' + revision])
      return ok({ sha: 'rev' + (revision + 1) })
    }
    if (op === 'refs') {
      assert.equal(body.force, false)
      for (const item of next) {
        if (item.sha === null) files.delete(item.path)
        else files.set(item.path, item.content ?? images.get(item.sha))
      }
      return ok({ object: { sha: 'rev' + ++revision } })
    }
    throw Error('unexpected API ' + path)
  })
  const click = (id) => page.locator('#' + id).click()
  const fill = (id, text) => page.locator('#' + id).fill(text)
  const ready = async () => page.waitForSelector('#library:not([inert]):visible')
  const login = async () => {
    await fill('token', 'simulated')
    await page.locator('#login button').click()
  }
  await page.goto(origin + '/studio/')
  await login()
  await page.getByText('这个 GitHub 账号没有编辑权限。').waitFor()
  assert.equal(await page.locator('#editor').isVisible(), false)
  owner = true
  await login()
  await ready()
  assert.equal(await page.locator('#token').inputValue(), '')
  await page.locator('#posts button').first().click()
  await page.waitForSelector('#editor:not([inert]):visible')
  assert.ok((await page.locator('#captions input').count()) > 20)
  await page.locator('#captions input').first().fill('保留图文布局')
  await click('show')
  const frame = page.frameLocator('#preview')
  await frame.getByText('保留图文布局').waitFor({ state: 'attached' })
  assert.ok((await frame.locator('.pulse img').count()) > 65)
  await click('back')
  await click('accept')
  await click('new')
  await fill('title', '海岸 & 山间')
  await fill('slug', 'coast')
  await fill('body', '## 记录\n\n海面。\n\n<script>window.alert(1)</script>\n')
  await page.locator('#body').press('Control+End')
  await page.locator('#imageFile').setInputFiles('vis/data/images/cam-front.jpg')
  await page.waitForFunction(() => document.querySelector('#body').value.includes('./images/'))
  const download = page.waitForEvent('download')
  await click('save')
  const file = await (await download).path()
  assert.ok(!readFileSync(file, 'utf8').includes('simulated'))
  await click('back')
  await click('accept')
  await page.locator('#draftFile').setInputFiles(file)
  await page.waitForSelector('#editor:not([inert]):visible')
  assert.equal(
    await page.textContent('#length'),
    await page
      .locator('#body')
      .evaluate((el) => Array.from(el.value.replace(/\s/gu, '')).length.toLocaleString('zh-CN') + ' 字符')
  )
  await click('show')
  await frame.getByRole('heading', { name: '记录' }).waitFor()
  assert.equal(await frame.locator('script').count(), 0)
  await frame.locator('article img').evaluate((img) => img.decode())
  assert.deepEqual(events, [])
  await click('publish')
  await click('accept')
  await ready()
  assert.deepEqual(
    events.map(([op]) => op),
    ['blobs', 'trees', 'commits', 'refs']
  )
  assert.equal(files.size, 4)
  assert.ok(files.get('index.html').includes('海岸 &amp; 山间'))
  const index = await browser.newPage()
  await index.route(origin + '/__home', (r) =>
    r.fulfill({ contentType: 'text/html', body: files.get('index.html') })
  )
  await index.goto(origin + '/__home')
  await index.evaluate(() => document.fonts.ready)
  assert.equal(await index.locator('#articles li').count(), 2)
  assert.equal(await index.locator('#articles h2').last().textContent(), 'The Very Pulse of the Machine')
  assert.equal(await index.locator('#articles h2').first().textContent(), '海岸 & 山间')
  for (const width of [1440, 768, 390, 320]) {
    await index.setViewportSize({ width, height: 850 })
    assert.ok(await index.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  }
  await index.close()
  await page.locator('#posts li').filter({ hasText: '海岸' }).getByRole('button').click()
  await page.waitForSelector('#editor:not([inert]):visible')
  assert.ok((await page.locator('#body').inputValue()).includes('海面。'))
  await fill('excerpt', '这是一次更新')
  await click('publish')
  await click('accept')
  await ready()
  assert.ok(files.get('blog/coast/index.html').includes('这是一次更新'))
  await page.locator('#posts li').filter({ hasText: '海岸' }).getByRole('button').click()
  await click('unpublish')
  await click('accept')
  await ready()
  assert.deepEqual([...files.keys()], ['index.html', album])
  assert.equal(files.get('index.html'), readFileSync('index.html', 'utf8'))
  assert.equal(files.get(album), readFileSync(album, 'utf8'))
  await click('signout')
  assert.deepEqual(await page.evaluate(() => [localStorage.length, sessionStorage.length]), [0, 0])
  assert.deepEqual(errors, [])
  console.log(
    'Studio passed: denied account, album, draft round-trip, image, preview, create, edit, remove, sign out'
  )
})
