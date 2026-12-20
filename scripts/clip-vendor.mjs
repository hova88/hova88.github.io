import { copyFile, readFile, writeFile } from 'node:fs/promises'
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
