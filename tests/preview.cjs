const fs = require('node:fs')
const { chromium } = require('playwright-core'),
  path = require('node:path'),
  assert = require('node:assert/strict')
function sample(name) {
  const dir = path.resolve('samples', name)
  return fs
    .readdirSync(dir)
    .map((file) => [file, fs.readFileSync(path.join(dir, file)).toString('base64')])
}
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
    assert.equal(await page.locator('input[type=file]').count(), 0)
    await page.evaluate(
      (files) => {
        window.opened = []
        const mount = WebWallGL.mount
        WebWallGL.mount = (view, options) => {
          window.decodeWidth = view.clientWidth
          window.renderQuality = options.quality
          return mount(view, options)
        }
        window.showDirectoryPicker = async ({ mode }) => {
          if (mode !== 'read') throw Error('unexpected permission')
          return {
            name: 'Lake-Scene',
            kind: 'directory',
            async *values() {
              for (const [name, data] of files) {
                yield {
                  name,
                  kind: 'file',
                  getFile: async () => {
                    window.opened.push(name)
                    return new File([Uint8Array.from(atob(data), (c) => c.charCodeAt(0))], name)
                  },
                }
              }
            },
          }
        }
      },
      [...sample('Lake-Scene'), ['ignored.txt', '']],
    )
    await page.locator('#pick').click()
    await page.waitForFunction(
      () =>
        document.querySelector('#fileTitle').innerText.includes('星空') &&
        !document.querySelector('#apply').disabled,
    )
    assert.deepEqual(requests, [])
    const quality = await page.evaluate(() => ({
      decodeWidth: window.decodeWidth,
      viewport: window.innerWidth,
      drawWidth: document.querySelector('.plane canvas').width,
      pane: document.querySelector('.plane').clientWidth,
      aa: window.renderQuality.antiAliasing,
    }))
    assert.ok(quality.decodeWidth >= quality.viewport)
    assert.ok(quality.decodeWidth > quality.pane)
    assert.equal(quality.drawWidth, Math.round(quality.pane * 1.5))
    assert.equal(quality.aa, 'fxaa')
    assert.deepEqual(await page.evaluate(() => window.opened.sort()), [
      'preview.jpg',
      'project.json',
      'scene.pkg',
    ])
    await page.evaluate(() => {
      window.showDirectoryPicker = async () => {
        throw new DOMException('Cancel', 'AbortError')
      }
    })
    await page.click('#pick')
    assert.match(await page.locator('#fileTitle').innerText(), /星空/)
    assert.equal(await page.locator('#feedback.warn').count(), 0)
    await page.goto('about:blank')
    await page.setContent(
      `<style>.codex-dialog-overlay{background:rgba(0,0,0,.13)}body{margin:0}main{margin-left:100px;width:850px;height:480px;background:white} [data-app-shell-main-pane]{width:640px;height:480px} .markdown{color:rgb(32,32,32);font: bold 32px monospace}</style><div data-app-action-sidebar-project-id="A" aria-current="page" data-app-action-sidebar-project-label="project-a"></div><div data-app-action-sidebar-project-id="B" data-app-action-sidebar-project-label="project-b"></div><main data-app-shell-main-surface><div data-app-shell-main-pane><div class="markdown">MMMM</div><div style="background:#127534;width:32px;height:32px;margin:180px auto 0"></div><div contenteditable=true></div></div></main>`,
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
    await page.waitForSelector('[data-wallpaper-section]')
    assert.equal(await bg(), 'rgba(0, 0, 0, 0)')
    assert.equal(await page.locator('input[type=file]').count(), 0)
    await page.evaluate((files) => {
      window.wallpaperLibraryRequest = (payload) => {
        const { op, n } = JSON.parse(payload)
        if (op !== 'choose') return wallpaperLab.response(n, {})
        const input = wallpaperLab.requestObject(n)
        if (input.isConnected) throw Error('files reached the host form')
        const transfer = new DataTransfer()
        for (const [name, data] of files) {
          transfer.items.add(new File([Uint8Array.from(atob(data), (c) => c.charCodeAt(0))], name))
        }
        input.files = transfer.files
        wallpaperLab.response(n, { value: { paths: files.map(([name]) => 'Lake-Video/' + name) } })
      }
    }, sample('Lake-Video'))
    await page.getByText('选择壁纸文件夹').click()
    await page.waitForFunction(() => wallpaperLab.inspect().videoTime > 0)
    const alpha = page.locator('[data-wp-control=alpha]')
    await alpha.fill('100')
    await page.waitForFunction(() => wallpaperLab.inspect().alpha === '1')
    const pixels = await page.evaluate(
      async (data) => {
        const img = await createImageBitmap(await (await fetch(data)).blob())
        const canvas = document.createElement('canvas')
        canvas.width = img.width
        canvas.height = img.height
        const ctx = canvas.getContext('2d')
        ctx.drawImage(img, 0, 0)
        const rgb = (x, y) => [...ctx.getImageData(x, y, 1, 1).data].slice(0, 3)
        const letters = ctx.getImageData(100, 0, 80, 36).data
        let dark = 0
        for (let i = 0; i < letters.length; i += 4)
          if (letters[i] === 32 && letters[i + 1] === 32 && letters[i + 2] === 32) dark++
        return {
          dark,
          sidebar: rgb(70, 180),
          rightPanel: rgb(850, 180),
          center: rgb(420, 180),
          edge: rgb(110, 180),
          foreground: rgb(420, 230),
        }
      },
      'data:image/png;base64,' + (await page.screenshot()).toString('base64'),
    )
    assert.ok(pixels.dark > 50)
    assert.deepEqual(pixels.foreground, [18, 117, 52])
    assert.deepEqual(pixels.sidebar, [255, 255, 255])
    assert.deepEqual(pixels.rightPanel, pixels.sidebar)
    assert.notDeepEqual(pixels.center, pixels.sidebar)
    assert.notDeepEqual(pixels.edge, pixels.sidebar)
    console.log('100% opacity foreground and background', pixels)
    await alpha.fill('64')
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
      document.body.insertAdjacentHTML(
        'beforeend',
        '<div data-app-action-sidebar-project-list-id="B"><div data-app-action-sidebar-thread-active="true"></div></div>',
      )
    })
    await page.waitForFunction(
      () => wallpaperLab.inspect().key === 'B' && !wallpaperLab.inspect().type,
    )
    await launch('b')
    await page.waitForSelector('[data-wallpaper-section]')
    assert.equal(await bg(), 'rgba(0, 0, 0, 0)')
    await page.evaluate(() => document.querySelector('#modal').remove())
    await page.waitForFunction(() => !wallpaperLab.inspect().edit)
    await launch('b', '确认移除项目')
    assert.notEqual(await bg(), 'rgba(0, 0, 0, 0)')
    assert.equal(await page.locator('[data-wallpaper-section]').count(), 0)
    await page.evaluate(() =>
      document.querySelector('[data-app-action-sidebar-project-list-id]').remove(),
    )
    await page.waitForFunction(
      () => wallpaperLab.inspect().key === 'A' && wallpaperLab.inspect().videoTime > 0,
    )
    await page.evaluate(() =>
      document.querySelector('main').setAttribute('data-app-shell-active-page', 'false'),
    )
    await page.waitForFunction(() => !wallpaperLab.inspect().layer)
    await page.evaluate(() => wallpaperLab.destroy())
    assert.equal(
      await page.locator('[data-app-shell-main-pane]').evaluate((n) => n.style.position),
      '',
    )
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
