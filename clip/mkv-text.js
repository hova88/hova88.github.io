// A small read-only Matroska demuxer for text subtitles. Walk EBML element
// lengths in a dedicated worker. Skip attachments and audio/video bodies.
import { normalize, plain } from './subtitles.js'

const decode = new TextDecoder()
const bad = () => {
  throw Error('内封字幕索引不完整，可改用同名外挂字幕。')
}
export function matroskaTracks(size, read, progress = () => {}, full = false) {
  let buffer = new Uint8Array(),
    base = 0,
    percent = -1,
    chunk = 16384
  function report(ratio) {
    const pct = Math.floor(ratio * 100)
    if (pct > percent) {
      percent = pct
      progress(pct)
    }
  }
  function bytes(at, n) {
    if (at < 0 || at + n > size || n < 0 || n > 65536) bad()
    if (at < base || at + n > base + buffer.length) {
      base = at
      buffer = read(at, Math.min(size, at + Math.max(n, chunk)))
      if (buffer.byteLength < n) bad()
    }
    return buffer.subarray(at - base, at - base + n)
  }
  const uint = (at, n) => bytes(at, n).reduce((a, b) => 256 * a + b, 0)
  function vint(at, id = false) {
    const first = bytes(at, 1)[0],
      n = Math.clz32(first) - 23
    if (n > 8 || (id && n > 4)) bad()
    const mask = 128 >> (n - 1)
    let val = id ? first : first & (mask - 1),
      unknown = val === mask - 1
    for (const b of bytes(at + 1, n - 1)) {
      val = 256 * val + b
      unknown = unknown && b === 255
    }
    return { n, val: !id && unknown ? Infinity : val }
  }
  function element(at, stop) {
    const id = vint(at, true),
      len = vint(at + id.n)
    const start = at + id.n + len.n,
      end = len.val === Infinity ? stop : start + len.val
    if (start > stop || end > stop || end <= at) bad()
    return { id: id.val, start, end }
  }
  function children(start, stop, fn) {
    for (let at = start; at < stop; ) {
      const el = element(at, stop)
      if (fn(el.id, el.start, el.end) === false) break
      at = el.end
    }
  }
  let scale = 0.001,
    found = false,
    total = 0,
    unsupported = false
  const tracks = new Map()
  function readTrack(id, start, end) {
    if (id !== 0xae) return
    const meta = { name: '', lang: '', codec: '', cues: [] }
    children(start, end, (tag, a, b) => {
      if (tag === 0xd7) meta.number = uint(a, b - a)
      if (tag === 0x83) meta.type = uint(a, b - a)
      if (tag === 0x86) meta.codec = decode.decode(bytes(a, b - a))
      if (tag === 0x536e) meta.name = decode.decode(bytes(a, b - a)).slice(0, 80)
      if (tag === 0x22b59c || tag === 0x22b59d) meta.lang = decode.decode(bytes(a, b - a)).slice(0, 24)
      if (tag === 0x6d80) meta.packed = true
    })
    if (meta.type !== 17) return
    if (!/^S_(TEXT\/(UTF8|ASS|SSA|WEBVTT)|ASS|SSA)$/.test(meta.codec) || meta.packed) {
      unsupported = true
      return
    }
    if (tracks.size < 24) tracks.set(meta.number, meta)
  }
  function block(a, b, duration, t, cue) {
    const num = vint(a),
      track = tracks.get(num.val)
    if (cue && num.val !== cue.number) bad()
    if (!track || b - a > 65536 || b - a < num.n + 3) return
    let dt = uint(a + num.n, 2)
    if (dt > 32767) dt -= 65536
    if (uint(a + num.n + 2, 1) & 6) return
    const pos = a + num.n + 3
    let body = decode.decode(bytes(pos, b - pos))
    const ass = /ASS|SSA/.test(track.codec)
    if (ass) body = body.split(',').slice(8).join(',')
    if (track.codec.endsWith('WEBVTT') && body.startsWith('\n\n')) body = body.slice(2)
    const text = plain(body, ass)
    if (!text) return
    if (++total > 80000) throw Error('内封字幕过多，请改用外挂字幕。')
    const begin = Math.max(0, (cue?.time ?? t + dt) * scale)
    track.cues.push({ start: begin, end: begin + (duration ? duration * scale : 2), text })
  }
  function parseBlock(id, a, b, t, cue) {
    if (id === 0xa3) return block(a, b, cue?.duration, t, cue)
    if (id !== 0xa0) {
      if (cue) bad()
      return
    }
    let pos,
      stop,
      duration = cue?.duration
    children(a, b, (tag, x, y) => {
      if (tag === 0xa1) {
        pos = x
        stop = y
      }
      if (tag === 0x9b) duration = uint(x, y - x)
    })
    if (pos) block(pos, stop, duration, t, cue)
    else if (cue) bad()
  }
  function cluster(start, end) {
    let t = 0
    children(start, end, (id, a, b) => {
      if (id === 0xe7) t = uint(a, b - a)
      else parseBlock(id, a, b, t)
    })
  }
  // FFmpeg and other muxers can provide a direct address for every
  // subtitle packet. Resolve these offsets instead of visiting all frames.
  function seekCues(start, end) {
    let offset
    children(start, end, (id, a, b) => {
      if (id !== 0x4dbb) return
      let target, at
      children(a, b, (key, x, y) => {
        if (key === 0x53ab) target = uint(x, y - x)
        else if (key === 0x53ac) at = uint(x, y - x)
      })
      if (target === 0x1c53bb6b) offset = at
    })
    return offset
  }
  function indexed(segment, end, offset) {
    if (!Number.isSafeInteger(offset) || segment + offset >= end) return false
    const index = element(segment + offset, end)
    if (index.id !== 0x1c53bb6b || index.end - index.start > 32e6) return false
    const list = [],
      seen = new Set()
    children(index.start, index.end, (id, a, b) => {
      if (id !== 0xbb) return
      let time
      const positions = []
      children(a, b, (key, x, y) => {
        if (key === 0xb3) time = uint(x, y - x)
        if (key !== 0xb7) return
        const cue = {}
        children(x, y, (field, i, j) => {
          if (field === 0xf7) cue.number = uint(i, j - i)
          if (field === 0xf1) cue.cluster = uint(i, j - i)
          if (field === 0xf0) cue.relative = uint(i, j - i)
          if (field === 0xb2) cue.duration = uint(i, j - i)
        })
        if (tracks.has(cue.number)) positions.push(cue)
      })
      for (const cue of positions) {
        if (![time, cue.cluster, cue.relative].every(Number.isSafeInteger) || list.length >= 80000) bad()
        seen.add(cue.number)
        list.push({ ...cue, time })
      }
    })
    if (seen.size !== tracks.size || !list.length) return false
    list.sort((x, y) => x.cluster - y.cluster || x.relative - y.relative)
    chunk = 2048
    let previous, location
    for (const [i, cue] of list.entries()) {
      report(i / list.length)
      if (cue.cluster !== previous) {
        previous = cue.cluster
        if (segment + cue.cluster >= end) bad()
        location = element(segment + cue.cluster, end)
        if (location.id !== 0x1f43b675) bad()
      }
      const position = location.start + cue.relative
      if (position >= location.end) bad()
      const packet = element(position, location.end)
      parseBlock(packet.id, packet.start, packet.end, 0, cue)
    }
    return [...tracks.values()].every((t) => t.cues.length)
  }
  let fast = false
  children(0, size, (id, a, b) => {
    if (id !== 0x18538067) return
    let cues,
      tried = false
    children(a, b, (tag, x, y) => {
      if (tag === 0x114d9b74) cues = seekCues(x, y) ?? cues
      if (tag === 0x1549a966)
        children(x, y, (k, i, j) => {
          if (k === 0x2ad7b1) scale = uint(i, j - i) / 1e9
        })
      if (tag === 0x1654ae6b) {
        found = true
        children(x, y, readTrack)
      }
      if (tag !== 0x1f43b675) return
      if (found && !tracks.size) return false
      if (!tried && tracks.size && !full) {
        tried = true
        try {
          fast = indexed(a, b, cues)
        } catch {}
        if (fast) return false
        for (const track of tracks.values()) track.cues = []
        chunk = 16384
        total = 0
        percent = -1
      }
      report(x / size)
      if (tracks.size) cluster(x, y)
    })
  })
  if (!found) bad()
  const result = [...tracks.values()]
    .map((t) => ({
      name: [t.name || '内封字幕 ' + t.number, t.lang, t.codec.split('/').at(-1).replace('UTF8', 'SRT')]
        .filter(Boolean)
        .join(' · '),
      cues: normalize(t.cues),
      offset: 0,
      embedded: true,
      indexed: fast
    }))
    .filter((t) => t.cues.length)
  if (!result.length)
    throw Error(
      unsupported ? '此文件仅检测到图形或压缩字幕，请导入外挂文本字幕。' : '这部影片没有可读取的内封文本字幕。'
    )
  return result
}
if (typeof FileReaderSync !== 'undefined') {
  self.onmessage = ({ data: { file, full } }) => {
    const reader = new FileReaderSync()
    try {
      const tracks = matroskaTracks(
        file.size,
        (a, b) => new Uint8Array(reader.readAsArrayBuffer(file.slice(a, b))),
        (pct) => postMessage({ pct }),
        full
      )
      postMessage({ tracks })
    } catch (e) {
      postMessage({ error: e.message })
    }
  }
}
