// Editorial excerpt from the new reading. Frames at 24 fps, relative to
// each cut. Keep the reveal after the question even when a shot is moved.
const shots = [
  [
    '眼前一刀',
    164,
    [
      ['这张画上，连把刀都没有。', 0, 56],
      ['可我老觉得，刚刚有一刀，', 56, 108],
      ['从他眼前过去了。', 108, 153]
    ]
  ],
  [
    '眼神',
    150,
    [
      ['还有这张，我特别喜欢。', 0, 48],
      ['就冲武藏这张脸，', 48, 92],
      ['谁敢去招他呀？', 92, 136]
    ]
  ],
  ['肩头', 42, [['哎，它敢。', 0, 28]]],
  ['爪子', 54, [['看那俩小爪子，站得多稳。', 0, 54]]],
  [
    '橘红',
    112,
    [
      ['天是蓝的，衣服也是蓝的。', 0, 55],
      ['就它肚皮上，这么一小块橘红。', 55, 112]
    ]
  ],
  [
    '别动',
    100,
    [
      ['我现在还真怕他动。', 0, 47],
      ['一动，这小东西该飞了。', 51, 100]
    ]
  ],
  ['握刀', 51, [['这边也有个拿刀的。', 0, 51]]],
  ['半只蝴蝶', 54, [['你看最右边，半只蝴蝶。', 0, 54]]],
  ['小次郎', 60, [['这位是佐佐木小次郎。', 0, 51]]],
  [
    '两个人',
    113,
    [
      ['我刚看《浪客行》的时候就惦记着，', 0, 59],
      ['这俩人什么时候能打起来？', 59, 113]
    ]
  ],
  [
    '海边',
    190,
    [
      ['可看到这张画，', 0, 41],
      ['我倒想让他俩', 41, 83],
      ['在海边再多待一会儿。', 83, 142]
    ]
  ]
]
const cues = shots.map(([, , lines]) => lines)
export const reading = {
  name: '浪客行 · 重读',
  index: 0,
  at: 0,
  cuts: shots.map(([, frames]) => frames),
  media: [
    ...shots.map(([name, , lines], i) => ['读·' + name + '.mp4', 'read' + i + '.mp4', ...lines[0]]),
    ['海边多待一会儿.m4a', 'read-score.m4a']
  ],
  cues,
  script: cues.flat().map(([text]) => text).join('\n'),
  album: [2, 3, 5, 8, 9],
  music: { gain: 100, fadeIn: 0, fadeOut: 0 },
  markers: [
    { at: 0, name: '眼前这一刀' },
    { at: 164, name: '谁敢招他' },
    { at: 622, name: '半只蝴蝶' },
    { at: 787, name: '在海边多待一会儿' }
  ],
  titles: [
    { at: 0, len: 106, text: '浪客行', style: 4, seal: '重读', x: 8, y: 4, size: 9.5, enter: 0, leave: 0.46 },
    { at: 420, len: 94, text: '宫本武藏', style: 4, seal: '一', x: 3.8, y: 62, size: 6.6 },
    { at: 720, len: 67, text: '佐佐木小次郎', style: 4, seal: '二', x: 62, y: 26, size: 6 },
    { at: 915, len: 175, text: '浪客行', style: 4, seal: '重读', size: 8.8, x: 48, y: 27, leave: 0 }
  ]
}
