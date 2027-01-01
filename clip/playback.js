// The editor may hold thousands of panels and cues, but only a few are
// present at once. Compile the order once per play or edit. At steady
// state we only visit the current clips and a short look-ahead window.
export function playbackPlan(project, overlay) {
  const ranks = new Map()
  const queue = project.clips.slice()
  let duration = 0
  for (const [i, c] of queue.entries()) {
    ranks.set(c, i)
    duration = Math.max(duration, c.at + c.len)
  }
  queue.sort((a, b) => a.at - b.at)
  // Splitting a take without removing any samples should not restart its
  // decoder. Only bridge exact neighbours on the same source and lane.
  const previousAudio = new Map()
  const lastAudio = new Map()
  for (const c of queue) {
    if (!c.track.startsWith('A')) continue
    const prev = lastAudio.get(c.track)
    if (
      prev &&
      prev.asset === c.asset &&
      prev.at + prev.len === c.at &&
      Math.abs(prev.src + prev.len / project.fps - c.src) < 1e-7
    ) previousAudio.set(c.id, prev.id)
    lastAudio.set(c.track, c)
  }
  const horizon = Math.ceil(project.fps * 1.25)
  let previous = -1,
    change = 0,
    cursor = 0,
    visible = []
  let ahead = [],
    next = [],
    expires = 0
  function current(time) {
    if (time < previous) {
      cursor = change = expires = 0
      visible = []
    }
    previous = time
    if (time >= change) {
      const start = cursor
      visible = visible.filter((c) => c.at + c.len > time)
      while (cursor < queue.length && queue[cursor].at <= time) {
        const c = queue[cursor++]
        if (c.at + c.len > time) visible.push(c)
      }
      if (cursor !== start) {
        // Match project order for the compositor and caption inspector.
        visible.sort((a, b) => ranks.get(a) - ranks.get(b))
        expires = 0
      }
      change = queue[cursor]?.at ?? Infinity
      for (const c of visible) change = Math.min(change, c.at + c.len)
    }
    return visible
  }
  function upcoming(time) {
    current(time)
    if (time >= expires) {
      next = []
      ahead = []
      let i = cursor
      while (i < queue.length && queue[i].at <= time + horizon) {
        const c = queue[i++]
        if (c.still) {
          if (!project.muted[c.track] && !ahead.some((x) => x.track === c.track)) ahead.push(c)
        } else if (!c.gap && !overlay(c) && !previousAudio.has(c.id) && !next.some((x) => x.track === c.track)) {
          // Prime one decoder per lane. A score and ambience cut on the
          // same frame must not crowd the next voice take out of the queue.
          next.push(c)
        }
      }
      expires = i === queue.length ? Infinity : queue[i].at - horizon
    }
    return { next, ahead }
  }
  return { current, upcoming, duration, previousAudio }
}

// Query the live elements, including after a cut or mute change. Their
// local times start over at each edit, the composition clock does not.
export function audioPosition(project, visible, players) {
  for (const lane of ['A4', 'A2']) {
    if (project.muted[lane] || project.levels?.[lane] === 0 || (project.solo && project.solo !== lane)) continue
    const c = visible.find((clip) => clip.track === lane)
    if (!c || c.muted || c.gain === 0) continue
    const media = players.get(c.id)
    if (!media || media.paused || media.seeking || media.ended || media.readyState < 2) continue
    return c.at + (media.currentTime - c.src) * project.fps
  }
}

// Let the media clock pace the pictures. Browser animation timestamps can
// drift under load. Bound the correction and fall back to wall time if
// the audio device stalls, seeks or goes away. Export has its own clock.
export function previewClock(origin, fps, start) {
  let last = origin,
    previous = -Infinity,
    heard = start,
    probe
  return (now, audioFrame) => {
    let expected = origin + (Math.max(0, now - start) * fps) / 1000
    if (
      Number.isFinite(audioFrame) &&
      audioFrame >= origin &&
      Math.abs(audioFrame - expected) <= fps * 0.25
    ) {
      // A decoder can report tiny advances without playing a frame.
      // Do not rebase indefinitely on that stream. Keep the last good
      // wall clock until media catches up, even across a source change.
      if (!probe) probe = { frame: audioFrame, time: now }
      const elapsed = now - probe.time
      const moving = elapsed < 350 || audioFrame - probe.frame >= (elapsed * fps * 0.75) / 1000
      if (elapsed >= 350 && moving) probe = { frame: audioFrame, time: now }
      if (moving && audioFrame > previous) {
        previous = audioFrame
        heard = now
        start = now - ((audioFrame - origin) * 1000) / fps
      }
      if (moving && audioFrame === previous && now - heard < 110) expected = audioFrame
    } else if (!Number.isFinite(audioFrame)) probe = undefined
    last = Math.max(last, Math.floor(expected + 1e-7))
    return last
  }
}
