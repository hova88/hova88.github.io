import { readFileSync, readdirSync, statSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import test from 'node:test'
import assert from 'node:assert/strict'
import { series, collection, route, poster } from '../vis/series.js'
import { tracks } from '../vis/audio/timing.js'
import { sceneAt, clock, phase, address, href } from '../vis/timeline.js'
const narration = JSON.parse(readFileSync('scripts/narration.json'))
const site = 'https://hova88.github.io'
const read = (path) => readFileSync('.' + path, 'utf8')

test('Generated Pages HTML, canonical URLs, chapters and transcripts all match the series', () => {
  execFileSync(process.execPath, ['scripts/pages.mjs', '--check'])
  const index = read('/vis/index.html')
  assert.equal(new Set(series.map((e) => e.id)).size, series.length)
  assert.deepEqual(new Set(Object.keys(tracks)), new Set(series.map((e) => e.id)))
  assert.deepEqual(
    series.slice(0, 4).map((e) => e.id),
    ['pointpillars', 'lss', 'bevfusion', 'bevformer']
  )
  assert.ok(series.length >= 10)
  assert.equal(series.at(-1).id, 'tesla-fsd-v15')
  for (const ep of series) {
    const url = route(ep)
    assert.ok(collection[ep.group])
    assert.ok(index.includes('href="' + url + '"'))
    assert.ok(ep.refs.length >= 2)
    assert.ok(ep.refs.every(([, url]) => new URL(url).protocol === 'https:'))
    const html = read(url + 'index.html')
    assert.ok(html.includes('rel="canonical" href="' + site + url + '"'))
    assert.equal(html.match(/data-step=/g).length, ep.steps.length)
    for (const step of ep.steps) assert.ok(html.includes(step.title))
  }
})

test('All timed lines select a valid, pre-rendered state with three measurements and a formula', () => {
  const files = new Set(['hero.webp', 'hero-tall.webp'])
  for (const ep of series) {
    const track = tracks[ep.id],
      states = JSON.parse(read('/vis/frames/' + ep.id + '.json'))
    assert.equal(track.length, ep.steps.length)
    assert.equal(narration[ep.id].length, track.length)
    assert.equal(states.length, track.length)
    assert.ok(
      states.some((values) => Object.values(values).some((s) => s.trace)),
      ep.id + ' worked example'
    )
    assert.ok(statSync('vis/audio/' + ep.id + '.mp3').size > 10000)
    for (const [i, scene] of track.entries()) {
      const { control: ctl } = ep.steps[i]
      const valid = (x) => {
        if (ctl.options) return Number.isInteger(x) && x >= 0 && x < ctl.options.length
        const unit = (x - ctl.min) / ctl.step
        return x >= ctl.min && x <= ctl.max && Math.abs(unit - Math.round(unit)) < 1e-6
      }
      assert.ok(valid(ctl.value))
      assert.equal(scene.start, i ? track[i - 1].stop : 0)
      assert.equal(scene.lines[0][0], scene.start)
      assert.equal(scene.lines.length, narration[ep.id][i].length)
      assert.equal('/vis/frames/' + states[i][ctl.value].file, poster(ep, i))
      assert.equal(address(new URL(href(route(ep), i), site).hash, track.length), i)
      for (const [j, [at, value, caption]] of scene.lines.entries()) {
        const cue = sceneAt(track, at)
        assert.equal(cue.i, j)
        assert.equal(cue.step, i)
        assert.equal(narration[ep.id][i][j][1], caption)
        assert.equal(narration[ep.id][i][j][0], value)
        assert.ok(valid(value), ep.id + ' ' + i + ' ' + value)
        assert.ok(states[i][value])
        assert.ok(at < scene.stop)
        assert.ok(j === 0 || at > scene.lines[j - 1][0])
        for (const t of [at, (at + scene.stop) / 2, scene.stop - 0.01]) {
          const k = phase(ep.id, sceneAt(track, t))
          assert.ok(k >= 0 && k <= 1)
        }
      }
      for (const [val, s] of Object.entries(states[i])) {
        assert.ok(valid(+val))
        assert.equal(s.metrics.length, 3)
        if (s.trace) {
          const { title, head, rows, selected, note } = s.trace
          assert.ok(title && head.length > 1 && rows.length && note)
          assert.ok(rows.every((r) => r.length === head.length))
          if (selected !== undefined)
            assert.ok(Number.isInteger(selected) && selected >= 0 && selected < rows.length, ep.id + ' ' + i)
        }
        assert.ok(s.math && s.legend.length)
        assert.doesNotMatch(JSON.stringify(s), /NaN|Infinity|undefined|null/)
        assert.ok(!files.has(s.file), s.file)
        files.add(s.file)
      }
    }
  }
  const frames = 'vis/frames/'
  assert.deepEqual(new Set(readdirSync(frames).filter((n) => n.endsWith('.webp'))), files)
  for (const name of files) {
    const image = readFileSync(frames + name)
    assert.equal(image.toString('ascii', 8, 12), 'WEBP')
    assert.ok(image.length > 1500)
  }
})

test('Indexing and time formatting stay in bounds at links and endpoints', () => {
  assert.equal(clock(0), '00:00')
  assert.equal(clock(121.5), '02:01')
  assert.equal(address('#garbage', 8), 0)
  assert.equal(address('#step-5', 8), 4)
  assert.equal(address('#999', 8), 7)
  assert.equal(address('#0', 8), 0)
  for (const timeline of Object.values(tracks)) {
    const cue = sceneAt(timeline, timeline.at(-1).stop)
    assert.equal(cue.progress, 1)
    assert.equal(cue.step, timeline.length - 1)
  }
})
