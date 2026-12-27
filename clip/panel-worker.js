import { detectPanels } from './panel-detect.js'

self.onmessage = ({ data: { image, options } }) => {
  const { width, height } = image
  const ctx = new OffscreenCanvas(width, height).getContext('2d')
  ctx.drawImage(image, 0, 0)
  image.close()
  self.postMessage(detectPanels(ctx.getImageData(0, 0, width, height), options))
}
