import { DatabaseSync } from 'node:sqlite'
import { join, normalize, isAbsolute, basename, dirname } from 'node:path'
import { inspect } from './inspect.mjs'
import { readFileSync, watch } from 'node:fs'
import { homedir } from 'node:os'
import { wallpaperRoot } from './config.mjs'
import { library } from './library.mjs'

export const settingsFile = join(
  process.env.CODEX_HOME || join(homedir(), '.codex'),
  '.codex-global-state.sqlite',
)
export const dataRoot = wallpaperRoot()
const fold = (p) =>
  normalize(p)
    .replace(/[\\/]$/, '')
    .toLowerCase()
const only = (rows) => (rows.length === 1 ? rows[0] : undefined)

function localList(rows) {
  return Object.values(rows['local-projects'] || {}).filter(
    (p) => p?.id && !p.id.startsWith('g-p-') && p.name && Array.isArray(p.rootPaths),
  )
}

// Dialogs only need identities. Avoid reading the thread history on each update.
export function localProjects(file = settingsFile) {
  const db = new DatabaseSync(file, { readOnly: true })
  try {
    const row = db
      .prepare("SELECT value FROM settings WHERE scope='global' AND key='local-projects'")
      .get()
    return localList({ 'local-projects': row ? JSON.parse(row.value) : {} })
  } finally {
    db.close()
  }
}

export function projectAliases(file) {
  const ids = new Map()
  for (const p of localProjects(file)) {
    const linked = p.chatGptBacking?.projectId
    if (linked) ids.set(linked, ids.has(linked) ? null : p.id)
  }
  return [...ids].filter(([, id]) => id)
}

export function findCreatedProject(list, before, name, selected) {
  const existing = new Set(before)
  const added = list.filter((p) => !existing.has(p.id))
  const current = added.find(
    (p) => p.id === selected || (selected && p.chatGptBacking?.projectId === selected),
  )
  if (!name) return current
  const matches = added.filter((p) => p.name.trim() === name)
  return matches.includes(current) ? current : only(matches)
}

// A successful create can dismiss the form before the host commits to SQLite.
// Watch only this transaction, stopping on the first new local ID or next dialog.
export function waitForCreatedProject(file = settingsFile, before, name, selected, signal) {
  return new Promise((resolve, reject) => {
    const existing = new Set(before)
    let watcher
    const finish = (project, error) => {
      watcher?.close()
      signal.removeEventListener('abort', cancel)
      if (error) reject(error)
      else resolve(project)
    }
    const cancel = () => finish()
    function check() {
      try {
        const list = localProjects(file)
        if (!list.some((p) => !existing.has(p.id)) && watcher) return
        const created = findCreatedProject(list, before, name, selected)
        if (!created && !name) {
          const active = projects(file).active
          if (active && !existing.has(active.id)) return finish(active)
        }
        finish(created)
      } catch (e) {
        finish(null, e)
      }
    }
    signal.addEventListener('abort', cancel, { once: true })
    try {
      const db = basename(file)
      watcher = watch(dirname(file), { persistent: false }, (_, path) => {
        if (!path || path === db || path === db + '-wal') check()
      })
      watcher.on('error', (e) => finish(null, e))
    } catch (e) {
      console.warn('监听新项目', e.message)
    }
    check()
  })
}

export function resolveProject(rows, visibleThread) {
  const list = localList(rows)
  const byId = (id) => list.find((p) => p.id === id)
  // Activity view and pinned chats don't necessarily have a parent project row.
  // Resolve the visible conversation before consulting the last persisted route.
  function forThread(thread, owner) {
    const assignment = rows['thread-project-assignments']?.[thread]
    if (assignment)
      return assignment.projectKind === 'local' ? byId(assignment.projectId) : undefined
    const prefix = 'electron-owner-value:thread-workspace-root-hints:'
    const hints = new Set(
      Object.entries(rows)
        .filter(([k]) => (owner ? k === prefix + owner : k.startsWith(prefix)))
        .map(([, values]) => values?.[thread])
        .filter(Boolean)
        .map(fold),
    )
    return only(list.filter((p) => p.rootPaths.some((path) => hints.has(fold(path)))))
  }
  if (visibleThread) return { list, active: forThread(visibleThread) }
  const routes = Object.entries(rows).filter(([key]) => key.startsWith('desktop-last-route-v1:'))
  const routed = new Set()
  for (const [key, location] of routes) {
    const route = typeof location === 'string' ? location : location?.route
    if (!route) continue
    const row = location?.row?.sidebarThreadLocationId
    const thread = /^\/local\/([^/?#]+)/.exec(route)?.[1]
    if (row?.startsWith('unified-project:')) {
      routed.add(byId(row.slice('unified-project:'.length)))
    } else if (thread) {
      const owner = key.slice('desktop-last-route-v1:'.length)
      routed.add(forThread(thread, owner))
    } else if (/^\/(?:remote|cloud|c)\//.test(route)) routed.add(undefined)
  }
  if (routed.size) return { list, active: only([...routed]) }
  const choices = new Set()
  for (const [key, selected] of Object.entries(rows)) {
    if (!key.startsWith('electron-owner-value:active-workspace-roots:')) continue
    const current = rows[key.replace('active-workspace-roots:', 'selected-project:')]
    if (current && current.type !== 'local') continue
    const paths = new Set((selected || []).map(fold))
    const matches = list.filter((p) => p.rootPaths.some((root) => paths.has(fold(root))))
    const active = current?.projectId ? list.find((p) => p.id === current.projectId) : only(matches)
    if (active) choices.add(active)
  }
  return { list, active: only([...choices]) }
}

export function projects(file = settingsFile, visibleThread) {
  const db = new DatabaseSync(file, { readOnly: true })
  try {
    const rows = db
      .prepare(
        `SELECT scope,key,value FROM settings WHERE
          (scope='global' AND (key IN ('local-projects','thread-project-assignments')
            OR key LIKE 'electron-owner-value:active-workspace-roots:%'
            OR key LIKE 'electron-owner-value:thread-workspace-root-hints:%'
            OR key LIKE 'electron-owner-value:selected-project:%'))
          OR (key='desktop-last-route-v1' AND scope LIKE 'electron-owner-atoms:%')`,
      )
      .all()
    const values = Object.fromEntries(
      rows.map(({ scope, key, value }) => [
        key === 'desktop-last-route-v1'
          ? key + ':' + scope.slice('electron-owner-atoms:'.length)
          : key,
        JSON.parse(value),
      ]),
    )
    return resolveProject(values, visibleThread)
  } finally {
    db.close()
  }
}

export function findProject({ list, active }, name) {
  const p = name ? only(list.filter((p) => p.id === name || p.name === name)) : active
  if (!p) throw Error('无法唯一确定本地项目，请指定项目名称或 ID。')
  return p
}

export function change(id, options, root = dataRoot) {
  const db = library(root)
  if (options.remove) {
    db.save(id, null, null)
    return
  }
  if (options.folder && !isAbsolute(options.folder)) throw Error('请使用壁纸文件夹的完整路径。')
  const item = options.folder
    ? db.selected(id, join(options.folder, 'project.json'))
    : db.restore(id)?.info
  if (!item) throw Error('请先为项目选择壁纸。')
  const settings = item.settings ?? { initial: item.imported }
  const view = { ...settings.view }
  if (options.alpha != null) {
    if (!Number.isInteger(options.alpha) || options.alpha < 0 || options.alpha > 100)
      throw Error('不透明度范围为 0 到 100。')
    view.alpha = options.alpha
  }
  if (options.paused != null) view.paused = Boolean(options.paused)
  if (options.fit != null) view.fit = options.fit
  db.save(id, item.key, { ...settings, view })
}

export function connected(root = dataRoot) {
  try {
    const { client, host } = JSON.parse(readFileSync(join(root, 'desktop-session.json'), 'utf8'))
    if (![client, host].every((n) => Number.isSafeInteger(n) && n > 0)) return false
    process.kill(client, 0)
    process.kill(host, 0)
    return true
  } catch {
    return false
  }
}
export async function configure({ project, ...options }) {
  const p = findProject(projects(), project)
  if (!Object.keys(options).length) {
    const saved = library(dataRoot).current(p.id)
    const binding = saved
      ? ' · 已绑定壁纸，不透明度 ' + (saved.settings?.view?.alpha ?? 47) + '%'
      : ' · 未绑定壁纸'
    return (
      p.name +
      binding +
      (connected()
        ? ' · 桌面背景已连接。'
        : process.platform === 'win32'
          ? ' · 桌面背景未连接。请从托盘完全退出，再双击桌面天蓝色的 ChatGPT。'
          : ' · 桌面背景未连接。请完全退出 ChatGPT 后从壁纸入口打开。')
    )
  }
  if (options.folder) await inspect(options.folder)
  change(p.id, options)
  return options.remove ? '已移除 ' + p.name + ' 的壁纸。' : '已保存 ' + p.name + ' 的壁纸设置。'
}
