import { bridge } from './bridge.mjs'
import { spawn } from 'node:child_process'
import { join } from 'node:path'
import { mkdirSync, readlinkSync } from 'node:fs'
import { getConfig } from './config.mjs'
const { app, root } = getConfig()
const profile = join(root, 'profile'),
  home = join(root, 'codex')
for (const dir of [home, profile]) mkdirSync(dir, { recursive: true, mode: 0o700 })
try {
  const lock = readlinkSync(join(profile, 'SingletonLock'))
  const pid = Number(lock.split('-').at(-1))
  if (pid > 0) {
    process.kill(pid, 0)
    console.log('壁纸窗口已在运行。')
    process.exit(0)
  }
} catch (e) {
  if (!['ENOENT', 'ESRCH'].includes(e.code)) throw e
}
const env = Object.fromEntries(
  [
    'HOME',
    'SHELL',
    'USER',
    'LOGNAME',
    'LANG',
    'TMPDIR',
    'PATH',
    '__CF_USER_TEXT_ENCODING',
    'SystemRoot',
    'USERPROFILE',
    'LOCALAPPDATA',
    'APPDATA',
    'ProgramFiles',
    'ProgramFiles(x86)',
    'ProgramData',
    'TEMP',
    'TMP',
    'ComSpec',
    'WINDIR',
  ]
    .filter((k) => process.env[k])
    .map((k) => [k, process.env[k]]),
)
const { load, event } = bridge(send, root)
const proc = spawn(app, ['--user-data-dir=' + profile, '--remote-debugging-pipe'], {
  env: { ...env, CODEX_ELECTRON_USER_DATA_PATH: profile, CODEX_HOME: home },
  cwd: root,
  stdio: ['ignore', 'ignore', 'ignore', 'pipe', 'pipe'],
})
const pending = new Map(),
  sessions = new Set()
let n = 0,
  msg = ''
proc.once('exit', (code) => {
  console.log('壁纸窗口已退出。')
  process.exit(code ?? 0)
})
proc.on('error', (e) => {
  console.error('ChatGPT 启动失败', e.message)
  process.exitCode = 1
})
function send(method, params = {}, sessionId) {
  const id = ++n
  return new Promise((ok, fail) => {
    pending.set(id, (r) => (r.error ? fail(Error(r.error.message)) : ok(r.result)))
    proc.stdio[3].write(JSON.stringify({ id, method, params, sessionId }) + '\0')
  })
}
async function attach(t) {
  if (t.type !== 'page' || !t.url.startsWith('app://-/index.html') || sessions.has(t.targetId))
    return
  sessions.add(t.targetId)
  const { sessionId: sid } = await send('Target.attachToTarget', {
    targetId: t.targetId,
    flatten: true,
  })
  await send('Page.enable', {}, sid)
  await load(sid)
  console.log('已连接 ChatGPT 桌面窗口。')
}
const problem = (e) => console.error('壁纸组件加载失败', e.message)
for (const stream of [proc.stdio[3], proc.stdio[4]]) stream?.on('error', problem)
if (!proc.stdio[4]) throw Error('ChatGPT 调试管道不可用。')
proc.stdio[4].setEncoding('utf8').on('data', (s) => {
  const parts = (msg + s).split('\0')
  msg = parts.pop()
  for (const part of parts) {
    const r = JSON.parse(part)
    if (pending.has(r.id)) {
      pending.get(r.id)(r)
      pending.delete(r.id)
    } else if (r.method === 'Runtime.bindingCalled') event(r).catch(problem)
    else if (['Target.targetCreated', 'Target.targetInfoChanged'].includes(r.method))
      attach(r.params.targetInfo).catch(problem)
    else if (r.method === 'Page.domContentEventFired') load(r.sessionId).catch(problem)
  }
})
send('Target.setDiscoverTargets', { discover: true }).catch(problem)
console.log('正在启动独立窗口。请从左侧项目菜单打开「本地项目设置」。')
