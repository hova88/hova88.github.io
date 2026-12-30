// Preserve paragraph breaks and indentation in independently edited scripts.
// Only offer a paired change for exactly one matching line at this cue index.
export const tidy = (s) => s.trim().replace(/[，、。；：]$/u, '')
export function wordingPlan(cues, script, index) {
  const cue = cues[index]
  const rows = script.split('\n')
  const ids = []
  rows.forEach((line, i) => {
    if (line.trim()) ids.push(i)
  })
  const row = ids[index]
  const linked = ids.length === cues.length && tidy(rows[row]) === tidy(cue.text)
  const original = linked ? rows[row].trim() : cue.text
  const compact =
    linked &&
    tidy(cue.text) === cue.text.trim() &&
    cues.some((c, i) => {
      const line = rows[ids[i]].trim()
      return line !== c.text.trim() && tidy(line) === c.text.trim()
    })
  return {
    original,
    linked,
    revise(value, both = linked) {
      const line = value.trim()
      if (!line || line.length > 1200 || !/[\p{L}\p{N}\p{S}\p{P}]/u.test(line))
        return { error: '请保留有效字幕，最多 1200 字。' }
      if (both && (!linked || /[\r\n]/.test(line)))
        return { error: '同步文稿时请在同一行内修改，保留原有句数。' }
      const text = line === original ? cue.text : both && compact ? tidy(line) : line
      if (!text) return { error: '字幕不能为空。' }
      let next = script
      if (both) {
        const updated = rows.slice()
        const start = rows[row].indexOf(original)
        updated[row] = rows[row].slice(0, start) + line + rows[row].slice(start + original.length)
        next = updated.join('\n')
        if (next.length > 200000) return { error: '文稿超过 20 万字，请精简后再试。' }
      }
      return { text, script: next, changed: text !== cue.text || next !== script }
    }
  }
}

const $ = (id) => document.getElementById(id)
export function editWording({ cues, index, fps, script, apply }) {
  const modal = $('wording')
  const input = $('newWording')
  const save = $('keepWording')
  const both = $('linkWording')
  const plan = wordingPlan(cues, script, index)
  const seconds = cues[index].len / fps
  $('wordingTitle').textContent = '改词 · 第 ' + (index + 1) + ' 条'
  $('wordingBefore').textContent = cues[index - 1]?.text || ''
  $('wordingAfter').textContent = cues[index + 1]?.text || ''
  both.checked = plan.linked
  both.parentElement.hidden = !plan.linked
  $('wordingOnly').hidden = plan.linked
  $('wordingOnly').textContent = script.trim()
    ? '这条字幕与原稿未对齐。只改字幕，保留原稿。'
    : '当前没有独立文稿。只改字幕，提词器会跟着更新。'
  input.value = plan.original
  const check = () => plan.revise(input.value, both.checked)
  function show() {
    const { error, text, changed } = check()
    const chars = Array.from(input.value.replace(/[\p{P}\s]/gu, '')).length
    const rate = chars / seconds
    const hint = $('wordingHint')
    hint.textContent =
      error ||
      seconds.toFixed(2) +
        ' 秒　约 ' +
        rate.toFixed(1) +
        ' 字/秒' +
        (rate > 5.7 ? '　可能要赶着读' : '　时码和录音不变')
    hint.classList.toggle('slowDown', !!error || rate > 5.7)
    $('wordingCC').textContent = error ? '' : '字幕　' + text
    save.disabled = !!error || !changed
    save.textContent = both.checked ? '更新字幕和文稿' : '只改字幕'
  }
  both.onchange = show
  input.oninput = show
  input.onkeydown = (event) => {
    if (event.key === 'Enter' && !event.isComposing && !event.shiftKey) {
      event.preventDefault()
      save.click()
    }
  }
  $('undoWording').onclick = () => {
    input.value = plan.original
    show()
    input.focus()
  }
  $('leaveWording').onclick = () => modal.close()
  save.onclick = () => {
    const result = check()
    if (result.error || !result.changed) return
    modal.close()
    apply(result)
  }
  show()
  modal.showModal()
  input.focus()
  input.select()
}
