import { captionRange } from './sections.js'
import { asSrt } from './subtitles.js'

// The parent handle is chosen by the user. Keep completed chapters intact
// across failures and retries. Never reopen a previous output for writing.
async function newFolder(parent, name, signal) {
  const stem =
    'Clip ' +
    Array.from(name.replace(/[\\/:*?"<>|\x00-\x1f]/g, '-'))
      .slice(0, 40)
      .join('') +
    ' - 分章'
  for (let i = 1; i <= 999; i++) {
    signal.throwIfAborted()
    const entry = stem + (i > 1 ? ' (' + i + ')' : '')
    try {
      await parent.getDirectoryHandle(entry)
    } catch (error) {
      if (error.name === 'TypeMismatchError') continue
      if (error.name !== 'NotFoundError') throw error
      signal.throwIfAborted()
      return parent.getDirectoryHandle(entry, { create: true })
    }
  }
  throw Error('同名文件夹太多，请换一个保存位置。')
}

export async function chapterWriter({ dir, name, jobs, captions }, fps, master, signal) {
  const folder = await newFolder(dir, name, signal)
  const total = jobs.at(-1).to - jobs[0].from
  let done = 0,
    srt = 0,
    temporary
  // An empty handle becomes visible while Chromium writes its swap file.
  // Only discard our own still-empty placeholder on cancel or failure.
  async function tidy() {
    const file = temporary
    if (!file) return
    try {
      if ((await file.getFile()).size === 0) await folder.removeEntry(file.name)
    } catch {}
  }
  signal.addEventListener('abort', tidy, { once: true })
  const current = () => jobs[done]
  return {
    folder,
    tidy,
    get index() {
      return done
    },
    get srt() {
      return srt
    },
    get total() {
      return jobs.length
    },
    get label() {
      return done + 1 + ' / ' + jobs.length + ' · ' + current().name
    },
    progress(value) {
      const { from, to } = current()
      return (from - jobs[0].from + (to - from) * value) / total
    },
    async start() {
      signal.throwIfAborted()
      const { from, to, name } = current()
      const handle = await folder.getFileHandle(name + (master ? '.mov' : '.mp4'), { create: true })
      temporary = handle
      if (signal.aborted) await tidy()
      signal.throwIfAborted()
      return { from, to, handle, name: handle.name }
    },
    async finish() {
      temporary = undefined
      const { from, to, name } = current()
      const local = captionRange(captions, from, to)
      if (local.length) {
        signal.throwIfAborted()
        const file = await folder.getFileHandle(name + '.srt', { create: true })
        const out = await file.createWritable()
        try {
          signal.throwIfAborted()
          await out.write('\ufeff' + asSrt(local, fps))
          await out.close()
          srt++
        } catch (error) {
          await out.abort().catch(() => {})
          throw error
        }
      }
      return ++done === jobs.length
    }
  }
}
