import { copyFile, readFile, writeFile, mkdir, cp } from 'node:fs/promises'
const base = 'node_modules/mediabunny/'
const aac = 'node_modules/@mediabunny/aac-encoder/'
await copyFile(base + 'dist/bundles/mediabunny.min.mjs', 'assets/vendor/media.js')
const bundle = await readFile(aac + 'dist/bundles/mediabunny-aac-encoder.min.mjs', 'utf8')
await writeFile('assets/vendor/aac.js', bundle.replaceAll('from"mediabunny"', 'from"./media.js"'))
await writeFile(
  'assets/vendor/media.LICENSE.txt',
  [
    'Mediabunny and @mediabunny/aac-encoder 1.66.8. Source: https://github.com/Vanilagy/mediabunny/tree/v1.66.8',
    'The AAC module import path is adjusted for static hosting. Run node scripts/clip-vendor.mjs to regenerate.',
    await readFile(base + 'LICENSE', 'utf8'),
    await readFile(aac + 'README.md', 'utf8'),
    await readFile(aac + 'licenses/ffmpeg/COPYING.LGPLv2.1', 'utf8')
  ].join('\n\n')
)

// Lazy PDF rendering. Keep all fonts, CJK tables and image codecs on the
// same origin and in the offline package. No viewer, scripts or remote URLs.
const pdf = 'node_modules/pdfjs-dist/'
const dest = 'assets/vendor/pdf/'
await mkdir(dest, { recursive: true })
for (const name of ['pdf', 'pdf.worker', 'pdf.renderer'])
  await copyFile(pdf + 'legacy/build/' + name + '.min.mjs', dest + name + '.js')
await copyFile(pdf + 'LICENSE', dest + 'LICENSE.txt')
for (const dir of ['cmaps', 'iccs', 'standard_fonts', 'wasm'])
  await cp(pdf + dir, dest + dir, { recursive: true, filter: (src) => !/quickjs/i.test(src) })
