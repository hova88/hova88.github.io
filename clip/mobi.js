// Read Palm Database records by offset. A comic can be hundreds of MB;
// only its index and text records are needed to locate the original images.
const fail = () => {
  throw Error('MOBI 目录无效，文件可能不完整。')
}
const ascii = (data, at, n) => String.fromCharCode(...data.subarray(at, at + n))
const bytes = async (file, from, to) => new Uint8Array(await file.slice(from, to).arrayBuffer())
const view = (b) => new DataView(b.buffer, b.byteOffset, b.byteLength)
export function imageType(b) {
  if (b[0] === 255 && b[1] === 216 && b[2] === 255) return 'image/jpeg'
  if (b[0] === 137 && ascii(b, 1, 3) === 'PNG') return 'image/png'
  if (ascii(b, 0, 3) === 'GIF') return 'image/gif'
  if (ascii(b, 0, 2) === 'BM') return 'image/bmp'
  if (ascii(b, 0, 4) === 'RIFF' && ascii(b, 8, 4) === 'WEBP') return 'image/webp'
  if (['ftypavif', 'ftypavis'].includes(ascii(b, 4, 8))) return 'image/avif'
}
export function palmText(data, compression, flags = 0) {
  let size = data.length
  for (let n = flags >>> 1; n; n >>>= 1) {
    if (!(n & 1)) continue
    let length = 0
    for (let i = 0; i < 4 && i < size; i++) {
      const value = data[size - i - 1]
      length += (value & 127) * 128 ** i
      if (value & 128) break
    }
    if (length < 1 || length > size) fail()
    size -= length
  }
  if (flags & 1 && size) size -= (data[size - 1] & 3) + 1
  if (size < 0) fail()
  if (compression === 1) return data.subarray(0, size)
  if (compression !== 2) throw Error('此 MOBI 的正文压缩方式暂不支持。')
  const out = new Uint8Array(Math.min(65536, size * 6))
  let n = 0
  for (let i = 0; i < size;) {
    const c = data[i++]
    if (c >= 1 && c <= 8) {
      if (i + c > size) fail()
      for (let k = 0; k < c; k++) out[n++] = data[i++]
    } else if (c < 128) out[n++] = c
    else if (c < 192) {
      if (i === size) fail()
      const pair = ((c & 63) << 8) | data[i++]
      const offset = pair >> 3
      if (!offset || offset > n) fail()
      for (let k = 0; k < (pair & 7) + 3; k++, n++) out[n] = out[n - offset]
    } else {
      out[n++] = 32
      out[n++] = c ^ 128
    }
    if (n > out.length) fail()
  }
  return out.slice(0, n)
}
export function pageRefs(text) {
  const ids = []
  // Do not feed ebook HTML to a DOM or resolve any external URLs.
  for (const [tag] of text.matchAll(/<(?:img|image)\b[^>]{0,4096}>/gi)) {
    const idx = tag.match(/\brecindex\s*=\s*["']?(\d{1,7})/i)
    const embed = tag.match(/kindle:embed:([0-9a-v]{1,8})/i)
    if (idx || embed) ids.push(idx ? Number(idx[1]) : parseInt(embed[1], 32))
  }
  return ids
}
function entities(s) {
  const map = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' }
  return s.replace(/&(amp|lt|gt|quot|apos|nbsp|#x[\da-f]{1,6}|#\d{1,7});/gi, (s, key) => {
    if (key[0] !== '#') return map[key.toLowerCase()]
    const c = /^#x/i.test(key) ? parseInt(key.slice(2), 16) : Number(key.slice(1))
    return c <= 0x10ffff ? String.fromCodePoint(c) : ''
  })
}
export function textPages(html) {
  const plain = entities(
    html
      .replace(/<(style|head|script)\b[^>]*>[\s\S]*?<\/\1>/gi, '')
      .replace(/<\/(?:p|div|li|h[1-6])>|<br\b[^>]*>/gi, '\n')
      .replace(/<[^>]{0,8192}>/g, '')
  )
  const lines = []
  for (const block of plain.split(/\n/)) {
    let line = '',
      width = 0
    for (const [token] of block
      .trim()
      .replace(/\s+/g, ' ')
      .matchAll(/[a-z0-9’'-]{1,44}|./giu)) {
      const units = token.codePointAt(0) < 256 ? token.length : 2
      if (width + units > 44) {
        lines.push(line.trimEnd())
        line = ''
        width = 0
      }
      if (!line && token === ' ') continue
      line += token
      width += units
    }
    if (line) lines.push(line)
  }
  const list = []
  for (let i = 0; i < lines.length; i += 21) list.push(lines.slice(i, i + 21))
  return list
}

/* HUFF/CDIC format reference: @lingo-reader/mobi-parser 0.4.7
https://github.com/hhk-png/lingo-reader

MIT License

Copyright (c) 2024 hhk-png

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
*/

// Bounded dictionary expansion. Invalid recursive references cannot hold
// the editor open or consume unbounded memory.
export function huffDecoder(records) {
  const [table, ...dictionaries] = records
  if (table?.length < 16 || ascii(table, 0, 4) !== 'HUFF') fail()
  const keys = view(table)
  const fast = keys.getUint32(8),
    long = keys.getUint32(12)
  if (fast + 1024 > table.length || long + 256 > table.length) fail()
  const phrases = []
  for (const block of dictionaries) {
    const data = view(block)
    if (block.length < 16 || ascii(block, 0, 4) !== 'CDIC') fail()
    const start = data.getUint32(4),
      limit = data.getUint32(8),
      bits = data.getUint32(12)
    if (bits > 20 || limit > 1000000 || start < 16 || start > block.length) fail()
    const n = Math.min(2 ** bits, limit - phrases.length)
    if (n < 0 || start + n * 2 > block.length) fail()
    for (let i = 0; i < n; i++) {
      const at = start + data.getUint16(start + 2 * i)
      if (at + 2 > block.length) fail()
      const word = data.getUint16(at),
        stop = at + 2 + (word & 32767)
      if (stop > block.length) fail()
      phrases.push({ data: block.subarray(at + 2, stop), plain: !!(word & 32768) })
    }
  }
  let expanded = 0
  function read(input, depth = 0) {
    if (depth > 32 || input.length > 65536) fail()
    const output = new Uint8Array(65536)
    let used = 0
    for (let offset = 0; offset < input.length * 8;) {
      const i = offset >>> 3
      let bits = 0
      for (let j = i; j < i + 5; j++) bits = bits * 256 + (input[j] || 0)
      bits = Math.floor(bits / 2 ** (8 - (offset & 7))) >>> 0
      const prefix = keys.getUint32(fast + 4 * (bits >>> 24))
      let width = prefix & 31,
        high = prefix >>> 8
      if (!width) fail()
      if (!(prefix & 128)) {
        for (; width <= 32; width++) {
          const at = long + 8 * (width - 1)
          if (bits >>> (32 - width) >= keys.getUint32(at)) {
            high = keys.getUint32(at + 4)
            break
          }
        }
        if (width > 32) fail()
      }
      offset += width
      if (offset > input.length * 8) break
      const word = phrases[high - (bits >>> (32 - width))]
      if (!word || word.busy) fail()
      if (!word.plain) {
        word.busy = true
        word.data = read(word.data, depth + 1)
        expanded += word.data.length
        if (expanded > 32 * 1024 ** 2) fail()
        word.plain = true
        word.busy = false
      }
      if (used + word.data.length > output.length) fail()
      output.set(word.data, used)
      used += word.data.length
    }
    return output.slice(0, used)
  }
  return read
}

async function indexMobi(file) {
  const head = await bytes(file, 0, 78)
  if (head.length !== 78 || ascii(head, 60, 8) !== 'BOOKMOBI')
    throw Error('不是标准 MOBI 电子书。请改用无加密的 MOBI、PDF 或图片。')
  const count = view(head).getUint16(76)
  if (count < 2 || 78 + count * 8 >= file.size) fail()
  const index = view(await bytes(file, 78, 78 + count * 8))
  const offsets = Array.from({ length: count }, (_, i) => index.getUint32(i * 8))
  offsets.push(file.size)
  if (offsets[0] < 78 + count * 8 || offsets.some((o, i) => i && o <= offsets[i - 1])) fail()
  const first = await bytes(file, offsets[0], Math.min(offsets[0] + 65536, offsets[1]))
  if (first.length < 112 || ascii(first, 16, 4) !== 'MOBI') fail()
  const header = view(first)
  if (header.getUint16(12)) throw Error('此 MOBI 已加密。请使用有权编辑的无加密文件。')
  const records = header.getUint16(8)
  const firstImage = header.getUint32(108)
  const compression = header.getUint16(0)
  if (records >= count) fail()
  const flags = header.getUint32(20) >= 228 && first.length >= 244 ? header.getUint16(242) : 0
  let cover = -1,
    thumb = -1
  const exth = 16 + header.getUint32(20)
  if (exth + 12 <= first.length && ascii(first, exth, 4) === 'EXTH') {
    let pos = exth + 12
    for (let i = 0; i < header.getUint32(exth + 8) && pos + 8 <= first.length; i++) {
      const key = header.getUint32(pos),
        len = header.getUint32(pos + 4)
      if (len < 8 || pos + len > first.length) break
      if (len === 12 && key === 201) cover = firstImage + header.getUint32(pos + 8)
      if (len === 12 && key === 202) thumb = firstImage + header.getUint32(pos + 8)
      pos += len
    }
  }
  const hasImages = firstImage > records && firstImage < count
  let markup = ''
  try {
    let decode
    if (compression === 17480) {
      if (first.length < 120) fail()
      const start = header.getUint32(112),
        n = header.getUint32(116)
      if (
        n < 2 ||
        n > 512 ||
        start <= records ||
        start + n > count ||
        offsets[start + n] - offsets[start] > 24 * 1024 ** 2
      )
        fail()
      const block = await bytes(file, offsets[start], offsets[start + n])
      decode = huffDecoder(
        Array.from({ length: n }, (_, i) =>
          block.subarray(offsets[start + i] - offsets[start], offsets[start + i + 1] - offsets[start])
        )
      )
    }
    if (offsets[records + 1] - offsets[1] > 24 * 1024 ** 2) throw Error('MOBI 正文过长，请按卷导入。')
    const input = await bytes(file, offsets[1], offsets[records + 1])
    const decoder = new TextDecoder(
      { 1252: 'windows-1252', 936: 'gb18030', 932: 'shift_jis' }[header.getUint32(28)] || 'utf-8'
    )
    for (let i = 1; i <= records; i++) {
      const raw = input.subarray(offsets[i] - offsets[1], offsets[i + 1] - offsets[1])
      const part = decode ? decode(palmText(raw, 1, flags)) : palmText(raw, compression, flags)
      markup += decoder.decode(part, { stream: i < records })
      if (markup.length > 32 * 1024 ** 2) throw Error('MOBI 正文过长，请按卷导入。')
    }
  } catch (e) {
    if (!hasImages) throw e
    markup = ''
  }
  const order = []
  const types = new Map()
  const recognize = async (i) => {
    if (!hasImages || i < firstImage || i >= count || i === thumb) return false
    if (!types.has(i)) types.set(i, imageType(await bytes(file, offsets[i], offsets[i] + 16)))
    return !!types.get(i)
  }
  const refs = pageRefs(markup).map((n) => firstImage + n - 1)
  if (refs.length > 65535) fail()
  // Some fixed-layout books have a small navigation spine and keep
  // the actual comic in separate records. Fall back to record order.
  if (hasImages) {
    const indices = Array.from({ length: count - firstImage }, (_, j) => firstImage + j)
    for (let i = 0; i < indices.length; i += 12) await Promise.all(indices.slice(i, i + 12).map(recognize))
    const images = indices.filter((n) => types.get(n))
    const spine = refs.filter((n) => types.get(n))
    if (types.get(cover) && !spine.includes(cover)) order.push(cover)
    if (spine.length) order.push(...spine)
    const ordered = new Set(order)
    for (const i of images) if (!ordered.has(i)) order.push(i)
  }
  const paper = !order.length || (order.length === 1 && markup.length > 1024) ? textPages(markup) : []
  const pages = order.length + paper.length
  if (!pages) throw Error('没有可用的漫画图页或可排版正文。请改用 PDF 或图片。')
  return {
    pages,
    kind: 'mobi',
    note: paper.length ? '正文按固定版面重排' : refs.length ? '原始图页 · 阅读顺序' : '原始图页 · 资源顺序',
    pictures: order.map((i) => [offsets[i], offsets[i + 1], types.get(i)]),
    paper
  }
}

if (typeof WorkerGlobalScope !== 'undefined' && self instanceof WorkerGlobalScope) {
  self.onmessage = ({ data }) =>
    indexMobi(data).then(
      (book) => postMessage({ book }),
      (e) => postMessage({ error: e.message })
    )
}
function readIndex(file) {
  if (typeof Worker === 'undefined') return indexMobi(file)
  return new Promise((resolve, reject) => {
    const worker = new Worker(import.meta.url, { type: 'module' })
    const timer = setTimeout(() => finish(null, '卷册读取超时，请检查文件。'), 60000)
    function finish(book, error) {
      clearTimeout(timer)
      worker.terminate()
      if (error) reject(Error(error))
      else resolve(book)
    }
    worker.onmessage = ({ data }) => finish(data.book, data.error)
    worker.onerror = () => finish(null, 'MOBI 阅读组件启动失败，请刷新后重试。')
    worker.postMessage(file)
  })
}
export async function openMobi(file) {
  const { pictures, paper, ...info } = await readIndex(file)
  return {
    ...info,
    image(n) {
      const item = pictures[n - 1]
      if (item) return file.slice(...item)
    },
    lines(n) {
      return paper[n - pictures.length - 1]
    },
    close() {}
  }
}
