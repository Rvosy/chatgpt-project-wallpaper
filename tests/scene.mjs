import { chromium } from 'playwright-core'
import * as fs from 'node:fs'
import { resolve, join } from 'node:path'
import assert from 'node:assert/strict'
import { bridge } from '../plugins/project-wallpaper/desktop/bridge.mjs'
import { library, currentValues } from '../plugins/project-wallpaper/desktop/library.mjs'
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
assert.deepEqual(db.selected('A', project).imported, original)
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
assert.deepEqual(db.selected('B', join(alt, 'project.json')).imported, {})
fs.writeFileSync(join(alt, 'config.json'), JSON.stringify({ brightness: 0, other: 2 }))
assert.deepEqual(db.selected('B', join(alt, 'project.json')).imported, { brightness: 0 })
const browser = await chromium.launch({ channel: 'chrome', headless: true })
try {
  const page = await browser.newPage()
  page.setDefaultTimeout(5000)
  const c = await page.context().newCDPSession(page)
  const send = async (method, args) => {
    const r = await c.send(method, args)
    if (method === 'Page.getFrameTree') r.frameTree.frame.url = 'app://-/index.html'
    return r
  }
  const b = bridge(send, root)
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
    await b.load('test')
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
  await page.locator('[data-wallpaper-section] input[type=file]').setInputFiles(workshop)
  await wait((s) => s.applied?.brightness === 0.25)
  console.log('initial', await inspect())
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
  assert.deepEqual(reload.selected('B', project).imported, { brightness: 0.17 })
  assert.deepEqual(reload.selected('A', project).settings.initial, original)
  console.log('saved copy, source untouched, independent profiles OK')
  await setup()
  await launch()
  await wait((s) => s.applied?.brightness === 0.63)
  console.log('restored', await inspect())
  await page.getByText('重置参数').click()
  await wait((s) => s.applied?.brightness === 0.25)
  await page.evaluate(() => document.querySelector('#modal').remove())
  await wait((s) => s.applied?.brightness === 0.63)
  assert.deepEqual((await inspect()).applied, saved)
  reload.save('A', null)
  assert.equal(reload.restore('A'), null)
  assert.deepEqual(reload.selected('A', project).settings.values, saved)
  console.log('restore, reset, cancel, detach, reselect OK')
} finally {
  await browser.close()
  fs.rmSync(root, { recursive: true, force: true })
}
