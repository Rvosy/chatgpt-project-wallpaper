import { readFileSync } from 'node:fs'
import { library } from './library.mjs'
const read = (name) => readFileSync(new URL(name, import.meta.url), 'utf8')
const vendor = (name) => read('../vendor/' + name)
const modules = ['preact', 'hooks', 'compat'].map((name) => vendor(name + '.umd.js')).join('\n;\n')
// Run the unmodified browser distributions in the isolated world, without
// changing React or exposing renderer globals to the desktop application.
export const source = [
  vendor('webwallgl.global.min.js'),
  '(function(){' +
    modules +
    '\n;this.react=this.preactCompat;\n' +
    vendor('react-colorful.umd.js') +
    '\n}).call(globalThis)',
  read('palette.js'),
  read('detect.js'),
  read('color.js'),
  read('properties.js'),
  read('native-layer.js'),
].join('\n;\n')
const binding = 'wallpaperLibraryRequest'
export function bridge(send, root) {
  const db = library(root),
    contexts = new Map()
  const registered = new Set()
  async function load(sid, replace = false) {
    const top = (await send('Page.getFrameTree', {}, sid)).frameTree.frame
    if (!top.url.startsWith('app://-/index.html')) return
    const worldName = 'ProjectWallpaper'
    if (!registered.has(sid)) {
      registered.add(sid)
      await send('Runtime.enable', {}, sid)
      await send('Runtime.addBinding', { name: binding, executionContextName: worldName }, sid)
    }
    const { executionContextId: contextId } = await send(
      'Page.createIsolatedWorld',
      { frameId: top.id, worldName },
      sid,
    )
    contexts.set(sid, contextId)
    const expression = `(()=>{if(!document.body||(!${replace}&&globalThis.wallpaperLab))return;
   const previous=globalThis.wallpaperLab?.assigned
   globalThis.wallpaperLab?.destroy()
   const initialIds=${JSON.stringify(db.ids())};
   ${source}
  })()`
    const r = await send('Runtime.evaluate', { expression, contextId, returnByValue: true }, sid)
    if (r.exceptionDetails)
      throw Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text)
  }
  async function event(r) {
    const sid = r.sessionId
    if (
      r.method !== 'Runtime.bindingCalled' ||
      r.params.name !== binding ||
      contexts.get(sid) !== r.params.executionContextId
    )
      return
    const { payload, executionContextId: contextId } = r.params
    const { op, id, n, key, settings } = JSON.parse(payload)
    if (!Number.isSafeInteger(n) || typeof id !== 'string' || !id) return
    const evaluate = (expression, returnByValue = true) =>
      send('Runtime.evaluate', { expression, contextId, returnByValue }, sid)
    let value, error, objectId
    try {
      if (op === 'save') db.save(id, key, settings)
      else if (op === 'selected' || op === 'restore') {
        objectId = (await evaluate('globalThis.wallpaperLab?.requestObject(' + n + ')', false))
          .result.objectId
        if (!objectId) throw Error('文件选择已失效。')
        if (op === 'selected') {
          const { path } = await send('DOM.getFileInfo', { objectId }, sid)
          value = db.selected(id, path)
        } else {
          const entry = db.restore(id)
          if (entry) {
            await send('DOM.setFileInputFiles', { objectId, files: entry.files }, sid)
            value = entry.info
          }
        }
      }
    } catch (e) {
      error = e.message
      console.error('壁纸配置', e.message)
    } finally {
      if (objectId)
        await send('Runtime.releaseObject', { objectId }, sid).catch((e) => console.warn(e.message))
    }
    if (contexts.get(sid) === contextId)
      await evaluate(
        'globalThis.wallpaperLab?.response(' + n + ',' + JSON.stringify({ value, error }) + ')',
      )
  }
  return { load, event }
}
