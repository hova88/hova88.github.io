import { parsePosition } from './time.js'

const columns = '全卷编号\t全卷时间\t节\t节内编号\t节内时间\t镜号\t帧数\t节名\t口播稿'
const tidy = (s) =>
  s
    .normalize('NFC')
    .trim()
    .replace(/[，、。；：]$/u, '')
const positive = /^[1-9]\d{0,6}$/
const clock = /^\d{2,3}:\d\d:\d\d,\d{3}$/

// An imported list can only select existing captions. Never take replacement
// boundaries from a text file. On chapter timelines compare the local clocks.
export function readRetakes(source, p, cues) {
  return matchList(source, p, cues, new Map())
}

function matchList(source, p, cues, revisions) {
  const invalid = () => {
    throw Error('请选择对稿台保存的完整补录清单 TXT。')
  }
  const mismatch = () => {
    throw Error('清单与字幕或章节不符，请检查工程、试读速度和时间点。')
  }
  if (source.length > 1e6) invalid()
  const [title, summary, header, ...lines] = source
    .replace(/^\uFEFF/, '')
    .trimEnd()
    .split(/\r\n?|\n/)
  const meta = /^试读 [\d.]+×\t([\d.]+) fps\t全卷 (\d+) 句\t补录 (\d+) 句$/.exec(summary)
  if (!title.endsWith('补录清单') || !meta || header !== columns || !lines.length || lines.length !== +meta[3])
    invalid()
  const whole = +meta[2] === cues.length
  if (+meta[1] !== p.fps || +meta[2] < cues.length || +meta[2] > 6000 || lines.length > +meta[2]) mismatch()
  const marks = [...(p.markers || [])].sort((a, b) => a.at - b.at)
  if (marks[0]?.at !== 0 || (!whole && marks.length !== 1)) mismatch()
  const first = new Map()
  let k = 0
  for (let i = 0; i < cues.length; i++) {
    while (k + 1 < marks.length && marks[k + 1].at <= cues[i].at) k++
    if (!first.has(k)) first.set(k, i)
  }
  const result = []
  let last = 0,
    localPart
  for (const line of lines) {
    const fields = line.split('\t')
    const [global, at, part, id, start, shot, length, name, text] = fields
    if (
      fields.length !== 9 ||
      !/^@[1-9]\d{0,3}$/.test(global) ||
      !/^@[1-9]\d{0,3}$/.test(id) ||
      !clock.test(at) ||
      !clock.test(start) ||
      !/^\d{1,4}$/.test(part) ||
      !+part ||
      !/^#\d{1,5}$/.test(shot) ||
      !positive.test(length) ||
      !name.trim() ||
      !text.trim()
    )
      invalid()
    const n = +global.slice(1),
      m = +id.slice(1)
    if (n <= last || n > +meta[2] || m > n) invalid()
    last = n
    if (!whole && name !== marks[0].name) continue
    if (!whole) {
      if (localPart && localPart !== +part) mismatch()
      localPart = +part
    }
    const j = whole ? +part - 1 : 0,
      marker = marks[j],
      index = (whole ? n : m) - 1,
      cue = cues[index]
    if (
      !cue ||
      marker?.name !== name ||
      first.get(j) + m - 1 !== index ||
      cue.at >= (marks[j + 1]?.at ?? Infinity) ||
      parsePosition(start, p.fps) !== cue.at - marker.at ||
      (whole && parsePosition(at, p.fps) !== cue.at) ||
      +length !== cue.len ||
      tidy(revisions.get(index) ?? text) !== tidy(cue.text) ||
      (result.length && result.at(-1) >= index)
    )
      mismatch()
    result.push(index)
  }
  if (!result.length) throw Error('这份清单中没有匹配当前章节的补录点。')
  return { ids: result, skipped: lines.length - result.length }
}

// This list is just a navigation aid, scoped to this open sequence. Recheck
// every time the recording panel reopens, e.g. after the editor changed CC.
const lists = new WeakMap()
export function retakeControls({ p, cues, choose, status, current, ready }) {
  const $ = (id) => document.getElementById(id)
  const input = $('pickListFile'),
    open = $('loadPickList'),
    strip = $('retakeStrip'),
    select = $('retakeChoice'),
    next = $('nextRetake')
  let list
  function render() {
    open.textContent = list ? '换清单' : '读入清单'
    strip.hidden = !list || !ready()
    if (!list) return
    const { ids, done } = list
    select.replaceChildren(
      new Option('补录清单 · ' + ids.length + ' 句', ''),
      ...ids.map((i, pos) => {
        const label = (done.has(i) ? '✓ ' : '') + (pos + 1) + '/' + ids.length + '　@' + (i + 1) + '　'
        return new Option(label + cues[i].text.slice(0, 80), String(i))
      })
    )
    select.options[0].disabled = true
    sync()
  }
  function sync() {
    strip.hidden = !list || !ready()
    if (strip.hidden) return
    const { first, last } = current()
    select.value = first === last && list.ids.includes(first) ? String(first) : ''
    next.disabled = list.ids.length === 1 && select.value !== ''
  }
  function read(source, done = new Set(), revisions = new Map()) {
    const { ids, skipped } = matchList(source, p, cues, revisions)
    list = { source, ids, done, revisions }
    lists.set(p, list)
    render()
    return skipped
  }
  if (lists.has(p)) {
    const previous = lists.get(p)
    try {
      read(previous.source, previous.done, previous.revisions)
    } catch {
      lists.delete(p)
    }
  }
  open.onclick = () => input.click()
  input.onchange = async () => {
    const file = input.files[0]
    input.value = ''
    if (!file || !ready()) return
    if (file.size > 1e6) return status('清单不得超过 1 MB。', true)
    open.disabled = true
    try {
      const source = await file.text()
      if (!input.isConnected || !ready()) return
      const skipped = read(source)
      const i = list.ids[0]
      choose(i, i)
      status(
        '匹配 ' +
          list.ids.length +
          ' 句。' +
          (skipped ? '已略过其他章节的 ' + skipped + ' 句。' : '') +
          '每次选中一句，核对后再录。清单仅在当前工程中临时使用。'
      )
    } catch (e) {
      if (input.isConnected && ready()) status(e.message, true)
    } finally {
      open.disabled = false
    }
  }
  select.onchange = () => {
    if (ready() && select.value) choose(+select.value, +select.value)
  }
  next.onclick = () => {
    if (!list || !ready()) return
    const pos = list.ids.indexOf(current().first)
    const index = list.ids[(pos + 1) % list.ids.length]
    choose(index, index)
  }
  $('clearRetakes').onclick = () => {
    list = undefined
    lists.delete(p)
    render()
    status('已关闭清单。当前选择和时间线保留。')
  }
  return {
    sync,
    revised(i) {
      if (!list?.ids.includes(i)) return
      // This local edit cannot change the list's cue IDs or timing. Keep
      // the current queue usable but don't mark a rewritten take as done.
      list.revisions.set(i, cues[i].text)
      list.done.delete(i)
      render()
    },
    placed() {
      const range = current()
      if (!list || !range) return
      for (const i of list.ids) if (i >= range.first && i <= range.last) list.done.add(i)
    }
  }
}
