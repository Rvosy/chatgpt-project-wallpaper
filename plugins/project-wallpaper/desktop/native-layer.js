const shadePolicy = document.createElement('style')
shadePolicy.dataset.projectWallpaperOverlay = ''
shadePolicy.textContent = `
${colorStyle}
[data-wallpaper-active] :is([data-message-author-role], .markdown, [contenteditable=true]) {
  --wp-edge:var(--color-background-primary,Canvas);
  text-shadow:0 0 2px var(--wp-edge), 0 1px 2px var(--wp-edge), 0 -1px 2px var(--wp-edge);
}
.codex-dialog-overlay:has(+ [role="dialog"] [data-wallpaper-section]){
  background:transparent !important;
  backdrop-filter:none !important;
}
[role="dialog"]:has([data-wallpaper-section]) {
  box-shadow:0 0 0 .5px var(--color-border-subtle, #80808038), 0 8px 32px -5px rgba(0,0,0,.16), 0 2px 8px -2px rgba(0,0,0,.07);
}
`
document.head.append(shadePolicy)
const rows = '[data-app-action-sidebar-project-id]',
  assigned = previous || new Map()
const shell = document.createElement('div'),
  root = shell.attachShadow({ mode: 'closed' })
shell.style.cssText =
  'position:absolute;inset:0;z-index:-1;pointer-events:none;overflow:hidden;border-radius:inherit'
let main = null,
  key = null,
  oldStyle = null
const player = createWallpaperPlayer({
  root,
  read: () => assigned.get(key),
  visible: () => main?.offsetWidth && main.offsetHeight,
  status,
  restore: () => restoreProject(key),
})
const { stop, sync, show } = player
let editing = null,
  target = null
function status() {
  main?.toggleAttribute('data-wallpaper-active', !!player.active && !!assigned.get(key)?.alpha)
  if (editing && editing.id === key && editing.note)
    editing.note.textContent = errors.get(key) || assigned.get(key)?.error || ''
}
function track(e) {
  const row = e.target.closest?.(rows)
  if (row) target = row.getAttribute('data-app-action-sidebar-project-id')
  const menu = e.target.closest?.('[role=menu]')
  if (menu) {
    const owner = document.getElementById(menu.getAttribute('aria-labelledby'))?.closest(rows)
    if (owner) target = owner.getAttribute('data-app-action-sidebar-project-id')
  }
}
function endEdit() {
  if (!editing) return
  dismissColor?.()
  const { id, old, block, submitted, dirty, form, onSubmit, pending } = editing
  form.style.overflowY = editing.scrollBefore
  form.style.maxHeight = editing.maxBefore
  delete form.dataset.hasWallpaper
  editing = null
  form.removeEventListener('submit', onSubmit, true)
  block.remove()
  if (!dirty) return
  const editSource = assigned.get(id)?.source
  if (submitted) {
    persist(id)
  } else {
    if (pending) {
      applySaved(pending)
      return
    }
    if (old) assigned.set(id, old)
    else assigned.delete(id)
    if (id === key) {
      if (old && player.active && old.source === editSource) sync()
      else show()
    }
  }
}
function applySaved(change) {
  const { id, item } = change
  if (editing?.id === id && editing.dirty) {
    editing.pending = change
    return
  }
  restoring.delete(id)
  errors.delete(id)
  const state = assigned.get(id)
  if (item) savedIds.add(id)
  else savedIds.delete(id)
  const same = !!item && item.key === state?.handle
  if (same) assigned.set(id, prepare(state.source, item))
  else assigned.delete(id)
  if (editing?.id === id) {
    editing.old = copyState(assigned.get(id))
    editing.refresh()
    if (!same && item) restoreProject(id)
  }
  if (key === id) {
    if (same && player.active) sync()
    else show()
  }
}
const dialogProjects = new WeakMap()
function inject() {
  if (editing && !editing.block.isConnected) endEdit()
  if (editing) return
  const field = document.querySelector('[role=dialog] form fieldset')
  if (
    !field ||
    !field.querySelector('h2') ||
    !field.parentElement.querySelector('button[type=submit]')
  )
    return
  const box = field.querySelector('div[class*="divide-border"]')
  const add = box?.querySelector('button.w-full')
  const title = field.querySelector('h2').textContent.trim()
  if (!add || !['编辑项目', 'Edit project', 'Edit Project', '編輯專案'].includes(title)) return
  const name = field.querySelector('input')?.value
  const matches = [...document.querySelectorAll(rows)].filter(
    (r) => r.getAttribute('data-app-action-sidebar-project-label') === name,
  )
  const row =
    matches.length === 1
      ? matches[0]
      : matches.find((r) => r.getAttribute('data-app-action-sidebar-project-id') === target)
  if (!matches.length && name && !dialogProjects.has(field)) {
    dialogProjects.set(field, null)
    request('projectByName', name)
      .then((id) => {
        if (!disposed && field.isConnected && id) {
          dialogProjects.set(field, id)
          inject()
        }
      })
      .catch((e) => console.warn('无法读取本地项目', e.message))
  }
  const id = row?.getAttribute('data-app-action-sidebar-project-id') || dialogProjects.get(field)
  if (!id) return
  const group = box.parentElement,
    block = group.cloneNode(false)
  block.removeAttribute('id')
  block.setAttribute('data-wallpaper-section', '')
  const form = field.closest('form'),
    old = assigned.get(id)
  form.dataset.hasWallpaper = ''
  const scrollBefore = form.style.overflowY,
    maxBefore = form.style.maxHeight
  form.style.maxHeight = 'calc(100dvh / var(--codex-window-zoom, 1) - 2.5rem)'
  form.style.overflowY = 'auto'
  const onSubmit = () => {
    if (editing) editing.submitted = true
  }
  const edit = (editing = {
    id,
    old: copyState(old),
    block,
    form,
    onSubmit,
    dirty: false,
    submitted: false,
    scrollBefore,
    maxBefore,
  })
  form.addEventListener('submit', onSubmit, true)
  const { open, apply, note } = mountWallpaperSettings({
    id,
    edit,
    assigned,
    field,
    form,
    group,
    box,
    add,
    changed(reload) {
      if (id !== key) return
      if (reload) show()
      else sync()
    },
  })
  restoreProject(id)
  open.onclick = async (event) => {
    if (!event.isTrusted) return
    open.disabled = true
    try {
      const state = await readWallpaper(
        'choose',
        id,
        () => editing === edit && edit.block.isConnected,
      )
      if (!state) return
      restoring.delete(id)
      errors.delete(id)
      assigned.set(id, state)
      apply(true)
    } catch (e) {
      if (editing === edit) note.textContent = e.message
    } finally {
      open.disabled = false
    }
  }
}
for (const type of ['pointerdown', 'click', 'contextmenu', 'focusin'])
  document.addEventListener(type, track, true)

function find() {
  // During history navigation the outgoing page stays in the DOM for a few frames.
  const pane = [...document.querySelectorAll('main[data-app-shell-main-surface]')].find(
    (n) =>
      !n.closest('[data-app-shell-active-page="false"]') &&
      n.querySelector('[contenteditable=true]'),
  )
  if (!pane) return {}
  const m = pane.querySelector('[data-app-shell-main-pane]') || pane
  const threads = [...document.querySelectorAll('[data-app-action-sidebar-thread-active=true]')]
  for (const thread of threads) {
    const id =
      thread
        .closest('[data-app-action-sidebar-project-list-id]')
        ?.getAttribute('data-app-action-sidebar-project-list-id') ||
      thread.closest(rows)?.getAttribute('data-app-action-sidebar-project-id')
    if (id) return { m, id }
  }
  const composer = m
    .querySelector('[data-above-composer-conversation-id]')
    ?.getAttribute('data-above-composer-conversation-id')
  if (threads.length || composer) {
    const thread = threads[0]
    if ((thread?.getAttribute('data-app-action-sidebar-thread-kind') || 'local') !== 'local')
      return { m }
    const raw =
      thread?.getAttribute('data-sidebar-archive-thread-id') ||
      thread?.getAttribute('data-app-action-sidebar-thread-id') ||
      composer
    return { m, threadId: raw?.match(/[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i)?.[0] }
  }
  const current = [...document.querySelectorAll(rows + '[aria-current=page]')]
  if (current.length === 1)
    return { m, id: current[0].getAttribute('data-app-action-sidebar-project-id') }
  return { m }
}
let wasVisible
const sizeObserver = new ResizeObserver(([entry]) => {
  const visible = entry.contentRect.width > 0 && entry.contentRect.height > 0
  if (player.active && visible !== wasVisible) sync()
  wasVisible = visible
})
function unmount(reuse = false) {
  sizeObserver.disconnect()
  wasVisible = undefined
  if (!reuse) stop()
  shell.remove()
  main?.removeAttribute('data-wallpaper-active')
  if (main && oldStyle) {
    main.style.isolation = oldStyle.isolation
    if (oldStyle.position !== undefined) main.style.position = oldStyle.position
  }
  main = key = oldStyle = null
}
let pendingDetach, lookup
function route(confirm = false) {
  cancelAnimationFrame(pendingDetach)
  inject()
  const { m, id: directId, threadId } = find()
  if (!threadId) lookup = null
  else if (lookup?.threadId !== threadId) {
    const current = (lookup = { threadId })
    request('project', threadId)
      .then((id) => {
        if (disposed || lookup !== current) return
        current.id = id
        route()
      })
      .catch((e) => {
        console.warn('无法识别当前项目', e.message)
        if (!disposed && lookup === current) route(true)
      })
    return
  }
  const id = directId || lookup?.id
  if (!m || !id) {
    if (main && !confirm && main.isConnected) {
      pendingDetach = requestAnimationFrame(() => {
        if (!disposed) route(true)
      })
    } else if (main) unmount()
    return
  }
  if (m === main && id === key && shell.isConnected) return
  const reuse = key === id && !!player.active
  unmount(reuse)
  main = m
  key = id
  oldStyle = { isolation: m.style.isolation }
  if (getComputedStyle(m).position === 'static') {
    oldStyle.position = m.style.position
    m.style.position = 'relative'
  }
  m.style.isolation = 'isolate'
  m.prepend(shell)
  sizeObserver.observe(m)
  if (reuse) sync()
  else show()
}
let scheduled = false,
  disposed = false
const routeNodes = [
  'main[data-app-shell-main-surface]',
  '[data-app-shell-main-pane]',
  '[contenteditable=true]',
  rows,
  '[data-app-action-sidebar-thread-active=true]',
  '[data-above-composer-conversation-id]',
  '[role=dialog]',
  'fieldset',
].join(',')
function affectsRoute(record) {
  if (record.type === 'attributes') return true
  // Ignore normal token streaming, caret and message updates.
  for (const nodes of [record.addedNodes, record.removedNodes])
    for (const node of nodes)
      if (
        node === shell ||
        (node.nodeType === 1 && (node.matches(routeNodes) || node.querySelector(routeNodes)))
      )
        return true
  return false
}
const observer = new MutationObserver((records) => {
  if (
    !scheduled &&
    ((editing && !editing.block.isConnected) ||
      (main && !main.isConnected) ||
      records.some(affectsRoute))
  ) {
    scheduled = true
    requestAnimationFrame(() => {
      scheduled = false
      if (!disposed) route()
    })
  }
})
observer.observe(document.body, {
  subtree: true,
  childList: true,
  attributes: true,
  attributeFilter: [
    'aria-current',
    'data-app-shell-active-page',
    'data-app-action-sidebar-thread-id',
    'data-sidebar-archive-thread-id',
    'data-above-composer-conversation-id',
    'data-app-action-sidebar-thread-kind',
    'data-app-action-sidebar-project-id',
    'data-app-action-sidebar-thread-active',
    'data-app-action-sidebar-project-list-id',
    'contenteditable',
  ],
})
document.addEventListener('visibilitychange', sync)
route()
globalThis.wallpaperLab = {
  requestObject: (n) => requests.get(n)?.object,
  response,
  applySaved,
  destroy() {
    disposed = true
    cancelAnimationFrame(pendingDetach)
    observer.disconnect()
    shadePolicy.remove()
    document.removeEventListener('visibilitychange', sync)
    for (const t of ['pointerdown', 'click', 'contextmenu', 'focusin'])
      document.removeEventListener(t, track, true)
    endEdit()
    unmount()
  },
  assigned,
  inspect() {
    const { active } = player
    const canvas = active?.surface.querySelector('canvas')
    const rect = canvas?.getBoundingClientRect()
    return {
      key,
      canvas: canvas && [
        canvas.width,
        canvas.height,
        Math.round(rect.width),
        Math.round(rect.height),
      ],
      saved: savedIds.has(key),
      restoring: restoring.has(key),
      error: errors.get(key) || assigned.get(key)?.error,
      layer: shell.isConnected,
      type: active?.scene ? 'scene' : active?.video ? 'video' : null,
      alpha: active?.surface.style.opacity,
      edit: editing?.id,
      status: assigned.get(key)?.status,
      videoTime: active?.video?.currentTime,
      scenePaused: active?.scene?.paused,
      quality: active?.scene?.getQuality(),
      fields: assigned.get(key)?.fields?.length,
      applied: active?.scene?.getProperties(),
    }
  },
}
