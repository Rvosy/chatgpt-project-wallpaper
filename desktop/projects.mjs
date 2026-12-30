import { DatabaseSync } from 'node:sqlite'
import { join, normalize } from 'node:path'
import { existsSync, unwatchFile, watchFile } from 'node:fs'
import { homedir } from 'node:os'

export const settingsFile = join(
  process.env.CODEX_HOME || join(homedir(), '.codex'),
  '.codex-global-state.sqlite',
)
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
  // An empty profile may create its settings file only after the first project.
  if (!existsSync(file)) return []
  const db = new DatabaseSync(file, { readOnly: true })
  try {
    if (!db.prepare("SELECT 1 FROM sqlite_schema WHERE name='settings'").get()) return []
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
    const paths = [file, file + '-wal']
    let pending
    const finish = (project, error) => {
      clearImmediate(pending)
      for (const path of paths) unwatchFile(path, check)
      signal.removeEventListener('abort', cancel)
      if (error) reject(error)
      else resolve(project)
    }
    const cancel = () => finish()
    function check() {
      try {
        const list = localProjects(file)
        if (!list.some((p) => !existing.has(p.id))) return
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
    if (signal.aborted) return resolve()
    signal.addEventListener('abort', cancel, { once: true })
    // macOS can coalesce the first directory events before fs.watch is ready.
    // Observe the database and its WAL directly, including initially absent files.
    for (const path of paths) watchFile(path, { persistent: false, interval: 200 }, check)
    pending = setImmediate(check)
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
