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
export function reviewPanel({ project, frame, duration, dialog, checkpoint, seek, replay, stop, notify, downloadText }) {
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
          <span class="grow"></span>
          <button id="reviewExport">导出笔记</button>
        </div>
        <small>剪辑时按 <kbd>B</kbd> 记点，<kbd>Shift B</kbd> 打开笔记，<kbd>Shift R</kbd> 回看切点。笔记固定在时间码上，随工程保存。</small>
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
    $('reviewHere').onclick = () => {
      mark()
      draw(at)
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
