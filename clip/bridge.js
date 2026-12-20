// The web page never receives a path and the engine cannot request any
// other file. A session exists only while its range stream is open.
export const loopback = 'http://127.0.0.1:39761'
export const base = loopback + '/v2/'
const request = (path, options = {}) =>
  fetch(base + path, {
    ...options,
    redirect: 'error',
    credentials: 'omit',
    referrerPolicy: 'no-referrer',
    cache: 'no-store'
  })
const local = location.origin === loopback
export function remember(value) {
  try {
    localStorage.setItem('clip.engine.v2', value ? 'yes' : 'no')
  } catch {}
}
export function preferred() {
  if (local || location.hash === '#engine') return true
  try {
    return localStorage.getItem('clip.engine.v2') === 'yes'
  } catch {
    return false
  }
}
export async function check() {
  try {
    const r = await request('ping', { signal: AbortSignal.timeout(30000) })
    const info = await r.json()
    return info.engine === 'hova-clip' && info.ready && info.version.startsWith('2.')
  } catch {
    return false
  }
}
export async function attach(file, controller, onLost) {
  const signal = controller.signal
  const opened = await request('open?size=' + file.size, { method: 'POST', signal })
  if (!opened.ok) throw Error('本地引擎未就绪')
  const { id } = await opened.json()
  if (!/^[a-f0-9]{48}$/.test(id)) throw Error('本地引擎响应无效')
  const channel = await request(id + '/requests', { signal })
  if (!channel.ok) throw Error('连接失败')
  const stream = channel.body.pipeThrough(new TextDecoderStream()).getReader()
  let pending = ''
  async function reply({ Offset, End, ID }) {
    if (
      ![Offset, End].every(Number.isSafeInteger) ||
      Offset < 0 ||
      End > file.size ||
      End <= Offset ||
      End - Offset > 2097152 ||
      !/^[a-f0-9]{48}$/.test(ID)
    )
      throw Error('无效读取范围')
    const r = await request(id + '/data/' + ID, { method: 'POST', body: file.slice(Offset, End), signal })
    if (!r.ok) throw Error('片段读取失败')
  }
  function lost() {
    if (signal.aborted) return
    controller.abort()
    onLost()
  }
  async function listen() {
    for (;;) {
      const { done, value } = await stream.read()
      if (done) break
      pending += value
      const lines = pending.split('\n')
      pending = lines.pop()
      for (const line of lines) {
        const msg = JSON.parse(line)
        if (msg) reply(msg).catch(lost)
      }
    }
  }
  listen().then(lost, lost)
  const probe = await request(id + '/probe', { signal })
  if (!probe.ok) throw Error('无法读取媒体索引')
  const info = await probe.json()
  if (info.id !== id) throw Error('文件已切换')
  return info
}
