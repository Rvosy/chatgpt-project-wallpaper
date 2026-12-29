// Opt-in integration test. Never attach to the normal profile or start a network endpoint.
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { resolve, join } from 'node:path'
import { tmpdir } from 'node:os'
import { once } from 'node:events'
import { setTimeout as delay } from 'node:timers/promises'
import { getConfig } from '../plugins/project-wallpaper/desktop/config.mjs'
import { connectDesktop } from '../plugins/project-wallpaper/desktop/connection.mjs'
import { library } from '../plugins/project-wallpaper/desktop/library.mjs'

const { app } = getConfig()
const root = mkdtempSync(join(tmpdir(), 'ProjectWallpaper-test-'))
const db = library(root)
for (const [name, alpha] of [
  ['Video', 100],
  ['Scene', 41],
]) {
  const chosen = db.selected(name, resolve('samples/Lake-' + name + '/project.json'))
  db.save(name, chosen.key, { view: { alpha } })
}
const { promise: ready, resolve: mounted, reject: fail } = Promise.withResolvers()
let stopping = false,
  readyTimer
const { child, send } = connectDesktop({
  app,
  root,
  isolated: true,
  onReady: mounted,
  onTarget(url) {
    const parsed = URL.parse(url)
    if (parsed)
      console.log('Test window', parsed.protocol, parsed.protocol === 'app:' ? parsed.pathname : '')
  },
  onError(e) {
    if (!stopping) {
      console.warn('Test connection:', e.message)
      fail(e)
    }
  },
})
console.log('Isolated test PID', child.pid)
const exited = once(child, 'exit').catch(() => [])
child.once('exit', (code) => {
  if (!stopping) fail(Error('Test exited before mounting: ' + code))
})
const close = async () => {
  stopping = true
  clearTimeout(readyTimer)
  if (child.pid && child.exitCode === null && child.signalCode === null) {
    void send('Browser.close').catch(() => {})
    const timer = setTimeout(() => {
      if (child.exitCode === null) child.kill()
    }, 5000)
    await exited
    clearTimeout(timer)
  }
  try {
    rmSync(root, { recursive: true, force: true, maxRetries: 12 })
  } catch (e) {
    console.warn('Test cleanup', e.message)
  }
}
try {
  readyTimer = setTimeout(() => fail(Error('No response from the isolated test page')), 30000)
  const sid = await ready
  clearTimeout(readyTimer)
  const {
    frameTree: { frame },
  } = await send('Page.getFrameTree', {}, sid)
  const { executionContextId: contextId } = await send(
    'Page.createIsolatedWorld',
    { frameId: frame.id, worldName: 'ProjectWallpaper' },
    sid,
  )
  const evaluate = async (expression) => {
    const { result, exceptionDetails } = await send(
      'Runtime.evaluate',
      { expression, contextId, returnByValue: true, awaitPromise: true },
      sid,
    )
    if (exceptionDetails)
      throw Error(exceptionDetails.exception?.description || exceptionDetails.text)
    return result.value
  }
  console.log('Isolated world ready', await evaluate('!!globalThis.wallpaperLab'))
  await evaluate(`(()=>{
    const fixture=document.createElement('section')
    fixture.id='wp-test'
    fixture.style.cssText='position:fixed;top:0;left:0;pointer-events:none;opacity:0'
    fixture.innerHTML='<div data-app-action-sidebar-project-id="Video" aria-current="page" data-app-action-sidebar-project-label="Video"></div><main data-app-shell-main-surface style="width:440px;height:280px"><div contenteditable="true">Test</div></main>'
    document.body.prepend(fixture)
  })()`)
  for (const [name, type, alpha] of [
    ['Video', 'video', '1'],
    ['Scene', 'scene', '0.41'],
    ['Video', 'video', '1'],
  ]) {
    await evaluate(
      `document.querySelector('#wp-test > div').setAttribute('data-app-action-sidebar-project-id', '${name}')`,
    )
    const start = Date.now()
    for (;;) {
      const s = await evaluate('wallpaperLab.inspect()')
      if (s.error || Date.now() - start > 12000)
        throw Error(JSON.stringify({ type: s.type, error: s.error, status: s.status, key: s.key }))
      if (
        s.type === type &&
        s.key === name &&
        (s.videoTime > 0 ||
          (s.canvas?.[2] === 440 && s.canvas[0] >= 440 && s.quality?.antiAliasing === 'fxaa'))
      ) {
        assert.equal(s.alpha, alpha)
        console.log('Verified', name, s.alpha, s.canvas || s.videoTime)
        break
      }
      await delay(80)
    }
  }
  await evaluate('document.querySelector("#wp-test").remove();wallpaperLab.destroy()')
} finally {
  await close()
  console.log('Isolated test ended')
}
