// Rebuild the stills used when WebGL is unavailable, from the same objects as the player.
import { browserTest } from '../tests/support.mjs'
import { series, poster } from '../vis/series.js'
import { writeFileSync, mkdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
const args = process.argv.slice(2)
const lines = JSON.parse(readFileSync('scripts/narration.json', 'utf8'))
const width = Number(process.env.WIDTH || 1040),
  height = Math.round(width * 0.645)
const dir = process.env.OUT || 'vis/frames'
mkdirSync(dir, { recursive: true })
await browserTest(async (browser, origin) => {
  const page = await browser.newPage({ viewport: { width, height } })
  page.on('console', (m) => {
    if (m.type() === 'error') {
      console.error(m.text())
      process.exitCode = 1
    }
  })
  page.on('pageerror', (err) => {
    console.error(err)
    process.exitCode = 1
  })
  await page.route('**/__capture', (r) =>
    r.fulfill({
      contentType: 'text/html',
      body: `
    <style>body{margin:0}main,canvas{display:block;width:100vw;height:100vh}.markers{display:none}</style><main></main>
    <script type="module">
    import {series} from '/vis/series.js'
    import {Stage} from '/vis/engine/stage.js'
    import {prepare} from '/vis/model.js'
    import {showroom,views} from '/vis/engine/showroom.js'
    import {sectioned} from '/vis/engine/cutaway.js'
    const stage=new Stage(document.querySelector('main'),{interactive:false})
    stage.renderer.info.autoReset=false
    stage.resize.disconnect()
    cancelAnimationFrame(stage.raf)
    stage.request=()=>{}
    let show,cut
    window.portrait=(index,percent,tall)=>{
      if(!show){
        show=showroom()
        stage.display(show)
      }
      if(index===4){
        cut??=sectioned(show)
        cut(percent)
      } else cut?.(0)
      const style=stage.host.style
      style.setProperty('--frame-limit', '5.6')
      style.setProperty('--height-budget',index===4?'.724':'.822')
      style.setProperty('--width-budget',index===4?'.976':'.864')
      style.setProperty('--lift',index===4?(tall?'.045':'.073'):'0')
      stage.pose(...views[index])
      stage.fit()
      stage.paint(0)
      return stage.canvas.toDataURL('image/webp',.93).split(',')[1]
    }
    let make,episode,v
    window.select=async i=>{
      episode=series[i];make=await prepare(episode)
      v=episode.steps.map(s=>s.control.value)
    }
    window.frame=(step,t,val)=>{
      const values=v?.map((x,i)=>i===step?val:x)
      const model=make(step,values)
      stage.display(model)
      stage.fit()
      stage.renderer.info.reset()
      stage.paint(model.clock?model.clock.rest/model.clock.duration:t)
      const uri=stage.canvas.toDataURL('image/webp',.912)
      return {data:uri.slice(uri.indexOf(',')+1), count:stage.renderer.info.render.triangles, metrics:model.metrics,legend:model.legend,math:model.math,trace:model.trace}
    }
    </script>`
    })
  )
  await page.goto(origin + '/__capture')
  await page.waitForFunction(() => window.select !== undefined)
  if (!args.length || args.includes('hero')) {
    const shots = [
      ...[0, 1, 2, 3].map((i) => [i, null]),
      ...[0, 20, 40, 60, 80, 100].map((percent) => [4, percent])
    ]
    mkdirSync(join(dir, 'studio'), { recursive: true })
    // Preserve the horizon and the room above the car from tall phones
    // through ultrawide screens without stretching the vehicle.
    for (const [w, h] of [
      [2352, 1000],
      [912, 2320]
    ]) {
      await page.setViewportSize({ width: w, height: h })
      for (const [i, percent] of shots) {
        const data = await page.evaluate(
          ([index, percent, tall]) => window.portrait(index, percent, tall),
          [i, percent, w < h]
        )
        const bytes = Buffer.from(data, 'base64')
        const path = i === 0 ? 'hero' : 'studio/' + (i === 4 ? 'section-' + percent : 'lens-' + i)
        const file = path + (w < h ? '-tall' : '') + '.webp'
        if (bytes.length < 5000) throw Error('Blank studio view ' + file)
        writeFileSync(join(dir, file), bytes)
        console.log(file, bytes.length + 'B')
      }
    }
    await page.setViewportSize({ width, height })
  }
  for (const [i, ep] of series.entries()) {
    if (args.length && !args.includes(ep.id)) continue
    await page.evaluate((i) => window.select(i), i)
    const manifest = []
    for (let j = 0; j < ep.steps.length; j++) {
      const ctl = ep.steps[j].control
      const param = new Set([ctl.value, ...lines[ep.id][j].map(([v]) => v)])
      if (ctl.options) ctl.options.forEach((_, n) => param.add(n))
      const states = {}
      for (const [k, value] of Array.from(param).entries()) {
        const { data, count, ...model } = await page.evaluate(
          ([j, v]) => window.frame(j, 0.58, v),
          [j, value]
        )
        const file = poster(ep, j)
          .split('/')
          .pop()
          .replace('.webp', (k ? '-v' + k : '') + '.webp')
        const bytes = Buffer.from(data, 'base64')
        if (bytes.length < 1400) throw Error('Blank ' + file)
        writeFileSync(join(dir, file), bytes)
        states[value] = { file, ...model }
        console.log(
          file,
          Math.round(count / 1000) + 'k',
          bytes.length + 'B',
          model.metrics.map((s) => s.join(' ')).join('  ')
        )
      }
      manifest.push(states)
    }
    writeFileSync(join(dir, ep.id + '.json'), JSON.stringify(manifest) + '\n')
  }
})
