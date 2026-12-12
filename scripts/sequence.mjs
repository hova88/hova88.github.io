import { browserTest } from '../tests/support.mjs'
import { mkdirSync, writeFileSync } from 'node:fs'
const ring = process.argv.includes('--multicam')
const path = ring ? 'vis/art/multicam/' : 'vis/art/sequence/'
mkdirSync(path, { recursive: true })
await browserTest(async (browser, origin) => {
  const p = await browser.newPage({
    viewport: ring ? { width: 640, height: 360 } : { width: 1024, height: 576 }
  })
  p.on('pageerror', (e) => {
    throw e
  })
  p.on('console', (msg) => {
    if (msg.type() === 'error') {
      console.error(msg.text())
      process.exitCode = 1
    }
  })
  await p.route('**/__shoot', (r) =>
    r.fulfill({
      contentType: 'text/html',
      body: `
      <style>body{margin:0}main{width:100vw;height:100vh}</style><main></main>
      <script type="module">
        import {Stage} from '/vis/engine/stage.js'
        import {${ring ? 'record as take' : 'take'}} from '/vis/lessons/${ring ? 'multicam' : 'sequence'}.js'
        const stage=new Stage(document.querySelector('main'),{interactive:false})
        stage.resize.disconnect()
        cancelAnimationFrame(stage.raf)
        stage.request=()=>{}
        window.frame=n=>{
          stage.display(take(n))
          stage.paint(0)
          return stage.canvas.toDataURL('image/webp',.88).split(',')[1]
        }
      </script>
    `
    })
  )
  await p.goto(origin + '/__shoot')
  await p.waitForFunction(() => !!window.frame)
  for (let i = 0; i < (ring ? 22 : 11); i++) {
    if (process.argv.includes('--front-only') && i < 8) continue
    const data = await p.evaluate((n) => window.frame(n), i)
    const bytes = Buffer.from(data, 'base64')
    if (bytes.length < 2500) throw Error('Empty take')
    writeFileSync(path + (i + 1) + '.webp', bytes)
    console.log(i + 1, bytes.length + 'B')
  }
})
