function sunset(plane) {
  const c = document.createElement('canvas'),
    W = 1600,
    H = 1200
  c.width = W
  c.height = H
  c.className = 'fit'
  plane.append(c)
  const g = c.getContext('2d', { willReadFrequently: true }),
    y0 = 716,
    x0 = 1060,
    pi = Math.PI
  let seed = 197
  function rnd() {
    return (seed = (seed * 16807) % 2147483647) / 2147483647
  }
  function grad(from, to, colors) {
    const d = g.createLinearGradient(0, from, 0, to)
    colors.forEach(([f, v]) => d.addColorStop(f, v))
    return d
  }
  function box(x, y, w, h, color) {
    g.fillStyle = color
    g.fillRect(x, y, w, h)
  }
  function dot(x, y, r, color) {
    g.fillStyle = color
    g.beginPath()
    g.arc(x, y, r, 0, 2 * pi)
    g.fill()
  }
  box(
    0,
    0,
    W,
    y0,
    grad(0, y0, [
      [0, '#1e305e'],
      [0.32, '#6268a0'],
      [0.6, '#e59395'],
      [0.87, '#ffbf89'],
      [1, '#ffe8ae'],
    ]),
  )
  for (let i = 0; i < 460; i++)
    dot(rnd() * W, 400 * rnd(), rnd() * 1.45, 'rgba(255,248,223,' + rnd() * 0.75 + ')')
  const glow = g.createRadialGradient(x0, 475, 60, x0, 475, 430)
  glow.addColorStop(0, '#ffcf83bd')
  glow.addColorStop(1, '#ff948000')
  box(0, 0, W, y0, glow)
  dot(x0, 473, 101, '#fff2bd')
  for (let i = 0; i < 44; i++) {
    const x = rnd() * W,
      y = 240 + rnd() * 270,
      w = 70 + 260 * rnd()
    for (let j = 0; j < 8; j++) {
      g.beginPath()
      g.ellipse(x + (rnd() - 0.5) * w, y + rnd() * 13, w * rnd() * 0.58, rnd() * 4, 0, 0, pi * 2)
      g.fillStyle = '#ffccb419'
      g.fill()
    }
  }
  function pine(x, y, h, color) {
    box(x - 0.013 * h, y - h, 0.026 * h, h, color)
    for (let i = 0; i < 33; i++) {
      let a = i / 36,
        l = h * (0.025 + a * 0.19) * (0.25 + 0.75 * rnd()),
        s = i % 2 ? 1 : -1,
        t = y - h + a * h
      g.beginPath()
      g.moveTo(x, t - h * 0.11)
      g.lineTo(x + s * l, t + h * 0.062)
      g.lineTo(x, t)
      g.fill()
    }
  }
  function ridge(pts, color, trees = 0) {
    let i = 1,
      n = 0
    for (let x = 0; x < W; x++) {
      if (x > pts[i][0]) i++
      const [l, a] = pts[i - 1],
        [r, b] = pts[i]
      n = n * 0.91 + (rnd() - 0.5) * 5
      const y = a + ((b - a) * (x - l)) / (r - l) + Math.sin(x / 38) * 4 + n
      box(x, y, 1, y0 - y + 1, color)
      if (trees && rnd() < 0.24) pine(x, y + 5, trees * (rnd() * 0.83 + 0.22), color)
    }
  }
  ridge(
    [
      [0, 535],
      [242, 395],
      [362, 475],
      [470, 400],
      [648, 519],
      [740, 456],
      [890, 578],
      [1011, 558],
      [1143, 594],
      [1423, 380],
      [1600, 480],
    ],
    '#bd7789',
  )
  ridge(
    [
      [0, 418],
      [140, 534],
      [230, 474],
      [570, 589],
      [772, 556],
      [973, 648],
      [1095, 622],
      [1281, 544],
      [1416, 459],
      [1600, 489],
    ],
    '#885e82',
  )
  ridge(
    [
      [0, 510],
      [250, 560],
      [378, 594],
      [582, 607],
      [740, 668],
      [910, 688],
      [998, 698],
      [1190, 643],
      [1400, 580],
      [1600, 526],
    ],
    '#544774',
    13,
  )
  ridge(
    [
      [0, 542],
      [106, 574],
      [439, 627],
      [520, 668],
      [805, 711],
      [982, 722],
      [1190, 703],
      [1310, 666],
      [1426, 612],
      [1600, 559],
    ],
    '#323358',
    40,
  )
  box(
    0,
    y0,
    W,
    H - y0,
    grad(y0, H, [
      [0, '#ed9991'],
      [0.26, '#945e80'],
      [0.55, '#424375'],
      [1, '#161b37'],
    ]),
  )
  g.save()
  g.beginPath()
  g.rect(0, y0, W, H - y0)
  g.clip()
  g.translate(0, 2 * y0)
  g.scale(1, -1)
  g.globalAlpha = 0.32
  g.drawImage(c, 0, 0)
  g.restore()
  for (let i = 0; i < 2400; i++)
    box(rnd() * W, y0 + rnd() * (H - y0), rnd() * 74, 1.6, rnd() > 0.5 ? '#fdbda526' : '#2328552b')
  for (let i = 0; i < 165; i++) {
    let v = rnd() ** 1.6
    box(
      x0 + (rnd() - 0.5) * (58 + v * 310) - 20,
      y0 + v * 422,
      rnd() * 68 + 2,
      1 + 2 * rnd(),
      'rgba(255,226,162,' + (0.93 - v * 0.86) + ')',
    )
  }
  for (const [x, y, w] of [
    [612, 364, 22],
    [554, 337, 16],
    [693, 358, 13],
    [516, 386, 11],
    [760, 313, 9],
  ]) {
    g.beginPath()
    g.moveTo(x - w, y - 5)
    g.quadraticCurveTo(x - 6, y - 6, x, y + 5)
    g.quadraticCurveTo(x + 2, y - 4, x + w, y - 11)
    g.quadraticCurveTo(x + 6, y - 3, x, y + 10)
    g.fillStyle = '#302346'
    g.fill()
  }
  for (let x = 0; x < W; x += 3) {
    let a = Math.abs(x - 810) / 800,
      y = 1260 - 345 * a ** 3 + Math.sin(x * 0.035) * 6
    box(x, y, 4, H, '#12192e')
    if (x < 395 || x > 1240) pine(x, y + 8, (rnd() ** 3 * 235 + 20) * a ** 3, '#12192e')
  }
  for (const [x, h] of [
    [96, 443],
    [189, 302],
    [236, 198],
    [1428, 250],
    [1530, 370],
  ])
    pine(x, 1050, h, '#12192e')
  const pixels = g.getImageData(0, 0, W, H),
    p = pixels.data
  for (let i = 0; i < p.length; i += 4) {
    const n = (rnd() - 0.5) * 12
    for (let j = 0; j < 3; j++) p[i + j] += n
  }
  g.putImageData(pixels, 0, 0)
  const area = g.getImageData(850, y0, 430, 435)
  let id = 0,
    then = 0
  function frame(t) {
    if (t - then > 65) {
      then = t
      g.putImageData(area, 850, y0)
      for (let i = 1; i <= 72; i++) {
        let v = i / 72
        box(
          x0 + Math.sin(i * 25 + (t * Math.PI) / 4000) * (35 + v * 100) - 16,
          y0 + v ** 1.8 * 420,
          12 + 22 * Math.cos(i + (t * Math.PI) / 4000),
          1 + v * 1.4,
          'rgba(255,240,183,' + (0.4 + 0.36 * Math.sin(i + (t * Math.PI) / 2000)) + ')',
        )
      }
    }
    id = requestAnimationFrame(frame)
  }
  return {
    stop() {
      cancelAnimationFrame(id)
      id = 0
    },
    start() {
      if (!id) id = requestAnimationFrame(frame)
    },
  }
}
