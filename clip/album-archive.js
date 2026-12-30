import { localPath, rememberPath } from './folders.js'

// Only the contact sheet, monitor and explicitly chosen pages ask for
// original bytes. Hold at most 24 MiB of these photos between requests.
// The project receives normal Files and does not depend on this cache.
export function openPictures(archive, signal) {
  return new Promise((resolve, reject) => {
    signal.throwIfAborted()
    const worker = new Worker('./album-worker.js?v=2.7.1', { type: 'module' })
    const pending = new Map(),
      recent = new Map()
    const limit = 24 * 1024 ** 2
    let refs,
      closed = false,
      bytes = 0,
      running = 0
    function dispose(reason) {
      if (closed) return
      closed = true
      worker.terminate()
      signal.removeEventListener('abort', cancel)
      recent.clear()
      const error = reason || new DOMException('已关闭画集', 'AbortError')
      for (const p of pending.values()) p.reject(error)
      pending.clear()
      if (!refs) reject(error)
    }
    function cancel() {
      dispose(signal.reason)
    }
    function pump() {
      for (const [id, item] of pending) {
        if (running >= 2 || closed) return
        if (item.started) continue
        item.started = true
        running++
        worker.postMessage({ id })
      }
    }
    function load(id) {
      if (closed) return Promise.reject(new Error('请重新选择画集。'))
      const prior = recent.get(id)
      if (prior) {
        recent.delete(id)
        recent.set(id, prior)
        return Promise.resolve(prior)
      }
      if (!pending.has(id)) {
        const job = {}
        job.result = new Promise((resolve, reject) => Object.assign(job, { resolve, reject }))
        pending.set(id, job)
        pump()
      }
      return pending.get(id).result
    }
    signal.addEventListener('abort', cancel, { once: true })
    worker.onerror = () => dispose(Error('读取画集失败，请重试。'))
    worker.onmessage = ({ data: { list, id, page, error } }) => {
      if (closed) return
      if (list) {
        refs = list.map(({ path, size, compressed }, i) =>
          rememberPath(
            {
              name: path.split('/').pop(),
              size,
              compressed,
              loadPicture: () => load(i)
            },
            path
          )
        )
        if (!list.length) {
          dispose()
          resolve(null)
        } else resolve({ files: refs, dispose })
        return
      }
      const job = pending.get(id)
      if (!job) return dispose(Error(error || '画集目录无效。'))
      pending.delete(id)
      running--
      if (error) job.reject(Error(error))
      else {
        rememberPath(page, localPath(refs[id]))
        if (page.size <= limit) {
          recent.set(id, page)
          bytes += page.size
          while (bytes > limit || recent.size > 24) {
            const first = recent.keys().next().value
            bytes -= recent.get(first).size
            recent.delete(first)
          }
        }
        job.resolve(page)
      }
      pump()
    }
    try {
      worker.postMessage({ file: archive })
    } catch (e) {
      dispose(e)
    }
  })
}
