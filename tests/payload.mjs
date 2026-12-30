// Run with the actual bundled runtime, inside a clean install or mounted DMG.
import { strict as assert } from 'node:assert'
import { readFileSync, readdirSync, mkdtempSync, rmSync, realpathSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve, join } from 'node:path'
import { pathToFileURL } from 'node:url'

const app = resolve(process.argv[2])
const code = (name) => import(pathToFileURL(join(app, 'desktop', name + '.mjs')))
const version = JSON.parse(readFileSync('package.json', 'utf8')).version
assert.equal(readFileSync(join(app, 'version.txt'), 'utf8').trim(), version)
assert.equal(process.versions.node.split('.')[0], '24')
const names = readdirSync(app)
for (const file of ['.agents', 'mcp.json', 'wallpaper.mjs', 'plugins', 'preview', 'node_modules'])
  assert.ok(!names.includes(file), file)
const { source } = await code('bridge')
assert.ok(source.includes('data-wallpaper-section'))
const { library } = await code('library')
const { projects } = await code('projects')
assert.equal(typeof projects, 'function')
const profile = mkdtempSync(join(tmpdir(), 'Project Wallpaper 测试-'))
try {
  const db = library(profile)
  for (const [id, alpha] of [
    ['Video', 71],
    ['Scene', 25],
  ]) {
    const folder = realpathSync(join(app, 'samples', 'Lake-' + id))
    const media = db.restore(id, folder)
    assert.ok(media.files.length >= 2)
    db.save(id, media.info.key, { view: { alpha } })
  }
  const restored = library(profile)
  assert.equal(restored.restore('Video').info.settings.view.alpha, 71)
  assert.equal(restored.restore('Scene').info.settings.view.alpha, 25)
  console.log('Packaged runtime, project reader, both samples, independent restore OK', version)
} finally {
  rmSync(profile, { recursive: true, force: true })
}
