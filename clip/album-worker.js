import { pictureFile, pictureIndex } from './kit.js?v=2.7.2'

// Keep the archive and its central directory in this worker. A bad picture
// affects only that page. The parent closes this worker with the dialog.
let pictures
self.onmessage = async ({ data }) => {
  const { id, file } = data
  try {
    if (file) {
      pictures = await pictureIndex(file)
      postMessage({ list: pictures.map(({ path, size, method }) => ({ path, size, compressed: !!method })) })
    } else {
      const page = await pictureFile(pictures[id])
      postMessage({ id, page })
    }
  } catch (e) {
    postMessage({ id, error: e.message || '无法读取画集中的图片。' })
  }
}
