import { reading } from './reading.js?v=2.7.2-read'
import { prologue } from './letter.js?v=2.7.2'

// Only local, named assets in this catalogue can be loaded as demo media.
// Preserve media names and offsets used by old .clip.json documents.
export const shots = [
  ['跨海列车.mp4', 'coast0.mp4', '穿过隧道，夏天就到了。'],
  ['海边道口.mp4', 'coast1.mp4', '风里有海的味道。'],
  ['空车厢.mp4', 'coast2.mp4', '下一站，还没有名字。'],
  ['日落灯塔.mp4', 'coast3.mp4', '一直坐到太阳落山吧。'],
  ['海浪.m4a', 'shore.m4a']
]
const coast = {
  name: '海风来信',
  index: 1,
  at: 167,
  media: shots,
  cuts: [108, 144, 112, 128],
  music: { gain: 72, fadeIn: 0.45, fadeOut: 1 },
  titles: [{ at: 0, len: 50, text: '海风来信', style: 1 }]
}

// Durations and half-open subtitle ranges are in 24 fps frames, relative
// to each asset. A cut therefore carries its own cue when moved or reused.
const ink = {
  name: '浪客行 · 预言',
  index: 0,
  at: 0,
  media: [
    ['远行.mp4', 'ink0.mp4', '给十七岁的武藏写一句预言，', 0, 87],
    ['落墨.mp4', 'ink1.mp4', '你会写什么？', 5, 62],
    ['问剑.mp4', 'ink2.mp4', '「天下无敌」？', 9, 66],
    ['京都.mp4', 'ink3.mp4', '四年后，在京都的一堵墙外，', 8, 99],
    ['隔墙.mp4', 'ink4.mp4', '会有一个人，', 5, 61],
    ['回声.mp4', 'ink5.mp4', '拼了命地喊你的名字。', 4, 76],
    ['止步.mp4', 'ink6.mp4', '武藏，那天你能不能……', 1, 68],
    ['关原.mp4', 'ink7.mp4', '走慢一步？', 6, 61],
    ['一步之遥.m4a', 'ink-score.m4a']
  ],
  cuts: [96, 72, 72, 108, 72, 84, 72, 72],
  // Use stills for the confrontations. Keep the moving paper and the
  // negative space behind the opening and closing titles by default.
  album: [3, 6, 5],
  music: { gain: 92, fadeIn: 0, fadeOut: 0 },
  markers: [
    { at: 0, name: '预言' },
    { at: 240, name: '一墙之隔' },
    { at: 504, name: '慢一步' }
  ],
  titles: [
    {
      at: 0,
      len: 95,
      text: '浪客行',
      style: 4,
      seal: '预言',
      size: 15.5,
      x: 81,
      y: 34,
      enter: 0,
      leave: 0.4
    },
    {
      at: 244,
      len: 96,
      text: '京都',
      style: 4,
      seal: '夜',
      size: 8,
      x: 8,
      y: 31,
      color: '#fff2da',
      look: 'shadow'
    },
    { at: 581, len: 67, text: '关原', style: 4, seal: '卷一', size: 11.8, x: 12, y: 36, leave: 0.4 }
  ]
}
export const sampleMedia = [...ink.media, ...shots, ...prologue.media, ...reading.media]
export const inkScript = ink.media
  .slice(0, -1)
  .map((s) => s[2])
  .join('\n')
export const sampleReel = (legacy, full = false) => (legacy ? coast : full ? prologue : ink)
export function reelForSource(source) {
  if (source === 'coast' || source === 'prologue' || source === 'ink')
    return sampleReel(source === 'coast', source === 'prologue')
  return reading
}
export const sampleScript = (text) => text === reading.script || text === inkScript || text === prologue.script
export const poster = (name) =>
  sampleMedia.find(([key]) => key === name)?.[1].replace('.mp4', '.jpg') || 'afterglow.jpg'

export function reelAsset(reel, i) {
  const music = i === reel.cuts.length
  const frames = music ? reel.cuts.reduce((a, b) => a + b, 0) : reel.cuts[i]
  const duration = reel === coast ? (music ? 22 : 6) : frames / 24
  const asset = {
    demo: true,
    audio: true,
    music,
    duration,
    width: music ? 0 : reel.width || 1280,
    height: music ? 0 : reel.height || 720
  }
  if (!music) {
    const [, , text, from, to] = reel.media[i]
    const cues = reel.cues
      ? reel.cues[i].map(([text, from, to]) => ({ text, start: from / 24, end: to / 24 }))
      : [{ start: (from ?? 24) / 24, end: to === undefined ? 4.6 : to / 24, text }]
    asset.subtitles = [{ name: '原片台词 · 简体中文', offset: 0, cues }]
    asset.useCaptions = true
  }
  return asset
}

export function composeReel(reel, bins, movie, type) {
  const legacy = reel === coast
  const clips = []
  let at = 0
  for (const [i, len] of reel.cuts.entries()) {
    const shot = movie(bins[i], 'V1', at, len)
    if (legacy) Object.assign(shot, { fadeIn: 0.18, fadeOut: 0.25 })
    const rank = reel.album?.indexOf(i + 1)
    if (rank >= 0) shot.albumRank = rank + 1
    clips.push(shot)
    const lines = reel.cues?.[i] || [reel.media[i].slice(2)]
    for (const [text, from = i === 0 ? 52 : 24, to = i === 0 ? 102 : Math.min(110, len - 6)] of lines) {
      const cue = type('CC', at + from, to - from, text)
      if (reel === reading) Object.assign(cue, { color: '#ffe477', y: 94, size: 5.25, leave: 0 })
      else if (!legacy)
        Object.assign(cue, { color: '#fff4d9', y: 91, size: 5.15, leave: reel === prologue ? 0.08 : 0.12 })
      cue.anchor = shot.id
      clips.push(cue)
    }
    at += len
  }
  clips.push(Object.assign(movie(bins.at(-1), 'A2', 0, at), reel.music))
  for (const { at, len, text, style, ...props } of reel.titles) {
    const c = type('T1', at, len, text, style)
    if (!legacy) Object.assign(c, { look: 'plain', color: '#231d19', align: 'center' }, props)
    clips.push(c)
  }
  return {
    name: reel.name,
    demo: true,
    width: reel.width || 1280,
    height: reel.height || 720,
    clips,
    ...(legacy ? {} : { script: reel.script || inkScript, duckDb: 9, markers: structuredClone(reel.markers) })
  }
}

export async function sampleFile(name, signal) {
  const path = name === 'Afterglow.mp4' ? 'afterglow.mp4' : sampleMedia.find(([key]) => key === name)?.[1]
  if (!path) throw Error('找不到内置样片。')
  const res = await fetch(path, { signal })
  if (!res.ok) throw Error('无法读取样片，请导入本地文件。')
  const data = await res.blob()
  if (!data.size || data.type.startsWith('text/')) throw Error('样片文件不可用。')
  return new File([data], name, { type: path.endsWith('.m4a') ? 'audio/mp4' : 'video/mp4' })
}
