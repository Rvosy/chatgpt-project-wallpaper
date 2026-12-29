import { constants, copyFileSync, existsSync } from 'node:fs'
import { join, normalize } from 'node:path'
import { loadProjects, writeProjects } from '../desktop/library.mjs'

// Run only when replacing our own Store-redirected shortcut. Never reactivate a
// removed wallpaper or let a stale preset replace a user's more recent edits.
const [from, to] = process.argv.slice(2)
const file = join(to, 'wallpapers.json')
const projects = loadProjects(file)
const key = (path) => normalize(path).toLowerCase()
let changed = false
for (const old of loadProjects(join(from, 'wallpapers.json'))) {
  const current = projects.find((p) => p.id === old.id)
  if (!current) {
    projects.push(old)
    changed = true
    continue
  }
  const folders = new Set(current.items.map((item) => key(item.folder)))
  for (const item of old.items) {
    if (folders.has(key(item.folder))) continue
    current.items.push(item)
    folders.add(key(item.folder))
    changed = true
  }
}
if (changed) {
  if (existsSync(file)) {
    const backup = join(to, 'wallpapers.before-import-' + Date.now() + '.json')
    copyFileSync(file, backup, constants.COPYFILE_EXCL)
  }
  writeProjects(file, projects)
  console.log('已合并原有壁纸配置，保留当前项目设置。')
}
