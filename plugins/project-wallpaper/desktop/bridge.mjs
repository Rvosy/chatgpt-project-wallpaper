import { existsSync, readFileSync, watch } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'
import { library } from './library.mjs'
import { chooseFolder as nativeFolder } from './picker.mjs'
const read = (name) => readFileSync(new URL(name, import.meta.url), 'utf8')
const samples = ['../samples/', '../../../samples/']
  .map((path) => fileURLToPath(new URL(path, import.meta.url)))
  .find((dir) => existsSync(join(dir, 'Lake-Video/project.json')))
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
  read('dialog.js'),
  read('editor.js'),
  read('scene.js'),
  read('player.js'),
  read('native-layer.js'),
].join('\n;\n')
const binding = 'wallpaperLibraryRequest'
export function desktopPage(url) {
  return /^app:\/\/-\/index\.html(?:[?#]|$)/.test(url)
}
export function bridge(send, root, { settingsFile, client, chooseFolder = nativeFolder } = {}) {
  const db = library(root),
    contexts = new Map()
  const registered = new Set()
  const pickers = new Map()
  const creations = new Map()
  function cancelCreation(sid) {
    creations.get(sid)?.abort()
    creations.delete(sid)
  }
  function cancelPicker(sid) {
    pickers.get(sid)?.abort()
    pickers.delete(sid)
  }
  async function choose(sid, id) {
    if (pickers.has(sid)) return null
    const controller = new AbortController()
    pickers.set(sid, controller)
    try {
      return await chooseFolder({
        client,
        initial: db.current(id)?.folder,
        signal: controller.signal,
      })
    } finally {
      if (pickers.get(sid) === controller) pickers.delete(sid)
    }
  }
  let watcher, previous
  function watchSettings() {
    if (watcher) return
    try {
      previous = db.snapshot()
      watcher = watch(root, { persistent: false }, (event, file) => {
        if (file && file !== 'wallpapers.json') return
        try {
          const next = db.snapshot()
          for (const id of new Set([...previous.keys(), ...next.keys()])) {
            if (previous.get(id) === next.get(id)) continue
            const change = JSON.stringify({
              id,
              item: next.has(id) ? JSON.parse(next.get(id)) : null,
            })
            for (const [sid, contextId] of contexts)
              send(
                'Runtime.evaluate',
                { expression: 'globalThis.wallpaperLab?.applySaved(' + change + ')', contextId },
                sid,
              ).catch((e) => console.warn('同步壁纸', e.message))
          }
          previous = next
        } catch (e) {
          console.warn('读取壁纸更新', e.message)
        }
      })
      watcher.on('error', (e) => console.warn('监听壁纸设置', e.message))
    } catch (e) {
      console.warn('监听壁纸设置', e.message)
    }
  }
  async function load(sid, replace = false) {
    const top = (await send('Page.getFrameTree', {}, sid)).frameTree.frame
    if (!desktopPage(top.url)) return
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
    cancelPicker(sid)
    cancelCreation(sid)
    contexts.set(sid, contextId)
    let aliases = []
    try {
      const { projectAliases } = await import('./projects.mjs')
      aliases = projectAliases(settingsFile)
    } catch (e) {
      console.warn('读取项目关联', e.message)
    }
    const expression = `(()=>{if(!document.body)return false;
   if(!${replace}&&globalThis.wallpaperLab)return true;
   const previous=globalThis.wallpaperLab?.assigned
   globalThis.wallpaperLab?.destroy()
   const initialAliases=${JSON.stringify(aliases)};
   const hasSamples=${!!samples};
   const initialIds=${JSON.stringify(db.ids())};
   ${source}
   return !!globalThis.wallpaperLab
  })()`
    const r = await send('Runtime.evaluate', { expression, contextId, returnByValue: true }, sid)
    if (r.exceptionDetails)
      throw Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text)
    return r.result.value === true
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
    const { op, id, n, key, settings, before, name, selected } = JSON.parse(payload)
    if (!Number.isSafeInteger(n) || typeof id !== 'string' || !id) return
    const evaluate = (expression, returnByValue = true) =>
      send('Runtime.evaluate', { expression, contextId, returnByValue }, sid)
    let value, error, objectId
    try {
      if (op === 'project') {
        const { projects } = await import('./projects.mjs')
        value = projects(settingsFile, id).active?.id ?? null
      } else if (op === 'projectByName') {
        const { localProjects } = await import('./projects.mjs')
        const matches = localProjects(settingsFile).filter(
          (p) => p.name === id || p.chatGptBacking?.projectId === id,
        )
        value = matches.length === 1 ? matches[0].id : null
      } else if (op === 'projectIds') {
        const { localProjects } = await import('./projects.mjs')
        cancelCreation(sid)
        value = localProjects(settingsFile).map((p) => p.id)
      } else if (op === 'create') {
        const { waitForCreatedProject } = await import('./projects.mjs')
        cancelCreation(sid)
        const task = new AbortController()
        creations.set(sid, task)
        try {
          const created = await waitForCreatedProject(
            settingsFile,
            before,
            name,
            selected,
            task.signal,
          )
          if (!task.signal.aborted && created && !db.current(created.id)) {
            value = { id: created.id, key: db.adopt(id, key, created.id, settings) }
          }
        } finally {
          if (creations.get(sid) === task) creations.delete(sid)
        }
      } else if (op === 'save') db.save(id, key, settings)
      else if (['choose', 'restore', 'sampleScene', 'sampleVideo'].includes(op)) {
        const folder =
          op === 'choose'
            ? await choose(sid, id)
            : op === 'restore'
              ? undefined
              : join(samples, op === 'sampleScene' ? 'Lake-Scene' : 'Lake-Video')
        if (contexts.get(sid) !== contextId) return
        const entry = folder === null ? null : db.restore(id, folder)
        if (entry) {
          objectId = (await evaluate('globalThis.wallpaperLab?.requestObject(' + n + ')', false))
            .result.objectId
          if (!objectId) throw Error('文件选择已失效。')
          // The transfer input belongs to the isolated world and is never attached
          // to the document, clicked, or submitted with the project form.
          await send('DOM.setFileInputFiles', { objectId, files: entry.files }, sid)
          value = entry.info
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
  return {
    load,
    event,
    watchSettings,
    close() {
      watcher?.close()
      for (const sid of pickers.keys()) cancelPicker(sid)
      for (const sid of creations.keys()) cancelCreation(sid)
      contexts.clear()
      registered.clear()
    },
    detach(sid) {
      cancelPicker(sid)
      cancelCreation(sid)
      contexts.delete(sid)
      registered.delete(sid)
    },
  }
}
