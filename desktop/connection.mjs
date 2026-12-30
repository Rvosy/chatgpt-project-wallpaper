import { spawn } from 'node:child_process'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { launchOptions } from './config.mjs'
import { bridge, desktopPage } from './bridge.mjs'

// The only transport is the pair of pipes inherited by this child. No listener
// is opened and no existing browser or ChatGPT session is searched for.
export function connectDesktop({
  app,
  root,
  isolated = false,
  env = process.env,
  onReady,
  onError = console.error,
  onTarget,
}) {
  const options = launchOptions(root, isolated, env)
  mkdirSync(root, { recursive: true, mode: 0o700 })
  if (isolated) {
    for (const dir of [options.env.CODEX_HOME, options.env.CODEX_ELECTRON_USER_DATA_PATH])
      mkdirSync(dir, { recursive: true, mode: 0o700 })
  }
  const child = spawn(app, options.args, {
    env: options.env,
    cwd: root,
    stdio: ['ignore', 'ignore', 'ignore', 'pipe', 'pipe'],
  })
  const pending = new Map(),
    sessions = new Map(),
    targets = new Set()
  let serial = 0,
    msg = '',
    closed = false
  function send(method, params = {}, sessionId) {
    if (closed) return Promise.reject(Error('客户端连接已关闭'))
    const id = ++serial
    return new Promise((resolve, reject) => {
      pending.set(id, { resolve, reject, method })
      child.stdio[3].write(JSON.stringify({ id, method, params, sessionId }) + '\0', (e) => {
        if (!e) return
        pending.delete(id)
        reject(e)
      })
    })
  }
  const renderer = bridge(send, root, {
    client: child.pid,
    settingsFile:
      options.env.CODEX_HOME && join(options.env.CODEX_HOME, '.codex-global-state.sqlite'),
  })
  renderer.watchSettings()
  function disconnect(error) {
    if (closed) return
    closed = true
    for (const req of pending.values()) req.reject(error)
    pending.clear()
    renderer.close()
  }
  const problem = (e) => {
    if (!closed) onError(e)
  }
  async function mount(sid) {
    const state = sessions.get(sid)
    if (!state) return
    if (state.loading) {
      state.reload = true
      return
    }
    state.loading = true
    try {
      if ((await renderer.load(sid)) && !state.ready && sessions.has(sid)) {
        state.ready = true
        onReady?.(sid)
      }
    } finally {
      state.loading = false
      if (state.reload) {
        state.reload = false
        void mount(sid).catch(problem)
      }
    }
  }
  async function attach(t) {
    if (t.type !== 'page' || targets.has(t.targetId)) return
    onTarget?.(t.url)
    if (!desktopPage(t.url)) return
    targets.add(t.targetId)
    try {
      const { sessionId: sid } = await send('Target.attachToTarget', {
        targetId: t.targetId,
        flatten: true,
      })
      sessions.set(sid, { targetId: t.targetId })
      await send('Page.enable', {}, sid)
      await mount(sid)
    } catch (e) {
      targets.delete(t.targetId)
      throw e
    }
  }
  function receive(r) {
    const req = pending.get(r.id)
    if (req) {
      pending.delete(r.id)
      if (r.error) req.reject(Error(req.method + ' ' + r.error.message))
      else req.resolve(r.result)
    } else if (r.method === 'Runtime.bindingCalled') renderer.event(r).catch(problem)
    else if (r.method === 'Target.targetCreated' || r.method === 'Target.targetInfoChanged')
      attach(r.params.targetInfo).catch(problem)
    else if (r.method === 'Page.domContentEventFired') mount(r.sessionId).catch(problem)
    else if (r.method === 'Target.detachedFromTarget') {
      const sid = r.params.sessionId
      targets.delete(sessions.get(sid)?.targetId)
      sessions.delete(sid)
      renderer.detach(sid)
    }
  }
  child.once('error', (e) => {
    problem(e)
    disconnect(e)
  })
  child.once('exit', () => disconnect(Error('ChatGPT 已退出。')))
  for (const stream of [child.stdio[3], child.stdio[4]]) stream?.on('error', problem)
  if (child.stdio[4]) {
    child.stdio[4]
      .setEncoding('utf8')
      .on('data', (chunk) => {
        const frames = (msg + chunk).split('\0')
        msg = frames.pop()
        for (const frame of frames) {
          if (!frame) continue
          try {
            receive(JSON.parse(frame))
          } catch (e) {
            problem(e)
          }
        }
      })
      .once('end', () => disconnect(Error('私有管道已关闭。')))
    send('Target.setDiscoverTargets', { discover: true }).catch(problem)
  }
  return { child, send }
}
