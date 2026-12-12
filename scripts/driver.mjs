// Two overlapping faces, ±45° from the lens axis. Place the cameras
// at exactly the same nodal point used by the live 3D scene.
import { browserTest } from '../tests/support.mjs'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
const folder = process.env.OUT || 'vis/art/driver'
mkdirSync(folder, { recursive: true })
await browserTest(async (browser, origin) => {
  const page = await browser.newPage({ viewport: { width: 2280, height: 2280 } })
  const errors = []
  page.on('pageerror', (err) => errors.push(err))
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(Error(msg.text()))
  })
  await page.route('**/__driver', (route) =>
    route.fulfill({
      contentType: 'text/html',
      body: `
   <style>body{margin:0}main,canvas{display:block;width:100vw;height:100vh}.markers{display:none}</style>
   <link rel="stylesheet" href="/assets/fonts.css">
   <main></main><script type="module">
     import {Stage} from '/vis/engine/stage.js'
     import {pilot} from '/vis/lessons/pilot.js'
     import {duration} from '/vis/lessons/approach.js'
     await document.fonts.load('340 108px "DM Sans"','0123456789')
     const stage=new Stage(document.querySelector('main'),{interactive:false,scale:1.5})
     stage.resize.disconnect()
     stage.request=()=>{}
     const m=pilot()
     stage.display(m)
     stage.camera.userData.pane=true
     window.take=yaw=>{
       m.look(yaw,0)
       stage.paint(2/duration)
       return stage.canvas.toDataURL('image/webp',.92).split(',')[1]
     }
   </script>`
    })
  )
  await page.goto(origin + '/__driver')
  await page.waitForFunction(() => !!window.take, null, { timeout: 120000 })
  for (const angle of [0, 64]) {
    const bytes = Buffer.from(await page.evaluate((x) => window.take(x), angle), 'base64')
    if (errors.length) throw new AggregateError(errors, 'Driver view')
    if (bytes.length < 10000) throw Error('Empty frame')
    writeFileSync(join(folder, 'panel-' + angle + '.webp'), bytes)
    console.log(angle, bytes.length)
  }
})
