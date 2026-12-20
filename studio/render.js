import MarkdownIt from '../assets/vendor/markdown.js'

export const ALBUM = 'pulse-of-the-machine'
const esc = (value) =>
  String(value).replace(
    /[&<>"']/g,
    (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]
  )
const md = new MarkdownIt({ html: false, linkify: false, typographer: false })
// No scriptable HTML or arbitrary URL schemes in Markdown, including imported drafts.
md.validateLink = (href) =>
  /^(https:\/\/|mailto:|\/(?!\/)|#|\.\.?\/)/i.test(href) && !/[\\\p{Cc}]/u.test(href)
export const dateText = (value) =>
  new Date(value + 'T00:00:00Z').toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC'
  })

export function validate(post) {
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(post.slug) || post.slug.length > 80)
    throw Error('网址只支持小写字母、数字和中间的短横线。')
  if (!post.title?.trim() || post.title.length > 160) throw Error('请填写 160 字以内的标题。')
  if (post.excerpt.length > 300) throw Error('摘要请控制在 300 字以内。')
  const date = new Date(post.date + 'T00:00:00Z')
  if (!Number.isFinite(+date) || date.toISOString().slice(0, 10) !== post.date)
    throw Error('请填写有效日期。')
  if (post.slug !== ALBUM && !post.body?.trim()) throw Error('请填写正文。')
}
const arrow =
  '<svg viewBox="0 0 30 20" width="30" height="20" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.3"><path d="M1 10h27M20 2l8 8-8 8"/></svg>'
function entry(post) {
  const album = post.slug === ALBUM
  const still = album
    ? `<figure class="still"><img src="/blog/${ALBUM}/images/comic/f-2028.jpg" alt="Io glowing against the Great Red Spot of Jupiter" width="1920" height="1080" fetchpriority="high"></figure>`
    : ''
  const special = album && post.title === 'The Very Pulse of the Machine'
  const title = special ? 'The Very Pulse <span><em>of the</em> Machine</span>' : esc(post.title)
  const long = post.title.length > 48 || post.excerpt.length > 94
  return `      <li data-slug="${esc(post.slug)}">
        <a class="entry${album ? ' illustrated' : ''}${long ? ' long' : ''}" href="/blog/${esc(post.slug)}/">
          ${still}
          <div class="entry-copy">
            <div class="byline">${album ? '<span>Visual essay</span>' : ''}<time datetime="${esc(post.date)}">${dateText(post.date)}</time></div>
            <h2>${title}</h2>
            <p>${esc(post.excerpt)}</p>
            <span class="read">${album ? 'View essay' : 'Read'} ${arrow}</span>
          </div>
        </a>
      </li>`
}

const region = /<!-- published -->[\s\S]*?<!-- \/published -->/
export function updateIndex(html, posts) {
  if (!region.test(html)) throw Error('首页结构已改变，请先检查仓库。')
  const list = [...posts]
    .sort((a, b) => b.date.localeCompare(a.date))
    .map(entry)
    .join('\n')
  return html.replace(region, () => `<!-- published -->\n${list}\n<!-- /published -->`)
}
export function readIndex(html) {
  if (!region.test(html)) throw Error('首页未找到发布区域。')
  const doc = new DOMParser().parseFromString(html, 'text/html')
  return [...doc.querySelectorAll('#articles > li')].map((li) => ({
    slug: li.dataset.slug,
    date: li.querySelector('time').dateTime,
    title: li.querySelector('h2').textContent,
    excerpt: li.querySelector('p').textContent
  }))
}

// Keep the original album layout, credits and frame URLs. Only text nodes are editable.
export function albumText(html) {
  const doc = new DOMParser().parseFromString(html, 'text/html')
  const walker = doc.createTreeWalker(doc.querySelector('.pulse'), NodeFilter.SHOW_TEXT)
  const nodes = []
  while (walker.nextNode()) {
    const n = walker.currentNode
    if (n.textContent.trim() && !n.parentElement.closest('.colophon')) nodes.push(n)
  }
  return { doc, nodes }
}
export function renderAlbum(html, post) {
  const { doc, nodes } = albumText(html)
  if (nodes.length !== post.lines.length) throw Error('图文内容已经变化，请重新打开文章。')
  nodes.forEach((n, i) => {
    const text = post.lines[i].trim()
    if (!text) throw Error('请保留每处图注的文字。')
    if (n.data.trim() !== text) n.data = n.data.replace(/\S(?:[\s\S]*\S)?/, () => text)
  })
  doc.title = post.title + ' — hova'
  doc.querySelector('.post-title').textContent = post.title
  doc.querySelector('.post-subtitle').textContent = post.excerpt
  doc.querySelector('.publish-metadata > span:last-child').textContent = dateText(post.date)
  doc.querySelector('meta[name="description"]').content = post.excerpt
  return '<!doctype html>\n' + doc.documentElement.outerHTML
}

export function renderPost(post) {
  const title = esc(post.title),
    summary = esc(post.excerpt),
    date = esc(post.date)
  return `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'self'; img-src 'self' https: blob:; font-src 'self'; base-uri 'none'; form-action 'none'">
  <title>${title} — hova</title>
  <meta name="description" content="${summary}">
  <link rel="icon" href="/assets/mark.svg">
  <link rel="canonical" href="https://hova88.github.io/blog/${esc(post.slug)}/">
  <link rel="stylesheet" href="/assets/fonts.css">
  <link rel="stylesheet" href="/css/journal.css">
</head>
<body>
  <header class="masthead"><a class="signature" href="/">hova</a>
    <nav aria-label="Main"><a href="/book/">Book</a><a href="/clip/">Clip</a><a href="/" aria-current="page">Blog</a></nav>
  </header>
  <main class="story">
    <h1>${title}</h1>
    <p class="story-subtitle">${summary}</p>
    <div class="story-by"><a href="https://github.com/hova88" rel="author">Yan haixu</a><time datetime="${date}">${dateText(post.date)}</time></div>
    <article class="prose">${md.render(post.body)}</article>
    <template id="markdown">${esc(post.body)}</template>
    <a class="backlink" href="/">← Blog</a>
  </main>
</body>
</html>`
}
