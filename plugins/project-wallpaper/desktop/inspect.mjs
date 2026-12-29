import { realpathSync, statSync, readFileSync, readdirSync } from 'node:fs'
import { basename, isAbsolute, join, relative, resolve, sep } from 'node:path'

const formats = {
  video: /\.(mp4|webm|mov|m4v|avi|wmv|mkv|ogv)$/i,
  pkg: /\.pkg$/i,
  loose: /\.json$/i,
  preview: /\.(png|jpe?g|webp|gif)$/i,
}

function manifest(folder) {
  if (typeof folder !== 'string' || !isAbsolute(folder)) throw Error('请指定壁纸文件夹的绝对路径。')
  const root = realpathSync(folder)
  function inside(p) {
    const s = relative(root, p)
    if (s === '..' || s.startsWith('..' + sep) || isAbsolute(s))
      throw Error('资源超出所选壁纸目录。')
  }
  function file(name) {
    const path = resolve(root, name.replaceAll('\\', '/'))
    inside(path)
    try {
      const actual = realpathSync(path)
      inside(actual)
      return statSync(actual).isFile() ? path : null
    } catch (e) {
      if (e.code === 'ENOENT') return null
      throw e
    }
  }
  const meta = file('project.json')
  if (!meta) throw Error('请选择直接包含 project.json 的单张壁纸文件夹。')
  const m = JSON.parse(readFileSync(meta, 'utf8').replace(/^\uFEFF/, ''))
  const type = String(m?.type || '')
    .trim()
    .toLowerCase()
  if (!['video', 'scene'].includes(type)) throw Error('仅支持 Video 和 Scene')
  function first(kind, names) {
    for (const name of names) {
      if (
        typeof name !== 'string' ||
        name.toLowerCase() === 'project.json' ||
        !formats[kind].test(name)
      )
        continue
      const path = file(name)
      if (path) return { kind, name, path }
    }
  }
  const main =
    type === 'video'
      ? first('video', [m.file])
      : first('pkg', [m.file, 'scene.pkg', 'scenes/scene.pkg', 'gifscene.pkg']) ||
        first('loose', [m.file, 'scene.json', 'scenes/scene.json', 'gifscene.json'])
  return { root, meta, type, main, first, m }
}

const missing = '未找到可识别的壁纸入口，请检查 project.json 和资源文件。'

export function inspect(folder) {
  const { type, main } = manifest(folder)
  if (!main) throw Error(missing)
  return {
    type,
    kind: main.kind,
    entry: main.name,
    sizeBytes: statSync(main.path).size,
    playbackTested: false,
  }
}

export function playbackFiles(folder) {
  const { root, meta, type, main, first, m } = manifest(folder)
  const preview = first('preview', [
    m.preview,
    'preview.jpg',
    'preview.png',
    'preview.webp',
    'preview.gif',
  ])
  if (!main && !(type === 'scene' && preview)) throw Error(missing)
  const files = new Set([meta])
  if (main) files.add(main.path)
  if (preview) files.add(preview.path)

  // A package or video is self-contained. Only unpacked scenes need sidecar
  // resources. Do not follow directory links, or expose arbitrary sibling files.
  if (main?.kind === 'loose') {
    function visit(dir) {
      for (const item of readdirSync(dir, { withFileTypes: true })) {
        const path = join(dir, item.name)
        if (item.isDirectory()) visit(path)
        else if (
          item.isFile() &&
          !/^config\.json$/i.test(item.name) &&
          /\.(json|tex|mdl|png|jpe?g|webp|gif|svg|bmp|tga|dds|glsl|vert|frag|inc|ttf|otf|woff2?|mp4|webm|og[gv]|wav|mp3)$/i.test(
            item.name,
          )
        )
          files.add(path)
      }
    }
    visit(root)
  }
  const paths = [...files].map((p) => basename(root) + '/' + relative(root, p).split(sep).join('/'))
  return { folder: root, files: [...files], paths, meta: m }
}
