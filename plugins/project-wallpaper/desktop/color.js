const hexFor = (value) =>
  '#' +
  value
    .split(' ')
    .map((x) =>
      Math.round(x * 255)
        .toString(16)
        .padStart(2, '0'),
    )
    .join('')
    .toUpperCase()
const rgbFor = (hex) =>
  hex
    .slice(1)
    .match(/../g)
    .map((x) => +(parseInt(x, 16) / 255).toFixed(6))
    .join(' ')
let dismissColor = null
function chooseColor(button, make, initial, change) {
  if (dismissColor) {
    const same = dismissColor.button === button
    dismissColor()
    if (same) return
  }
  let hex = initial
  const pop = make(
    'div',
    'rounded-xl border border-subtle bg-surface-elevated-secondary text-default shadow-lg-stronger p-2',
  )
  pop.popover = 'manual'
  pop.dataset.wallpaperPalette = ''
  pop.setAttribute('role', 'group')
  pop.setAttribute('aria-label', button.getAttribute('aria-label'))
  const area = make('div', 'relative'),
    picker = make('div')
  const line = make('label', 'flex items-center gap-2 text-xs text-secondary')
  line.append('HEX')
  const code = make(
    'input',
    'h-8 w-full rounded-lg border border-default bg-transparent px-2 text-sm text-default outline-hidden focus:border-strong',
  )
  code.type = 'text'
  code.autocomplete = 'off'
  code.spellcheck = false
  code.value = hex
  code.setAttribute('aria-label', 'HEX')
  line.append(code)
  area.append(picker)
  pop.append(area, line)
  const events = new AbortController(),
    { signal } = events
  function paint() {
    Palette.mount(picker, hex, (value) => {
      hex = value.toUpperCase()
      code.value = hex
      change(hex)
    })
  }
  function set(value) {
    const v = value.trim().replace(/^#/, '')
    if (!/^[0-9a-f]{6}$/i.test(v)) return
    hex = '#' + v.toUpperCase()
    paint()
    change(hex)
  }
  code.onfocus = () => code.select()
  code.oninput = () => set(code.value)
  code.onblur = () => {
    code.value = hex
  }
  pop.onkeydown = (e) => {
    if (e.key === 'Enter' && e.target === code) {
      e.preventDefault()
      code.value = hex
      close()
      button.focus()
    }
  }
  if (typeof EyeDropper === 'function') {
    const drop = make(
      'button',
      'absolute right-0 bottom-0 flex h-8 cursor-interaction items-center justify-center rounded-lg border border-default hover:bg-primary-ghost-hover focus-visible:ring-2 focus-visible:ring-ring',
    )
    drop.type = 'button'
    drop.style.width = '50px'
    drop.setAttribute('aria-label', '从屏幕取色')
    drop.title = '从屏幕取色'
    drop.innerHTML =
      '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="m14 5 2.5-2.5a3.54 3.54 0 0 1 5 5L18 11M10 5l9 9M12 7l-9 9-.5 5.5L8 21l9-9"/></svg>'
    drop.onclick = async () => {
      try {
        const { sRGBHex } = await new EyeDropper().open({ signal })
        if (!signal.aborted) {
          set(sRGBHex)
          code.value = hex
        }
      } catch (e) {
        if (e.name !== 'AbortError') console.warn('屏幕取色失败', e.message)
      }
    }
    area.append(drop)
  } else pop.dataset.noDropper = ''
  function close() {
    if (signal.aborted) return
    events.abort()
    dismissColor = null
    button.setAttribute('aria-expanded', 'false')
    if (pop.matches(':popover-open')) pop.hidePopover()
    Palette.unmount(picker)
    pop.remove()
  }
  function place() {
    if (!button.isConnected || !button.getClientRects().length) {
      close()
      return
    }
    const a = button.getBoundingClientRect(),
      b = pop.getBoundingClientRect()
    const edge = button.closest('[role=dialog]').getBoundingClientRect().right
    const side = edge + b.width + 16 <= innerWidth
    const x = side ? edge + 8 : Math.max(8, Math.min(a.right - b.width, innerWidth - b.width - 8))
    const y = side
      ? Math.max(8, Math.min(a.top - 10, innerHeight - b.height - 8))
      : a.top >= b.height + 14
        ? a.top - b.height - 6
        : Math.min(a.bottom + 6, innerHeight - b.height - 8)
    pop.style.left = x + 'px'
    pop.style.top = y + 'px'
  }
  button.after(pop)
  pop.showPopover()
  paint()
  button.setAttribute('aria-expanded', 'true')
  dismissColor = close
  close.button = button
  place()
  window.addEventListener('resize', place, { signal })
  document.addEventListener('scroll', place, { signal, capture: true })
  window.addEventListener(
    'keydown',
    (e) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        e.stopImmediatePropagation()
        close()
        button.focus({ preventScroll: true })
      }
    },
    { signal, capture: true },
  )
  for (const type of ['pointerdown', 'focusin'])
    document.addEventListener(
      type,
      (e) => {
        if (!pop.contains(e.target) && !button.contains(e.target)) close()
      },
      { signal, capture: true },
    )
}
const colorStyle = `
[data-wallpaper-palette] {
  position:fixed;inset:auto;margin:0;width:min(248px,calc(100vw - 16px));padding:10px;
  max-height:calc(100dvh - 16px);overflow:auto;box-sizing:border-box;
  background-color:var(--color-background-primary,Canvas);color:var(--color-text-primary,CanvasText);
  box-shadow:0 0 0 1px var(--color-border-subtle,#80808030),0 6px 24px -5px #0003;
  border:0;
}
[data-wallpaper-palette]:popover-open {display:flex;flex-direction:column;gap:10px}
[data-wallpaper-palette] .react-colorful {width:100%;height:auto;gap:10px;touch-action:none}
[data-wallpaper-palette] .react-colorful__saturation {flex:none;aspect-ratio:16/9;border:0;border-radius:var(--radius-lg,8px)}
[data-wallpaper-palette] .react-colorful__hue {flex:none;height:16px;width:calc(100% - 62px);margin-block:8px;border-radius:999px}
[data-wallpaper-palette][data-no-dropper] .react-colorful__hue {width:100%}
[data-wallpaper-palette] .react-colorful__pointer {width:20px;height:20px}
[data-wallpaper-palette] input {min-width:0;flex:1}
`
