const defaults = { alpha: 47, dim: 0, blur: 0, fit: 'cover', paused: false }
const requests = new Map(),
  restoring = new Map(),
  errors = new Map()
const savedIds = new Set(typeof initialIds === 'undefined' ? [] : initialIds)
let serial = 0
function request(op, id, object, data = {}) {
  if (typeof globalThis.wallpaperLibraryRequest !== 'function') return Promise.resolve(null)
  const n = ++serial
  return new Promise((resolve, reject) => {
    requests.set(n, { resolve, reject, object })
    globalThis.wallpaperLibraryRequest(JSON.stringify({ n, id, op, ...data }))
  })
}
function response(n, { error, value }) {
  const r = requests.get(n)
  if (!r) return
  requests.delete(n)
  if (error) r.reject(Error(error))
  else r.resolve(value)
}
function schema(meta) {
  const keys = meta?.general?.properties || {},
    loc = meta?.general?.localization || {}
  const labels = (s, fallback) => {
    if (typeof s !== 'string' || !s.trim()) return fallback
    const local = ['zh-chs', 'zh-cn', 'zh-cht', 'zh-tw', 'en-us', 'en']
      .map((k) => loc[k]?.[s])
      .find((v) => typeof v === 'string' && v)
    return (
      (local || (/^ui_/i.test(s) ? fallback : s))
        .replace(/<[^>]*>|\[\/?(?:b|i|color|size|url)(?:=[^\]]*)?\]/gi, '')
        .trim() || fallback
    )
  }
  const result = []
  for (const [k, d] of Object.entries(keys)) {
    if (!d || ['__proto__', 'constructor', 'prototype'].includes(k)) continue
    const type = String(d.type).toLowerCase()
    if (!['bool', 'color', 'slider', 'combo', 'textinput'].includes(type)) continue
    const field = { k, type, label: labels(d.text, k), order: Number(d.order) || 0 }
    if (type === 'slider') {
      field.min = Number(d.min ?? 0)
      field.max = Number(d.max ?? 100)
      if (!Number.isFinite(field.min) || !Number.isFinite(field.max) || field.min >= field.max)
        continue
      const fractional =
        d.fraction ||
        d.precision > 0 ||
        [field.min, field.max, Number(d.value)].some(
          (n) => Number.isFinite(n) && !Number.isInteger(n),
        )
      field.step =
        Number(d.step) > 0 ? Number(d.step) : fractional ? 10 ** -Number(d.precision || 2) : 1
      if (!Number.isFinite(field.step) || !field.step) field.step = 1
    }
    if (type === 'combo') {
      const opts = Object.values(d.options || {}).filter(
        (o) => o && ['number', 'string', 'boolean'].includes(typeof o.value),
      )
      if (!opts.length) continue
      field.options = opts.map((o) => ({ value: o.value, label: labels(o.label, String(o.value)) }))
    }
    field.value =
      coerce(field, d.value) ??
      {
        bool: false,
        slider: field.min,
        color: '1 1 1',
        combo: field.options?.[0].value,
        textinput: '',
      }[type]
    result.push(field)
  }
  return result.sort((a, b) => a.order - b.order)
}
function coerce(f, v) {
  if (v === undefined || v === null) return
  if (f.type === 'slider') {
    const n = Number(v)
    if (Number.isFinite(n)) return Math.max(f.min, Math.min(f.max, n))
  } else if (f.type === 'bool') {
    if ([true, 1, '1', 'true'].includes(v)) return true
    if ([false, 0, '0', 'false'].includes(v)) return false
  } else if (f.type === 'textinput') {
    if (typeof v === 'string') return v
  } else if (f.type === 'combo') {
    return f.options.find((o) => String(o.value) === String(v))?.value
  } else if (f.type === 'color') {
    const rgb = Array.isArray(v) ? v.map(Number) : String(v).trim().split(/\s+/).map(Number)
    if (rgb.length === 3 && rgb.every(Number.isFinite))
      return rgb.map((x) => Math.min(1, Math.max(x, 0))).join(' ')
  }
}
function prepare(source, info = {}) {
  const meta = source.manifest
  const fields = source.type === 'scene' ? schema(meta) : []
  const view = info?.settings?.view || {}
  const state = {
    ...defaults,
    source,
    fields,
    handle: info?.key,
    values: {},
    initial: {},
    status: source.info,
  }
  for (const k of Object.keys(defaults))
    if (typeof view[k] === typeof defaults[k]) state[k] = view[k]
  for (const f of fields) {
    const baseline =
      coerce(f, info?.settings?.initial?.[f.k]) ??
      coerce(f, info?.imported?.[f.k]) ??
      coerce(f, meta.preset?.[f.k]) ??
      f.value
    state.initial[f.k] = baseline
    state.values[f.k] = coerce(f, info?.settings?.values?.[f.k]) ?? baseline
  }
  return state
}
function wallpaperSettings(state) {
  return (
    state && {
      view: Object.fromEntries(Object.keys(defaults).map((k) => [k, state[k]])),
      initial: state.initial,
      values: state.values,
    }
  )
}
async function persist(id) {
  const state = assigned.get(id)
  if (state && !state.handle) return
  const settings = wallpaperSettings(state)
  errors.delete(id)
  try {
    await request('save', id, null, { key: state?.handle ?? null, settings })
    if (state) savedIds.add(id)
    else savedIds.delete(id)
    return true
  } catch (e) {
    errors.set(id, '保存失败，' + e.message)
    console.error('保存壁纸失败', e)
    if (editing?.id === id) editing.note.textContent = errors.get(id)
    return false
  }
}
async function readWallpaper(op, id, valid) {
  const input = document.createElement('input')
  input.type = 'file'
  input.multiple = true
  const info = await request(op, id, input)
  if (!info || !valid()) return null
  const files = Array.from(input.files)
  if (files.length !== info.paths.length) throw Error('壁纸目录中的文件未完整加载。')
  const source = await detect(files, info.paths)
  return valid() ? prepare(source, info) : null
}
async function restoreProject(id) {
  if (!savedIds.has(id) || assigned.has(id) || restoring.has(id) || errors.has(id)) return
  const token = Symbol()
  restoring.set(id, token)
  const valid = () =>
    restoring.get(id) === token && !assigned.has(id) && !(editing?.id === id && editing.dirty)
  try {
    const state = await readWallpaper('restore', id, valid)
    if (!valid()) return
    if (!state) {
      savedIds.delete(id)
      return
    }
    assigned.set(id, state)
    if (editing?.id === id) {
      editing.old = copyState(state)
      editing.refresh()
    }
    if (id === key) await show()
  } catch (e) {
    if (!valid()) return
    errors.set(id, '恢复壁纸失败，' + e.message)
    console.warn('恢复壁纸失败', e)
    if (editing?.id === id) editing.note.textContent = errors.get(id)
  } finally {
    if (restoring.get(id) === token) restoring.delete(id)
  }
}
function copyState(s) {
  return s ? { ...s, values: { ...s.values } } : null
}
function paintSlider(input) {
  const pct = ((+input.value - input.min) / (input.max - input.min)) * 100
  input.style.background =
    'linear-gradient(to right,var(--color-accent,currentColor) ' +
    pct +
    '%,var(--color-border-subtle,#8885) ' +
    pct +
    '%)'
}
function sceneControls({ make, box, add, slider, choices, read, apply }) {
  const wrapper = make('div', 'flex flex-col gap-2')
  const title = make('button', add.className)
  title.type = 'button'
  title.style.height = '38px'
  const arrow = make('span', 'text-tertiary')
  arrow.style.marginInlineStart = 'auto'
  arrow.innerHTML =
    '<svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5"><path d="m6 4 4 4-4 4"/></svg>'
  title.append('场景属性', arrow)
  const panel = make('div', box.className)
  panel.style.maxHeight = 'none'
  const content = make('div', 'flex flex-col px-3 gap-2')
  content.style.cssText = 'padding-block:8px;max-height:min(32vh,300px);overflow:auto'
  panel.append(title, content)
  wrapper.append(panel)
  function toggle(expanded) {
    content.style.display = expanded ? '' : 'none'
    arrow.style.transform = expanded ? 'rotate(90deg)' : ''
    title.setAttribute('aria-expanded', String(expanded))
  }
  toggle(false)
  title.onclick = () => toggle(title.getAttribute('aria-expanded') !== 'true')
  let last = null
  const updates = []
  function build(fields) {
    last = fields
    updates.length = 0
    content.replaceChildren()
    for (const f of fields) {
      const row = make('div', 'flex items-center gap-2 text-sm text-default')
      row.style.minHeight = '32px'
      const caption = make('span', 'text-sm text-default', f.label)
      caption.style.cssText = 'min-width:0;overflow-wrap:anywhere;flex:0 1 34%'
      row.append(caption)
      const change = (value) => {
        read().values[f.k] = value
        apply()
      }
      let ctl, update
      if (f.type === 'slider') {
        ctl = slider.cloneNode(false)
        ctl.removeAttribute('data-wp-control')
        ctl.min = f.min
        ctl.max = f.max
        ctl.step = f.step
        const value = make('span', 'text-sm text-secondary')
        value.style.cssText = 'min-width:46px;text-align:right;font-variant-numeric:tabular-nums'
        ctl.oninput = () => change(+ctl.value)
        update = (v) => {
          ctl.value = v
          paintSlider(ctl)
          value.textContent = String(+ctl.value)
        }
        row.append(ctl, value)
      } else if (f.type === 'bool') {
        ctl = make(
          'button',
          'cursor-interaction rounded-full focus-visible:ring-2 focus-visible:ring-ring',
        )
        ctl.type = 'button'
        ctl.setAttribute('role', 'switch')
        ctl.style.cssText =
          'margin-inline-start:auto;width:32px;height:20px;padding:2px;flex-shrink:0;display:flex;align-items:center'
        const knob = make('span', 'bg-white rounded-full shadow-sm-stronger')
        knob.style.cssText =
          'display:block;width:16px;height:16px;background:var(--color-white,white)'
        ctl.append(knob)
        ctl.onclick = () => change(!read().values[f.k])
        update = (v) => {
          ctl.setAttribute('aria-checked', String(v))
          ctl.style.background = v
            ? 'var(--color-accent,currentColor)'
            : 'var(--color-border-strong,#8886)'
          knob.style.transform = v ? 'translateX(12px)' : ''
        }
        row.append(ctl)
      } else if (f.type === 'combo') {
        ctl = choices.cloneNode(false)
        ctl.style.cssText +=
          ';margin-inline-start:auto;flex-wrap:wrap;max-width:66%;justify-content:flex-end'
        for (const opt of f.options) {
          const b = choices.firstElementChild.cloneNode(false)
          b.removeAttribute('data-fit')
          b.textContent = opt.label
          b.style.overflowWrap = 'anywhere'
          b.onclick = () => change(opt.value)
          ctl.append(b)
        }
        update = (v) =>
          Array.from(ctl.children).forEach((b, i) => markOption(b, f.options[i].value === v))
        row.append(ctl)
      } else if (f.type === 'color') {
        ctl = make(
          'button',
          'cursor-interaction rounded-lg border border-subtle p-0 focus-visible:ring-2 focus-visible:ring-ring',
        )
        ctl.type = 'button'
        ctl.setAttribute('aria-expanded', 'false')
        ctl.style.cssText =
          'margin-inline-start:auto;width:48px;height:30px;border:0;box-shadow:inset 0 0 0 1px var(--color-border-subtle,#80808038)'
        ctl.onclick = () =>
          chooseColor(ctl, make, hexFor(read().values[f.k]), (hex) => change(rgbFor(hex)))
        update = (v) => {
          ctl.style.backgroundColor = hexFor(v)
        }
        row.append(ctl)
      } else {
        ctl = make(
          'input',
          'text-sm text-default bg-transparent rounded-lg border border-default outline-none focus-visible:ring-2 focus-visible:ring-ring',
        )
        ctl.type = 'text'
        ctl.style.cssText =
          'margin-inline-start:auto;min-width:0;height:30px;padding:3px 7px;width:62%'
        ctl.oninput = () => change(ctl.value)
        update = (v) => {
          if (ctl.value !== v) ctl.value = v
        }
        ctl.onkeydown = (e) => {
          if (e.key === 'Enter') e.preventDefault()
        }
        row.append(ctl)
      }
      ctl.dataset.sceneProperty = f.k
      ctl.setAttribute('aria-label', f.label)
      content.append(row)
      updates.push((state) => update(state.values[f.k]))
    }
  }
  return {
    wrapper,
    refresh(state) {
      wrapper.style.display = state?.fields?.length ? '' : 'none'
      if (!state?.fields?.length) {
        last = null
        content.replaceChildren()
        updates.length = 0
        toggle(false)
        return
      }
      if (last !== state.fields) build(state.fields)
      for (const update of updates) update(state)
    },
  }
}
function markOption(b, active) {
  b.setAttribute('aria-pressed', String(active))
  b.classList.toggle('text-secondary', !active)
  b.classList.toggle('text-default', active)
  b.style.background = active ? 'var(--color-background-primary,Canvas)' : 'transparent'
  b.style.boxShadow = active ? '0 1px 3px #0002' : 'none'
}
