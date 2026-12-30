// Opt-in integration test. Never attach to the normal profile or start a network endpoint.
import { create, settings } from './dialog-fixtures.mjs'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { resolve } from 'node:path'
import { once } from 'node:events'
import { setTimeout as delay } from 'node:timers/promises'
import { getConfig } from '../desktop/config.mjs'
import { connectDesktop } from '../desktop/connection.mjs'
import { library } from '../desktop/library.mjs'

const { app } = getConfig()
const root = mkdtempSync(resolve('we-test-desktop-'))
const db = library(root)
for (const [name, alpha] of [
  ['Video', 100],
  ['Scene', 41],
]) {
  const chosen = db.restore(name, resolve('samples/Lake-' + name)).info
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
  for (const [label, markup] of [
    ['settings', settings().replace('同名', 'Video')],
    ['create', create],
  ]) {
    const block = await evaluate(`(async()=>{
      const node = document.createElement('div')
      node.setAttribute('role','dialog')
      node.innerHTML = '<form>'+ ${JSON.stringify(markup)} +'</form>'
      document.querySelector('#wp-test').append(node)
      const frame = ()=>new Promise(done=>requestAnimationFrame(done))
      await frame()
      await frame()
      const id=wallpaperLab.inspect().edit
      const ok=node.querySelectorAll('[data-wallpaper-section]').length===1 && !node.querySelector('#uploads [data-wallpaper-section]')
      node.remove()
      await frame()
      await frame()
      return {id,ok}
    })()`)
    assert.ok(block.ok)
    if (label === 'create') assert.match(block.id, /^draft:/)
    else assert.equal(block.id, 'Video')
    console.log('Verified isolated client form fixture', label)
  }
  await evaluate('document.querySelector("#wp-test").remove();wallpaperLab.destroy()')
} finally {
  await close()
  console.log('Isolated test ended')
}
