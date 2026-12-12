// GitHub is the identity provider and the write authority. No service credential exists
// on Pages. A non-owner has no token that can update this repository.
const api = 'https://api.github.com'
const repo = '/repos/hova88/hova88.github.io'
const ownerId = 40758050
const branch = 'master'
const conflict = '远端已有新提交。请先下载草稿，重新登录后合并修改。'
const responseError = {
  401: '凭据无效或已过期，请重新登录。',
  403: 'GitHub 拒绝了请求。请检查令牌的仓库范围、Contents 读写权限或请求额度。',
  404: '没有找到要访问的仓库或文件，请检查令牌权限。',
  409: conflict,
  422: '提交未被 GitHub 接受。请下载草稿，检查远端版本和文件大小。'
}

export function github(token, request = fetch) {
  let active = false
  async function call(path, method = 'GET', body) {
    if (!token) throw Error('请重新登录。')
    const res = await request(api + path, {
      method,
      credentials: 'omit',
      cache: 'no-store',
      redirect: 'error',
      referrerPolicy: 'no-referrer',
      headers: {
        Authorization: 'Bearer ' + token,
        Accept: 'application/vnd.github+json',
        'X-GitHub-Api-Version': '2022-11-28',
        ...(body ? { 'Content-Type': 'application/json' } : {})
      },
      body: body ? JSON.stringify(body) : undefined
    })
    if (!res.ok)
      throw Error(responseError[res.status] || 'GitHub 请求失败（' + res.status + '）。请检查网络后重试。')
    return res.json()
  }

  async function authorize() {
    active = false
    const user = await call('/user')
    if (user.id !== ownerId || user.login !== 'hova88') throw Error('这个 GitHub 账号没有编辑权限。')
    const project = await call(repo)
    if (
      project.id !== 1327878921 ||
      project.owner?.id !== ownerId ||
      !project.permissions?.push ||
      project.default_branch !== branch
    ) {
      throw Error('无法验证站点所有权或写权限。')
    }
    active = true
  }
  const git = (path, ...args) => {
    if (!active) throw Error('请先验证作者身份。')
    return call(repo + '/git/' + path, ...args)
  }
  const head = async () => (await git('ref/heads/' + branch)).object.sha
  async function open() {
    await authorize()
    const base = await head()
    const {
      tree: { sha: tree }
    } = await git('commits/' + base)
    const files = await git('trees/' + tree + '?recursive=1')
    if (files.truncated) throw Error('未能完整读取仓库目录。')
    return { base, tree, files: new Map(files.tree.filter((f) => f.type === 'blob').map((f) => [f.path, f.sha])) }
  }
  async function read(snapshot, path) {
    const sha = snapshot.files.get(path)
    if (!sha) throw Error('仓库中找不到文章，请刷新后重试。')
    const blob = await git('blobs/' + sha)
    if (blob.encoding !== 'base64') throw Error('无法读取文件编码。')
    return new TextDecoder().decode(Uint8Array.from(atob(blob.content), (s) => s.charCodeAt(0)))
  }
  // All changed pages, assets and the home index share one non-forced commit.
  async function publish(snapshot, { slug, action, index, article, images = [] }) {
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug) || !['create', 'edit', 'remove'].includes(action))
      throw Error('无效的操作。')
    const dir = 'blog/' + slug + '/'
    const existing = [...snapshot.files.keys()].filter((path) => path.startsWith(dir))
    if (action === 'create' && existing.length) throw Error('该地址已有文件，请更换网址。')
    if (action !== 'create' && !existing.includes(dir + 'index.html')) throw Error('文章不存在。')
    if (!index || (!article && action !== 'remove')) throw Error('缺少待发布的页面。')
    await authorize()
    if (snapshot.base !== (await head())) throw Error(conflict)
    const file = (path, content) => ({ path, mode: '100644', type: 'blob', content })
    const tree = [file('index.html', index)]
    if (action === 'remove') {
      for (const path of existing) tree.push({ path, mode: '100644', type: 'blob', sha: null })
    } else {
      tree.push(file(dir + 'index.html', article))
      for (const { name, data } of images) {
        if (!/^[a-f0-9]{32}\.(jpg|png|webp|gif)$/.test(name)) throw Error('图片名无效。')
        const path = dir + 'images/' + name
        if (snapshot.files.has(path)) continue
        const { sha } = await git('blobs', 'POST', { encoding: 'base64', content: data })
        tree.push({ path, mode: '100644', type: 'blob', sha })
      }
    }
    const next = await git('trees', 'POST', { base_tree: snapshot.tree, tree })
    const commit = await git('commits', 'POST', {
      message: 'Blog: ' + action + ' ' + slug,
      tree: next.sha,
      parents: [snapshot.base]
    })
    const result = await git('refs/heads/' + branch, 'PATCH', { sha: commit.sha, force: false })
    if (result.object.sha !== commit.sha) throw Error('无法确认提交状态，请检查 GitHub。')
    return commit.sha
  }
  return {
    open,
    read,
    publish,
    close() {
      active = false
      token = ''
    }
  }
}
