// Node 22+, FFmpeg / ffprobe 7+. No npm install or network service required.
import { createServer } from 'node:http'
import { createReadStream, existsSync } from 'node:fs'
import { mkdtemp, rm, stat } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { basename, dirname, join, resolve, extname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawn, execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { randomBytes } from 'node:crypto'
const run = promisify(execFile)
const here = dirname(fileURLToPath(import.meta.url))
const root = existsSync(join(here, 'clip')) ? here : dirname(here)
const token = randomBytes(24).toString('hex')
const prefix = '/api/' + token + '/'
const types = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
  '.mp4': 'video/mp4',
  '.m4a': 'audio/mp4',
  '.wasm': 'application/wasm',
  '.jpg': 'image/jpeg'
}
const allowed =
  /^\/(clip\/(index.html|app.js|bridge.js|editor.js|model.js|project.js|render.js|art.js|color.js|reel.js|waves.js|transcript.js|mkv-text.js|mixer.js|monitor.js|(album|album-ui|album-archive|album-worker|album-proof|playback|books|camera-ui|chapter-export|cover|crop|delivery|edit-dialogs|folders|gutter|gutter-ui|headphones|mobi|motion|narration|pace|pace-ui|panels|panel-detect|panel-worker|page-source|page-thumbs|page-view|page-matte|precision|precision-panel|prompter|recast|recording|style-tools|ui|voice|voice-processor|voice-track|voice-wave|voice-merge|voice-merge-ui|master|kit|kit-ui|kit-worker|kit-cache|spread|spread-ui|timeline-view|shot-guide|sections|retakes|timed-reader|volume|volume-ui)\.js|(precision|publishing)\.css|subtitles.js|coast[0-3]\.(jpg|mp4)|ink[0-7]\.(jpg|mp4)|ink-score\.m4a|letter\.js|letter\/(cover\.jpg|s(0[0-9]|1[0-6])\.(jpg|mp4)|score\.m4a)|ink-cover\.jpg|shore.m4a|icons.js|time.js|media-worker.js|mark.svg|style.css|edit.css|afterglow\.(jpg|mp4))|assets\/(fonts\.css|fonts\/[a-z-]+\.woff2|vendor\/((media|aac)\.js|pdf\/(pdf(\.worker|\.renderer)?\.js|(cmaps|iccs|standard_fonts|wasm)\/[A-Za-z0-9_\-\.]+\.(bcmap|ttf|pfb|wasm|js|icc)))))$/
const inputFlags = [
  '-protocol_whitelist',
  'file,pipe',
  '-format_whitelist',
  'mov,mp4,m4a,3gp,3g2,mj2,matroska,webm,avi,mpegts,mpeg,flv'
]
let current,
  choosing = false,
  exporting = false
const processes = new Set()
async function load(path) {
  path = resolve(path)
  if (!(await stat(path)).isFile()) throw Error('请选择视频文件')
  const { stdout } = await run(
    'ffprobe',
    ['-v', 'error', ...inputFlags, '-show_streams', '-show_format', '-of', 'json', path],
    { timeout: 30000, maxBuffer: 4e6 }
  )
  const { streams, format } = JSON.parse(stdout)
  const v = streams.find((s) => s.codec_type === 'video' && !s.disposition?.attached_pic)
  if (!v) throw Error('找不到视频轨道')
  const ratio = (s) => {
    const [n, d] = s.split('/').map(Number)
    return n / d
  }
  const fps = ratio(v.avg_frame_rate) || ratio(v.r_frame_rate)
  const seconds = Number(v.duration) || Number(format.duration)
  if (!(fps >= 1 && fps <= 240 && Number.isFinite(seconds) && seconds > 0)) throw Error('视频索引无效')
  const info = {
    id: randomBytes(8).toString('hex'),
    name: basename(path),
    width: v.width,
    height: v.height,
    codec: v.codec_name,
    fps,
    seconds,
    audio: streams.some((s) => s.codec_type === 'audio')
  }
  current = { path, info, index: v.index }
}
async function select() {
  if (choosing || exporting) return
  choosing = true
  try {
    let cmd
    if (process.platform === 'darwin')
      cmd = ['osascript', ['-e', 'POSIX path of (choose file with prompt "Clip Studio")']]
    else if (process.platform === 'win32')
      cmd = [
        'powershell.exe',
        [
          '-NoProfile',
          '-STA',
          '-Command',
          "[Console]::OutputEncoding=[Text.Encoding]::UTF8; Add-Type -AssemblyName System.Windows.Forms; $d=New-Object System.Windows.Forms.OpenFileDialog; if($d.ShowDialog() -eq 'OK'){$d.FileName}"
        ]
      ]
    else cmd = ['zenity', ['--file-selection', '--title=Clip Studio']]
    const { stdout } = await run(...cmd, { windowsHide: true })
    const path = stdout.trimEnd()
    if (path) {
      await load(path)
      return current.info
    }
  } finally {
    choosing = false
  }
}
function processMedia(res, args) {
  const job = spawn('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-nostdin', ...args], {
    stdio: ['ignore', 'pipe', 'pipe'],
    windowsHide: true
  })
  processes.add(job)
  job.stderr.pipe(process.stderr, { end: false })
  // A paused preview can leave FFmpeg blocked writing to a full stdout pipe.
  // Closing the consumer must release the decoder even if it cannot drain.
  res.once('close', () => {
    job.stdout.destroy()
    if (job.exitCode === null && !job.signalCode) job.kill('SIGKILL')
  })
  job.once('close', () => processes.delete(job))
  return job
}
function send(res, status, text) {
  res.writeHead(status, { 'Content-Type': 'text/plain; charset=utf-8' })
  res.end(text)
}
async function render(req, res, src) {
  if (exporting) return send(res, 409, '正在导出')
  let body = ''
  for await (const chunk of req) {
    body += chunk
    if (body.length > 1024) return send(res, 400, '参数无效')
  }
  const { start, end, size, sound } = JSON.parse(body)
  if (
    !Number.isFinite(start) ||
    !Number.isFinite(end) ||
    start < 0 ||
    end <= start ||
    end > src.info.seconds + 0.5 ||
    ![0, 720, 1080].includes(size) ||
    typeof sound !== 'boolean'
  )
    return send(res, 400, '范围无效')
  const dir = await mkdtemp(join(tmpdir(), 'clip-'))
  const out = join(dir, 'cut.mp4')
  exporting = true
  try {
    const args = [
      '-ss',
      start.toFixed(6),
      ...inputFlags,
      '-i',
      src.path,
      '-t',
      (end - start).toFixed(6),
      '-map',
      '0:' + src.index,
      ...(sound ? ['-map', '0:a:0?', '-ac', '2', '-c:a', 'aac', '-b:a', '192k'] : ['-an']),
      '-map_metadata',
      '-1',
      '-map_chapters',
      '-1',
      '-vf',
      size ? 'scale=-2:min(ih\\,' + size + ')' : 'pad=ceil(iw/2)*2:ceil(ih/2)*2',
      '-c:v',
      'libx264',
      '-threads',
      '6',
      '-preset',
      'veryfast',
      '-crf',
      '17',
      '-pix_fmt',
      'yuv420p',
      '-movflags',
      '+faststart',
      out
    ]
    const job = processMedia(res, args)
    const code = await new Promise((ok, fail) => {
      job.once('error', fail)
      job.once('close', ok)
    })
    if (res.destroyed) return
    if (code !== 0) return send(res, 500, '导出失败')
    const info = await stat(out)
    res.writeHead(200, { 'Content-Type': 'video/mp4', 'Content-Length': info.size })
    const stream = createReadStream(out)
    res.once('close', () => stream.destroy())
    stream.on('error', () => res.destroy())
    await new Promise((done) => {
      stream.once('close', done)
      stream.pipe(res)
    })
  } finally {
    exporting = false
    await rm(dir, { recursive: true, force: true })
  }
}
function preview(res, src, mode, time) {
  if (!Number.isFinite(time) || time < 0 || time > src.info.seconds + 0.05) return send(res, 400, '范围无效')
  const live = mode === 'play',
    tiny = mode === 'thumb'
  const hw = live && process.env.CLIP_HW !== 'off' && process.platform !== 'linux' ? ['-hwaccel', 'auto'] : []
  const args = [
    '-ss',
    time.toFixed(6),
    ...(tiny ? ['-noaccurate_seek'] : []),
    ...hw,
    ...inputFlags,
    '-threads',
    '4',
    '-i',
    src.path,
    '-map',
    '0:' + src.index,
    '-vf',
    'scale=min(iw\\,' + (tiny ? 384 : live ? 1280 : 1920) + '):-2:flags=fast_bilinear',
    ...(live
      ? [
          '-map',
          '0:a:0?',
          '-c:a',
          'aac',
          '-ac',
          '2',
          '-c:v',
          'libx264',
          '-preset',
          'ultrafast',
          '-tune',
          'zerolatency',
          '-pix_fmt',
          'yuv420p',
          '-threads',
          '3',
          '-g',
          '12',
          '-movflags',
          'empty_moov+frag_keyframe+default_base_moof',
          '-f',
          'mp4'
        ]
      : ['-an', '-frames:v', '1', '-c:v', 'mjpeg', '-q:v', '4', '-f', 'image2pipe']),
    'pipe:1'
  ]
  const job = processMedia(res, args)
  res.setHeader('Content-Type', live ? 'video/mp4' : 'image/jpeg')
  job.on('error', () => res.destroy())
  job.stdout.pipe(res)
}
const server = createServer(async (req, res) => {
  const host = '127.0.0.1:' + server.address().port
  res.setHeader('Cache-Control', 'no-store')
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; worker-src 'self' blob:; img-src 'self' blob:; media-src 'self' blob:; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'"
  )
  res.setHeader('X-Frame-Options', 'DENY')
  res.setHeader('Cross-Origin-Resource-Policy', 'same-origin')
  res.setHeader('X-Content-Type-Options', 'nosniff')
  if (req.headers.host !== host || (req.headers.origin && req.headers.origin !== 'http://' + host))
    return send(res, 403, 'Forbidden')
  try {
    const url = new URL(req.url, 'http://' + host)
    const path = url.pathname
    if (path.startsWith(prefix)) {
      const [id, mode] = path.slice(prefix.length).split('/')
      if (id === 'current') return res.end(JSON.stringify(current?.info || {}))
      if (id === 'choose' && req.method === 'POST') return res.end(JSON.stringify((await select()) || {}))
      if (!current || id !== current.info.id) return send(res, 404, '请重新选择文件')
      if (mode === 'export' && req.method === 'POST') return await render(req, res, current)
      if (mode === 'wave') {
        const t = Number(url.searchParams.get('time')),
          s = Number(url.searchParams.get('seconds'))
        if (!(t >= 0 && t < current.info.seconds && s > 0 && s <= 90)) return send(res, 400, '范围无效')
        const job = processMedia(res, [
          '-ss',
          String(t),
          ...inputFlags,
          '-i',
          current.path,
          '-t',
          String(s),
          '-vn',
          '-ac',
          '1',
          '-ar',
          '2000',
          '-f',
          's16le',
          'pipe:1'
        ])
        job.once('error', () => res.destroy())
        job.stdout.pipe(res)
        return
      }
      if (['thumb', 'still', 'play'].includes(mode))
        return preview(res, current, mode, Number(url.searchParams.get('time')))
    }
    const file = path === '/clip/' ? '/clip/index.html' : path
    if (!allowed.test(file)) return send(res, 404, 'Not found')
    const stream = createReadStream(join(root, file))
    res.setHeader('Content-Type', types[extname(file)] || 'application/octet-stream')
    stream.on('error', () => res.destroy())
    stream.pipe(res)
  } catch (e) {
    console.error(e.message)
    if (!res.headersSent) send(res, 500, '未能打开文件。请检查 FFmpeg 或在启动命令后指定电影路径。')
    else res.destroy()
  }
})
try {
  for (const tool of ['ffmpeg', 'ffprobe']) await run(tool, ['-version'])
} catch {
  console.error('请安装 FFmpeg 和 ffprobe 并加入 PATH。')
  process.exit(1)
}
if (process.argv[2]) await load(process.argv[2])
server.listen(0, '127.0.0.1', () =>
  console.log('Clip Studio   http://127.0.0.1:' + server.address().port + '/clip/#' + token)
)
process.on('SIGINT', () => {
  for (const job of processes) job.kill('SIGKILL')
  server.close()
  server.closeAllConnections()
})
