import { getPacket } from './lessons/sensors.js'

export async function prepare(episode) {
  const { id } = episode
  if (['pointpillars', 'lss', 'bevfusion', 'bevformer'].includes(id)) {
    const packet = await getPacket(id)
    if (id !== 'pointpillars') await (await import('./lessons/optics.js')).photos(packet)
    const mod =
      id === 'pointpillars'
        ? await import('./lessons/lidar.js')
        : id === 'lss'
          ? await import('./lessons/optics.js')
          : await import('./lessons/bev.js')
    return (step, v, options) => mod[id](step, v, packet, options)
  }
  if (id === 'alpamayo') await (await import('./lessons/multicam.js')).loadRing()
  if (id === 'tesla-fsd-v15') await (await import('./lessons/sequence.js')).loadSequence()
  if (id === 'occ3d') return (await import('./lessons/occupancy.js')).occ3d
  if (id === 'waymo-world-model') return (await import('./lessons/world.js')).waymoworldmodel
  if (id === 'waymo-driver') return (await import('./lessons/waymo.js')).waymodriver
  if (id === 'emma') return (await import('./lessons/language.js')).emma
  if (id === 'navsim' || id === 'xpeng-vla')
    return (await import('./lessons/roadlab.js'))[id.replaceAll('-', '')]
  if (id === 'vad') return (await import('./lessons/vector.js')).vad
  if (id === 'diffusiondrive') return (await import('./lessons/diffusion.js')).diffusiondrive
  if (episode.group === 1) return (await import('./lessons/planning.js'))[id]
  return (await import('./lessons/frontier.js'))[id.replaceAll('-', '')]
}
