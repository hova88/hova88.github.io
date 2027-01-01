// Portable local projects and the single-file volumes written by Clip Local Split.
// Read the central directory only. Never unpack paths to disk, execute anything
// in an archive, or load the full movie / ebook into an ArrayBuffer.
import { cacheName, cacheLimit, attachPreviews, previewIndex } from './kit-cache.js?v=2.7.2-review'
const unit = 24 * 1024 * 1024
const split = /^Clip-(\d{1,11})-(\d{3,4})-of-(\d{3,4})\.zip$/i
const utf8 = new TextEncoder()
const text = new TextDecoder('utf-8', { fatal: true })
const table = Uint32Array.from({ length: 256 }, (_, n) => {
  for (let i = 0; i < 8; i++) n = (n & 1 ? 0xedb88320 : 0) ^ (n >>> 1)
  return n
})
const view = (bytes) => new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
const u16 = (d, p) => d.getUint16(p, true)
const u32 = (d, p) => d.getUint32(p, true)
const MAX32 = 0xffffffff
const maxMembers = 12016
const maxIndex = 16 * 1024 ** 2
const maxInflated = 512 * 1024 ** 2
const invalid = (reason = '目录不完整或内容已损坏') => {
  throw Error('无法打开 ZIP，' + reason + '。')
}
async function bytes(file, start, count) {
  if (start < 0 || start + count > file.size) invalid()
  return new Uint8Array(await file.slice(start, start + count).arrayBuffer())
}
function validPath(path) {
  return (
    path.length <= 2048 &&
    !/[\\:\u0000-\u001f]/.test(path) &&
    path.split('/').every((s) => s && s !== '..' && s !== '.')
  )
}
// Windows picture collections often predate ZIP's UTF-8 flag. Prefer UTF-8
// even for unflagged archives, then try the Windows Chinese code page. Always
// compare the original filename bytes between local and central headers.
function memberName(raw, flags) {
  try {
    return text.decode(raw)
  } catch {
    if (!(flags & 2048)) {
      try {
        return new TextDecoder('gb18030', { fatal: true }).decode(raw)
      } catch {}
    }
    invalid('文件名编码不兼容，请先在本机解压')
  }
}
async function directory(file) {
  const len = Math.min(file.size, 65557)
  const tail = view(await bytes(file, file.size - len, len))
  let e = len - 22
  for (; e >= 0; e--) if (u32(tail, e) === 0x06054b50 && e + 22 + u16(tail, e + 20) === len) break
  if (e < 0) invalid()
  const members = u16(tail, e + 10),
    count = u32(tail, e + 12),
    start = u32(tail, e + 16)
  if (
    u32(tail, e + 4) ||
    u16(tail, e + 8) !== members ||
    members > maxMembers ||
    count > maxIndex ||
    start + count !== file.size - len + e
  )
    invalid('请使用普通 ZIP 或 Clip 分包，ZIP64 请先解压')
  const index = await bytes(file, start, count)
  const d = view(index),
    list = [],
    seen = new Set()
  let p = 0
  for (let i = 0; i < members; i++) {
    if (p + 46 > count || u32(d, p) !== 0x02014b50) invalid()
    const flags = u16(d, p + 8),
      method = u16(d, p + 10),
      crc = u32(d, p + 16)
    const packed = u32(d, p + 20),
      size = u32(d, p + 24),
      n = u16(d, p + 28)
    const offset = u32(d, p + 42),
      next = p + 46 + n + u16(d, p + 30) + u16(d, p + 32)
    if (next > count || !n || n > 8192 || u16(d, p + 34) || offset + 30 + n + packed > start) invalid()
    if (flags & 1) invalid('请先解压受密码保护的文件')
    const raw = index.subarray(p + 46, p + 46 + n)
    const path = memberName(raw, flags)
    p = next
    if (!validPath(path.replace(/\/$/, ''))) invalid('包含不受支持的文件路径')
    if (path.endsWith('/') || /(^|\/)(?:__MACOSX\/|\.)/.test(path)) continue
    if (seen.has(path)) invalid('包内有重复路径')
    seen.add(path)
    list.push({ file, path, raw, n, offset, start, flags, method, crc, packed, size })
  }
  if (p !== count) invalid()
  return list
}
// STORE keeps slices of the input File. Only DEFLATE members need new bytes.
async function verify(stream, expected, collect, report) {
  let crc = -1,
    read = 0,
    tick = 0
  const chunks = []
  const reader = stream.getReader()
  try {
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      read += value.length
      if (read > expected) invalid()
      for (let i = 0; i < value.length; i++) crc = table[(crc ^ value[i]) & 255] ^ (crc >>> 8)
      if (collect) chunks.push(value)
      if (read - tick >= 1024 ** 2) report((tick = read))
    }
  } finally {
    await reader.cancel().catch(() => {})
  }
  if (read !== expected) invalid()
  report(read)
  return { crc: ~crc >>> 0, chunks }
}
async function extract(item, report) {
  const { file, path, n, offset, start, flags, method, crc, packed, size } = item
  const header = await bytes(file, offset, 30 + n),
    d = view(header)
  if (
    u32(d, 0) !== 0x04034b50 ||
    u16(d, 6) !== flags ||
    u16(d, 8) !== method ||
    u16(d, 26) !== n ||
    !item.raw.every((b, i) => header[30 + i] === b)
  )
    invalid()
  if (!(flags & 8) && (u32(d, 14) !== crc || u32(d, 18) !== packed || u32(d, 22) !== size)) invalid()
  const begin = offset + 30 + n + u16(d, 28)
  if (begin + packed > start || (!method && size !== packed)) invalid()
  if (method !== 0 && method !== 8) invalid('压缩方式不兼容，请先解压')
  const blob = file.slice(begin, begin + packed)
  let stream = blob.stream()
  if (method === 8) {
    try {
      stream = stream.pipeThrough(new DecompressionStream('deflate-raw'))
    } catch {
      invalid('请更新浏览器或先在本机解压')
    }
  }
  const data = await verify(stream, size, method === 8, report)
  if (crc !== data.crc) invalid('文件校验失败，请重新选择 ' + file.name)
  return method === 8 ? new Blob(data.chunks) : blob
}
const types = {
  json: 'application/json',
  mobi: 'application/x-mobipocket-ebook',
  pdf: 'application/pdf',
  mp4: 'video/mp4',
  mov: 'video/quicktime',
  m4v: 'video/mp4',
  mkv: 'video/x-matroska',
  webm: 'video/webm',
  avi: 'video/x-msvideo',
  ts: 'video/mp2t',
  mp3: 'audio/mpeg',
  wav: 'audio/wav',
  flac: 'audio/flac',
  m4a: 'audio/mp4',
  aac: 'audio/aac',
  ogg: 'audio/ogg',
  opus: 'audio/ogg',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  gif: 'image/gif',
  webp: 'image/webp',
  avif: 'image/avif',
  bmp: 'image/bmp',
  azw: 'application/vnd.amazon.ebook',
  azw3: 'application/vnd.amazon.ebook'
}
const type = (name) => types[name.split('.').pop().toLowerCase()] || ''
export const isProject = (f) => /\.clip\.json$/i.test(f.name)
export const isZip = (f) => /\.zip$/i.test(f.name)
export const isSplit = (f) => split.test(f.name)

// Illustration-only archives can be much larger than the pages a cut
// actually needs. Reading the directory does not vouch for the contents.
// Every page that is previewed or inserted must still pass extract().
export async function pictureIndex(archive) {
  const entries = await directory(archive)
  if (entries.some(({ path }) => /\.(?:clip\.json|mobi|pdf|azw3?)$/i.test(path))) return []
  return entries.filter(({ path }) => type(path).startsWith('image/'))
}
export async function pictureFile(item) {
  if (!type(item.path).startsWith('image/')) invalid('需要图像文件')
  if (item.method && item.size > 96 * 1024 ** 2) invalid('单张图解压后超过 96 MB，请单独解压后选图')
  const bytes = await extract(item, () => {})
  return new File([bytes], item.path.split('/').pop(), { type: type(item.path) })
}

async function bookName(blob) {
  const head = view(await bytes(blob, 0, Math.min(86, blob.size)))
  if (head.byteLength >= 5 && head.getUint32(0) === 0x25504446 && head.getUint8(4) === 45)
    return 'Clip-' + blob.size + '.pdf'
  if (head.byteLength < 86 || head.getUint32(60) !== 0x424f4f4b || head.getUint32(64) !== 0x4d4f4249)
    throw Error('Clip 分包合并后应为 PDF、MOBI 或普通 ZIP。')
  const at = head.getUint32(78)
  const first = view(await bytes(blob, at, 92))
  const pos = first.getUint32(84),
    len = first.getUint32(88)
  if (first.getUint32(16) === 0x4d4f4249 && len && len <= 512 && at + pos + len <= blob.size) {
    try {
      const title = text.decode(await bytes(blob, at + pos, len)).trim()
      if (title.length <= 180 && validPath(title) && !title.includes('/')) return title + '.mobi'
    } catch {}
  }
  return 'Clip-' + blob.size + '.mobi'
}
async function join(files, progress) {
  const [, bytes, , total] = split.exec(files[0].name)
  if (!(+bytes > 0 && +bytes <= 24 * 1024 ** 3 && Math.ceil(bytes / unit) === +total))
    invalid('分包总数与字节数不符')
  const ordered = new Map()
  for (const file of files) {
    const pieces = split.exec(file.name)
    if (!pieces || pieces[1] !== bytes || pieces[3] !== total) throw Error('请只选择同一卷的所有 Clip 分包。')
    const n = +pieces[2]
    if (n < 1 || n > +total || ordered.has(n)) throw Error('分包编号重复或越界 · ' + n)
    ordered.set(n, file)
  }
  const missing = Array.from({ length: +total }, (_, i) => i + 1).filter((n) => !ordered.has(n))
  if (missing.length)
    throw Error(
      '缺少第 ' +
        missing.slice(0, 10).join('、') +
        (missing.length > 10 ? ' 等' : '') +
        ' 份。请一次选齐 ' +
        Number(total) +
        ' 个 ZIP。'
    )
  const chunks = []
  for (let i = 1; i <= +total; i++) {
    const f = ordered.get(i)
    const items = await directory(f),
      entry = items[0]
    const expected = i === +total ? bytes - (i - 1) * unit : unit
    if (items.length !== 1 || entry.path !== f.name.slice(0, -4) + '.bin' || entry.size !== expected)
      invalid('分包编号或大小不符 · ' + f.name)
    chunks.push(await extract(entry, (count) => progress(((i - 1) * unit + count) / bytes, f.name)))
  }
  const blob = new Blob(chunks)
  return blob
}

async function joinedBook(blob) {
  const name = await bookName(blob)
  return [{ path: name, file: new File([blob], name, { type: type(name) }), joined: true }]
}

export async function unpack(files, progress = () => {}, voiceOnly = false) {
  if (voiceOnly && files.some(isSplit)) throw Error('请选择录音工程包，书籍分包无需导入。')
  // A split ZIP is a transport envelope. Pass exactly one reconstructed
  // archive through the same path/CRC/inflation checks as a direct import.
  // Do not recurse into ZIPs embedded in the original archive.
  let archive = files[0]
  if (files.some(isSplit)) {
    if (!files.every(isSplit)) throw Error('请只选择同一卷的所有 Clip 分包。')
    const blob = await join(files, (fraction, name) => progress(fraction / 2, name))
    if (blob.size < 4 || u32(view(await bytes(blob, 0, 4)), 0) !== 0x04034b50) {
      const books = await joinedBook(blob)
      progress(1, books[0].path)
      return books
    }
    archive = new File([blob], 'Clip-' + blob.size + '.zip', { type: 'application/zip' })
    const report = progress
    progress = (fraction, name) => report((1 + fraction) / 2, name)
  } else if (files.length !== 1) throw Error('请一次只打开一个工程包，或同一册的所有分包。')
  const index = await directory(archive)
  const entries = index.filter(
    ({ path }) =>
      isProject({ name: path }) ||
      (voiceOnly
        ? /(?:^|\/)VO-[0-9a-f-]+\.wav$/i.test(path)
        : /\.[a-z0-9]+$/i.test(path) &&
          !/\.json$/i.test(path) &&
          Object.hasOwn(types, path.split('.').pop().toLowerCase()))
  )
  if (!entries.length) invalid(voiceOnly ? '没找到录音工程或 WAV' : '没找到 .clip.json、书籍或可用素材')
  if (entries.some((e) => /\.json$/i.test(e.path) && e.size > 12e6)) invalid('工程文件过大')
  const total = entries.reduce((s, e) => s + e.size, 0)
  if (total >= MAX32 || entries.reduce((s, e) => s + (e.method ? e.size : 0), 0) > maxInflated)
    invalid('包内素材过大，请先解压后按文件夹关联')
  let done = 0
  const out = []
  const cache =
    !voiceOnly &&
    entries.some((e) => isProject({ name: e.path })) &&
    index.find((e) => e.path === cacheName && e.size <= cacheLimit)
  const members = cache ? new Map() : null
  for (const item of entries) {
    const name = item.path.split('/').pop()
    const part = await extract(item, (count) => progress((done + count) / (total || 1), name))
    done += item.size
    const record = { path: item.path, file: new File([part], name, { type: type(name) }) }
    out.push(record)
    members?.set(item.path, { crc: item.crc, part: record })
  }
  if (cache) {
    try {
      await attachPreviews(await extract(cache, () => {}), members)
    } catch {
      // Corrupt optional cache: original sources remain fully validated.
    }
  }
  return out
}

// Store sources byte-for-byte. The worker streams CRCs but the final Blob
// only references the original files and the small generated records.
export async function pack(entries, progress = () => {}) {
  const size = entries.reduce((sum, e) => sum + e.file.size, 0)
  const fields = [],
    directory = [],
    paths = new Set()
  let offset = 0,
    indexBytes = 0,
    done = 0
  const fail = () => {
    throw Error('超过普通 ZIP 容量，请改用保存工程并单独保留素材。')
  }
  if (size >= MAX32 || entries.length > maxMembers) fail()
  const previews = previewIndex()
  const queue = entries.slice()
  for (const [i, { path, file, preview }] of queue.entries()) {
    if (!validPath(path) || paths.has(path)) throw Error('素材路径无效或重名，请检查 ' + path)
    paths.add(path)
    const name = utf8.encode(path)
    if (name.length > 8192 || (indexBytes += name.length + 46) > maxIndex) fail()
    const { crc } = await verify(file.stream(), file.size, false, (n) =>
      progress(Math.min(1, (done + n) / (size || 1)), path)
    )
    if (preview) await previews.add(path, crc, file, preview)
    if (i === entries.length - 1 && queue.length < maxMembers && !paths.has(cacheName)) {
      const cache = previews.file()
      if (cache && size + cache.size + indexBytes * 2 + 65536 < MAX32 && indexBytes + 128 < maxIndex)
        queue.push({ path: cacheName, file: cache })
    }
    const header = new Uint8Array(30)
    const d = view(header)
    d.setUint32(0, 0x04034b50, true)
    d.setUint16(4, 20, true)
    d.setUint16(6, 2048, true)
    d.setUint16(12, 33, true)
    d.setUint32(14, crc, true)
    d.setUint32(18, file.size, true)
    d.setUint32(22, file.size, true)
    d.setUint16(26, name.length, true)
    const index = new Uint8Array(46)
    const v = view(index)
    v.setUint32(0, 0x02014b50, true)
    v.setUint16(4, 20, true)
    index.set(header.subarray(4, 28), 6)
    v.setUint32(42, offset, true)
    fields.push(header, name, file)
    directory.push(index, name)
    offset += 30 + name.length + file.size
    done += file.size
    if (offset + indexBytes + 22 >= MAX32) fail()
  }
  const end = new Uint8Array(22),
    tail = view(end)
  tail.setUint32(0, 0x06054b50, true)
  tail.setUint16(8, queue.length, true)
  tail.setUint16(10, queue.length, true)
  tail.setUint32(12, indexBytes, true)
  tail.setUint32(16, offset, true)
  return new Blob([...fields, ...directory, end], { type: 'application/zip' })
}
