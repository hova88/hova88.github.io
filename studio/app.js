import { github } from './github.js'
import { ALBUM, albumText, readIndex, renderAlbum, renderPost, updateIndex, validate } from './render.js'

const $ = (id) => document.getElementById(id)
const status = (msg) => {
  $('status').textContent = msg
}
const fields = ['slug', 'title', 'date', 'excerpt', 'body']
let client,
  snapshot,
  home,
  posts = [],
  original = null,
  source = '',
  dirty = false
let attachments = new Map(),
  locked = false
const today = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Shanghai' }).format(new Date())
const page = (slug) => 'blog/' + slug + '/index.html'
const trusted =
  location.origin === 'https://hova88.github.io' || ['localhost', '127.0.0.1'].includes(location.hostname)

function setSection(section) {
  for (const name of ['welcome', 'library', 'editor']) $(name).hidden = name !== section
  $('signout').hidden = section === 'welcome'
  window.scrollTo(0, 0)
}

async function run(action) {
  if (locked) return
  locked = true
  status('')
  for (const el of document.querySelectorAll('section, header')) el.inert = true
  try {
    await action()
  } catch (err) {
    status(err instanceof TypeError ? '请求未完成，请检查网络和令牌后重试。' : err.message)
    $('status').scrollIntoView({ block: 'nearest' })
  } finally {
    for (const el of document.querySelectorAll('section, header')) el.inert = false
    locked = false
  }
}

function ask(title, detail, accept) {
  const dialog = $('confirm')
  $('question').textContent = title
  $('detail').textContent = detail
  $('accept').textContent = accept
  return new Promise((resolve) => {
    dialog.returnValue = 'cancel'
    dialog.onclose = () => resolve(dialog.returnValue === 'ok')
    dialog.showModal()
  })
}
const mayLeave = () => !dirty || ask('放弃当前修改？', '尚未发布的文字和图片将从当前页面清除。', '放弃修改')
function clearForm() {
  dirty = false
  original = null
  source = ''
  for (const field of fields) $(field).value = ''
  $('captions').replaceChildren()
  for (const image of attachments.values()) URL.revokeObjectURL(image.url)
  attachments.clear()
  $('preview').removeAttribute('srcdoc')
  setPreview(false)
}
function logout() {
  client?.close()
  client = snapshot = home = null
  posts = []
  clearForm()
  $('posts').replaceChildren()
  $('token').value = ''
  setSection('welcome')
}
$('signout').onclick = async () => {
  if (await mayLeave()) {
    logout()
    status('已退出。')
  }
}
window.addEventListener('beforeunload', (e) => {
  if (dirty) {
    e.preventDefault()
    e.returnValue = ''
  }
})
window.addEventListener('pagehide', logout)
function lengthHint() {
  const size = Array.from($('body').value.replace(/\s/gu, '')).length
  $('length').textContent = size ? size.toLocaleString('zh-CN') + ' 字符' : ''
}
$('fields').oninput = (e) => {
  dirty = true
  if (e.target === $('body')) lengthHint()
}

async function load() {
  const next = await client.open()
  const html = await client.read(next, 'index.html')
  const list = readIndex(html)
  snapshot = next
  home = html
  posts = list
  $('posts').replaceChildren()
  for (const post of posts) {
    const li = document.createElement('li')
    const a = document.createElement('a')
    a.href = '/blog/' + post.slug + '/'
    a.textContent = post.title
    const time = document.createElement('time')
    time.dateTime = time.textContent = post.date
    const button = document.createElement('button')
    button.textContent = '编辑'
    button.setAttribute('aria-label', '编辑《' + post.title + '》')
    button.onclick = () => run(() => edit(post))
    li.append(a, time, button)
    $('posts').append(li)
  }
  setSection('library')
}

if (window.top !== window.self || !trusted) {
  $('login').remove()
  status('请从 hova88.github.io/studio/ 直接打开作者工作台。')
} else {
  $('login').onsubmit = (e) => {
    e.preventDefault()
    run(async () => {
      status('正在向 GitHub 验证身份…')
      client = github($('token').value.trim())
      $('token').value = ''
      try {
        await load()
        status('')
      } catch (err) {
        logout()
        throw err
      }
    })
  }
}

async function edit(post = null, draft = null) {
  clearForm()
  original = post
  const album = original?.slug === ALBUM
  const data = { date: today(), slug: 'post-' + today(), ...post }
  if (post) {
    source = await client.read(snapshot, page(post.slug))
    if (album) {
      data.lines = albumText(source).nodes.map((n) => n.textContent.trim())
    } else {
      const doc = new DOMParser().parseFromString(source, 'text/html')
      const tpl = doc.querySelector('#markdown')
      if (!tpl) throw Error('这篇文章未包含可编辑的 Markdown 源文件。')
      data.body = tpl.content.textContent
    }
  }
  if (draft) {
    for (const key of fields) if (typeof draft[key] !== 'string') throw Error('无效的草稿。')
    if (
      album &&
      (draft.lines?.length !== data.lines.length || !draft.lines.every((s) => typeof s === 'string'))
    )
      throw Error('图注数量与已发布版本不一致。')
    for (const { name, data: encoded } of draft.images || []) {
      const bytes = Uint8Array.from(atob(encoded), (c) => c.charCodeAt(0))
      if (name !== (await attach(bytes))) throw Error('草稿图片校验失败。')
    }
  }
  const current = draft || data
  for (const key of fields) $(key).value = current[key] ?? ''
  lengthHint()
  $('slug').disabled = !!post
  $('markdown').hidden = album
  $('captions').hidden = !album
  $('unpublish').hidden = !post
  if (album) {
    current.lines.forEach((text, i) => {
      const label = document.createElement('label')
      label.textContent = '图注 ' + String(i + 1).padStart(2, '0')
      const input = document.createElement('input')
      input.value = text
      label.append(input)
      $('captions').append(label)
    })
  }
  $('publish').textContent = post ? '更新文章' : '发布'
  dirty = !!draft
  setSection('editor')
}
$('new').onclick = () => run(() => edit())
$('back').onclick = async () => {
  if (await mayLeave()) {
    clearForm()
    status('')
    setSection('library')
  }
}
function form() {
  const data = Object.fromEntries(
    fields.map((key) => [key, key === 'body' ? $(key).value : $(key).value.trim()])
  )
  data.lines = [...$('captions').querySelectorAll('input')].map((el) => el.value)
  return data
}
function article(post) {
  if (original?.slug === ALBUM) return renderAlbum(source, post)
  return renderPost(post)
}
function setPreview(open) {
  $('fields').hidden = open
  $('preview').hidden = !open
  $('show').textContent = open ? '继续编辑' : '预览'
  $('show').setAttribute('aria-pressed', String(open))
}
$('show').onclick = () =>
  run(async () => {
    if (!$('preview').hidden) return setPreview(false)
    const post = form()
    const doc = new DOMParser().parseFromString(article(post), 'text/html')
    doc.querySelectorAll('script,link[href^="https:"],meta[http-equiv]').forEach((n) => n.remove())
    for (const img of doc.images) {
      const src = img.getAttribute('src')
      if (src.startsWith('./images/')) {
        img.src = attachments.get(src.slice(9))?.url || '/blog/' + post.slug + '/' + src.slice(2)
      } else if (/^(https?:)?\/\//i.test(src)) {
        img.replaceWith(document.createTextNode('［发布后显示外部图片 · ' + img.alt + '］'))
      }
    }
    doc.querySelectorAll('a').forEach((a) => a.removeAttribute('href'))
    $('preview').srcdoc = '<!doctype html>' + doc.documentElement.outerHTML
    setPreview(true)
  })

async function attach(bytes) {
  if (bytes.length > 5 * 1024 * 1024) throw Error('单张图片不能超过 5 MB。')
  const type =
    bytes[0] === 255 && bytes[1] === 216
      ? 'jpeg'
      : bytes[0] === 137 && bytes[1] === 80
        ? 'png'
        : String.fromCharCode(...bytes.slice(0, 3)) === 'GIF'
          ? 'gif'
          : String.fromCharCode(...bytes.slice(8, 12)) === 'WEBP'
            ? 'webp'
            : null
  if (!type) throw Error('请选择 JPG、PNG、GIF 或 WebP 图片。')
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))
  const name =
    [...hash.slice(0, 16)].map((n) => n.toString(16).padStart(2, '0')).join('') +
    '.' +
    (type === 'jpeg' ? 'jpg' : type)
  if (attachments.has(name)) return name
  const blob = new Blob([bytes], { type: 'image/' + type })
  const bitmap = await createImageBitmap(blob)
  bitmap.close()
  let raw = ''
  for (let i = 0; i < bytes.length; i += 8192) raw += String.fromCharCode(...bytes.subarray(i, i + 8192))
  attachments.set(name, { name, data: btoa(raw), url: URL.createObjectURL(blob) })
  return name
}
$('image').onclick = () => $('imageFile').click()
$('imageFile').onchange = () =>
  run(async () => {
    const file = $('imageFile').files[0]
    $('imageFile').value = ''
    if (!file) return
    const name = await attach(new Uint8Array(await file.arrayBuffer()))
    const body = $('body')
    body.setRangeText('\n![图片说明](./images/' + name + ')\n', body.selectionStart, body.selectionEnd, 'end')
    dirty = true
    lengthHint()
    body.focus()
  })

$('save').onclick = () => {
  const draft = {
    ...form(),
    format: 'hova-draft-1',
    original: original?.slug,
    revision: snapshot.base,
    images: [...attachments.values()].map(({ name, data }) => ({ name, data }))
  }
  const url = URL.createObjectURL(new Blob([JSON.stringify(draft)], { type: 'application/json' }))
  const a = document.createElement('a')
  a.href = url
  a.download = (draft.slug || 'blog') + '.draft.json'
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 10000)
}
$('resume').onclick = () => $('draftFile').click()
$('draftFile').onchange = () =>
  run(async () => {
    const file = $('draftFile').files[0]
    $('draftFile').value = ''
    if (!file) return
    const draft = JSON.parse(await file.text())
    if (draft.format !== 'hova-draft-1') throw Error('无法识别此草稿。')
    const post = posts.find((p) => p.slug === draft.original)
    if (draft.original && (!post || post.slug !== draft.slug)) throw Error('找不到相应的原文。')
    if (
      post &&
      draft.revision !== snapshot.base &&
      !(await ask('仓库版本与草稿不同', '请对照现有文章检查草稿，发布时会替换现有正文。', '载入并核对'))
    )
      return
    await edit(post, draft)
  })
async function submit(remove = false) {
  const post = remove ? original : form()
  if (!post) return
  if (!remove) validate(post)
  if (
    (!original && (post.slug === ALBUM || posts.some((p) => p.slug === post.slug))) ||
    (original && post.slug !== original.slug)
  )
    throw Error('网址已被占用或不允许修改。')
  const action = remove ? 'remove' : original ? 'edit' : 'create'
  const list = posts.filter((p) => p.slug !== post.slug)
  if (!remove) list.unshift(post)
  const html = remove ? null : article(post)
  const index = updateIndex(home, list)
  const images = [...attachments.values()].filter(({ name }) => html?.includes('src="./images/' + name + '"'))
  const verb = remove ? '撤下' : '发布'
  if (
    !(await ask(
      verb + '《' + post.title + '》？',
      remove
        ? '文章及其附件将从公开网页撤下，Git 仍保留历史版本。'
        : '文章和引用的本地图片将提交到公开仓库，发布地址为 /blog/' + post.slug + '/。',
      verb
    ))
  )
    return
  status('正在提交到 GitHub…')
  const sha = await client.publish(snapshot, { slug: post.slug, action, index, article: html, images })
  clearForm()
  const done = '已提交 ' + sha.slice(0, 7) + '，GitHub Pages 构建完成后生效。'
  try {
    await load()
    status(done)
  } catch {
    logout()
    status(done + ' 请重新登录刷新列表。')
  }
}
$('publish').onclick = () => run(() => submit())
$('unpublish').onclick = () => run(() => submit(true))
