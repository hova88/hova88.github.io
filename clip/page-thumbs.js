import { rasterPage, uprightBitmap } from './page-source.js'

// One low-resolution poster per page, shared by the book strip and the
// timeline. Don't retain large file URLs as background images for hundreds
// of cuts, or let timeline redraws build a queue of obsolete renders.
const urls = new Map(),
  pending = new Map(),
  files = new WeakMap()
let counter = 0,
  running = 0
function key(file, n, crop, turn = 0) {
  if (!files.has(file)) files.set(file, ++counter)
  return [files.get(file), n, turn, ...(crop || [])].join('-')
}
// Reuse the decoded page under the pointer until the monitor render is ready.
// Keep only small posters here (at most 48 x 248 x 248 pixels). URL hits for
// older posters can still use a visible thumbnail without retaining the DOM.
const drafts = new Map()
const displayed = new Map()
function remember(id, canvas) {
  drafts.delete(id)
  drafts.set(id, canvas)
  if (drafts.size > 48) drafts.delete(drafts.keys().next().value)
}
function show(el, url) {
  el.src = url
  if (typeof WeakRef !== 'undefined') displayed.set(url, new WeakRef(el))
}
function poster(id) {
  const canvas = drafts.get(id)
  if (canvas) return canvas
  const img = displayed.get(urls.get(id))?.deref()
  if (!img?.complete || !img.naturalWidth) return
  const copy = new OffscreenCanvas(img.naturalWidth, img.naturalHeight)
  copy.getContext('2d').drawImage(img, 0, 0)
  remember(id, copy)
  return copy
}
export function draftPage(file, page, crop) {
  const id = key(file, page, crop)
  const exact = poster(id)
  if (exact || !crop) return exact
  const full = poster(key(file, page))
  if (!full) return
  const [x, y, w, h] = crop
  const tile = new OffscreenCanvas(
    Math.max(1, Math.round(w * full.width)),
    Math.max(1, Math.round(h * full.height))
  )
  tile
    .getContext('2d')
    .drawImage(
      full,
      x * full.width,
      y * full.height,
      w * full.width,
      h * full.height,
      0,
      0,
      tile.width,
      tile.height
    )
  remember(id, tile)
  return tile
}
async function make(file, page, crop, turn) {
  const id = key(file, page, crop, turn)
  if (urls.has(id)) return urls.get(id)
  if (!pending.has(id)) {
    const job = (async () => {
      const source = file.loadPicture ? await file.loadPicture() : file
      const image = uprightBitmap(await rasterPage(source, page, { edge: 248, box: crop }), turn)
      const canvas = new OffscreenCanvas(image.width, image.height)
      canvas.getContext('bitmaprenderer').transferFromImageBitmap(image)
      const blob = await canvas.convertToBlob({ type: 'image/webp', quality: 0.84 })
      const url = URL.createObjectURL(blob)
      remember(id, canvas)
      urls.set(id, url)
      if (urls.size > 256) {
        const first = urls.keys().next().value
        displayed.delete(urls.get(first))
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
    const { file, page, crop, turn } = el.thumbRef
    make(file, page, crop, turn)
      .then((url) => {
        if (el.isConnected) {
          show(el, url)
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
export function observePage(el, file, page, crop, turn) {
  const cached = urls.get(key(file, page, crop, turn))
  el.alt = ''
  el.draggable = false
  if (cached) show(el, cached)
  else {
    el.classList.add('loadingPage')
    el.thumbRef = { file, page, crop, turn }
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
