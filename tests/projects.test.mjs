import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, readFileSync, cpSync, renameSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import {
  projects,
  resolveProject,
  localProjects,
  waitForCreatedProject,
} from '../desktop/projects.mjs'
import { library } from '../desktop/library.mjs'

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
  assert.deepEqual(
    mixed.list.map((p) => p.id),
    ['a'],
  )
  const state = resolveProject(rows)
  assert.equal(state.active.id, 'a')
  assert.equal(state.list.length, 2)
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
  const selected = db.restore('a', folder).info
  db.save('a', selected.key, { view: { alpha: 24, fit: 'contain' }, values: { stars: false } })
  assert.equal(db.restore('a').info.settings.view.alpha, 24)
  const restored = db.restore('a').info.settings
  db.save('a', selected.key, { ...restored, view: { ...restored.view, paused: true } })
  assert.equal(db.restore('a').info.settings.values.stars, false)
  assert.equal(db.restore('a').info.settings.view.fit, 'contain')
  assert.equal(db.restore('a').info.settings.view.paused, true)
  assert.equal(db.restore('a').folder, folder)
  db.save('b', db.restore('b', resolve('samples/Lake-Scene')).info.key, { view: { alpha: 12 } })
  assert.equal(db.restore('b').info.settings.view.alpha, 12)
  db.save('a', selected.key, db.restore('a').info.settings)
  assert.equal(library(root).restore('b').info.settings.view.alpha, 12)
  renameSync(folder, folder + '-moved')
  assert.throws(() => db.restore('a'))
  db.save('a', null)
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
  const db = library(root)
  const a = db.restore('a', resolve('samples/Lake-Scene')).info
  db.save('a', a.key, { view: { alpha: 70 } })
  const previous = db.current('a')
  db.save('b', db.restore('b', resolve('samples/Lake-Video')).info.key, { view: { alpha: 25 } })
  assert.deepEqual(db.current('a'), previous)
  assert.notDeepEqual(db.current('b'), previous)
  db.save('a', a.key, { view: { alpha: 17 } })
  assert.notDeepEqual(db.current('a'), previous)
})
test('首个项目在弹窗关闭之后新建数据库仍能完成绑定', async (t) => {
  const file = join(temp(t), 'first.sqlite')
  const before = localProjects(file)
  assert.deepEqual(before, [])
  const controller = new AbortController()
  t.after(() => controller.abort())
  const connected = waitForCreatedProject(file, before, '初次使用', null, controller.signal)
  const db = new DatabaseSync(file)
  try {
    assert.deepEqual(localProjects(file), [])
    db.exec('CREATE TABLE settings(scope TEXT,key TEXT PRIMARY KEY,value TEXT)')
    db.prepare("INSERT INTO settings VALUES ('global','local-projects',?)").run(
      JSON.stringify({ new: { id: 'new', name: '初次使用', rootPaths: [] } }),
    )
    const deadline = setTimeout(() => controller.abort(), 5000)
    try {
      assert.equal((await connected)?.id, 'new')
    } finally {
      clearTimeout(deadline)
    }
  } finally {
    db.close()
  }
})
test('创建窗口关闭后只写 WAL 也能识别新项目，取消监听不会遗留绑定', async (t) => {
  const file = join(temp(t), 'state.sqlite')
  const db = new DatabaseSync(file)
  const task = new AbortController()
  const timeout = setTimeout(() => task.abort(), 5000)
  try {
    db.exec(
      'PRAGMA journal_mode=WAL; CREATE TABLE settings(scope TEXT,key TEXT PRIMARY KEY,value TEXT)',
    )
    const write = db.prepare("INSERT OR REPLACE INTO settings VALUES('global','local-projects',?)")
    write.run(JSON.stringify({ a: rows['local-projects'].a }))
    const pending = waitForCreatedProject(file, ['a'], 'Sakura', 'b', task.signal)
    await new Promise((done) => setTimeout(done, 40))
    write.run(JSON.stringify(rows['local-projects']))
    assert.equal((await pending)?.id, 'b')
    const stopped = waitForCreatedProject(file, ['a', 'b'], 'never', null, task.signal)
    task.abort()
    assert.equal(await stopped, undefined)
  } finally {
    clearTimeout(timeout)
    task.abort()
    db.close()
  }
})
