// WebWallGL 3.5 renders full detail from 1.5x. At smaller ratios it also
// downsamples the source textures before applying any scene effects.
async function mountScene(layer, parent, options, inline = false) {
  const density = () => Math.max(1.5, window.devicePixelRatio || 1)
  const renderDpr = density()
  const renderLimit = 4096 // WebWallGL's maximum viewport side, in pixels
  const view = document.createElement('div')
  view.style.cssText = 'position:absolute;left:0;top:0;transform-origin:0 0'
  parent.append(view)
  let width,
    height,
    timer,
    resolution,
    lastRatio,
    disposed = false,
    loading = true

  function position(w, h, dragging) {
    if (width === w && height === h) {
      view.style.transform = ''
      return
    }
    let x = w / width,
      y = h / height
    if (dragging) {
      if (layer.fit === 'cover') x = y = Math.max(x, y)
      else if (layer.fit === 'contain') x = y = Math.min(x, y)
    }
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
  }
  function commit(w, h) {
    // setRenderDpr() destroys the WebGL context. Resize its container instead
    // so crossing monitors keeps the current frame, clock and live properties.
    const limit = renderLimit / Math.max(window.innerWidth, window.innerHeight, 1)
    const scale = Math.min(density(), limit) / Math.min(renderDpr, limit)
    width = Math.max(1, Math.round(w * scale))
    height = Math.max(1, Math.round(h * scale))
    view.style.width = width + 'px'
    view.style.height = height + 'px'
    position(w, h, false)
  }
  function resize() {
    clearTimeout(timer)
    const w = parent.clientWidth,
      h = parent.clientHeight
    if (!w || !h) return
    // Reuse the previous frame during a drag, then resize the drawing buffer once.
    position(w, h, true)
    if (!loading) timer = setTimeout(() => commit(w, h), 120)
  }
  function watchDensity() {
    lastRatio = window.devicePixelRatio
    resolution = matchMedia('(resolution: ' + lastRatio + 'dppx)')
    resolution.addEventListener('change', onDensity, { once: true })
  }
  function onDensity() {
    if (lastRatio === window.devicePixelRatio) return
    resolution.removeEventListener('change', onDensity)
    watchDensity()
    resize()
  }
  // Texture sizes are chosen once during mount. Size that pass for the
  // available display, then draw only the actual pane.
  const screenWidth = inline ? parent.clientWidth : Math.max(window.innerWidth, screen.availWidth)
  const screenHeight = inline
    ? parent.clientHeight
    : Math.max(window.innerHeight, screen.availHeight)
  const initialScale = Math.min(1, renderLimit / (Math.max(screenWidth, screenHeight) * renderDpr))
  commit(
    Math.max(parent.clientWidth, screenWidth * initialScale),
    Math.max(parent.clientHeight, screenHeight * initialScale),
  )
  position(parent.clientWidth, parent.clientHeight, true)
  const observer = new ResizeObserver(resize)
  observer.observe(parent)
  watchDensity()
  window.addEventListener('resize', onDensity)
  layer.releaseViewport = () => {
    disposed = true
    clearTimeout(timer)
    observer.disconnect()
    window.removeEventListener('resize', onDensity)
    resolution.removeEventListener('change', onDensity)
  }
  const scene = await WebWallGL.mount(view, {
    ...options,
    scriptTrust: 'off',
    volume: 0,
    fps: 30,
    renderDpr,
    quality: { antiAliasing: 'fxaa', upscaling: 'off' },
  })
  loading = false
  if (!disposed) commit(parent.clientWidth, parent.clientHeight)
  return scene
}
