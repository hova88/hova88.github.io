import { gradingSurface } from './color.js'

// Never build a queue of decoded pictures behind the transport. If the
// GPU is busy, keep just the most recent request and sample on completion.
export function previewSurface(canvas, visible, failed) {
  if (
    typeof VideoFrame === 'undefined' ||
    typeof OffscreenCanvas === 'undefined' ||
    !window.ImageBitmapRenderingContext
  )
    return gradingSurface(canvas)
  const renderer = canvas.getContext('bitmaprenderer')
  if (!renderer) return gradingSurface(canvas)
  const worker = new Worker(new URL('./monitor.js', import.meta.url), { type: 'module' })
  let busy = false,
    queued,
    closed = false
  function stop() {
    if (closed) return
    closed = true
    queued = null
    worker.terminate()
  }
  function error() {
    if (closed) return
    stop()
    failed()
  }
  const result = {
    canvas,
    ready: false,
    close: stop,
    draw(video, params, w, h) {
      if (closed) return
      if (busy) {
        queued = { video, params, w, h }
        return
      }
      if (video.seeking || video.readyState < 2 || canvas.hidden) return
      const frame = new VideoFrame(video)
      busy = true
      try {
        worker.postMessage({ frame, params, w, h }, [frame])
      } catch {
        frame.close()
        error()
      }
    }
  }
  worker.onmessage = ({ data }) => {
    if (closed) {
      data.bitmap?.close()
      return
    }
    if (data.error) return error()
    const image = data.bitmap
    if (canvas.width !== image.width) canvas.width = image.width
    if (canvas.height !== image.height) canvas.height = image.height
    renderer.transferFromImageBitmap(image)
    result.ready = true
    visible()
    busy = false
    if (queued) {
      const { video, params, w, h } = queued
      queued = null
      try {
        result.draw(video, params, w, h)
      } catch {
        error()
      }
    }
  }
  worker.onerror = error
  return result
}

if (typeof document === 'undefined') {
  let surface
  self.onmessage = ({ data: { frame, params, w, h } }) => {
    try {
      surface ??= gradingSurface()
      const bitmap = surface.draw(frame, params, w, h).transferToImageBitmap()
      postMessage({ bitmap }, [bitmap])
    } catch (e) {
      postMessage({ error: e.message })
    } finally {
      frame.close()
    }
  }
}
