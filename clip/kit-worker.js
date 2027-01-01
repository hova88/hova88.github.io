import { unpack, pack } from './kit.js?v=2.7.2-review'
self.onmessage = async ({ data }) => {
  let last = -1
  function update(value, name) {
    const progress = Math.round(value * 100)
    if (progress !== last) postMessage({ progress: (last = progress), name })
  }
  try {
    const result = data.entries
      ? await pack(data.entries, update)
      : await unpack(data.archives, update, data.voiceOnly)
    postMessage({ result })
  } catch (error) {
    postMessage({ error: error.message || '请检查所选文件。' })
  }
}
