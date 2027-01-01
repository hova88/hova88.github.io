// Disposable timeline artwork only. Never use this data as media for the
// monitor or for export. The media has already passed the ZIP CRC check.
import { waveColumns } from './track-wave.js'

export const cacheName = 'Preview.clipcache'
export const cacheLimit = 4 * 1024 * 1024
const maxFiles = 96
const maxBytes = 32000

export function previewOf(a) {
  // Avoid saving a preview of a proxy, partial source, demo or microphone
  // file. Local takes already have a peak index in their WAV.
  if (
    !a ||
    a.demo ||
    a.take ||
    a.image ||
    a.book ||
    a.offset != null ||
    a.start !== 0 ||
    a.durationForCache !== a.duration ||
    !a.previewReady
  )
    return
  const samples = waveColumns(a.duration, a.music)
  if (!samples || (a.audio && a.peaks?.length !== samples)) return
  if (!a.music && !a.thumbnails?.length) return
  return { duration: a.duration, peaks: a.peaks, thumbnails: a.thumbnails || [] }
}

// A long waveform can exceed the maximum number of function arguments.
function encodeWave(peaks) {
  let max = 1e-8,
    bytes = ''
  for (const v of peaks) max = Math.max(max, v)
  const levels = Uint8Array.from(peaks, (v) => Math.round((v * 255) / max))
  for (let i = 0; i < levels.length; i += 8192)
    bytes += String.fromCharCode(...levels.subarray(i, i + 8192))
  return btoa(bytes)
}

export function previewIndex() {
  const records = []
  let bytes = 0
  return {
    async add(path, crc, file, item) {
      if (!item || records.length >= maxFiles || bytes >= cacheLimit) return
      const { duration, peaks, thumbnails } = item
      const samples = waveColumns(duration, !thumbnails.length)
      if (!samples || (peaks && peaks.length !== samples) || (!peaks && !thumbnails.length)) return
      if (thumbnails.length > 8 || thumbnails.some((b) => b.size > maxBytes)) return
      const wave = peaks ? encodeWave(peaks) : ''
      const frames = []
      for (const b of thumbnails)
        frames.push(btoa(String.fromCharCode(...new Uint8Array(await b.arrayBuffer()))))
      const row = { path, crc, size: file.size, duration, wave, frames }
      const size = JSON.stringify(row).length
      if (bytes + size + 1 > cacheLimit) return
      bytes += size + 1
      records.push(row)
    },
    file() {
      if (!records.length) return
      const blob = new Blob([JSON.stringify({ version: 1, records })])
      if (blob.size <= cacheLimit) return blob
    }
  }
}

// Accept only small baseline JPEGs emitted by our preview decoder. Do
// not interpret untrusted strings as URLs or pass them through to CSS.
function thumbnail(base64) {
  if (typeof base64 !== 'string' || base64.length > Math.ceil(maxBytes / 3) * 4) return
  const b = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0))
  if (b[0] !== 255 || b[1] !== 216 || b.at(-2) !== 255 || b.at(-1) !== 217) return
  for (let i = 2; i + 9 < b.length;) {
    if (b[i] !== 255) return
    const marker = b[i + 1]
    const len = b[i + 2] * 256 + b[i + 3]
    if (len < 2 || i + len + 2 > b.length) return
    if (marker === 192) {
      const w = b[i + 7] * 256 + b[i + 8],
        h = b[i + 5] * 256 + b[i + 6]
      if (len >= 8 && w > 0 && w <= 192 && h > 0 && h <= 384) return new Blob([b], { type: 'image/jpeg' })
      return
    }
    if (marker !== 219 && marker !== 196 && marker !== 254 && (marker < 224 || marker > 239)) return
    i += 2 + len
  }
}

// Bind every row to the exact archive member, never to a relinked file
// of the same name. A missing, stale or invalid row is just a cache miss.
export async function attachPreviews(blob, members) {
  if (blob.size > cacheLimit) return
  const { version, records } = JSON.parse(await blob.text())
  if (version !== 1 || !Array.isArray(records) || records.length > maxFiles) return
  for (const row of records) {
    const hit = members.get(row?.path)
    if (!hit || hit.crc !== row.crc || hit.part.file.size !== row.size)
      continue
    if (!Array.isArray(row.frames) || row.frames.length > 8) continue
    const samples = waveColumns(row.duration, !row.frames.length)
    if (
      !samples ||
      typeof row.wave !== 'string' ||
      (!row.wave && !row.frames.length) ||
      (row.wave && row.wave.length !== 4 * Math.ceil(samples / 3))
    )
      continue
    try {
      const thumbnails = row.frames.map(thumbnail)
      if (!thumbnails.every(Boolean)) continue
      const peaks = row.wave ? Uint8Array.from(atob(row.wave), (c) => c.charCodeAt(0)) : undefined
      if (peaks && peaks.length !== samples) continue
      hit.part.preview = { duration: row.duration, thumbnails, peaks }
    } catch {
      // Only this record needs to be recomputed.
    }
  }
}
