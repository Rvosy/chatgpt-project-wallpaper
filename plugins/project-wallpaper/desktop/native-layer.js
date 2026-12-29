const shadePolicy = document.createElement('style')
shadePolicy.dataset.projectWallpaperOverlay = ''
shadePolicy.textContent = `
${colorStyle}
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
  active = null,
  oldStyle = null
const defaults = { alpha: 47, dim: 0, blur: 0, fit: 'cover', paused: false }
function stop() {
  const a = active
  active = null
  if (a) {
    a.scene?.destroy()
    if (a.video) {
      a.video.pause()
      a.video.removeAttribute('src')
      a.video.load()
    }
    if (a.url) URL.revokeObjectURL(a.url)
  }
  root.replaceChildren()
}
function sync() {
  const state = assigned.get(key),
    s = state || defaults,
    a = active
  status()
  if (!a) return
  a.surface.style.opacity = s.alpha / 100
  a.mask.style.opacity = s.dim / 100
  a.surface.style.filter = 'blur(' + s.blur + 'px)'
  if (a.scene && s.values) {
    const delta = Object.fromEntries(
      Object.entries(s.values).filter(([name, value]) => a.applied?.[name] !== value),
    )
    if (Object.keys(delta).length) {
      a.scene.setProperties(delta)
      a.applied = { ...s.values }
    }
  }
  if (a.fit !== s.fit) {
    a.scene?.setFit(s.fit)
    a.fit = s.fit
  }
  if (a.media) a.media.style.objectFit = s.fit === 'stretch' ? 'fill' : s.fit
  const freeze = !main?.offsetWidth || s.paused || !s.alpha || s.dim === 100 || document.hidden
  if (a.scene && a.scene.paused !== freeze) {
    if (freeze) a.scene.pause()
    else a.scene.resume()
  }
  if (a.video) {
    if (freeze) a.video.pause()
    else if (a.video.paused)
      a.video.play().catch((e) => {
        if (e.name !== 'AbortError') failed(a, e)
      })
  }
}
function failed(a, e) {
  if (a !== active || a.failed) return
  a.failed = true
  const state = assigned.get(key)
  stop()
  const reason = (e.message || String(e)).split('（实例已附在')[0]
  if (state.source.preview) {
    const b = createLayer()
    b.url = URL.createObjectURL(state.source.preview)
    b.media = new Image()
    b.media.style.cssText = 'width:100%;height:100%;display:block'
    b.surface.append(b.media)
    b.media.onerror = () => {
      if (b === active) {
        stop()
        state.error = '预览图不可用。' + reason
        sync()
      }
    }
    b.media.src = b.url
    state.error = '仅显示预览图。' + reason
  } else state.error = '加载失败，' + reason
  sync()
}
function createLayer() {
  const surface = document.createElement('div'),
    mask = document.createElement('div')
  surface.style.cssText = 'position:absolute;inset:0;overflow:hidden'
  mask.style.cssText = 'position:absolute;inset:0;background:#071123'
  root.append(surface, mask)
  return (active = { surface, mask })
}
async function show() {
  stop()
  const state = assigned.get(key)
  if (!state) {
    sync()
    restoreProject(key)
    return
  }
  const s = state.source,
    a = createLayer()
  state.error = ''
  state.status = '正在加载…'
  sync()
  try {
    if (s.type === 'video') {
      const v = document.createElement('video')
      a.video = a.media = v
      v.style.cssText = 'width:100%;height:100%;display:block'
      v.muted = v.loop = v.playsInline = true
      v.onerror = () => failed(a, v.error || Error('视频解码失败'))
      v.onloadeddata = () => {
        if (a === active) {
          state.status = s.info + ' · 静音循环'
          sync()
        }
      }
      a.surface.append(v)
      v.src = a.url = URL.createObjectURL(s.file)
    } else {
      if (!s.source) throw Error('未找到场景入口')
      const fit = state.fit,
        properties = { ...state.values }
      const scene = await WebWallGL.mount(a.surface, {
        source: s.source,
        fit,
        properties,
        scriptTrust: 'off',
        fps: 30,
        renderDpr: 1,
        volume: 0,
        onError(e) {
          if (a.scene) failed(a, e)
        },
      })
      if (active !== a) {
        scene.destroy()
        return
      }
      a.scene = scene
      a.fit = fit
      a.applied = properties
      state.status = s.info
    }
    sync()
  } catch (e) {
    e.instance?.destroy()
    failed(a, e)
  }
}
let editing = null,
  target = null
function status() {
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
  const { id, old, block, submitted, dirty, form, onSubmit } = editing
  form.style.overflowY = editing.scrollBefore
  form.style.maxHeight = editing.maxBefore
  delete form.dataset.hasWallpaper
  editing = null
  form.removeEventListener('submit', onSubmit, true)
  block.remove()
  if (!dirty) return
  if (submitted) {
    persist(id)
  } else {
    if (old) assigned.set(id, old)
    else assigned.delete(id)
    if (id === key) show()
  }
}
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
  if (!row) return
  const id = row.getAttribute('data-app-action-sidebar-project-id')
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
  const make = (tag, cls, text) => {
    const n = document.createElement(tag)
    n.className = cls || ''
    if (text) n.textContent = text
    return n
  }
  const header = make('div', group.firstElementChild.className)
  header.append(make('span', group.querySelector('span')?.className, '项目壁纸'))
  const body = make('div', box.className)
  body.style.maxHeight = 'none'
  const file = make('input')
  file.type = 'file'
  file.multiple = true
  file.webkitdirectory = true
  file.hidden = true
  const open = make('button', add.className)
  open.type = 'button'
  const icon = add.querySelector('svg')?.cloneNode(true)
  if (icon) open.append(icon)
  const label = make('span', 'min-w-0 truncate text-sm text-default')
  const change = make('span', 'text-sm text-tertiary', '更换')
  change.style.marginInlineStart = 'auto'
  open.append(label, change)
  const note = (edit.note = make('div', 'text-xs text-danger empty:hidden'))
  note.style.cssText = 'overflow-wrap:anywhere;max-height:3.2em;overflow:auto'
  const extra = make('div', 'flex flex-col gap-3')
  const secondary = [...form.querySelectorAll('button[type=button]')].find((b) =>
    ['取消', 'Cancel'].includes(b.innerText.trim()),
  )
  function action(text, fn) {
    const b = make(
      'button',
      secondary?.className || 'text-sm text-default cursor-interaction',
      text,
    )
    b.type = 'button'
    b.onclick = fn
    return b
  }
  const bar = make('div', 'flex w-full items-center gap-2')
  const pause = action('暂停', () => {
    const s = assigned.get(id)
    s.paused = !s.paused
    apply()
  })
  const reset = action('重置参数', () => {
    const s = assigned.get(id)
    Object.assign(s, defaults)
    s.values = { ...s.initial }
    apply()
  })
  const clear = action('移除壁纸', () => {
    assigned.delete(id)
    apply(true)
  })
  clear.style.marginInlineStart = 'auto'
  bar.append(pause, reset, clear)
  const controls = {}
  const lines = make('div', 'flex flex-col gap-2')
  for (const [k, text, max] of [
    ['alpha', '不透明度', 100],
    ['dim', '暗化', 100],
    ['blur', '模糊', 24],
  ]) {
    const line = make('label', 'flex items-center justify-between gap-2 text-sm text-default')
    line.style.minHeight = '31px'
    const name = make('span', 'shrink-0', text)
    name.style.minWidth = '65px'
    const ctl = make(
      'input',
      'h-0.5 w-40 cursor-interaction appearance-none rounded-full [&::-webkit-slider-runnable-track]:h-0.5 [&::-webkit-slider-runnable-track]:rounded-full [&::-webkit-slider-thumb]:mt-[-9px] [&::-webkit-slider-thumb]:size-5 [&::-webkit-slider-thumb]:cursor-interaction [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:border [&::-webkit-slider-thumb]:border-strong [&::-webkit-slider-thumb]:bg-white [&::-webkit-slider-thumb]:shadow-sm-stronger',
    )
    ctl.setAttribute('aria-label', text)
    ctl.dataset.wpControl = k
    const v = make('span', 'text-sm text-secondary')
    v.style.cssText = 'font-variant-numeric:tabular-nums;text-align:right;min-width:48px'
    ctl.type = 'range'
    ctl.min = 0
    ctl.max = max
    ctl.style.flex = '1'
    ctl.style.minWidth = '0'
    line.append(name, ctl, v)
    lines.append(line)
    controls[k] = { ctl, v }
    ctl.oninput = () => {
      assigned.get(id)[k] = +ctl.value
      apply()
    }
  }
  const fitRow = make('div', 'flex items-center justify-between gap-2 text-sm text-default')
  const choices = make('div', 'flex items-center gap-1 rounded-lg bg-secondary p-1')
  choices.setAttribute('role', 'group')
  choices.setAttribute('aria-label', '画面适配')
  choices.style.cssText =
    'background:var(--color-background-secondary, color-mix(in srgb,currentColor 6%,transparent));padding:3px'
  for (const [value, text] of [
    ['cover', '等比铺满'],
    ['contain', '完整显示'],
    ['stretch', '拉伸'],
  ]) {
    const btn = make(
      'button',
      'cursor-interaction rounded-md text-sm px-3 py-1 hover:text-default focus-visible:ring-2 focus-visible:ring-ring',
      text,
    )
    btn.type = 'button'
    btn.dataset.fit = value
    btn.onclick = () => {
      assigned.get(id).fit = value
      apply()
    }
    choices.append(btn)
  }
  fitRow.append(make('span', 'text-sm text-default', '画面适配'), choices)
  const properties = sceneControls({
    make,
    box,
    add,
    slider: controls.alpha.ctl,
    choices,
    read: () => assigned.get(id),
    apply,
  })
  extra.append(lines, fitRow, properties.wrapper)
  function refresh() {
    const state = assigned.get(id)
    label.textContent = state?.source?.name || '选择壁纸文件夹'
    change.style.display = state ? '' : 'none'
    extra.style.display = state ? '' : 'none'
    note.textContent = errors.get(id) || state?.error || ''
    properties.refresh(state)
    pause.textContent = state?.paused ? '继续播放' : '暂停'
    if (!state) return
    for (const [k, { ctl, v }] of Object.entries(controls)) {
      ctl.value = state[k]
      v.textContent = state[k] + (k === 'blur' ? ' px' : '%')
      paintSlider(ctl)
    }
    for (const b of choices.children) markOption(b, b.dataset.fit === state.fit)
  }
  edit.refresh = refresh
  function apply(reload = false) {
    edit.dirty = true
    edit.submitted = false
    refresh()
    if (id === key) {
      if (reload) show()
      else sync()
    }
  }
  extra.append(bar)
  body.append(open)
  block.append(header, body, file, note, extra)
  field.append(block)
  refresh()
  restoreProject(id)
  open.onclick = () => file.click()
  file.onchange = async () => {
    const files = Array.from(file.files)
    file.value = ''
    if (!files.length) return
    try {
      const source = await detect(files)
      if (editing !== edit) return
      const info = await request('selected', id, source.meta)
      if (editing !== edit) return
      restoring.delete(id)
      errors.delete(id)
      assigned.set(id, prepare(source, info))
      apply(true)
    } catch (e) {
      note.textContent = e.message
    }
  }
}
for (const type of ['pointerdown', 'click', 'contextmenu', 'focusin'])
  document.addEventListener(type, track, true)

function find() {
  const m = Array.from(document.querySelectorAll('main[data-app-shell-main-surface]')).find(
    (node) => node.querySelector('[contenteditable=true]'),
  )
  if (!m) return {}
  const current = [...document.querySelectorAll(rows + '[aria-current=page]')]
  if (current.length === 1)
    return { m, id: current[0].getAttribute('data-app-action-sidebar-project-id') }
  const thread = document.querySelector('[data-app-action-sidebar-thread-active=true]')
  const list = thread?.closest('[data-app-action-sidebar-project-list-id]')
  return { m, id: list?.getAttribute('data-app-action-sidebar-project-list-id') }
}
const sizeObserver = new ResizeObserver(() => {
  if (active) sync()
})
function unmount() {
  sizeObserver.disconnect()
  stop()
  shell.remove()
  if (main && oldStyle !== null) main.style.isolation = oldStyle
  main = key = oldStyle = null
}
function route() {
  inject()
  const { m, id } = find()
  if (!m || !id) {
    if (main) unmount()
    return
  }
  if (m === main && id === key && shell.isConnected) return
  unmount()
  main = m
  key = id
  oldStyle = m.style.isolation
  m.style.isolation = 'isolate'
  m.prepend(shell)
  sizeObserver.observe(m)
  show()
}
let scheduled = false,
  disposed = false
const observer = new MutationObserver((records) => {
  if (
    !editing &&
    records.some((r) =>
      [...r.addedNodes].some(
        (n) =>
          n.nodeType === 1 &&
          (n.matches('[role=dialog],fieldset') || n.querySelector('[role=dialog] fieldset')),
      ),
    )
  )
    inject()
  if (!scheduled) {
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
    'data-app-action-sidebar-project-id',
    'data-app-action-sidebar-thread-active',
    'contenteditable',
  ],
})
document.addEventListener('visibilitychange', sync)
route()
globalThis.wallpaperLab = {
  requestObject: (n) => requests.get(n)?.object,
  response,
  destroy() {
    disposed = true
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
    return {
      key,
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
      fields: assigned.get(key)?.fields?.length,
      applied: active?.scene?.getProperties(),
    }
  },
}
