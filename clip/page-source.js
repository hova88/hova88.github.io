import { gutterSize, gutterPieces } from './gutter.js'
import { spreadSize, intersections } from './spread.js'
// Keep only active volumes open. Never rasterize the library on import.
export const isBook = (f) => /\.(mobi|azw3?|pdf)$/i.test(f.name)
export const isImage = (f) => /\.(png|jpe?g|webp|avif|bmp|gif)$/i.test(f.name)
export const isPDF = (f) => /\.pdf$/i.test(f.name)
export const fullPage = Object.freeze([0, 0, 1, 1])
const opened = new Map()
const images = new WeakMap(),
  sizing = new WeakMap()
const pdfRoot = new URL('../assets/vendor/pdf/', import.meta.url).href

async function openPdf(file) {
  const pdf = await import('/assets/vendor/pdf/pdf.js')
  pdf.GlobalWorkerOptions.workerSrc = pdfRoot + 'pdf.worker.js'
  pdf.GlobalWorkerOptions.rendererSrc = pdfRoot + 'pdf.renderer.js'
  // A flat PDF page tree can put a small page descriptor next to every
  // scan. PDF.js checks these at open. Keep index reads small and let
  // the worker combine contiguous ranges when the actual pictures are used.
  const chunk = 8 * 1024
  const initial = new Uint8Array(await file.slice(0, chunk).arrayBuffer())
  let job,
    closed = false
  const range = new pdf.PDFDataRangeTransport(file.size, initial, true)
  range.requestDataRange = (from, to) => {
    file
      .slice(from, to)
      .arrayBuffer()
      .then((data) => {
        if (!closed) range.onDataRange(from, new Uint8Array(data))
      })
      .catch(() => job.destroy())
  }
  range.abort = () => {
    closed = true
  }
  job = pdf.getDocument({
    range,
    length: file.size,
    rangeChunkSize: chunk,
    disableStream: true,
    disableAutoFetch: true,
    cMapUrl: pdfRoot + 'cmaps/',
    cMapPacked: true,
    standardFontDataUrl: pdfRoot + 'standard_fonts/',
    iccUrl: pdfRoot + 'iccs/',
    wasmUrl: pdfRoot + 'wasm/',
    useWorkerFetch: true,
    enableXfa: false,
    enableHWA: true,
    isEvalSupported: false,
    enableScripting: false,
    verbosity: 0
  })
  try {
    const doc = await job.promise
    return {
      kind: 'pdf',
      pages: doc.numPages,
      note: '按需读取 · 导出时重新渲染',
      page: (n) => doc.getPage(n),
      close() {
        return job.destroy()
      }
    }
  } catch (error) {
    await job.destroy().catch(() => {})
    throw Error(
      error.name === 'PasswordException'
        ? 'PDF 受密码保护，请改用已获授权且可直接打开的文件。'
        : '无法读取 PDF，请检查文件是否完整。'
    )
  }
}
async function withBook(file, fn) {
  let item = opened.get(file)
  if (!item) {
    const promise = isPDF(file) ? openPdf(file) : import('./mobi.js').then((m) => m.openMobi(file))
    item = { promise, users: 0 }
  } else opened.delete(file)
  opened.set(file, item)
  item.users++
  try {
    const book = await item.promise.catch((e) => {
      opened.delete(file)
      throw e
    })
    return await fn(book)
  } finally {
    item.users--
    for (const [key, old] of opened) {
      if (opened.size <= 3) break
      if (old.users) continue
      opened.delete(key)
      old.promise.then((doc) => doc.close()).catch(() => {})
    }
  }
}
export const describeBook = (file) => withBook(file, ({ kind, pages, note }) => ({ kind, pages, note }))
const checkPage = (book, n) => {
  if (!Number.isInteger(n) || n < 1 || n > book.pages) throw Error('书页不存在，请确认选择的卷册和页码。')
}
export const sourceImage = async (file, page = 1) => {
  if (!isBook(file)) return file
  if (isPDF(file)) return null
  return withBook(file, (book) => {
    checkPage(book, page)
    return book.image(page)
  })
}
async function photoSize(file) {
  const img = new Image()
  const url = URL.createObjectURL(file)
  try {
    await new Promise((resolve, reject) => {
      img.onload = resolve
      img.onerror = () => reject(Error('无法解码图片，请使用 PNG、JPEG、WebP 或 AVIF。'))
      img.src = url
    })
    if (!img.naturalWidth || img.naturalWidth * img.naturalHeight > 100000000)
      throw Error('图片超过 1 亿像素，请先拆分长图。')
    return { width: img.naturalWidth, height: img.naturalHeight }
  } finally {
    img.removeAttribute('src')
    URL.revokeObjectURL(url)
  }
}
export const knownSize = (file, n = 1) => images.get(file)?.get(n)
export async function pageSize(file, n = 1) {
  if (knownSize(file, n)) return knownSize(file, n)
  let requests = sizing.get(file)
  if (!requests) sizing.set(file, (requests = new Map()))
  if (!requests.has(n))
    requests.set(
      n,
      measure(file, n).finally(() => requests.delete(n))
    )
  return requests.get(n)
}
async function measure(file, n) {
  let memo = images.get(file)
  if (!memo) images.set(file, (memo = new Map()))
  if (memo.has(n)) return memo.get(n)
  if (file.originalPage) {
    const size = gutterSize(await pageSize(file.originalPage, n), file.gutter)
    memo.set(n, size)
    return size
  }
  if (file.pair) {
    const [a, b] = await Promise.all(file.pair.map((part) => pageSize(part.file, part.page)))
    const size = spreadSize(a, b, file.join)
    memo.set(n, size)
    return size
  }
  const size = await (isBook(file)
    ? withBook(file, async (book) => {
        checkPage(book, n)
        if (book.kind === 'pdf') {
          const page = await book.page(n)
          const { width, height } = page.getViewport({ scale: 1 })
          return { width, height, vector: true }
        }
        const blob = book.image(n)
        return blob ? photoSize(blob) : { width: 1440, height: 2160, paper: true }
      })
    : photoSize(file))
  if (![size.width, size.height].every((v) => Number.isFinite(v) && v > 0)) throw Error('无法确定页面尺寸。')
  memo.set(n, size)
  return size
}
// The crop rectangle is normalized in display space. Clip vector pages
// before rasterization, preserving detail without a large temporary canvas.
export function rasterSize(size, box, options = {}) {
  const width = size.width * box[2],
    height = size.height * box[3]
  const { edge, fill = false, zoom = 1, limit = 40000000 } = options
  const fit = fill ? Math.max : Math.min
  const scale = edge
    ? edge / Math.max(width, height)
    : options.width
      ? zoom * fit(options.width / width, options.height / height)
      : 1
  const k = Math.min(
    size.vector || size.paper ? Infinity : 1,
    scale,
    Math.sqrt(limit / (width * height)),
    12000 / Math.max(width, height)
  )
  return [Math.max(1, Math.round(width * k)), Math.max(1, Math.round(height * k))]
}
async function paintPdf(book, n, box, w, h) {
  const page = await book.page(n)
  const viewport = page.getViewport({ scale: 1 })
  const canvas = new OffscreenCanvas(w, h)
  try {
    const [x, y, bw, bh] = box
    const sx = w / bw,
      sy = h / bh
    await page.render({
      canvas,
      viewport,
      transform: [sx / viewport.width, 0, 0, sy / viewport.height, -x * sx, -y * sy],
      background: '#ffffff',
      annotationMode: 0
    }).promise
    return canvas.transferToImageBitmap()
  } finally {
    canvas.width = canvas.height = 1
    page.cleanup()
  }
}
function paintText(lines, box, w, h) {
  const canvas = new OffscreenCanvas(w, h)
  const ctx = canvas.getContext('2d')
  const [x, y, bw, bh] = box
  ctx.fillStyle = '#fffef8'
  ctx.fillRect(0, 0, w, h)
  ctx.setTransform(w / (1440 * bw), 0, 0, h / (2160 * bh), (-w * x) / bw, (-h * y) / bh)
  ctx.fillStyle = '#19191b'
  ctx.font = '54px "Songti SC","Noto Serif CJK SC",serif'
  lines.forEach((line, i) => ctx.fillText(line, 108, 183 + i * 89, 1224))
  return canvas.transferToImageBitmap()
}
async function photoBitmap(file, size, box, w, h) {
  const x = Math.round(size.width * box[0]),
    y = Math.round(size.height * box[1])
  const rw = Math.max(1, Math.round(size.width * (box[0] + box[2])) - x),
    rh = Math.max(1, Math.round(size.height * (box[1] + box[3])) - y)
  return createImageBitmap(
    file,
    x,
    y,
    rw,
    rh,
    w === rw && h === rh ? {} : { resizeWidth: w, resizeHeight: h, resizeQuality: 'high' }
  )
}
export async function rasterPage(file, n = 1, options = {}) {
  const size = await pageSize(file, n)
  const box = options.box || fullPage
  const [w, h] = rasterSize(size, box, options)
  if (file.pair || file.originalPage) {
    const surface = new OffscreenCanvas(w, h)
    const ctx = surface.getContext('2d')
    ctx.imageSmoothingQuality = 'high'
    const regions = file.gutter ? gutterPieces(file.gutter, box, w, h) : intersections(size, box, w, h)
    for (const r of regions) {
      const part = file.pair ? file.pair[r.index] : { file: file.originalPage, page: n }
      const img = await rasterPage(part.file, part.page, { box: r.box, edge: Math.max(r.w, r.h) })
      try {
        ctx.drawImage(img, r.x, r.y, r.w, r.h)
      } finally {
        img.close()
      }
    }
    return surface.transferToImageBitmap()
  }
  if (!isBook(file)) return photoBitmap(file, size, box, w, h)
  return withBook(file, (book) => {
    checkPage(book, n)
    if (size.vector) return paintPdf(book, n, box, w, h)
    if (size.paper) return paintText(book.lines(n), box, w, h)
    return photoBitmap(book.image(n), size, box, w, h)
  })
}
// Consumes an ImageBitmap. The book and its cached full-resolution source
// remain unchanged, including when a panel is saved as an upright PNG.
export function uprightBitmap(bitmap, turn) {
  if (!turn) return bitmap
  try {
    const { width, height } = bitmap
    const canvas = turn === 180 ? new OffscreenCanvas(width, height) : new OffscreenCanvas(height, width)
    const ctx = canvas.getContext('2d')
    if (turn === 180) ctx.setTransform(-1, 0, 0, -1, width, height)
    else if (turn === 270) ctx.setTransform(0, -1, 1, 0, 0, width)
    else ctx.setTransform(0, 1, -1, 0, height, 0)
    ctx.drawImage(bitmap, 0, 0)
    return canvas.transferToImageBitmap()
  } finally {
    bitmap.close()
  }
}

export async function pagePng(bitmap) {
  const canvas = new OffscreenCanvas(bitmap.width, bitmap.height)
  canvas.getContext('bitmaprenderer').transferFromImageBitmap(bitmap)
  return canvas.convertToBlob({ type: 'image/png' })
}

export function paperSize(format, size) {
  if (format !== 'page') return format.split('x').map(Number)
  const long = Math.max(size.width, size.height)
  const scale = size.vector ? 3840 / long : Math.min(1, 4096 / long)
  return [size.width, size.height].map((v) => Math.max(2, Math.round((v * scale) / 2) * 2))
}
