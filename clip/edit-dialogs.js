import { timecode, parsePosition } from './time.js'
import { mainCuts, end, length } from './model.js?v=2.7.2-review'
import { shiftPlan, spacePlan } from './precision.js?v=2.7.2-review'
import { syncPlan, fields, styleOf, protect, effectFields } from './style-tools.js?v=2.7.2'

const $ = (id) => document.getElementById(id)
const text = (c) => (c.text || '空字幕').replace(/\s+/g, ' ').slice(0, 22)
const frame = (input, fps) => parsePosition(input.value, fps)
function report(id, msg, error) {
  $(id).textContent = error || msg
  $(id).classList.toggle('error', !!error)
}
function checkList(id, entries, selected, change) {
  const list = $(id)
  list.replaceChildren()
  for (const [key, name] of entries) {
    const label = document.createElement('label')
    const input = document.createElement('input')
    input.type = 'checkbox'
    input.name = key
    input.checked = selected.has(key)
    input.onchange = () => {
      if (input.checked) selected.add(key)
      else selected.delete(key)
      change()
    }
    label.append(input, name)
    list.append(label)
  }
}
function renderList(id, items, label, choose, remove) {
  const list = $(id)
  for (const item of items) {
    const row = document.createElement('div')
    row.className = 'savedRow'
    const apply = document.createElement('button')
    apply.textContent = label(item)
    apply.onclick = () => choose(item)
    const del = document.createElement('button')
    del.textContent = '移除'
    del.onclick = () => remove(item)
    row.append(apply, del)
    list.append(row)
  }
}

export function timingDialog({ p, items, at, dialog, commit }) {
  const tc = (n) => timecode(n, p.fps)
  const all = p.clips.filter((c) => c.track === 'CC')
  dialog(
    '字幕校时',
    `
    <label class="row">调整范围<select id="syncScope"></select></label>
    <label class="row">参照点<select id="reference"></select></label>
    <label class="row" id="edgeRow">对齐边缘<select id="alignEdge"><option value="first">首条入点</option><option value="last">末条出点</option></select></label>
    <label class="row">偏移量<span class="offsetEntry"><input aria-label="校时偏移量" type="number" id="shiftMs" value="0" step="1" min="-600000" max="600000"><select id="shiftUnit" aria-label="校时单位"><option value="frames">帧</option><option value="ms">毫秒</option></select></span></label>
    <small>负数提前，正数延后。多选时整组移动，保留彼此间隔。</small>
    <label class="row">镜头链接<select id="binding"><option value="keep">保持链接偏好</option><option value="shot">跟随所在镜头</option><option value="fixed">固定在合成时间线</option></select></label>
    <label class="row">允许裁去越界部分<input type="checkbox" id="allowCrop"></label>
    <label class="row" id="neighborRow" hidden><span id="neighborLabel"></span><input type="checkbox" id="trimNeighbor"></label>
    <p class="report" id="shiftReport" aria-live="polite"></p>
    <small>只调整字幕。跨越切点的字幕保留完整时长，不跟随单一镜头。</small>
    <button id="doShift" class="primary">应用偏移</button>`
  )
  if (items.length) $('syncScope').append(new Option('已选 ' + items.length + ' 条', 'selected'))
  $('syncScope').append(new Option('全部 ' + all.length + ' 条', 'all'))
  const ref = $('reference')
  ref.append(new Option('当前位置 · 仅偏移', ''), new Option('播放头 · ' + tc(at), at))
  for (const m of p.markers || []) {
    if (m.at < length(p)) ref.append(new Option('标记 · ' + m.name + ' · ' + tc(m.at), m.at))
  }
  mainCuts(p).forEach((shot, i) => {
    const name = (shot.gap ? '空段 ' : '镜头 ') + (i + 1)
    ref.append(new Option(name + ' 入 · ' + tc(shot.at), shot.at))
    ref.append(new Option(name + ' 出 · ' + tc(end(shot)), end(shot)))
  })
  let draft
  function preview() {
    const targets = $('syncScope').value === 'all' ? all : items
    $('edgeRow').hidden = ref.value === ''
    const edge =
      $('alignEdge').value === 'last' ? Math.max(...targets.map(end)) : Math.min(...targets.map((c) => c.at))
    const base = ref.value === '' ? 0 : +ref.value - edge
    const input = $('shiftMs')
    const delta = base + Math.round(input.valueAsNumber * ($('shiftUnit').value === 'ms' ? p.fps / 1000 : 1))
    const follow = $('binding').value
    draft = shiftPlan(
      p,
      targets.map((c) => c.id),
      delta,
      { crop: $('allowCrop').checked, follow, trimNeighbor: $('trimNeighbor').checked }
    )
    $('neighborRow').hidden = !draft.neighbor
    if (draft.neighbor) {
      const { clip, frames, side } = draft.neighbor
      $('neighborLabel').textContent = '同时缩短「' + text(clip) + '」' + frames + ' 帧 · 调整' + side
    }
    const error =
      !input.validity.valid || !Number.isSafeInteger(delta) ? '请输入有效的整数偏移量。' : draft.error
    const notes = [(delta > 0 ? '+' : '') + delta + ' 帧 · ' + targets.length + ' 条']
    if (!error) {
      notes.push(tc(draft.start) + ' → ' + tc(draft.finish))
      if (draft.neighbor) {
        const { clip } = draft.neighbor
        notes.push('相邻字幕调整为 ' + tc(clip.at) + ' → ' + tc(end(clip)))
      }
      if (draft.clipped || draft.removed)
        notes.push('裁短 ' + draft.clipped + ' 条，移除 ' + draft.removed + ' 条')
      if (draft.detached) notes.push(draft.detached + ' 条将解除镜头链接')
      if (draft.concurrent) notes.push(draft.concurrent + ' 条与文字同时出现，请检查画面')
    }
    report('shiftReport', notes.join('\n'), error)
    $('doShift').disabled = !!error || (!delta && follow === 'keep')
    $('doShift').textContent = '应用到 ' + (targets.length + (draft.neighbor && !error ? 1 : 0)) + ' 条字幕'
  }
  for (const field of $('message').querySelectorAll('input,select'))
    field.oninput = () => {
      if (field !== $('trimNeighbor')) $('trimNeighbor').checked = false
      preview()
    }
  $('doShift').onclick = () => {
    preview()
    if (!$('doShift').disabled) commit(draft)
  }
  preview()
  $('shiftMs').select()
}

export function gapDialog({ p, at, currentId, dialog, commit, lane }) {
  dialog(
    '插入空段',
    `
    <label class="row">插入点<input class="mono" id="gapAt" spellcheck="false"></label>
    <label class="row">空段时长<input class="mono" id="gapLength" spellcheck="false"></label>
    <small>按时:分:秒:帧输入，也可输入 12f 表示 12 帧。</small>
    <h4>只后移勾选的轨道</h4>
    <div class="checks" id="gapTracks"></div>
    <small>主画面与原声联动，插入黑场与静音。跨过插入点的已勾选片段会拆成两段。未勾选轨道和时间标记保持原位。</small>
    <p id="gapReport" class="report" aria-live="polite"></p>
    <button id="commitGap" class="primary">确认插入</button>`
  )
  const tc = (n) => timecode(n, p.fps)
  $('gapAt').value = tc(at)
  $('gapLength').value = tc(Math.round(p.fps))
  const entries = [
    ['V1', '主画面 + 原声'],
    ['CC', '字幕'],
    ['T1', '文字'],
    ['G1', '图片'],
    ['V2', '画中画'],
    ['A2', '配乐'],
    ['A3', '音效'],
    ['A4', '口播']
  ].filter(([key]) => p.clips.some((c) => c.track === key))
  const lanes = new Set([lane || 'V1'])
  let draft, point
  function preview() {
    point = frame($('gapAt'), p.fps)
    const frames = frame($('gapLength'), p.fps)
    draft = spacePlan(p, point, frames, lanes, currentId)
    const message = draft.error
      ? ''
      : [
          entries
            .filter(([key]) => lanes.has(key))
            .map(([, name]) => name)
            .join('、') +
            '  ·  +' +
            frames +
            ' 帧',
          '拆分 ' + draft.divided + ' 项，后移 ' + draft.moved + ' 项。合成时长 ' + tc(draft.duration),
          draft.detached ? draft.detached + ' 条字幕将解除镜头链接，保留指定时间。' : '',
          !draft.gap && draft.duration > length(p) ? '图层超出原片尾，合成将延长。' : ''
        ]
          .filter(Boolean)
          .join('\n')
    report('gapReport', message, draft.error)
    $('commitGap').disabled = !!draft.error
  }
  checkList('gapTracks', entries, lanes, preview)
  $('gapAt').oninput = $('gapLength').oninput = preview
  $('commitGap').onclick = () => {
    preview()
    if (!draft.error) commit(draft, point)
  }
  preview()
}

export function markerDialog({ p, at, dialog, save, seek }) {
  const list = p.markers || []
  const here = list.find((m) => m.at === at)
  dialog(
    '时间标记 · ' + timecode(at, p.fps),
    `
    <form id="markForm"><input id="markName" aria-label="标记名称" maxlength="48" placeholder="例如，报幕或转场"><button class="primary" id="saveMark"></button></form>
    <small>点击标记跳转，双击可改名。字幕校时可选择这些位置作参照。标记固定在合成时间线上。</small>
    <div class="savedList" id="markList"></div>`
  )
  $('markName').value = here?.name || '标记 ' + (list.length + 1)
  $('saveMark').textContent = here ? '更新当前标记' : '在播放头添加标记'
  $('saveMark').disabled = !here && list.length >= 500
  $('markForm').onsubmit = (e) => {
    e.preventDefault()
    const name = $('markName').value.trim()
    if (!name || $('saveMark').disabled) return
    save([...list.filter((m) => m !== here), { at, name }].sort((a, b) => a.at - b.at))
  }
  renderList(
    'markList',
    list,
    (m) => timecode(m.at, p.fps) + '  ·  ' + m.name + (m.at >= length(p) ? '（片尾外）' : ''),
    (m) => {
      if (m.at < length(p)) {
        $('modal').close()
        seek(m.at)
      }
    },
    (m) => save(list.filter((x) => x !== m))
  )
  $('markName').select()
}

export function styleDialog({ p, current, selected, dialog, commit }) {
  const all = p.clips.filter((c) => c.track === 'CC')
  const targets = selected.length > 1 ? selected : all
  dialog(
    '选择性同步样式',
    `
    <p id="styleSource"></p>
    <label class="row">同步到<select id="styleScope"></select></label>
    <div class="syncTools"><button id="positionOnly">仅位置</button><button id="typeOnly">字体与效果</button><button id="allStyle">全部属性</button><button id="noStyle">清空</button></div>
    <div id="syncFields" class="checks"></div>
    <label id="paletteRow" class="row" hidden><span id="paletteNote"></span><input type="checkbox" id="keepPalette" checked></label>
    <label class="row">保留单条覆盖<input id="keepOverrides" type="checkbox" checked></label>
    <p class="report" id="syncReport" aria-live="polite"></p>
    <details id="styleChanges"><summary>逐条查看修改内容</summary><div id="styleDiff"></div></details>
    <small>不更改文字内容、时序和其他轨道。关闭保护会覆盖并清除所选属性的单条设置。</small>
    <button id="commitStyle" class="primary">确认同步</button>`
  )
  $('styleSource').textContent = '样式来源 · ' + text(current)
  if (selected.length > 1) $('styleScope').append(new Option('已选 ' + targets.length + ' 条', 'selected'))
  $('styleScope').append(new Option('全部 ' + all.length + ' 条', 'all'))
  let keys, draft
  function showDiff() {
    if (!$('styleChanges').open) return
    const rows = draft.details
      .slice()
      .sort((a, b) => a.cue.at - b.cue.at)
      .map(({ cue, updated }) => {
        const line = document.createElement('div')
        line.textContent = timecode(cue.at, p.fps) + '  ·  ' + text(cue) + '\n' + updated.join('、')
        return line
      })
    $('styleDiff').replaceChildren(...rows)
  }
  $('styleChanges').ontoggle = showDiff
  function preview() {
    const items = $('styleScope').value === 'selected' ? targets : all
    draft = syncPlan(current, items, keys, $('keepOverrides').checked, $('keepPalette').checked)
    $('paletteRow').hidden = !keys.has('color') || !draft.variable
    $('paletteNote').textContent = draft.common
      ? '保留少数颜色 · 仅改 ' + draft.common.toUpperCase()
      : '没有多数色 · 保留已有颜色'
    const count = draft.changes.length
    const lines = ['目标 ' + (items.length - 1) + ' 条（不含来源） · 将修改 ' + count + ' 条']
    if (draft.protectedCount) lines.push('已保护 ' + draft.protectedCount + ' 条中的单独设置。')
    if (count) lines.push(draft.changes.slice(0, 3).map(text).join('、') + (count > 3 ? '…' : ''))
    report('syncReport', lines.join('\n'))
    $('styleChanges').hidden = !count
    showDiff()
    $('commitStyle').textContent = count ? '同步到 ' + count + ' 条字幕' : '没有需要同步的属性'
    $('commitStyle').disabled = !count
  }
  function choose(values) {
    keys = new Set(values)
    checkList('syncFields', Object.entries(fields), keys, preview)
    preview()
  }
  $('positionOnly').onclick = () => choose(['x', 'y', 'align'])
  $('typeOnly').onclick = () => choose(['face', 'size', 'vertical', 'spacing', ...effectFields])
  $('allStyle').onclick = () => choose(Object.keys(fields))
  $('noStyle').onclick = () => choose([])
  $('keepPalette').onchange = $('keepOverrides').onchange = $('styleScope').onchange = preview
  $('commitStyle').onclick = () => commit(draft.changes)
  $('positionOnly').click()
}

export function overrideDialog({ items, dialog, commit }) {
  dialog(
    '保留单条覆盖',
    `
    <p id="protectedScope"></p>
    <div id="protectedKeys" class="checks"></div>
    <small>勾选的属性在后续样式同步时受到保护。带横线的属性只在部分字幕中受保护，保持不动即可保留原设置。</small>
    <button id="saveProtection" class="primary">保存保护设置</button>`
  )
  $('protectedScope').textContent = '当前选择 ' + items.length + ' 条字幕。这里仅设置保护，不修改画面。'
  const keys = new Set(Object.keys(fields).filter((k) => items.every((c) => c.overrides?.includes(k))))
  checkList('protectedKeys', Object.entries(fields), keys, () => {})
  const inputs = [...$('protectedKeys').querySelectorAll('input')]
  for (const input of inputs)
    input.indeterminate = !input.checked && items.some((c) => c.overrides?.includes(input.name))
  $('saveProtection').onclick = () =>
    commit(() => {
      for (const input of inputs)
        if (!input.indeterminate) for (const c of items) protect(c, [input.name], input.checked)
    })
}

export function presetDialog({ p, current, count, dialog, commit, apply }) {
  const list = p.styles || []
  dialog(
    '工程样式库',
    `
    <form id="presetForm"><input id="presetName" maxlength="40" aria-label="样式名称" placeholder="保存当前样式，输入名称"><button id="savePreset" class="primary">保存为工程预设</button></form>
    <small id="presetHint"></small><div class="savedList" id="presetList"></div>`
  )
  $('presetHint').textContent = '点击已有样式，将应用到已选 ' + count + ' 项。样式随工程保存，最多 40 个。'
  $('savePreset').disabled = list.length >= 40
  $('presetForm').onsubmit = (e) => {
    e.preventDefault()
    const name = $('presetName').value.trim()
    if (!name || list.length >= 40) return
    if (list.some((s) => s.name === name)) {
      $('presetHint').textContent = '已存在同名样式，请换个名称。'
      return
    }
    commit(() => {
      p.styles = [...list, { ...styleOf(current), name }]
    })
  }
  renderList(
    'presetList',
    list,
    (s) => s.name,
    apply,
    (s) =>
      commit(() => {
        p.styles = list.filter((x) => x !== s)
      })
  )
  for (const [i, el] of [...$('presetList').children].entries())
    el.firstChild.style.setProperty('--sample', list[i].color)
  $('presetName').focus()
}
