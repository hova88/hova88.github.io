import test from 'node:test'
import assert from 'node:assert/strict'
import { detectPanels } from '../clip/panel-detect.js'
import { validCamera } from '../clip/motion.js'
function print(w, h, panels, shade = 255) {
  const data = new Uint8ClampedArray(w * h * 4).fill(shade)
  for (const [x, y, r, b, tone = 50] of panels) {
    for (let j = y; j < b; j++)
      for (let i = x; i < r; i++) {
        const k = (j * w + i) * 4
        data[k] = data[k + 1] = data[k + 2] = typeof tone === 'function' ? tone(i, j) : tone
        data[k + 3] = 255
      }
  }
  return { data, width: w, height: h }
}
function read(img, options = {}) {
  const results = detectPanels(img, options)
  return results.map((crop) => {
    assert(validCamera({ crop, scale: 100 }))
    const [x, y, w, h] = crop
    const X = (u) => Math.round(u * img.width),
      Y = (v) => Math.round(v * img.height)
    return [X(x), Y(y), X(x + w), Y(y + h)]
  })
}
const panels = [
  [3, 2, 2412, 836],
  [1979, 872, 2347, 1876],
  [1209, 871, 1961, 1320],
  [1209, 1357, 1957, 1876],
  [649, 871, 1209, 1873],
  [63, 872, 634, 1242],
  [63, 1276, 632, 1555],
  [62, 1593, 631, 1873]
]
test('A double-page panorama, three right panels and four left panels, with no lower gutter at the spine', () => {
  const img = print(2418, 1876, panels)
  assert.deepEqual(read(img, { seam: 0.5 }), panels)
  assert.deepEqual(read(img, { seam: 0.5, layout: 'top' }), panels)
  assert.deepEqual(
    read(img, { seam: 0.5, rtl: false }),
    [0, 5, 6, 7, 4, 2, 3, 1].map((i) => panels[i])
  )
  const split = read(img, { seam: 0.5, layout: 'pages' })
  assert.equal(split.length, 9)
  assert.deepEqual(split[0], [1209, 2, 2412, 836])
  assert.deepEqual(split[4], [3, 2, 1209, 836])
})
test('Interrupted gutter, yellowed paper and lettering that projects out of its frame', () => {
  const img = print(2418, 1876, [...panels, [121, 1220, 172, 1377], [208, 1238, 236, 1284]], 231)
  assert.deepEqual(read(img, { seam: 0.5 }), panels)
})
test('Use the measured fold of an unevenly bound scan, not half the width', () => {
  const parts = [
    [0, 0, 900, 350],
    [710, 366, 890, 701],
    [387, 366, 695, 701],
    [8, 366, 387, 576],
    [8, 588, 387, 701]
  ]
  const img = print(900, 707, [...parts, [384, 0, 387, 701, 255]])
  const expected = parts.map((a) => a.slice())
  expected[3][2] = expected[4][2] = 384
  assert.deepEqual(read(img, { seam: 387 / 900 }), expected)
})
test('Top-to-bottom tiers respect a spanning side panel, independent of mirrored reading order', () => {
  const parts = [
    [160, 8, 294, 189],
    [7, 8, 153, 96],
    [7, 105, 153, 189],
    [214, 200, 294, 310],
    [7, 200, 205, 310]
  ]
  const img = print(300, 320, parts)
  assert.deepEqual(read(img), parts)
  assert.deepEqual(read(img, { rtl: false }), [parts[1], parts[2], parts[0], parts[4], parts[3]])
})
test('White interior of an inked monochrome frame should not count as a gutter', () => {
  const panels = [
    [140, 0, 272, 246],
    [2, 0, 132, 120],
    [2, 127, 132, 246]
  ]
  const borders = panels.map(([x, y, r, b]) => [
    x,
    y,
    r,
    b,
    (i, j) => (Math.min(i - x, j - y, r - i - 1, b - j - 1) < 3 ? 0 : 255)
  ])
  assert.deepEqual(read(print(280, 250, borders)), panels)
})
test('Solid, blank, sparse and one-panel scans must not be sliced arbitrarily', () => {
  for (const setup of [
    [],
    [[0, 0, 100, 160]],
    [[0, 0, 100, 160, 250]],
    [[10, 10, 90, 155]],
    [
      [15, 40, 30, 60],
      [50, 75, 63, 95]
    ]
  ]) {
    const img = print(100, 160, setup)
    assert.deepEqual(read(img), [])
    assert.deepEqual(read(img, { seam: 0.5 }), [])
  }
})
test('Touching images with a strong change at the fold stay distinct below a continuous panorama', () => {
  const panels = [
    [0, 0, 800, 320, 115],
    [400, 332, 800, 620, 63],
    [0, 332, 400, 620, 162]
  ]
  assert.deepEqual(
    read(print(800, 620, panels), { seam: 0.5 }),
    panels.map((rect) => rect.slice(0, 4))
  )
})
test('An inset with a white border does not turn into several artificial panels', () => {
  const img = print(600, 900, [
    [0, 0, 600, 900, 70],
    [60, 150, 540, 450, 255],
    [95, 190, 505, 410, 15],
    [150, 240, 450, 360, 70]
  ])
  assert.deepEqual(read(img), [])
})

test('A narrow scanned gutter drifts eight pixels over the page but still separates three stacked details', () => {
  const img = print(1200, 960, [
    [0, 0, 1200, 330],
    [603, 351, 1200, 960],
    [
      0,
      351,
      600,
      960,
      (x, y) => {
        const x0 = 302 - Math.round(((y - 351) * 8) / 608)
        return (x >= x0 && x < x0 + 7) || (x < x0 && ((y > 531 && y < 551) || (y > 720 && y < 741)))
          ? 255
          : 60
      }
    ]
  ])
  const list = read(img, { seam: 0.5 })
  assert.equal(list.length, 6)
  assert.deepEqual(list[0], [0, 0, 1200, 330])
  assert.equal(list[2][2], 600)
  assert.deepEqual(
    list.slice(3).map((b) => b[1]),
    [351, 551, 741]
  )
})
