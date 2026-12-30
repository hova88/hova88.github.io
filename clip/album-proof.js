import { rasterPage } from './page-source.js'
import { pack } from './kit.js?v=2.7.2'

const limit = 24 * 1024 ** 2
const digits = (n) => String(n).padStart(4, '0')

// A proof is a separate, explicitly requested export. Use the complete
// page, no embedded metadata or source file names, and never use the
// compressed copy as an edit source. Keep small originals at native size.
async function encode(bitmap, budget, valid) {
  let scale = 1,
    quality = 0.95
  const surface = new OffscreenCanvas(1, 1)
  try {
    for (let i = 0; i < 8; i++) {
      if (!valid()) return
      const w = (surface.width = Math.max(1, Math.round(bitmap.width * scale)))
      const h = (surface.height = Math.max(1, Math.round(bitmap.height * scale)))
      const ctx = surface.getContext('2d', { alpha: false })
      ctx.fillStyle = '#fff'
      ctx.fillRect(0, 0, w, h)
      ctx.imageSmoothingQuality = 'high'
      ctx.drawImage(bitmap, 0, 0, w, h)
      const blob = await surface.convertToBlob({ type: 'image/jpeg', quality })
      if (blob.size <= budget && blob.type === 'image/jpeg') return blob
      if (quality > 0.895) quality = 0.89
      else scale *= Math.min(0.94, 0.95 * Math.sqrt(budget / blob.size))
    }
    throw Error('图片过大，请减少选页数量。')
  } finally {
    surface.width = surface.height = 1
  }
}

export async function proofZip(pages, selected, valid, report) {
  const order = new Map()
  for (const { slot, index } of selected) if (!order.has(index)) order.set(index, slot)
  if (!order.size || order.size > 24) throw Error('小样一次可保存 1 到 24 张不同画面。')
  const entries = []
  let available = limit - 32768
  for (const [index, slot] of order) {
    if (!valid()) return
    report(entries.length + 1, order.size, slot)
    const { file, page } = pages[index]
    const original = file.loadPicture ? await file.loadPicture() : file
    const bitmap = await rasterPage(original, page, { edge: 3840, limit: 12e6 })
    try {
      if (!valid()) return
      const budget = Math.floor(available / (order.size - entries.length))
      const jpeg = await encode(bitmap, budget, valid)
      if (!jpeg || !valid()) return
      available -= jpeg.size
      entries.push({ path: 'Shot-' + digits(slot) + '-P' + digits(index + 1) + '.jpg', file: jpeg })
    } finally {
      bitmap.close()
    }
  }
  // List the cut numbers and picture numbers only. Source paths, dialogue,
  // audio, book files, project names and unselected pages never leave memory.
  const map = ['shot,page', ...selected.map(({ slot, index }) => slot + ',' + (index + 1))].join('\r\n')
  entries.push({ path: 'Shots.csv', file: new Blob([map]) })
  const proof = await pack(entries)
  if (proof.size >= limit) throw Error('小样超过 24 MiB，请减少选页数量。')
  return proof
}
