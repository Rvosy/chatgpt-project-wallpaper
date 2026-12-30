// Select the local source control, never the upload control in Available sources.
const folderHeading =
  /^(?:源文件夹|来源文件夹|本地文件夹|本機資料夾|來源資料夾|本地資料夾|source folders?|local folders?)$/i
const addFolder =
  /^(?:添加文件夹|添加文件夾|新增資料夾|加入資料夾|添加本地文件夹|add (?:local )?folder)$/i
const creation =
  /^(?:(?:创建|新建|新增|建立)(?:本地|本機)?(?:项目|專案)|(?:create|new) (?:local )?project)$/i
const editTitle =
  /^(?:编辑项目|編輯專案|(?:本地)?项目设置|專案設定|edit project|(?:local )?project settings)$/i
const textOf = (node) => (node?.textContent || node?.getAttribute('aria-label') || '').trim()
function folderFields(form, knownProject) {
  for (const button of form.querySelectorAll('button:not([type=submit])')) {
    if (button.closest('[data-wallpaper-section]')) continue
    const box =
      button.closest('[class*=divide-border],[data-source-folders]') || button.parentElement
    const section = button.closest('section,[data-local-folders]')
    const group = section || (box.parentElement === form ? box : box.parentElement)
    if (
      !group ||
      !form.contains(group) ||
      group === form ||
      group.querySelector('input[type=file]')
    )
      continue
    const title = group.querySelector('h2,h3,legend,[role=heading]') || group.firstElementChild
    const marked =
      group.hasAttribute('data-local-folders') || box.hasAttribute('data-source-folders')
    const labeled = folderHeading.test(textOf(title))
    const add = addFolder.test(textOf(button)) || addFolder.test(button.getAttribute('aria-label'))
    const sourceButton =
      button.matches('button.w-full,[data-add-folder]') &&
      box.matches('[class*=divide-border],[data-source-folders]')
    if (!add && !sourceButton) continue
    if (!labeled && !marked && !(knownProject && (add || section?.querySelector('fieldset'))))
      continue
    return { group, box, add: button, title }
  }
  // The source list can collapse to its heading, removing the add button.
  for (const group of form.querySelectorAll('section,[data-local-folders]')) {
    if (group.closest('[data-wallpaper-section]') || group.querySelector('input[type=file]'))
      continue
    const title = group.querySelector('h2,h3,legend,[role=heading]')
    if (
      group.hasAttribute('data-local-folders') ||
      (folderHeading.test(textOf(title)) && group.querySelector('fieldset,button[aria-expanded]'))
    )
      return { group, title }
  }
  for (const toggle of form.querySelectorAll('fieldset button[aria-expanded]')) {
    if (
      !toggle.closest('[data-wallpaper-section]') &&
      folderHeading.test(textOf(toggle).split(/[·•]/)[0].trim())
    ) {
      const group = toggle.parentElement.parentElement
      if (group && group !== form && !group.querySelector('input[type=file]')) return { group }
    }
  }
}

function projectDialog(dialog) {
  const form = dialog.matches('form') ? dialog : dialog.querySelector('form')
  const submit = form?.querySelector('button[type=submit]')
  if (!submit) return
  const name =
    form.querySelector(
      'input#chatgpt-project-name, input[name="project-name"], input[name=projectName], input[data-project-name]',
    ) || form.querySelector('input:is([type=text],:not([type])):not([data-wallpaper-section] *)')
  const title = textOf(dialog.querySelector('h1,h2,[role=heading]'))
  if (/确认|移除|删除|归档|刪除|confirm|delete|remove|archive/i.test(title)) return
  const direct = [form, dialog, form.querySelector('[data-local-project-id]')]
    .filter(Boolean)
    .map((n) => n.dataset.localProjectId || n.dataset.projectId)
    .find(Boolean)
  if (!name && !direct) return
  const creating =
    !direct &&
    (name?.id === 'chatgpt-project-name' ||
      creation.test(title) ||
      creation.test(textOf(submit)) ||
      form.hasAttribute('data-create-project'))
  const fields = folderFields(form, !!direct || editTitle.test(title) || creating)
  const scroll =
    name?.closest('[class*=overflow-y-auto]') || form.querySelector('[class*=overflow-y-auto]')
  if (creating) {
    const selection = form.querySelector(
      '[role=radio][aria-checked=true], [role=tab][aria-selected=true], [data-variant=form] [data-state=on], button[aria-pressed=true]:not([data-wallpaper-section] *), input[type=radio]:checked',
    )
    const local = /本地项目|本機專案|local project|^local$/i
    const option = selection?.dataset.value || selection?.value || textOf(selection)
    if (/^(cloud|remote|云端项目|雲端專案|项目|專案|project)$/i.test(option)) return
    const picker = [...form.querySelectorAll('button,aside')].some(
      (n) =>
        !n.closest('[data-wallpaper-section]') &&
        /此计算机|这台电脑|本机|這部電腦|this computer|add an existing folder|^添加$|^add$/i.test(
          textOf(n),
        ),
    )
    if (
      !fields &&
      !local.test(option) &&
      !picker &&
      !form.matches('[data-project-type=local]') &&
      !local.test(title)
    )
      return
    if (form.matches('[data-project-type=cloud],[data-project-type=remote]')) return
    const body = scroll || form.querySelector('fieldset') || form
    return { dialog, form, submit, name, creating, scroll, ...fields, body }
  }
  if (!fields) return
  return { dialog, form, submit, name, direct, scroll, ...fields }
}

function placeSettings(block, layout) {
  const { group, body, form, submit, creating } = layout
  if (!creating) {
    if (group.nextElementSibling !== block) group.after(block)
  } else {
    const footer = submit.closest('footer') || submit
    const insert = body === form && footer.parentElement === form ? footer : null
    if (block.parentElement !== body || block.nextElementSibling !== insert)
      body.insertBefore(block, insert)
  }
}

const aliases = new Map(typeof initialAliases === 'undefined' ? [] : initialAliases)
const toLocal = (id) => aliases.get(id) || (id?.startsWith('g-p-') ? undefined : id)
const rowId = (row) => row?.getAttribute('data-app-action-sidebar-project-id')
const dialogProjects = new WeakMap()
function projectForDialog({ dialog, form, name, direct, creating }, target) {
  if (creating) return 'draft:' + performance.timeOrigin + ':' + ++serial
  if (direct && toLocal(direct)) return toLocal(direct)
  if (dialogProjects.has(form)) return dialogProjects.get(form)
  const label = name?.value.trim() || ''
  if (!label && !direct) return
  const matches = [...document.querySelectorAll(rows)].filter(
    (r) => r.getAttribute('data-app-action-sidebar-project-label')?.trim() === label,
  )
  const candidates = new Set(matches.map(rowId))
  const id =
    direct || (candidates.size === 1 ? rowId(matches[0]) : candidates.has(target) ? target : null)
  if (toLocal(id)) return toLocal(id)
  if (candidates.size > 1 && !id) return
  dialogProjects.set(form, null)
  request('projectByName', id || label)
    .then((found) => {
      if (disposed || !dialog.isConnected || !found) return
      if (id) aliases.set(id, found)
      dialogProjects.set(form, found)
      route()
    })
    .catch((e) => console.warn('无法读取本地项目', e.message))
}

// Creation has no stable ID yet. Bind only after a successful close and a
// matching NEW local project. The sidebar and SQLite may commit in either order.
async function finishCreation(edit, state) {
  const before = await edit.before
  if (!before) return
  if (disposed) return
  const selected = rowId(document.querySelector(rows + '[aria-current=page]'))
  const settings = wallpaperSettings(state)
  const saved = await request('create', edit.id, null, {
    name: edit.name,
    selected,
    before,
    key: state.handle,
    settings,
  })
  if (!saved) {
    console.warn('没有找到唯一的新本地项目，未保存壁纸。')
    return
  }
  if (!disposed) applySaved({ id: saved.id, item: { key: saved.key, settings } })
}
