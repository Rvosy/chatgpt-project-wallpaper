import { playbackFiles } from './inspect.mjs'
import { homedir } from 'node:os'
import { join, dirname, basename, relative, sep } from 'node:path'
import {
  existsSync,
  readFileSync,
  writeFileSync,
  renameSync,
  mkdirSync,
  realpathSync,
  statSync,
} from 'node:fs'

const record = (o) => o !== null && typeof o === 'object' && !Array.isArray(o)
const parse = (file) => JSON.parse(readFileSync(file, 'utf8').replace(/^\uFEFF/, ''))
const norm = (p) =>
  String(p || '')
    .replaceAll('\\', '/')
    .replace(/^\/\/\?\//, '')
    .replace(/\/+$/, '')
    .toLowerCase()
const steamId = (p) => norm(p).match(/(?:^|\/)431960\/(\d+)(?:\/|$)/)?.[1]
const scalar = (v) => ['boolean', 'number', 'string'].includes(typeof v)
const pick = (values, allowed) =>
  Object.fromEntries(
    Object.entries(values || {})
      .filter(([k, v]) => allowed.has(k) && (scalar(v) || scalar(v?.value)))
      .map(([k, v]) => [k, v?.value ?? v]),
  )

// An active monitor is stronger evidence than an old display entry for the same wallpaper.
export function currentValues(config, folder, meta) {
  if (!record(config)) return {}
  const allowed = new Set(Object.keys(meta.general?.properties || {}))
  const id =
    steamId(folder) ||
    String(
      meta.workshopid ||
        meta.workshopId ||
        (/^\d+$/.test(basename(folder)) ? basename(folder) : ''),
    )
  const dir = norm(folder)
  function score(path) {
    const p = norm(path)
    if (p === dir || p.startsWith(dir + '/')) return 4
    if (id && steamId(p) === id) return 2
    return 0
  }
  const matches = []
  for (const profile of [config, ...Object.values(config).filter(record)]) {
    const general = profile.general || profile
    const selected = general.wallpaperconfig?.selectedwallpapers || {}
    const entries = [
      ...Object.entries(profile.wproperties || {}),
      ...Object.entries(general !== profile ? general.wproperties || {} : {}),
    ]
    if (Array.isArray(profile.wallpaperproperties))
      for (const entry of profile.wallpaperproperties)
        if (entry?.file) entries.push([entry.file, entry.monitors])
    for (const [path, monitors] of entries) {
      if (!score(path) || !record(monitors)) continue
      const list = Object.keys(pick(monitors, allowed)).length
        ? [['', monitors]]
        : Object.entries(monitors)
      for (const [monitor, data] of list) {
        if (!record(data)) continue
        const values = pick(data.properties ?? data, allowed)
        if (!Object.keys(values).length) continue
        const selectedFile = selected[monitor]?.file ?? selected[monitor]
        matches.push({
          rank:
            score(path) +
            (score(selectedFile) ? 8 : 0) +
            (monitor.toLowerCase() === 'monitor0' ? 1 : 0),
          monitor,
          values,
        })
      }
    }
  }
  matches.sort(
    (a, b) => b.rank - a.rank || a.monitor.localeCompare(b.monitor, 'en', { numeric: true }),
  )
  return matches[0]?.values || {}
}

export function candidates(folder) {
  const files = new Set([join(folder, 'config.json')])
  const libraries = new Set()
  for (let p = folder; p !== dirname(p); p = dirname(p)) {
    const name = basename(p).toLowerCase()
    if (name === 'steamapps') libraries.add(dirname(p))
    if (name === 'wallpaper_engine') files.add(join(p, 'config.json'))
  }
  const roots = [
    process.env.STEAM_PATH,
    process.env['ProgramFiles(x86)'] && join(process.env['ProgramFiles(x86)'], 'Steam'),
    process.env.ProgramFiles && join(process.env.ProgramFiles, 'Steam'),
    join(homedir(), 'Library', 'Application Support', 'Steam'),
  ]
  for (const root of roots.filter(Boolean)) libraries.add(root)
  for (const root of [...libraries]) {
    const vdf = join(root, 'steamapps', 'libraryfolders.vdf')
    if (!existsSync(vdf)) continue
    try {
      for (const [, raw] of readFileSync(vdf, 'utf8').matchAll(/"path"\s*"([^"]+)"/gi))
        libraries.add(raw.replaceAll('\\\\', '\\'))
    } catch (e) {
      console.warn('无法读取 Steam 库列表', e.message)
    }
  }
  for (const lib of libraries)
    files.add(join(lib, 'steamapps', 'common', 'wallpaper_engine', 'config.json'))
  return files
}

export function importDefaults(folder, meta) {
  if (String(meta.type).toLowerCase() !== 'scene' || !record(meta.general?.properties)) return {}
  for (const file of candidates(folder)) {
    if (!existsSync(file)) continue
    try {
      if (!statSync(file).isFile()) continue
      const config = parse(file)
      const values = currentValues(config, folder, meta)
      if (Object.keys(values).length) return values
      // Also recognize a single-wallpaper Share JSON next to its project.json.
      if (dirname(file) === folder) {
        const local = pick(
          config?.properties ?? config,
          new Set(Object.keys(meta.general.properties)),
        )
        if (Object.keys(local).length) return local
      }
    } catch (e) {
      console.warn('壁纸配置读取失败', file, e.message)
    }
  }
  return {}
}
export function loadProjects(file) {
  const db = existsSync(file) ? parse(file) : { version: 1, projects: [] }
  if (db.version !== 1 || !Array.isArray(db.projects))
    throw Error('壁纸配置版本不兼容，请保留原文件。')
  return db.projects
}
export function writeProjects(file, projects) {
  mkdirSync(dirname(file), { recursive: true, mode: 0o700 })
  const tmp = file + '.' + process.pid + '.tmp'
  writeFileSync(tmp, JSON.stringify({ version: 1, projects }, null, 2), { mode: 0o600 })
  renameSync(tmp, file)
}
export function library(root) {
  const file = join(root, 'wallpapers.json')
  const readProjects = () => loadProjects(file)
  const find = (id, projects = readProjects()) => projects.find((p) => p.id === id)
  const sources = new Map()
  function entry(id, folder, meta) {
    const saved = find(id)?.items.find((i) => i.folder === folder)
    const key = JSON.stringify([id, folder])
    sources.set(key, { id, folder })
    return {
      key,
      settings: saved?.settings,
      imported: saved
        ? undefined
        : importDefaults(folder, meta ?? parse(join(folder, 'project.json'))),
    }
  }
  return {
    ids: () =>
      readProjects()
        .filter((p) => p.current)
        .map((p) => p.id),
    snapshot() {
      const entries = new Map()
      for (const p of readProjects()) {
        const item = p.items.find((i) => i.folder === p.current)
        if (item)
          entries.set(
            p.id,
            JSON.stringify({ key: JSON.stringify([p.id, item.folder]), settings: item.settings }),
          )
      }
      return entries
    },
    current(id) {
      const p = find(id)
      return p?.items.find((i) => i.folder === p.current)
    },
    selected(id, path) {
      if (!path || basename(path).toLowerCase() !== 'project.json')
        throw Error('无法定位所选壁纸文件夹。')
      const folder = realpathSync(dirname(path))
      if (relative(folder, realpathSync(path)).split(sep).length !== 1)
        throw Error('项目清单超出壁纸目录。')
      return entry(id, folder)
    },
    restore(id, chosen) {
      const path = chosen ?? find(id)?.current
      if (!path) return null
      if (!chosen && realpathSync(path) !== path) throw Error('壁纸目录已移动，请重新选择。')
      const { folder, files, paths, meta } = playbackFiles(path)
      return { folder, files, info: { ...entry(id, folder, meta), paths } }
    },
    adopt(draft, key, id, settings) {
      const item = sources.get(key)
      if (!item || item.id !== draft || !draft.startsWith('draft:'))
        throw Error('新项目壁纸草稿已失效。')
      const bound = entry(id, item.folder)
      this.save(id, bound.key, settings)
      sources.delete(key)
      return bound.key
    },
    save(id, key, settings) {
      const current = readProjects()
      const project = find(id, current) || { id, items: [] }
      if (key !== null) {
        const item = sources.get(key)
        if (!item || item.id !== id) throw Error('请重新选择壁纸。')
        project.current = item.folder
        project.items = project.items.filter((i) => i.folder !== item.folder)
        project.items.push({ folder: item.folder, settings })
      } else project.current = null
      const projects = current.filter((p) => p.id !== id).concat(project)
      writeProjects(file, projects)
    },
  }
}
