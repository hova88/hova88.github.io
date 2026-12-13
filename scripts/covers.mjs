// One editorial photograph per chapter. The digital set and its lighting
// are the live lesson. Only camera, time and experiment settings differ.
import { browserTest } from '../tests/support.mjs'
import { series } from '../vis/series.js'
import { writeFileSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'

// Step (one-based), parameter (null = default), phase, eye, target, vertical angle.
const photos = {
  pointpillars: [1, 33, 0.62, [6.61, 3.41, 7.692], [-0.19, 1.214, -0.97], 24],
  lss: [1, null, 0.45, [-1.521, 14.11, 9.64], [0, 0.82, -0.68], 31],
  bevfusion: [1, null, 0.38, [6.714, 5.074, 1.021], [-2.448, 1.67, -3.996], 27],
  bevformer: [3, 0.477, 0.41, [-2.46, 7.214, 5.32], [-0.138, 1.9, -0.231], 26],
  occ3d: [1, 0, 0.5, [6.23, 4.111, -15.113], [0, 1.526, -1.949], 22],
  uniad: [1, 4, 0.77, [-4.027, 2.041, -8.654], [-8.823, 0.928, -14.91], 19],
  vad: [3, 35, 0.96, [3.153, 6.076, 7.178], [0.7, 0.494, -1.15], 37],
  navsim: [1, 1, 0.577, [8.883, 5.16, -2.927], [-1.552, 0.446, -12.632], 25],
  emma: [2, 1, 0.58, [-12.026, 17.36, 18.244], [-3.814, 0.935, 3.87], 29],
  diffusiondrive: [1, 4, 0.51, [1.24, 5.142, 3.826], [-0.16, 0.636, -11.742], 34],
  'waymo-world-model': [3, 1, 0.36, [-0.504, 1.759, 0], [-1.604, 1.331, -14.552], 21.86],
  alpamayo: [1, 4, 0.43, [-4.74, 5.811, 12.479], [0.1, 2.668, -1.994], 32],
  'xpeng-vla': [3, 6.5, 0.48, [2.681, 2.478, -2.603], [0.13, 0.411, -0.863], 27],
  'waymo-driver': [1, 2, 0.31, [2.172, 2.424, -1.245], [0.024, 1.673, 0.014], 22],
  'tesla-fsd-v15': [5, 4, 0.448, [-2.627, 2.98, 7.143], [-0.126, 0.797, -2.733], 22]
}

const args = process.argv.slice(2)
const dir = process.env.OUT || 'vis/art/chapters'
mkdirSync(dir, { recursive: true })
await browserTest(async (browser, origin) => {
  const page = await browser.newPage({ viewport: { width: 1344, height: 800 } })
  const errors = []
  page.on('pageerror', (err) => errors.push(err))
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(Error(msg.text()))
  })
  await page.route('**/__covers', (route) =>
    route.fulfill({
      contentType: 'text/html',
      body: `
   <style>body{margin:0;background:#141413;overflow:hidden}main,canvas{width:100vw;height:100vh;display:block}.markers{display:none}</style>
   <main></main>
   <script type="module">
   import {Stage} from '/vis/engine/stage.js'
   import {prepare} from '/vis/model.js'
   import {series} from '/vis/series.js'
   import {Color} from '/assets/vendor/three.js'
   const s=new Stage(document.querySelector('main'),{interactive:false})
   s.resize.disconnect()
   cancelAnimationFrame(s.raf)
   s.request=()=>{}
   s.scene.background=new Color(0x141413)
   window.expose=async ([i, [step, value, phase, eye, target, angle]])=>{
     const chapter=series[i]
     const make=await prepare(chapter)
     const v=chapter.steps.map(x=>x.control.value)
     if(value!=null)v[step-1]=value
     s.display(make(step-1,v))
     s.secondary=null
     s.pose(eye,target)
     s.camera.fov=angle
     s.camera.updateProjectionMatrix()
     s.paint(phase)
     return s.canvas.toDataURL('image/webp',.907).split(',')[1]
   }
   </script>`
    })
  )
  await page.goto(origin + '/__covers')
  await page.waitForFunction(() => !!window.expose)
  for (const [i, chapter] of series.entries()) {
    const { id } = chapter
    if (args.length && !args.includes(id)) continue
    if (!photos[id]) throw Error('Missing shot for ' + id)
    const data = Buffer.from(await page.evaluate((args) => window.expose(args), [i, photos[id]]), 'base64')
    if (errors.length) throw new AggregateError(errors, 'Cover failed at ' + id)
    if (data.length < 4000) throw Error('Blank photo ' + id)
    writeFileSync(join(dir, id + '.webp'), data)
    console.log(id, data.length + 'B')
  }
})
