// Only these same-origin examples may be resolved from a project without
// explicit local file selection. A project cannot supply a URL.
export const shots = [
  ['跨海列车.mp4', 'coast0.mp4', '穿过隧道，夏天就到了。'],
  ['海边道口.mp4', 'coast1.mp4', '风里有海的味道。'],
  ['空车厢.mp4', 'coast2.mp4', '下一站，还没有名字。'],
  ['日落灯塔.mp4', 'coast3.mp4', '一直坐到太阳落山吧。'],
  ['海浪.m4a', 'shore.m4a']
]
export const poster = (name) => shots.find(([key]) => key === name)?.[1].replace('.mp4', '.jpg') || 'afterglow.jpg'
export async function sampleFile(name, signal) {
  const path = name === 'Afterglow.mp4' ? 'afterglow.mp4' : shots.find(([key]) => key === name)?.[1]
  if (!path) throw Error('找不到内置样片。')
  const res = await fetch(path, { signal })
  if (!res.ok) throw Error('无法读取样片，请导入本地文件。')
  return new File([await res.blob()], name, { type: path.endsWith('.m4a') ? 'audio/mp4' : 'video/mp4' })
}
