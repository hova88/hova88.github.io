// Local static server. No directory listings, authentication proxy or write API.
import { createServer } from 'node:http'
import { createReadStream } from 'node:fs'
import { stat } from 'node:fs/promises'
import { dirname, extname, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const types = {
  '.html': 'text/html; charset=utf-8',
  '.wasm': 'application/wasm',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json',
  '.css': 'text/css; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
  '.md': 'text/plain; charset=utf-8',
  '.mp4': 'video/mp4',
  '.m4a': 'audio/mp4',
  '.zip': 'application/zip',
  '.mp3': 'audio/mpeg',
  '.bin': 'application/octet-stream'
}
export function server() {
  return createServer(async (req, res) => {
    const fail = (status) => res.writeHead(status, { 'Content-Type': 'text/plain' }).end(String(status))
    if (!['GET', 'HEAD'].includes(req.method)) return fail(405)
    try {
      const url = new URL(req.url, 'http://localhost')
      const path = decodeURIComponent(url.pathname)
      if (path.split('/').some((p) => p.startsWith('.') || p === 'node_modules')) return fail(404)
      let file = resolve(root, '.' + path)
      if (file !== root && !file.startsWith(root + sep)) return fail(404)
      let info = await stat(file)
      if (info.isDirectory()) {
        if (!path.endsWith('/'))
          return res.writeHead(301, { Location: url.pathname + '/' + url.search }).end()
        file = resolve(file, 'index.html')
        info = await stat(file)
      }
      if (!info.isFile()) return fail(404)
      const headers = {
        'Content-Type': types[extname(file)] || 'application/octet-stream',
        'Accept-Ranges': 'bytes',
        'Cache-Control': 'no-cache',
        'X-Content-Type-Options': 'nosniff'
      }
      // A nonzero start in a narrated chapter requires byte seeking at metadata load.
      const range = /^bytes=(\d*)-(\d*)$/i.exec(req.headers.range || '')
      let start = 0,
        end = info.size - 1,
        status = 200
      if (range && (range[1] || range[2])) {
        start = range[1] ? Number(range[1]) : Math.max(info.size - Number(range[2]), 0)
        if (range[1] && range[2]) end = Math.min(end, Number(range[2]))
        if (start > end) return res.writeHead(416, { 'Content-Range': 'bytes */' + info.size }).end()
        headers['Content-Range'] = 'bytes ' + start + '-' + end + '/' + info.size
        status = 206
      }
      res.writeHead(status, { ...headers, 'Content-Length': end - start + 1 })
      if (req.method === 'HEAD' || !info.size) return res.end()
      const stream = createReadStream(file, { start, end })
      stream.on('error', () => res.destroy())
      res.on('close', () => stream.destroy())
      stream.pipe(res)
    } catch {
      fail(404)
    }
  })
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.PORT || 3000)
  server().listen(port, process.env.HOST || '127.0.0.1', () => console.log('Listening on port ' + port))
}
