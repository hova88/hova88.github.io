import { node, button } from './ui.js'
import { mainCuts, end } from './model.js'
import { sections, upcoming } from './sections.js'
import { readingTurn } from './volume.js'
import { observePage, releaseThumbs } from './page-thumbs.js'
import { sheetAsset } from './spread.js'
import { timecode } from './time.js'

const $ = (id) => document.getElementById(id)
const normal = (text) =>
  text
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[\s\p{P}]/gu, '')
const numbered = (n) => String(n).padStart(3, '0')

// Build only when the jump panel opens. A cue can cross a cut and a page
// can recur in any number of selected crops, including either half of a pair.
export function shotIndex(p, assets) {
  const parts = sections(p)
  const captions = p.clips.filter((c) => c.track === 'CC').sort((a, b) => a.at - b.at)
  return mainCuts(p).map((c, i) => {
    const asset = assets[c.asset]
    const pages = c.still ? [c.page, ...(c.spread ? [c.spread.page] : [])] : []
    const page = c.still && asset.book ? pages.map((n) => 'P' + n).join(' ｜ ') : ''
    const label = c.gap ? '黑场' : asset.name
    const source = page || label
    const part = parts.find((s) => c.at >= s.from && c.at < s.to)
    const cues = []
    for (let j = upcoming(captions, c.at); j < captions.length && captions[j].at < end(c); j++) {
      const cue = captions[j]
      cues.push({ text: cue.text, key: normal(cue.text), index: j + 1, at: Math.max(cue.at, c.at) })
    }
    return { n: i + 1, c, cues, source, pages, label: normal(label + ' ' + (part?.name || '')) }
  })
}
export function findShots(list, query) {
  const q = query.normalize('NFKC').trim()
  const shot = q.match(/^(?:#|镜|第)?\s*(\d+)\s*镜?$/)
  const page = q.match(/^(?:p|页)\s*(\d+)$/i) || q.match(/^(?:第)?\s*(\d+)\s*页$/)
  const line = q.match(/^(?:@|句)\s*(\d+)$/)
  const text = normal(q)
  const results = []
  for (const item of list) {
    let cue
    if (shot) {
      if (item.n !== +shot[1]) continue
    } else if (page) {
      if (!item.pages.includes(+page[1])) continue
    } else if (line) {
      cue = item.cues.find((a) => a.index === +line[1])
      if (!cue) continue
    } else if (text) {
      cue = item.cues.find((a) => a.key.includes(text))
      if (
        !cue &&
        !item.label.includes(text) &&
        !item.cues
          .map((a) => a.key)
          .join('')
          .includes(text)
      )
        continue
    }
    results.push({ item, cue })
  }
  return results
}

export function shotGuide({ dialog, select, pace }) {
  const control = $('shotGuide'),
    number = $('shotNumber'),
    title = $('shotChapter')
  let bySection = false
  let cuts = [],
    parts = [],
    current,
    part
  function refresh(p) {
    cuts = mainCuts(p)
    parts = sections(p)
    control.hidden = !cuts.length
    current = part = undefined
  }
  function sync(at) {
    if (control.hidden) return
    const i = upcoming(cuts, at)
    const chapter = parts.find((s) => s.from <= at && s.to > at)
    if (current === i && part === chapter) return
    current = i
    part = chapter
    number.textContent = cuts[i] ? '镜 ' + numbered(i + 1) + ' / ' + cuts.length : '镜头目录'
    title.textContent = chapter?.name || ''
    title.hidden = !chapter
    control.title = [number.textContent, chapter?.name, '打开镜头目录 (J)'].filter(Boolean).join(' · ')
  }
  function open(p, at, assets, previous) {
    refresh(p)
    sync(at)
    if (!cuts.length) return
    const tc = (n) => timecode(n, p.fps)
    const list = shotIndex(p, assets)
    dialog('镜头目录', $('guidePanel').innerHTML)
    const modal = $('modal'),
      search = $('shotQuery'),
      rail = $('chapterLinks'),
      rows = $('shotRows')
    const prev = $('shotPrev'),
      next = $('shotNext'),
      info = $('shotCount')
    $('guidePace').hidden = !pace || !cuts.some((c) => c.still)
    $('guidePace').onclick = () => {
      if (!hits.length) return
      releaseThumbs(rows)
      pace(hits[cursor]?.cue?.at ?? hits[cursor]?.item.c.at ?? at, { query: search.value, cursor })
    }
    const per = 12
    let hits = [],
      cursor = 0,
      rendered = -1
    const toggle = $('zoomToPart')
    $('guideZoom').hidden = parts.length < 2
    toggle.checked = bySection
    toggle.onchange = () => {
      bySection = toggle.checked
    }
    const jump = (id, frame) => {
      modal.close()
      select(id, frame, bySection && parts.length > 1)
    }
    rail.hidden = !parts.length
    for (const s of parts) {
      const item = button('', s.name + ' · ' + tc(s.from), () =>
        jump(cuts[upcoming(cuts, s.from)]?.id, s.from)
      )
      item.dataset.at = s.from
      if (s === part) item.setAttribute('aria-current', 'location')
      item.append(node('span', '', s.name), node('small', 'mono', tc(s.from)))
      rail.append(item)
    }
    function draw() {
      const first = Math.floor(cursor / per) * per
      const stop = Math.min(first + per, hits.length)
      $('guidePace').disabled = !hits.length
      prev.disabled = first === 0
      next.disabled = stop === hits.length
      info.textContent = hits.length ? first + 1 + '–' + stop + ' / ' + hits.length + ' 镜' : '0 镜'
      if (rendered !== first) {
        releaseThumbs(rows)
        rows.replaceChildren()
        rendered = first
        if (!hits.length) rows.append(node('p', '', '没有匹配的镜头。试试镜号、P 加页码或一句台词。'))
        for (let j = first; j < stop; j++) {
          const {
            item: { c, n, source, cues },
            cue
          } = hits[j]
          const pos = cue?.at ?? c.at
          const text = cue?.text || cues.map((s) => s.text).join('　')
          const row = button(
            '',
            '镜 ' + n + ' · ' + source + ' · ' + tc(pos) + (text ? ' · ' + text : ''),
            () => jump(c.id, pos)
          )
          row.dataset.shot = n
          row.id = 'guideHit' + j
          row.setAttribute('role', 'option')
          row.tabIndex = -1
          const thumb = node('span', 'guideThumb')
          if (c.still) {
            const img = node('img', 'pageThumb')
            const angle = c.motion?.[0]?.angle ?? c.angle
            if (angle && !readingTurn(c)) img.style.transform = 'rotate(' + angle + 'deg)'
            observePage(img, sheetAsset(assets, c).file, c.page, c.crop, readingTurn(c))
            thumb.append(img)
          } else if (assets[c.asset]?.images?.length) {
            const img = node('img')
            const frames = assets[c.asset].images
            img.src = frames[Math.floor(frames.length / 2)]
            img.alt = ''
            thumb.append(img)
          } else thumb.textContent = c.gap ? '黑场' : 'V1'
          const title = node('span', 'guideLine')
          const line = cue || cues[0]
          title.append(
            node('strong', '', text || source),
            node(
              'small',
              '',
              [
                text ? source : '',
                line ? '句 ' + line.index : '',
                c.motion?.length ? '运镜' : '',
                (c.len / p.fps).toFixed(1) + ' 秒'
              ]
                .filter(Boolean)
                .join('　')
            )
          )
          row.append(node('span', 'mono', numbered(n)), thumb, title, node('span', 'mono', tc(pos)))
          rows.append(row)
        }
      }
      const chosen = rows.children[cursor - first]
      for (const row of rows.querySelectorAll('button'))
        row.setAttribute('aria-selected', String(row === chosen))
      if (hits.length) {
        search.setAttribute('aria-activedescendant', chosen.id)
        chosen.scrollIntoView({ block: 'nearest' })
      } else search.removeAttribute('aria-activedescendant')
    }
    function filter() {
      hits = findShots(list, search.value)
      cursor = search.value.trim() ? 0 : Math.min(current, Math.max(0, hits.length - 1))
      rendered = -1
      draw()
    }
    function move(delta) {
      cursor = Math.max(0, Math.min(hits.length - 1, cursor + delta))
      draw()
      search.focus({ preventScroll: true })
    }
    prev.onclick = () => move(-per)
    next.onclick = () => move(per)
    search.oninput = filter
    search.onkeydown = (e) => {
      if (e.isComposing || e.keyCode === 229) return
      const step = { ArrowDown: 1, ArrowUp: -1, PageDown: per, PageUp: -per }[e.key]
      if (step) move(step)
      else if (e.key === 'Enter') $('guideHit' + cursor)?.click()
      else return
      e.preventDefault()
    }
    modal.addEventListener('close', () => releaseThumbs(rows), { once: true })
    if (previous) search.value = previous.query
    filter()
    if (previous) move(previous.cursor - cursor)
    rail.querySelector('[aria-current]')?.scrollIntoView({ block: 'nearest' })
    search.focus({ preventScroll: true })
  }
  return { open, refresh, sync }
}
