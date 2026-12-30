const Palette = (() => {
  const { h, render } = globalThis.preact
  const { HexColorPicker } = globalThis['react-colorful']
  function mount(el, color, onChange) {
    render(h(HexColorPicker, { color, onChange }), el)
    const controls = el.querySelectorAll('[role=slider]')
    controls.forEach((ctl, i) => ctl.setAttribute('aria-label', i ? '色相' : '饱和度和亮度'))
  }
  const unmount = (el) => render(null, el)

  return { mount, unmount }
})()
