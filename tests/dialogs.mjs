import { strict as assert } from 'node:assert'
import { mkdtempSync, rmSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { chromium } from 'playwright-core'
import { bridge } from '../desktop/bridge.mjs'
import { library } from '../desktop/library.mjs'
import { findCreatedProject } from '../desktop/projects.mjs'

const root = mkdtempSync(resolve('we-test-dialogs-'))
const db = library(root)
const settingsFile = join(root, 'settings.sqlite')
const host = new DatabaseSync(settingsFile)
host.exec('create table settings(scope text,key text primary key,value text)')
const projects = {
  A: { id: 'A', name: '同名', rootPaths: ['/a'] },
  B: { id: 'B', name: '同名', rootPaths: ['/b'], chatGptBacking: { projectId: 'g-p-b' } },
}
const sync = () =>
  host
    .prepare("insert or replace into settings values('global','local-projects',?)")
    .run(JSON.stringify(projects))
sync()
const browser = await chromium.launch({ channel: 'chrome' })
const page = await browser.newPage()
page.setDefaultTimeout(5000)
const session = await page.context().newCDPSession(page)
const problems = []
const send = async (method, params) => {
  const result = await session.send(method, params)
  if (method === 'Page.getFrameTree') result.frameTree.frame.url = 'app://-/index.html'
  return result
}
const plugin = bridge(send, root, { settingsFile })
let contextId
session.on('Runtime.executionContextCreated', ({ context }) => {
  if (context.name === 'ProjectWallpaper') contextId = context.id
})
session.on('Runtime.exceptionThrown', (e) =>
  problems.push(e.exceptionDetails.exception?.description),
)
session.on('Runtime.bindingCalled', (params) =>
  plugin
    .event({ method: 'Runtime.bindingCalled', sessionId: 'test', params })
    .catch((e) => problems.push(e.message)),
)
page.on('request', (r) => {
  if (/^https?:/.test(r.url())) problems.push(r.url())
})
const inspect = async () =>
  (
    await session.send('Runtime.evaluate', {
      contextId,
      expression: 'wallpaperLab.inspect()',
      returnByValue: true,
    })
  ).result.value
const settle = () =>
  page.evaluate(
    () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))),
  )
const block = page.locator('[data-wallpaper-section]')
const button = (name) => page.getByRole('button', { name, exact: true })
const local =
  '<div><section id="folders"><h2>本地文件夹</h2><p>仅在这台电脑上可用</p><fieldset><div class="divide-border"><button type=button class="w-full">添加文件夹</button></div></fieldset></section></div>'
const sources =
  '<section id="uploads"><h2>可用来源</h2><button type=button class="w-full">添加来源</button><input hidden type=file multiple></section>'
const settings = (heading = '项目设置', folders = local) =>
  '<header><h1>' +
  heading +
  '</h1></header><div class="overflow-y-auto"><label>项目名称<input type=text value="同名"></label>' +
  sources +
  folders +
  '</div><footer><button type=button>高级设置</button><button type=submit disabled>保存</button></footer>'
async function show(inner, attr = '') {
  await page.evaluate(
    ([inner, attr]) => {
      document.body.insertAdjacentHTML(
        'beforeend',
        '<div role=dialog><form ' + attr + '>' + inner + '</form></div>',
      )
      document.querySelector('form').onsubmit = (e) => {
        e.preventDefault()
        if (e.target.dataset.failing)
          e.target.insertAdjacentHTML('beforeend', '<div role=alert>未能保存</div>')
        else e.target.closest('[role=dialog]').remove()
      }
    },
    [inner, attr],
  )
  await settle()
}
async function close() {
  await page.locator('[role=dialog]').evaluate((n) => n.remove())
  await settle()
}
const waitUntil = async (predicate) => {
  const start = Date.now()
  while (!(await predicate())) {
    if (Date.now() - start > 5000) throw Error(JSON.stringify({ state: await inspect(), problems }))
    await new Promise((r) => setTimeout(r, 25))
  }
}
const create =
  '<header><h2>创建项目</h2></header><div class="overflow-y-auto"><button type=button role=radio aria-checked=true>本地项目</button><label>项目名称<input type=text value="同名"></label><div>此计算机<button type=button>添加</button></div><aside>添加现有文件夹</aside></div><footer><button type=submit>创建项目</button></footer>'
try {
  await page.setContent(
    '<div id=a data-app-action-sidebar-project-id=A data-app-action-sidebar-project-label="同名">A</div><div id=b data-app-action-sidebar-project-id=g-p-b aria-current=page data-app-action-sidebar-project-label="同名">B</div><main data-app-shell-main-surface style="width:320px;height:180px"><div contenteditable=true></div></main>',
  )
  assert.ok(await plugin.load('test'))
  plugin.watchSettings()
  await show(settings())
  assert.equal(await block.count(), 0, 'same label alone cannot select a project')
  await close()
  await page.locator('#b').click()
  await show(settings())
  assert.equal((await inspect()).edit, 'B')
  assert.equal((await inspect()).key, 'B')
  assert.equal(await page.locator('#folders + [data-wallpaper-section]').count(), 1)
  assert.equal(await page.locator('#uploads [data-wallpaper-section]').count(), 0)
  assert.equal(await page.locator('form').evaluate((f) => f.style.overflowY), '')
  await button('试用湖景视频').click()
  const alpha = page.locator('[data-wp-control=alpha]')
  await alpha.fill('68')
  assert.ok(await button('保存').isDisabled())
  assert.ok(await button('保存壁纸').isVisible())
  const view = async (html) => {
    await page.locator('form').evaluate((n, html) => (n.innerHTML = html), html)
    await settle()
  }
  await view('<h1>高级设置</h1><textarea></textarea><button>返回</button>')
  assert.equal(await block.count(), 0)
  await view(settings())
  assert.equal(await alpha.inputValue(), '68')
  await button('保存壁纸').click()
  await page.getByText('已保存', { exact: true }).waitFor()
  assert.equal(db.current('B').settings.view.alpha, 68)
  assert.equal(db.current('A'), undefined)
  assert.equal(await page.locator('#uploads input').evaluate((n) => n.files.length), 0)
  await alpha.fill('11')
  await close()
  assert.equal((await inspect()).alpha, '0.68')
  await show(settings('新版布局'), 'data-local-project-id=B')
  assert.equal(await alpha.inputValue(), '68')
  await alpha.fill('39')
  await button('保存').evaluate((n) => (n.disabled = false))
  await button('保存壁纸').waitFor({ state: 'hidden' })
  await button('保存').click()
  await waitUntil(() => db.current('B').settings.view.alpha === 39)
  await show(settings('Project settings'), 'data-local-project-id=B data-failing=1')
  await alpha.fill('17')
  await button('保存').evaluate((n) => (n.disabled = false))
  await button('保存').click()
  await page.getByRole('alert').waitFor()
  await settle()
  await close()
  assert.equal(db.current('B').settings.view.alpha, 39)
  assert.equal((await inspect()).alpha, '0.39')
  const collapsed =
    '<section id=folders><h2>Local folders</h2><fieldset><button type=button aria-expanded=false>Source folders · Folder</button></fieldset></section>'
  await show(settings('Preferences', collapsed), 'data-local-project-id=A')
  assert.equal(await page.locator('#folders + [data-wallpaper-section]').count(), 1)
  await button('试用湖景视频').click()
  await alpha.fill('90')
  await page.locator('[data-wallpaper-preview]').waitFor()
  await waitUntil(async () => (await inspect()).inlineVideoTime > 0)
  assert.equal((await inspect()).alpha, '0.39', 'inactive settings must only preview inline')
  await close()
  assert.equal(db.current('A'), undefined)
  for (const html of [
    settings('项目设置', ''),
    settings('确认移除项目'),
    create.replace('本地项目', '项目'),
  ]) {
    await show(html)
    assert.equal(await block.count(), 0)
    await close()
  }
  console.log(
    'Settings: separate folders, linked ID, duplicate names, advanced, disabled/native save and cancel OK',
  )
  await show(create)
  await button('试用湖景视频').click()
  await alpha.fill('55')
  await page.locator('[data-wallpaper-preview]').waitFor()
  await waitUntil(async () => (await inspect()).inlineVideoTime > 0)
  assert.equal((await inspect()).alpha, '0.39', 'draft cannot change the current project')
  await close()
  assert.deepEqual(db.ids(), ['B'])
  await show(create, 'data-failing=1')
  await button('试用湖景视频').click()
  await alpha.fill('75')
  await button('创建项目').click()
  await settle()
  await close()
  await show(create)
  await button('试用湖景场景').click()
  await alpha.fill('71')
  await button('创建项目').click()
  await settle()
  assert.deepEqual(db.ids(), ['B'])
  projects.C = { id: 'C', name: '同名', rootPaths: ['/c'] }
  sync()
  await page.evaluate(() => {
    document.querySelector('#b').removeAttribute('aria-current')
    document.body.insertAdjacentHTML(
      'afterbegin',
      '<div aria-current=page data-app-action-sidebar-project-id=C data-app-action-sidebar-project-label="同名">C</div>',
    )
  })
  await waitUntil(() => db.current('C'))
  assert.equal(db.current('C').settings.view.alpha, 71)
  assert.equal(db.current('B').settings.view.alpha, 39)
  assert.deepEqual(db.ids().sort(), ['B', 'C'])
  const all = Object.values(projects)
  assert.equal(findCreatedProject(all, ['A'], '同名'), undefined)
  assert.equal(findCreatedProject(all, ['A', 'B'], '', 'C').id, 'C')
  assert.equal(findCreatedProject(all, ['A', 'B'], '', 'B'), undefined)
  assert.equal(findCreatedProject(all, ['A', 'B'], '不同', 'C'), undefined)
  assert.deepEqual(problems, [])
  console.log(
    'Create: isolated preview, cancel, failed save, delayed host persistence, same-name projects OK',
  )
} finally {
  plugin.close()
  await browser.close()
  host.close()
  rmSync(root, { recursive: true, force: true })
}
