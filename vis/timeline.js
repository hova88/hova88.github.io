// The same measured cue times drive narration, caption selection and the 3D controls.
export function clock(seconds) {
  const n = Math.max(0, Math.floor(seconds))
  return String(Math.floor(n / 60)).padStart(2, '0') + ':' + String(n % 60).padStart(2, '0')
}
export function sceneAt(track, time) {
  const step = Math.max(
    0,
    track.findLastIndex((scene) => scene.start <= time)
  )
  const scene = track[step]
  const i = Math.max(
    0,
    scene.lines.findLastIndex(([start]) => start <= time)
  )
  const [start, value, caption] = scene.lines[i]
  const end = scene.lines[i + 1]?.[0] ?? scene.stop
  const part = (a, b) => Math.max(0, Math.min(1, (time - a) / (b - a)))
  return { step, i, value, caption, progress: part(scene.start, scene.stop), lineProgress: part(start, end) }
}

// If the action itself changes between takes, start each new take at the same pose.
const retakes = new Set([
  'uniad:3',
  'diffusiondrive:2',
  'waymo-world-model:0',
  'tesla-fsd-v15:2',
  'tesla-fsd-v15:3',
  'tesla-fsd-v15:7',
  'xpeng-vla:1',
  'xpeng-vla:3',
  'navsim:0',
  'navsim:1'
])
export function phase(episode, cue) {
  if (retakes.has(episode + ':' + cue.step)) return Math.min(1, cue.lineProgress * 1.14)
  return cue.progress
}
export function address(hash, length) {
  const m = /^#(?:step-)?(\d+)$/.exec(hash)
  return m ? Math.max(0, Math.min(Number(m[1]) - 1, length - 1)) : 0
}
export const href = (path, step) => path + (step ? '#step-' + (step + 1) : '')
