import { backdrop } from './page-matte.js'
import { rasterPage, knownSize, rasterSize, fullPage } from './page-source.js'
import { draftPage } from './page-thumbs.js'
import { poseAt } from './motion.js'
import { pageLayout } from './model.js'
import { alpha } from './art.js'
import { adjustments, hasGrade, gradingSurface } from './color.js'

// A small LRU of monitor frames is independent of the original files.
// Camera movement only changes placement, never re-decodes a page per frame.
const preview = new Map()
let active = 0,
  lastMiss = -Infinity,
  resume
const queue = []
function runNext() {
  while (queue.length && active < 2) {
    const job = queue.shift()
    if (!job.useful()) {
      preview.delete(job.id)
      job.done(null)
      continue
    }
    const delay = job.ready - performance.now()
    if (delay > 0) {
      queue.unshift(job)
      clearTimeout(resume)
      resume = setTimeout(runNext, delay + 1)
      return
    }
    active++
    rasterPage(job.file, job.page, { edge: 2048, limit: 3600000, box: job.box })
      .then(job.done, job.fail)
      .finally(() => {
        active--
        runNext()
      })
  }
}
const name = (a, c) => [a.id, c.page, ...(c.crop || [])].join(':')
function frame(a, c, visible) {
  const id = name(a, c)
  let item = preview.get(id)
  if (item) {
    preview.delete(id)
    preview.set(id, item)
    if (visible && !item.image) item.listeners.add(visible)
    return item
  }
  const now = performance.now()
  // Coalesce a scrub through cold pages. The latest request moves to the
  // front, and obsolete canvases are filtered before any decoding starts.
  const ready = visible && now - lastMiss < 80 ? now + 54 : now
  if (visible) lastMiss = now
  const listeners = new Set(visible ? [visible] : [])
  const useful = () => !listeners.size || [...listeners].some((v) => v.isConnected && v.pending === id)
  item = {
    listeners,
    promise: new Promise((done, fail) => {
      queue[visible ? 'unshift' : 'push']({
        file: a.file,
        page: c.page,
        box: c.crop,
        id,
        useful,
        done,
        fail,
        ready
      })
    })
  }
  preview.set(id, item)
  item.promise.then(
    (image) => {
      listeners.clear()
      if (!image) return
      item.image = image
      for (const [key, v] of preview) {
        if (preview.size <= 6) break
        if (!v.image || v === item) continue
        v.image.close()
        preview.delete(key)
      }
    },
    () => {
      listeners.clear()
      preview.delete(id)
    }
  )
  runNext()
  return item
}
export function warmPage(a, c) {
  if (!preview.has(name(a, c))) frame(a, c).promise.catch(() => {})
}
let color
function paint(layer, c, image, compared, draft = false) {
  if (layer.width !== image.width) layer.width = image.width
  if (layer.height !== image.height) layer.height = image.height
  const ctx = layer.getContext('2d')
  ctx.clearRect(0, 0, layer.width, layer.height)
  if (!draft && layer.previewKey !== layer.src) {
    const raw = (layer.ungraded ??= new OffscreenCanvas(192, 108))
    const small = raw.getContext('2d')
    small.clearRect(0, 0, 192, 108)
    small.drawImage(image, 0, 0, 192, 108)
    layer.previewKey = layer.src
  }
  const bitmap =
    !compared && hasGrade(c) ? (color ??= gradingSurface()).draw(image, c, image.width, image.height) : image
  ctx.drawImage(bitmap, 0, 0)
  layer.generation = (layer.generation || 0) + 1
}
function position(layer, c, at, rect, fps) {
  const pose = poseAt(c, at)
  const bounds = pageLayout(pose, c.fill, rect.width, rect.height, layer.width, layer.height)
  const [x, y, w, h] = bounds
  layer.bounds = bounds
  const style = layer.style
  style.width = layer.width + 'px'
  style.height = layer.height + 'px'
  style.transform =
    'translate3d(' +
    (x + w / 2) +
    'px,' +
    (y + h / 2) +
    'px,0) rotate(' +
    pose.angle +
    'deg) scale(' +
    (w / layer.width) * (c.flipX ? -1 : 1) +
    ',' +
    (h / layer.height) * (c.flipY ? -1 : 1) +
    ') translate(-50%, -50%)'
  style.opacity = alpha(c, at, fps)
  backdrop(layer, c, rect, style.opacity)
}
// Full-page proxies are fast while dragging. On a settled close-up, refine
// only the selected surface at the current screen density. This pass never
// evicts the low-latency playback cache or changes the export source.
function refine(layer, a, c, at, rect, fps, compared) {
  const size = knownSize(a.file, c.page)
  if (!size || !layer.bounds) return
  const edge = Math.min(
    5120,
    Math.ceil(Math.max(layer.bounds[2], layer.bounds[3]) * Math.min(devicePixelRatio, 2))
  )
  if (edge <= Math.max(layer.width, layer.height) * 1.15) return
  const options = { box: c.crop || fullPage, edge, limit: 8400000 }
  const [width, height] = rasterSize(size, options.box, options)
  if (width <= layer.width * 1.1 && height <= layer.height * 1.1) return
  const job = (layer.detailJob = {
    timer: setTimeout(async () => {
      if (!layer.isConnected || layer.detailJob !== job) return
      let image
      try {
        image = await rasterPage(a.file, c.page, options)
        if (!layer.isConnected || layer.detailJob !== job) return
        paint(layer, c, image, compared)
        position(layer, c, at, rect, fps)
      } catch {
        // Optional monitor detail can exceed a device's canvas limit.
        // The original is still read separately by the export worker.
      } finally {
        image?.close()
        if (layer.detailJob === job) layer.detailJob = null
      }
    }, 280)
  })
}
export function pageView(layer, a, c, at, rect, fps, compared, toast, scope, focused) {
  if (layer.detailJob) {
    clearTimeout(layer.detailJob.timer)
    layer.detailJob = null
  }
  const id = name(a, c)
  const stamp = id + ':' + (compared ? '' : adjustments.map(([k]) => c[k] || 0).join(':'))
  if (layer.stamp === stamp) {
    layer.pending = null
    layer.dataset.ready = 'true'
    position(layer, c, at, rect, fps)
    if (focused) refine(layer, a, c, at, rect, fps, compared)
    return
  }
  layer.latest = { c, at, rect, compared, stamp, scope, focused }
  if (layer.pending === id) {
    if (layer.dataset.proxy) position(layer, c, at, rect, fps)
    return
  }
  layer.pending = id
  layer.dataset.ready = 'false'
  const source = frame(a, c, layer)
  delete layer.dataset.proxy
  if (!source.image) {
    // Show the correct cut on the next paint, even across a fast seek. No
    // placeholder is ever shared with the scopes, snapshot or export path.
    try {
      const draft = draftPage(a.file, c.page, c.crop)
      if (draft) {
        paint(layer, c, draft, compared, true)
        position(layer, c, at, rect, fps)
        layer.dataset.proxy = 'true'
        layer.stamp = null
      }
    } catch {
      // An evicted poster can be skipped. The full render remains pending.
    }
  }
  const show = (image) => {
    if (layer.pending !== id || !layer.isConnected || !image) return
    const d = layer.latest
    layer.pending = null
    paint(layer, d.c, image, d.compared)
    delete layer.dataset.proxy
    layer.stamp = d.stamp
    layer.dataset.ready = 'true'
    position(layer, d.c, d.at, d.rect, fps)
    if (d.scope) d.scope(layer)
    if (d.focused) refine(layer, a, d.c, d.at, d.rect, fps, d.compared)
  }
  const reject = (e) => {
    if (layer.isConnected && layer.pending === id) {
      layer.dataset.ready = 'error'
      toast('第 ' + c.page + ' 页预览失败。' + e.message)
    }
  }
  if (source.image) {
    try {
      show(source.image)
    } catch (e) {
      reject(e)
    }
  } else source.promise.then(show).catch(reject)
}
