import { node } from './ui.js'
import { timecode } from './time.js'
import { parseProject } from './project.js?v=2.7.2-review'
import { isZip } from './kit.js?v=2.7.2-review'
import { expand } from './kit-ui.js?v=2.7.2-review'
import { loadTake } from './recording.js'
import { planVoiceMerge, verifyVoiceFile } from './voice-merge.js?v=2.7.2'

const $ = (id) => document.getElementById(id)
export function voiceMergeDialog({ p, existing, dialog, apply }) {
  dialog('从其他工程合并口播', $('voiceMergePanel').innerHTML)
  const root = $('voiceMerge'),
    modal = $('modal'),
    status = $('mergeNote'),
    rows = $('mergeRows'),
    commit = $('mergeCommit')
  const input = $('mergeInput'),
    folder = $('mergeFolder'),
    wav = $('mergeWav'),
    find = $('mergeMissing')
  const files = $('mergeFiles'),
    directory = $('mergeDirectory')
  const task = new AbortController(),
    signal = task.signal
  const alive = () => root.isConnected && modal.open && !signal.aborted
  modal.addEventListener('close', () => task.abort(), { once: true })
  const supplied = new Map()
  let plan,
    ready,
    busy = false
  function report(text, error = false) {
    status.textContent = text
    status.classList.toggle('error', error)
  }
  function lock(on) {
    busy = on
    files.disabled = directory.disabled = find.disabled = on
    commit.disabled = on || !ready
  }
  async function parse(list) {
    const sources = []
    let total = 0
    async function collect(group) {
      for (const f of group) {
        signal.throwIfAborted()
        if (/\.wav$/i.test(f.name)) {
          if (supplied.has(f.name)) throw Error('选择了多份同名录音，请只提供一份 ' + f.name + '。')
          supplied.set(f.name, f)
        } else if (/\.json$/i.test(f.name)) {
          total += f.size
          if (f.size > 12e6 || total > 64e6 || sources.length >= 500)
            throw Error('工程数据过多，请分批选择。')
          const text = await f.text()
          try {
            sources.push(parseProject(text))
          } catch {
            throw Error('无法读取 ' + f.name + '，请选择用 Studio 保存的工程。')
          }
        }
      }
    }
    await collect(list.filter((f) => !isZip(f)))
    for (const z of list.filter(isZip)) {
      report('正在读取 ' + z.name + '…')
      // Never load or decode a chapter's movie, book or music here.
      await collect(await expand([z], (percent) => report(z.name + ' · ' + percent + '%'), signal, true))
    }
    if (!sources.length) throw Error('请选录完后保存的工程文件。单独的 WAV 没有章节与补录时间。')
    return planVoiceMerge(p, sources)
  }
  function preview() {
    const items = plan.rows.map((r) => {
      const line = node('div', 'mergeLine'),
        tag = node('span', 'mono', timecode(r.first, p.fps))
      line.append(tag, node('b', '', r.name), node('span', '', r.count + ' 段'))
      tag.title = '第一段录音入点'
      line.title = r.label
      line.append(
        node(
          'small',
          '',
          '至 ' + timecode(r.last, p.fps) + ' · ' + r.label + (r.muted ? ' · ' + r.muted + ' 段静音' : '')
        )
      )
      return line
    })
    rows.replaceChildren(node('small', 'mergeKey', '录音入点　　目标章节与来源工程'), ...items)
    rows.hidden = false
  }
  async function link() {
    const takes = new Map(),
      missing = []
    const used = new Map(existing.map((file) => [file.name, file]))
    for (const [name, ref] of plan.refs) {
      signal.throwIfAborted()
      const available = used.get(name)
      if (available && available.size !== ref.size)
        throw Error('当前工程已有同名但大小不同的录音 ' + name + '。')
      const offered = supplied.get(name)
      if (available && offered && offered.size !== available.size)
        throw Error('本机与所选文件同名但大小不一致，请检查 ' + name + '。')
      const file = available || offered || (await loadTake(ref))
      if (!file) {
        missing.push(name)
        continue
      }
      const seconds = await verifyVoiceFile(file, ref)
      takes.set(name, { file, seconds })
    }
    if (!alive()) return
    if (missing.length) {
      find.hidden = false
      return report(
        '还缺 ' +
          missing.length +
          ' 个 WAV，请补选原录音。' +
          missing.slice(0, 3).join('、') +
          (missing.length > 3 ? ' 等' : ''),
        true
      )
    }
    ready = { entries: plan.entries, takes }
    const muted = p.muted.A4 || p.levels?.A4 === 0 || (p.solo && p.solo !== 'A4')
    report(
      '已匹配 ' +
        plan.rows.length +
        ' 个工程 · ' +
        takes.size +
        ' 份 WAV。' +
        (plan.empty ? '已跳过 ' + plan.empty + ' 个没有 A4 口播的工程。' : '') +
        '保留录音剪点、增益和淡入淡出。' +
        (muted ? '当前 A4 不发声，请检查混音。' : '')
    )
    commit.textContent = '加入 A4 · ' + plan.entries.length + ' 段'
  }
  async function inspect(source, append = false) {
    if (busy || !source.files.length || !alive()) return
    const chosen = [...source.files]
    source.value = ''
    ready = null
    find.hidden = true
    commit.textContent = '加入 A4'
    lock(true)
    try {
      if (append && plan) {
        const updates = new Map()
        for (const f of chosen) {
          if (updates.has(f.name)) throw Error('请只保留一份同名录音。')
          updates.set(f.name, f)
        }
        for (const [name, file] of updates) supplied.set(name, file)
      } else {
        rows.hidden = true
        rows.replaceChildren()
        plan = null
        supplied.clear()
        report('正在核对字幕与章节…')
        const list = source === folder ? chosen.filter((f) => /\.clip\.json$|\.wav$/i.test(f.name)) : chosen
        plan = await parse(list)
        if (!alive()) return
        preview()
      }
      await link()
    } catch (e) {
      if (alive()) {
        find.hidden = !plan
        report(e.message, true)
      }
    } finally {
      if (alive()) lock(false)
    }
  }
  files.onclick = () => input.click()
  directory.hidden = !('webkitdirectory' in folder)
  directory.onclick = () => folder.click()
  find.onclick = () => wav.click()
  input.onchange = () => inspect(input)
  folder.onchange = () => inspect(folder)
  wav.onchange = () => inspect(wav, true)
  $('mergeCancel').onclick = () => modal.close()
  commit.onclick = () => {
    if (!alive() || busy || !ready) return
    try {
      apply(ready)
      modal.close()
    } catch (e) {
      report(e.message, true)
    }
  }
}
