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
  if (row) target = rowId(row)
  else if (
    e.type === 'pointerdown' &&
    !e.target.closest?.('[role=dialog],[role=menu],[role=menuitem]')
  )
    target = null
  if (
    editing?.submitted &&
    (e.type === 'pointerdown' || e.type === 'click') &&
    !e.target.closest?.('button[type=submit]')
  )
    editing.submitted = false
  const menu = e.target.closest?.('[role=menu]')
  if (menu) {
    const owner = document.getElementById(menu.getAttribute('aria-labelledby'))?.closest(rows)
    if (owner) target = owner.getAttribute('data-app-action-sidebar-project-id')
  }
}
function endEdit() {
  if (!editing) return
  dismissColor?.()
  const edit = editing
  const { id, old, block, submitted, dirty, form, onSubmit, pending } = edit
  edit.preview?.stop()
  document.removeEventListener('keydown', edit.onKey, true)
  form.style.overflowY = editing.scrollBefore
  form.style.maxHeight = editing.maxBefore
  delete form.dataset.hasWallpaper
  editing = null
  form.removeEventListener('submit', onSubmit, true)
  block.remove()
  if (edit.creating) {
    const state = assigned.get(id)
    assigned.delete(id)
    if (submitted && state)
      finishCreation(edit, state).catch((e) => console.error('保存新项目壁纸失败', e.message))
    return
  }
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
function inject() {
  if (editing && !editing.dialog.isConnected) endEdit()
  if (editing) {
    const edit = editing
    const layout = projectDialog(edit.dialog)
    if (!layout || layout.form !== edit.form || !!layout.creating !== !!edit.creating) {
      if (!edit.submitted) {
        edit.block.remove()
        edit.preview?.sync()
      }
      return
    }
    if (edit.dialog.querySelector('[role=alert]') && !layout.submit.disabled) edit.submitted = false
    const reconnect = !edit.block.isConnected
    placeSettings(edit.block, layout)
    edit.updateSave()
    if (reconnect) edit.preview?.sync()
    return
  }
  const layout = [...document.querySelectorAll('[role=dialog]')].map(projectDialog).find(Boolean)
  if (!layout) return
  const { dialog, form, creating, scroll } = layout
  const id = projectForDialog(layout, target)
  if (!id) return
  target = null
  const block = document.createElement('section')
  block.className = 'flex flex-col gap-2'
  if (creating) block.style.marginBlock = '16px 4px'
  block.setAttribute('data-wallpaper-section', '')
  form.dataset.hasWallpaper = ''
  const edit = (editing = {
    id,
    dialog,
    form,
    block,
    creating,
    old: copyState(assigned.get(id)),
    dirty: false,
    submitted: false,
    scrollBefore: form.style.overflowY,
    maxBefore: form.style.maxHeight,
    onSubmit(event) {
      const layout = projectDialog(dialog)
      if (
        !layout ||
        layout.submit.disabled ||
        (event.submitter && event.submitter !== layout.submit)
      )
        return
      if (creating) edit.name = layout.name.value.trim()
      edit.submitted = true
    },
    onKey(event) {
      if (event.key === 'Escape') edit.submitted = false
    },
  })
  if (!scroll) {
    form.style.maxHeight = 'calc(100dvh / var(--codex-window-zoom, 1) - 2.5rem)'
    form.style.overflowY = 'auto'
  }
  if (creating) {
    const visible = [...document.querySelectorAll(rows)].map(rowId).map(toLocal).filter(Boolean)
    edit.before = request('projectIds', id)
      .then((ids) => [...new Set([...visible, ...ids])])
      .catch((e) => {
        console.warn('无法读取本地项目', e.message)
        return null
      })
  }
  form.addEventListener('submit', edit.onSubmit, true)
  document.addEventListener('keydown', edit.onKey, true)
  const { open, apply, note, samples } = mountWallpaperSettings({
    id,
    edit,
    assigned,
    layout,
    changed(reload) {
      if (id !== key) return
      if (reload) show()
      else sync()
    },
  })
  if (!creating) restoreProject(id)
  async function choose(event, op) {
    if (!event.isTrusted || open.disabled) return
    open.disabled = true
    try {
      const state = await readWallpaper(op, id, () => editing === edit && edit.block.isConnected)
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
  open.onclick = (e) => choose(e, 'choose')
  for (const button of samples.children) button.onclick = (e) => choose(e, button.dataset.sample)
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
  const id = toLocal(directId) || lookup?.id
  if (!m || !id) {
    if (main && !confirm && main.isConnected) {
      pendingDetach = requestAnimationFrame(() => {
        if (!disposed) route(true)
      })
    } else if (main) {
      unmount()
      editing?.updatePreview()
    }
    return
  }
  if (m === main && id === key && shell.isConnected) return
  const reuse = key === id && !!player.active
  unmount(reuse)
  main = m
  key = id
  editing?.updatePreview()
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
  if (record.target.closest?.('[data-wallpaper-section]')) return false
  if (record.target.closest?.('[role=dialog]')) return true
  if (record.type === 'attributes')
    return (
      record.attributeName !== 'data-value' &&
      record.attributeName !== 'disabled' &&
      record.attributeName !== 'aria-disabled' &&
      record.attributeName !== 'aria-checked' &&
      record.attributeName !== 'aria-selected' &&
      record.attributeName !== 'aria-pressed'
    )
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
    ((editing && !editing.dialog.isConnected) ||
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
    'disabled',
    'aria-disabled',
    'aria-selected',
    'aria-checked',
    'aria-pressed',
    'data-project-type',
    'data-value',
    'data-local-project-id',
    'data-project-id',
    'data-app-action-sidebar-project-label',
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
function pageVisibility() {
  sync()
  editing?.preview?.sync()
}
document.addEventListener('visibilitychange', pageVisibility)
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
    document.removeEventListener('visibilitychange', pageVisibility)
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
      inlineVideoTime: editing?.preview?.active?.video?.currentTime,
      status: assigned.get(key)?.status,
      videoTime: active?.video?.currentTime,
      scenePaused: active?.scene?.paused,
      quality: active?.scene?.getQuality(),
      fields: assigned.get(key)?.fields?.length,
      applied: active?.scene?.getProperties(),
    }
  },
}
