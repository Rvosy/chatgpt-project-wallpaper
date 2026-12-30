import { DatabaseSync } from 'node:sqlite'
import { chromium } from 'playwright-core'
import * as fs from 'node:fs'
import { resolve, join } from 'node:path'
import assert from 'node:assert/strict'
import { bridge } from '../desktop/bridge.mjs'
import { library, currentValues } from '../desktop/library.mjs'
const root = fs.mkdtempSync(resolve('we-test-')),
  steam = join(root, 'steamapps'),
  workshop = join(steam, 'workshop/content/431960/9999999')
const engine = join(steam, 'common/wallpaper_engine'),
  file = join(engine, 'config.json')
fs.mkdirSync(engine, { recursive: true })
fs.cpSync('samples/Lake-Scene', workshop, { recursive: true })
for (let i = 0; i < 500; i++) fs.writeFileSync(join(workshop, String(i)), '')
const project = join(workshop, 'project.json'),
  meta = JSON.parse(fs.readFileSync(project))
meta.general.properties.name = { type: 'textinput', text: '标题', value: 'Hello' }
meta.general.properties.theme = {
  type: 'combo',
  text: '风格',
  options: [
    { value: 1, label: '暖' },
    { value: 2, label: '冷' },
  ],
  value: 1,
}
fs.writeFileSync(project, JSON.stringify(meta))
const win = 'D:\\SteamLibrary\\steamapps\\workshop\\content\\431960\\9999999',
  original = { stars: false, brightness: 0.25, tint: '0 1 0', name: 'title', theme: 2 }
const config = {
  admin: {
    general: {
      wallpaperconfig: { selectedwallpapers: { Monitor1: { file: win + '\\scene.pkg' } } },
    },
    wproperties: {
      [win]: {
        Monitor0: { stars: true },
        Monitor1: { ...original, brightness: { value: 0.25 }, ignored: true },
      },
    },
  },
}
const write = (data) => fs.writeFileSync(file, JSON.stringify(data))
write(config)
const db = library(root)
assert.deepEqual(db.restore('A', workshop).info.imported, original)
assert.deepEqual(
  currentValues(
    { wproperties: { [win]: { Monitor0: { stars: false } } } },
    win.toLowerCase(),
    meta,
  ),
  { stars: false },
)
const alt = join(root, 'alt')
fs.cpSync('samples/Lake-Scene', alt, { recursive: true })
assert.deepEqual(db.restore('B', alt).info.imported, {})
fs.writeFileSync(join(alt, 'config.json'), JSON.stringify({ brightness: 0, other: 2 }))
assert.deepEqual(db.restore('B', alt).info.imported, { brightness: 0 })
const browser = await chromium.launch({ channel: 'chrome', headless: true })
try {
  const page = await browser.newPage()
  page.setDefaultTimeout(5000)
  const c = await page.context().newCDPSession(page)
  let onUpdate,
    nextFolder = null,
    picks = 0
  const transfers = [],
    requests = []
  page.on('request', (r) => {
    if (/^https?:/.test(r.url())) requests.push(r.url())
  })
  const send = async (method, args) => {
    if (method === 'DOM.setFileInputFiles') transfers.push(args.files)
    const r = await c.send(method, args)
    if (
      method === 'Runtime.evaluate' &&
      args.expression.startsWith('globalThis.wallpaperLab?.applySaved(')
    )
      onUpdate?.()
    if (method === 'Page.getFrameTree') r.frameTree.frame.url = 'app://-/index.html'
    return r
  }
  const settingsFile = join(root, 'fixture.sqlite')
  const settings = new DatabaseSync(settingsFile)
  const pinned = '01234567-0000-0000-0000-000000000002'
  const missing = '01234567-0000-0000-0000-000000000003'
  try {
    settings.exec('create table settings(scope text,key text,value text)')
    const write = settings.prepare("insert into settings values('global',?,?)")
    write.run(
      'local-projects',
      JSON.stringify({
        A: { id: 'A', name: 'project-a', rootPaths: ['/a'] },
        B: { id: 'B', name: 'project-b', rootPaths: ['/b'] },
      }),
    )
    write.run(
      'thread-project-assignments',
      JSON.stringify({ [pinned]: { projectKind: 'local', projectId: 'B' } }),
    )
  } finally {
    settings.close()
  }
  const b = bridge(send, root, {
    settingsFile,
    chooseFolder: async ({ initial }) => {
      picks++
      if (db.current('A')) assert.equal(initial, workshop)
      return nextFolder
    },
  })
  b.watchSettings()
  let contextId
  c.on('Runtime.bindingCalled', (r) =>
    b.event({ method: 'Runtime.bindingCalled', sessionId: 'test', params: r }).catch(console.error),
  )
  c.on('Runtime.executionContextCreated', (r) => {
    if (r.context.name === 'ProjectWallpaper') contextId = r.context.id
  })
  c.on('Runtime.exceptionThrown', (r) =>
    console.error('Runtime error', r.exceptionDetails.exception?.description),
  )
  c.on('Runtime.consoleAPICalled', (r) => {
    if (['warning', 'error'].includes(r.type))
      console.log(
        'message:',
        r.args.map((a) => a.value || a.description),
      )
  })
  const setup = async () => {
    await page.goto('about:blank')
    await page.setContent(
      '<div data-app-action-sidebar-project-id="A" aria-current="page" data-app-action-sidebar-project-label="project-a"></div><main data-app-shell-main-surface style="width:440px;height:280px;position:absolute;z-index:-1"><div contenteditable=true></div></main>',
    )
    assert.equal(await b.load('test'), true)
  }
  const launch = async () =>
    page.evaluate(() => {
      const n = document.createElement('div')
      n.id = 'modal'
      n.innerHTML =
        '<div class="codex-dialog-overlay"></div><div role="dialog" style="width:500px"><form><fieldset><h2>编辑项目</h2><input value="project-a"><div><div><span>源文件夹</span></div><div class="divide-border"><button type="button" class="w-full">添加</button></div></div></fieldset><button type=button>取消</button><button type=submit>保存</button></form></div>'
      document.body.append(n)
      n.querySelector('form').onsubmit = (e) => {
        e.preventDefault()
        n.remove()
      }
    })
  const inspect = async () =>
    (
      await c.send('Runtime.evaluate', {
        expression: 'wallpaperLab.inspect()',
        returnByValue: true,
        contextId,
      })
    ).result.value
  const wait = async (predicate) => {
    const start = Date.now()
    while (!predicate(await inspect())) {
      if (Date.now() - start > 5000)
        throw Error(
          JSON.stringify(await inspect()) + ' ' + (await page.locator('body').innerText()),
        )
      await page.waitForTimeout(50)
    }
  }
  const scene = (k) => page.locator('[data-scene-property=' + k + ']')
  const open = async () => page.getByText('场景属性').click()
  await setup()
  await launch()
  const chooseButton = page.locator('[data-wallpaper-section] button').first()
  await chooseButton.waitFor()
  assert.equal(await page.locator('input[type=file]').count(), 0)
  await chooseButton.click()
  await page.waitForFunction(
    () => !document.querySelector('[data-wallpaper-section] button').disabled,
  )
  assert.equal(picks, 1)
  assert.equal(transfers.length, 0)
  assert.equal((await inspect()).type, null)
  nextFolder = root
  await chooseButton.click()
  await page.getByText(/包含 project.json/).waitFor()
  assert.equal(transfers.length, 0)
  nextFolder = workshop
  await chooseButton.click()
  await wait((s) => s.applied?.brightness === 0.25)
  assert.deepEqual(transfers, [
    [project, join(workshop, 'scene.pkg'), join(workshop, 'preview.jpg')],
  ])
  assert.equal(db.current('A'), undefined)
  console.log('Native choice, cancel, invalid directory and limited transfer OK')
  console.log('initial', await inspect())
  const viewport = async () => (await inspect()).canvas
  await wait((s) => s.canvas?.[0] === 660)
  assert.deepEqual(await viewport(), [660, 420, 440, 280])
  assert.equal((await inspect()).quality.antiAliasing, 'fxaa')
  assert.equal((await inspect()).quality.upscaling, 'off')
  await page.evaluate(() => {
    const main = document.querySelector('main')
    main.style.width = '660px'
    main.style.height = '420px'
    return new Promise((resolve) =>
      requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
    )
  })
  const scaled = await viewport()
  assert.deepEqual(scaled.slice(2), [660, 420])
  await wait((s) => s.canvas?.[0] === 990)
  assert.deepEqual(await viewport(), [990, 630, 660, 420])
  console.log('scene resize: scaled and settled', scaled, await viewport())
  const canvasId = async () => {
    const { nodes } = await c.send('DOM.getFlattenedDocument', { depth: -1, pierce: true })
    return nodes.find((node) => node.nodeName === 'CANVAS')?.backendNodeId
  }
  await c.send('DOM.enable')
  const firstCanvas = await canvasId()
  assert.ok(firstCanvas)
  const measureDpi = async (dpr, width, height) => {
    await c.send('Emulation.setDeviceMetricsOverride', {
      width: dpr === 2 ? 1281 : 1280,
      height: 720,
      mobile: false,
      deviceScaleFactor: dpr,
    })
    await wait((s) => s.canvas?.[0] === width && s.canvas?.[1] === height)
    assert.deepEqual(await viewport(), [width, height, 660, 420])
    assert.equal((await inspect()).applied.brightness, 0.25)
    assert.equal(await canvasId(), firstCanvas)
  }
  await measureDpi(2, 1320, 840)
  await measureDpi(1.25, 990, 630)
  await c.send('Emulation.clearDeviceMetricsOverride')
  console.log('DPI changes retained scene settings and CSS bounds')
  await open()
  await scene('stars').click()
  await scene('brightness').fill('0.63')
  await scene('theme').getByText('暖').click()
  await scene('name').fill('custom')
  await scene('tint').click()
  const area = page.locator('.react-colorful__saturation')
  const box = await area.boundingBox()
  await page.mouse.move(box.x + 10, box.y + 10)
  await page.mouse.down()
  await page.mouse.move(box.x + 80, box.y + 40, { steps: 3 })
  await wait((s) => s.applied.tint !== '0 1 0')
  await page.mouse.up()
  await page.locator('[data-wallpaper-palette] input').fill('#FF00FF')
  await wait((s) => s.applied.tint === '1 0 1')
  await page.keyboard.press('Escape')
  assert.equal(await page.locator('[data-wallpaper-palette]').count(), 0)
  await page.click('button[type=submit]')
  await wait((s) => !s.edit)
  const saved = {
    ...original,
    stars: true,
    brightness: 0.63,
    tint: '1 0 1',
    name: 'custom',
    theme: 1,
  }
  assert.deepEqual((await inspect()).applied, saved)
  assert.deepEqual(JSON.parse(fs.readFileSync(file)), config)
  write({ wproperties: { [win]: { Monitor0: { brightness: 0.17 } } } })
  const reload = library(root)
  assert.deepEqual(reload.restore('A').info.settings.values, saved)
  assert.deepEqual(reload.restore('B', workshop).info.imported, { brightness: 0.17 })
  assert.deepEqual(reload.restore('A', workshop).info.settings.initial, original)
  console.log('saved copy, source untouched, independent profiles OK')
  await setup()
  await launch()
  await wait((s) => s.applied?.brightness === 0.63)
  console.log('restored', await inspect())
  nextFolder = null
  const beforeCancel = transfers.length
  await chooseButton.click()
  await page.waitForFunction(
    () => !document.querySelector('[data-wallpaper-section] button').disabled,
  )
  assert.equal(picks, 4)
  assert.equal(transfers.length, beforeCancel)
  assert.deepEqual((await inspect()).applied, saved)
  assert.deepEqual(db.current('A').settings.values, saved)
  await page.getByText('重置参数').click()
  await wait((s) => s.applied?.brightness === 0.25)
  await page.evaluate(() => document.querySelector('#modal').remove())
  await wait((s) => s.applied?.brightness === 0.63)
  assert.deepEqual((await inspect()).applied, saved)
  const video = reload.restore('B', resolve('samples/Lake-Video')).info
  reload.save('B', video.key, { view: { alpha: 82 } })
  await page.evaluate(
    (id) =>
      document.body.insertAdjacentHTML(
        'beforeend',
        '<div id="pinned" data-app-action-sidebar-thread-active="true" data-app-action-sidebar-thread-id="local:' +
          id +
          '"></div>',
      ),
    pinned,
  )
  await wait((s) => s.key === 'B' && s.videoTime > 0 && s.alpha === '0.82')
  const videoStart = (await inspect()).videoTime
  reload.save('B', video.key, { view: { alpha: 36 } })
  await wait((s) => s.alpha === '0.36' && s.videoTime >= videoStart)
  await page
    .locator('#pinned')
    .evaluate(
      (n, id) => n.setAttribute('data-app-action-sidebar-thread-id', 'local:' + id),
      missing,
    )
  await wait((s) => !s.layer && !s.type)
  await page.locator('#pinned').evaluate((n, id) => {
    n.remove()
    const composer = document.createElement('div')
    composer.setAttribute('data-above-composer-conversation-id', id)
    document.querySelector('main').append(composer)
  }, pinned)
  await wait((s) => s.key === 'B' && s.videoTime > 0 && s.alpha === '0.36')
  await page.locator('[data-above-composer-conversation-id]').evaluate((n) => n.remove())
  await wait((s) => s.key === 'A' && s.applied?.brightness === 0.63)
  await page
    .locator('[data-app-action-sidebar-project-label]')
    .evaluate((n) => n.removeAttribute('data-app-action-sidebar-project-label'))
  await launch()
  await page.locator('[data-wp-control=alpha]').fill('19')
  const update = new Promise((resolve) => {
    onUpdate = resolve
  })
  const active = reload.restore('A').info
  reload.save('A', active.key, { ...active.settings, view: { ...active.settings.view, alpha: 54 } })
  await update
  onUpdate = null
  assert.equal((await inspect()).alpha, '0.19')
  await page.evaluate(() => document.querySelector('#modal').remove())
  await wait((s) => s.alpha === '0.54')
  console.log('activity view, unassigned thread, live changes and draft preservation OK')
  reload.save('A', null)
  await wait((s) => !s.type && !s.saved)
  assert.deepEqual(requests, [])
  b.close()
  assert.equal(reload.restore('A'), null)
  assert.deepEqual(reload.restore('A', workshop).info.settings.values, saved)
  console.log('restore, reset, cancel, detach, reselect OK')
} finally {
  await browser.close()
  fs.rmSync(root, { recursive: true, force: true })
}
