import { spawnSync } from 'node:child_process'
import { appendFileSync, existsSync, readFileSync } from 'node:fs'
import { basename, dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { getConfig } from './desktop/config.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const { app, root } = getConfig()
function run(executable, args) {
  const result = spawnSync(executable, args, { encoding: 'utf8', windowsHide: true, cwd: here })
  if (result.error) throw result.error
  if (result.status !== 0)
    throw Error(result.stderr.trim() || result.stdout.trim() || '退出码 ' + result.status)
  return result.stdout
}

function installLinks() {
  const clientRoot = dirname(dirname(app))
  const exe = join(here, 'ProjectWallpaper.exe')
  const store = /^OpenAI\.Codex_.*__([a-z0-9]+)$/i.exec(basename(clientRoot))
  const previous = [root]
  if (store)
    previous.push(
      join(
        process.env.LOCALAPPDATA,
        'Packages',
        'OpenAI.Codex_' + store[1],
        'LocalCache/Local/ProjectWallpaper',
      ),
    )
  let legacy = ''
  for (const path of previous) {
    const manifest = join(path, 'app/plugin.json')
    if (!existsSync(manifest) || run(exe, ['--legacy', path]).trim() !== 'legacy') continue
    if (JSON.parse(readFileSync(manifest, 'utf8').trim()).name !== 'project-wallpaper') continue
    if (path !== root) run(process.execPath, [join(here, 'desktop/migrate.mjs'), path, root])
    legacy = path
    break
  }
  log(run(exe, ['--links', join(clientRoot, 'assets'), legacy]).trim())
}

function log(message) {
  console.log(message)
  try {
    appendFileSync(join(root, 'setup.log'), new Date().toISOString() + ' ' + message + '\n')
  } catch (error) {
    console.warn('无法写入安装日志', error.message)
  }
}
try {
  installLinks()
} catch (error) {
  log('创建入口失败 ' + error.message)
  process.exitCode = 1
}
