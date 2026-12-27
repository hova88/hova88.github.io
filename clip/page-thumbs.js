import { rasterPage } from './page-source.js'

// One low-resolution poster per page, shared by the book strip and the
// timeline. Don't retain large file URLs as background images for hundreds
// of cuts, or let timeline redraws build a queue of obsolete renders.
const urls = new Map(),
  pending = new Map(),
  files = new WeakMap()
let counter = 0,
  running = 0
function key(file, n, crop) {
  if (!files.has(file)) files.set(file, ++counter)
  return [files.get(file), n, ...(crop || [])].join('-')
}
async function make(file, page, crop) {
  const id = key(file, page, crop)
  if (urls.has(id)) return urls.get(id)
  if (!pending.has(id)) {
    const job = (async () => {
      const image = await rasterPage(file, page, { edge: 248, box: crop })
      const canvas = new OffscreenCanvas(image.width, image.height)
      canvas.getContext('bitmaprenderer').transferFromImageBitmap(image)
      const blob = await canvas.convertToBlob({ type: 'image/webp', quality: 0.84 })
      const url = URL.createObjectURL(blob)
      urls.set(id, url)
      if (urls.size > 256) {
        const first = urls.keys().next().value
        URL.revokeObjectURL(urls.get(first))
        urls.delete(first)
      }
      return url
    })()
    pending.set(id, job)
    job.then(
      () => pending.delete(id),
      () => pending.delete(id)
    )
  }
  return pending.get(id)
}
const queue = new Set(),
  shelf = new Set()
const io = new IntersectionObserver(
  (entries) => {
    for (const { target, isIntersecting } of entries) {
      const list = target.closest('#pageTiles,#panelQueue') ? shelf : queue
      if (!target.isConnected) io.unobserve(target)
      if (isIntersecting && target.isConnected) list.add(target)
      else list.delete(target)
    }
    pump()
  },
  { rootMargin: '80px' }
)
function pump() {
  while (running < (shelf.size ? 2 : 1) && (shelf.size || queue.size)) {
    const list = shelf.size ? shelf : queue
    const el = list.values().next().value
    list.delete(el)
    if (!el.isConnected) continue
    io.unobserve(el)
    running++
    const { file, page, crop } = el.thumbRef
    make(file, page, crop)
      .then((url) => {
        if (el.isConnected) {
          el.src = url
          el.classList.remove('loadingPage')
        }
      })
      .catch(() => {
        el.classList.remove('loadingPage')
        el.alt = '图页无法预览'
        el.title = el.alt
        el.classList.add('unreadable')
      })
      .finally(() => {
        running--
        pump()
      })
  }
}
export function observePage(el, file, page, crop) {
  const cached = urls.get(key(file, page, crop))
  el.alt = ''
  el.draggable = false
  if (cached) el.src = cached
  else {
    el.classList.add('loadingPage')
    el.thumbRef = { file, page, crop }
    io.observe(el)
  }
}
export function releaseThumbs(root) {
  for (const el of root.querySelectorAll('img.pageThumb')) {
    io.unobserve(el)
    queue.delete(el)
    shelf.delete(el)
  }
}
