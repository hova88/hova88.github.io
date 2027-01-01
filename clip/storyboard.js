import { node, button } from './ui.js'
import { turnedCrop } from './volume.js'
import { timecode } from './time.js'
import { split, divideCaptions } from './model.js?v=2.7.2-review'

// Preserve the outside edges. Subtitle starts are preferred only if all
// remaining shots still have room for at least half a second.
export function shotStarts(c, n, fps, cues, snap) {
  const min = Math.ceil(fps/2)
  if (!n || n>12 || (n>1 && c.len<n*min)) return []
  const starts=[c.at]
  for(let i=1;i<n;i++){
    const lo=starts[i-1]+min, hi=c.at+c.len-(n-i)*min
    const target=Math.round(c.at+c.len*i/n)
    let t=Math.max(lo,Math.min(hi,target)), best=Infinity
    if(snap) for(const cue of cues) {
      const d=Math.abs(cue.at-target)
      if (cue.at>=lo && cue.at<=hi && d<best) {t=cue.at;best=d}
    }
    starts.push(t)
  }
  return starts
}
export function cutBoard(p,c,starts,rects,next,fit) {
  let shot=c
  for (let i=0;i<starts.length;i++) {
    if(i) {
      const right=split(p,shot,starts[i],next())
      divideCaptions(p,shot,right,next)
      shot=right
    }
    shot.crop=rects[i]
    fit(shot)
  }
}
export function storyboard({ c, canvas, turn, board, ratio, read, select }) {
  const area=document.getElementById('story')
  area.hidden=false
  area.innerHTML='<summary>漫画分镜工作台</summary><div class="storyBar"><button id="storyScan">自动分格</button><select id="direction" aria-label="阅读顺序"><option value="rtl">右 → 左</option><option value="ltr">左 → 右</option></select><button id="storyAdd">加入选区</button></div><div id="storyList"></div><label><input type="checkbox" id="storySnap" checked> 优先在字幕开始时切镜</label><p id="storyHint" role="status"></p><button id="storyApply" class="primary" disabled>按顺序切镜</button>'
  const $ = id=>area.querySelector('#'+id)
  const {fps,cues,apply}=board
  const hint=$('storyHint'), list=$('storyList'), commit=$('storyApply')
  let rects=[], starts=[]
  const scan=$('storyScan')
  function draw() {
    list.replaceChildren()
    starts=shotStarts(c,rects.length,fps,cues,$('storySnap').checked)
    commit.disabled=!starts.length
    scan.disabled=!!rects.length
    $('storyAdd').disabled=rects.length>=12
    hint.textContent=!rects.length?'可自动分格，或先在左侧框选。缩略图橙带为字幕参考区。':
      !starts.length?'时长不足，每镜至少半秒。请减少画格。':
      rects.length+' 镜 · 保持总时长，静态整格，橙带为字幕参考区。可撤销。'
    for(const [i,r] of rects.entries()) {
      const row=node('div','storyRow')
      const thumb=node('canvas')
      thumb.width=120
      thumb.height=Math.round(120/ratio)
      const w=r[2]*canvas.width, h=r[3]*canvas.height
      const k=Math.min(120/w,thumb.height/h)
      thumb.getContext('2d').drawImage(canvas,r[0]*canvas.width,r[1]*canvas.height,w,h,(120-w*k)/2,(thumb.height-h*k)/2,w*k,h*k)
      const ctx=thumb.getContext("2d")
      ctx.fillStyle="rgba(255,184,74,.4)"
      ctx.fillRect(12,thumb.height*.83,96,thumb.height*.10)
      const pick=button('','查看第 '+(i+1)+' 格',()=>select([...r]))
      pick.append(thumb)
      const t=starts[i]
      const text=node('div')
      text.append(node('b','', (i+1)+' · '+(t===undefined?'—':timecode(t,fps))),
        node('small','',cues.find(q=>q.at<=t && t<q.at+q.len)?.text||'无对应字幕'))
      const up=button('↑','前移一格',()=>{rects.splice(i-1,0,...rects.splice(i,1));draw()})
      up.disabled=!i
      row.append(pick,text,up,button('换','用当前选区替换',()=>{rects[i]=read();draw()}),
        button('×','移除这格',()=>{rects.splice(i,1);draw()}))
      list.append(row)
    }
  }
  $('storyAdd').onclick=()=>{rects.push(read());draw()}
  $('storySnap').onchange=draw
  commit.onclick=()=>{
    if(!starts.length) return
    const err=apply(starts,rects.map(r=>turnedCrop(r,-turn)))
    if(err) hint.textContent=err
    else document.getElementById('modal').close()
  }
  scan.onclick=async()=>{
    scan.disabled=true
    $('storyAdd').disabled=true
    hint.textContent='正在查找画格…'
    let job
    const fail=()=>{job?.terminate();draw();hint.textContent='识别失败，请手动框选。'}
    try {
      const bitmap=await createImageBitmap(canvas)
      const modal=document.getElementById('modal')
      if (!area.isConnected || !modal.open) return bitmap.close()
      job=new Worker(new URL('./panel-worker.js',import.meta.url),{type:'module'})
      modal.addEventListener('close',()=>job.terminate(),{once:true})
      job.onerror=fail
      job.onmessage=({data})=>{
        job.terminate()
        rects=data.length<=12?data:[]
        draw()
        if(!rects.length) hint.textContent=data.length?'超过 12 格，请手动选择。':'未找到清晰分隔，请手动选择。'
      }
      job.postMessage({image:bitmap,options:{rtl:$('direction').value==='rtl'}},[bitmap])
    } catch {fail()}
  }
  draw()
}
