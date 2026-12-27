import { readSidecar, cueIndex, clock, asSrt } from './subtitles.js'
import { timecode } from './time.js'
import { icon } from './icons.js'

const $ = (id) => document.getElementById(id)
export function downloadText(name, content, type = 'text/plain') {
  const link = document.createElement('a')
  link.href = URL.createObjectURL(new Blob([content], { type: type + ';charset=utf-8' }))
  link.download = name
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 20000)
}
export function transcript(api) {
  const pageSize = 100
  let scan,
    visible = [],
    start = 0,
    active,
    now = 0,
    video,
    sourceIndex = -1
  const track = () => video?.subtitles?.[video.subIndex || 0]
  const panel = () => !$('subPane').hidden
  const on = () => video?.useCaptions && track()
  const query = () => $('searchCues').value.trim().toLocaleLowerCase()
  function stopScan() {
    scan?.terminate()
    scan = null
    $('embedded').lastChild.textContent =
      video?.scanned === 'indexed' ? '补全缺失字幕 · 完整扫描' : '读取 MKV 内封字幕'
  }
  function current() {
    if (api.editing()) return active
    return track()?.cues[sourceIndex]
  }
  function updateActive(follow = true) {
    const cue = current()
    const index = api.editing() || query() ? visible.indexOf(cue) : cue ? sourceIndex : -1
    const row = index - start
    if (follow && index >= 0 && (row < 0 || row >= pageSize) && !query()) {
      start = Math.floor(index / pageSize) * pageSize
      drawRows()
      return
    }
    const old = $('cueList').querySelector('.now')
    const next = row < 0 ? null : $('cueList').children[row + (start > 0 ? 1 : 0)]
    if (old === next) return
    old?.classList.remove('now')
    if (next?.classList.contains('cue')) {
      next.classList.add('now')
      const list = $('cueList')
      const top = next.offsetTop
      if (
        !query() &&
        (top < list.scrollTop || top + next.offsetHeight > list.scrollTop + list.clientHeight)
      ) {
        list.scrollTop = Math.max(0, top - list.clientHeight * 0.35)
      }
    }
  }
  function tick(seconds, force = false) {
    now = seconds
    const t = track(),
      time = seconds - (t?.offset || 0) / 1000
    const n = t ? cueIndex(t.cues, time) : -1
    const index = t && t.cues[n]?.start <= time ? n : -1
    if (!force && sourceIndex === index) return
    sourceIndex = index
    const cue = t?.cues[index]
    $('sourceCC').hidden = !cue || !on()
    $('sourceCC').textContent = cue?.text || ''
    if (panel() && !api.editing()) updateActive()
  }
  function editTick(c) {
    if (active === c) return
    active = c
    if (panel() && api.editing()) updateActive()
  }
  function rows() {
    const editing = api.editing(),
      sub = track(),
      seq = api.project()
    const entries = editing
      ? seq.clips.filter((c) => c.track === 'CC').sort((a, b) => a.at - b.at)
      : sub?.cues || []
    const q = query()
    visible = q ? entries.filter((c) => c.text.toLocaleLowerCase().includes(q)) : entries
    $('cueCount').textContent = entries.length ? (q ? visible.length + ' / ' : '') + entries.length : ''
    $('searchBar').hidden = !entries.length
    $('cueFoot').hidden = !entries.length
    $('cueFoot').textContent = editing ? '勾选多条 · Shift 连选 · R 试听' : '点击台词定位 · 右侧图标选取整句'
    $('allCC').disabled = !visible.length
    $('allCC').textContent = q ? '全选结果' : '全选'
    $('allCC').title = '选中' + (q ? '搜索结果中的 ' : '全部 ') + visible.length + ' 条字幕'
    $('allCC').onclick = () => api.chooseMany(visible.map((c) => c.id))
    $('shiftCC').disabled = !entries.length
    $('saveSub').disabled = !entries.length
    const index = q ? -1 : visible.indexOf(current())
    if (index >= 0) start = Math.floor(index / pageSize) * pageSize
    if (start >= visible.length) start = 0
    drawRows()
  }
  function drawRows() {
    const list = $('cueList'),
      editing = api.editing(),
      sub = track(),
      seq = api.project(),
      q = query()
    list.replaceChildren()
    if (!visible.length) {
      const note = document.createElement('div')
      note.className = 'emptyCue'
      icon(note, q ? 'search' : 'cc')
      const h = document.createElement('b')
      h.textContent = q ? '未找到相关台词' : editing ? '开始制作字幕' : '按台词选片'
      const p = document.createElement('p')
      p.textContent = q
        ? '换个关键词试试'
        : editing
          ? '按 C 在播放头添加字幕，或导入字幕文件。'
          : '拖入 SRT、VTT、ASS 文件，或选择带有文本字幕的 MKV 影片。'
      note.append(h, p)
      list.append(note)
      return
    }
    function changePage(delta) {
      const page = document.createElement('button')
      page.textContent =
        delta < 0
          ? '上一页 · ' + (start - pageSize + 1) + ' – ' + start
          : '下一页 · ' + (start + pageSize + 1) + ' – ' + Math.min(visible.length, start + pageSize * 2)
      page.className = 'moreCues'
      page.onclick = () => {
        start += delta
        drawRows()
        list.scrollTop = 0
      }
      list.append(page)
    }
    if (start > 0) changePage(-pageSize)
    for (const cue of visible.slice(start, start + pageSize)) {
      const row = document.createElement('div')
      row.className = 'cue'
      const jump = document.createElement('button')
      const time = document.createElement('time')
      const a = editing ? cue.at / seq.fps : cue.start + sub.offset / 1000,
        b = editing ? (cue.at + cue.len) / seq.fps : cue.end + sub.offset / 1000
      time.textContent = editing ? timecode(cue.at, seq.fps) : clock(a).slice(0, -1)
      const label = document.createElement('span')
      label.textContent = cue.text || '（空字幕）'
      jump.title =
        (editing
          ? timecode(cue.at, seq.fps) + ' – ' + timecode(cue.at + cue.len, seq.fps)
          : clock(a) + ' – ' + clock(b)) +
        '\n' +
        cue.text
      jump.append(time, label)
      const choose = (e) =>
        api.selectCue(
          cue.id,
          e,
          visible.map((c) => c.id)
        )
      jump.onclick = (e) => (editing ? choose(e) : api.sourceRange(a))
      row.append(jump)
      if (!editing) {
        const cut = document.createElement('button')
        cut.title = '将这一句设为选段'
        cut.setAttribute('aria-label', cut.title)
        icon(cut, 'range')
        cut.onclick = () => api.sourceRange(a, b)
        row.append(cut)
      } else {
        row.dataset.id = cue.id
        row.style.setProperty('--text-color', cue.color)
        const pick = document.createElement('input')
        pick.type = 'checkbox'
        pick.checked = api.picked(cue.id)
        pick.setAttribute('aria-label', '选择字幕 ' + cue.text.slice(0, 40))
        pick.onclick = choose
        row.classList.toggle('picked', pick.checked)
        row.append(pick)
      }
      list.append(row)
    }
    if (visible.length > start + pageSize) changePage(pageSize)
    updateActive(false)
  }
  function sync() {
    const edit = api.editing(),
      t = track(),
      has = !!t
    $('showSub').setAttribute('aria-pressed', !!on())
    $('showSub').title = has ? '原片字幕 · ' + t.name : '导入字幕或查找台词'
    $('export').lastChild.textContent = on() ? '仅导出原选段 · 无字幕' : '单独导出选段'
    $('subTitle').textContent = edit ? '合成字幕' : '原片字幕'
    $('sourceSubControls').hidden = edit
    $('editSubControls').hidden = !edit
    $('embedded').hidden = !video || !/\.(mkv|webm)$/i.test(video.name) || video.scanned === true
    if (!scan)
      $('embedded').lastChild.textContent =
        video?.scanned === 'indexed' ? '补全缺失字幕 · 完整扫描' : '读取 MKV 内封字幕'
    $('subTiming').hidden = $('subTracks').hidden = !has
    $('subTracks').replaceChildren(...(video?.subtitles || []).map((tr, i) => new Option(tr.name, i)))
    if (t) {
      $('subTracks').value = video.subIndex || 0
      $('offsetMs').value = t.offset
      $('includeCC').checked = !!on()
    }
    tick(now, true)
    if (panel()) rows()
  }
  function resetSearch() {
    start = 0
    $('searchCues').value = ''
    $('cueList').scrollTop = 0
  }
  function stage(item, tracks) {
    if (!tracks.length || !item) return
    item.subtitles ??= []
    item.subIndex = item.subtitles.length
    item.subtitles.push(...tracks)
    item.useCaptions = true
    if (item === video) {
      resetSearch()
      sync()
    }
  }
  async function load(item) {
    if (video !== item) {
      stopScan()
      resetSearch()
    }
    video = item
    now = 0
    sync()
    if (!item?.sidecars?.length) return
    const files = item.sidecars.splice(0)
    const tracks = []
    for (const f of files) {
      try {
        tracks.push(await readSidecar(f))
      } catch (e) {
        api.toast(e.message)
      }
    }
    stage(item, tracks)
    if (item === video && tracks.length)
      api.toast('已匹配 ' + tracks.length + ' 条字幕轨，可在「字幕」中搜索台词。')
  }
  async function addFiles(files) {
    const item = video,
      edit = api.editing(),
      tracks = []
    for (const f of files) {
      try {
        tracks.push(await readSidecar(f))
      } catch (e) {
        api.toast(e.message)
      }
      if (edit) break
    }
    if (!tracks.length) return
    if (edit) {
      api.importCues(tracks[0])
      return
    }
    if (!item) return api.toast('请先打开原片，再导入字幕。')
    stage(item, tracks)
    api.openPane('sub')
  }
  $('subTracks').onchange = (e) => {
    video.subIndex = +e.target.value
    resetSearch()
    sync()
  }
  $('offsetMs').onchange = (e) => {
    const t = track()
    if (!t) return
    t.offset = Math.max(-600000, Math.min(600000, Math.round(+e.target.value || 0)))
    sync()
  }
  $('includeCC').onchange = (e) => {
    if (video) video.useCaptions = e.target.checked
    sync()
  }
  $('searchCues').oninput = () => {
    start = 0
    $('cueList').scrollTop = 0
    rows()
  }
  $('searchCues').onkeydown = (e) => {
    if (e.isComposing || e.key !== 'Enter') return
    e.preventDefault()
    const actions = $('cueList').querySelectorAll('.cue:first-of-type button')
    actions[e.shiftKey && actions.length > 1 ? 1 : 0]?.click()
  }
  $('readSub').onclick = () => $('subFile').click()
  $('subFile').onchange = (e) => {
    if (e.target.files[0]) addFiles([...e.target.files])
    e.target.value = ''
  }
  $('showSub').onclick = () => api.openPane('sub')
  $('saveSub').onclick = () => {
    const p = api.project()
    if (api.editing())
      downloadText(
        'Clip-Studio.srt',
        asSrt(
          p.clips.filter((c) => c.track === 'CC'),
          p.fps
        ),
        'application/x-subrip'
      )
    else {
      const sub = track()
      if (!sub) return
      const cues = sub.cues
        .map((c) => ({
          at: Math.round(c.start * 1000) + sub.offset,
          len: Math.round((c.end - c.start) * 1000),
          text: c.text
        }))
        .filter((c) => c.at + c.len > 0)
      downloadText(video.name.replace(/\.[^.]+$/, '') + '.srt', asSrt(cues, 1000), 'application/x-subrip')
    }
  }
  $('embedded').onclick = () => {
    if (scan) {
      stopScan()
      return
    }
    const item = video
    if (!item) return
    scan = new Worker('./mkv-text.js', { type: 'module' })
    scan.onmessage = ({ data }) => {
      if (data.pct !== undefined) {
        $('embedded').lastChild.textContent = '取消读取 · ' + data.pct + '%'
        return
      }
      stopScan()
      if (data.error) return api.toast(data.error)
      item.scanned = data.tracks[0].indexed ? 'indexed' : true
      if (item.subtitles) item.subtitles = item.subtitles.filter((t) => !t.embedded)
      stage(item, data.tracks)
      api.toast('已读取 ' + data.tracks.length + ' 条文本字幕轨')
    }
    scan.onerror = () => {
      stopScan()
      api.toast('浏览器无法读取内封字幕，请导入外挂字幕。')
    }
    scan.postMessage({ file: item.file, full: item.scanned === 'indexed' })
  }
  return {
    tick,
    editTick,
    load,
    sync,
    addFiles,
    on,
    resetSearch,
    rows,
    editText(c) {
      const label = $('cueList').querySelector('[data-id="' + c.id + '"] span')
      if (label) label.textContent = c.text || '（空字幕）'
    }
  }
}
