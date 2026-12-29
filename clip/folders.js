// Keep directory metadata out of the media content. Only the part below
// the folder chosen by the user is useful for matching pages across volumes.
const paths = new WeakMap()
export function rememberPath(file, path) {
  paths.set(file, path)
  return file
}
export const localPath = (file) => paths.get(file) || file.webkitRelativePath || file.name
export const collection = (file) => localPath(file).split('/').slice(1, -1).join('/').slice(-512)
export function albums(images) {
  const out = new Map()
  for (const file of images) {
    const path = localPath(file)
    const key = path.slice(0, Math.max(0, path.lastIndexOf('/')))
    if (!out.has(key)) out.set(key, [])
    out.get(key).push(file)
  }
  return [...out.values()]
}
const stamp = (file) => file.size + '/' + file.name
// Avoid a linear scan for each of thousands of page files. A collision
// (e.g. two volumes both have 001.png of the same byte length) must not
// silently map both references to the first file in the directory.
export function referenceIndex(refs) {
  const wanted = new Map()
  const available = new Map()
  for (const ref of refs) {
    const key = stamp(ref)
    if (!wanted.has(key)) wanted.set(key, new Set())
    wanted.get(key).add(ref.folder || '')
  }
  return {
    add(list) {
      for (const f of list) {
        const key = stamp(f)
        if (!wanted.has(key)) continue
        if (!available.has(key)) available.set(key, new Map())
        available.get(key).set(collection(f), f)
      }
    },
    find(ref) {
      const key = stamp(ref)
      const candidates = available.get(key)
      if (!candidates) return
      const folder = ref.folder || ''
      if (candidates.has(folder)) return candidates.get(folder)
      if (candidates.size === 1 && wanted.get(key)?.size <= 1) return candidates.values().next().value
    }
  }
}

// Chromium's drop entries are only valid if collected inside the event.
// A directory reader may deliver many batches (often 100 entries per read).
export function droppedDirectory(data) {
  const entries = Array.from(data.items || [], (item) => item.webkitGetAsEntry?.()).filter(Boolean)
  if (!entries.some((e) => e.isDirectory)) return
  return readFolder(entries)
}
async function readFolder(entries) {
  const dirs = [],
    files = [],
    roots = []
  function queue(items, parent = '') {
    for (const item of items) {
      if (item.name.startsWith('.') || item.name === '__MACOSX') continue
      const path = parent + item.name
      if (item.isDirectory) dirs.push({ item, path })
      else if (item.isFile) files.push({ item, path })
    }
  }
  queue(entries)
  while (dirs.length) {
    const { item, path } = dirs.pop()
    const reader = item.createReader()
    for (;;) {
      const group = await new Promise((accept, fail) => reader.readEntries(accept, fail))
      if (!group.length) break
      queue(group, path + '/')
    }
  }
  for (let i = 0; i < files.length; i += 32) {
    const rows = await Promise.all(
      files.slice(i, i + 32).map(async ({ item, path }) => {
        const file = await new Promise((accept, fail) => item.file(accept, fail))
        paths.set(file, path)
        return file
      })
    )
    roots.push(...rows)
  }
  return roots
}
