function createWallpaperPlayer({ root, read, visible, status, restore = () => {} }) {
  let active = null
  function stop() {
    const a = active
    active = null
    if (a) {
      a.releaseViewport?.()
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
    const state = read(),
      s = state || defaults,
      a = active
    status()
    if (!a) return
    a.surface.style.opacity = s.alpha / 100
    a.mask.style.opacity = s.dim / 100
    a.surface.style.filter = s.blur ? 'blur(' + s.blur + 'px)' : 'none'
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
    const freeze = !visible() || s.paused || !s.alpha || s.dim === 100 || document.hidden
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
    const state = read()
    stop()
    const reason = (e.message || String(e)).split('（实例已附在')[0]
    if (state.source.preview) {
      const b = createLayer()
      try {
        b.url = URL.createObjectURL(state.source.preview)
      } catch (err) {
        stop()
        state.error = '预览图不可用。' + err.message
        sync()
        return
      }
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
  // Keep the WebGL drawing buffer stable while the window manager streams resize events.
  // The compositor scales the existing picture until the new viewport settles.
  function sceneViewport(layer) {
    const parent = layer.surface
    const view = document.createElement('div')
    view.style.cssText = 'position:absolute;left:0;top:0;transform-origin:0 0'
    parent.append(view)
    let width, height, timer
    function commit(w, h) {
      width = w
      height = h
      view.style.width = w + 'px'
      view.style.height = h + 'px'
      view.style.transform = ''
    }
    commit(parent.clientWidth, parent.clientHeight)
    const observer = new ResizeObserver(([{ contentRect }]) => {
      const w = Math.round(contentRect.width),
        h = Math.round(contentRect.height)
      clearTimeout(timer)
      if (!w || !h) return
      if (!width || !height || (width === w && height === h)) {
        commit(w, h)
        return
      }
      let x = w / width,
        y = h / height
      if (layer.fit === 'cover') x = y = Math.max(x, y)
      else if (layer.fit === 'contain') x = y = Math.min(x, y)
      view.style.transform =
        'translate(' +
        (w - width * x) / 2 +
        'px,' +
        (h - height * y) / 2 +
        'px) scale(' +
        x +
        ',' +
        y +
        ')'
      timer = setTimeout(() => commit(w, h), 120)
    })
    observer.observe(parent)
    layer.releaseViewport = () => {
      clearTimeout(timer)
      observer.disconnect()
    }
    return view
  }
  async function show() {
    stop()
    const state = read()
    if (!state) {
      sync()
      restore()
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
        const scene = await WebWallGL.mount(sceneViewport(a), {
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

  return {
    stop,
    sync,
    show,
    get active() {
      return active
    },
  }
}
