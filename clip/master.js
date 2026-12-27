// Optional QuickTime Animation (24-bit RGB) master. Keep the compositor's
// 8-bit output intact, with no YUV conversion, quantization or chroma loss.
// All offsets are 64-bit. The main application only imports this in a worker
// after the user has chosen a local .mov file.
const bytes = (...values) => Uint8Array.from(values)
const u16 = (n) => bytes(n >>> 8, n)
const u32 = (n) => bytes(n >>> 24, n >>> 16, n >>> 8, n)
const u64 = (n) => join(u32(Math.floor(n / 4294967296)), u32(n))
const ascii = (s) => Uint8Array.from(s, (c) => c.charCodeAt(0))
function join(...parts) {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0))
  let at = 0
  for (const p of parts) {
    out.set(p, at)
    at += p.length
  }
  return out
}
function atom(name, ...parts) {
  const size = 8 + parts.reduce((n, p) => n + p.length, 0)
  return join(u32(size), ascii(name), ...parts)
}
const zero = (n) => new Uint8Array(n)
const one = u32(1),
  version1 = bytes(1, 0, 0, 0)
const identity = join(u32(65536), zero(12), u32(65536), zero(12), u32(0x40000000))
const hold = bytes(0, 0, 0, 7, 0, 0, 0)

// One reusable packet buffer. Each row consists of a leading skip byte,
// literal/repeated RGB runs and a row terminator. Delta packets can also
// skip unchanged regions. The earlier frame is never sampled on a sync frame.
export function animationEncoder(width, height) {
  const out = new Uint8Array((4 * width + 2) * height + 7)
  const header = new DataView(out.buffer)
  let previous
  return function packet(pixels, key) {
    if (!pixels && !key) return hold
    const rgb = pixels || previous
    if (!rgb || rgb.length !== width * height * 4) throw Error('母版帧尺寸和合成不一致。')
    const image = new Uint32Array(rgb.buffer, rgb.byteOffset, width * height)
    const prior =
      !key && previous ? new Uint32Array(previous.buffer, previous.byteOffset, image.length) : null
    previous = rgb
    let p = 6
    for (let y = 0; y < height; y++) {
      let i = y * width
      const end = i + width
      let last = end
      // Omit trailing pixels already present in the previous frame.
      if (prior) while (last > i && image[last - 1] === prior[last - 1]) last--
      out[p++] = 1
      while (i < last) {
        if (prior && image[i] === prior[i] && i + 1 < last && image[i + 1] === prior[i + 1]) {
          const start = i
          do i++
          while (i < last && i - start < 254 && image[i] === prior[i])
          out[p++] = 0
          out[p++] = i - start + 1
          continue
        }
        const start = i
        if (i + 2 < last && image[i] === image[i + 1] && image[i] === image[i + 2]) {
          i += 3
          while (i < last && i - start < 127 && image[i] === image[start]) i++
          out[p++] = 256 - (i - start)
          out[p++] = rgb[start * 4]
          out[p++] = rgb[start * 4 + 1]
          out[p++] = rgb[start * 4 + 2]
        } else {
          const count = p++
          do {
            out[p++] = rgb[4 * i]
            out[p++] = rgb[4 * i + 1]
            out[p++] = rgb[4 * i + 2]
            i++
          } while (
            i < last &&
            i - start < 127 &&
            !(i + 2 < last && image[i] === image[i + 1] && image[i] === image[i + 2]) &&
            !(prior && i + 1 < last && image[i] === prior[i] && image[i + 1] === prior[i + 1])
          )
          out[count] = i - start
        }
      }
      out[p++] = 255
    }
    out[p++] = 0
    header.setUint32(0, p)
    return out.subarray(0, p)
  }
}

function table(count, cols, value) {
  const result = new Uint8Array(count * cols * 4)
  const view = new DataView(result.buffer)
  for (let i = 0; i < count; i++) value(view, i * cols * 4, i)
  return join(u32(count), result)
}
function videoTiming(fps) {
  // Keep film and NTSC rates exact. Retain sub-frame accuracy for unusual rates.
  for (let d = 1; d <= 1001; d++) {
    const n = Math.round(fps * d)
    if (Math.abs(n / d - fps) < 1e-9) return [n, d]
  }
  return [Math.round(fps * 1000000), 1000000]
}
function sampleDescription(audio, w, h, rate) {
  const base = join(zero(6), u16(1))
  if (audio) return atom('sowt', base, zero(8), u16(2), u16(16), zero(4), u32(rate * 65536))
  return atom(
    'rle ',
    base,
    zero(4),
    ascii('appl'),
    zero(4),
    u32(1024),
    u16(w),
    u16(h),
    u32(72 * 65536),
    u32(72 * 65536),
    zero(4),
    u16(1),
    bytes(9),
    ascii('Animation'),
    zero(22),
    u16(24),
    u16(65535)
  )
}
function handler(type, name) {
  return atom('hdlr', zero(4), ascii('mhlr' + type), zero(12), bytes(name.length), ascii(name))
}

// A video sample has one chunk. Each PCM chunk has the exact count of
// sample frames mixed at its corresponding project frame, including at
// fractional frame rates where successive counts alternate.
function chunks(perChunk) {
  const indexes = []
  for (let i = 0; i < perChunk.length; i++) if (!i || perChunk[i] !== perChunk[i - 1]) indexes.push(i)
  return table(indexes.length, 3, (v, at, j) => {
    const i = indexes[j]
    v.setUint32(at, i + 1)
    v.setUint32(at + 4, perChunk[i])
    v.setUint32(at + 8, 1)
  })
}
function track({ width, height, fps, rate, frames, interval, offsets, sizes, audioCounts }, audio) {
  const w = audio ? 0 : width,
    h = audio ? 0 : height
  const span = Math.round((frames * rate) / fps)
  const count = audio ? span : frames
  const [scale, tick] = audio ? [rate, 1] : videoTiming(fps)
  const tkhd = atom(
    'tkhd',
    bytes(1, 0, 0, 7),
    zero(16),
    u32(audio ? 2 : 1),
    zero(4),
    u64(span),
    zero(12),
    u16(audio ? 256 : 0),
    zero(2),
    identity,
    u32(w * 65536),
    u32(h * 65536)
  )
  const mdhd = atom('mdhd', version1, zero(16), u32(scale), u64(count * tick), zero(4))
  const hdlr = audio ? handler('soun', 'Stereo PCM') : handler('vide', 'Lossless RGB')
  const head = audio ? atom('smhd', zero(8)) : atom('vmhd', one, zero(8))
  const dinf = atom('dinf', atom('dref', zero(4), one, atom('url ', one)))
  const stsd = atom('stsd', zero(4), one, sampleDescription(audio, w, h, rate))
  const stts = atom('stts', zero(4), one, u32(count), u32(tick))
  const stss = audio
    ? zero(0)
    : atom(
        'stss',
        zero(4),
        table(Math.ceil(frames / interval), 1, (v, pos, i) => v.setUint32(pos, 1 + i * interval))
      )
  const stsc = atom('stsc', zero(4), audio ? chunks(audioCounts) : join(one, one, one, one))
  const stsz = atom(
    'stsz',
    zero(4),
    audio
      ? join(u32(4), u32(span))
      : join(
          zero(4),
          table(frames, 1, (v, pos, i) => v.setUint32(pos, sizes[i]))
        )
  )
  const co64 = atom(
    'co64',
    zero(4),
    table(frames, 2, (v, pos, i) => {
      v.setBigUint64(pos, BigInt(offsets[i] + (audio ? sizes[i] : 0)))
    })
  )
  const stbl = atom('stbl', stsd, stts, stss, stsc, stsz, co64)
  return atom('trak', tkhd, atom('mdia', mdhd, hdlr, atom('minf', head, dinf, stbl)))
}
function metadata(movie) {
  const { frames, rate, fps, audioCounts } = movie
  const span = Math.round((frames * rate) / fps)
  const head = atom(
    'mvhd',
    version1,
    zero(16),
    u32(rate),
    u64(span),
    u32(65536),
    u16(256),
    zero(10),
    identity,
    zero(24),
    u32(audioCounts ? 3 : 2)
  )
  return atom('moov', head, track(movie, false), audioCounts ? track(movie, true) : zero(0))
}

export function masterWriter(stream, { width, height, fps, frames, audio, rate = 48000 }) {
  if (audio && Math.round((frames * rate) / fps) > 0xffffffff)
    throw Error('PCM 采样数超过 MOV 上限，请分段导出。')
  const interval = Math.max(1, Math.round(2 * fps))
  const offsets = new Float64Array(frames)
  const sizes = new Uint32Array(frames)
  const audioCounts = audio ? new Uint32Array(frames) : null
  const packet = animationEncoder(width, height)
  const ftyp = atom('ftyp', ascii('qt  '), u32(512), ascii('qt  '))
  const buffer = new Uint8Array(2 ** 22)
  let offset = 0,
    used = 0,
    index = 0,
    samples = 0
  async function flush() {
    if (!used) return
    await stream.write(buffer.subarray(0, used))
    used = 0
  }
  async function write(data) {
    if (used + data.length > buffer.length) await flush()
    offset += data.length
    if (data.length >= buffer.length) await stream.write(data)
    else {
      buffer.set(data, used)
      used += data.length
    }
  }
  return {
    get size() {
      return offset
    },
    async add(pixels, mix) {
      if (!index) await write(join(ftyp, one, ascii('mdat'), zero(8)))
      const data = packet(pixels, index % interval === 0)
      offsets[index] = offset
      sizes[index] = data.length
      await write(data)
      if (audio) {
        const stereo = new Uint8Array(mix.length * 2)
        const view = new DataView(stereo.buffer)
        for (let i = 0; i < mix.length; i++) {
          const pcm = Math.round(mix[i] * 32768)
          view.setInt16(i * 2, Math.max(-32768, Math.min(32767, pcm)), true)
        }
        audioCounts[index] = mix.length / 2
        samples += mix.length / 2
        await write(stereo)
      }
      index++
    },
    async finish() {
      if (index !== frames || (audio && samples !== Math.round((frames * rate) / fps)))
        throw Error('母版帧数或混音长度异常，未写入成片。')
      const mediaSize = offset - ftyp.length
      await write(metadata({ width, height, fps, rate, frames, interval, offsets, sizes, audioCounts }))
      await flush()
      await stream.write({ type: 'write', position: ftyp.length + 8, data: u64(mediaSize) })
      await stream.close()
    }
  }
}
