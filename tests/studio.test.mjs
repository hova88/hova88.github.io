import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { github } from '../studio/github.js'
import { renderPost, validate, updateIndex } from '../studio/render.js'

const author = { id: 40758050, login: 'hova88' }
const project = { id: 1327878921, owner: author, default_branch: 'master', permissions: { push: true } }
const post = {
  date: '2026-12-10',
  title: '<hello> & $&',
  excerpt: '<a>',
  slug: 'hello',
  body: '你好\n\n## lab\n\n<script>bad()</script> [x](javascript:alert(1)) ![z](./images/a.png)'
}
const home = readFileSync('index.html', 'utf8')

test('owner ID and server-reported write access required before any writes', async () => {
  for (const [account, repo] of [
    [{ ...author, id: 11 }, project],
    [author, { ...project, permissions: { push: false } }],
    [author, { ...project, owner: { id: 0 } }]
  ]) {
    const c = github('test', async (url, init) => {
      assert.equal(init.method, 'GET')
      return Response.json(url.endsWith('/user') ? account : repo)
    })
    await assert.rejects(c.open(), /权限/)
    await assert.rejects(c.read({ files: new Map([['p', 's']]) }, 'p'), /验证作者/)
  }
})
test('reject expired credentials', async () => {
  const c = github('test', async () => new Response(null, { status: 401 }))
  await assert.rejects(c.open(), /过期/)
  c.close()
  await assert.rejects(c.open(), /重新登录/)
})
test('never replace a newer commit or write using a stale login', async () => {
  const calls = []
  let current = author
  const c = github('test', async (url, init) => {
    calls.push(init.method)
    return Response.json(
      url.endsWith('/user') ? current : url.endsWith('/master') ? { object: { sha: 'new' } } : project
    )
  })
  const send = () =>
    c.publish({ base: 'old', files: new Map() }, { slug: 'hello', action: 'create', index: 'home', article: 'hi' })
  await assert.rejects(send(), /远端/)
  current = { ...author, id: 11 }
  await assert.rejects(send(), /编辑权限/)
  assert.ok(calls.every((m) => m === 'GET'))
})
test('markdown, metadata and index preserve text without executable markup or replacement patterns', () => {
  validate(post)
  for (const slug of ['.', '../other', '', 'bogus/path', 'bad--path'])
    assert.throws(() => validate({ ...post, slug }))
  assert.throws(() => validate({ ...post, date: '2026-02-30' }))
  const page = renderPost(post)
  assert.ok(page.includes('<h2>lab</h2>'))
  assert.ok(page.includes('src="./images/a.png"'))
  assert.ok(!page.includes('<script>') && !page.includes('href="javascript:'))
  assert.ok(page.includes('&lt;hello&gt; &amp; $&amp;'))
  const list = updateIndex(home, [post, { ...post, slug: 'later', date: '2026-12-12' }])
  assert.ok(list.indexOf('/blog/later/') < list.indexOf('/blog/hello/'))
  assert.equal((list.match(/<!-- published -->/g) || []).length, 1)
})
