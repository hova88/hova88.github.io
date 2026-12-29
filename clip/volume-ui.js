import { node, button } from './ui.js'
import { observePage, releaseThumbs } from './page-thumbs.js'
import { pageSize, rasterPage, uprightBitmap } from './page-source.js'
import { sampleGutter } from './gutter.js'
import { insideEdges } from './spread.js'
import { edgeSample } from './spread-ui.js'
import { planVolume, pageRanges, separatorCandidate, volumeShots, wideLeaves, sparseLeaf } from './volume.js'
import { parsePages } from './motion.js'
const $ = (id) => document.getElementById(id)
const title = (s) => (s.m ? '左 P' + s.n + ' · 右 P' + s.m : 'P' + s.n)

export function volumeDesk({ group, desk, panels, ref, selected, preview, edit }) {
  const mode = $('volumeMode')
  mode.hidden = !!edit || group.pages < 2
  if (mode.hidden) return
  const picker = $('pagePicker'),
    form = $('volumeForm'),
    fields = $('volumeFields')
  const range = $('volumeRange'),
    binding = $('volumeBinding'),
    direction = $('volumeDirection'),
    cover = $('volumeCover')
  const progress = $('volumeProgress'),
    status = $('volumeStatus'),
    proof = $('volumePaper')
  const pause = $('volumePause'),
    skip = $('volumeSkip'),
    go = $('volumeGo'),
    finish = $('volumeExit')
  const turns = $('volumeTurn'),
    suggested = $('volumeApply'),
    advice = $('turnAdvice')
  const gutterPages = $('gutterPages')
  const omit = $('volumeOmit'),
    omitHint = $('omitAdvice'),
    divide = $('volumeChapters')
  const pickOmissions = $('applySeparators'),
    omitReset = omitHint.textContent
  const readField = (field) => new Set(field.value.trim() ? parsePages(field.value, group.pages) : [])
  let separators = [],
    checkingOmissions = false
  function list() {
    return checkingOmissions ? separators : candidates
  }
  function galleryInput() {
    return checkingOmissions ? omit : turns
  }
  const all = '1-' + group.pages,
    gallery = $('widthProof')
  function closeGallery() {
    releaseThumbs(gallery)
    gallery.replaceChildren()
    gallery.hidden = true
    picker.classList.remove('checkingWidths')
  }
  function highlight() {
    if (gallery.hidden) return
    let marked = new Set()
    try {
      marked = readField(galleryInput())
    } catch {}
    for (const b of gallery.querySelectorAll('[data-leaf]'))
      b.setAttribute('aria-pressed', marked.has(+b.dataset.leaf))
    if (checkingOmissions) {
      omitHint.textContent = separators.length + ' 张候选，已填 ' + marked.size + ' 页。点图切换跳过或保留。'
      return
    }
    advice.textContent =
      '已选 ' +
      marked.size +
      ' 张。' +
      (sparse.size ? sparse.size + ' 张留白较多，未列入建议。' : '') +
      '点图切换方向。'
  }
  function galleryPage(start = 0) {
    closeGallery()
    const pages = list(),
      field = galleryInput()
    if (!pages.length) return
    gallery.setAttribute('aria-label', checkingOmissions ? '选择要跳过的页' : '选择要转正的页')
    gallery.hidden = false
    picker.classList.add('checkingWidths')
    const grid = node('div', checkingOmissions ? 'omitGrid rotateGrid' : 'rotateGrid')
    gallery.append(grid)
    for (const n of pages.slice(start, start + 24)) {
      const pick = button('', (checkingOmissions ? '跳过第 ' : '转正第 ') + n + ' 页', () => {
        let marked
        try {
          marked = readField(field)
        } catch (e) {
          return info(e.message, true)
        }
        if (marked.has(n)) marked.delete(n)
        else marked.add(n)
        field.value = pageRanges(marked)
        highlight()
        refresh()
      })
      pick.dataset.leaf = n
      if (checkingOmissions) pick.dataset.omit = n
      else pick.dataset.turn = n
      const empty = !checkingOmissions && sparse.has(n)
      if (empty) pick.title = '留白较多 · 可手选转正第 ' + n + ' 页'
      const img = node('img', 'pageThumb'),
        { file, page } = ref(n)
      observePage(img, file, page)
      pick.append(img, node('span', 'mono', 'P ' + n + (empty ? ' · 留白' : '')))
      grid.append(pick)
    }
    if (pages.length > 24) {
      const bar = node('div', 'choices')
      if (start) bar.append(button('上一批', '上一批图页', () => galleryPage(start - 24)))
      if (start + 24 < pages.length) bar.append(button('下一批', '下一批图页', () => galleryPage(start + 24)))
      gallery.append(bar)
    }
    highlight()
  }
  let job,
    candidates = [],
    sparse = new Set(),
    opened = false
  function info(text, error = false) {
    status.textContent = text
    status.classList.toggle('error', error)
  }
  function plan() {
    const input = parsePages(range.value, group.pages)
    const omitted = readField(omit)
    const starts = divide.checked ? readField($('volumeStarts')) : new Set()
    $('volumeSkipTotal').textContent = omitted.size ? ' · 跳过 ' + omitted.size + ' 页' : ''

    const rotate = turns.value.trim() ? parsePages(turns.value, group.pages) : []
    const singles = new Set(gutterPages.value.trim() ? parsePages(gutterPages.value, group.pages) : [])
    const included = new Set(input)
    if ([...omitted].some((n) => !included.has(n))) throw Error('跳过页码必须在扫描范围内。')
    if ([...singles].some((n) => !included.has(n))) throw Error('合缝页必须在扫描范围内。')
    if (rotate.some((n) => !included.has(n))) throw Error('转正页必须在扫描范围内。')
    const rtl = direction.value === 'rtl'
    const { pages, sheets, parts } = planVolume(input, {
      omit: omitted,
      chapters: divide.checked,
      starts,
      paired: binding.value === 'pair',
      rtl,
      cover: cover.checked,
      turns: new Set(rotate),
      singles,
      settings: group.joins
    })
    return {
      pages,
      sheets,
      rtl,
      singles,
      parts,
      skipped: input.length - pages.length,
      pace: $('volumePace').value,
      append: $('volumeMerge').value === 'append'
    }
  }
  function refresh() {
    $('volumeJoin').hidden = binding.value !== 'pair'
    $('volumeWrite').hidden = !group.draft.items.length
    $('volumeMore').hidden = !divide.checked
    $('clearOmit').disabled = !omit.value.trim()
    try {
      const { pages, sheets, pace, skipped, parts } = plan()
      const pairs = sheets.filter((s) => s.m).length
      $('volumeInfo').textContent =
        pages.length +
        ' 页 · ' +
        sheets.length +
        ' 组' +
        (skipped ? ' · 跳过 ' + skipped + ' 页' : '') +
        (parts ? ' · ' + parts + ' 节' : '') +
        (pairs ? ' · ' + pairs + ' 组双页' : '') +
        '\n' +
        sheets.slice(0, 3).map(title).join('　/　') +
        (sheets.length > 3 ? ' …' : '')
      info(
        pace === 'whole'
          ? '保留整幅。扫描后可继续在原页框选。'
          : '仅在本机识别。分隔不清时保留整幅，标出待复核页。确认后再加入时间线。'
      )
      go.disabled = false
      go.textContent = (pace === 'whole' ? '整理 ' : '开始识别 ') + sheets.length + ' 组'
    } catch (e) {
      go.disabled = true
      info(e.message, true)
      $('volumeInfo').textContent = ''
    }
  }
  function resetClues() {
    separators = []
    candidates = []
    sparse = new Set()
    pickOmissions.hidden = suggested.hidden = true
    omitHint.textContent = omitReset
    $('volumeSkipTotal').textContent = ''
    closeGallery()
  }
  function changePages(text) {
    range.value = text
    resetClues()
    omit.value = ''
    divide.checked = false
    $('volumeStarts').value = ''
    turns.value = ''
    gutterPages.value = ''
    advice.textContent = '转正后按所选方式分镜，不与相邻页拼接。'
    suggested.hidden = true
    cover.checked = +range.value.match(/^\s*(\d+)/)?.[1] === 1 && group.pages > 2
    refresh()
  }
  function show() {
    if (job || !desk.current) return
    opened = true
    panels.stopScan()
    picker.classList.add('inVolume')
    form.hidden = false
    $('volumeSelected').disabled = !selected.length
    if (!range.value) {
      binding.value = desk.paired ? 'pair' : 'single'
      changePages(selected.length > 1 ? selected.join(',') : all)
    }
    finish.textContent = group.draft.items.length ? '返回草稿' : '返回书页'
    refresh()
    form.parentElement.scrollTop = 0
  }
  $('gutterUseTurn').onclick = () => {
    if (!turns.value.trim()) return info('请先在上方填写转正页码。', true)
    gutterPages.value = turns.value
    refresh()
  }
  mode.onclick = show
  $('volumeSelected').onclick = () => changePages(selected.join(','))
  $('volumeAll').onclick = () => changePages(all)
  fields.oninput = (e) => {
    if (e.target === range) {
      resetClues()
      advice.textContent = '转正后按所选方式分镜，不与相邻页拼接。'
    }
    if (e.target === turns || e.target === omit) highlight()
    refresh()
  }
  function visible(result) {
    opened = false
    closeGallery()
    form.hidden = true
    picker.classList.remove('inVolume', 'scanningVolume')
    proof.hidden = true
    if (result) {
      const { items, append, rtl } = result
      desk.setDirection(rtl)
      panels.stage(items, append, rtl ? 'rtl' : 'ltr')
    } else preview()
    form.parentElement.scrollTop = 0
  }
  finish.onclick = () => visible()
  function end(task) {
    task.worker?.terminate()
    task.interrupt?.()
    task.wake?.()
    if (job !== task) return
    job = null
    if (!picker.isConnected) return
    fields.disabled = false
    go.hidden = finish.hidden = false
    progress.hidden = $('volumeActions').hidden = true
    proof.hidden = true
    proof.width = proof.height = 1
    picker.classList.remove('scanningVolume')
    refresh()
  }
  function cancel() {
    if (!job) return
    end(job)
    info('已取消。本次结果未写入，原草稿保留。')
  }
  $('modal').addEventListener(
    'close',
    () => {
      cancel()
      closeGallery()
    },
    { once: true }
  )
  $('volumeCancel').onclick = cancel
  function begin() {
    closeGallery()
    const task = (job = {})
    fields.disabled = true
    go.hidden = finish.hidden = true
    pause.textContent = '暂停'
    skip.hidden = true
    progress.hidden = $('volumeActions').hidden = false
    progress.value = 0
    $('volumeActions').scrollIntoView({ block: 'nearest' })
    return task
  }
  const active = (t) => job === t && picker.isConnected && $('modal').open
  pause.onclick = () => {
    if (!job) return
    if (job.wake) return job.wake('resume')
    job.paused = !job.paused
    pause.textContent = job.paused ? '继续' : '暂停'
    if (job.paused) info('本组结束后暂停。')
  }
  skip.onclick = () => job?.wake?.('skip')
  function hold(t, problem = false) {
    pause.textContent = problem ? '重试' : '继续'
    skip.hidden = !problem
    return new Promise((resolve) => {
      t.wake = (choice) => {
        if (active(t)) {
          pause.textContent = '暂停'
          skip.hidden = true
        }
        t.wake = null
        t.paused = false
        resolve(choice)
      }
    })
  }
  async function checkPause(t) {
    if (!t.paused) return
    info('已暂停，已完成的组会保留。')
    await hold(t)
  }
  $('volumeFind').onclick = async () => {
    let pages
    try {
      pages = [...new Set(parsePages(range.value, group.pages))]
    } catch (e) {
      return info(e.message, true)
    }
    checkingOmissions = false
    const t = begin(),
      found = []
    suggested.hidden = true
    try {
      for (const n of pages) {
        await checkPause(t)
        if (!active(t)) return
        const { file, page } = ref(n)
        info('正在检查尺寸 · P' + n + ' · ' + (found.length + 1) + ' / ' + pages.length)
        found.push({ n, ...(await pageSize(file, page)) })
        if (!active(t)) return
        progress.value = (found.length / pages.length) * 0.9
        if (found.length % 32 === 0) await new Promise((done) => setTimeout(done, 0))
      }
      const leaves = wideLeaves(found)
      const separators = new Set()
      for (const [i, n] of leaves.entries()) {
        await checkPause(t)
        if (!active(t)) return
        info('正在核对宽页 · P' + n + ' · ' + (i + 1) + ' / ' + leaves.length)
        const { file, page } = ref(n)
        const image = await rasterPage(file, page, { edge: 128 })
        try {
          if (!active(t)) return
          const { width, height } = image
          const ctx = new OffscreenCanvas(width, height).getContext('2d')
          ctx.drawImage(image, 0, 0)
          if (sparseLeaf(ctx.getImageData(0, 0, width, height))) separators.add(n)
        } finally {
          image.close()
        }
        progress.value = 0.9 + 0.1 * ((i + 1) / leaves.length)
      }
      if (!active(t)) return
      candidates = leaves
      sparse = separators
      end(t)
      suggested.hidden = candidates.length === sparse.size
      if (candidates.length) {
        suggested.textContent = '选中建议的 ' + (candidates.length - sparse.size) + ' 页'
        galleryPage()
      } else advice.textContent = '没有明显宽页，可手动填写转正页码。'
    } catch (e) {
      if (!active(t)) return
      end(t)
      info(e.message, true)
    }
  }
  $('clearOmit').onclick = () => {
    omit.value = ''
    highlight()
    refresh()
  }
  function useOmissions() {
    try {
      omit.value = pageRanges([...readField(omit), ...separators])
      if (!checkingOmissions || gallery.hidden) {
        checkingOmissions = true
        galleryPage()
      }
      highlight()
      refresh()
    } catch (e) {
      info(e.message, true)
    }
  }
  pickOmissions.onclick = useOmissions
  $('findSeparators').onclick = async () => {
    let pages
    try {
      pages = [...new Set(parsePages(range.value, group.pages))]
    } catch (e) {
      return info(e.message, true)
    }
    const t = begin(),
      found = []
    checkingOmissions = true
    pickOmissions.hidden = true
    const canvas = new OffscreenCanvas(128, 128)
    const ctx = canvas.getContext('2d', { willReadFrequently: true })
    try {
      for (const [i, n] of pages.entries()) {
        await checkPause(t)
        if (!active(t)) return
        const { file, page } = ref(n)
        info('正在查找隔页 · P' + n + ' · ' + (i + 1) + ' / ' + pages.length)
        const bitmap = await rasterPage(file, page, { edge: 128 })
        try {
          if (!active(t)) return
          const { width, height } = bitmap
          ctx.clearRect(0, 0, width, height)
          ctx.drawImage(bitmap, 0, 0)
          if (separatorCandidate(ctx.getImageData(0, 0, width, height))) found.push(n)
        } finally {
          bitmap.close()
        }
        progress.value = (i + 1) / pages.length
        if (i % 16 === 15) await new Promise((done) => setTimeout(done, 0))
      }
      if (!active(t)) return
      end(t)
      separators = found
      pickOmissions.hidden = !found.length
      pickOmissions.textContent = '填入候选的 ' + found.length + ' 页'
      if (found.length) galleryPage()
      else omitHint.textContent = '没有明显隔页，可手动填写跳过页码。'
      $('volumeSeparators').scrollIntoView({ block: 'nearest' })
    } catch (e) {
      if (!active(t)) return
      end(t)
      info(e.message, true)
    }
  }
  suggested.onclick = () => {
    if (checkingOmissions || gallery.hidden) {
      checkingOmissions = false
      galleryPage()
    }
    try {
      const existing = turns.value.trim() ? parsePages(turns.value, group.pages) : []
      const plan = new Set([...existing, ...candidates.filter((n) => !sparse.has(n))])
      turns.value = pageRanges(plan)
    } catch (e) {
      return info(e.message, true)
    }
    highlight()
    refresh()
  }
  // Transfer only one bounded bitmap at a time. Cancellation discards both
  // the in-flight job and the uncommitted list, even during PDF rendering.
  function detect(t, image, options) {
    return new Promise((resolve, reject) => {
      const worker = (t.worker ??= new Worker(new URL('./panel-worker.js', import.meta.url), {
        type: 'module'
      }))
      t.interrupt = () => reject(Error('识别已取消。'))
      worker.onmessage = ({ data }) => {
        t.interrupt = null
        resolve(data)
      }
      worker.onerror = () => {
        t.worker = undefined
        worker.terminate()
        t.interrupt = null
        reject(Error('分镜线程未能完成。'))
      }
      worker.postMessage({ image, options }, [image])
    })
  }
  function sample(image) {
    const k = Math.min(1, 840 / Math.max(image.width, image.height))
    proof.width = Math.round(image.width * k)
    proof.height = Math.round(image.height * k)
    proof.getContext('2d').drawImage(image, 0, 0, proof.width, proof.height)
    proof.hidden = false
    picker.classList.add('scanningVolume')
  }
  async function inspect(t, original, { rtl, pace, singles }) {
    let sheet = { ...original }
    if (singles.has(sheet.n) && !sheet.m) {
      const { file, page } = ref(sheet.n)
      const proof = await rasterPage(file, page, { edge: 2304, limit: 4900000 })
      try {
        if (!active(t)) return
        const gutter = sampleGutter(proof, sheet.turn ? 'y' : 'x')
        if (gutter) sheet.gutter = gutter
      } finally {
        proof.close()
      }
    }
    if (sheet.m && $('volumeTrim').checked && !sheet.left && !sheet.right && !sheet.shift) {
      const left = await edgeSample(ref(sheet.n), true)
      if (!active(t)) return
      const right = await edgeSample(ref(sheet.m))
      if (!active(t)) return
      const [a, b] = insideEdges(left, right)
      sheet.left = Math.round(a * left.unit)
      sheet.right = Math.round(b * right.unit)
    }
    const { file, page } = desk.source(sheet)
    const size = await pageSize(file, page)
    if (!active(t)) return
    const seam = size.parts ? size.parts[1].x / size.width : 0
    const scan = pace !== 'whole' && !sheet.keepWhole
    const image = uprightBitmap(await rasterPage(file, page, { edge: scan ? 1420 : 600 }), sheet.turn)
    try {
      if (!active(t)) return
      if (!t.drawn || performance.now() - t.drawn > 220) {
        sample(image)
        t.drawn = performance.now()
      }
      const boxes = scan
        ? await detect(t, image, {
            seam,
            rtl,
            layout: 'auto',
            rotated: !!sheet.turn,
            compact: !!sheet.gutter
          })
        : []
      return volumeShots(sheet, boxes, seam, pace)
    } finally {
      image.close()
    }
  }
  go.onclick = async () => {
    if (job) return
    let config
    try {
      config = plan()
    } catch (e) {
      return info(e.message, true)
    }
    const { sheets, append, rtl } = config
    const t = begin(),
      items = [],
      skipped = []
    const capacity = 6000 - (append ? group.draft.items.length : 0)
    let index = 0
    while (index < sheets.length) {
      await checkPause(t)
      if (!active(t)) return
      const sheet = sheets[index]
      info(
        '第 ' +
          (index + 1) +
          ' / ' +
          sheets.length +
          ' 组 · ' +
          title(sheet) +
          ' · 已排 ' +
          items.length +
          ' 镜'
      )
      let shots
      try {
        shots = await inspect(t, sheet, config)
        if (!active(t)) return
      } catch (e) {
        if (!active(t)) return
        info(title(sheet) + ' · ' + e.message, true)
        const choice = await hold(t, true)
        if (!active(t)) return
        if (choice !== 'skip') continue
        skipped.push(title(sheet))
        shots = []
      }
      if (items.length + shots.length > capacity) {
        end(t)
        return info('超过草稿 6000 镜上限，原草稿保留。请缩短页码范围或选择同排合并。', true)
      }
      items.push(...shots)
      progress.value = ++index / sheets.length
    }
    end(t)
    if (!items.length) return info('没有可用的书页，请检查原文件。', true)
    visible({ items, append, rtl })
    if (skipped.length) $('panelHelp').textContent = '已按选择跳过 ' + skipped.join('、') + '。'
  }
  return {
    show,
    get open() {
      return opened
    }
  }
}
