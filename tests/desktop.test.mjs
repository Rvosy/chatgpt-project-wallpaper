import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, mkdtempSync, rmSync, writeFileSync, cpSync, symlinkSync } from 'node:fs'
import { playbackFiles } from '../desktop/files.mjs'
import { resolve, join } from 'node:path'
import { currentValues, library } from '../desktop/library.mjs'
import { launchOptions } from '../desktop/config.mjs'
import { bridge } from '../desktop/bridge.mjs'
const json = (file) => JSON.parse(readFileSync(file, 'utf8'))
test('从视频、场景包和散装工程中选择正确入口', () => {
  for (const [sample, file] of [
    ['Lake-Scene', 'scene.pkg'],
    ['Lake-Loose', 'scene.json'],
    ['Lake-Video', 'lake.mp4'],
  ])
    assert.ok(playbackFiles(resolve('samples', sample)).paths.includes(sample + '/' + file))
})
test('拒绝越界资源和不支持的类型', (t) => {
  const root = mkdtempSync(resolve('we-test-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  for (const spec of [
    { type: 'video', file: '../samples/Lake-Video/lake.mp4' },
    { type: 'web', file: 'index.html' },
  ]) {
    writeFileSync(join(root, 'project.json'), JSON.stringify(spec))
    assert.throws(() => playbackFiles(root))
  }
})
test('本地播放只传递选中壁纸的文件，拒绝目录跳转', (t) => {
  const root = mkdtempSync(resolve('we-test-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const db = library(root)
  const folder = join(root, '壁纸 & 01')
  cpSync(resolve('samples/Lake-Video'), folder, { recursive: true })
  writeFileSync(join(folder, 'private.txt'), 'private')
  writeFileSync(join(folder, 'other.mp4'), 'ignored')
  assert.deepEqual(db.restore('A', folder).info.paths, [
    '壁纸 & 01/project.json',
    '壁纸 & 01/lake.mp4',
    '壁纸 & 01/preview.jpg',
  ])
  const write = (file, preview) =>
    writeFileSync(join(folder, 'project.json'), JSON.stringify({ type: 'video', file, preview }))
  write('../outside.mp4')
  assert.throws(() => db.restore('A', folder), /超出/)
  symlinkSync(resolve('samples/Lake-Video'), join(folder, 'link'), 'junction')
  write('link/lake.mp4')
  assert.throws(() => db.restore('A', folder), /超出/)
  write('lake.mp4', 'link/preview.jpg')
  assert.throws(() => db.restore('A', folder), /超出/)
  assert.ok(
    db
      .restore('A', resolve('samples/Lake-Loose'))
      .info.paths.includes('Lake-Loose/materials/sky.tex'),
  )
})

test('按工坊编号及活动屏幕导入，保留 false 和 0', () => {
  const folder = 'D:/Steam/steamapps/workshop/content/431960/123'
  const key = folder.replaceAll('/', '\\')
  const config = {
    user: {
      wproperties: {
        [key]: {
          Monitor0: { stars: true },
          Monitor1: { stars: false, brightness: 0, unknown: 12 },
        },
      },
      general: {
        wallpaperconfig: { selectedwallpapers: { Monitor1: { file: key + '\\scene.json' } } },
      },
    },
  }
  assert.deepEqual(
    currentValues(
      config,
      '/steamapps/workshop/content/431960/123',
      json('samples/Lake-Scene/project.json'),
    ),
    { stars: false, brightness: 0 },
  )
})
test('重建配置库后恢复副本，不覆盖另一个项目', (t) => {
  const root = mkdtempSync(resolve('we-test-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const db = library(root),
    path = resolve('samples/Lake-Scene')
  const a = db.restore('A', path).info
  assert.throws(() => db.save('B', a.key, {}))
  db.save('A', a.key, { values: { stars: false } })
  const after = library(root)
  assert.equal(after.restore('A').info.settings.values.stars, false)
  assert.equal(after.restore('B'), null)
})

test('日常启动沿用客户端原有目录，只有测试模式创建单独配置', () => {
  const root = resolve('wallpaper-data')
  const env = { CODEX_HOME: resolve('original'), PATH: 'local' }
  const main = launchOptions(root, false, env)
  assert.deepEqual(main.args, ['--remote-debugging-pipe'])
  assert.deepEqual(main.env, { CODEX_HOME: resolve('original'), PATH: 'local' })
  assert.deepEqual(launchOptions(root, false, {}).env, {})
  const testRun = launchOptions(root, true, {
    ...env,
    CODEX_THREAD_ID: 'current',
    OPENAI_API_KEY: 'test-only',
  })
  assert.equal(testRun.env.CODEX_THREAD_ID, undefined)
  assert.equal(testRun.env.OPENAI_API_KEY, undefined)
  assert.equal(testRun.env.CODEX_HOME, join(root, 'codex'))
  assert.equal(testRun.env.CODEX_ELECTRON_USER_DATA_PATH, join(root, 'profile'))
  assert.ok(testRun.args.includes('--user-data-dir=' + join(root, 'profile')))
  assert.equal(env.CODEX_HOME, resolve('original'))
})

test('只有桌面页面确认加载组件后才报告就绪', async (t) => {
  const root = mkdtempSync(resolve('we-test-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  let url = 'https://example.com/'
  let loaded = false
  const { load } = bridge(async (method) => {
    if (method === 'Page.getFrameTree') return { frameTree: { frame: { id: 'page', url } } }
    if (method === 'Page.createIsolatedWorld') return { executionContextId: 12 }
    if (method === 'Runtime.evaluate') return { result: { value: loaded } }
  }, root)
  assert.ok(!(await load('page')))
  url = 'app://-/index.html.backup'
  assert.ok(!(await load('page')))
  url = 'app://-/index.html?window=main'
  assert.equal(await load('page'), false)
  loaded = true
  assert.equal(await load('page'), true)
})
