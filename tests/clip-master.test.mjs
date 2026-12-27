import test from 'node:test'
import assert from 'node:assert/strict'
import { animationEncoder, masterWriter } from '../clip/master.js'
import { masterSpace, fileSize, fileType, audibleSource } from '../clip/delivery.js'

test('Animation packets preserve both edges, long skips, isolated marks, runs and held frames', () => {
  const w = 794,
    h = 3
  const encode = animationEncoder(w, h)
  const canvas = new Uint8Array(w * h * 4)
  // Decode the packets one scanline at a time without reading any MOV tables.
  const output = Buffer.alloc(w * h * 3)
  const decode = (packet) => {
    const q = Buffer.from(packet)
    assert.equal(q.readUInt32BE(), q.length)
    assert.equal(q.readUInt16BE(4), 0)
    let k = 6
    for (let j = 0; j < h; j++) {
      const skip = q[k++]
      if (!skip) return
      let x = (w * j + skip - 1) * 3
      for (;;) {
        const n = q.readInt8(k++)
        if (n === -1) break
        if (!n) x += 3 * (q[k++] - 1)
        else if (n > 0) {
          q.copy(output, x, k, k + 3 * n)
          k += 3 * n
          x += 3 * n
        } else {
          for (let i = 0; i < -n; i++) {
            q.copy(output, x, k, k + 3)
            x += 3
          }
          k += 3
        }
        assert(x <= 3 * w * (j + 1))
      }
    }
    assert.equal(q[k++], 0)
    assert.equal(k, q.length)
  }
  for (let i = 0; i < 50; i++) {
    for (let x = 0; x < w * h; x++) {
      if (!i || (i % 5 === 4 && x % 2 === 1) || x === i % 7 || x === w * h - 1 || (x * i) % 173 === 151) {
        canvas.set([x + i, i + 1, Math.floor(x / 19), 255], x * 4)
      }
    }
    if (i === 2) canvas.fill(255, w * 4, 2 * w * 4)
    const key = i % 10 === 0
    if (key) output.fill(0)
    decode(encode(canvas.slice(), key))
    assert(output.equals(canvas.filter((v, j) => j % 4 !== 3)))
    assert.deepEqual(encode(null, false), Uint8Array.of(0, 0, 0, 7, 0, 0, 0))
  }
  output.fill(0)
  decode(encode(null, true))
  assert(output.equals(canvas.filter((v, j) => j % 4 !== 3)))
})

function memoryFile() {
  const chunks = []
  let fix, result
  return {
    async write(d) {
      if (d.type === 'write') {
        fix = d
        return
      }
      chunks.push(Buffer.from(d))
    },
    async close() {
      result = Buffer.concat(chunks)
      result.set(fix.data, fix.position)
    },
    get data() {
      return result
    }
  }
}
test('MOV records exact CFR timing, split PCM chunk counts, keyframes and 64-bit data offsets', async () => {
  for (const [fps, scale, tick] of [
    [24, 24, 1],
    [24000 / 1001, 24000, 1001],
    [30000 / 1001, 30000, 1001],
    [60, 60, 1]
  ]) {
    const f = memoryFile(),
      frames = 155
    const writer = masterWriter(f, { width: 8, height: 8, frames, fps, audio: true })
    for (let i = 0; i < frames; i++) {
      const n = Math.round((48000 * (i + 1)) / fps) - Math.round((48000 * i) / fps)
      const data = new Float32Array(n * 2)
      data.set([-1, 1, -0.5, 0.5])
      await writer.add(i ? null : new Uint8Array(8 * 8 * 4).fill(255), data)
    }
    await writer.finish()
    const mv = f.data
    const start = mv.indexOf('mdat') - 4
    const meta = mv.indexOf('moov', start) - 4
    assert.equal(mv.readUInt32BE(start), 1)
    assert.equal(mv.readBigUInt64BE(start + 8), BigInt(meta - start))
    assert.equal(mv.readUInt32BE(meta), mv.length - meta)
    assert.equal(mv.length, writer.size)
    const stts = mv.indexOf('stts', meta)
    assert.equal(mv.readUInt32BE(stts + 12), frames)
    assert.equal(mv.readUInt32BE(stts + 16), tick)
    assert.equal(mv.readUInt32BE(mv.indexOf('mdhd', meta) + 24), scale)
    const counts = mv.lastIndexOf('stsz')
    assert.equal(mv.readUInt32BE(counts + 12), Math.round((48000 * frames) / fps))
    const stss = mv.indexOf('stss', meta)
    assert.equal(mv.readUInt32BE(stss + 16), Math.round(fps * 2) + 1)
    const images = mv.indexOf('co64', meta),
      pcm = mv.lastIndexOf('co64')
    for (let i = 0; i < frames; i++) {
      const pos = Number(mv.readBigUInt64BE(images + 12 + i * 8))
      const audio = Number(mv.readBigUInt64BE(pcm + 12 + i * 8))
      assert.equal(mv.readUInt32BE(pos), audio - pos)
      assert.deepEqual([...mv.subarray(audio, audio + 8)], [0, 128, 255, 127, 0, 192, 0, 64])
    }
    assert(
      mv.length <=
        masterSpace({ fps, clips: [{ at: 0, len: frames, track: 'V1', still: true }] }, frames, 8, 8)
    )
  }
})
test('The MOV summary follows the mix and omits PCM when all clips are silent', () => {
  const p = { clips: [], fps: 24, levels: { A1: 80, A4: 100 }, muted: { A1: false } }
  const assets = [{ audio: true }, { audio: false }]
  const c = { track: 'V1', asset: 0, at: 0, len: 48, gain: 100 }
  const active = (clip) => audibleSource(p, assets, clip)
  assert(active(c))
  assert(!active({ ...c, asset: 1 }))
  assert(!active({ gap: true }))
  assert(!active({ track: 'CC' }))
  assert(!active({ ...c, still: true }))
  assert(!active({ ...c, gain: 0 }))
  p.muted.A1 = true
  assert(!active(c))
  const take = { ...c, track: 'A4' }
  assert(active(take))
  p.solo = 'A2'
  assert(!active(take))
  p.solo = 'A4'
  assert(active(take))
  p.levels.A4 = 0
  assert(!active(take))
  const bound = (audio) => masterSpace(p, 48, 1920, 1080, audio)
  assert.equal(bound(true) - bound(false), 2 * 48000 * 4)
})

test('A silent master has no audio track and an incomplete file is never finalized', async () => {
  const output = memoryFile()
  const writer = masterWriter(output, { width: 2, height: 2, frames: 2, fps: 24, audio: false })
  await writer.add(new Uint8Array(16), null)
  await assert.rejects(writer.finish(), /帧数/)
  assert.equal(output.data, undefined)
  await writer.add(null, null)
  await writer.finish()
  assert(output.data.indexOf('sowt') < 0)
  assert(output.data.includes('rle '))
  assert.deepEqual(fileType(true).accept, { 'video/quicktime': ['.mov'] })
  assert.deepEqual(fileType(false).accept, { 'video/mp4': ['.mp4'] })
  assert.equal(fileSize(3242200000), '3.25 GB')
  const c = { track: 'V1', still: true, at: 0, len: 2400 }
  const size = () => masterSpace({ fps: 24, clips: [c] }, 2400, 1920, 1080)
  const fixed = size()
  c.motion = [{ f: 0 }, { f: 2399 }]
  assert(size() > fixed * 30)
})
