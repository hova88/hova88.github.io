import test from 'node:test'
import assert from 'node:assert/strict'
import { readRetakes } from '../clip/retakes.js'

const whole = {
  fps: 24,
  markers: [
    { at: 48, name: '02 走进院子' },
    { at: 0, name: '01 清晨' }
  ]
}
const chapter = { fps: 24, markers: [{ at: 0, name: '02 走进院子' }] }
const cues = [
  { at: 4, len: 18, text: '起风了' },
  { at: 22, len: 25, text: '先别开门' },
  { at: 55, len: 20, text: '起风了' },
  { at: 77, len: 25, text: '这次听见了吗？' }
]
const source = [
  '\ufeff试读稿　补录清单',
  '试读 1.00×\t24 fps\t全卷 4 句\t补录 3 句',
  '全卷编号\t全卷时间\t节\t节内编号\t节内时间\t镜号\t帧数\t节名\t口播稿',
  '@1\t00:00:00,167\t01\t@1\t00:00:00,167\t#001\t18\t01 清晨\t起风了。',
  '@3\t00:00:02,292\t02\t@1\t00:00:00,292\t#003\t20\t02 走进院子\t起风了，',
  '@4\t00:00:03,208\t02\t@2\t00:00:01,208\t#003\t25\t02 走进院子\t这次听见了吗？',
  ''
].join('\r\n')
const local = cues.slice(2).map((c) => ({ ...c, at: c.at - 48 }))

test('a single reading list selects the correct whole or chapter lines without mutating the edit', () => {
  const before = structuredClone({ whole, cues })
  assert.deepEqual(readRetakes(source, whole, cues), { ids: [0, 2, 3], skipped: 0 })
  assert.deepEqual(readRetakes(source.replaceAll('\r', ''), chapter, local), { ids: [0, 1], skipped: 1 })
  assert.deepEqual({ whole, cues }, before)
})

test('refuse a shifted, changed or ambiguous list, even for repeated dialogue', () => {
  for (const [a, b] of [
    ['24 fps', '25 fps'],
    ['00:00:02,292', '00:00:02,333'],
    ['00:00:00,292', '00:00:00,250'],
    ['@2', '@1'],
    ['@3', '@1'],
    ['@4', '@6'],
    ['\t20\t', '\t21\t'],
    ['起风了，', '下雨了，'],
    ['补录 3 句', '补录 2 句'],
    ['02 走进院子', '清晨'],
    ['00:00:00,167', '00:60:00,167']
  ])
    assert.throws(() => readRetakes(source.replace(a, b), whole, cues))
  assert.throws(() => readRetakes(source, { ...whole, markers: [] }, cues))
  assert.throws(() => readRetakes(source, chapter, [{ ...local[0], at: 6 }, local[1]]))
  assert.throws(() => readRetakes(source, { ...chapter, markers: [{ at: 0, name: '尾声' }] }, local))
})

test('malformed or oversized lists fail closed', () => {
  for (const src of ['', 'a'.repeat(1000001), source + 'bad', source.replace('\t18\t', '\t-1\t')])
    assert.throws(() => readRetakes(src, whole, cues), /补录清单/)
})
