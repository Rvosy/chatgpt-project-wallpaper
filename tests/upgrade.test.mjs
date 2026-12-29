import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { writeProjects, loadProjects } from '../plugins/project-wallpaper/desktop/library.mjs'

test('升级合并丢失的项目和副本，保留较新的设置和主动移除状态', (t) => {
  const root = mkdtempSync(resolve('we-test-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const old = join(root, 'cache'),
    live = join(root, 'live')
  const source = join(old, 'wallpapers.json'),
    dest = join(live, 'wallpapers.json')
  const item = (folder, alpha) => ({ folder, settings: { view: { alpha } } })
  const video = { id: 'video', current: 'film', items: [item('film', 47)] }
  const older = item('waves', 40)
  const before = [
    { id: 'scene', current: 'waves', items: [older, item('lake', 18)] },
    { id: 'off', current: 'waves', items: [older] },
    video,
  ]
  const current = { id: 'scene', current: 'Lake', items: [item('Lake', 63)] }
  writeProjects(source, before)
  writeProjects(dest, [current, { id: 'off', current: null, items: [] }])
  const original = readFileSync(dest)
  const run = () =>
    execFileSync(process.execPath, ['plugins/project-wallpaper/windows/migrate.mjs', old, live])
  run()
  run()
  assert.deepEqual(loadProjects(source), before)
  assert.deepEqual(loadProjects(dest), [
    { ...current, items: [...current.items, older] },
    { id: 'off', current: null, items: [older] },
    video,
  ])
  const backups = readdirSync(live).filter((name) => name.startsWith('wallpapers.before-import-'))
  assert.equal(backups.length, 1)
  assert.deepEqual(readFileSync(join(live, backups[0])), original)
})
