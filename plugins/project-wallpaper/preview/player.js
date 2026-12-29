'use strict'
const $ = (id) => document.getElementById(id),
  defaults = { alpha: 47, dim: 0, blur: 0, fit: 'cover' }
const demo = { name: '薄暮湖畔', info: '内置动态示例', type: 'sample' }
const initial = () => ({ source: demo, ...defaults, alpha: 95, dim: 9 })
const saved = [initial(), { source: null, ...defaults }, { source: null, ...defaults }]
let draft,
  current = 0,
  active = null,
  paused = false,
  seq = 0,
  reading = false
function info(msg, warn = false) {
  $('feedback').textContent = msg
  $('feedback').classList.toggle('warn', warn)
}
function controls() {
  const bound = current !== 2,
    dirty = Object.keys(draft).some((k) => draft[k] !== saved[current][k])
  const s = draft.source
  document.querySelector('.readability').hidden = !s || !draft.alpha
  $('fileTitle').textContent = s?.name || '默认背景'
  $('fileInfo').textContent =
    s?.info || (bound ? '此项目尚未设置壁纸' : '未归档对话始终保留默认背景')
  $('pick').disabled = !bound || reading
  $('settings').hidden = !s
  $('pause').hidden = !active?.start
  $('pause').textContent = paused ? '继续播放' : '暂停'
  $('clear').disabled = !s
  $('cancel').disabled = !dirty
  $('sample').disabled = !bound
  $('apply').disabled = !bound || !dirty || reading || !!(s && !active?.ready)
  $('apply').textContent = !bound
    ? '未绑定项目'
    : !dirty
      ? s
        ? '已应用到项目 ' + (current ? 'B' : 'A')
        : '使用默认背景'
      : s
        ? '应用到项目 ' + (current ? 'B' : 'A')
        : '确认移除'
  for (const key of ['alpha', 'dim', 'blur']) {
    $(key).value = draft[key]
    $(key + 'Out').textContent = draft[key] + (key === 'blur' ? ' px' : '%')
  }
  for (const btn of $('fit').children)
    btn.setAttribute('aria-pressed', btn.dataset.fit === draft.fit)
  $('layer').style.opacity = draft.alpha / 100
  $('shade').style.opacity = s ? draft.dim / 100 : 0
  $('layer').style.filter = 'blur(' + draft.blur + 'px)'
  const el = $('layer').querySelector('.fit')
  if (el) el.style.objectFit = draft.fit === 'stretch' ? 'fill' : draft.fit
  if (active?.scene && active.fit !== draft.fit) {
    active.scene.setFit(draft.fit)
    active.fit = draft.fit
  }
}
function sync() {
  if (!active?.ready) return
  if (paused || document.hidden || draft.alpha === 0 || draft.dim === 100) active.stop?.()
  else active.start?.()
}
function dispose() {
  const a = active
  active = null
  if (!a) return
  a.stop?.()
  a.scene?.destroy()
  if (a.video) {
    a.video.removeAttribute('src')
    a.video.load()
  }
  if (a.url) URL.revokeObjectURL(a.url)
  a.plane.remove()
}
async function render() {
  ++seq
  reading = false
  dispose()
  const s = draft.source
  paused = matchMedia('(prefers-reduced-motion: reduce)').matches
  info(
    s
      ? '正在准备画面…'
      : current === 2
        ? '切回项目 A 或 B 即可继续。'
        : '选择包含 project.json 的文件夹。',
  )
  controls()
  if (!s) return
  const plane = document.createElement('div')
  plane.className = 'plane'
  $('layer').append(plane)
  const a = (active = { plane, ready: false, fit: draft.fit })
  function ready(msg) {
    if (a !== active) return
    a.ready = true
    info(msg)
    controls()
    sync()
  }
  function fail(error) {
    if (a !== active || a.failed) return
    a.failed = true
    const why = (error?.message || String(error)).split('（实例已附在')[0]
    console.warn(error)
    dispose()
    if (!s.preview) {
      info('加载失败，' + why, true)
      controls()
      return
    }
    const img = new Image()
    img.className = 'fit'
    const fallback = (active = { plane, ready: false, url: URL.createObjectURL(s.preview) })
    plane.replaceChildren(img)
    $('layer').append(plane)
    img.onload = () => {
      if (fallback !== active) return
      fallback.ready = true
      info('仅显示预览图。原始错误 ' + why, true)
      controls()
    }
    img.onerror = () => {
      if (fallback !== active) return
      dispose()
      info('预览图也无法读取。原始错误 ' + why, true)
      controls()
    }
    img.src = fallback.url
    controls()
  }
  try {
    if (s.type === 'sample') {
      Object.assign(a, sunset(plane))
      ready('可选择含 project.json 的单张壁纸目录。')
    } else if (s.type === 'video') {
      const v = (a.video = document.createElement('video'))
      v.className = 'fit'
      v.muted = v.loop = v.playsInline = true
      v.preload = 'auto'
      a.start = () => {
        if (v.paused)
          v.play().catch((e) => {
            if (e.name !== 'AbortError') fail(e)
          })
      }
      a.stop = () => v.pause()
      v.onerror = () => fail(v.error?.message || '视频解码失败')
      v.onloadeddata = () => ready('静音循环 · ' + v.videoWidth + ' × ' + v.videoHeight)
      plane.append(v)
      controls()
      v.src = a.url = URL.createObjectURL(s.file)
    } else {
      if (!s.source) throw Error('没有找到场景入口')
      let firstWarning
      const scene = await WebWallGL.mount(plane, {
        source: s.source,
        scriptTrust: 'off',
        fit: a.fit,
        volume: 0,
        fps: 30,
        renderDpr: 1,
        onDiagnostic(msg, level) {
          if (level !== 'info') {
            console.warn(msg)
            firstWarning ??= msg
          }
        },
        onError(e) {
          if (a.ready) fail(e)
        },
      })
      if (a !== active) {
        scene.destroy()
        return
      }
      a.scene = scene
      a.start = () => {
        if (scene.paused) scene.resume()
      }
      a.stop = () => scene.pause()
      ready('WebGL 2 实时渲染 · 脚本已关闭' + (firstWarning ? '。提示 ' + firstWarning : ''))
    }
  } catch (e) {
    e.instance?.destroy()
    fail(e)
  }
}
function restore() {
  current = +$('project').value
  draft = { ...saved[current] }
  render()
}
$('project').onchange = restore
$('cancel').onclick = restore
// Resolve only resources requested by the player. FileSystem handles stay
// local to this preview and are discarded when it closes.
async function readDirectory(root) {
  const entries = new Map()
  async function lookup(dir, name) {
    if (!entries.has(dir)) {
      const index = new Map()
      for await (const item of dir.values()) {
        const key = item.name.toLowerCase()
        if (index.has(key)) throw Error('存在同名资源 ' + item.name)
        index.set(key, item)
      }
      entries.set(dir, index)
    }
    return entries.get(dir).get(name)
  }
  return readSource(root.name, async (path) => {
    let handle = root
    for (const part of path.split('/')) {
      if (handle?.kind !== 'directory') return
      handle = await lookup(handle, part)
    }
    if (handle?.kind === 'file') return handle.getFile()
  })
}
$('pick').onclick = async () => {
  if (reading || current === 2) return
  if (!window.showDirectoryPicker) {
    info('请用支持本地文件夹选择的 Chrome 或 Edge 打开离线预览。', true)
    return
  }
  const id = ++seq
  reading = true
  controls()
  try {
    const folder = await window.showDirectoryPicker({ mode: 'read' })
    if (id !== seq) return
    info('正在识别壁纸…')
    const s = await readDirectory(folder)
    if (id !== seq) return
    draft = { source: s, ...defaults }
    render()
  } catch (err) {
    if (id !== seq) return
    reading = false
    if (err.name !== 'AbortError') info(err.message, true)
    controls()
  }
}
$('reset').onclick = () => {
  Object.assign(draft, defaults)
  controls()
  sync()
}
$('clear').onclick = () => {
  draft = { source: null, ...defaults }
  render()
}
$('sample').onclick = () => {
  draft = initial()
  render()
}
$('apply').onclick = () => {
  saved[current] = { ...draft }
  controls()
}
$('eye').onclick = () => {
  const hide = ($('dialogue').hidden = !$('dialogue').hidden)
  $('eye').lastElementChild.textContent = hide ? '显示对话' : '仅看壁纸'
}
$('pause').onclick = () => {
  paused = !paused
  sync()
  controls()
}
for (const k of ['alpha', 'dim', 'blur'])
  $(k).oninput = () => {
    draft[k] = +$(k).value
    controls()
    sync()
  }
for (const b of $('fit').children)
  b.onclick = () => {
    draft.fit = b.dataset.fit
    controls()
  }
document.addEventListener('visibilitychange', sync)
window.addEventListener('pagehide', (e) => {
  if (!e.persisted) dispose()
})
restore()
