import { fileSize } from './delivery.js'
import { isZip, isSplit, isProject } from './kit.js?v=2.7.2-review'
import { previewOf } from './kit-cache.js?v=2.7.2-review'
import { localPath, rememberPath } from './folders.js'
import { node } from './ui.js'

const $ = (id) => document.getElementById(id)
function run(data, report, signal) {
  return new Promise((resolve, reject) => {
    signal.throwIfAborted()
    const worker = new Worker('./kit-worker.js?v=2.7.2-review', { type: 'module' })
    const close = () => {
      worker.terminate()
      signal.removeEventListener('abort', cancel)
    }
    function cancel() {
      close()
      reject(signal.reason)
    }
    signal.addEventListener('abort', cancel, { once: true })
    worker.onerror = () => {
      close()
      reject(Error('无法读取本机文件，请重试。'))
    }
    worker.onmessage = ({ data }) => {
      if (data.progress !== undefined) return report(data.progress, data.name)
      close()
      if (data.error) reject(Error(data.error))
      else resolve(data.result)
    }
    try {
      worker.postMessage(data)
    } catch (e) {
      close()
      reject(e)
    }
  })
}
const artwork = new WeakMap()
export function restorePreview(asset) {
  const preview = artwork.get(asset.file)
  if (
    !preview ||
    asset.demo ||
    asset.take ||
    asset.duration !== preview.duration ||
    asset.durationForCache !== asset.duration ||
    asset.start !== 0 ||
    (asset.audio && !preview.peaks) ||
    (!asset.music && !preview.thumbnails.length)
  )
    return false
  asset.peaks = preview.peaks
  asset.thumbnails = preview.thumbnails
  asset.images = preview.thumbnails.map((blob) => URL.createObjectURL(blob))
  asset.analyzed = asset.previewReady = true
  return true
}
export async function expand(files, report, signal, voiceOnly = false) {
  const archives = files.filter(isZip)
  if (!archives.length) return files
  const parts = await run({ archives, voiceOnly }, report, signal)
  for (const { file, preview } of parts) if (preview) artwork.set(file, preview)
  return [...files.filter((f) => !isZip(f)), ...parts.map(({ path, file }) => rememberPath(file, path))]
}

export function projectsIn(files) {
  const score = (file) =>
    localPath(file).split('/').length * 10 + (/^(start|project)\.clip\.json$/i.test(file.name) ? 0 : 1)
  return files.filter(isProject).sort((a, b) => score(a) - score(b))
}

// A kit can contain a full edit plus standalone chapters. Leave the choice
// in the same confirmation dialog as relinking, before touching the timeline.
export function projectChoices(files, active, load) {
  if (files.length < 2) return
  const row = node('label', 'row', '工程')
  const list = node('select')
  list.id = 'kitProject'
  list.append(...files.map((f, i) => new Option(localPath(f), String(i))))
  list.value = String(files.indexOf(active))
  list.onchange = () => load(files[Number(list.value)])
  row.append(list)
  $('message').prepend(row)
}

async function work(host, title, job) {
  const task = new AbortController()
  const abort = () => {
    if (!modal.open || !meter.isConnected) task.abort()
  }
  const modal = $('modal')
  host.dialog(
    title,
    '<p id="kitHint"></p><progress id="kitMeter" max="100" value="0"></progress><small id="kitStatus" role="status"></small><button id="kitCancel">取消</button>'
  )
  const meter = $('kitMeter'),
    label = $('kitStatus')
  $('kitHint').textContent = '在本机分块校验，关闭即可取消。不会上传文件。'
  $('kitCancel').onclick = () => modal.close()
  modal.addEventListener('close', abort)
  try {
    const result = await job((n, name) => {
      meter.value = n
      label.textContent = n + '% · ' + name
    }, task.signal)
    if (meter.isConnected && modal.open && !task.signal.aborted) return result
    task.abort()
  } catch (error) {
    if (!task.signal.aborted && meter.isConnected && modal.open) {
      meter.hidden = true
      $('kitHint').textContent = '操作未完成，当前工程不变。'
      $('kitCancel').textContent = '关闭'
      label.textContent = error.message
    }
  } finally {
    modal.removeEventListener('close', abort)
  }
}
export async function readAlbum(host, files) {
  if (files.length === 1 && isZip(files[0]) && !isSplit(files[0])) {
    return work(host, '读取画集目录', async (report, signal) => {
      const { openPictures } = await import('./album-archive.js?v=2.7.2')
      const album = await openPictures(files[0], signal)
      return album || { files: await expand(files, report, signal) }
    })
  }
  const expanded = await readKit(host, files)
  return expanded && { files: expanded }
}
export async function readKit(host, files) {
  const split = files.some(isSplit)
  return work(host, split ? '合并 Clip 分包' : '打开本机 ZIP', (report, signal) =>
    expand(files, report, signal)
  )
}

export function portable(host, name, data, sources, script, srt) {
  const entries = [{ path: 'Start.clip.json', file: new Blob([data]) }]
  const files = JSON.parse(data).assets,
    seen = new Map()
  for (const [i, ref] of files.entries()) {
    const source = sources[i]
    const file = source.original || source.file
    const path = ['Media', ref.folder, ref.name].filter(Boolean).join('/')
    if (seen.get(path) === file) continue
    if (seen.has(path)) throw Error('同一目录中有不同的同名素材，请先更名或分文件夹导入。')
    seen.set(path, file)
    entries.push({ file, path, preview: previewOf(source) })
  }
  const list = entries.slice(1)
  if (script) entries.push({ path: 'Script.txt', file: new Blob(['\ufeff', script]) })
  if (srt) entries.push({ path: 'Subtitles.srt', file: new Blob(['\ufeff', srt]) })
  const size = entries.reduce((n, e) => n + e.file.size, 0)
  host.dialog(
    '打包工程与原素材',
    '<p id="kitInfo"></p><details id="kitList"><summary>查看随包原文件</summary></details><small id="kitNote"></small><button id="kitSave" class="primary">打包到本机</button>'
  )
  $('kitInfo').textContent = name + ' · ' + list.length + ' 份原文件 · 约 ' + fileSize(size)
  $('kitList').hidden = !list.length
  for (const { path, file } of list)
    $('kitList').append(node('div', '', path.slice(6) + ' · ' + fileSize(file.size)))
  const huge = size + entries.length * 1024 >= 0xffffffff
  $('kitNote').textContent = huge
    ? '普通 ZIP 最大约 4 GB。请保存工程并单独保留原素材。'
    : 'ZIP 包含时间线引用的完整原文件和录音，即使只剪了一小段。未使用的素材和仅在选段夹中的原片不随包保存。下次可直接拖入 ZIP。' +
      (list.some((e) => e.preview) ? '随包保存已生成的缩略图和波形，最多 4 MiB。' : '')
  $('kitSave').disabled = huge
  $('kitSave').onclick = async () => {
    const blob = await work(host, '打包本机工程', (report, signal) => run({ entries }, report, signal))
    if (!blob) return
    const link = node('a')
    link.download = name + '.clip.zip'
    link.href = URL.createObjectURL(blob)
    link.click()
    setTimeout(() => URL.revokeObjectURL(link.href), 60000)
    $('kitHint').textContent =
      '已生成 ' + link.download + ' · ' + fileSize(blob.size) + '。请在浏览器下载列表中确认保存完成。'
    $('kitStatus').textContent = '将该 ZIP 拖回工作台即可重新打开。'
    $('kitCancel').textContent = '完成'
  }
}
