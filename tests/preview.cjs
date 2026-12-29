const { chromium } = require('playwright-core'),
  path = require('node:path'),
  assert = require('node:assert/strict')
;(async () => {
  const browser = await chromium.launch({ channel: 'chrome', headless: true })
  try {
    const page = await browser.newPage(),
      errors = []
    page.on('pageerror', (e) => errors.push(e.message))
    const { pathToFileURL } = require('node:url')
    const requests = []
    page.on('request', (r) => {
      if (/^https?:/.test(r.url())) requests.push(r.url())
    })
    await page.goto(pathToFileURL('plugins/project-wallpaper/preview/index.html').href)
    await page.locator('#files').setInputFiles(path.resolve('samples/Lake-Scene'))
    await page.waitForFunction(
      () =>
        document.querySelector('#fileTitle').innerText.includes('星空') &&
        !document.querySelector('#apply').disabled,
    )
    assert.deepEqual(requests, [])
    await page.goto('about:blank')
    await page.setContent(
      `<style>.codex-dialog-overlay{background:rgba(0,0,0,.13)}main{isolation:isolate;width:640px;height:480px}</style><div data-app-action-sidebar-project-id="A" aria-current="page" data-app-action-sidebar-project-label="project-a"></div><div data-app-action-sidebar-project-id="B" data-app-action-sidebar-project-label="project-b"></div><main data-app-shell-main-surface><div contenteditable=true></div></main>`,
    )
    const { source: js } = await import('../plugins/project-wallpaper/desktop/bridge.mjs')
    await page.evaluate('(()=>{const previous=null;' + js + '\n})()')
    const launch = async (name, title = '编辑项目') => {
      await page.evaluate(
        ([name, title]) => {
          const n = document.createElement('div')
          n.id = 'modal'
          n.innerHTML =
            '<div class="codex-dialog-overlay"></div><div role="dialog"><form><fieldset><h2>' +
            title +
            '</h2><input value="project-' +
            name +
            '"><div><div><span>源文件夹</span></div><div class="divide-border"><button type="button" class="w-full">添加</button></div></div></fieldset><button type=button>取消</button><button type=submit>保存</button></form></div>'
          document.body.append(n)
          n.querySelector('form').onsubmit = (e) => {
            e.preventDefault()
            n.remove()
          }
        },
        [name, title],
      )
    }
    const bg = () =>
      page.locator('.codex-dialog-overlay').evaluate((n) => getComputedStyle(n).backgroundColor)
    await launch('a')
    assert.equal(await bg(), 'rgba(0, 0, 0, 0)')
    const select = () =>
      page
        .locator('[data-wallpaper-section] input[type=file]')
        .setInputFiles(path.resolve('samples/Lake-Video'))
    await select()
    await page.waitForFunction(() => wallpaperLab.inspect().videoTime > 0)
    await page.locator('[data-wp-control=alpha]').fill('64')
    assert.equal(await page.evaluate(() => wallpaperLab.inspect().alpha), '0.64')
    await page.click('[data-fit=contain]')
    await page.click('button[type=submit]')
    await page.waitForFunction(() => !wallpaperLab.inspect().edit)
    assert.equal(await page.evaluate(() => wallpaperLab.assigned.get('A').fit), 'contain')
    await launch('a')
    await page.locator('[data-wp-control=alpha]').fill('22')
    await page.evaluate(() => document.querySelector('#modal').remove())
    await page.waitForFunction(() => wallpaperLab.inspect().alpha === '0.64')
    await page.evaluate(() => {
      let [a, b] = document.querySelectorAll('[data-app-action-sidebar-project-id]')
      a.removeAttribute('aria-current')
      b.ariaCurrent = 'page'
    })
    await page.waitForFunction(
      () => wallpaperLab.inspect().key === 'B' && !wallpaperLab.inspect().type,
    )
    await launch('b')
    assert.equal(await bg(), 'rgba(0, 0, 0, 0)')
    await page.evaluate(() => document.querySelector('#modal').remove())
    await page.waitForFunction(() => !wallpaperLab.inspect().edit)
    await launch('b', '确认移除项目')
    assert.notEqual(await bg(), 'rgba(0, 0, 0, 0)')
    assert.equal(await page.locator('[data-wallpaper-section]').count(), 0)
    await page.evaluate(() => wallpaperLab.destroy())
    assert.deepEqual(errors, [])
    console.log(
      'Verified preview, save, cancel, switch, unbound project, confirmation shade, cleanup.',
    )
  } finally {
    await browser.close()
  }
})().catch((e) => {
  console.error(e)
  process.exitCode = 1
})
