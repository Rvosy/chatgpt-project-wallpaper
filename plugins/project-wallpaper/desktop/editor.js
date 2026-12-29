function mountWallpaperSettings({ id, edit, assigned, field, form, group, box, add, changed }) {
  const block = edit.block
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
    changed(reload)
  }
  extra.append(bar)
  body.append(open)
  block.append(header, body, file, note, extra)
  field.append(block)
  refresh()
  open.onclick = () => file.click()
  return { file, apply, note }
}
