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
        } else if (next.length < 2 && !c.gap && !overlay(c)) next.push(c)
      }
      expires = i === queue.length ? Infinity : queue[i].at - horizon
    }
    return { next, ahead }
  }
  return { current, upcoming, duration }
}

// When a continuous voice take or score covers the rest of the sequence,
// let the media clock pace the pictures. Browser animation timestamps can
// drift under load. Bound the correction and fall back to wall time if
// the audio device stalls, seeks or goes away. Export has its own clock.
export function previewClock(origin, fps, start) {
  let last = origin,
    previous = -Infinity,
    heard = start
  return (now, audioFrame) => {
    let expected = origin + (Math.max(0, now - start) * fps) / 1000
    if (
      Number.isFinite(audioFrame) &&
      audioFrame >= origin &&
      Math.abs(audioFrame - expected) <= fps * 0.25
    ) {
      if (audioFrame > previous) {
        previous = audioFrame
        heard = now
        start = now - ((audioFrame - origin) * 1000) / fps
      }
      if (audioFrame === previous && now - heard < 110) expected = audioFrame
    }
    last = Math.max(last, Math.floor(expected + 1e-7))
    return last
  }
}
