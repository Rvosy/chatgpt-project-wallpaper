import { realpath, stat, readFile } from 'node:fs/promises'
import { isAbsolute, relative, resolve, sep } from 'node:path'

export async function inspect(folder) {
  if (typeof folder !== 'string' || !isAbsolute(folder)) throw Error('请指定壁纸文件夹的绝对路径。')
  const root = await realpath(folder)
  function inside(p) {
    const s = relative(root, p)
    if (s === '..' || s.startsWith('..' + sep) || isAbsolute(s))
      throw Error('资源超出所选壁纸目录。')
  }
  async function file(name) {
    if (typeof name !== 'string' || !name) return null
    const p = resolve(root, name.replaceAll('\\', '/'))
    inside(p)
    try {
      const actual = await realpath(p)
      inside(actual)
      return (await stat(actual)).isFile() ? actual : null
    } catch (e) {
      if (e.code === 'ENOENT') return null
      throw e
    }
  }
  const meta = await file('project.json')
  if (!meta) throw Error('所选文件夹缺少 project.json')
  const m = JSON.parse((await readFile(meta, 'utf8')).replace(/^\uFEFF/, '')),
    type = String(m?.type || '')
      .trim()
      .toLowerCase()
  if (!['video', 'scene'].includes(type)) throw Error('仅支持 Video 和 Scene')
  const candidates =
    type === 'scene'
      ? [
          m.file,
          'scene.pkg',
          'scenes/scene.pkg',
          'gifscene.pkg',
          m.file,
          'scene.json',
          'scenes/scene.json',
          'gifscene.json',
        ]
      : [m.file]
  for (const [i, name] of candidates.entries()) {
    if (typeof name !== 'string' || name.toLowerCase() === 'project.json') continue
    const kind = type === 'video' ? 'video' : i < 4 ? 'pkg' : 'loose'
    if (
      !{ video: /\.(mp4|webm|mov|m4v|avi|wmv|mkv|ogv)$/i, pkg: /\.pkg$/i, loose: /\.json$/i }[
        kind
      ].test(name)
    )
      continue
    const entry = await file(name)
    if (entry)
      return { type, kind, entry: name, sizeBytes: (await stat(entry)).size, playbackTested: false }
  }
  throw Error('未找到可识别的壁纸入口，请检查 project.json 和资源文件。')
}
