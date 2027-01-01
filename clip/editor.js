import { playbackPlan, previewClock, audioPosition } from './playback.js?v=2.7.2-review'
import { reviewBounds, reviewPanel } from './review.js?v=2.8.0-studio'
import { pictureSlots, replacePictures } from './recast.js?v=2.7.2'
import { albumCamera } from './album.js?v=2.7.2'
import { paceDialog } from './pace-ui.js'
import { shotGuide } from './shot-guide.js?v=2.7.2'
import { sections, captionRange, chapterJobs } from './sections.js'
import { trackWindow, overview } from './timeline-view.js'
import { node, button } from './ui.js'
import { takePlan, punchRemainder } from './narration.js'
import { voiceMergeDialog } from './voice-merge-ui.js?v=2.7.2-review'
import { voiceDialog, takeLibrary } from './voice.js?v=2.7.2-talk'
import { saveTake, loadTake, saveNarrationFolder } from './recording.js'
import { cameraControls } from './camera-ui.js'
import { pageMarkers } from './volume.js'
import { gutterDialog } from './gutter-ui.js'
import { cutBoard } from './storyboard.js'
import { cropDialog } from './crop.js?v=2.8.0-studio'
import { pageView, warmPage } from './page-view.js'
import { alignment, sheetAsset } from './spread.js'
import { matteOptions } from './page-matte.js'
import { pageShelf } from './books.js?v=2.7.2'
import { referenceIndex, droppedDirectory } from './folders.js'
import { readingTurn } from './volume.js'
import { observePage, releaseThumbs } from './page-thumbs.js'
import { isBook, isImage, pageSize, knownSize, describeBook, paperSize } from './page-source.js'
import { applyCamera, poseAt, writePose, pageLabel, zoomPose, turnToFit } from './motion.js'
import { precisionPanel } from './precision-panel.js'
import {
  timingDialog,
  gapDialog,
  markerDialog,
  styleDialog,
  overrideDialog,
  presetDialog
} from './edit-dialogs.js?v=2.7.2-review'
import {
  exportSpec,
  previewAlternative,
  previewMB,
  masterSpace,
  fileSize,
  fileType,
  audibleSource
} from './delivery.js'
import { shiftPlan, previewBounds, trimPlan, snapDelta, overlaps, collisionMessage } from './precision.js?v=2.7.2-review'
import { fields, colors, identical, protect, setEffect } from './style-tools.js?v=2.7.2'
import { waves } from './waves.js?v=2.7.2-read'
import { peakMax, peakBetween } from './voice-wave.js'
import { sampleFile, poster, composeReel, reelAsset, sampleScript } from './reel.js?v=2.7.2-read'
import { isZip, isProject } from './kit.js?v=2.7.2-review'
import {
  readAlbum,
  readKit,
  projectsIn,
  projectChoices,
  expand,
  portable,
  restorePreview
} from './kit-ui.js?v=2.7.2-review'
import { serialize, projectIds, parseProject, matches, extract } from './project.js?v=2.7.2-review'
import { transcript, downloadText } from './transcript.js'
import { inRange, sidecarMatches, isSidecar, asSrt } from './subtitles.js'
import {
  letters,
  overlay,
  alpha,
  place,
  textSurface,
  textEntry,
  applyStyle,
  captionStyles,
  titleStyles,
  ratios,
  dimensions,
  effects
} from './art.js?v=2.7.2'
import { previewSurface } from './monitor.js'
import { adjustments, looks, hasGrade, setLook, scopes } from './color.js'
import { icon } from './icons.js'
import { cueSource, headphoneGain } from './headphones.js?v=2.7.2'
import { audioPanel, createMixer } from './mixer.js?v=2.7.2-review'
import { timecode, clamp, minorTick, parsePosition } from './time.js'
import {
  soundLane,
  tracks,
  end,
  length,
  mainCuts,
  active,
  gain,
  musicEnvelope,
  layout,
  pack,
  nextFree,
  split,
  followShots,
  anchorCaption,
  divideCaptions,
  validLanes
} from './model.js?v=2.7.2-review'

const $ = (id) => document.getElementById(id)
const labels = ['字幕', '文字', '图片', '画中画', '主画面', '原声', '配乐', '音效', '口播']
let timer
function toast(text) {
  clearTimeout(timer)
  $('toast').textContent = text
  $('toast').hidden = false
  timer = setTimeout(() => ($('toast').hidden = true), 3500)
}
const makeWorker = () => new Worker('./render.js?v=2.7.2-review', { type: 'module' })
export function editor(host) {
  const assets = [],
    past = [],
    future = []
  let seq = { fps: 24, width: 1920, height: 1080, clips: [], muted: {}, solo: null }
  let current,
    uid = 0,
    selected = null,
    multi = new Set(),
    at = 0,
    run = false,
    raf = 0,
    silent = false,
    dragging = false
  let snap = true,
    adding = false,
    preferredTrack = 'A2'
  const editing = () => !$('compose').hidden
  const tc = (n) => timecode(n, seq.fps)
  const chosen = () => seq.clips.find((c) => c.id === selected)
  const chosenItems = () => {
    const c = chosen()
    if (!c) return []
    if (c.track !== 'CC' || !multi.has(c.id) || multi.size < 2) return [c]
    return seq.clips.filter((x) => x.track === 'CC' && multi.has(x.id)).sort((a, b) => a.at - b.at)
  }
  const subtitleSelection = () => (chosen()?.track === 'CC' ? chosenItems() : [])
  const inSelection = (id) => id === selected || (multi.has(selected) && multi.has(id))
  const sourceKeys = $('footKeys').innerHTML
  let playback
  const duration = () => playback?.duration ?? length(seq)
  const visibleClips = () => (playback ? playback.current(at) : active(seq, at))
  const players = new Map()
  let pane = 'library',
    section = 'picture',
    comparing = false
  const pins = []
  const captions = transcript({
    project: () => seq,
    editing,
    toast,
    openPane,
    selectCue,
    picked: inSelection,
    chooseMany,
    sourceRange: host.sourceRange,
    importCues
  })
  const videoAt = () => visibleClips().find((c) => c.track === 'V1')
  function atPlayhead() {
    const c = chosen()
    if (c && c.at <= at && at < end(c)) return c
    return (
      (c && seq.clips.find((other) => other.track === c.track && other.at <= at && at < end(other))) ||
      videoAt()
    )
  }
  function splitTarget() {
    const c = chosen()
    // Jumping to a marker outside a selected caption must not send S
    // through to an unrelated main shot.
    if (!c || c.track === 'V1') return videoAt()
    return c.at <= at && at < end(c) ? c : null
  }
  const targetVideo = () => {
    const c = chosen()?.track.startsWith('V') ? chosen() : videoAt()
    return c?.gap ? null : c
  }
  const displayTracks = () =>
    tracks.filter(
      (t) =>
        ['CC', 'V1', 'A1', 'A2'].includes(t) ||
        (comicMode && t === 'A4') ||
        allTracks ||
        (t === 'A3' && !seq.demo && seq.clips.some((c) => c.track === 'A2')) ||
        seq.clips.some((c) => c.track === t)
    )
  const pictureLayers = new Map()
  const drawScope = scopes()
  let envelope
  const mix = audioPanel({
    project: () => seq,
    checkpoint,
    refresh,
    choose: () => $('audioFile').click(),
    update() {
      envelope = musicEnvelope(seq)
      $('undo').disabled = false
      $('redo').disabled = true
      for (const c of active(seq, at)) {
        const v = players.get(c.id)
        if (v) volume(v, monitorGain(seq, c, at), soundLane(c))
      }
    }
  })
  function openPane(key) {
    pane = key
    for (const tab of document.querySelectorAll('#toolbox [data-pane]')) {
      const match = tab.dataset.pane === key
      tab.setAttribute('aria-pressed', match)
      $(tab.dataset.pane + 'Pane').hidden = !match
    }
    if (key === 'sub') captions.sync()
    if (key === 'audio') mix.sync(editing())
    if (key === 'color') {
      document.body.classList.remove('collapsed')
      $('layout').setAttribute('aria-pressed', true)
      showLooks()
      if (editing() && targetVideo()) {
        selected = targetVideo().id
        section = 'grade'
        inspector()
        paintTracks()
      }
    }
    if (key === 'books') books.open()
    if (key === 'library') bin()
  }
  for (const tab of document.querySelectorAll('#toolbox [data-pane]'))
    tab.onclick = () => openPane(tab.dataset.pane)
  function chooseMany(ids, primary) {
    stop()
    multi = new Set(ids)
    selected = multi.has(primary) ? primary : (ids[0] ?? null)
    if (selected && !active(seq, at).some((c) => c.id === selected)) seek(chosen().at)
    section = 'picture'
    refresh()
  }
  function selectCue(id, e, list) {
    const group = subtitleSelection().map((c) => c.id)
    if (e.shiftKey && group.length) {
      const ids =
        list ||
        seq.clips
          .filter((c) => c.track === 'CC')
          .sort((a, b) => a.at - b.at)
          .map((c) => c.id)
      const from = ids.indexOf(selected),
        to = ids.indexOf(id)
      if (from >= 0 && to >= 0) {
        chooseMany(ids.slice(Math.min(from, to), Math.max(from, to) + 1), selected)
        return
      }
    }
    if (e.metaKey || e.ctrlKey || e.target.type === 'checkbox') {
      const set = new Set(group)
      if (set.has(id)) set.delete(id)
      else set.add(id)
      chooseMany([...set], selected)
      return
    }
    selectLayer(id)
  }
  function selectLayer(id, jump = true) {
    const c = seq.clips.find((v) => v.id === id)
    if (!c) return
    selected = id
    multi.clear()
    section = c.track.startsWith('A') ? 'audio' : pane === 'color' ? 'grade' : 'picture'
    if (jump) seek(c.at)
    refresh()
  }
  let sourceView
  const linkedPin = (pin) => pin.asset || assets.find((a) => a.visible && matches(pin, a.file))
  function pinMarks() {
    const layer = $('pinMarks')
    layer.replaceChildren()
    if (!sourceView || !pins.length) return
    const { offset, span, fps } = sourceView
    for (const pin of pins) {
      if (!current || linkedPin(pin)?.file !== current.file) continue
      const from = Math.max(offset, Math.round((pin.from * fps) / pin.fps))
      const to = Math.min(offset + span, Math.round((pin.to * fps) / pin.fps))
      if (from >= to) continue
      const mark = node('i')
      mark.style.left = ((from - offset) / span) * 100 + '%'
      mark.style.width = ((to - from) / span) * 100 + '%'
      layer.append(mark)
    }
  }
  async function recall(pin, play = false) {
    const a = linkedPin(pin)
    if (!a) {
      host.pause()
      stop()
      host.dialog(
        '关联候选选段',
        '<p id="pinMissing"></p><button class="primary" id="pickPinFile">从本机选择原片</button><input type="file" id="pinFile" hidden>'
      )
      $('pinMissing').textContent = '选择 ' + pin.name + ' 即可关联同一部电影的全部选段。'
      $('pickPinFile').onclick = () => $('pinFile').click()
      $('pinFile').onchange = (e) => {
        const file = e.target.files[0]
        if (!file) return
        if (!matches(pin, file)) {
          $('pinMissing').textContent = '文件名或大小不符，请选择原始文件 ' + pin.name
          e.target.value = ''
          return
        }
        assetFor(file, { visible: true })
        $('modal').close()
        recall(pin, play)
      }
      return
    }
    mode(false, false)
    if (host.selection()?.file !== a.file) await host.load(a.file, a.demo)
    if (host.selection()?.file !== a.file || editing()) return
    host.sourceRange(pin.from / pin.fps, pin.to / pin.fps)
    if (play) host.review()
    showPins()
  }
  function showPins() {
    const box = $('pins')
    $('libraryPane').classList.toggle('hasPins', !!pins.length)
    box.replaceChildren()
    $('pinCount').textContent = pins.length
    if (!pins.length) {
      const hint = node('p', 'note')
      hint.append('选好入点和出点，按 ', node('kbd', '', 'B'), ' 收藏到这里。')
      box.append(hint)
    }
    for (const pin of pins) {
      const row = node('div', 'pinRow')
      const a = linkedPin(pin)
      const launch = button('', pin.name, () => recall(pin))
      launch.append(
        node('strong', '', (a ? '' : '待关联 · ') + (pin.label || pin.name)),
        node('span', 'mono', timecode(pin.from, pin.fps) + ' → ' + timecode(pin.to, pin.fps))
      )
      const play = button('', '聚焦并循环回看', () => recall(pin, true))
      icon(play, 'play')
      const edit = button('', '命名候选选段', () => {
        host.pause()
        stop()
        host.dialog(
          '命名候选选段',
          '<form id="pinForm"><input id="pinLabel" maxlength="64" aria-label="候选选段名称"><button class="primary">保存名称</button></form>'
        )
        $('pinLabel').value = pin.label
        $('pinLabel').placeholder = pin.name
        $('pinForm').onsubmit = (e) => {
          e.preventDefault()
          pin.label = $('pinLabel').value.trim()
          dirty = true
          $('modal').close()
          showPins()
        }
        $('pinLabel').select()
      })
      icon(edit, 'type')
      const remove = button('', '移除收藏', () => {
        pins.splice(pins.indexOf(pin), 1)
        dirty = true
        showPins()
      })
      icon(remove, 'close')
      row.append(launch, play, edit, remove)
      box.append(row)
    }
    pinMarks()
  }
  $('pinHere').onclick = $('pin').onclick = () => {
    const data = host.selection()
    if (!data || !current?.range) return toast('先选择一部本地影片')
    const [from, to] = current.range
    if (pins.some((p) => linkedPin(p) === current && p.from === from && p.to === to))
      return toast('已收藏这个选段')
    if (pins.length >= 500) return toast('选段夹已满，请先移除不需要的收藏。')
    pins.unshift({
      asset: current,
      name: current.file.name,
      size: current.file.size,
      label: '',
      from,
      to,
      fps: data.info.fps
    })
    dirty = true
    openPane('library')
    showPins()
    $('pins').scrollTop = 0
    toast('已收藏选段。可命名或循环回看，保存工程时一并保留。')
  }
  showPins()
  function layerPoint(track, seconds) {
    const limit = duration()
    let pos = at
    const n = Math.max(1, Math.round(seq.fps * seconds))
    const neighbors = seq.clips.filter((c) => c.track === track).sort((a, b) => a.at - b.at)
    for (const other of neighbors) {
      if (end(other) <= pos) continue
      if (other.at > pos) return { at: pos, len: Math.min(n, other.at - pos) }
      pos = end(other)
    }
    if (pos >= limit) return null
    return { at: pos, len: Math.min(n, limit - pos) }
  }
  async function ready() {
    if (editing() && mainCuts(seq).length) {
      stop()
      return true
    }
    return await add('V1')
  }
  async function addText(track, style = 0) {
    if (!(await ready())) return
    const place = layerPoint(track, track === 'CC' ? 2.5 : 3)
    if (!place) {
      const c = active(seq, at).find((v) => v.track === track)
      if (c) selectLayer(c.id)
      toast('当前轨道已占用，可缩短已有片段或移动播放头。')
      return
    }
    document.body.classList.remove('collapsed')
    $('layout').setAttribute('aria-pressed', true)
    const c = textEntry(
      ++uid,
      track,
      place.at,
      place.len,
      track === 'CC' ? '输入字幕' : ['片名', '第一章', '文字说明', 'CLIP STUDIO', '序章'][style],
      style
    )
    checkpoint()
    anchorCaption(seq, c)
    seq.clips.push(c)
    selected = c.id
    at = c.at
    openPane(track === 'CC' ? 'sub' : 'art')
    refresh()
    ensureVisible()
    $('layerText').focus({ preventScroll: true })
    $('layerText').select()
  }
  $('quickCC').onclick = $('addCC').onclick = () => addText('CC')
  $('quickText').onclick = () => addText('T1')
  titleStyles.forEach((s, i) => {
    const el = button('', '添加' + s.name, () => addText('T1', i))
    el.append(
      node('span', '', s.name),
      node('em', '', ['TITLE', 'CHAPTER', 'NOTE', 'CREDIT', 'INSCRIPTION'][i])
    )
    $('titleForms').append(el)
  })
  async function addImage(a) {
    if (!(await ready())) return
    if (!a.width || !a.height) {
      try {
        Object.assign(a, await pageSize(a.file))
      } catch (e) {
        toast(e.message)
        return
      }
    }
    const place = layerPoint('G1', 4)
    if (!place) return toast('图片轨已占用，请先移动播放头。')
    checkpoint()
    document.body.classList.remove('collapsed')
    $('layout').setAttribute('aria-pressed', true)
    const c = {
      id: ++uid,
      track: 'G1',
      asset: a.id,
      ...place,
      scale: 28,
      opacity: 100,
      x: 94,
      y: 8,
      enter: 0,
      leave: 0
    }
    seq.clips.push(c)
    selected = c.id
    at = c.at
    openPane('art')
    refresh()
    ensureVisible()
  }
  $('openPicture').onclick = $('addPicture').onclick = () => $('pictureFile').click()
  function showLooks() {
    const v = targetVideo(),
      asset = editing() && v ? assets[v.asset] : current
    const img = asset?.images[Math.floor(asset.images.length / 2)] || (asset?.demo ? poster(asset.name) : '')
    const box = $('looks')
    delete box.dataset.src
    box.replaceChildren()
    for (const [i, [title, params]] of looks.entries()) {
      const el = button('', '应用' + title, () => applyLook(i))
      const swatch = node('span')
      if (img) swatch.style.backgroundImage = 'url("' + img + '")'
      el.append(swatch, node('b', '', title))
      box.append(el)
    }
    updateLook()
  }
  function updateLook() {
    const v = targetVideo()
    ;[...$('looks').children].forEach((el, i) => {
      const style = looks[i][1]
      el.setAttribute(
        'aria-pressed',
        !!(v && editing() && adjustments.every(([k]) => (v[k] || 0) === (style[k] || 0)))
      )
    })
    $('matchLook').hidden = !editing() || mainCuts(seq).length < 2
    $('original').disabled = !editing() || !v || !hasGrade(v)
  }
  async function applyLook(i) {
    if (!(await ready())) return
    const v = targetVideo()
    if (!v) return toast('请选择一个画面片段')
    if (i !== undefined) {
      checkpoint()
      setLook(v, looks[i][1])
    }
    selected = v.id
    if (at < v.at || at >= end(v)) at = v.at
    section = 'grade'
    openPane('color')
    refresh()
  }
  $('adjust').onclick = () => applyLook()
  $('matchLook').onclick = () => {
    const v = targetVideo()
    if (!v) return
    checkpoint()
    mainCuts(seq)
      .filter((c) => !c.gap)
      .forEach((c) => setLook(c, v))
    refresh()
    toast('已同步到全部主镜头')
  }
  $('original').onpointerdown = (e) => {
    e.currentTarget.setPointerCapture(e.pointerId)
    comparing = true
    sync(true)
  }
  $('original').onlostpointercapture = () => {
    comparing = false
    sync(true)
  }
  for (const [value, label] of ratios) $('ratio').append(new Option(label, value))
  $('ratio').onchange = (e) => {
    stop()
    checkpoint()
    seq.ratio = e.target.value
    // A social frame should start filled. The shot inspector can letterbox it.
    for (const c of mainCuts(seq)) c.fill = seq.ratio !== 'source'
    refresh()
  }
  $('safeArea').onclick = () => {
    $('guides').hidden = !$('guides').hidden
    $('safeArea').setAttribute('aria-pressed', !$('guides').hidden)
    sync(true)
  }
  function importCues(track) {
    stop()
    const shot = targetVideo()?.track === 'V1' ? targetVideo() : videoAt()?.gap ? null : videoAt()
    const asset = shot && assets[shot.asset]
    host.dialog(
      '导入合成字幕',
      '<p id="subName"></p><label class="row">对齐方式<select id="syncMode"><option value="timeline">合成时间码</option><option value="source">选中镜头的原片时间码</option></select></label><p id="subReport"></p><button id="putCues" class="primary">导入字幕</button>'
    )
    $('subName').textContent = track.name + ' · ' + track.cues.length + ' 句'
    $('syncMode').options[1].disabled = !shot || !!shot.still
    let list, existing
    function preview() {
      const source = $('syncMode').value === 'source'
      const start = source ? shot.at : 0,
        span = source ? shot.len : duration()
      list = inRange(track, source ? (asset.offset || 0) + shot.src : 0, span, seq.fps, start)
      existing = seq.clips.filter((c) => c.track === 'CC' && end(c) > start && c.at < start + span)
      const valid = list.length > 0 && seq.clips.length - existing.length + list.length <= 6000
      $('subReport').textContent = !list.length
        ? '没有落在这段时间内的字幕，请更换对齐方式。'
        : !valid
          ? '字幕数量过多，请缩短选段。'
          : '将剪入 ' +
            list.length +
            ' 句。' +
            (existing.length ? '该范围内 ' + existing.length + ' 条旧字幕将被替换，可撤销。' : '')
      $('putCues').disabled = !valid
    }
    $('syncMode').onchange = preview
    preview()
    $('putCues').onclick = () => {
      checkpoint()
      const removed = new Set(existing)
      seq.clips = seq.clips.filter((c) => !removed.has(c))
      const additions = list.map((cue) => textEntry(++uid, 'CC', cue.at, cue.len, cue.text))
      for (const c of additions) anchorCaption(seq, c)
      seq.clips.push(...additions)
      at = additions[0].at
      selected = additions[0].id
      $('modal').close()
      captions.resetSearch()
      openPane('sub')
      refresh()
      ensureVisible()
    }
  }
  function applyShift(draft, jump = true) {
    if (draft.error) return toast(draft.error)
    stop()
    checkpoint()
    seq.clips = draft.clips
    if (!draft.moved.some((c) => c.id === selected)) selected = draft.moved[0].id
    if (draft.moved.length > 1) multi = new Set(draft.moved.map((c) => c.id))
    if (jump) at = chosen().at
    refresh()
    ensureVisible()
  }
  $('shiftCC').onclick = () => {
    if (!seq.clips.some((c) => c.track === 'CC')) return toast('请先添加字幕')
    stop()
    timingDialog({
      p: seq,
      items: subtitleSelection(),
      at,
      dialog: host.dialog,
      commit(draft) {
        $('modal').close()
        applyShift(draft)
        toast('已调整 ' + (draft.moved.length + Number(!!draft.neighbor)) + ' 条字幕，其他轨道保持原位。')
      }
    })
  }
  $('clearCC').onclick = () => chooseMany([], null)
  $('batchEarlier').onclick = () => move(-1)
  $('batchLater').onclick = () => move(1)
  $('addGap').onclick = () => {
    stop()
    gapDialog({
      p: seq,
      at,
      currentId: uid,
      lane: chosen()?.track,
      dialog: host.dialog,
      commit(draft, point) {
        checkpoint()
        seq.clips = draft.clips
        uid = draft.uid
        if (draft.gap) selected = draft.gap.id
        at = point
        $('modal').close()
        refresh()
        ensureVisible()
        toast('已插入空段，可撤销。')
      }
    })
  }
  $('markPoint').onclick = () => {
    stop()
    markerDialog({
      p: seq,
      at,
      seek,
      dialog: host.dialog,
      save(list) {
        checkpoint()
        seq.markers = list
        $('modal').close()
        refresh()
      }
    })
  }
  function pace(atFrame, fromGuide) {
    stop()
    paceDialog({
      p: seq,
      at: atFrame,
      dialog: host.dialog,
      back: fromGuide ? () => guide.open(seq, at, assets, fromGuide) : null,
      apply(plan) {
        checkpoint()
        seq = plan.project
        at = plan.map(at)
        refresh()
        seek(at)
        toast('节奏已调整 · ' + plan.shots + ' 镜 · ' + plan.cc + ' 句 · 可撤销')
      }
    })
  }
  $('bookPace').onclick = () => pace(at)
  const guide = shotGuide({
    pace,
    dialog: host.dialog,
    select(id, frame, bySection) {
      seek(frame)
      if (id != null) selectLayer(id, false)
      if (bySection) focusSection()
    }
  })
  $('shotGuide').onclick = () => {
    stop()
    guide.open(seq, at, assets)
  }
  const review = reviewPanel({
    assets,
    project: () => seq,
    frame: () => at,
    duration,
    dialog: host.dialog,
    checkpoint,
    seek,
    replay: replayPoint,
    stop,
    notify: toast,
    downloadText
  })
  function markRuler() {
    review.sync()
    guide.refresh(seq)
    const layer = $('markers')
    layer.replaceChildren()
    const total = duration()
    for (const mark of seq.markers || []) {
      if (mark.at >= total) continue
      const el = button('', mark.name + ' · ' + tc(mark.at), () => seek(mark.at))
      el.style.left = (100 * mark.at) / total + '%'
      el.ondblclick = () => $('markPoint').click()
      layer.append(el)
    }
  }

  const analysis = []
  // During a multi-file restore reuse the decoder worker between assets.
  // Bound parallelism, particularly on laptops with few hardware decoders.
  const limit = navigator.hardwareConcurrency >= 4 ? 2 : 1
  let analyzing = 0
  function pump(idle) {
    if (!analysis.length || analyzing >= limit) {
      idle?.terminate()
      return
    }
    analyzing++
    const a = analysis.shift(),
      w = idle || makeWorker()
    function finish(ok) {
      a.wavePending = false
      a.previewReady = ok
      if (editing() && !drag) refreshAsset(a)
      analyzing--
      if (!ok) w.terminate()
      pump(ok ? w : null)
    }
    w.onerror = () => finish(false)
    w.onmessage = ({ data }) => {
      if (data.thumbnail) {
        ;(a.thumbnails ??= []).push(data.thumbnail)
        a.images.push(URL.createObjectURL(data.thumbnail))
        if (a.images.length === 1 && editing() && !drag) refreshAsset(a)
      }
      if (data.peaks) {
        a.peaks = data.peaks
        a.peakSpan = data.peakSpan
        if (data.partial && editing() && !drag) refreshAsset(a)
      }
      if (data.done || data.error) {
        // Updating the entire media pool for every file resets lazy covers,
        // focus and scroll. Swap only the artwork inside the affected tile.
        const img = $('assets').querySelector('[data-asset="' + a.id + '"] .thumb')
        if (img && a !== draggedAsset && (a.peaks || a.images.length)) {
          img.replaceWith(tile(a).querySelector('.thumb'))
        }
        finish(!!data.done)
      }
    }
    w.postMessage({
      asset: { file: a.file, take: a.take },
      start: a.start,
      duration: a.durationForCache || a.duration,
      images: !a.music && !a.demo
    })
  }
  function cache(asset) {
    if (asset.analyzed) return
    asset.analyzed = true
    asset.wavePending = true
    asset.durationForCache ??= asset.duration
    analysis.push(asset)
    pump()
  }
  function assetFor(file, info = {}) {
    let item = assets.find((a) => a.file === file)
    if (!item) {
      item = {
        id: assets.length,
        name: file.name,
        file,
        url: URL.createObjectURL(file),
        images: [],
        start: 0,
        visible: true
      }
      assets.push(item)
    }
    Object.assign(item, info)
    if (item.demo && !item.analyzed && waves.has(item.name)) {
      item.peaks = Uint8Array.from(atob(waves.get(item.name)), (byte) => byte.charCodeAt(0))
      item.durationForCache = item.duration
      item.analyzed = true
      if (!item.music) item.images = [poster(item.name)]
    }
    return item
  }
  let startup,
    allTracks = false,
    repeat = false,
    dirty = false
  const blank = () => ({
    name: '未命名工程',
    fps: 24,
    width: 1920,
    height: 1080,
    clips: [],
    muted: {},
    solo: null
  })
  function heading() {
    $('projectName').textContent = seq.name || '未命名工程'
    $('demoTag').hidden = !seq.demo
    $('reelTools').hidden = !editing() || !seq.script || !seq.clips.some((c) => c.albumRank)
    $('pinHere').disabled = $('pin').disabled = !current
    $('project').title = (seq.name || '未命名工程') + ' · 工程管理'
  }
  function startClean() {
    startup?.abort()
    startup = null
    stop()
    seq = blank()
    at = 0
    selected = null
    multi.clear()
    current = null
    preferredTrack = 'A2'
    captions.load(null)
    $('findAsset').value = ''
    $('magnify').max = 48
    $('magnify').value = 1
    $('lines').style.width = '100%'
    $('noMedia').hidden = false
    host.empty()
    mode(comicMode)
    openPane(comicMode ? 'books' : 'library')
  }
  let comicMode = false
  function startComic() {
    comicMode = true
    $('comicLink').hidden = true
    startClean()
  }
  $('comicStart').onclick = (e) => e.stopPropagation()
  $('startBook').onclick = () => $('bookFile').click()
  $('startVoice').onclick = () => $('recordVoice').click()
  $('startProject').onclick = () => {
    projectMenu()
    $('projectFile').click()
  }
  // Abort the sample immediately when a visitor starts their own project.
  // A late network response must never replace a local edit or a recording.
  function leaveLoading() {
    if (startup && !startup.signal.aborted) startClean()
  }
  $('reelLoading').onclick = (e) => e.stopPropagation()
  $('reelSkip').onclick = startClean
  $('reelPlay').onclick = () => {
    if (!editing()) mode(true)
    seek(0)
    play()
  }
  $('reelRecord').onclick = () => {
    if (!editing()) mode(true)
    seek(0)
    multi.clear()
    selected = mainCuts(seq)[0]?.id ?? null
    refresh()
    $('recordVoice').click()
  }
  $('reelSwap').onclick = () => $('reelPages').click()
  $('reelPages').onchange = async (e) => {
    let files = [...e.target.files]
    e.target.value = ''
    if (!files.length) return
    stop()
    host.pause()
    const target = seq
    const originals = files
    let meter, archive
    if (files.some(isZip)) {
      archive = mainCuts(seq).length ? await readAlbum(host, files) : { files: await readKit(host, files) }
      if (!archive?.files) return
      files = archive.files
      meter = $('kitMeter')
    }
    if (!files.some((f) => isBook(f) || isImage(f))) {
      if (meter) $('modal').close()
      return toast('请选择本机书籍或图片。')
    }
    if (!mainCuts(seq).length) {
      if (meter) $('modal').close()
      return books.add(files)
    }
    try {
      const { albumDialog } = await import('./album-ui.js?v=2.7.2')
      if (seq !== target || (meter ? !meter.isConnected || !$('modal').open : $('modal').open))
        return archive?.dispose?.()
      await albumDialog({
        host,
        p: seq,
        assets,
        files,
        insert: insertPages,
        releaseArchive: archive?.dispose,
        open: async () => {
          if (!archive?.dispose) return books.add(files, 'recast')
          archive.dispose()
          const shelf = await readKit(host, originals)
          if (!shelf || seq !== target) return
          $('modal').close()
          books.add(shelf, 'recast')
        },
        register: (refs) => {
          const { file, page } = refs[0]
          books.add(archive?.dispose ? Array.from(new Set(refs.map((r) => r.file))) : files, false)
          books.locate(file, page)
        }
      })
    } catch (err) {
      archive?.dispose?.()
      if (meter?.isConnected) $('modal').close()
      toast(err.message)
    }
  }
  async function startDemo(reel) {
    startup?.abort()
    const ctrl = (startup = new AbortController())
    const loading = $('reelLoading')
    const label = $('reelProgress')
    loading.hidden = false
    $('reelRetry').hidden = true
    ctrl.signal.addEventListener(
      'abort',
      () => {
        loading.hidden = true
      },
      { once: true }
    )
    let done = 0
    const progress = () => {
      label.textContent = reel.name + '  ·  准备素材 ' + done + ' / ' + reel.media.length
    }
    progress()
    try {
      const files = await Promise.all(
        reel.media.map(async ([name]) => {
          const file = await sampleFile(name, ctrl.signal)
          if (!ctrl.signal.aborted) {
            done++
            progress()
          }
          return file
        })
      )
      if (ctrl.signal.aborted) return
      const bins = files.map((file, i) => assetFor(file, reelAsset(reel, i)))
      const edit = composeReel(reel, bins, entry, (...args) => textEntry(++uid, ...args))
      seq = { ...blank(), ...edit }
      selected = mainCuts(seq)[reel.index].id
      at = reel.at
      preferredTrack = 'A3'
      current = bins[reel.index]
      loading.hidden = true
      startup = null
      mode(true)
    } catch (e) {
      if (ctrl.signal.aborted) return
      // Cancel all other downloads, but leave the local picker and retry
      // available even when one of the static files could not be reached.
      ctrl.abort()
      startup = new AbortController()
      startup.signal.addEventListener(
        'abort',
        () => {
          loading.hidden = true
        },
        { once: true }
      )
      loading.hidden = false
      label.textContent = '样片未加载完，可直接导入本地素材'
      $('reelRetry').hidden = false
      $('reelRetry').onclick = () => startDemo(reel)
    }
  }
  function isAvailable(a) {
    return (
      a.visible &&
      (!a.demo || a.name === 'Afterglow.mp4' || seq.demo || seq.clips.some((c) => c.asset === a.id))
    )
  }
  let draggedAsset = null,
    pendingDrop = false
  const targetLine = node('div', 'dropPoint')
  function stopAsset() {
    draggedAsset = null
    targetLine.remove()
    $('lines').querySelector('.dropTarget')?.classList.remove('dropTarget')
  }
  const books = pageShelf({
    imports,
    project: () => seq,
    stop,
    host,
    toast,
    openPane,
    canDrop: () => editing() && !pendingDrop,
    drag(e, refs, seconds, motion) {
      stop()
      draggedAsset = { refs, seconds, motion }
      e.dataTransfer.effectAllowed = 'copy'
      e.dataTransfer.setData('application/x-clip-asset', 'pages')
    },
    dropEnd: stopAsset,
    leaveLoading,
    slots: (first, count, sound) => pictureSlots(seq, assets, first, count, sound),
    cursor: () => at,
    insert: insertPages
  })
  async function insertPages(
    refs,
    {
      dest,
      fps = seq.fps,
      format,
      len,
      lengths,
      motion = 'still',
      matte,
      index,
      point = at,
      first: slot,
      keepSound,
      valid = () => true
    }
  ) {
    const before = seq
    const fresh = dest === 'new' || dest === 'voice'
    const replace = dest === 'gap'
    const recast = dest === 'recast'
    const main = recast || fresh || replace || dest === 'insert' || dest === 'append'
    const lane = main ? 'V1' : dest
    let base = fresh ? blank() : structuredClone(seq)
    const mapping = recast ? pictureSlots(base, assets, slot, refs.length, keepSound) : null
    if (mapping?.conflict) throw Error(mapping.conflict)
    if (replace) base.clips = base.clips.filter((c) => c.track !== 'V1')
    if (fresh && seq.script && (dest === 'voice' || !before.demo || !sampleScript(seq.script)))
      base.script = seq.script
    if (dest === 'voice') {
      base.clips = structuredClone(seq.clips.filter((c) => c.track === 'A4'))
      if (seq.levels?.A4 !== undefined) base.levels = { A4: seq.levels.A4 }
      if (seq.muted.A4) base.muted.A4 = true
    }
    const cuts = mainCuts(base)
    const total = lengths ? lengths.reduce((n, v) => n + v, 0) : len * refs.length
    if (!len || !refs.length || (!recast && base.clips.length + refs.length > 6000))
      throw Error('每页至少 1 帧，工程最多 6000 个片段。')
    if (!main && nextFree(base, lane, point, total) !== point)
      throw Error(lane + ' 的目标时间已有片段。请移动播放头或缩短时长。')
    if (!main && point + total > length(base)) throw Error('叠加时间超过合成片尾。请缩短时长或先延长主画面。')
    if (!recast && length(base) + total > 604800 * fps) throw Error('超过工程的时长范围。')
    const first = refs[0]
    let size = await pageSize(first.file, first.page)
    if (first.crop) size = { ...size, width: size.width * first.crop[2], height: size.height * first.crop[3] }
    if (first.turn) size = { ...size, width: size.height, height: size.width }
    if (!valid() || seq !== before) throw Error('操作已取消，请重新选择。')
    if (fresh || replace) {
      if (before.demo || base.name === '未命名工程')
        base.name = first.file.name.replace(/\.[^.]+$/, '').slice(0, 80)
      base.fps = fps
      ;[base.width, base.height] = paperSize(format, size)
    }
    const pos =
      index ?? (dest === 'insert' ? cuts.findIndex((v) => v.at <= point && end(v) > point) : cuts.length)
    const start = main ? (cuts[pos]?.at ?? (cuts.length ? end(cuts.at(-1)) : 0)) : point
    let cursor = start
    const additions = refs.map(({ file, page, crop, turn, framing }, i) => {
      const span = mapping?.range[i].len ?? lengths?.[i] ?? len
      const c = {
        ...entry({ id: -1 }, lane, cursor, span),
        still: true,
        page,
        muted: true,
        enter: 0,
        leave: 0
      }
      cursor += span
      if (crop) c.crop = [...crop]
      const backing = framing?.matte || matte
      if (main && backing && backing !== 'black') c.matte = backing
      if (recast && framing) albumCamera(c, framing)
      else if (main) applyCamera(c, motion)
      else if (lane === 'G1') Object.assign(c, { scale: 28, x: 94, y: 8 })
      if (turn) turnToFit(c, turn, dimensions(base), knownSize(file, page))
      return c
    })
    if (recast) {
      base = replacePictures(base, mapping, additions, keepSound, () => ++uid)
      if (before.demo) base.name = (before.name + ' · 换画').slice(0, 80)
    } else if (main) {
      cuts.splice(pos < 0 ? cuts.length : pos, 0, ...additions)
      pack(cuts)
      if (refs.some((r) => r.section)) base.markers = pageMarkers(base.markers, refs, additions)
      followShots(base, before)
    }
    if (!recast) base.clips.push(...additions)
    if (!validLanes(base)) throw Error('与现有片段发生重叠，请先调整字幕或选择其他位置。')
    stop()
    host.pause()
    startup?.abort()
    checkpoint(true)
    if (fresh) {
      if (before.demo) for (const a of assets) if (a.demo) a.visible = false
      if (before.demo) pins.length = 0
      current = null
      captions.load(null)
      host.empty()
      $('findAsset').value = ''
      $('magnify').max = 48
      $('magnify').value = 1
      $('lines').style.width = '100%'
    }
    const seen = new Map()
    function register(ref) {
      if (!seen.has(ref.file)) {
        const dimensions = knownSize(ref.file, ref.page)
        const item = assetFor(ref.file, {
          ...(ref.book ? { book: ref.book, pages: ref.pages } : { image: true }),
          ...(dimensions
            ? {
                width: ref.book ? Math.min(16384, dimensions.width) : dimensions.width,
                height: ref.book ? Math.min(16384, dimensions.height) : dimensions.height
              }
            : {}),
          duration: 1,
          audio: false,
          visible: true
        })
        seen.set(ref.file, item.id)
      }
      return seen.get(ref.file)
    }
    for (const [i, ref] of refs.entries()) {
      if (ref.file.pair) {
        const [left, right] = ref.parts
        additions[i].asset = register(left)
        additions[i].page = left.page
        additions[i].spread = { asset: register(right), page: right.page, ...ref.file.join }
      } else if (ref.file.originalPage) {
        additions[i].asset = register({ ...ref, file: ref.file.originalPage })
        additions[i].gutter = { ...ref.file.gutter }
      } else additions[i].asset = register(ref)
    }
    seq = base
    selected = additions[0].id
    multi.clear()
    at = additions[0].at
    section = 'picture'
    document.body.classList.remove('collapsed')
    $('layout').setAttribute('aria-pressed', true)
    openPane('books')
    mode(true)
    ensureVisible()
  }
  function placeAsset(e) {
    const a = draggedAsset
    const rect = $('lines').getBoundingClientRect()
    const point = clamp(
      Math.round(((e.clientX - rect.left) * duration()) / rect.width),
      0,
      Math.max(0, duration() - 1)
    )
    const key = e.target.closest('.lane')?.dataset.lane
    const lane = a.refs
      ? ['V2', 'G1'].includes(key)
        ? key
        : 'V1'
      : a.image
        ? 'G1'
        : a.music
          ? key === 'A2' || key === 'A3' || key === 'A4'
            ? key
            : preferredTrack
          : key === 'V2'
            ? 'V2'
            : 'V1'
    const cuts = mainCuts(seq)
    const index = cuts.filter((c) => c.at + c.len / 2 < point).length
    const start = lane === 'V1' ? (cuts[index]?.at ?? (cuts.length ? end(cuts.at(-1)) : 0)) : point
    const y = $('lines').querySelector('.lane.' + lane)
    $('lines').querySelector('.dropTarget')?.classList.remove('dropTarget')
    y?.classList.add('dropTarget')
    targetLine.style.left = (start / Math.max(1, duration())) * 100 + '%'
    if (!targetLine.isConnected) $('lines').append(targetLine)
    return { index, start, lane }
  }
  $('sequence').ondragover = (e) => {
    if (!draggedAsset) return
    e.preventDefault()
    e.stopPropagation()
    e.dataTransfer.dropEffect = 'copy'
    placeAsset(e)
  }
  $('sequence').ondrop = async (e) => {
    if (!draggedAsset || pendingDrop) return
    e.preventDefault()
    e.stopPropagation()
    const a = draggedAsset
    const { index, start, lane } = placeAsset(e)
    stopAsset()
    seek(start)
    pendingDrop = true
    try {
      if (a.refs) {
        try {
          const shots = mainCuts(seq)
          if (lane === 'V1' && (seq.demo || (shots.length === 1 && shots[0].gap))) return books.options()
          const dest = !shots.length ? 'new' : lane === 'V1' ? 'insert' : lane
          await insertPages(a.refs, {
            dest,
            index,
            point: start,
            format: '3840x2160',
            len: Math.max(1, Math.round(a.seconds * seq.fps)),
            motion: a.motion
          })
        } catch (e) {
          toast(e.message)
        }
        return
      }
      if (a.music) {
        await insertAudio(a, lane)
        return
      }
      if (a.image) {
        await addImage(a)
        return
      }
      if (host.selection()?.file !== a.file) {
        toast('正在准备选段…')
        await host.load(a.file, a.demo)
        if (host.selection()?.file !== a.file) {
          toast('请在选片页检查影片或连接本地引擎。')
          return
        }
        await a.pendingSubs
      }
      await add(lane, index)
    } finally {
      pendingDrop = false
    }
  }
  const pendingPosters = new Set()
  let makingPoster = false
  const observePosters = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        const a = assets[entry.target.dataset.asset]
        if (entry.isIntersecting && entry.target.isConnected && !a.probed) pendingPosters.add(a)
        else pendingPosters.delete(a)
      }
      nextPoster()
    },
    { root: $('assets'), rootMargin: '90px' }
  )
  function nextPoster() {
    if (makingPoster) return
    for (const a of pendingPosters) {
      pendingPosters.delete(a)
      if (a === current || a.probed || a.images.length || !isAvailable(a) || a.analyzed) continue
      a.probed = true
      makingPoster = true
      const worker = makeWorker()
      const timer = setTimeout(done, 9000)
      function done() {
        clearTimeout(timer)
        worker.terminate()
        makingPoster = false
        const old = $('assets').querySelector('[data-asset="' + a.id + '"]')
        if (old && a !== draggedAsset && a !== current) old.replaceWith(tile(a))
        nextPoster()
      }
      worker.onmessage = ({ data }) => {
        if (data.info && !a.width) Object.assign(a, data.info)
        if (data.poster) a.poster = URL.createObjectURL(data.poster)
        if (data.done || data.error) done()
      }
      worker.onerror = done
      worker.postMessage({ poster: a.file })
      break
    }
  }
  function tile(a) {
    const el = button(
      '',
      a.book
        ? '打开卷册：' + a.name
        : a.music
          ? '添加音频：' + a.name
          : a.image
            ? '添加图片：' + a.name
            : '打开素材：' + a.name,
      () => {
        if (a.book) {
          books.locate(a.file, 1)
          return
        }
        if (a.music) {
          insertAudio(a)
          return
        }
        if (a.image) {
          addImage(a)
          return
        }
        mode(false, false)
        if (host.selection()?.file !== a.file) host.load(a.file, a.demo)
        else host.resume()
      }
    )
    el.className = 'asset'
    el.dataset.asset = a.id
    el.draggable = editing() && !a.book
    el.ondragstart = (e) => {
      if (a.book || pendingDrop || !editing()) {
        e.preventDefault()
        return
      }
      stop()
      draggedAsset = a
      e.dataTransfer.effectAllowed = 'copy'
      e.dataTransfer.setData('application/x-clip-asset', String(a.id))
    }
    el.ondragend = stopAsset
    el.classList.toggle(
      'current',
      editing() ? a.id === chosen()?.asset || a.file === assets[chosen()?.asset]?.original : a === current
    )
    const img = node('span', 'thumb')
    if (a.music) {
      icon(img, 'music')
      const cv = node('canvas')
      img.append(cv)
      cv.width = 200
      cv.height = 90
      const ctx = cv.getContext('2d')
      ctx.fillStyle = '#67ceb4'
      if (a.peaks) {
        const max = Math.max(0.01, peakMax(a.peaks))
        for (let x = 0; x < 200; x += 3) {
          const peak = peakBetween(a.peaks, x / 200, (x + 3) / 200)
          const h = Math.max(2, (peak * 84) / max)
          ctx.fillRect(x, (90 - h) / 2, 2, h)
        }
      }
    } else if (a.book || a.image) {
      const thumb = node('img', 'pageThumb')
      observePage(thumb, a.file, 1)
      img.append(thumb)
    } else if (a.images.length || a.demo || a.poster)
      img.style.backgroundImage =
        'url("' + (a.images[Math.floor(a.images.length / 2)] || a.poster || poster(a.name)) + '")'
    else {
      icon(img, 'film')
      if (!a.probed && a !== current) observePosters.observe(el)
    }
    if (a.duration && !a.image && !a.book) {
      const n = Math.floor(a.duration)
      const pair = (n) => String(n).padStart(2, '0')
      img.append(
        node(
          'time',
          'mono',
          (n >= 3600 ? Math.floor(n / 3600) + ':' : '') + pair(Math.floor(n / 60) % 60) + ':' + pair(n % 60)
        )
      )
    }
    if (a.subtitles?.length || a.sidecars?.length) img.append(node('i', 'mediaTag', 'CC'))
    const desc = node('span', 'description')
    const info = a.book
      ? a.pages + ' 页'
      : a.take
        ? '口播'
        : a.music
          ? '音频'
          : a.image
            ? '图片'
            : a.width
              ? a.width + ' × ' + a.height
              : '视频'
    const label = node('strong', '', a.name)
    icon(label, a.book ? 'book' : a.take ? 'mic' : a.music ? 'music' : a.image ? 'picture' : 'film')
    desc.append(label, node('em', '', info))
    el.append(img, desc)
    return el
  }
  function bin() {
    if (draggedAsset) return
    releaseThumbs($('assets'))
    releaseThumbs($('graphics'))
    observePosters.disconnect()
    pendingPosters.clear()
    const items = assets.filter(isAvailable)
    $('assetCount').textContent = items.length
    $('findAsset').hidden = items.length < 7
    const q = $('findAsset').hidden ? '' : $('findAsset').value.toLowerCase()
    $('assets').replaceChildren(...items.filter((a) => a.name.toLowerCase().includes(q)).map(tile))
    $('graphics').replaceChildren(...items.filter((a) => a.image).map(tile))
    if (!items.length) $('assets').append(node('p', 'note', '在本机打开影片，或导入文件夹匹配同名字幕。'))
    else if (!$('assets').children.length) $('assets').append(node('p', 'note', '没有匹配的素材'))
    heading()
  }
  $('findAsset').oninput = bin
  $('gridView').onclick = () => {
    const list = $('assets').classList.toggle('list')
    icon($('gridView'), list ? 'grid' : 'list')
  }
  $('showTracks').onclick = () => {
    allTracks = !allTracks
    $('showTracks').setAttribute('aria-pressed', allTracks)
    refresh()
  }
  $('layout').onclick = () => {
    const hide = document.body.classList.toggle('collapsed')
    $('layout').setAttribute('aria-pressed', !hide)
  }
  $('resizeTracks').onpointerdown = (e) => {
    const origin = $('sequence').offsetHeight
    const line = e.currentTarget
    line.setPointerCapture(e.pointerId)
    line.onpointermove = (m) => {
      const height = clamp(origin + e.clientY - m.clientY, 230, $('compose').clientHeight - 245)
      $('compose').style.setProperty('--trackHeight', height + 'px')
    }
    line.onlostpointercapture = () => (line.onpointermove = null)
  }
  $('resizeTracks').ondblclick = () => $('compose').style.removeProperty('--trackHeight')
  $('shuttle').oninput = (e) => seek(+e.target.value)
  $('repeat').onclick = () => {
    repeat = !repeat
    $('repeat').setAttribute('aria-pressed', repeat)
  }
  function loadSource(file, info, demo) {
    current = file
      ? assetFor(file, {
          audio: info.audio,
          width: info.width,
          height: info.height,
          demo,
          duration: info.seconds
        })
      : null
    bin()
    $('noMedia').hidden = true
    showPins()
    const pending = captions.load(current)
    if (current) current.pendingSubs = pending
    const saved = current?.range
    return saved
  }
  function remember(a, b, autoOut, offset, span, fps) {
    if (current && b > a) current.range = [a, b, autoOut]
    if (sourceView?.offset !== offset || sourceView?.span !== span || sourceView?.current !== current) {
      sourceView = { offset, span, fps, current }
      pinMarks()
    }
  }
  function thumb(frame) {
    if (!current || current.images.length || current.demo || !frame) return
    const item = current,
      cv = document.createElement('canvas')
    cv.width = 160
    cv.height = 90
    cv.getContext('2d').drawImage(frame, 0, 0, 160, 90)
    cv.toBlob((blob) => {
      if (blob && !item.images.length) {
        item.images.push(URL.createObjectURL(blob))
        bin()
      }
    }, 'image/jpeg')
  }
  function mode(edit, auto = true) {
    host.pause()
    stop()
    if (!edit) {
      players.forEach(dispose)
      players.clear()
      for (const layer of pictureLayers.values()) {
        layer.matte?.remove()
        layer.remove()
      }
      pictureLayers.clear()
    }
    $('trim').hidden = edit
    const changed = editing() !== edit
    document.body.classList.toggle('cutting', edit)
    $('deliver').hidden = !edit
    $('open').classList.toggle('primary', !edit)
    $('open').classList.toggle('secondary', edit)
    if (changed) captions.resetSearch()
    $('compose').hidden = !edit
    $(edit ? 'compose' : 'trim').prepend($('pool'))
    $('fileStats').hidden = !edit
    $('trimTab').setAttribute('aria-pressed', !edit)
    $('editTab').setAttribute('aria-pressed', edit)
    $('footKeys').innerHTML = edit
      ? '<kbd>Space</kbd>播放 <kbd>S</kbd>分割 <kbd>D</kbd>复制 <kbd>Delete</kbd>删除 <kbd>Ctrl / ⌘ Z</kbd>撤销'
      : sourceKeys
    bin()
    if (edit) refresh()
    else if (auto) {
      if (current && host.selection()?.file !== current.file) host.load(current.file, current.demo)
      else host.resume()
    }
    if (!edit) showPins()
    if (pane === 'sub') captions.sync()
    if (pane === 'audio') mix.sync(edit)
    if (pane === 'color') showLooks()
    for (const label of document.querySelectorAll('.insertNote')) label.hidden = edit
  }
  $('trimTab').onclick = () => mode(false)
  // Keep the source viewer independent of the program playhead. Match a
  // particular shot to its original file only on an explicit request.
  async function matchSource() {
    const shot = targetVideo()
    if (!shot || shot.gap) return
    const a = assets[shot.asset],
      file = a.original || a.file
    if (shot.still) return books.locate(a.file, shot.page)
    const from = shot.src + (a.original ? a.offset || 0 : 0)
    const to = from + shot.len / seq.fps
    const cursor = from + clamp(at - shot.at, 0, shot.len - 1) / seq.fps
    mode(false, false)
    if (host.selection()?.file !== file) await host.load(file, a.demo)
    if (host.selection()?.file === file && !editing()) host.sourceRange(from, to, cursor)
  }
  $('editTab').onclick = () => (seq.clips.length || (comicMode && !current) ? mode(true) : add('V1'))
  $('addCut').onclick = () => add('V1')
  $('overlay').onclick = () => add('V2')
  function snapshot(withBin = false) {
    return {
      seq: structuredClone(seq),
      selected,
      multi: [...multi],
      at,
      ...(withBin
        ? {
            visible: assets.filter((a) => a.visible).map((a) => a.id),
            pins: pins.map((p) => ({ ...p })),
            current
          }
        : {})
    }
  }
  function checkpoint(withBin = false) {
    past.push(snapshot(withBin))
    if (past.length > 80) past.shift()
    future.length = 0
    dirty = true
  }
  function history(from, to) {
    if (!from.length) return
    stop()
    const state = from.pop()
    to.push(snapshot(!!state.visible))
    if (state.visible) {
      const ids = new Set(state.visible)
      for (const a of assets) a.visible = ids.has(a.id)
      pins.splice(0, pins.length, ...state.pins)
      showPins()
      current = state.current
      if (host.selection()?.file !== current?.file) {
        host.empty()
        captions.load(current)
      }
    }
    seq = state.seq
    selected = state.selected
    multi = new Set(state.multi || [])
    dirty = true
    at = state.at
    if (!seq.clips.length && !current) {
      mode(comicMode)
      return
    }
    if (!editing()) mode(true)
    else {
      bin()
      refresh()
    }
  }
  $('undo').onclick = () => history(past, future)
  $('redo').onclick = () => history(future, past)
  function entry(a, track, pos, len, src = 0) {
    const overlay = track === 'V2'
    return {
      id: ++uid,
      asset: a.id,
      track,
      at: pos,
      len,
      src,
      gain: 100,
      muted: false,
      fadeIn: 0,
      fadeOut: 0,
      scale: overlay ? 32 : 100,
      x: overlay ? 94 : 50,
      y: overlay ? 10 : 50,
      opacity: 100
    }
  }
  async function add(track, index) {
    if (adding) return false
    const data = host.selection()
    if (!data) {
      toast('请先选择视频')
      return false
    }
    if (track === 'V2' && !mainCuts(seq).length) {
      toast('请先把选段加入主画面，再叠加画中画')
      return false
    }
    host.pause()
    stop()
    adding = true
    try {
      let { file, src, seconds, info, sound } = data
      if (data.extract) {
        file = await data.extract()
        src = 0
      }
      let a = assetFor(file, {
        width: info.width,
        height: info.height,
        audio: info.audio,
        duration: data.extract ? seconds : info.seconds
      })
      if (a.analyzed && (src < a.start || src + seconds > a.start + a.durationForCache + 0.001)) {
        a = {
          ...a,
          id: assets.length,
          images: [],
          thumbnails: [],
          previewReady: false,
          peaks: null,
          visible: false,
          analyzed: false
        }
        assets.push(a)
      }
      if (data.extract) {
        a.visible = false
        a.original = data.file
        a.offset = data.src
      }
      if (!a.analyzed) {
        a.start = a.duration <= 90 ? 0 : src
        a.durationForCache = a.duration <= 90 ? a.duration : seconds
        cache(a)
      }
      checkpoint()
      const cuts = mainCuts(seq)
      if (!cuts.length) {
        seq.fps = info.fps
        seq.width = info.width
        seq.height = info.height
      }
      const frames = Math.max(1, Math.round(seconds * seq.fps))
      const pos = track === 'V1' ? (cuts.length ? end(cuts.at(-1)) : 0) : nextFree(seq, track, at, frames)
      const clip = entry(a, track, pos, frames, src)
      clip.muted = !sound || track === 'V2'
      clip.fill = track === 'V1' && !!seq.ratio && seq.ratio !== 'source'
      seq.clips.push(clip)
      if (track === 'V1' && index !== undefined && index < cuts.length) {
        reorder(clip, index)
        followShots(seq, past.at(-1).seq)
        if (!validLanes(seq)) {
          history(past, future)
          future.length = 0
          refresh()
          toast('字幕位置冲突，请先移动字幕。')
          return false
        }
      }
      const sub = captions.on()
      if (track === 'V1' && sub) {
        const cues = inRange(sub, data.src, frames, seq.fps, clip.at)
        const occupied = seq.clips.filter((c) => c.track === 'CC').sort((a, b) => a.at - b.at)
        let skipped = 0,
          i = 0
        for (const { at: point, len, text } of cues) {
          while (occupied[i] && end(occupied[i]) <= point) i++
          if (seq.clips.length >= 6000 || occupied[i]?.at < point + len) {
            skipped++
            continue
          }
          const cue = textEntry(++uid, 'CC', point, len, text)
          cue.anchor = clip.id
          seq.clips.push(cue)
        }
        if (skipped) toast('字幕轨重叠或已满，跳过 ' + skipped + ' 句。')
      }
      section = 'picture'
      selected = clip.id
      at = clip.at
      if (index !== undefined) $('toast').hidden = true
      mode(true)
      ensureVisible()
      return true
    } catch (e) {
      toast(e.message)
      return false
    } finally {
      adding = false
    }
  }
  function metadata(a) {
    return new Promise((ok, fail) => {
      const probe = document.createElement('audio')
      probe.preload = 'metadata'
      probe.onloadedmetadata = () => {
        if (Number.isFinite(probe.duration) && probe.duration > 0) {
          a.duration = probe.duration
          ok()
        } else fail(Error('音频时长无效'))
      }
      probe.onerror = () => fail(Error('无法读取音频，请使用 WAV、MP3 或 AAC'))
      probe.src = a.url
    })
  }
  function voiceAsset(take) {
    return assetFor(take.file, {
      music: true,
      take: true,
      audio: true,
      visible: true,
      duration: take.seconds,
      ...(take.peaks
        ? { peaks: take.peaks, peakSpan: take.peakSpan, analyzed: true, durationForCache: take.seconds }
        : {})
    })
  }
  function putVoice(take, plan) {
    if (plan.error) return toast(plan.error)
    stop()
    host.pause()
    checkpoint(true)
    const a = voiceAsset(take)
    if (!a.analyzed) cache(a)
    if (plan.create) {
      startup?.abort()
      seq.clips.push({ id: ++uid, track: 'V1', gap: true, at: 0, len: plan.stop })
    }
    if (plan.extend) mainCuts(seq).at(-1).len += plan.extend
    if (plan.affected?.length) seq.clips = punchRemainder(seq, plan, () => ++uid)
    const clip = entry(a, 'A4', plan.pos, plan.frames)
    seq.clips.push(clip)
    for (const cue of plan.cues || [])
      seq.clips.push({ ...textEntry(++uid, 'CC', cue.at, cue.len, cue.text), fixed: true })
    selected = clip.id
    at = clip.at
    multi.clear()
    section = 'audio'
    mode(true)
    openPane('audio')
    ensureVisible()
    toast(
      plan.affected?.length
        ? '已替换选定范围的 A4 口播，可撤销。原录音文件不变。'
        : take.cached
          ? '口播已加入 A4，原始 WAV 可在录音库中另存。'
          : '口播已加入 A4。请在检查器保存 WAV，便于重开工程。'
    )
  }
  function mergeNarration() {
    const original = seq
    voiceMergeDialog({
      p: original,
      existing: assets.filter((a) => a.visible && a.take).map((a) => a.file),
      dialog: host.dialog,
      apply({ entries, takes }) {
        if (seq !== original) throw Error('工程已变更，请重新选择录音。')
        checkpoint(true)
        const imported = new Map()
        for (const [name, take] of takes) {
          const a = voiceAsset(take)
          imported.set(name, a)
          if (!a.analyzed) cache(a)
        }
        const add = entries.map(({ name, cut }) => ({ ...cut, id: ++uid, asset: imported.get(name).id }))
        seq.clips.push(...add)
        at = add[0].at
        selected = add[0].id
        multi.clear()
        section = 'audio'
        mode(true)
        openPane('audio')
        ensureVisible()
        toast('已合并 ' + add.length + ' 段口播到 A4，可撤销。请另存工程并保留 WAV。')
      }
    })
  }
  $('takeLibrary').onclick = () => {
    host.pause()
    stop()
    takeLibrary({
      dialog: host.dialog,
      used: (file) =>
        seq.clips.some(
          (c) => !letters(c) && !c.gap && assets[c.asset].take && matches(assets[c.asset].file, file)
        ),
      async load(file) {
        const a = assetFor(file, { music: true, take: true, audio: true })
        try {
          await metadata(a)
          const plan = takePlan(seq, a.duration, at)
          if (plan.error) {
            bin()
            toast(plan.error)
            return
          }
          putVoice({ file, seconds: a.duration, cached: true }, plan)
        } catch (e) {
          toast(e.message)
        }
      }
    })
  }
  $('recordVoice').onclick = $('quickRecord').onclick = () => {
    leaveLoading()
    host.pause()
    stop()
    const origin = at,
      wasSilent = silent,
      wasEditing = editing()
    let observer
    function setCue(amount, prime) {
      if (!observer) return false
      if (prime || amount > 0) {
        try {
          startMixer()
          if (!mixer || mixer.context.state === 'closed') return false
        } catch {
          return false
        }
      }
      if (headphones === amount) return true
      headphones = amount
      for (const c of visibleClips()) {
        const v = players.get(c.id)
        if (v) volume(v, monitorGain(seq, c, at), soundLane(c))
      }
      return true
    }
    const backing = seq.clips.some((c) => cueSource(c) && assets[c.asset]?.audio)
    voiceDialog({
      p: seq,
      selection: subtitleSelection(),
      at,
      dialog: host.dialog,
      setCue: backing && window.AudioContext ? setCue : null,
      monitor(root, target, playing) {
        if (!observer) {
          root.append($('screen'))
          observer = new ResizeObserver(resize)
          observer.observe(root)
          silent = true
          headphones = 0
          resize()
        }
        const next = clamp(target, 0, Math.max(0, duration() - 1))
        const forward = playing && target < duration()
        if (at === next && forward === run) return
        if (run && !forward) stop()
        const changed = run !== forward
        run = forward
        at = next
        sync(changed || !run)
        updateClock()
      },
      restore() {
        stop()
        observer?.disconnect()
        if (observer) $('stage').append($('screen'))
        at = origin
        headphones = null
        silent = wasSilent
        if (wasEditing) refresh()
        else mode(false, false)
      },
      script(text, cue, wording) {
        checkpoint()
        // The prompter temporarily moves the monitor. Undo belongs at the
        // edit's original playhead, even after a long rehearsal.
        past.at(-1).at = origin
        if (text) seq.script = text
        else delete seq.script
        if (cue) {
          cue.text = wording
          if (observer) sync(true)
        }
        $('undo').disabled = false
        $('redo').disabled = true
      },
      insert: putVoice,
      keep(take) {
        voiceAsset(take)
        bin()
      }
    })
  }
  async function insertAudio(a, lane) {
    if (a.take && !lane)
      return putVoice(
        { file: a.file, seconds: a.duration, peaks: a.peaks, peakSpan: a.peakSpan, cached: true },
        takePlan(seq, a.duration, at)
      )

    if (!a.analyzed) cache(a)
    if (!seq.clips.length && !(await add('V1'))) return
    stop()
    const options = lane ? [lane] : [preferredTrack, preferredTrack === 'A2' ? 'A3' : 'A2']
    const slots = options
      .map((track) => ({ track, slot: layerPoint(track, a.duration) }))
      .filter((o) => o.slot)
    slots.sort((a, b) => a.slot.at - b.slot.at || b.slot.len - a.slot.len)
    if (!slots.length) return toast('此处没有空闲音轨，请先移动或裁短已有片段。')
    const {
      track,
      slot: { at: pos, len }
    } = slots[0]
    checkpoint()
    const c = entry(a, track, pos, len)
    seq.clips.push(c)
    selected = c.id
    at = pos
    preferredTrack = track === 'A2' ? 'A3' : 'A2'
    mode(true)
    ensureVisible()
  }
  async function drop(data) {
    const plain = Array.from(data.files)
    leaveLoading()
    try {
      const source = droppedDirectory(data)
      if (!source) return imports(plain)
      toast('正在读取本机文件夹…')
      const files = await source
      if ($('modal').open) return
      $('toast').hidden = true
      if (files.some(isProject)) return imports(files, true)
      if (comicMode || pane === 'books') return books.folder(files)
      return imports(files, true)
    } catch {
      toast('文件夹读取失败，请在「书页」中点击文件夹重新选择。')
    }
  }
  async function imports(list, folder = false, graphic = false) {
    let files = [...list]
    if (files.length) leaveLoading()
    const zipped = !folder && files.some(isZip)
    if (zipped || files.some(isProject)) {
      stop()
      host.pause()
      if (zipped) {
        files = await readKit(host, files)
        if (!files) return
      }
      const choices = projectsIn(files)
      if (choices.length) return openSaved(choices, files)
      if (zipped) $('modal').close()
    }
    const audio = files.filter(
      (f) => f.type.startsWith('audio/') || /\.(wav|mp3|flac|ogg|aac|m4a|opus)$/i.test(f.name)
    )
    const volumes = files.filter(isBook)
    const images = files.filter(isImage)
    const pageImport = volumes.length || (images.length && (!graphic || (!mainCuts(seq).length && !current)))
    const subs = files.filter(isSidecar)
    const other = new Set([...audio, ...subs, ...images, ...volumes])
    const video = files.filter(
      (f) =>
        !other.has(f) && (f.type.startsWith('video/') || /\.(mkv|mov|mp4|webm|m4v|ts|avi)$/i.test(f.name))
    )
    if (video.length) {
      startup?.abort()
      // Loading a movie replaces the pristine example. Once a visitor has
      // added a take, music or a local picture it is their working edit.
      if (seq.demo && seq.clips.some((c) => c.asset !== undefined && !assets[c.asset].demo)) {
        delete seq.demo
        toast('已保留当前剪辑和本机音轨。新视频可在选片后加入时间线。')
      }
      if (seq.demo) {
        if (dirty) checkpoint(true)
        else {
          past.length = future.length = 0
        }
        for (let i = pins.length - 1; i >= 0; i--) if (linkedPin(pins[i])?.demo) pins.splice(i, 1)
        showPins()
        startClean()
      }
      mode(false, false)
      openPane('library')
      $('findAsset').value = ''
      for (const f of video) {
        const matches = subs.filter((s) => sidecarMatches(s, f))
        assetFor(f, { sidecars: matches.length || folder || video.length > 1 ? matches : subs })
      }
      bin()
      await host.load(video[0])
      if (folder && !pageImport) return
    }
    if (pageImport) {
      if (video.length && !volumes.length) books.add(images, false)
      else await books.add([...volumes, ...images])
      if (folder) return
      if (subs.length && !video.length) toast('先将书页加入时间线，再在「字幕」中导入字幕文件。')
    }
    if (!pageImport && !video.length && subs.length) await captions.addFiles(subs)
    if (!pageImport && !video.length && !audio.length && !subs.length && !images.length)
      toast('请打开视频、PDF、MOBI、图片、音频或字幕。')
    for (const f of audio) {
      const item = assetFor(f, { music: true, audio: true })
      try {
        await metadata(item)
        if (!folder || audio.length < 10) cache(item)
        if (!video.length && !folder && !pageImport) await insertAudio(item)
      } catch (e) {
        item.visible = false
        toast(e.message)
      }
    }
    for (const f of pageImport ? [] : images) {
      const item = assetFor(f, { image: true, duration: 1, audio: false })
      try {
        const img = new Image()
        img.src = item.url
        await img.decode()
        if (!img.naturalWidth || img.naturalWidth * img.naturalHeight > 50000000) throw Error()
        item.width = img.naturalWidth
        item.height = img.naturalHeight
        if (!video.length && !folder) await addImage(item)
      } catch {
        item.visible = false
        toast('图片无法解码或分辨率过高，请使用 PNG、JPG 或 WebP。')
      }
    }
    bin()
  }
  $('folder').onclick = () => $('folderFiles').click()
  $('pickEmpty').onclick = () => $('open').click()
  $('moreFiles').onclick = $('addFiles').onclick = () => $('files').click()
  for (const id of ['audioFile', 'files', 'folderFiles', 'pictureFile'])
    $(id).onchange = (e) => {
      if (e.target.files.length) imports(e.target.files, id === 'folderFiles', id === 'pictureFile')
      e.target.value = ''
    }
  let audition = null,
    preRoll = 1,
    postRoll = 1,
    originalOnly = false
  function stop() {
    run = false
    playback = null
    audition = null
    $('audition')?.setAttribute('aria-pressed', 'false')
    cancelAnimationFrame(raf)
    icon($('run'), 'play')
    players.forEach((v) => v.pause())
    warm.forEach(dispose)
    warm.clear()
    mix.clear()
  }
  // Prime the upcoming cut with a paused element, leaving the current
  // element untouched until the transport reaches the edit point.
  const warm = new Map()
  let mixer
  function startMixer() {
    if (!window.AudioContext) return
    if (!mixer) mixer = createMixer()
    if (mixer.context.state === 'suspended') mixer.context.resume().catch(() => {})
  }
  function updateMeter() {
    if (!mixer) return
    mix.tick(mixer)
  }
  function dispose(v) {
    if (v.grade) {
      if (v.callback !== undefined) v.cancelVideoFrameCallback(v.callback)
      v.removeEventListener('seeked', v.afterSeek)
      v.removeEventListener('loadeddata', v.afterSeek)
      v.grade.canvas.remove()
      v.grade.close()
      v.grade = null
    }
    v.pause()
    v.nodes?.source.disconnect()
    v.nodes?.level.disconnect()
    v.removeAttribute('src')
    v.load()
    v.remove()
  }
  let headphones = null
  function monitorGain(project, clip, frame) {
    if (headphones !== null) return headphoneGain(project, clip, frame, headphones)
    return silent ? 0 : gain(project, clip, frame, envelope)
  }
  function volume(v, level, lane) {
    // Some mobile browsers ignore element.volume. Hard-mute the silent
    // recording preview even if a Web Audio graph could not be created.
    const quiet = headphones !== null && (!level || !mixer)
    if (v.muted !== quiet) v.muted = quiet
    if (!mixer) {
      v.volume = level
      return
    }
    if (!v.nodes) {
      const source = mixer.context.createMediaElementSource(v),
        amp = mixer.context.createGain()
      source.connect(amp)
      amp.gain.value = level
      v.nodes = { source, level: amp }
      v.volume = 1
    }
    if (v.nodes.lane !== lane) {
      v.nodes.level.disconnect()
      v.nodes.level.connect(mixer.channels[lane] || mixer.bus)
      v.nodes.lane = lane
    }
    if (v.nodes.applied !== level) {
      v.nodes.level.gain.setTargetAtTime(level, mixer.context.currentTime, 0.008)
      v.nodes.applied = level
    }
  }
  function player(c, t) {
    const v = document.createElement(c.track[0] === 'V' ? 'video' : 'audio')
    v.playsInline = true
    v.preload = 'auto'
    const asset = assets[c.asset]
    if (asset.demo && v.tagName === 'VIDEO' && c.at === 0 && t === 0) {
      v.poster = poster(asset.name)
      v.addEventListener('loadeddata', () => v.removeAttribute('poster'), { once: true })
    }
    v.src = asset.url
    if (t > 0) v.currentTime = t
    v.onerror = () => toast('当前格式无法播放，请使用本地引擎选取片段')
    return v
  }
  function placeOverlays(visible, rect, force) {
    const layers = visible.filter((c) => overlay(c) && !seq.muted[c.track])
    for (const [id, layer] of pictureLayers) {
      if (!layers.some((c) => c.id === id)) {
        layer.matte?.remove()
        layer.remove()
        pictureLayers.delete(id)
      }
    }
    captions.editTick(visible.find((c) => c.track === 'CC'))
    for (const c of layers) {
      let layer = pictureLayers.get(c.id)
      if (layer && !!c.still !== layer.classList.contains('stillPage')) {
        layer.matte?.remove()
        layer.remove()
        pictureLayers.delete(c.id)
        layer = null
      }
      const fresh = !layer
      if (fresh) {
        layer = node(
          letters(c) || c.still ? 'canvas' : 'img',
          'onScreen ' + c.track + (c.still ? ' stillPage' : '')
        )
        layer.draggable = false
        if (!letters(c) && !c.still) layer.src = assets[c.asset].url
        if (c.still) {
          layer.onwheel = (e) => {
            if (selected !== c.id || run) return
            e.preventDefault()
            const clip = chosen()
            if (!clip.still) return
            if (!layer.wheelTimer) checkpoint()
            clearTimeout(layer.wheelTimer)
            const val = poseAt(clip, at)
            const view = $('screen').getBoundingClientRect()
            const next = clamp(Math.round(val.scale * (e.deltaY < 0 ? 1.08 : 1 / 1.08)), 1, 1200)
            writePose(
              clip,
              at,
              zoomPose(
                val,
                next,
                (100 * (e.clientX - view.left)) / view.width,
                (100 * (e.clientY - view.top)) / view.height
              )
            )
            updateCamera?.(true)
            sync(true)
            layer.wheelTimer = setTimeout(() => {
              layer.wheelTimer = null
              refresh()
            }, 180)
          }
        }
        layer.onpointerdown = (e) => startPosition(e, c.id)
        layer.onclick = (e) => e.stopPropagation()
        layer.ondblclick = () => {
          if (!letters(c)) return
          $('layerText')?.focus()
          $('layerText')?.select()
        }
        pictureLayers.set(c.id, layer)
        $('screen').append(layer)
      }
      if (c.still) {
        layer.shot = c
        const surface = sheetAsset(assets, c)
        layer.src = [surface.id, c.page, ...(c.crop || [])].join(':')
        const scope = section === 'grade' && c.id === selected ? paintScope : null
        pageView(
          layer,
          surface,
          c,
          at,
          rect,
          seq.fps,
          comparing && selected === c.id,
          toast,
          scope,
          !run && !dragging && selected === c.id && section === 'picture'
        )
        if (force && scope && layer.dataset.ready === 'true') scope(layer)
        continue
      }
      if (fresh || force) {
        let box
        if (letters(c)) {
          const [w, h] = dimensions(seq)
          const key = JSON.stringify([
            w,
            h,
            c.text,
            c.face,
            c.color,
            c.look,
            c.fx,
            c.plate,
            c.align,
            c.size,
            c.vertical,
            c.spacing,
            c.seal
          ])
          if (layer.key !== key) {
            textSurface(c, w, h, layer)
            layer.key = key
          }
          box = place(
            c,
            rect.width,
            rect.height,
            (rect.width * layer.width) / w,
            (rect.height * layer.height) / h
          )
        } else {
          const a = assets[c.asset]
          box = layout(c, rect.width, rect.height, a.width, a.height)
        }
        const [x, y, width, height] = box
        layer.bounds = box
        Object.assign(layer.style, {
          left: x + 'px',
          top: y + 'px',
          width: width + 'px',
          height: height + 'px'
        })
      }
      layer.style.opacity = alpha(c, at, seq.fps)
    }
    const bounds = layers.filter(letters).map((c) => pictureLayers.get(c.id).bounds)
    const conflict = bounds.length > 1 && overlaps(bounds[0], bounds[1])
    const guide =
      !$('guides').hidden &&
      bounds.some(
        ([x, y, w, h]) =>
          x < rect.width * 0.05 ||
          y < rect.height * 0.05 ||
          x + w > rect.width * 0.95 ||
          y + h > rect.height * 0.95
      )
    const status = [
      conflict && '字幕与文字可能重叠',
      guide && '文字超出安全区',
      $('screen').dataset.background && '明暗测试 · 仅监看'
    ]
      .filter(Boolean)
      .join('  ·  ')
    if ($('overlapNote').textContent !== status) {
      $('overlapNote').textContent = status
      $('overlapNote').hidden = !status
    }
  }
  function paintScope(v) {
    if (v.shot?.id === selected && section === 'grade')
      drawScope(v, $('scope'), pane === 'color' ? $('looks') : null, run)
  }
  function updateGrade(v) {
    if (!v.grade || v.readyState < 2 || v.seeking || v.grade.canvas.hidden) return
    const scale = Math.min(
      1,
      (Math.min(1.5, devicePixelRatio) * v.clientWidth) / v.videoWidth,
      (run ? 1280 : 2560) / Math.max(v.videoWidth, v.videoHeight)
    )
    const w = Math.max(1, Math.round(v.videoWidth * scale))
    const h = Math.max(1, Math.round(v.videoHeight * scale))
    try {
      v.grade.draw(v, v.shot, w, h)
      paintScope(v)
    } catch (e) {
      gradeError(v)
    }
  }
  function gradeError(v) {
    if (!v.grade || v.grade.disabled) return
    v.grade.canvas.hidden = true
    v.grade.disabled = true
    v.style.opacity = seq.muted[v.shot.track] ? 0 : v.shot.opacity / 100
    toast('无法预览调色，已恢复原画面。请检查浏览器硬件加速。')
  }
  function gradeVideo(v, c) {
    v.shot = c
    v.onloadeddata = v.onseeked = () => paintScope(v)
    if (!hasGrade(c) || comparing || seq.muted[c.track] || v.grade?.disabled) {
      if (v.grade) v.grade.canvas.hidden = true
      v.style.visibility = ''
      paintScope(v)
      return
    }
    if (!v.grade) {
      const canvas = node('canvas', 'colorPreview')
      v.grade = previewSurface(
        canvas,
        () => {
          if (!canvas.hidden) v.style.opacity = '0'
        },
        () => gradeError(v)
      )
      v.afterSeek = () => updateGrade(v)
      v.addEventListener('seeked', v.afterSeek)
      v.addEventListener('loadeddata', v.afterSeek)
      v.afterFrame = () => {
        if (!v.grade) return
        updateGrade(v)
        v.callback = v.requestVideoFrameCallback(v.afterFrame)
      }
      if (v.requestVideoFrameCallback) v.callback = v.requestVideoFrameCallback(v.afterFrame)
      v.after(canvas)
    }
    const out = v.grade.canvas
    out.hidden = false
    out.style.cssText = v.style.cssText
    out.style.visibility = 'visible'
    out.style.pointerEvents = 'none'
    // Keep the live video under the transparent inspector hit target.
    if (v.grade.ready !== false) v.style.opacity = '0'
    updateGrade(v)
  }
  function sync(force = false) {
    if (run && !playback) playback = playbackPlan(seq, overlay)
    const visible = visibleClips()
    const levels = audition?.solo ? { ...seq, solo: 'A1' } : seq
    if (run && !force && playback.previousAudio.size) {
      for (const c of visible) {
        const previous = playback.previousAudio.get(c.id)
        const v = players.get(previous)
        if (!v || v.ended || v.error || players.has(c.id)) continue
        players.delete(previous)
        players.set(c.id, v)
      }
    }
    for (const [id, v] of players) {
      if (!visible.some((c) => c.id === id)) {
        dispose(v)
        players.delete(id)
      }
    }
    const rect = $('screen').getBoundingClientRect()
    placeOverlays(visible, rect, force)
    for (const c of visible) {
      if (c.gap || overlay(c)) continue
      const a = assets[c.asset]
      let v = players.get(c.id)
      const picture = c.track[0] === 'V',
        fresh = !v
      const t = c.src + (at - c.at) / seq.fps
      if (!v) {
        v = warm.get(c.id) || player(c, t)
        warm.delete(c.id)
        $('screen').append(v)
        players.set(c.id, v)
      }
      if (
        (force && Math.abs(v.currentTime - t) > 0.08 / seq.fps) ||
        (!v.seeking && Math.abs(v.currentTime - t) > 0.14)
      )
        v.currentTime = Math.max(0, t)
      if (force) v.previewOrigin = t
      if (picture && (fresh || force)) {
        const [x, y, w, h] = layout(c, rect.width, rect.height, a.width, a.height)
        Object.assign(v.style, {
          left: x + 'px',
          top: y + 'px',
          width: w + 'px',
          height: h + 'px',
          zIndex: c.track === 'V2' ? 2 : 1,
          opacity: seq.muted[c.track] ? 0 : c.opacity / 100
        })
        if (c.track === 'V2') {
          v.classList.toggle('pipVisible', !seq.muted.V2)
          v.onclick = (e) => e.stopPropagation()
          v.onpointerdown = (e) => startPosition(e, c.id)
        }
      }
      if (picture && (fresh || force)) gradeVideo(v, c)
      else if (v.grade && !v.requestVideoFrameCallback && run) updateGrade(v)
      if (picture && run && !hasGrade(c)) paintScope(v)
      volume(v, monitorGain(levels, c, at), soundLane(c))
      if (run && v.paused && !v.ended)
        v.play().catch((e) => {
          if (e.name !== 'AbortError') toast('预览播放失败')
        })
    }
    if (run) {
      const { next, ahead } = playback.upcoming(at)
      for (const [id, v] of warm) {
        if (next.some((c) => c.id === id)) continue
        dispose(v)
        warm.delete(id)
      }
      for (const c of ahead) warmPage(sheetAsset(assets, c), c)
      for (const c of next) {
        if (warm.has(c.id)) continue
        const v = player(c, c.src)
        if (mixer) volume(v, monitorGain(levels, c, c.at), soundLane(c))
        warm.set(c.id, v)
      }
      updateMeter()
    }
  }
  function startPosition(e, id) {
    e.preventDefault()
    stop()
    const v = e.currentTarget,
      c = seq.clips.find((c) => c.id === id),
      origin = c.still ? poseAt(c, at) : { x: c.x, y: c.y }
    selected = id
    multi.clear()
    if (letters(c)) document.body.classList.remove('collapsed')
    paintTracks()
    inspector()
    const rect = $('screen').getBoundingClientRect(),
      size = v.getBoundingClientRect()
    let moved = false
    v.setPointerCapture(e.pointerId)
    v.onpointermove = (move) => {
      if (!moved) {
        checkpoint()
        moved = true
      }
      const dx = rect.width - (v.bounds?.[2] ?? size.width),
        dy = rect.height - (v.bounds?.[3] ?? size.height)
      if (c.still) {
        writePose(c, at, {
          offsetX: clamp(origin.offsetX + (100 * (move.clientX - e.clientX)) / rect.width, -1200, 1200),
          offsetY: clamp(origin.offsetY + (100 * (move.clientY - e.clientY)) / rect.height, -1200, 1200)
        })
        updateCamera?.(true)
        sync(true)
        return
      }
      if (Math.abs(dx) > 1)
        c.x = clamp(Math.round(origin.x + (100 * (move.clientX - e.clientX)) / dx), 0, 100)
      if (Math.abs(dy) > 1)
        c.y = clamp(Math.round(origin.y + (100 * (move.clientY - e.clientY)) / dy), 0, 100)
      if (letters(c))
        protect(
          c,
          ['x', 'y'].filter((key) => c[key] !== origin[key])
        )
      sync(true)
    }
    v.onlostpointercapture = () => {
      v.onpointermove = null
      refresh()
    }
  }
  function updateClock() {
    guide.sync(at)
    if (updateCamera) updateCamera()
    const counter = tc(at)
    $('pc').textContent = counter
    if ($('labels').firstChild) $('labels').firstChild.textContent = counter
    $('shuttle').value = at
    $('shuttle').style.setProperty('--pct', (at / Math.max(1, duration() - 1)) * 100 + '%')
    $('needle').style.left = (at / Math.max(1, drag?.span || duration())) * 100 + '%'
    const cut = splitTarget()
    const disabled = multi.size > 1 || !cut || cut.at >= at
    if ($('split').disabled !== disabled) $('split').disabled = disabled
  }
  function ensureVisible() {
    // A fitted timeline cannot scroll horizontally. Avoid a synchronous
    // layout read immediately after updating the timecode and needle.
    if (run && $('magnify').value === '1') return
    const box = $('scroll'),
      x = (at / Math.max(1, duration())) * $('lines').clientWidth
    if (x < box.scrollLeft || x > box.scrollLeft + box.clientWidth - 1)
      box.scrollLeft = Math.max(0, x - box.clientWidth * 0.25)
  }
  function seek(frame, follow = true) {
    if (run) stop()
    at = clamp(Math.round(frame), 0, Math.max(0, duration() - 1))
    updateClock()
    sync(true)
    if (follow) ensureVisible()
  }
  function play(range) {
    if (run) {
      stop()
      if (chosen()?.still) sync(true)
      return
    }
    if (!duration()) return
    audition = range?.bounds ? range : null
    if (audition) $('audition')?.setAttribute('aria-pressed', 'true')
    if (at >= duration() - 1 && !audition) at = 0
    const origin = at
    startMixer()
    run = true
    icon($('run'), 'pause')
    sync(true)
    // Exclude decoder and Web Audio setup from the playback clock. At a
    // cold start, let the first visible frame arrive before advancing the
    // playhead. A missing/slow track must never stall the entire project.
    let start = performance.now()
    const deadline = start + 220
    const initial = Array.from(players.values())
    let frameAt = previewClock(origin, seq.fps, start)
    let priming = initial.some((v) => v.seeking || v.readyState < 2)
    function step(now) {
      if (!run) return
      try {
        advance(now)
      } catch (error) {
        // A render error used to leave a frozen picture, live audio and
        // a pause button. Keep the failed frame available for inspection.
        stop()
        console.error('Clip preview at ' + tc(at), error)
        toast('预览中断于 ' + tc(at) + '，已暂停声音。按空格重试，或按 B 记下此处。')
      }
    }
    function advance(now) {
      if (priming) {
        const ready = initial.every((v) => !v.seeking && v.readyState >= 2)
        if (!ready && now < deadline) {
          raf = requestAnimationFrame(step)
          return
        }
        priming = false
        const clocks = initial.map((v) => v.currentTime - v.previewOrigin).filter((t) => t >= 0 && t <= 0.25)
        start = now - 1000 * (clocks.length ? Math.min(...clocks) : 0)
        frameAt = previewClock(origin, seq.fps, start)
      }
      const audioFrame = audition || silent || headphones !== null
        ? undefined
        : audioPosition(seq, visibleClips(), players)
      const target = frameAt(now, audioFrame)
      if (audition && target >= audition.bounds[1]) {
        const range = audition
        seek(repeat ? range.bounds[0] : (range.returnTo ?? range.bounds[1] - 1))
        if (repeat) play(range)
        return
      }
      if (target >= duration()) {
        if (repeat) {
          seek(0)
          play()
          return
        }
        seek(duration() - 1)
        return
      }
      if (target !== at) {
        at = target
        sync()
        updateClock()
        ensureVisible()
      }
      raf = requestAnimationFrame(step)
    }
    raf = requestAnimationFrame(step)
  }
  function replayPoint(point) {
    if (!duration()) return
    if (audition?.returnTo != null) return seek(audition.returnTo)
    const bounds = reviewBounds(point, seq.fps, duration())
    seek(bounds[0])
    play({ bounds, returnTo: point })
  }
  function reviewSelection() {
    if (audition) return stop()
    const items = chosenItems()
    if (!items.length) return toast('请选择要试听的片段')
    const bounds = previewBounds(seq, items, preRoll, postRoll)
    seek(bounds[0])
    if (silent || (originalOnly && seq.muted.A1)) toast('监听或原声已静音，请检查静音设置。')
    play({ bounds, solo: originalOnly })
  }
  $('stage').onclick = $('run').onclick = () => play()
  $('pc').onclick = () => host.jumpDialog(false, at, seq.fps, duration(), seek)
  $('listen').onclick = () => {
    silent = !silent
    icon($('listen'), silent ? 'mute' : 'volume')
    sync()
  }
  $('expand').onclick = () =>
    document.fullscreenElement ? document.exitFullscreen() : $('program').requestFullscreen?.()
  $('stepBack').onclick = () => seek(at - 1)
  $('stepNext').onclick = () => seek(at + 1)
  $('prevCut').onclick = () =>
    seek(
      mainCuts(seq)
        .filter((c) => c.at < at)
        .at(-1)?.at || 0
    )
  $('nextCut').onclick = () => seek(mainCuts(seq).find((c) => c.at > at)?.at ?? duration() - 1)
  function resize() {
    const box = $('screen').parentElement
    const [width, height] = dimensions(seq)
    const scale = Math.min(box.clientWidth / width, box.clientHeight / height)
    $('screen').style.width = width * scale + 'px'
    $('screen').style.height = height * scale + 'px'
    sync(true)
  }
  new ResizeObserver(() => {
    if (editing()) resize()
  }).observe($('stage'))

  function reorder(c, index) {
    const list = mainCuts(seq).filter((x) => x !== c)
    list.splice(clamp(index, 0, list.length), 0, c)
    pack(list)
  }
  function move(dir) {
    const c = chosen()
    if (!c) return
    if (c.track !== 'V1')
      return applyShift(
        shiftPlan(
          seq,
          chosenItems().map((x) => x.id),
          dir
        )
      )
    stop()
    checkpoint()
    if (c.track === 'V1') {
      reorder(c, mainCuts(seq).indexOf(c) + dir)
      followShots(seq, past.at(-1).seq)
    }
    if (!validLanes(seq)) {
      history(past, future)
      future.length = 0
      refresh()
      return toast('移动后字幕会重叠，请先调整字幕位置。')
    }
    at = c.at
    refresh()
    ensureVisible()
  }
  function duplicate() {
    const c = chosen()
    if (!c) return
    stop()
    checkpoint()
    const d = { ...structuredClone(c), id: ++uid, at: nextFree(seq, c.track, end(c), c.len) }
    seq.clips.push(d)
    if (c.track === 'V1') {
      reorder(d, mainCuts(seq).indexOf(c) + 1)
      followShots(seq, past.at(-1).seq)
      for (const cue of seq.clips.filter((x) => x.anchor === c.id))
        seq.clips.push({ ...cue, id: ++uid, anchor: d.id, at: cue.at + d.at - c.at })
    } else anchorCaption(seq, d)
    if (!validLanes(seq)) {
      history(past, future)
      future.length = 0
      refresh()
      return toast('复制后字幕会重叠，请先调整字幕位置。')
    }
    selected = d.id
    at = d.at
    refresh()
    ensureVisible()
  }
  function erase() {
    const c = chosen()
    if (!c) return
    stop()
    checkpoint()
    const removed = new Set(chosenItems())
    seq.clips = seq.clips.filter((x) => !removed.has(x))
    multi.clear()
    pack(mainCuts(seq))
    if (c.track === 'V1') followShots(seq, past.at(-1).seq)
    if (c.track === 'V1' && seq.clips.length && !mainCuts(seq).length) {
      seq.clips.push({ id: ++uid, track: 'V1', at: 0, gap: true, len: duration() })
      toast('已保留其他轨道。导入图页可替换黑场。')
    }
    if (!validLanes(seq)) {
      history(past, future)
      future.length = 0
      refresh()
      return toast('删除后字幕会重叠，请先调整字幕位置。')
    }
    selected = seq.clips.find((x) => x.track === c.track && x.at >= c.at)?.id ?? seq.clips.at(-1)?.id
    refresh()
  }
  function divide() {
    const c = splitTarget()
    if (!c || at <= c.at || at >= end(c)) return toast('将播放头放在所选片段内部')
    stop()
    checkpoint()
    const right = split(seq, c, at, ++uid)
    selected = right.id
    if (c.track === 'V1') divideCaptions(seq, c, right, () => ++uid)
    refresh()
  }
  $('copy').onclick = duplicate
  $('remove').onclick = erase
  $('split').onclick = divide
  $('snap').onclick = () => {
    snap = !snap
    $('snap').setAttribute('aria-pressed', snap)
    $('snap').lastChild.textContent = snap ? '吸附开' : '吸附关'
    if (!snap) $('snapLine').hidden = true
  }
  function detach(c) {
    const track = ['A2', 'A3'].find((t) => nextFree(seq, t, c.at, c.len) === c.at)
    if (!track) return toast('两条独立音轨在此处都有片段，请先移开一段')
    checkpoint()
    const d = { ...c, id: ++uid, track, muted: false }
    seq.clips.push(d)
    c.muted = true
    selected = d.id
    refresh()
  }
  $('jumpTrim').onclick = () => {
    const input = $('trim-left') || $('trim-length') || $('audition')
    if (!input) return
    input.focus({ preventScroll: true })
    input.scrollIntoView({ block: 'nearest' })
  }
  let updateCamera
  function inspector() {
    updateCamera = null
    const c = chosen(),
      box = $('properties')
    const marker = selected + '-' + section + '-' + multi.size
    if (!c || !letters(c)) $('screen').dataset.background = ''
    if (box.dataset.item !== marker) {
      box.scrollTop = 0
      box.dataset.item = marker
    }
    box.replaceChildren()
    $('laneName').textContent = c ? c.track : ''
    $('jumpTrim').disabled = $('focusSelection').disabled = !c
    if (!c) {
      if (comicMode && !seq.clips.length) {
        box.append(node('p', 'hint', '选中书页后，在这里调整取景范围、镜头运动和停留时长。'))
        return
      }
      box.append(node('p', 'hint', '在时间线上选择一个片段。'))
      return
    }
    const text = letters(c),
      graphic = overlay(c),
      asset = assets[c.asset]
    const items = chosenItems()
    const many = items.length > 1
    const title = c.still
      ? pageLabel(c, asset)
      : c.gap
        ? '黑场 · 静音'
        : text
          ? c.track === 'CC'
            ? '字幕'
            : '文字'
          : asset.name
    const picture = c.track.startsWith('V')
    const name = node('b', 'propName', many ? '已选 ' + items.length + ' 条字幕 · 批量修改' : title)
    name.title = title
    icon(
      name,
      text ? (c.track === 'CC' ? 'cc' : 'type') : picture ? 'film' : asset.image ? 'picture' : 'music'
    )
    const change = () => {
      checkpoint()
      $('undo').disabled = false
      $('redo').disabled = true
    }
    function group(label, reset) {
      const title = node('div', 'sub', label)
      if (reset) {
        const undo = button('', '重置' + label, () => {
          change()
          reset()
          refresh()
        })
        icon(undo, 'reset')
        title.append(undo)
      }
      box.append(title)
    }
    function assign(key, value) {
      for (const item of items) {
        item[key] = value
        if (key === 'enter' || key === 'fadeIn') delete item.fadeHead
        if (key === 'leave' || key === 'fadeOut') delete item.fadeTail
        if (text) protect(item, [key])
      }
      updateOverrides()
    }
    function set(key, value) {
      change()
      assign(key, value)
      refresh()
    }
    function row(label, ...children) {
      const line = node('div', 'option')
      line.append(node('span', '', label), ...children)
      box.append(line)
      return line
    }
    function slider(label, key, min, max, step, unit, initial = 0) {
      const line = node('div', 'property ' + key)
      const input = node('input')
      const value = node('input', 'mono')
      const config = { min, max, step, value: c[key] ?? initial }
      Object.assign(input, { type: 'range', ...config })
      Object.assign(value, { type: 'number', ...config })
      input.setAttribute('aria-label', label)
      input.title = '双击复位 · ' + label
      value.setAttribute('aria-label', label + '数值')
      let changed = false
      const paint = () => input.style.setProperty('--pct', ((+input.value - min) / (max - min)) * 100 + '%')
      function adjust() {
        if (!changed) {
          change()
          changed = true
        }
        assign(key, Number(input.value))
        value.value = input.value
        paint()
        sync(true)
        if (section === 'grade') updateLook()
      }
      paint()
      input.oninput = adjust
      input.onchange = () => {
        changed = false
        paintTracks()
      }
      input.ondblclick = () => {
        input.value = initial
        adjust()
        input.onchange()
      }
      value.onchange = () => {
        input.value = value.value || initial
        adjust()
        input.onchange()
      }
      value.onkeydown = (e) => {
        if (e.key === 'Enter') value.blur()
      }
      const field = node('span', 'value')
      field.append(value, node('em', '', unit))
      line.append(node('span', '', label), input, field)
      box.append(line)
    }
    function choices(key, options, fn = (k, v) => set(k, v)) {
      const row = node('div', 'choices')
      for (const [value, label] of options) {
        const opt = button(label, label, () => fn(key, value))
        opt.setAttribute(
          'aria-pressed',
          items.every((x) => x[key] === value || (!x[key] && !value))
        )
        row.append(opt)
      }
      box.append(row)
      return row
    }
    function times() {
      precisionPanel({
        box,
        p: seq,
        c,
        items,
        asset,
        notify: toast,
        move,
        shift: () => $('shiftCC').click(),
        listen: reviewSelection,
        audition: { before: preRoll, after: postRoll, solo: originalOnly, playing: audition },
        changeRoll(options) {
          preRoll = options.before
          postRoll = options.after
          originalOnly = options.solo
        },
        trim(draft, side) {
          stop()
          checkpoint()
          seq.clips = draft.clips
          at = side === 'left' ? draft.clip.at : end(draft.clip) - 1
          refresh()
          ensureVisible()
        }
      })
    }
    function commitOptions(update) {
      stop()
      change()
      update()
      $('modal').close()
      refresh()
    }
    function updateOverrides() {
      const label = $('overrides')
      if (!label || c.track !== 'CC') return
      const keys = new Set(items.flatMap((v) => v.overrides || []))
      label.textContent = '单条保护 · ' + keys.size
      label.title = keys.size
        ? '已保护 ' + [...keys].map((k) => fields[k]).join('、')
        : '编辑的属性会自动保护，可手动指定'
    }
    function order() {
      const row = node('div', 'actions')
      const labels = c.track === 'V1' ? ['向前移', '向后移'] : ['− 1 帧', '+ 1 帧']
      labels.forEach((label, i) => row.append(button(label, label, () => move(i ? 1 : -1))))
      if (c.track === 'V1') {
        row.firstChild.disabled = c.at === 0
        row.lastChild.disabled = c === mainCuts(seq).at(-1)
      }
      box.append(row)
    }
    box.append(name)
    if (c.gap) {
      times()
      order()
      return
    }
    if (picture) {
      if (section === 'audio' && !asset.audio) section = 'picture'
      const tabs = node('div', 'propTabs')
      for (const [key, label] of [
        ['picture', '画面'],
        ['grade', '调色'],
        ['audio', '音频']
      ]) {
        if (key === 'audio' && !asset.audio) continue
        const tab = button(label, label, () => {
          section = key
          if (key === 'grade') openPane('color')
          else if (pane === 'color') openPane('library')
          inspector()
        })
        tab.setAttribute('aria-pressed', key === section)
        tabs.append(tab)
      }
      box.append(tabs)
    }
    if (text) {
      const area = node('textarea')
      area.id = 'layerText'
      area.maxLength = 1200
      area.placeholder = '输入文字，Enter 换行'
      area.value = c.text
      area.setAttribute('aria-label', c.track === 'CC' ? '字幕内容' : '文字内容')
      let started = false
      area.oninput = () => {
        if (!started) {
          change()
          started = true
        }
        c.text = area.value
        sync(true)
        captions.editText(c)
        const label = $('clips').querySelector('[data-id="' + c.id + '"] .caption')
        if (label) label.textContent = c.text
      }
      area.onblur = () => {
        started = false
      }
      area.onkeydown = (e) => {
        if (e.key === 'Escape' || ((e.ctrlKey || e.metaKey) && e.key === 'Enter')) area.blur()
      }
      if (!many) box.append(area)
      times()
      const styles = c.track === 'T1' ? titleStyles : captionStyles
      function setStyle(s) {
        for (const item of items) {
          applyStyle(item, s)
          protect(item, [...Object.keys(s), 'align', 'vertical', 'spacing'])
          if (s.enter !== undefined) delete item.fadeHead
          if (s.leave !== undefined) delete item.fadeTail
        }
      }
      const swatches = node('div', 'swatches')
      swatches.append(node('span', '', '颜色'))
      for (const [name, value] of colors) {
        const option = button('', name + ' · 应用到 ' + items.length + ' 项', () => set('color', value))
        option.style.setProperty('--swatch', value)
        option.dataset.color = value
        option.setAttribute(
          'aria-pressed',
          items.every((x) => x.color.toLowerCase() === value)
        )
        swatches.append(option)
      }
      const color = node('input')
      color.type = 'color'
      color.value = c.color
      color.title = '自定义颜色'
      color.setAttribute('aria-label', '文字颜色')
      let picking = false
      color.oninput = () => {
        if (!picking) {
          change()
          picking = true
        }
        assign('color', color.value)
        for (const b of swatches.querySelectorAll('button'))
          b.setAttribute('aria-pressed', b.dataset.color === color.value)
        sync(true)
      }
      color.onchange = () => {
        picking = false
        paintTracks()
        if (pane === 'sub') captions.sync()
      }
      swatches.append(color)
      box.append(swatches)
      const tools = node('div', 'actions styleTools')
      if (c.track === 'CC') {
        const propagate = button('同步样式', '选择同步属性与范围', () => {
          stop()
          styleDialog({
            p: seq,
            current: c,
            selected: items,
            dialog: host.dialog,
            commit(changes) {
              const byId = new Map(changes.map((v) => [v.id, v]))
              commitOptions(() => {
                seq.clips = seq.clips.map((v) => byId.get(v.id) || v)
              })
              toast('已同步 ' + changes.length + ' 条字幕，时间与文字保持不变。')
            }
          })
        })
        propagate.id = 'syncStyle'
        const lock = button('', '单条覆盖保护', () => {
          stop()
          overrideDialog({ items, dialog: host.dialog, commit: commitOptions })
        })
        lock.id = 'overrides'
        tools.append(propagate, lock)
      }
      const library = button('样式库', '保存和复用工程样式', () => {
        stop()
        presetDialog({
          p: seq,
          current: c,
          count: items.length,
          dialog: host.dialog,
          commit: commitOptions,
          apply: (s) => commitOptions(() => setStyle(s))
        })
      })
      library.id = 'styleLibrary'
      tools.append(library)
      box.append(tools)
      updateOverrides()
      group('样式', () => setStyle(styles[0]))
      const presets = choices(
        'look',
        styles.map((s, i) => [i, s.name]),
        (_, i) => {
          change()
          setStyle(styles[i])
          refresh()
        }
      )
      ;[...presets.children].forEach((child, i) =>
        child.setAttribute(
          'aria-pressed',
          items.every((v) =>
            ['face', 'color', 'size', 'look', 'x', 'y', 'vertical', 'spacing'].every((k) =>
              identical(v, styles[i], k)
            )
          )
        )
      )
      const font = node('select')
      font.setAttribute('aria-label', '字体')
      for (const [v, label] of [
        ['sans', '黑体'],
        ['serif', '宋体'],
        ['mono', '等宽']
      ])
        font.append(new Option(label, v))
      font.value = c.face
      font.onchange = () => set('face', font.value)
      row('字体', font)
      slider('字号', 'size', 1, 30, 0.1, '%', styles[0].size)
      const flow = choices('vertical', [
        [false, '横排'],
        [true, '竖排 · 右起']
      ])
      flow.id = 'textFlow'
      if (c.vertical) {
        slider('字距', 'spacing', 0, 80, 1, '%', 12)
        if (c.track === 'T1') {
          const seal = node('input')
          seal.id = 'titleSeal'
          seal.setAttribute('aria-label', '朱印文字')
          seal.placeholder = '最多四字，留空隐藏'
          seal.value = c.seal || ''
          let started = false
          const input = () => {
            const next = Array.from(seal.value).slice(0, 4).join('')
            if (seal.value !== next) seal.value = next
            if (next === (c.seal || '')) return
            if (!started) change()
            started = true
            if (next) c.seal = next
            else delete c.seal
            sync(true)
          }
          seal.oninput = (e) => {
            if (!e.isComposing) input()
          }
          seal.oncompositionend = input
          seal.onblur = () => {
            input()
            started = false
          }
          row('朱印', seal)
        }
      }
      choices('align', [
        ['left', c.vertical ? '上对齐' : '左对齐'],
        ['center', '居中'],
        ['right', c.vertical ? '下对齐' : '右对齐']
      ])
      group('组合效果')
      const fxRow = node('div', 'choices effects')
      for (const [key, label] of [
        ['rule', '竖线'],
        ['stroke', '描边'],
        ['shadow', '阴影'],
        ['box', '底板']
      ]) {
        const on = items.every((v) => effects(v)[key])
        const option = button(label, label, () => {
          change()
          for (const item of items) {
            setEffect(item, key, !on)
            protect(item, [key])
          }
          refresh()
        })
        option.dataset.effect = key
        option.setAttribute(
          'aria-pressed',
          on ? 'true' : items.some((v) => effects(v)[key]) ? 'mixed' : 'false'
        )
        fxRow.append(option)
      }
      box.append(fxRow)
      if (items.some((x) => effects(x).box)) slider('底板浓度', 'plate', 0, 100, 1, '%', 72)
      const contrast = node('div', 'choices contrast')
      for (const [key, label] of [
        ['', '原画'],
        ['dark', '暗底'],
        ['light', '亮底']
      ]) {
        const option = button(label, label + '可读性预览（不影响导出）', () => {
          stop()
          if (at < c.at || at >= end(c)) seek(c.at + Math.floor(c.len / 2))
          $('screen').dataset.background = key
          sync(true)
          for (const next of contrast.children) next.setAttribute('aria-pressed', next === option)
        })
        option.setAttribute('aria-pressed', ($('screen').dataset.background || '') === key)
        contrast.append(option)
      }
      box.append(node('span', 'timingHint', '可读性预览 · 不影响导出'), contrast)
    }
    if (c.track === 'G1' && !c.still) {
      box.append(
        button('开启裁格与运镜', '开启裁格与运镜', () => {
          change()
          Object.assign(c, { still: true, page: 1, src: 0, angle: 0 })
          refresh()
        })
      )
    }
    if (!c.still && (graphic || (picture && section === 'picture'))) {
      const orig =
        graphic && text
          ? c.track === 'CC'
            ? captionStyles[0]
            : titleStyles[0]
          : c.track === 'V2'
            ? { x: 94, y: 10, scale: 32 }
            : asset?.image
              ? { x: 94, y: 8, scale: 28 }
              : { x: 50, y: 50, scale: 100 }
      if (graphic && !text) times()
      group('变换', () => {
        assign('x', orig.x)
        assign('y', orig.y)
        assign('opacity', 100)
        if (!text) c.scale = orig.scale
        if (picture) c.fill = false
      })
      if (picture)
        choices('fill', [
          [false, '适应画幅'],
          [true, '填满画幅']
        ])
      if (!text) slider('缩放', 'scale', graphic ? 1 : 10, 200, 1, '%', orig.scale)
      slider('水平', 'x', 0, 100, 1, '%', orig.x)
      slider('垂直', 'y', 0, 100, 1, '%', orig.y)
      slider('不透明度', 'opacity', 0, 100, 1, '%', 100)
      if (graphic) {
        group('渐变', () => {
          assign('enter', 0)
          assign('leave', 0)
        })
        slider('淡入', 'enter', 0, 5, 0.1, 's')
        slider('淡出', 'leave', 0, 5, 0.1, 's')
      }
    }
    if (c.still && (!picture || section === 'picture')) {
      const sheet = sheetAsset(assets, c)
      const crop = () => {
        stop()
        const size = dimensions(seq)
        cropDialog({
          c,
          board: c.track === 'V1' && {
            fps: seq.fps,
            cues: seq.clips.filter(q => q.track === 'CC' && q.at < end(c) && end(q) > c.at),
            apply(starts, rects) {
              const turn = readingTurn(c)
              const paper = turn && knownSize(sheet.file, c.page)
              if (turn && !paper) return '请等原页读完后再试'
              const links = seq.clips.filter(q => q.track === 'CC' && q.anchor === c.id)
              const extra = starts.slice(1).filter(t => links.some(q => q.at < t && t < end(q))).length
              if (seq.clips.length + starts.length - 1 + extra > 6000) return '分镜后超过 6000 个片段'
              change()
              cutBoard(seq, c, starts, rects, () => ++uid, shot => {
                applyCamera(shot, 'still')
                if (turn) turnToFit(shot, turn, size, paper)
              })
              at = c.at
              selected = c.id
              refresh()
              toast('已排入 ' + starts.length + ' 镜 · 总时长不变 · 可撤销')
            }
          },
          file: sheet.file,
          dialog: host.dialog,
          ratio: size[0] / size[1],
          apply: (rect, detail) => {
            const turn = readingTurn(c)
            const paper = turn && knownSize(sheet.file, c.page)
            let dest = c
            if (detail) {
              const from = clamp(at, c.at, end(c) - 1)
              const len = Math.min(end(c) - from, Math.round(4 * seq.fps))
              if (seq.clips.length >= 6000 || nextFree(seq, 'G1', from, len) !== from)
                return '图片轨在这里没有足够空间。请先移开已有图片或移动播放头。'
              change()
              dest = {
                ...structuredClone(c),
                id: ++uid,
                track: 'G1',
                at: from,
                len,
                scale: 40,
                x: 90,
                y: 12,
                offsetX: 0,
                offsetY: 0,
                fill: false,
                angle: 0,
                enter: 0,
                leave: 0
              }
              for (const k of ['motion', 'fadeHead', 'fadeTail', 'matte']) delete dest[k]
              seq.clips.push(dest)
              selected = dest.id
              multi.clear()
              at = from
            } else {
              change()
              if (at < c.at || at >= end(c)) at = c.at
            }
            if (paper && !detail) turnToFit(dest, -turn, size, paper)
            if (rect[2] === 1 && rect[3] === 1) delete dest.crop
            else dest.crop = rect
            if (paper) turnToFit(dest, turn, size, paper)
            refresh()
          }
        })
      }
      if (c.spread) {
        const adjust = button('调整拼页', '交换左右页、去中缝白边或微调位置', () => {
          stop()
          const original = [
            { asset: c.asset, page: c.page },
            { asset: c.spread.asset, page: c.spread.page }
          ]
          books.adjust({
            join: c.spread,
            parts: original.map((part) => ({ ...part, file: assets[part.asset].file })),
            apply(shot) {
              change()
              Object.assign(c, original[shot.n - 1])
              c.spread = { ...original[shot.m - 1], ...alignment(shot) }
              refresh()
            }
          })
        })
        adjust.id = 'editSpread'
        icon(adjust, 'compare')
        box.append(adjust)
      } else {
        const adjust = button(
          c.gutter ? '调整页内合缝' : '页内合缝',
          '已合成一张图的跨页，移除中间的白缝',
          () => {
            stop()
            const related = seq.clips.filter(
              (shot) => shot.still && !shot.spread && shot.asset === c.asset && shot.page === c.page
            )
            gutterDialog({
              c,
              file: asset.file,
              related,
              dimensions: dimensions(seq),
              dialog: host.dialog,
              commit(plan) {
                change()
                for (const { c, copy } of plan) {
                  if (!copy.gutter) delete c.gutter
                  Object.assign(c, copy)
                }
                refresh()
                toast('已更新 ' + plan.length + ' 镜 · 可撤销')
              }
            })
          }
        )
        adjust.id = 'editGutter'
        icon(adjust, 'compare')
        box.append(adjust)
      }
      if (c.track === 'V1') {
        const mat = node('select')
        mat.id = 'shotMatte'
        mat.setAttribute('aria-label', '画幅补边')
        for (const [value, label] of matteOptions) mat.append(new Option(label, value))
        mat.value = c.matte || 'black'
        mat.onchange = () => set('matte', mat.value)
        const pages = seq.clips.filter((shot) => shot.still && shot.track === 'V1')
        const apply = button(
          '全部 ' + pages.length + ' 镜',
          '将当前补边同步到主轨所有书页和图片，可撤销',
          () => {
            change()
            for (const shot of pages) shot.matte = c.matte || 'black'
            refresh()
            toast('已同步 ' + pages.length + ' 个主轨图页的补边，可撤销')
          }
        )
        apply.id = 'syncMatte'
        apply.hidden = pages.length < 2
        apply.disabled = pages.every((shot) => (shot.matte || 'black') === mat.value)
        row('画幅补边', mat, apply).classList.add('matteRow')
      }
      updateCamera = cameraControls({
        c,
        box,
        file: sheet.file,
        dimensions: dimensions(seq),
        now: () => at,
        jump: seek,
        change,
        sync: () => sync(true),
        redraw: paintTracks,
        refresh,
        tc,
        group,
        stop,
        crop
      })
      slider('不透明度', 'opacity', 0, 100, 1, '%', 100)
      group('书页时序')
      times()
      if (c.track === 'V1') order()
      box.append(button('定位原页', '定位原页 (Shift F)', () => books.locate(asset.file, c.page)))
      group('渐变', () => {
        assign('enter', 0)
        assign('leave', 0)
      })
      slider('淡入', 'enter', 0, 5, 0.1, 's')
      slider('淡出', 'leave', 0, 5, 0.1, 's')
    }
    if (picture && section === 'grade') {
      const histogram = node('canvas')
      histogram.id = 'scope'
      histogram.width = 512
      histogram.height = 110
      histogram.title = 'RGB 直方图 · 对数刻度'
      box.append(histogram)
      const player = c.still ? pictureLayers.get(c.id) : players.get(c.id)
      if (player) paintScope(player)
      group('基础校色', () => setLook(c, {}))
      for (const [key, label, ...args] of adjustments) slider(label, key, ...args)
      const clean = button('按住对比原片', '按住对比原片', () => {})
      clean.onpointerdown = $('original').onpointerdown
      clean.onlostpointercapture = $('original').onlostpointercapture
      box.append(clean)
    }
    if (asset?.audio && (!picture || section === 'audio')) {
      if (asset.take) {
        const wav = button('保存口播 WAV', '保存未裁切的原始口播 WAV', () => saveTake(asset.file))
        wav.id = 'rawTake'
        box.append(wav)
      }
      group('混音', () => {
        c.gain = 100
        c.fadeIn = c.fadeOut = 0
        c.muted = false
      })
      const mute = button(c.muted ? '取消静音' : '静音', '片段静音', () => set('muted', !c.muted))
      mute.setAttribute('aria-pressed', !!c.muted)
      row('片段', mute)
      slider('音量', 'gain', 0, 100, 1, '%', 100)
      slider('淡入', 'fadeIn', 0, Math.min(10, Math.ceil(c.len / seq.fps)), 0.1, 's')
      slider('淡出', 'fadeOut', 0, Math.min(10, Math.ceil(c.len / seq.fps)), 0.1, 's')
      if (picture) box.append(button('分离原声到独立音轨', '分离原声', () => detach(c)))
    }
    if (!graphic) {
      group('精确时序')
      times()
      if (c.track === 'V1') order()
    }
    if (picture && section === 'picture' && !c.still) {
      const match = button('定位原片', '定位原片选段 (Shift F)', matchSource)
      icon(match, 'film')
      box.append(match)
    }
  }
  function trackControls() {
    const keys = displayTracks()
    $('lanes').style.setProperty('--laneCount', keys.length)
    $('lanes').style.setProperty(
      '--lanes',
      keys
        .map((t) => (t === 'V1' ? 'minmax(0,1.7fr)' : t[0] === 'A' ? 'minmax(0,1.15fr)' : 'minmax(0,1fr)'))
        .join(' ')
    )
    $('labels').replaceChildren(node('span', 'trackTime mono', tc(at)))
    for (const key of keys) {
      const i = tracks.indexOf(key)
      const row = node('div', 'laneBar ' + key)
      const audio = key[0] === 'A'
      const mute = button(audio ? 'M' : seq.muted[key] ? '○' : '●', (audio ? '静音 ' : '隐藏 ') + key, () => {
        checkpoint()
        seq.muted[key] = !seq.muted[key]
        refresh()
      })
      if (!audio) {
        mute.textContent = ''
        icon(mute, seq.muted[key] ? 'hide' : 'eye')
      }
      mute.setAttribute('aria-pressed', !!seq.muted[key])
      row.append(node('b', 'mono', key), node('span', '', labels[i]), mute)
      if (audio) {
        const solo = button('S', '独听 ' + key, () => {
          checkpoint()
          seq.solo = seq.solo === key ? null : key
          refresh()
        })
        solo.setAttribute('aria-pressed', seq.solo === key)
        row.append(solo)
      }
      $('labels').append(row)
    }
  }
  function ruler() {
    // Render the visible ruler only. At shot zoom a full-width canvas either
    // exceeds GPU limits or leaves timecodes blurry at the finest zoom.
    const canvas = $('ticks'),
      scroller = $('scroll')
    const w = $('lines').clientWidth,
      width = scroller.clientWidth,
      left = scroller.scrollLeft
    if (!w || !width) return
    for (const cv of $('clips').querySelectorAll('canvas.voiceWindow')) cv.paintWindow(left, width)
    const frames = Math.max(duration(), 1)
    canvas.style.width = width + 'px'
    if (canvas.width !== width * 2) canvas.width = width * 2
    if (canvas.height !== 54) canvas.height = 54
    const ctx = canvas.getContext('2d')
    ctx.setTransform(2, 0, 0, 2, 0, 0)
    ctx.clearRect(0, 0, width, 27)
    ctx.font = '10px "IBM Plex Mono",monospace'
    const step =
      [
        1,
        2,
        5,
        10,
        ...[1, 2, 5, 10, 20, 30, 60, 120, 300, 600, 900, 1800, 3600].map((n) => Math.round(seq.fps) * n)
      ].find((v) => (v * w) / frames > 100) || frames
    const first = Math.max(0, Math.floor((left * frames) / w / step) * step)
    const last = Math.min(frames, ((left + width) * frames) / w)
    for (let i = first; i < last; i += step) {
      const x = (i * w) / frames - left
      ctx.fillStyle = '#a5abb6'
      ctx.fillText(tc(i), x + 4, 13)
      ctx.fillStyle = '#515764'
      const minor = minorTick(step)
      for (let j = 0; j < step; j += minor) ctx.fillRect(x + (j * w) / frames, 26, 1, j ? -4 : -9)
    }
  }
  let rulerRequest
  $('scroll').onscroll = () => {
    rulerRequest ??= requestAnimationFrame(() => {
      rulerRequest = null
      if (editing()) {
        const box = $('scroll')
        if (!drag && !windowed?.covers(box.scrollLeft, box.clientWidth)) paintTracks()
        ruler()
      }
    })
  }
  function wave(el, c, a, width, span) {
    const cv = node('canvas')
    el.prepend(cv)
    const total = Math.max(16, Math.round((c.len / span) * width))
    const levels = a.peaks
    cv.height = 48
    function draw(left, right) {
      cv.width = right - left
      const ctx = cv.getContext('2d')
      ctx.fillStyle = 'rgba(204,255,248,.78)'
      const seconds = c.len / seq.fps / total
      const source = a.peakSpan || a.durationForCache || a.duration
      const available = levels ? clamp(Math.ceil((source - c.src + a.start) / seconds), left, right) : left
      if (available < right) {
        const hint = a.wavePending ? '正在生成波形…' : '暂无波形'
        cv.setAttribute('aria-label', hint)
        if (right - available >= 90) {
          ctx.font = '12px sans-serif'
          ctx.textAlign = 'center'
          ctx.fillText(hint, (available + right) / 2 - left, 28)
        }
      } else cv.removeAttribute('aria-label')
      if (!levels) return
      const max = peakMax(levels)
      for (let x = left; x < available; x++) {
        if (x % 3 === 2) continue
        const t = x * seconds
        const sec = c.src - a.start + t
        const start = sec - (x % 3) * seconds
        const peak = peakBetween(
          levels,
          start / source,
          Math.min(start + 3 * seconds, c.src - a.start + c.len / seq.fps) / source
        )
        const fade = clamp(
          Math.min(
            c.fadeIn ? (t + (c.fadeHead || 0) / seq.fps) / c.fadeIn : 1,
            c.fadeOut ? ((c.len + (c.fadeTail || 0)) / seq.fps - t) / c.fadeOut : 1
          ),
          0,
          1
        )
        const amp = Math.max(0.7, (((peak / max) * 21 * c.gain) / 100) * fade)
        ctx.fillRect(x - left, 24 - amp, 1, 2 * amp)
      }
    }
    if (total <= 3600) return draw(0, total)
    // A zoomed hour-long take can extend over 60k CSS pixels. Only rasterize
    // the visible slice and a margin, preserving the original time base.
    const origin = (c.at / span) * width
    cv.className = 'voiceWindow'
    let from = -1,
      to = -1
    cv.paintWindow = (left, viewport) => {
      const start = Math.max(0, Math.floor(left - origin))
      const end = Math.min(total, Math.ceil(left - origin + viewport))
      if (end <= start) {
        if (from !== -1) cv.width = 1
        cv.hidden = true
        from = to = -1
        return
      }
      if (start >= from && end <= to) return
      from = Math.max(0, start - 400)
      to = Math.min(total, end + 400)
      cv.hidden = false
      cv.style.left = (from / total) * 100 + '%'
      cv.style.width = ((to - from) / total) * 100 + '%'
      draw(from, to)
    }
    cv.paintWindow($('scroll').scrollLeft, $('scroll').clientWidth)
  }
  function stripMedia(el, key, c, a, width, span) {
    if (c.gap) {
      el.classList.add('gapClip')
      return
    }
    if (key[0] === 'V' || key === 'G1') {
      const frames = node('div', 'frames')
      if (c.still) {
        // At a whole-volume overview there may be hundreds of 2–5 px
        // slivers. Don't decode entire scans for invisible posters.
        const pixels = (c.len / span) * width
        if (pixels < 16) {
          el.classList.add('pageSliver')
          return
        }
        const count = clamp(Math.round(pixels / 82), 1, 24)
        for (let i = 0; i < count; i++) {
          const img = node('img', 'pageThumb')
          observePage(img, sheetAsset(assets, c).file, c.page, c.crop, readingTurn(c))
          frames.append(img)
        }
        el.prepend(frames)
        el.classList.add('stillTile')
        if (c.motion && pixels >= 32)
          for (const key of c.motion) {
            if (key.f < 0 || key.f >= c.len) continue
            const mark = node('i', 'motionTick')
            mark.style.left = (100 * key.f) / Math.max(1, c.len - 1) + '%'
            el.append(mark)
          }
        return
      }
      const images = a.image ? [a.url] : a.images.length ? a.images : a.demo ? [poster(a.name)] : []
      if (images.length) {
        const count = clamp(Math.round(((c.len / span) * width) / 72), 1, 36)
        for (let i = 0; i < count; i++) {
          const img = node('img')
          const ratio =
            ((c.src || 0) - a.start + (((i + 0.5) / count) * c.len) / seq.fps) /
            (a.durationForCache || a.duration)
          img.src = images[clamp(Math.floor(ratio * images.length), 0, images.length - 1)]
          img.draggable = false
          frames.append(img)
        }
      }
      el.prepend(frames)
    } else if (key[0] === 'A') wave(el, c, a, width, span)
  }
  function refreshAsset(a) {
    const span = Math.max(1, duration()),
      width = $('lines').clientWidth
    for (const c of seq.clips) {
      if (c.asset !== a.id) continue
      for (const el of $('clips').querySelectorAll('[data-id="' + c.id + '"]')) {
        el.querySelector('canvas,.frames')?.remove()
        stripMedia(el, el.parentElement.dataset.lane, c, a, width, span)
      }
    }
  }
  let windowed
  function cutLabel(c) {
    const a = assets[c.asset]
    return c.still ? pageLabel(c, a) : c.gap ? '黑场 · 静音' : letters(c) ? c.text : a.name
  }
  function paintTracks() {
    const root = $('clips')
    releaseThumbs(root)
    const width = $('lines').clientWidth
    const span = Math.max(1, drag?.span || duration())
    const scroll = $('scroll')
    windowed = trackWindow(width, scroll.clientWidth, scroll.scrollLeft, span, seq.clips.length)
    const keys = displayTracks()
    const colours = new Map()
    if (root.dataset.lanes !== keys.join(' ')) {
      root.dataset.lanes = keys.join(' ')
      root.replaceChildren(
        ...keys.map((key) => {
          const line = node('div', 'lane ' + key)
          line.dataset.lane = key
          return line
        })
      )
    }
    if (seq.clips.length > 128)
      for (const line of root.children) colours.set(line, getComputedStyle(line).getPropertyValue('--bg'))
    for (const line of root.children) {
      line.replaceChildren()
      const key = line.dataset.lane
      const clips = seq.clips.filter((c) =>
        key === 'A1' ? c.track === 'V1' && !c.gap && assets[c.asset].audio : c.track === key
      )
      if (!clips.length) {
        const prompt =
          key === 'V2'
            ? '从选片添加画中画'
            : key === 'CC'
              ? '＋ 添加字幕'
              : key === 'V1'
                ? comicMode
                  ? '＋ 导入书页'
                  : '添加主画面'
                : key === 'A1'
                  ? '跟随主画面'
                  : '＋ 添加' + labels[tracks.indexOf(key)]
        if (key === 'A1') line.append(node('span', 'empty', prompt))
        else {
          const empty = button(prompt, prompt, () => {
            if (key === 'CC') addText('CC')
            else if (key === 'T1') addText('T1')
            else if (key === 'G1') $('pictureFile').click()
            else if (key === 'A4') $('recordVoice').click()
            else if (comicMode && key === 'V1') $('bookFile').click()
            else if (key[0] === 'V') mode(false)
            else {
              preferredTrack = key
              $('audioFile').click()
            }
          })
          empty.className = 'empty'
          line.append(empty)
        }
      }
      const slivers = []
      for (const c of clips) {
        if (selected !== c.id) {
          if (!windowed.intersects(c)) continue
          if (width > 0 && clips.length > 128 && c.len * width < 16 * span) {
            slivers.push(c)
            continue
          }
        }
        const a = assets[c.asset],
          el = node('div', 'cut')
        el.classList.toggle('tiny', (c.len / span) * width < 32)
        el.toggleAttribute('data-start', (c.at / span) * width < 13)
        el.toggleAttribute('data-stop', ((span - end(c)) / span) * width < 13)
        el.dataset.id = c.id
        const name = cutLabel(c)
        el.title = name + ' · ' + tc(c.len)
        el.classList.toggle('selected', inSelection(c.id))
        el.classList.toggle('primaryCut', c.id === selected)
        if (letters(c)) el.style.setProperty('--text-color', c.color)
        el.classList.toggle(
          'off',
          !!seq.muted[key] || (key[0] === 'A' && (c.muted || (!!seq.solo && seq.solo !== key)))
        )
        el.style.left = (c.at / span) * 100 + '%'
        el.style.width = (c.len / span) * 100 + '%'
        stripMedia(el, key, c, a, width, span)
        el.append(node('span', 'caption', name))
        for (const side of ['left', 'right']) {
          const h = node('i', 'grip ' + side)
          h.dataset.side = side
          h.title = (side === 'left' ? '裁入点' : '裁出点') + ' · 按住 Alt 暂停吸附'
          el.append(h)
        }
        line.append(el)
      }
      if (slivers.length) {
        const strip = overview(
          line,
          slivers,
          windowed,
          inSelection,
          (c) => cutLabel(c) + ' · ' + tc(c.len),
          colours.get(line)
        )
        strip.classList.toggle('off', !!seq.muted[key] || (key[0] === 'A' && !!seq.solo && seq.solo !== key))
      }
    }
  }
  function refresh() {
    playback = null
    envelope = musicEnvelope(seq)
    $('comicStart').hidden = !comicMode || !!seq.clips.length
    if (!multi.has(selected)) multi.clear()
    else if (multi.size)
      multi = new Set(seq.clips.filter((c) => c.track === 'CC' && multi.has(c.id)).map((c) => c.id))
    const count = subtitleSelection().length
    $('batch').hidden = count < 2
    $('batchCount').textContent = '已选 ' + count
    $('copy').title = count > 1 ? '多选时可批量校时和修改样式' : '复制片段 (D)'
    $('remove').title = count > 1 ? '删除所选 ' + count + ' 条字幕' : '移除片段 (Delete)'
    at = clamp(at, 0, Math.max(0, duration() - 1))
    const [width, height] = dimensions(seq)
    $('ratio').value = seq.ratio || 'source'
    $('fileStats').textContent = width + ' × ' + height + '     ' + Number(seq.fps.toFixed(3)) + ' fps'
    $('programLength').textContent = tc(duration())
    $('shuttle').max = Math.max(1, duration() - 1)
    $('snapshot').disabled = !mainCuts(seq).length
    $('bookPace').hidden = !seq.clips.some((c) => c.track === 'V1' && c.still)
    $('projectSpec').textContent = width + ' × ' + height + '  /  ' + Number(seq.fps.toFixed(3)) + ' fps'
    $('seqDuration').textContent = tc(duration())
    $('count').textContent = mainCuts(seq).length || ''
    $('undo').disabled = !past.length
    $('redo').disabled = !future.length
    $('remove').disabled = !chosen()
    $('copy').disabled = !chosen() || count > 1
    $('addGap').disabled = $('markPoint').disabled = !mainCuts(seq).length
    $('deliver').disabled = !mainCuts(seq).length
    heading()
    for (const tile of $('assets').children)
      tile.classList.toggle('current', Number(tile.dataset.asset) === chosen()?.asset)
    if (pane === 'sub') captions.sync()
    if (pane === 'color') updateLook()
    if (pane === 'audio') mix.sync(true)
    inspector()
    trackControls()
    markRuler()
    ruler()
    paintTracks()
    updateClock()
    resize()
  }
  function zoom(v) {
    const scroller = $('scroll')
    const ratio = at / Math.max(1, duration())
    const screenX = $('lines').clientWidth * ratio - scroller.scrollLeft
    const max = Math.min(8192, Math.floor(8e6 / Math.max(1, scroller.clientWidth)))
    const slider = $('magnify')
    if (v <= 1) slider.max = 48
    else if (v > +slider.max) slider.max = Math.min(max, Math.ceil(v * 1.25))
    slider.value = v
    slider.title = '时间线 ' + slider.value + '× · 0 适配全部 · Z 聚焦选中'
    $('lines').style.width = Number($('magnify').value) * 100 + '%'
    scroller.scrollLeft = $('lines').clientWidth * ratio - clamp(screenX, 0, scroller.clientWidth - 1)
    ruler()
    paintTracks()
    ensureVisible()
  }
  $('magnify').oninput = (e) => zoom(e.target.value)
  $('less').onclick = () => zoom(+$('magnify').value / 1.5)
  $('more').onclick = () => zoom(+$('magnify').value * 1.5)
  $('fitAll').onclick = () => zoom(1)
  $('focusSelection').onclick = () => {
    const items = chosenItems()
    if (!items.length) return
    const start = Math.min(...items.map((v) => v.at)),
      stop = Math.max(...items.map(end))
    focusSpan(start, stop, 1.5)
  }
  function focusSection() {
    const area = sections(seq).find((s) => s.from <= at && at < s.to)
    if (!area) return toast('请先添加标记来划分段落')
    focusSpan(area.from, area.to, 1.065)
  }
  function focusSpan(start, stop, margin) {
    zoom(Math.max(1, duration() / Math.max(1, (stop - start) * margin)))
    if (at < start || at >= stop) seek(start)
    const view = $('scroll')
    view.scrollLeft = ((start + stop) * $('lines').clientWidth) / (2 * duration()) - view.clientWidth / 2
    if (!windowed.covers(view.scrollLeft, view.clientWidth)) paintTracks()
    ruler()
  }
  new ResizeObserver(() => {
    if (editing() && !drag) {
      ruler()
      paintTracks()
    }
  }).observe($('scroll'))
  let drag
  const dragTime = node('output', 'dragTime mono')
  function moveTiles(clip) {
    // Reuse the strip and waveform canvases while the pointer is moving.
    // Only redraw the cropped film and audio when the edit is committed.
    const { span, orig, side, tiles, mark, error } = drag
    for (const strip of $('clips').querySelectorAll('.timeOverview')) strip.redraw(seq.clips)
    const clips = new Map(seq.clips.map((c) => [c.id, c]))
    for (const tile of tiles) {
      const c = clips.get(tile.id)
      if (!c) {
        tile.el.hidden = true
        continue
      }
      if (tile.el.hidden) tile.el.hidden = false
      if (c.at !== tile.at) {
        tile.el.style.left = (c.at / span) * 100 + '%'
        tile.at = c.at
      }
      if (c.len !== tile.len) {
        tile.el.style.width = (c.len / span) * 100 + '%'
        tile.len = c.len
      }
      if (c.track.startsWith('A') && tile.el.parentElement.dataset.lane !== c.track) {
        const lane = $('clips').querySelector('.lane.' + c.track)
        lane?.append(tile.el)
      }
    }
    const pos = side === 'right' ? end(clip) : clip.at
    const start =
      clip.track === 'V1' && !clip.gap && !clip.still
        ? Math.round(((assets[clip.asset].offset || 0) + clip.src) * seq.fps)
        : clip.at
    for (const [key, frame] of [
      ['left', start],
      ['right', start + clip.len],
      ['length', clip.len]
    ]) {
      const field = $('trim-' + key)
      if (field) field.value = tc(frame)
    }
    const diff = side ? (side === 'left' ? orig.len - clip.len : clip.len - orig.len) : clip.at - orig.at
    const op =
      side === 'left'
        ? '裁入点'
        : side === 'right'
          ? '裁出点'
          : orig.track === 'V1'
            ? '镜头排序'
            : drag.ids.length > 1
              ? '移动 ' + drag.ids.length + ' 条'
              : '移动整段'
    const target = mark ? '   吸附 ' + mark.name + ' ' + tc(mark.frame) : drag.bypass ? '   已暂停吸附' : ''
    dragTime.textContent =
      error || op + '   ' + tc(pos) + '   ' + (diff > 0 ? '+' : '') + diff + ' 帧' + target
    dragTime.classList.toggle('blocked', !!error)
    $('snapLine').hidden = !mark || !!error
    if (mark) $('snapLine').style.left = (100 * mark.frame) / span + '%'
    const screen = $('scroll').getBoundingClientRect()
    const x = drag.rect.left + (pos / span) * drag.rect.width
    const pad = Math.min(170, screen.width * 0.5)
    dragTime.style.left = clamp(x, screen.left + pad, screen.right - pad) + 'px'
    dragTime.style.top = screen.top - 33 + 'px'
    if (!dragTime.isConnected) document.body.append(dragTime)
  }
  $('lines').onpointerdown = (e) => {
    if (drag || e.button !== 0 || !duration() || e.target.closest('button')) return
    stop()
    const rect = $('lines').getBoundingClientRect()
    const frame = clamp(Math.floor(((e.clientX - rect.left) * duration()) / rect.width), 0, duration() - 1)
    // A selected sliver has a minimum UI width. Its body can visually cover
    // a neighbour, so defer to frame-space picking except on a real grip.
    const cut = e.target.closest('.cut')
    const strip = e.target.closest('.lane')?.querySelector('.timeOverview')
    const hit = !e.target.dataset.side && strip?.hit(frame)
    const el = hit ? strip : cut
    if (el) {
      const id = hit?.id ?? Number(el.dataset.id)
      if (el.parentElement.dataset.lane === 'CC' && (e.metaKey || e.ctrlKey || e.shiftKey))
        return selectCue(id, e)
      if (!multi.has(id) || e.target.dataset.side) multi.clear()
      selected = id
      section = el.parentElement.dataset.lane.startsWith('A')
        ? 'audio'
        : pane === 'color'
          ? 'grade'
          : 'picture'
    }
    const c = el && chosen(),
      side = e.target.dataset.side
    drag = {
      x: e.clientX,
      y: e.clientY,
      pointer: e.pointerId,
      rect,
      side,
      orig: c,
      ids: c ? chosenItems().map((item) => item.id) : [],
      before: seq,
      span: duration(),
      frame,
      cursor: at
    }
    $('lines').setPointerCapture(e.pointerId)
    if (!side) seek(c ? clamp(frame, c.at, end(c) - 1) : frame, false)
    if (el) {
      inspector()
      paintTracks()
      updateClock()
    }
  }
  function dragFrame(e) {
    if (!drag) return
    const { x, rect, side, orig, before, span, frame, ids } = drag
    const unit = span / rect.width
    const delta = Math.round((e.clientX - x) * unit)
    if (!orig) return seek(frame + delta, false)
    const audioMove = !side && orig.track.startsWith('A')
    if (
      !dragging &&
      Math.abs(e.clientX - x) < (side ? 1 : 2) &&
      (!audioMove || Math.abs(e.clientY - drag.y) < 5)
    )
      return
    if (!dragging) {
      dragging = true
      const moving = new Set(ids)
      drag.tiles = [...$('clips').querySelectorAll('.cut')].map((el) => ({ el, id: +el.dataset.id }))
      drag.marks = [
        ...(before.markers || []).map((m) => ({ frame: m.at, name: m.name })),
        { frame: drag.cursor, name: '播放头' },
        { frame: 0, name: '片头' },
        ...before.clips
          .filter((v) => !moving.has(v.id))
          .flatMap((v) => [
            { frame: v.at, name: v.track + ' 入点' },
            { frame: end(v), name: v.track + ' 出点' }
          ])
      ]
      const group = before.clips.filter((v) => moving.has(v.id))
      drag.bounds = side
        ? [side === 'left' ? orig.at : end(orig)]
        : [Math.min(...group.map((c) => c.at)), Math.max(...group.map(end))]
      $('lines').dataset.operation = side || 'move'
    }
    drag.bypass = e.altKey
    const snapped = snapDelta(
      drag.bounds,
      delta,
      drag.marks,
      unit,
      snap && !e.altKey && (side || orig.track !== 'V1')
    )
    drag.mark = snapped.mark
    let draft
    if (side) {
      draft = trimPlan(before, orig.id, side, snapped.delta, assets[orig.asset]?.duration)
    } else if (orig.track === 'V1') {
      const copy = {
        ...before,
        clips: before.clips.map((v) => (v.track === 'V1' || v.anchor ? { ...v } : v))
      }
      const list = mainCuts(copy).filter((v) => v.id !== orig.id)
      const center = orig.at + orig.len / 2 + delta
      list.splice(
        list.filter((v) => center > v.at + v.len / 2).length,
        0,
        copy.clips.find((v) => v.id === orig.id)
      )
      pack(list)
      followShots(copy, before)
      draft = { clips: copy.clips, error: collisionMessage(copy.clips) }
    } else {
      let source = before
      if (audioMove) {
        const track = document.elementFromPoint(e.clientX, e.clientY)?.closest('.lane')?.dataset.lane
        if (track === 'A2' || track === 'A3' || track === 'A4')
          source = { ...before, clips: before.clips.map((v) => (v === orig ? { ...v, track } : v)) }
      }
      draft = shiftPlan(source, ids, snapped.delta)
    }
    drag.error = draft.error
    seq = draft.error ? before : { ...before, clips: draft.clips }
    const c = chosen()
    at = side === 'right' ? end(c) - 1 : c.at
    moveTiles(c)
    updateClock()
    sync(true)
  }
  function flushDrag() {
    if (!drag) return
    const e = drag.event
    drag.event = drag.request = null
    if (e) dragFrame(e)
  }
  $('lines').onpointermove = (e) => {
    if (!drag) return
    drag.event = e
    drag.request ??= requestAnimationFrame(flushDrag)
  }
  $('lines').onpointercancel = () => {
    if (drag) drag.cancelled = true
  }
  $('lines').onlostpointercapture = () => {
    if (!drag) return
    if (drag.request) {
      cancelAnimationFrame(drag.request)
      flushDrag()
    }
    dragTime.remove()
    delete $('lines').dataset.operation
    $('snapLine').hidden = true
    if (drag.cancelled || drag.error) {
      seq = drag.before
      at = drag.cursor
      if (drag.error && !drag.cancelled) toast(drag.error)
    } else if (dragging) {
      const current = chosen()
      const changed = ['at', 'len', 'track', 'src'].some((k) => current[k] !== drag.orig[k])
      if (changed) {
        const next = seq,
          nextFrame = at
        seq = drag.before
        at = drag.cursor
        checkpoint()
        seq = next
        at = nextFrame
      } else seq = drag.before
    } else if (drag.orig) multi.clear()
    else if (atPlayhead() && !multi.size) selected = atPlayhead().id
    drag = null
    dragging = false
    refresh()
  }
  const canSave = () => !!(mainCuts(seq).length || (!seq.clips.length && (pins.length || seq.script?.trim())))
  function projectJson() {
    const state = { ...seq }
    if (pins.length)
      state.selections = pins.map(({ name, size, label, from, to, fps }) => ({
        name,
        size,
        label,
        from,
        to,
        fps
      }))
    return serialize(state, assets)
  }
  function saveProject() {
    if (!canSave()) return toast('添加文稿、收藏选段或加入片段后即可保存工程。')
    const json = projectJson()
    const a = node('a')
    a.href = URL.createObjectURL(new Blob([json], { type: 'application/json' }))
    a.download = outputName() + '.clip.json'
    dirty = false
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 15000)
    toast(
      seq.clips.some((c) => c.track === 'A4')
        ? '工程已保存。换电脑前请同时保存口播 WAV 和原始书页。'
        : '工程已生成，请保留本机原始影音、书籍和图片。'
    )
  }
  function projectMenu() {
    host.pause()
    stop()
    host.dialog('本地工程', $('projects').innerHTML)
    $('albumProject').hidden = !mainCuts(seq).length
    $('albumProject').onclick = () => {
      $('modal').close()
      $('reelSwap').click()
    }
    $('rename').value = seq.name || '未命名工程'
    $('rename').onchange = (e) => {
      const name = e.target.value.trim()
      if (!name || name === seq.name) return
      checkpoint()
      seq.name = name
      heading()
    }
    $('newProject').onclick = () => {
      const clear = () => {
        $('modal').close()
        if (seq.clips.length || current || pins.length || seq.script) checkpoint(true)
        for (const a of assets) a.visible = false
        pins.length = 0
        showPins()
        startClean()
        dirty = false
      }
      if (!dirty) {
        clear()
        return
      }
      host.dialog(
        '新建工程',
        '<p>当前工程有未保存的更改。新建后仍可返回剪辑面板撤销。</p><button id="keep" class="primary">保存当前工程并新建</button><button id="emptyProject">直接新建</button>'
      )
      $('keep').disabled = !canSave()
      $('keep').onclick = () => {
        saveProject()
        clear()
      }
      $('emptyProject').onclick = clear
    }
    $('mergeVoice').hidden = !mainCuts(seq).length || !seq.clips.some((c) => c.track === 'CC')
    $('mergeVoice').onclick = mergeNarration
    $('saveKit').disabled = !canSave()
    $('saveKit').onclick = () => {
      const sources = projectIds(seq).map((i) => assets[i])
      const subs = seq.clips.filter((c) => c.track === 'CC')
      try {
        portable(
          host,
          outputName(),
          projectJson(),
          sources,
          seq.script,
          subs.length ? asSrt(subs, seq.fps) : ''
        )
      } catch (error) {
        toast(error.message)
      }
    }
    $('saveProject').disabled = !canSave()
    $('saveProject').onclick = () => {
      $('modal').close()
      saveProject()
    }
    const takes = [
      ...new Map(
        seq.clips.flatMap((c) => {
          const asset = assets[c.asset]
          return asset?.take ? [[asset.file.name, asset.file]] : []
        })
      ).values()
    ]
    if (takes.length && typeof window.showDirectoryPicker === 'function') {
      const backup = $('backupVoice'),
        info = $('backupDetails')
      backup.hidden = info.hidden = false
      const size = takes.reduce((n, file) => n + file.size, 0)
      const help =
        '新建文件夹，保存工程、提词稿、字幕和 ' +
        takes.length +
        ' 个原始 WAV（' +
        (size / 1e6).toFixed(1) +
        ' MB）。书籍、图片和其他影音仍需保留。'
      info.textContent = help
      backup.onclick = async () => {
        const ctrl = new AbortController()
        const stop = () => ctrl.abort()
        $('modal').addEventListener('close', stop, { once: true })
        const controls = [...$('message').querySelectorAll('button,input')].filter((el) => !el.disabled)
        controls.forEach((el) => (el.disabled = true))
        let picked = false
        try {
          const root = await window.showDirectoryPicker({ id: 'clip-vo', mode: 'readwrite' })
          picked = true
          const srt = asSrt(
            seq.clips.filter((c) => c.track === 'CC'),
            seq.fps
          )
          const name = await saveNarrationFolder(
            root,
            { takes, json: projectJson(), script: seq.script, srt },
            ctrl.signal,
            (file) => (info.textContent = '正在保存 ' + file + '，关闭窗口将取消后续写入。')
          )
          if (ctrl.signal.aborted) return
          dirty = false
          info.textContent =
            '已备份至 ' +
            root.name +
            ' / ' +
            name +
            '。重开 Project.clip.json 后，按文件夹批量关联录音和原素材。'
        } catch (error) {
          info.textContent =
            !picked && error.name === 'AbortError'
              ? help
              : '备份未完成，请检查文件夹写入权限和剩余空间。' + error.message
        } finally {
          $('modal').removeEventListener('close', stop)
          controls.forEach((el) => (el.disabled = false))
        }
      }
    }
    $('loadProject').onclick = () => $('projectFile').click()
    $('projectFile').onchange = (e) => {
      const files = [...e.target.files]
      e.target.value = ''
      if (!files.length) return
      if (files.some(isZip) || files.some(isProject)) return imports(files)
      return openSaved(files, files)
    }
  }
  async function openSaved(choices, supplied, f = choices[0]) {
    try {
      if (f.size > 12e6) throw Error('工程文件过大')
      const saved = parseProject(await f.text())
      host.dialog(
        '关联工程素材',
        '<p id="missing"></p><button id="pickRefs">从本机选择原素材</button><input type="file" id="refs" multiple hidden><button id="pickRefFolder">按文件夹批量关联</button><input type="file" id="refFolder" webkitdirectory multiple hidden><button id="restore" class="primary">载入时间线</button><div id="restoreStatus"></div>'
      )
      const refs = referenceIndex([...saved.assets, ...(saved.project.selections || [])])
      refs.add(assets.filter((a) => a.visible).map((a) => a.file))
      refs.add(supplied)
      const { project: p } = saved
      const overview = node('p', 'kitSummary')
      overview.textContent =
        (p.name || f.name) +
        ' · ' +
        mainCuts(p).length +
        ' 镜 · ' +
        p.clips.filter((c) => c.track === 'CC').length +
        ' 条字幕 · ' +
        p.width +
        ' × ' +
        p.height
      $('message').prepend(overview)
      const abort = new AbortController()
      $('modal').addEventListener('close', () => abort.abort(), { once: true })
      projectChoices(choices, f, (choice) => {
        abort.abort()
        openSaved(choices, supplied, choice)
      })
      const find = refs.find
      function showMissing() {
        const missing = new Set(
          saved.assets
            .filter((a) => !a.demo && !find(a))
            .map((a) => [a.folder, a.name].filter(Boolean).join(' / '))
        )
        const extra = new Set(
          (saved.project.selections || [])
            .filter((pin) => !find(pin) && !saved.assets.some((ref) => matches(pin, ref)))
            .map((pin) => pin.name)
        )
        const names = (list) =>
          [...list].slice(0, 5).join('、') + (list.size > 5 ? ' 等 ' + list.size + ' 个文件' : '')
        const hint = missing.size ? '请关联 ' + names(missing) + '。' : ''
        $('missing').textContent =
          hint +
          (extra.size
            ? '候选原片可稍后关联 · ' + names(extra)
            : missing.size
              ? ''
              : '素材已就绪。载入后可撤销以返回原时间线。')
        $('restore').textContent = saved.project.clips.length
          ? '载入时间线'
          : saved.project.script
            ? '载入文稿'
            : '载入选段夹'
        $('restore').disabled = missing.size > 0
        $('pickRefs').hidden = $('pickRefFolder').hidden = !missing.size && !extra.size
        $('pickRefs').textContent = saved.assets.some((a) => a.book && !find(a))
          ? '选择原书或整组 Clip 分包'
          : '从本机选择原素材'
      }
      $('pickRefs').onclick = () => $('refs').click()
      $('pickRefFolder').onclick = () => $('refFolder').click()
      $('refFolder').onchange = $('refs').onchange = async (e) => {
        const selected = [...e.target.files]
        const zipped = e.target.id === 'refs' && selected.some(isZip)
        e.target.value = ''
        if (!selected.length) return
        const status = $('restoreStatus')
        $('pickRefs').disabled = $('pickRefFolder').disabled = true
        try {
          if (zipped) status.textContent = '正在校验本机分包…'
          const local = zipped
            ? await expand(
                selected,
                (n, name) => {
                  status.textContent = n + '% · ' + name
                },
                abort.signal
              )
            : selected
          if (abort.signal.aborted) return
          refs.add(local)
          status.textContent = ''
          showMissing()
          if ($('restore').disabled) status.textContent = '请继续选择缺少的素材，核对文件名与大小。'
        } catch (err) {
          if (!abort.signal.aborted) status.textContent = err.message
        } finally {
          if (!abort.signal.aborted) $('pickRefs').disabled = $('pickRefFolder').disabled = false
        }
      }
      showMissing()
      const takes = saved.assets.filter((a) => a.take && !find(a))
      if (takes.length) {
        $('restoreStatus').textContent = '正在查找本机录音…'
        const found = await Promise.all(takes.map(loadTake))
        if (abort.signal.aborted) return
        refs.add(found.filter(Boolean))
        $('restoreStatus').textContent = found.every(Boolean)
          ? '已关联 ' + takes.length + ' 条本机录音。'
          : '未找到的录音请手动关联原始 WAV。'
        showMissing()
      }
      $('restore').onclick = async () => {
        $('restore').disabled = true
        const files = []
        try {
          startup?.abort()
          for (const ref of saved.assets) {
            if (abort.signal.aborted) return
            let original = find(ref)
            if (ref.demo) {
              original = original || (await sampleFile(ref.name, abort.signal))
            }
            let file = original
            if (ref.book) {
              $('restoreStatus').textContent = '核对书页 · ' + ref.name
              const source = await describeBook(file)
              if (source.pages !== ref.pages || source.kind !== ref.book) throw Error('卷册页数不符。')
            }
            if (ref.offset !== null) {
              $('restoreStatus').textContent = '正在使用本地引擎还原 ' + ref.name
              file = await extract(original, ref, abort.signal)
            }
            files.push({ file, original })
          }
          if (abort.signal.aborted) return
          checkpoint(true)
          const mapping = saved.assets.map((a, i) => {
            const { file, original } = files[i]
            const item = assetFor(file, {
              name: original.name,
              demo: a.demo,
              visible: true,
              music: a.music,
              image: a.image,
              book: a.book,
              pages: a.pages,
              take: a.take,
              audio: a.audio,
              width: a.width,
              height: a.height,
              duration: a.duration,
              original,
              offset: a.offset
            })
            if (a.offset !== null) {
              item.visible = false
              assetFor(original)
            }
            const c = saved.project.clips.find((x) => !letters(x) && x.asset === i)
            if (c && !item.analyzed && !a.image && !a.book) {
              // Every edit of one audio file shares the same source clock,
              // including later cuts that are outside the first cut's range.
              const whole = a.music || a.take || a.duration <= 90
              item.start = whole ? 0 : c.src
              item.durationForCache = whole ? a.duration : c.len / saved.project.fps
              if (!restorePreview(item)) cache(item)
            }
            return item.id
          })
          seq = saved.project
          // A saved edit is a user's project, even if it began as a sample.
          delete seq.demo
          multi.clear()
          pins.splice(0, pins.length, ...(seq.selections || []))
          delete seq.selections
          for (const pin of pins) {
            const source = find(pin)
            if (source) assetFor(source, { visible: true })
          }
          showPins()
          const ids = new Map(seq.clips.map((c) => [c.id, ++uid]))
          for (const c of seq.clips) {
            if (!letters(c) && !c.gap) c.asset = mapping[c.asset]
            if (c.spread) c.spread.asset = mapping[c.spread.asset]
            if (c.anchor) c.anchor = ids.get(c.anchor)
            c.id = ids.get(c.id)
          }
          selected = mainCuts(seq)[0]?.id ?? null
          const first = assets[mainCuts(seq).find((c) => !c.gap)?.asset]
          const papers = files.map((v) => v.file).filter((f) => isBook(f) || isImage(f))
          if (papers.length) books.add(papers, false)
          current =
            first && !first.book && !first.image
              ? assetFor(first.original || first.file, { visible: true, demo: !!first.demo })
              : null
          if (!current || host.selection()?.file !== current.file) {
            host.empty()
            captions.load(current)
          }
          section = 'picture'
          dirty = false
          openPane(comicMode && first && (first.book || first.image) ? 'books' : 'library')
          at = 0
          $('modal').close()
          if (seq.clips.length) {
            mode(true)
            zoom(1)
          } else {
            mode(comicMode && !pins.length, false)
            const pin = pins.find(linkedPin)
            if (pin) await recall(pin)
            else if (seq.script) $('recordVoice').click()
            else toast('选段夹已载入。点击候选选段即可关联原片。')
          }
        } catch (e) {
          if (!abort.signal.aborted) {
            $('restoreStatus').textContent = '还原失败，请检查本地引擎与原素材。' + e.message
            $('restore').disabled = false
          }
        }
      }
    } catch (error) {
      $('modal').close()
      toast(error.message)
    }
  }
  $('project').onclick = projectMenu

  function shortcuts(e) {
    if (e.isComposing) return false
    if (drag) {
      if (e.key === 'Escape') {
        drag.cancelled = true
        $('lines').releasePointerCapture(drag.pointer)
      }
      return !['Alt', 'Shift', 'Control', 'Meta'].includes(e.key)
    }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'e' && editing()) {
      $('deliver').click()
      return true
    }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
      saveProject()
      return true
    }
    if (
      !$('modal').contains(e.target) &&
      e.target.matches('input:not([type=range],[type=checkbox]),select,textarea')
    )
      return false
    if (e.target.matches('input[type=checkbox]') && e.key === ' ') return false
    if (e.target.matches('input[type=range]') && e.key.startsWith('Arrow')) return false
    if (!e.altKey && !e.ctrlKey && !e.metaKey && e.key.toLowerCase() === 'b' && !editing()) {
      $('pin').click()
      return true
    }
    if (!editing() && (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
      history(e.shiftKey ? future : past, e.shiftKey ? past : future)
      return true
    }
    if (!editing()) {
      if (e.key === 'Enter' && !e.target.closest('button')) {
        add('V1')
        return true
      }
      return false
    }
    const k = e.key.toLowerCase()
    if ((e.ctrlKey || e.metaKey) && k === 'z') {
      $(e.shiftKey ? 'redo' : 'undo').click()
      return true
    }
    if (e.ctrlKey || e.metaKey || e.altKey) return false
    if (k === 'b' || (e.shiftKey && k === 'r')) {
      if (!e.repeat) {
        if (k === 'r') replayPoint(at)
        else if (e.shiftKey) review.open()
        else review.mark()
      }
      return true
    }
    if (e.shiftKey && k === 'z') {
      focusSection()
      return true
    }
    if (e.shiftKey && k === 'm') {
      $('markPoint').click()
      return true
    }
    if (k === 'escape' && multi.size) {
      multi.clear()
      refresh()
      return true
    }
    if (k === ',' || k === '.' || e.code === 'Comma' || e.code === 'Period') {
      if (chosen()?.track !== 'V1') move((e.code === 'Comma' || k === ',' ? -1 : 1) * (e.shiftKey ? 10 : 1))
      return true
    }
    if (e.shiftKey && k === 'f') {
      matchSource()
      return true
    }
    const id = {
      ' ': 'run',
      arrowleft: 'stepBack',
      arrowright: 'stepNext',
      s: 'split',
      n: 'snap',
      g: 'pc',
      j: 'shotGuide',
      u: 'safeArea',
      r: 'audition',
      z: 'focusSelection',
      c: 'quickCC',
      t: 'quickText',
      delete: 'remove',
      backspace: 'remove',
      d: 'copy',
      m: 'listen',
      f: 'expand',
      '+': 'more',
      '=': 'more',
      '-': 'less',
      0: 'fitAll',
      '?': 'keys'
    }[k]
    if (!id || !$(id)) return false
    $(id).click()
    return true
  }
  function outputName() {
    return (seq.name || 'Clip Studio').replace(/[\\/:*?"<>|\x00-\x1f]/g, '-').slice(0, 80)
  }
  function encode(params, project = seq) {
    const refs = {}
    for (const c of project.clips) {
      if (letters(c) || c.gap || c.at >= params.to || end(c) <= params.from) continue
      for (const id of c.spread ? [c.asset, c.spread.asset] : [c.asset]) {
        const a = assets[id]
        refs[id] ??= { file: a.file, audio: a.audio }
      }
    }
    host.encode({ p: project, assets: refs, name: outputName() + '.mp4', ...params })
  }
  $('snapshot').onclick = () => {
    stop()
    const [width, height] = dimensions(seq)
    encode({ width, height, still: at })
  }
  $('deliver').onclick = () => {
    stop()
    host.dialog('导出成片', $('delivery').innerHTML)
    const captions = seq.clips.filter((c) => c.track === 'CC')
    $('burnCC').checked = !seq.muted.CC
    $('withCC').hidden = !captions.length
    const videoEnd = end(mainCuts(seq).at(-1))
    const range = $('renderRange')
    const cuts = mainCuts(seq)
    const index = cuts.findIndex((c) => c.at <= at && at < end(c))
    const regions = new Map([['all', { from: 0, to: duration(), name: '' }]])
    const addRegion = (id, label, region) => {
      regions.set(id, region)
      range.append(new Option(label + ' · ' + tc(region.to - region.from), id))
    }
    if (index >= 0 && (cuts.length > 1 || videoEnd < duration())) {
      const c = cuts[index],
        name = '镜头 ' + (index + 1)
      addRegion('shot', '当前' + name, { from: c.at, to: end(c), name })
    }
    const selectedCut = chosen()
    if (selectedCut && selectedCut.track !== 'V1') {
      const name = '所选 ' + selectedCut.track + ' 区间'
      addRegion('selection', name, { from: selectedCut.at, to: end(selectedCut), name })
    }
    const chapters = sections(seq)
    const batch = () => range.value === 'chapters'
    const custom = () => range.value === 'custom'
    const contiguous = () => range.value === 'continuous'
    const first = $('batchFirst'),
      last = $('batchLast')
    const renderIn = $('renderIn'),
      renderOut = $('renderOut')
    const total = duration()
    renderIn.value = tc(0)
    renderOut.value = tc(total)
    range.append(new Option('自定入点与出点…', 'custom'))
    const canBatch = typeof window.showDirectoryPicker === 'function'
    if (chapters.length > 1) {
      range.append(new Option('连续章节合成一条…', 'continuous'))
      if (canBatch) range.append(new Option('按标记分章导出…', 'chapters'))
      chapters.forEach((part, i) => {
        first.append(new Option(part.name, i))
        last.append(new Option(part.name, i))
      })
      last.value = chapters.length - 1
    }
    chapters.forEach((part, i) => addRegion('chapter-' + i, part.name, part))
    function bounds() {
      let region = regions.get(range.value)
      if (batch() || contiguous()) {
        region = {
          from: chapters[+first.value].from,
          to: chapters[+last.value].to,
          name: '第' + (+first.value + 1) + '至' + (+last.value + 1) + '段'
        }
      } else if (custom()) {
        const from = parsePosition(renderIn.value, seq.fps),
          to = parsePosition(renderOut.value, seq.fps)
        if (!Number.isSafeInteger(from) || !Number.isSafeInteger(to) || from < 0 || from >= to || to > total)
          return
        region = { from, to, name: tc(from) + '-' + tc(to) }
      }
      const { from, to: stop, name } = region
      const hasTail = from < videoEnd && videoEnd < stop
      const to = hasTail && $('stopAtVideo').checked ? videoEnd : stop
      const suffix = name ? '-' + name.replace(/[\\/:*?"<>|\x00-\x1f]/g, '-') : ''
      return { from, to, file: outputName() + suffix, hasTail, stop }
    }
    const disk = typeof window.showSaveFilePicker === 'function'
    $('streamOut').hidden = !disk
    const mp4Info = $('codecInfo').textContent
    function sizes() {
      const region = bounds()
      const multiple = batch()
      $('batchOptions').hidden = !(multiple || contiguous())
      $('customRange').hidden = !custom()
      $('rangeNote').classList.toggle('error', !region)
      $('streamOut').hidden = !disk && !multiple
      $('saveSRT').hidden = multiple
      $('streamOut').disabled = $('saveSRT').disabled = !region
      if (!region) {
        $('summary').textContent = outputName() + ' · 请检查时间范围'
        $('rangeNote').hidden = false
        $('rangeNote').textContent = '请输入有效时间。入点需早于出点，出点最晚为 ' + tc(total) + '。'
        $('bounce').disabled = true
        $('smaller').hidden = $('limit').hidden = $('tailRow').hidden = $('diskTip').hidden = true
        $('estimate').textContent = ''
        return
      }
      const { from, to, file, hasTail, stop } = region
      const frames = to - from
      const hasCaptions = captions.some((c) => c.at < to && end(c) > from)
      $('batchCaptions').hidden = !multiple || !hasCaptions
      $('tailRow').hidden = !hasTail
      $('tailTime').textContent = tc(Math.max(0, stop - videoEnd))
      $('rangeNote').hidden = range.value === 'all'
      $('rangeNote').textContent =
        tc(from) + ' → ' + tc(to) + ' · 不含出点。成片和 SRT 从零计时，原时间线不变。'
      if (multiple) {
        const count = chapterJobs(chapters, from, to).length
        $('rangeNote').textContent =
          count + ' 个独立视频 · 自动新建子文件夹，逐章写入。中断后已完成的章节保留，可从剩余章节继续。'
      }
      $('withCC').hidden = !hasCaptions
      const master = $('movieFormat').value === 'mov'
      $('movieType').textContent = master ? 'MOV' : 'MP4'
      $('compressionRow').hidden = master
      $('bounce').hidden = master || multiple
      $('streamOut').textContent = multiple
        ? '选择文件夹并分章导出'
        : master
          ? '保存无损 MOV 到本机'
          : '直接写入本机文件'
      $('codecInfo').textContent = master
        ? '适合留档和后期制作。请用 VLC 或支持 QuickTime Animation 的剪辑软件打开。网页预览和直接发布请选 MP4。'
        : mp4Info
      const cap = +$('quality').value,
        quality = $('bitrate').value
      const { width, height, bitrate, mb, tooLarge } = exportSpec(seq, frames, cap, quality)
      const alternative = !master && tooLarge && previewAlternative(seq, frames, cap, quality)
      $('summary').textContent =
        outputName() + '  ·  ' + tc(frames) + '  /  ' + Number(seq.fps.toFixed(3)) + ' fps'
      $('actualSize').textContent = width + ' × ' + height
      const [sourceW, sourceH] = dimensions(seq)
      $('capHint').textContent =
        (cap && sourceW === width && sourceH === height
          ? '合成尺寸已在上限内，将按原尺寸导出。'
          : '分辨率仅设上限。') +
        '不会自动放大。' +
        (master
          ? '按实际输出尺寸逐帧保存 8 位 RGB。放大扫描件不会增加原图细节。'
          : seq.clips.some((c) => c.still)
            ? '书页按原文件渲染，MP4 会重新编码。需无损静帧可用监看器上的相机导出 PNG。'
            : '')
      if (master) {
        const audio = seq.clips.some((c) => c.at < to && end(c) > from && audibleSource(seq, assets, c))
        const bound = fileSize(masterSpace(seq, frames, width, height, audio, from))
        $('estimate').textContent = audio ? '无损 RGB · 48 kHz / 16 位 PCM' : '无损 RGB · 无音轨'
        $('limit').hidden = false
        $('limit').textContent =
          disk || multiple
            ? '空间上限约 ' + bound + '，按最坏情况计算。静帧占用较少，连续运镜或视频可能很大。'
            : '无损母版需要直接写入本机文件，请使用桌面版 Chrome 或 Edge。'
        $('smaller').hidden = true
        $('bounce').disabled = true
        $('streamOut').classList.add('primary')
        $('diskTip').hidden = true
        return { width, height, master, from, to, name: file + '-无损.mov' }
      }
      $('estimate').textContent = (bitrate / 1e6).toFixed(1) + ' Mbps   ·   预计 ' + mb + ' MB   ·   H.264'
      $('limit').hidden = !tooLarge || multiple
      $('diskTip').textContent =
        tooLarge || multiple
          ? '浏览器无法读取目标磁盘的可用容量。请至少预留约 ' +
            fileSize(mb * 1e6) +
            '，另留余量。' +
            (!multiple && range.value === 'all' && canBatch && first.options.length
              ? '可在“导出范围”选择分章导出。'
              : '')
          : '选择保存位置后逐块写入，无需将整个成片暂存在内存中。'
      $('limit').textContent =
        '预览需要将成片暂存在内存中，预计超过 ' +
        previewMB +
        ' MB，已停用预览。' +
        (disk ? '直接写入本机可保留当前画质。' : '请使用桌面 Chrome 或 Edge 直接写入，或减小成片。')
      $('smaller').hidden = !alternative || multiple
      if (alternative) {
        const level = { fine: '精细', standard: '标准', compact: '轻量' }[alternative.quality]
        $('smaller').textContent =
          '改用 ' +
          level +
          ' · ' +
          alternative.width +
          ' × ' +
          alternative.height +
          ' · 约 ' +
          alternative.mb +
          ' MB 可预览'
        $('smaller').onclick = () => {
          $('quality').value = alternative.cap
          $('bitrate').value = alternative.quality
          sizes()
        }
      }
      $('bounce').disabled = tooLarge
      $('bounce').classList.toggle('primary', !tooLarge)
      $('streamOut').classList.toggle('primary', tooLarge || multiple)
      $('diskTip').hidden = !disk && !multiple
      return { width, height, quality, from, to, name: file + '.mp4' }
    }
    first.onchange = last.onchange = (e) => {
      if (+first.value > +last.value) {
        if (e.target === first) last.value = first.value
        else first.value = last.value
      }
      $('stopAtVideo').checked = false
      sizes()
    }
    renderIn.oninput =
      renderOut.oninput =
      range.onchange =
        () => {
          $('stopAtVideo').checked = false
          sizes()
        }
    $('movieFormat').onchange =
      $('quality').onchange =
      $('bitrate').onchange =
      $('stopAtVideo').onchange =
        sizes
    $('saveSRT').onclick = () => {
      const { from, to, file } = bounds()
      downloadText(file + '.srt', asSrt(captionRange(captions, from, to), seq.fps), 'application/x-subrip')
    }
    sizes()
    $('streamOut').onclick = $('bounce').onclick = async (e) => {
      const params = sizes()
      if (!params) return
      const p = { ...seq, muted: { ...seq.muted, CC: !$('burnCC').checked } }
      if (e.currentTarget.id === 'streamOut') {
        try {
          if (batch()) {
            const dir = await window.showDirectoryPicker({ mode: 'readwrite' })
            if (!first.isConnected || !$('modal').open) return
            params.batch = {
              dir,
              name: outputName(),
              jobs: chapterJobs(chapters, params.from, params.to),
              captions: $('batchSRT').checked ? captions : []
            }
          } else
            params.handle = await window.showSaveFilePicker({
              suggestedName: params.name || outputName() + '.mp4',
              types: [fileType(params.master)]
            })
        } catch (err) {
          if (err.name !== 'AbortError' && $('limit') && first.isConnected) {
            $('limit').hidden = false
            $('limit').textContent = '无法选择位置，请检查浏览器权限。' + err.message
          }
          return
        }
      }
      encode(params, p)
    }
  }
  window.addEventListener('beforeunload', (e) => {
    if ((seq.clips.length || pins.length || seq.script) && dirty) {
      e.preventDefault()
      e.returnValue = ''
    }
  })
  return {
    startDemo,
    startComic,
    startClean,
    tick: captions.tick,
    loadSource,
    remember,
    thumb,
    imports,
    drop,
    shortcuts,
    editing,
    stop,
    source: () => mode(false)
  }
}
