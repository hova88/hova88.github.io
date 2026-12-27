import { describeBook, isBook, isImage, pageSize, sourceImage, rasterPage, pagePng } from './page-source.js'
import { cameraPresets, parsePages, pageLengths } from './motion.js'
import { observePage, releaseThumbs } from './page-thumbs.js'
import { clamp, timecode } from './time.js'
import { node, button } from './ui.js'
import { panelStrip } from './panels.js'
import { localPath, collection, albums } from './folders.js'
const $ = (id) => document.getElementById(id)
const order = new Intl.Collator('zh', { numeric: true, sensitivity: 'base' })
const byName = (a, b) => order.compare(localPath(a), localPath(b))
const pageBatch = 24
function saveBlob(blob, name) {
  const a = node('a')
  a.href = URL.createObjectURL(blob)
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 20000)
}
async function saveSource({ file, page }) {
  const raw = await sourceImage(file, page)
  const ext = raw?.type.split('/')[1] || 'png'
  const blob = raw || (await pagePng(await rasterPage(file, page, { edge: 4320 })))
  saveBlob(
    blob,
    raw === file
      ? file.name
      : file.name.replace(/\.[^.]+$/, '') + '-P' + String(page).padStart(3, '0') + '.' + ext
  )
}
export function pageShelf({ openPane, stop, host, project, canDrop, drag, dropEnd, insert, toast }) {
  const items = []
  let active,
    selected = [],
    anchor = 1,
    batch = 0,
    revision = 0,
    lastSeconds = 5,
    lastMotion = 'still'
  const select = $('bookChoice'),
    grid = $('pageTiles')
  const ref = (n) =>
    active.file
      ? { file: active.file, page: n, book: active.kind, pages: active.pages }
      : { file: active.files[n - 1], page: 1 }
  const status = (s) => {
    $('pageStatus').textContent = s
  }
  function highlight() {
    for (const item of grid.children) {
      const index = selected.indexOf(+item.dataset.page)
      item.setAttribute('aria-pressed', index >= 0)
      item.querySelector('i').textContent = index >= 0 ? index + 1 : ''
    }
    $('arrangePages').disabled = !selected.length
    $('arrangePages').lastChild.textContent = selected.length
      ? '加入时间线 · ' + selected.length + ' 页'
      : '选择书页'
  }
  function showTiles(n) {
    const count = active.pages
    const page = clamp(Math.round(n) || 1, 1, count)
    batch = Math.floor((page - 1) / pageBatch) * pageBatch
    $('pageNumber').value = page
    $('pageNumber').max = count
    $('pageCount').textContent = '/ ' + count
    $('pageBack').disabled = !batch
    $('pageNext').disabled = batch + pageBatch >= count
    releaseThumbs(grid)
    grid.replaceChildren()
    for (let i = batch + 1; i <= Math.min(batch + pageBatch, count); i++) {
      const reference = ref(i)
      const el = button('', active.file ? '第 ' + i + ' 页' : reference.file.name, (e) => {
        if (e.shiftKey) selected = parsePages(anchor + '-' + i, count)
        else if (e.ctrlKey || e.metaKey || e.target.tagName === 'I') {
          if (selected.includes(i)) selected = selected.filter((a) => a !== i)
          else selected = [...selected, i]
          anchor = i
        } else {
          selected = [i]
          anchor = i
        }
        $('pageNumber').value = i
        highlight()
      })
      el.dataset.page = i
      el.draggable = true
      el.ondragstart = (e) => {
        if (!canDrop()) {
          e.preventDefault()
          toast('先点击「加入时间线」创建主画面。')
          return
        }
        if (!selected.includes(i)) {
          selected = [(anchor = i)]
          highlight()
        }
        drag(e, selected.map(ref), lastSeconds, lastMotion)
      }
      el.ondragend = dropEnd
      el.ondblclick = () => options()
      const img = node('img', 'pageThumb')
      observePage(img, reference.file, reference.page)
      el.append(
        img,
        node('i'),
        node('span', 'mono', active.file ? 'P ' + String(i).padStart(2, '0') : reference.file.name)
      )
      grid.append(el)
    }
    highlight()
    grid.scrollTop = 0
    grid.querySelector('[data-page="' + page + '"]')?.scrollIntoView({ block: 'nearest' })
    status('双击预览 · Shift 连选 · 拖至主轨或画中画')
  }
  async function activate(index, n = 1, open = false) {
    const id = ++revision
    active = items[index]
    if (!active) return
    select.value = String(index)
    select.title = active.name
    openPane('books')
    $('emptyBooks').hidden = true
    $('shelf').hidden = false
    $('bookTotal').textContent = items.length + ' 组'
    $('folio').hidden = true
    $('arrangePages').disabled = true
    releaseThumbs(grid)
    grid.replaceChildren()
    status('正在读取本机目录…')
    try {
      if (active.file && !active.pages) {
        const info = await describeBook(active.file)
        if (id !== revision) return
        Object.assign(active, info)
      }
      selected = [(anchor = clamp(n, 1, active.pages))]
      $('folio').hidden = false
      showTiles(anchor)
      if (open && !$('modal').open && !$('booksPane').hidden) options()
    } catch (e) {
      if (id === revision) {
        status(e.message)
        grid.append(node('p', 'note', '请切换到另一卷，或重新选择文件。'))
        toast(e.message)
      }
    }
  }
  function add(files, show = true) {
    const books = files.filter(isBook).sort(byName)
    const photos = files.filter(isImage).sort(byName)
    let first
    for (const file of books) {
      let index = items.findIndex((a) => a.file === file)
      if (index < 0) {
        index = items.length
        items.push({ file, name: [collection(file), file.name].filter(Boolean).join(' / ') })
      }
      first ??= index
    }
    for (const group of albums(photos)) {
      let index = items.findIndex(
        (a) => a.files?.length === group.length && a.files.every((f, i) => f === group[i])
      )
      if (index < 0) {
        index = items.length
        const title = group.length === 1 ? group[0].name : group[0].name + ' 等 ' + group.length + ' 张'
        items.push({
          name: [collection(group[0]), title].filter(Boolean).join(' / '),
          kind: 'images',
          note: '原始图片 · 文件名顺序',
          files: group,
          pages: group.length
        })
      }
      first ??= index
    }
    if (first === undefined) return
    select.replaceChildren(...items.map((book, i) => new Option(book.name, String(i))))
    if (show) return activate(first, 1, true)
    if (active) select.value = String(items.indexOf(active))
    else {
      $('emptyBooks').hidden = true
      $('shelf').hidden = false
      $('arrangePages').disabled = true
      select.value = ''
    }
  }
  function locate(file, n) {
    let index = items.findIndex((a) => a.file === file || a.files?.includes(file))
    if (index < 0) {
      add([file], false)
      index = items.length - 1
    }
    if (index < 0) return
    activate(index, items[index].file ? n : items[index].files.indexOf(file) + 1)
  }
  function options(target) {
    if (!selected.length || !active?.pages) return
    stop()
    host.pause()
    const group = active,
      p = project()
    const hasMain = p.clips.some((c) => c.track === 'V1')
    host.dialog('书页剪入', $('pageOptions').innerHTML)
    const proof = $('paper'),
      plan = $('pagePlan'),
      range = $('pageRange')
    $('paperName').textContent = group.name
    $('paperName').title = group.name
    $('paperTotal').textContent = '/ ' + group.pages
    $('paperNumber').max = group.pages
    $('pageSeconds').value = lastSeconds
    const dest = $('sheetTarget')
    const shots = p.clips.filter((c) => c.track === 'V1')
    const voiceEnd = p.clips.reduce((end, c) => (c.track === 'A4' ? Math.max(end, c.at + c.len) : end), 0)
    const starts = p.clips
      .filter((c) => c.track === 'CC' && c.at < voiceEnd)
      .map((c) => c.at)
      .sort((a, b) => a - b)
    $('voiceFit').options[1].disabled = p.demo || !starts.length
    if (p.demo && voiceEnd) dest.append(new Option('替换样片 · 保留口播与文稿', 'voice'))
    if (shots.length === 1 && shots[0].gap) dest.append(new Option('替换主轨黑场 · 保留其他轨道', 'gap'))
    if (!hasMain || p.demo) dest.append(new Option(hasMain ? '新建主轨 · 替换样片' : '新建主轨', 'new'))
    if (hasMain) {
      dest.append(
        new Option('追加到主轨末尾', 'append'),
        new Option('在当前镜头前插入', 'insert'),
        new Option('画中画 · V2', 'V2'),
        new Option('图文叠加 · G1', 'G1')
      )
      if (p.demo && p.clips.length && target) dest.value = target
    }
    for (const [value, name] of cameraPresets) $('pageMotion').append(new Option(name, value))
    $('pageMotion').value = lastMotion
    let current = 0,
      version = 0,
      working = false
    const draw = async (n) => {
      const id = ++version
      current = clamp(Math.round(n) || 1, 1, group.pages)
      $('paperNumber').value = current
      $('paperPrev').disabled = current === 1
      $('paperNext').disabled = current === group.pages
      const { file, page } = ref(current)
      proof.hidden = $('paperBoard').hidden = true
      panels.ready(0)
      $('paperNote').textContent = '正在读取第 ' + current + ' 页…'
      $('downloadPage').disabled = true
      try {
        const size = await pageSize(file, page)
        const image = await rasterPage(file, page, { edge: 1420 })
        if (!proof.isConnected || id !== version) {
          image.close()
          return
        }
        proof.width = image.width
        proof.height = image.height
        proof.getContext('bitmaprenderer').transferFromImageBitmap(image)
        $('paperBoard').style.setProperty('--paper-ratio', size.width / size.height)
        proof.hidden = $('paperBoard').hidden = false
        panels.ready(current)
        $('paperNote').textContent = ''
        $('paperSpec').textContent =
          group.note +
          ' · ' +
          Math.round(size.width) +
          ' × ' +
          Math.round(size.height) +
          (size.vector ? ' pt' : ' px')
        $('paperDetail').textContent = size.vector
          ? '矢量内容按输出尺寸重绘，扫描件取决于原扫描。'
          : size.paper
            ? '文字将按固定版面重排。'
            : '画幅大于原图或分镜时会放大显示，无法增加细节。'
        $('downloadPage').textContent = size.vector || size.paper ? '保存整页 PNG' : '保存原图'
        $('downloadPage').disabled = false
      } catch (e) {
        if (proof.isConnected && id === version) $('paperNote').textContent = e.message
      }
    }
    const panels = panelStrip({ group, ref, draw, preview })
    function preview() {
      const newProject = dest.value === 'new'
      const replacement = ['gap', 'voice'].includes(dest.value)
      const voiceFit = !!voiceEnd && replacement
      $('voiceFitRow').hidden = !voiceFit
      $('pageSeconds').disabled = voiceFit && $('voiceFit').value !== 'fixed'
      $('paperFrame').hidden = !newProject && !replacement
      $('paperRate').hidden = !newProject
      const overlay = ['V2', 'G1'].includes(dest.value)
      $('pageMotion').disabled = overlay
      const submit = $('commitPages')
      submit.disabled = true
      try {
        const match = $('pageSeconds').disabled ? voiceEnd : undefined
        const seconds = match ? lastSeconds : $('pageSeconds').valueAsNumber
        const fps = newProject ? +$('bookFps').value : p.fps
        const len = Math.round(seconds * fps)
        const cuts = panels.cuts
        if (cuts && !cuts.length) throw Error('在页上拖框，或使用快速分格。')
        const pages = cuts ? cuts.map((c) => c.n) : parsePages(range.value, group.pages)
        const unit = cuts ? '格' : '页'
        if (!(len >= 1 && seconds <= 3600)) throw Error('每页至少一帧，最长一小时。')
        if (pages.length + (newProject ? 0 : p.clips.length) > 6000)
          throw Error('片段超过 6000 项，请缩短范围。')
        const lines = match && $('voiceFit').value === 'lines'
        const lengths = pageLengths(pages.length, len, match, lines ? starts : null)
        const duration = match || len * pages.length
        const note =
          dest.value === 'voice'
            ? '只保留 A4 口播和文稿，移除样片和其他轨道。'
            : dest.value === 'gap'
              ? '仅替换黑场，保留其他轨道。'
              : newProject
                ? '新建画面序列，可撤销返回原时间线。'
                : overlay
                  ? '从播放头开始，保留其他轨道。'
                  : '保留现有画幅、帧率和独立音轨。'
        plan.textContent =
          pages.length +
          ' ' +
          unit +
          ' · ' +
          (lines ? '跟随字幕切换' : match ? '按口播等分' : '每' + unit + ' ' + len + ' 帧') +
          ' · ' +
          timecode(duration, fps) +
          '\n' +
          note +
          (replacement && voiceEnd > duration ? '\n口播超出画面，尾段会留黑。' : '')
        plan.classList.remove('error')
        submit.disabled = working
        submit.textContent = '加入 ' + pages.length + ' ' + (cuts ? '个镜头' : '页')
        return {
          pages,
          cuts,
          seconds: match ? Math.round((match / fps / pages.length) * 100) / 100 : seconds,
          len,
          lengths,
          fps,
          dest: dest.value,
          format: $('bookFormat').value,
          motion: overlay ? 'still' : $('pageMotion').value
        }
      } catch (e) {
        plan.textContent = e.message
        plan.classList.add('error')
      }
    }
    range.value = selected.join(',')
    for (const el of [
      range,
      $('pageSeconds'),
      $('voiceFit'),
      dest,
      $('bookFps'),
      $('bookFormat'),
      $('pageMotion')
    ])
      el.oninput = preview
    function browse(n) {
      const follows = !panels.cuts && range.value.trim() === String(current)
      draw(n)
      if (follows) {
        range.value = String(current)
        preview()
      }
    }
    range.onchange = () => {
      const config = preview()
      if (config && config.pages[0] !== current) draw(config.pages[0])
    }
    $('paperPrev').onclick = () => browse(current - 1)
    $('paperNext').onclick = () => browse(current + 1)
    $('paperNumber').onchange = (e) => browse(+e.target.value)
    $('paperNumber').onkeydown = (e) => {
      if (e.key === 'Enter') e.target.blur()
    }
    $('onlyPage').onclick = () => {
      range.value = current
      preview()
    }
    $('everyPage').onclick = () => {
      range.value = '1-' + group.pages
      preview()
    }
    $('downloadPage').onclick = async () => {
      try {
        await saveSource(ref(current))
      } catch (e) {
        if (proof.isConnected) $('paperNote').textContent = e.message
      }
    }
    $('commitPages').onclick = async () => {
      const config = preview()
      if (!config || working) return
      working = true
      $('commitPages').disabled = true
      plan.textContent = '正在准备时间线…'
      try {
        const refs = config.cuts
          ? config.cuts.map(({ n, crop }) => ({ ...ref(n), crop }))
          : config.pages.map(ref)
        await insert(refs, { ...config, valid: () => proof.isConnected && $('modal').open })
        if (!proof.isConnected) return
        lastSeconds = Math.max(0.01, Math.min(3600, config.seconds))
        lastMotion = config.motion
        panels.done()
        selected = [...new Set(config.pages)]
        anchor = selected[0]
        showTiles(anchor)
        $('modal').close()
      } catch (e) {
        if (!proof.isConnected) return
        working = false
        plan.textContent = e.message
        plan.classList.add('error')
        $('commitPages').disabled = false
      }
    }
    draw(panels.cuts?.[group.draft.cursor]?.n || selected[0])
    panels.show()
  }
  select.onchange = () => activate(+select.value)
  $('arrangePages').onclick = () => options()
  function folder(files) {
    const pages = Array.from(files).filter(
      (f) => (isBook(f) || isImage(f)) && !/(?:^|\/)(?:\.|__MACOSX\/)/.test(localPath(f))
    )
    if (!pages.length) return toast('所选文件夹中没有支持的 PDF、MOBI 或图片。')
    return add(pages)
  }
  $('bookFolder').onclick = $('openBookDirectory').onclick = () => $('bookDirectory').click()
  $('bookDirectory').onchange = (e) => {
    folder(e.target.files)
    e.target.value = ''
  }
  $('chooseBook').onclick = $('firstBook').onclick = () => $('bookFile').click()
  $('bookFile').onchange = (e) => {
    add([...e.target.files])
    e.target.value = ''
  }
  $('pageNumber').onchange = (e) => {
    selected = [(anchor = clamp(Math.round(+e.target.value) || 1, 1, active.pages))]
    showTiles(anchor)
  }
  $('pageNumber').onkeydown = (e) => {
    if (e.key === 'Enter') e.target.blur()
  }
  $('allPages').onclick = () => {
    if (active.pages > 6000) return status('超过 6000 页，请在加入时指定范围。')
    selected =
      selected.length === active.pages ? [anchor] : Array.from({ length: active.pages }, (_, i) => i + 1)
    highlight()
  }
  $('pageBack').onclick = () => showTiles(batch - pageBatch + 1)
  $('pageNext').onclick = () => showTiles(batch + pageBatch + 1)
  return {
    add,
    locate,
    folder,
    options,
    open() {
      if (items.length && !active) activate(0)
    }
  }
}
