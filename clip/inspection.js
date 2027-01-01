// Peak-only inspection. Never treat unloaded columns as recorded silence.
export function inspect(p, assets, full = false, tight = 100, inside = 320) {
  const fps = p.fps
  const lane = key => p.clips.filter(c => c.track === key).sort((a,b) => a.at-b.at)
  const cues = lane('CC')
  const takes = lane('A4')
  const issues = []
  let missing = 0
  function add(at, label, detail, cue) {
    issues.push({ at, label, detail, cue: cue?.text || '' })
  }
  let cursor = 0
  for (const [index,c] of takes.entries()) {
    const a = assets[c.asset]
    const peaks = a?.peaks
    const span = a?.peakSpan || a?.durationForCache || a?.duration
    const rate = peaks?.length / span
    const start = (c.src || 0) - (a?.start || 0)
    const seconds = c.len / fps
    if (!(rate >= 20) || !Number.isFinite(rate) || start < -0.001 || start + seconds > span + .05) {
      missing++
      continue
    }
    const lo = Math.max(0, Math.round(start * rate))
    const hi = Math.min(peaks.length, Math.round((start + seconds) * rate))
    let peak = 0
    for (let i=lo; i<hi; i++) peak = Math.max(peak, peaks[i])
    const floor = peak * .045
    const pos = frame => Math.round((start + (frame-c.at)/fps)*rate)
    const frame = i => Math.min(c.at+c.len-1, c.at + Math.round((i-lo)*fps/rate))
    const loud = i => i>=lo && i<hi && peaks[i] > floor
    const max = (left,right) => {
      let v = 0
      for (let i=Math.max(lo,left); i<Math.min(hi,right); i++) v=Math.max(v,peaks[i])
      return v
    }
    // Compare typical voiced peaks, excluding pauses and isolated plosives.
    const typical = (from,to) => {
      const voiced=[]
      for(let i=Math.max(lo,from);i<Math.min(hi,to);i++) if (loud(i)) voiced.push(peaks[i])
      if (voiced.length < rate*.15) return 0
      voiced.sort((a,b)=>a-b)
      return voiced[Math.floor(voiced.length*.75)]
    }
    const prev = takes[index-1], next = takes[index+1]
    const connects = (x,y) => x && y && x.asset===y.asset && x.at+x.len===y.at &&
      Math.abs((x.src||0)+x.len/fps-(y.src||0))<1e-6
    if (!connects(prev,c) && !c.fadeIn && peaks[lo] > peak*.35 && c.at)
      add(c.at,'切入偏响','开头仍有较强信号，听一下首字')
    if (!connects(c,next) && !c.fadeOut && peaks[hi-1] > peak*.35)
      add(c.at+c.len-1,'检查尾音','末端仍有较强信号，听一下收尾')
    while (cursor<cues.length && cues[cursor].at < c.at) cursor++
    for (;cursor<cues.length && cues[cursor].at<c.at+c.len;cursor++) {
      const cue = cues[cursor], last = cues[cursor-1]
      const x = pos(cue.at), y = pos(cue.at+cue.len)
      if (y<=hi && cue.len>=fps*.7) {
        let first=x
        while (first<y && !loud(first)) first++
        if (full && first===y) add(cue.at,'字幕下无明显口播','检查字幕位置或有意留白',cue)
        else if (full && (first-x)/rate>.65) add(cue.at,'字幕可能偏早','约 '+((first-x)/rate).toFixed(1)+' 秒后才有声音',cue)
        if (first<y) {
          let quiet=0, longest=0, end=0
          for(let i=first;i<y;i++) {
            if (!loud(i)) quiet++
            else {
              if (quiet>longest) { longest=quiet; end=i }
              quiet=0
            }
          }
          const short = cue.text.trim().length<=11 && !/[，、：,；…]/.test(cue.text)
          if (longest/rate>(short ? inside/1000 : .65)) add(frame(end-Math.round(longest/2)),'句中停顿',(longest/rate).toFixed(1)+' 秒低声段',cue)
        }
      }
      if (!last || last.at<c.at || !/[。！？!?…][”」』’）"]*$/u.test(last.text.trim())) continue
      // Look for the longest quiet run near a sentence boundary, allowing subtitle jitter.
      const w = Math.ceil(rate*.16)
      if (x-w<lo || x+w>hi) continue
      let gap=0, longest=0
      for (let i=x-w;i<x+w;i++) {
        gap = loud(i) ? 0 : gap+1
        longest = Math.max(gap,longest)
      }
      const left = max(x-2*w,x), right = max(x,x+2*w)
      if (Math.min(left,right)>floor && longest/rate*1000<tight)
        add(cue.at,'句间偏紧','附近最长低声段 '+Math.round(longest/rate*1000)+' ms',cue)
      if (full) {
        const before=typical(Math.max(pos(last.at),x-Math.round(rate)),x)
        const after=typical(x,Math.min(y,x+Math.round(rate)))
        if (before && after && Math.abs(20*Math.log10(before/after))>12)
          add(cue.at,'音量变化','前后有声部分强度相差超过 12 dB',cue)
      }
    }
  }
  if (full) {
    for (const c of lane('V1')) {
      if (c.gap) add(c.at,'画面空段','检查是否需要留黑或补画面')
      else if (c.still && !c.motion?.length && c.len>=fps*8)
        add(c.at,'长静帧','画面持续 '+(c.len/fps).toFixed(1)+' 秒')
    }
    let k=0
    for(const c of cues) {
      while(k<takes.length && takes[k].at+takes[k].len<=c.at) k++
      if (takes.length && (!takes[k] || takes[k].at>=c.at+c.len))
        add(c.at,'字幕无口播轨覆盖','确认是否为画内字',c)
    }
  }
  return { issues: issues.sort((a,b)=>a.at-b.at), missing, total:takes.length }
}
