import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, readFileSync, cpSync, renameSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import {
  change,
  projects,
  findProject,
  resolveProject,
} from '../plugins/project-wallpaper/desktop/projects.mjs'
import { library } from '../plugins/project-wallpaper/desktop/library.mjs'

const rows = {
  'local-projects': {
    a: { id: 'a', name: 'Sakura', rootPaths: ['/source/a'] },
    b: { id: 'b', name: 'Sakura', rootPaths: ['/source/b'] },
  },
  'electron-owner-value:active-workspace-roots:test': ['/source/A'],
  'electron-owner-value:selected-project:test': null,
}
function temp(t) {
  const path = mkdtempSync(resolve('we-test-'))
  t.after(() => rmSync(path, { recursive: true, force: true }))
  return path
}
test('按根目录和项目 ID 识别，重名或多账号冲突时不猜测', () => {
  const mixed = resolveProject({
    ...rows,
    'local-projects': {
      a: rows['local-projects'].a,
      cloud: { id: 'g-p-123', name: 'Sakura', rootPaths: ['/source/cloud'] },
    },
  })
  assert.equal(findProject(mixed, 'Sakura').id, 'a')
  const state = resolveProject(rows)
  assert.equal(findProject(state).id, 'a')
  assert.throws(() => findProject(state, 'Sakura'))
  assert.equal(findProject(state, 'b').id, 'b')
  assert.equal(
    resolveProject({
      ...rows,
      'electron-owner-value:active-workspace-roots:another': ['/source/b'],
    }).active,
    undefined,
  )
  assert.equal(
    resolveProject({ ...rows, 'electron-owner-value:selected-project:test': { type: 'remote' } })
      .active,
    undefined,
  )
})
test('只读跟随桌面客户端的项目切换和离开项目', (t) => {
  const file = join(temp(t), 'state.db')
  const db = new DatabaseSync(file)
  try {
    db.exec('CREATE TABLE settings(scope TEXT,key TEXT PRIMARY KEY,value TEXT)')
    const write = db.prepare("INSERT OR REPLACE INTO settings VALUES ('global',?,?)")
    for (const k in rows) write.run(k, JSON.stringify(rows[k]))
    assert.equal(projects(file).active.id, 'a')
    write.run('electron-owner-value:active-workspace-roots:test', '["/source/b"]')
    assert.equal(projects(file).active.id, 'b')
    write.run('electron-owner-value:active-workspace-roots:test', '[]')
    assert.equal(projects(file).active, undefined)
  } finally {
    db.close()
  }
})
test('已有绑定、播放参数、重启、失效路径和移除', (t) => {
  const root = temp(t)
  const folder = join(root, 'video')
  cpSync('samples/Lake-Video', folder, { recursive: true })
  const db = library(root)
  const selected = db.selected('a', join(folder, 'project.json'))
  db.save('a', selected.key, { view: { alpha: 24, fit: 'contain' }, values: { stars: false } })
  assert.equal(db.restore('a').info.settings.view.alpha, 24)
  change('a', { paused: true }, root)
  assert.equal(db.restore('a').info.settings.values.stars, false)
  assert.equal(db.restore('a').info.settings.view.fit, 'contain')
  assert.equal(db.restore('a').info.settings.view.paused, true)
  assert.equal(db.restore('a').folder, folder)
  change('b', { folder: resolve('samples/Lake-Scene'), alpha: 12 }, root)
  assert.equal(db.restore('b').info.settings.view.alpha, 12)
  db.save('a', selected.key, db.restore('a').info.settings)
  assert.equal(library(root).restore('b').info.settings.view.alpha, 12)
  assert.throws(() => change('a', { alpha: 101 }, root))
  renameSync(folder, folder + '-moved')
  assert.throws(() => db.restore('a'))
  change('a', { remove: true }, root)
  assert.equal(db.restore('a'), null)
  assert.equal(db.restore('b').info.settings.view.alpha, 12)
  assert.ok(readFileSync(join(folder + '-moved', 'lake.mp4')).length)
})

test('侧栏和当前对话优先于滞留的工作区，云项目与未分配的对话不借用原项目', () => {
  const state = {
    ...rows,
    'local-projects': {
      a: rows['local-projects'].a,
      b: { ...rows['local-projects'].b, name: 'Video' },
    },
    'thread-project-assignments': { t: { projectKind: 'local', projectId: 'b' } },
    'desktop-last-route-v1:test': '/local/t',
  }
  assert.equal(resolveProject(state).active.id, 'b')
  assert.equal(resolveProject(state, 'unassigned').active, undefined)
  state['thread-project-assignments'].t2 = { projectKind: 'local', projectId: 'a' }
  assert.equal(resolveProject(state, 't2').active.id, 'a')
  state['thread-project-assignments'].remote = { projectKind: 'remote', projectId: 'a' }
  assert.equal(resolveProject(state, 'remote').active, undefined)
  state['electron-owner-value:thread-workspace-root-hints:test'] = { hinted: '/source/b' }
  assert.equal(resolveProject(state, 'hinted').active.id, 'b')
  state['desktop-last-route-v1:test'] = {
    route: '/local/another',
    row: { sidebarThreadLocationId: 'unified-project:b' },
  }
  assert.equal(resolveProject(state).active.id, 'b')
  state['desktop-last-route-v1:test'] = '/local/unassigned'
  assert.equal(resolveProject(state).active, undefined)
  state['desktop-last-route-v1:test'] = '/cloud/t'
  assert.equal(resolveProject(state).active, undefined)
})

test('其他项目保存视频时，当前场景的渲染状态不变', (t) => {
  const root = temp(t)
  change('a', { folder: resolve('samples/Lake-Scene') }, root)
  const previous = library(root).current('a')
  change('b', { folder: resolve('samples/Lake-Video') }, root)
  assert.deepEqual(library(root).current('a'), previous)
  assert.notDeepEqual(library(root).current('b'), previous)
  change('a', { alpha: 17 }, root)
  assert.notDeepEqual(library(root).current('a'), previous)
})
