import {
  albumMoves,
  albumCamera,
  closeUp,
  albumOrder,
  distinctPages,
  samplePages,
  inkProfile
} from './album.js?v=2.7.2'
import { pictureSlots } from './recast.js?v=2.7.2'
import { isBook, isImage, rasterPage, describeBook } from './page-source.js'
import { observePage, releaseThumbs } from './page-thumbs.js?v=2.7.2'
import { matteSurface, matteOptions } from './page-matte.js'
import { dimensions, textSurface, place, letters, alpha } from './art.js?v=2.7.2'
import { sheetAsset } from './spread.js'
import { poseAt } from './motion.js'
import { mainCuts, end, pageLayout } from './model.js?v=2.7.2'
import { localPath } from './folders.js'
import { clamp, timecode } from './time.js'
import { node, button } from './ui.js'

const $ = (id) => document.getElementById(id)
const pageBatch = 24
const order = new Intl.Collator('zh', { numeric: true, sensitivity: 'base' })
const pad = (i) => String(i + 1).padStart(2, '0')

async function sources(files) {
  const pages = []
  for (const file of files
    .filter((f) => isImage(f) || isBook(f))
    .sort((a, b) => order.compare(localPath(a), localPath(b)))) {
    if (isImage(file)) pages.push({ file, page: 1 })
    else {
      const { kind: book, pages: count } = await describeBook(file)
      if (pages.length + count > 16000) throw Error('页数过多，请单独选择一本书，或在书页中选择范围。')
      for (let page = 1; page <= count; page++) pages.push({ file, book, page, pages: count })
    }
  }
  return pages
}

const materialize = (file) => (file.loadPicture ? file.loadPicture() : file)

export async function albumDialog({ host, p, assets, files, insert, register, open, releaseArchive }) {
  const cuts = mainCuts(p)
  if (!cuts.length) return open()
  host.dialog('画集换画', $('albumPanel').innerHTML)
  const desk = $('albumDesk')
  const modal = $('modal')
  const alive = () => modal.open && desk.isConnected
  const note = $('albumNote')
  const warning = (text) => {
    note.classList.add('error')
    note.textContent = text
  }
  $('albumToShelf').onclick = () => {
    modal.close()
    open()
  }
  if (releaseArchive) {
    $('albumToShelf').title = '转入书页时将完整读取 ZIP。只需少数图页，可留在这里换画。'
    const close = () => {
      if (alive()) return
      modal.removeEventListener('close', close)
      releaseArchive()
    }
    modal.addEventListener('close', close)
  }
  const body = desk.querySelector('.albumBody')
  const tabs = desk.querySelector('.albumTabs')
  tabs.inert = body.inert = true
  note.textContent = '正在读取本机画集…'
  let pages
  try {
    pages = await sources(files)
    if (!pages.length) throw Error('没有可用的图页。')
  } catch (e) {
    if (alive()) warning(e.message)
    return
  }
  if (!alive()) return
  const pictures = $('albumImages')
  const roll = $('albumRoll')
  const preview = $('albumCanvas')
  const ctx = preview.getContext('2d', { alpha: false })
  const wait = $('albumWait')
  const play = $('albumPlay')
  const range = $('albumFrame')
  const move = $('albumMove'),
    matte = $('albumMatte')
  const apply = $('albumApply'),
    keep = $('albumKeep')
  const jump = $('albumJump')
  const [w, h] = dimensions(p, 720)
  const scale = Math.min(1, 1160 / Math.max(w, h))
  const width = (preview.width = Math.ceil(w * scale))
  const height = (preview.height = Math.ceil(h * scale))
  const mapped = new Map()
  const proof = $('albumProof')
  const limited = $('albumLimited')
  const ranked = cuts.flatMap((c, i) => (c.albumRank ? [i] : []))
  const protect = cuts.length > 24 && ranked.length > 0 && ranked.length < cuts.length
  $('albumScope').hidden = !protect
  $('albumHeading').hidden = protect
  const isLimited = () => protect && limited.checked
  const slotsInView = () => (isLimited() ? ranked : cuts.map((_, i) => i))
  const names = cuts.map((c, i) => {
    if (c.gap) return '空段'
    const name = assets[c.asset].name.replace(/\.[^.]+$/, '')
    const prefix = pad(i) + '-'
    return name.startsWith(prefix) && name.length > prefix.length ? name.slice(prefix.length) : name
  })
  const words = p.clips.filter((c) => letters(c) && !p.muted[c.track]).sort((a, b) => a.at - b.at)
  let selected = 0,
    batch = -1,
    loading = 0,
    request = 0,
    generation = 0
  let image,
    backdrop,
    clip,
    layers = [],
    video,
    busy = false
  const selection = () => [...mapped.keys()].sort((a, b) => a - b)
  const tc = (f) => timecode(f, p.fps)
  const label = (s) => localPath(s.file) + (s.book ? ' · P' + s.page : '')
  const plan = () =>
    pictureSlots(
      p,
      assets,
      selection().map((i) => i + 1),
      mapped.size,
      keep.checked
    )

  function pause() {
    cancelAnimationFrame(request)
    request = 0
    play.textContent = '试播'
  }
  function reset() {
    pause()
    image?.close?.()
    image = null
    if (video) {
      video.onloadeddata = video.onseeked = video.onerror = null
      video.removeAttribute('src')
      video.load()
      video = null
    }
    layers = []
    backdrop = null
  }
  // A preceding file dialog can deliver its queued close after this one
  // has opened. Only release the preview belonging to the closed desk.
  function release() {
    if (alive()) return
    modal.removeEventListener('close', release)
    generation++
    loading++
    reset()
    releaseThumbs(desk)
  }
  modal.addEventListener('close', release)
  function draw() {
    if (!image || !alive()) return
    const frame = clip.at + Number(range.value)
    for (const input of [range, $('albumX'), $('albumY'), $('albumZoom')])
      input.style.setProperty(
        '--pct',
        (100 * (input.valueAsNumber - Number(input.min))) / Math.max(1, +input.max - Number(input.min)) + '%'
      )
    $('albumZoomValue').textContent = $('albumZoom').value + '%'
    ctx.fillStyle = '#000'
    ctx.fillRect(0, 0, width, height)
    if (backdrop) ctx.drawImage(backdrop, 0, 0, width, height)
    const iw = image.videoWidth || image.width
    const ih = image.videoHeight || image.height
    const spec = mapped.get(selected)
    if (spec) albumCamera(clip, spec)
    const target = spec ? clip : cuts[selected]
    const pose = poseAt(target, frame)
    const [x, y, w, h] = pageLayout(pose, target.fill, width, height, iw, ih)
    ctx.save()
    ctx.translate(x + w / 2, y + h / 2)
    ctx.rotate((pose.angle * Math.PI) / 180)
    ctx.scale(target.flipX ? -1 : 1, target.flipY ? -1 : 1)
    if (!spec) ctx.globalAlpha = alpha(target, frame, p.fps)
    ctx.drawImage(image, -w / 2, -h / 2, w, h)
    ctx.restore()
    for (const layer of layers) {
      if (frame < layer.c.at || frame >= end(layer.c)) continue
      const surface = (layer.surface ??= textSurface(layer.c, width, height))
      ctx.globalAlpha = alpha(layer.c, frame, p.fps)
      ctx.drawImage(surface, ...place(layer.c, width, height, surface.width, surface.height))
      ctx.globalAlpha = 1
    }
    $('albumTC').textContent = tc(frame)
  }
  function redraw() {
    const m = mapped.get(selected)
    const detail = closeUp(m?.move)
    $('albumAnchor').hidden = $('albumScale').hidden = !detail
    $('albumBorder').hidden = detail
    preview.classList.toggle('reframe', !!image && detail)
    preview.title = detail ? '拖动画面取景，双击居中' : ''
    const mat = (m || cuts[selected]).matte
    backdrop = image && mat && !detail && mat !== 'black' ? matteSurface(image, width / height, mat) : null
    draw()
  }
  function controls() {
    const m = mapped.get(selected)
    for (const input of [move, matte, range, play, $('albumRestore')])
      input.disabled = !m || (!image && input.id !== 'albumRestore')
    move.value = m?.move || 'still'
    matte.value = m?.matte || 'black'
    $('albumX').value = m?.x ?? 50
    $('albumY').value = m?.y ?? 50
    $('albumZoom').value = m?.zoom ?? 118
    redraw()
  }
  async function show() {
    const revision = ++loading
    reset()
    const target = cuts[selected],
      m = mapped.get(selected)
    clip = { at: target.at, len: target.len, track: 'V1' }
    const asset = assets[target.asset]
    layers = words
      .filter((c) => c.at < end(clip) && end(c) > clip.at)
      .sort((a, b) => Number(a.track === 'CC') - Number(b.track === 'CC'))
      .map((c) => ({ c }))
    const cue = layers.filter(({ c }) => c.track === 'CC').map(({ c }) => c.text)
    $('albumShot').textContent = '镜 ' + pad(selected) + '  ·  ' + (m ? '图 ' + pad(m.index) : '原镜参考')
    $('albumCaption').textContent = cue.join(' ') || names[selected]
    range.max = clip.len - 1
    range.value = Math.floor(clip.len / 2)
    $('albumTC').textContent = tc(clip.at + Number(range.value))
    wait.hidden = false
    wait.textContent = '正在读取画面…'
    ctx.fillStyle = '#0c0c0e'
    ctx.fillRect(0, 0, width, height)
    controls()
    try {
      if (m || target.still) {
        const ref = m ? pages[m.index] : { file: sheetAsset(assets, target).file, page: target.page }
        const bitmap = await rasterPage(await materialize(ref.file), ref.page, {
          edge: 1480,
          box: m ? undefined : target.crop
        })
        if (revision !== loading || !alive()) return bitmap.close()
        image = bitmap
      } else if (target.gap) {
        wait.textContent = '空段 · 从图页里选择一张画'
        return
      } else {
        video = document.createElement('video')
        video.muted = video.playsInline = true
        video.onseeked = video.onloadeddata = () => {
          if (revision !== loading || !alive() || !video.videoWidth || video.seeking) return
          image = video
          wait.hidden = true
          draw()
        }
        video.onerror = () => {
          wait.textContent = '原镜参考暂不可用，仍可选择图页'
        }
        video.src = asset.url
        video.currentTime = target.src + Number(range.value) / p.fps
        return
      }
      wait.hidden = true
      controls()
    } catch (e) {
      if (revision === loading && alive()) wait.textContent = e.message
    }
  }
  function refresh() {
    const m = mapped.get(selected)
    const used = new Set(Array.from(mapped.values(), (v) => v.index))
    for (const b of pictures.children) {
      const n = Number(b.dataset.index)
      b.setAttribute('aria-pressed', String(m?.index === n))
      b.classList.toggle('used', used.has(n))
    }
    $('albumTotal').textContent = mapped.size + ' / ' + cuts.length + ' 镜'
    proof.disabled = busy || !used.size || used.size > 24
    proof.title =
      used.size > 24
        ? '小样最多包含 24 张不同的图页。'
        : '导出已分配的 ' + used.size + ' 张完整图页，JPG 小样合计小于 24 MiB。仅保存在本机。'
    note.classList.remove('error')
    $('albumAudio').hidden = true
    apply.disabled = true
    apply.textContent = '确认换画' + (mapped.size ? ' · ' + mapped.size + ' 镜' : '')
    note.textContent = '先选镜头，再点图页。确认前时间线不变。'
    if (!mapped.size) return
    try {
      const info = plan()
      $('albumAudio').hidden = !info.audio.length
      if (info.conflict) throw Error(info.conflict)
      apply.disabled = busy
      const audio = !info.audio.length ? '' : keep.checked ? '保留原视频作为音源。' : '将移除所选镜头的原声。'
      note.textContent = audio + '保留切点、字幕、文字与独立音轨。'
    } catch (e) {
      warning(e.message)
    }
  }
  function assign(index) {
    const m = mapped.get(selected) || { move: 'gentle', matte: 'blur' }
    jump.value = index + 1
    mapped.set(selected, { ...m, index })
    refresh()
    row(selected)
    show()
  }
  function shelf(index) {
    const start = Math.floor(index / pageBatch) * pageBatch
    jump.value = index + 1
    if (start === batch) return
    batch = start
    releaseThumbs(pictures)
    pictures.replaceChildren()
    for (let i = batch; i < Math.min(pages.length, batch + pageBatch); i++) {
      const ref = pages[i]
      const b = button('', '图 ' + pad(i) + ' · ' + label(ref), () => assign(i))
      b.dataset.index = i
      const img = node('img', 'pageThumb')
      observePage(img, ref.file, ref.page)
      b.append(img, node('span', 'mono', pad(i)))
      pictures.append(b)
    }
    pictures.scrollTop = 0
    $('albumBack').disabled = batch === 0
    $('albumMore').disabled = batch + pageBatch >= pages.length
    refresh()
  }
  function select(i, scroll = false) {
    roll.children[selected]?.setAttribute('aria-current', 'false')
    selected = i
    const current = roll.children[i]
    current.setAttribute('aria-current', 'true')
    if (scroll) current.scrollIntoView({ block: 'nearest', inline: 'nearest' })
    const m = mapped.get(i)
    if (m) {
      shelf(m.index)
      pictures.children[m.index - batch]?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
    }
    refresh()
    show()
  }
  function row(i) {
    const b = roll.children[i],
      m = mapped.get(i)
    b.classList.toggle('assigned', !!m)
    b.lastElementChild.textContent = m ? '图 ' + pad(m.index) : '保留'
    b.title = names[i] + ' · ' + tc(cuts[i].at) + (m ? ' ← ' + label(pages[m.index]) : '')
  }
  function suggest(indices, all) {
    mapped.clear()
    const slots = all && isLimited() ? ranked.slice(0, indices.length) : albumOrder(cuts, indices.length, all)
    const refs = all ? indices : samplePages(indices.length, slots.length).map((i) => indices[i])
    slots.forEach((i, k) => {
      mapped.set(i, { index: refs[k], move: k % 2 ? 'retreat' : 'gentle', matte: 'blur' })
    })
    cuts.forEach((_, i) => row(i))
    select(slots[0] ?? slotsInView()[0], true)
  }
  function lock(value) {
    busy = value
    body.inert = tabs.inert = keep.disabled = apply.disabled = $('albumToShelf').disabled = value
    if (value) proof.disabled = true
    if (value) pause()
  }
  $('albumAnalyse').onclick = async () => {
    lock(true)
    const run = ++generation
    const indices = samplePages(pages.length, 64)
    const thumb = new OffscreenCanvas(32, 32)
    const brush = thumb.getContext('2d', { willReadFrequently: true })
    const stats = []
    try {
      for (const [i, index] of indices.entries()) {
        if (run !== generation || !alive()) return
        const ref = pages[index]
        note.textContent = '检查画面 ' + (i + 1) + ' / ' + indices.length
        let frame
        try {
          frame = await rasterPage(await materialize(ref.file), ref.page, { edge: 96 })
          brush.fillStyle = '#fff'
          brush.fillRect(0, 0, 32, 32)
          brush.drawImage(frame, 0, 0, 32, 32)
          stats.push({ index, ...inkProfile(brush.getImageData(0, 0, 32, 32).data) })
        } catch {
          // Report the count. Unreadable pages can still be checked by hand.
        } finally {
          frame?.close()
        }
      }
      if (!alive() || run !== generation) return
      lock(false)
      const keepers = distinctPages(stats)
      if (!keepers.length) {
        refresh()
        return warning('未筛出合适的图页，原分配保留。请手动选图。')
      }
      suggest(keepers, false)
      if (!apply.disabled)
        note.textContent =
          '抽查 ' +
          indices.length +
          ' 页，跳过 ' +
          (indices.length - keepers.length) +
          ' 张疑似空白、重复或不可读的图。请核对镜头。'
    } catch (e) {
      if (!alive()) return
      lock(false)
      refresh()
      warning(e.message)
    }
  }
  play.onclick = () => {
    if (request) return pause()
    if (!image) return
    const start = performance.now()
    play.textContent = '暂停'
    function tick(now) {
      if (!alive()) return
      const elapsed = Math.floor(((now - start) * p.fps) / 1000)
      range.value = Math.min(clip.len - 1, elapsed)
      draw()
      if (elapsed >= clip.len - 1) pause()
      else request = requestAnimationFrame(tick)
    }
    tick(start)
  }
  range.oninput = () => {
    pause()
    draw()
  }
  // Work in the displayed canvas coordinates, excluding letterboxing.
  // Carry the same centre into both keys when panning the image by hand.
  function centre() {
    const m = mapped.get(selected)
    if (!m || !closeUp(m.move)) return
    $('albumX').value = m.x = 50
    $('albumY').value = m.y = 50
    draw()
  }
  $('albumCenter').onclick = preview.ondblclick = centre
  preview.onpointerdown = (e) => {
    const m = mapped.get(selected)
    if (!image || !m || !closeUp(m.move) || busy || !e.isPrimary || e.button !== 0) return
    e.preventDefault()
    pause()
    const rect = preview.getBoundingClientRect()
    const k = Math.min(rect.width / width, rect.height / height)
    const [, , w, h] = pageLayout(
      poseAt(clip, clip.at + Number(range.value)),
      true,
      width,
      height,
      image.width,
      image.height
    )
    const change = (start, pixels, extra) =>
      Math.abs(extra * k) < 1 ? start : Math.round(clamp(start - (100 * pixels) / (extra * k), 0, 100))
    const x = m.x ?? 50,
      y = m.y ?? 50
    preview.setPointerCapture(e.pointerId)
    preview.onpointermove = (v) => {
      if (v.pointerId !== e.pointerId || m !== mapped.get(selected)) return
      $('albumX').value = m.x = change(x, v.clientX - e.clientX, w - width)
      $('albumY').value = m.y = change(y, v.clientY - e.clientY, h - height)
      draw()
    }
    preview.onlostpointercapture = () => {
      preview.onpointermove = null
    }
  }
  const allPages = pages.map((_, i) => i)
  function applyScope() {
    for (const [i, b] of Array.from(roll.children).entries()) b.hidden = isLimited() && !cuts[i].albumRank
  }
  limited.onchange = () => {
    if (isLimited() && selection().some((i) => !cuts[i].albumRank)) {
      limited.checked = false
      return warning('还有推荐范围外的镜头已分配，请先保留那些原镜或清空分配。')
    }
    applyScope()
    const i = isLimited() && !cuts[selected].albumRank ? ranked[0] : selected
    select(i, true)
    note.textContent = isLimited()
      ? '自动分配和手动选图仅限 ' + ranked.length + ' 个推荐镜位。'
      : '当前可修改全部 ' + cuts.length + ' 镜，顺序换画将从第一镜开始。'
  }
  proof.onclick = async () => {
    if (busy || proof.disabled) return
    lock(true)
    try {
      const { proofZip } = await import('./album-proof.js?v=2.7.2')
      const selected = selection().map((i) => ({ slot: i + 1, index: mapped.get(i).index }))
      const zip = await proofZip(pages, selected, alive, (k, total, slot) => {
        note.textContent = '生成小样 ' + k + ' / ' + total + ' · 镜 ' + slot
      })
      if (!alive() || !zip) return
      const link = node('a')
      link.href = URL.createObjectURL(zip)
      link.download = 'Clip-Album-' + new Set(selected.map((s) => s.index)).size + '.zip'
      link.click()
      setTimeout(() => URL.revokeObjectURL(link.href), 60000)
      lock(false)
      refresh()
      note.textContent =
        '已生成 ' +
        link.download +
        ' · ' +
        (zip.size / 1024 ** 2).toFixed(1) +
        ' MiB。仅含选中图页的 JPG 和镜号表，工程未改动。'
    } catch (error) {
      if (!alive()) return
      lock(false)
      refresh()
      warning(error.message)
    }
  }
  $('albumClear').onclick = () => suggest([], true)
  $('albumSequence').onclick = () => suggest(allPages, true)
  $('albumSuggest').onclick = () => suggest(allPages, false)
  $('albumRestore').onclick = () => {
    mapped.delete(selected)
    row(selected)
    select(selected)
  }
  for (const [key, menu] of [
    ['move', move],
    ['matte', matte],
    ['x', $('albumX')],
    ['y', $('albumY')],
    ['zoom', $('albumZoom')]
  ]) {
    menu.oninput = () => {
      const m = mapped.get(selected)
      if (!m) return
      const numeric = menu.type === 'range'
      m[key] = numeric ? +menu.value : menu.value
      if (numeric) draw()
      else redraw()
    }
  }
  for (const [v, name] of albumMoves) move.add(new Option(name, v))
  for (const [v, name] of matteOptions) matte.add(new Option(name, v))
  keep.onchange = refresh
  jump.max = pages.length
  jump.onchange = () => {
    const index = clamp(Math.round(+jump.value) - 1, 0, pages.length - 1)
    shelf(index)
    const b = pictures.children[index - batch]
    b.scrollIntoView({ block: 'nearest', inline: 'nearest' })
    b.focus({ preventScroll: true })
  }
  $('albumBack').onclick = () => shelf(batch - pageBatch)
  $('albumMore').onclick = () => shelf(batch + pageBatch)
  $('albumCount').textContent = pages.length + ' 张'
  if (releaseArchive) {
    $('albumCount').title = '按需读取画集，仅将选中镜头的原图加入工程。'
    $('albumCount').classList.add('streamed')
  }
  for (const [i, c] of cuts.entries()) {
    const b = button('', '选择镜头 ' + pad(i) + ' · ' + names[i], () => select(i))
    b.dataset.slot = i + 1
    b.append(
      node('span', 'mono', pad(i)),
      node('b', '', names[i]),
      node('span', 'mono', (c.len / p.fps).toFixed(1) + 's'),
      node('span')
    )
    roll.append(b)
  }
  desk.onkeydown = (e) => {
    if (busy || e.target.matches('input, select') || e.metaKey || e.ctrlKey || e.altKey) return
    if ((e.key === 'ArrowLeft' || e.key === 'ArrowRight') && !range.disabled) {
      e.preventDefault()
      pause()
      range.value = Number(range.value) + (e.key === 'ArrowLeft' ? -1 : 1)
      draw()
    }
    if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
      e.preventDefault()
      const slots = slotsInView()
      const at = slots.indexOf(selected)
      select(slots[clamp(at + (e.key === 'ArrowUp' ? -1 : 1), 0, slots.length - 1)], true)
    }
  }
  apply.onclick = async () => {
    if (busy || apply.disabled) return
    lock(true)
    let i = 0
    try {
      const info = plan()
      if (info.conflict) throw Error(info.conflict)
      const list = selection()
      const refs = []
      const verified = new Map()
      const originals = new Set(list.map((key) => pages[mapped.get(key).index].file))
      let compressed = 0
      for (const file of originals) if (file.compressed) compressed += file.size
      if (compressed > 512 * 1024 ** 2) throw Error('已选图页解压后超过 512 MB，请减少镜头或先解压。')
      for (const key of list) {
        const framing = mapped.get(key)
        const ref = pages[framing.index]
        if (!verified.has(framing.index)) {
          note.textContent = '校验原图 ' + (i + 1) + ' / ' + list.length
          const file = await materialize(ref.file)
          const check = await rasterPage(file, ref.page, { edge: 80 })
          check.close()
          if (!alive()) return
          verified.set(framing.index, file)
        }
        refs.push({ ...ref, file: verified.get(framing.index), framing })
        i++
      }
      await insert(refs, {
        dest: 'recast',
        first: list.map((n) => n + 1),
        len: 1,
        keepSound: keep.checked,
        lengths: info.range.map((c) => c.len),
        valid: alive
      })
      if (alive()) {
        register(refs)
        modal.close()
      }
    } catch (e) {
      if (!alive()) return
      lock(false)
      refresh()
      warning((i < mapped.size ? '镜 ' + pad(selection()[i]) + ' · ' : '') + e.message)
    }
  }
  applyScope()
  shelf(0)
  lock(false)
  suggest(allPages, false)
}
