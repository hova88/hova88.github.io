import { inspect } from './inspection.js'
import { node, button } from './ui.js'
import { timecode } from './time.js'

// Review notes are fixed composition frames. Unlike chapter markers they
// never affect snapping, pacing, chapter boundaries or exported pictures.
export function reviewBounds(at, fps, total) {
  const pad = Math.round(2 * fps)
  return [Math.max(0, at - pad), Math.min(total, at + pad)]
}

export function reviewRows(project, total) {
  const cues = project.clips.filter((c) => c.track === 'CC').sort((a, b) => a.at - b.at)
  let i = 0
  return [...(project.reviewNotes || [])].sort((a, b) => a.at - b.at).map((note) => {
    while (i < cues.length && cues[i].at + cues[i].len <= note.at) i++
    const cue = cues[i]
    const outside = note.at >= total
    const subtitle = outside ? '超出当前片长' : cue && cue.at <= note.at ? cue.text : '此处无字幕'
    return { note, outside, subtitle, tc: timecode(note.at, project.fps) }
  })
}

export function reviewText(project, total) {
  const lines = [project.name || '未命名工程', '审片笔记 · ' + project.fps + ' fps', '']
  for (const { tc, note, subtitle } of reviewRows(project, total)) {
    lines.push(tc + '  ' + (note.done ? '已处理' : '待处理') + '  ' + note.text, '    ' + subtitle, '')
  }
  return lines.join('\n')
}

const $ = (id) => document.getElementById(id)
export function reviewPanel({ assets, project, frame, duration, dialog, checkpoint, seek, replay, stop, notify, downloadText }) {
  const control = $('reviewList')
  const flag = $('reviewFlag')
  let timer

  function sync() {
    const p = project()
    const total = duration()
    const notes = (p.reviewNotes || []).filter((note) => !note.done)
    $('reviewTools').hidden = !total && !p.reviewNotes?.length
    flag.disabled = !total
    $('reviewCount').textContent = notes.length
    control.title = '审片笔记 · ' + notes.length + ' 条待处理 (Shift B)'
    control.setAttribute('aria-label', control.title)
    const pins = $('reviewPins')
    pins.replaceChildren()
    for (const note of notes) {
      if (note.at >= total) continue
      const title = timecode(note.at, p.fps) + ' · ' + (note.text || '审片笔记')
      const pin = button('', title, () => seek(note.at))
      pin.style.left = (100 * note.at) / total + '%'
      pins.append(pin)
    }
  }
  function remember() {
    checkpoint()
    $('undo').disabled = false
    $('redo').disabled = true
  }
  function update(fn) {
    remember()
    fn()
    // Do not seek, replace the playback plan or rebuild the track tiles.
    sync()
  }
  function mark() {
    if (!duration()) return
    const p = project()
    const at = frame()
    const existing = p.reviewNotes?.find((n) => n.at === at)
    if (!existing && p.reviewNotes?.length >= 500) return notify('审片笔记已达 500 条，请先整理。')
    const duplicate = existing && !existing.done
    if (!duplicate) {
      update(() => {
        if (existing) existing.done = false
        else (p.reviewNotes ??= []).push({ at, text: '', done: false })
      })
    }
    const hint = $('reviewStatus')
    hint.textContent = (duplicate ? '已记过  ' : '已记录  ') + timecode(at, p.fps)
    clearTimeout(timer)
    timer = setTimeout(() => (hint.textContent = ''), 1300)
  }
  function open() {
    stop()
    const p = project()
    const total = duration()
    const at = frame()
    dialog('审片笔记', `
      <div id="reviewSheet">
        <div id="reviewActions">
          <button id="reviewHere" class="secondary">记下此处</button>
          <button id="reviewNow">回看前后 2 秒</button>
          <button id="checkVoice">口播精修</button>
          <button id="checkFilm">整片质检</button>
          <span class="grow"></span>
          <button id="reviewExport">导出笔记</button>
        </div>
        <small>剪辑时按 <kbd>B</kbd> 记点，<kbd>Shift B</kbd> 打开笔记，<kbd>Shift R</kbd> 回看切点。笔记固定在时间码上，随工程保存。</small>
        <div id="audit" hidden>
          <div class="auditBar"><button id="backNotes">返回笔记</button>
          <label>句间低声段少于 <select id="tight"><option>60</option><option selected>100</option><option>150</option></select> ms</label>
          <label>短句内停顿超过 <select id="inside"><option>180</option><option selected>320</option><option>500</option></select> ms</label>
          <select id="issueType" aria-label="按问题类型筛选"></select></div>
          <p id="auditInfo" role="status"></p>
          <div id="auditList"></div>
        </div>
        <div id="reviewRows"></div>
      </div>`)
    const rows = $('reviewRows')
    const go = (task) => {
      $('modal').close()
      task()
    }
    $('reviewNow').disabled = $('reviewHere').disabled = !total
    $('reviewNow').onclick = () => go(() => replay(at))
    $('reviewExport').onclick = () => downloadText((p.name || 'Clip') + ' · 审片笔记.txt', reviewText(p, total))
    let full = false
    const notesView = (focus) => {
      $('audit').hidden = true
      rows.hidden = false
      draw(focus)
    }
    $('backNotes').onclick = () => notesView()
    function scan() {
      rows.hidden = true
      $('audit').hidden = false
      const {issues,missing,total: count} = inspect(p, assets, full, +$('tight').value, +$('inside').value)
      const type = $('issueType')
      type.replaceChildren(new Option('全部 · '+issues.length,''))
      const groups = new Map()
      for (const issue of issues) groups.set(issue.label,(groups.get(issue.label)||0)+1)
      for (const [name,n] of groups) type.add(new Option(name+' · '+n,name))
      $('auditInfo').textContent = (full?'整片质检':'口播精修')+' · '+
        (count ? '已读 '+(count-missing)+'/'+count+' 段口播'+(missing?'，部分波形未就绪或精度不足，可稍后重扫':'') : '未找到 A4 口播')+
        '。按原始波形和时间线筛查，建议逐条回听。'
      function render() {
        const list = $('auditList')
        list.replaceChildren()
        const hits = issues.filter(i=>!type.value || type.value===i.label)
        if (!hits.length) list.append(node('p','','当前范围没有可列出的候选点。'))
        let limit=0
        function more() {
          for (const {at: t,label,detail,cue} of hits.slice(limit,limit+60)) {
            const tc=timecode(t,p.fps)
            const row=node('div','auditItem')
            const info=node('div')
            info.append(node('b','',label),node('small','',detail),node('div','',cue))
            const pin=button('记下','记下 '+tc,()=>{
              if (p.reviewNotes?.some(n=>n.at===t)) return render()
              if (p.reviewNotes?.length>=500) return notify('笔记已达上限')
              update(()=> (p.reviewNotes??=[]).push({at:t,done:false,text:label+' · '+detail}))
              $('reviewExport').disabled=false
              for (const el of list.querySelectorAll('[data-point="'+t+'"]')) {
                el.disabled=true
                el.textContent='已记'
              }
            })
            pin.dataset.point=t
            if (p.reviewNotes?.some(n=>n.at===t)) {pin.textContent='已记';pin.disabled=true}
            row.append(button(tc,'定位 '+tc,()=>go(()=>seek(t))),info,
              button('回听','回听 '+tc,()=>go(()=>replay(t))),pin)
            list.append(row)
          }
          limit+=60
          if(limit<hits.length) {
            const next=button('再看 60 条','显示更多',()=>{next.remove();more()})
            list.append(next)
          }
        }
        more()
        list.scrollTop=0
      }
      type.onchange=render
      render()
    }
    $('inside').onchange=scan
    $('tight').onchange=scan
    $('checkVoice').onclick=()=>{full=false;scan()}
    $('checkFilm').onclick=()=>{full=true;scan()}
    $('reviewHere').onclick = () => {
      mark()
      notesView(at)
    }
    function draw(focus) {
      const items = reviewRows(p, total)
      $('reviewExport').disabled = !items.length
      rows.replaceChildren()
      if (!items.length) rows.append(node('p', '', '还没有笔记。遇到连读、错字或切点太急，边看边记。'))
      let target
      for (const { note, outside, subtitle, tc } of items) {
        const row = node('div', 'reviewRow')
        const status = node('label', 'reviewDone')
        const done = node('input')
        done.type = 'checkbox'
        done.checked = note.done
        done.title = '已处理'
        done.setAttribute('aria-label', tc + ' 已处理')
        done.onchange = () => update(() => (note.done = done.checked))
        status.append(done, '已处理')
        const start = button(tc, '跳转到 ' + tc, () => go(() => seek(note.at)))
        const listen = button('回看', '回看 ' + tc + ' 前后各两秒', () => go(() => replay(note.at)))
        start.disabled = listen.disabled = outside
        const remove = button('删除', '删除 ' + tc + ' 笔记，可撤销', () => {
          update(() => {
            p.reviewNotes = p.reviewNotes.filter((item) => item !== note)
            if (!p.reviewNotes.length) delete p.reviewNotes
          })
          row.remove()
          if (!rows.children.length) draw()
        })
        const body = node('div')
        const cue = node('div', '', subtitle)
        cue.title = subtitle
        const field = node('input')
        field.type = 'text'
        field.maxLength = 160
        field.placeholder = '添加修改说明'
        field.setAttribute('aria-label', tc + ' 修改说明')
        field.value = note.text
        let typing = false
        field.oninput = () => {
          // Save even when Escape closes the dialog before a change event.
          if (!typing) remember()
          typing = true
          note.text = field.value.replace(/[\r\n\u2028\u2029]/g, ' ')
        }
        field.onblur = () => {
          typing = false
          sync()
        }
        field.onkeydown = (e) => {
          if (e.key === 'Enter' && !e.isComposing) field.blur()
        }
        if (note.at === focus) target = field
        body.append(cue, field)
        row.append(status, start, body, listen, remove)
        rows.append(row)
      }
      target?.focus()
    }
    draw()
  }
  flag.onclick = mark
  control.onclick = open
  return { sync, mark, open }
}
