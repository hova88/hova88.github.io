// Checked-in browser dependencies let GitHub Pages serve the site as-is.
import { build } from 'esbuild'
import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises'
import { basename } from 'node:path'

await Promise.all(['fonts', 'vendor'].map((name) => mkdir('assets/' + name, { recursive: true })))
for (const family of ['caveat', 'space-grotesk', 'dm-sans', 'source-serif-4', 'ibm-plex-mono']) {
  const mono = family === 'ibm-plex-mono'
  const dir = 'node_modules/@fontsource' + (mono ? '' : '-variable') + '/' + family
  const source = dir + '/files/' + family + '-latin-' + (mono ? '400' : 'wght') + '-'
  await copyFile(source + 'normal.woff2', 'assets/fonts/' + family + '.woff2')
  if (family === 'source-serif-4') await copyFile(source + 'italic.woff2', 'assets/fonts/serif-italic.woff2')
  await copyFile(dir + '/LICENSE', 'assets/fonts/' + family + '.LICENSE.txt')
}

const packages = new Set()
async function bundle(file, contents) {
  const result = await build({
    stdin: { contents, resolveDir: process.cwd() },
    bundle: true,
    minify: true,
    legalComments: 'eof',
    format: 'esm',
    target: 'es2022',
    outfile: 'assets/vendor/' + file + '.js',
    metafile: true
  })
  for (const input of Object.keys(result.metafile.inputs)) {
    if (input.startsWith('node_modules/')) packages.add(input.split('/')[1])
  }
}
await bundle(
  'three',
  `
  export * from "three"
  export { OrbitControls } from "three/addons/controls/OrbitControls.js"
  export { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js"
  export { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js"
  export { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js"
`
)
await bundle('markdown', 'export { default } from "markdown-it"')
const licenses = []
for (const name of [...packages].sort()) {
  const base = 'node_modules/' + name + '/'
  const pkg = JSON.parse(await readFile(base + 'package.json', 'utf8'))
  const file = await Array.fromAsync((await import('node:fs/promises')).glob('LICENSE*', { cwd: base }))
  if (!file[0]) throw Error('Missing license for ' + name)
  licenses.push(basename(base) + ' ' + pkg.version + '\n\n' + (await readFile(base + file[0], 'utf8')))
}
await writeFile('assets/vendor/LICENSES.txt', licenses.join('\n--------------\n\n'))
