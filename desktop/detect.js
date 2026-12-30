function normalize(p) {
  if (typeof p !== 'string') return ''
  const parts = p
    .replaceAll('\\', '/')
    .replace(/^(\.\/)+/, '')
    .split('/')
  if (parts.some((s) => !s || s === '..' || s.includes(':'))) return ''
  return parts.join('/').toLowerCase()
}
async function detect(list, paths) {
  const map = new Map(),
    folder = paths[0].split('/')[0]
  for (const [i, f] of list.entries()) {
    const p = normalize(paths[i].slice(folder.length + 1))
    if (p) {
      if (map.has(p)) throw Error('存在同名资源 ' + p)
      map.set(p, f)
    }
  }
  return readSource(folder, (path) => map.get(path))
}
async function readSource(folder, read) {
  async function first(names, extension) {
    for (const name of names) {
      const path = normalize(name)
      if (!path || path === 'project.json' || !extension.test(path)) continue
      const file = await read(path)
      if (file) return { path, file }
    }
  }
  const meta = await read('project.json')
  if (!meta) throw Error('请选中直接包含 project.json 的单张壁纸文件夹。')
  const m = JSON.parse((await meta.text()).replace(/^\uFEFF/, '')),
    type = String(m?.type || '')
      .trim()
      .toLowerCase()
  if (!['video', 'scene'].includes(type))
    throw Error('不支持的壁纸类型 ' + (type || '（未填写）') + '。仅支持 Video 和 Scene。')
  const name = typeof m.title === 'string' && m.title.trim() ? m.title : folder
  const preview = (
    await first(
      [m.preview, 'preview.jpg', 'preview.png', 'preview.webp', 'preview.gif'],
      /\.(png|jpe?g|webp|gif)$/i,
    )
  )?.file
  const entry = normalize(m.file)
  const base = { type, name, preview, meta, folder, manifest: m }
  if (type === 'video') {
    const file = (await first([entry], /\.(mp4|webm|mov|m4v|avi|wmv|mkv|ogv)$/i))?.file
    if (!file) throw Error('视频入口缺失或格式不支持 ' + (m.file || '（未填写 file）'))
    return { ...base, file, info: '视频 · ' + file.name }
  }
  const pkg = await first([entry, 'scene.pkg', 'scenes/scene.pkg', 'gifscene.pkg'], /\.pkg$/)
  const json =
    !pkg &&
    (await first([entry, 'scene.json', 'scenes/scene.json', 'gifscene.json'], /\.json$/))?.path
  if (!pkg && !json && !preview) throw Error('缺少场景包、场景 JSON 和预览图。')
  const project = { ...m, type: 'scene', file: json || entry || 'scene.json' }
  const source = pkg
    ? WebWallGL.fileSource(pkg.file, project)
    : json
      ? {
          project: async () => project,
          scenePkg: async () => {
            throw Error('未提供 scene.pkg')
          },
          sceneDir: async () => ({
            entry: json,
            async read(path, signal) {
              signal?.throwIfAborted()
              const p = normalize(path)
              const f = p && (await read(p))
              return f ? new Uint8Array(await f.arrayBuffer()) : null
            },
          }),
        }
      : null
  if (source) delete source.key
  return { ...base, source, info: '场景 · ' + (pkg?.path || json || '缺少入口') }
}
