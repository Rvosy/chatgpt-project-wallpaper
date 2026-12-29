import { createInterface } from 'node:readline'
import { fileURLToPath } from 'node:url'
import { realpath, stat, readFile } from 'node:fs/promises'
import { isAbsolute, relative, resolve, sep } from 'node:path'
import { execFile, spawn } from 'node:child_process'
import { promisify } from 'node:util'
import { getConfig } from './desktop/config.mjs'
const { version } = JSON.parse(await readFile(new URL('./plugin.json', import.meta.url)))
const tools = [
  {
    name: 'launch_wallpaper',
    title: '启动独立壁纸窗口',
    description:
      '仅在用户明确要求启动时运行本机 ChatGPT 独立实例。使用私有调试管道加载项目设置和背景。不会修改正在运行的主窗口。',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    annotations: { destructiveHint: false, openWorldHint: false },
  },
  {
    name: 'inspect_wallpaper',
    description:
      '检查用户指定的单张 Wallpaper Engine 壁纸目录。仅返回类型、资源状态和入口信息，不读取聊天内容。',
    inputSchema: {
      type: 'object',
      properties: { folder: { type: 'string', description: '含 project.json 的本机绝对目录' } },
      required: ['folder'],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true, openWorldHint: false },
  },
  {
    name: 'open_preview',
    title: '打开离线预览',
    description:
      '用户要求预览时，在默认浏览器打开本地离线壁纸预览器。由用户选择目录，项目绑定仅在此页面模拟。',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    annotations: { destructiveHint: false, openWorldHint: false },
  },
]
async function inspect(folder) {
  if (typeof folder !== 'string' || !isAbsolute(folder)) throw Error('请指定壁纸文件夹的绝对路径。')
  const root = await realpath(folder)
  function inside(p) {
    const s = relative(root, p)
    if (s === '..' || s.startsWith('..' + sep) || isAbsolute(s))
      throw Error('资源超出所选壁纸目录。')
  }
  async function file(name) {
    if (typeof name !== 'string' || !name) return null
    const p = resolve(root, name.replaceAll('\\', '/'))
    inside(p)
    try {
      const actual = await realpath(p)
      inside(actual)
      return (await stat(actual)).isFile() ? actual : null
    } catch (e) {
      if (e.code === 'ENOENT') return null
      throw e
    }
  }
  const meta = await file('project.json')
  if (!meta) throw Error('所选文件夹缺少 project.json')
  const m = JSON.parse((await readFile(meta, 'utf8')).replace(/^\uFEFF/, '')),
    type = String(m?.type || '')
      .trim()
      .toLowerCase()
  if (!['video', 'scene'].includes(type)) throw Error('仅支持 Video 和 Scene')
  const candidates =
    type === 'scene'
      ? [
          m.file,
          'scene.pkg',
          'scenes/scene.pkg',
          'gifscene.pkg',
          m.file,
          'scene.json',
          'scenes/scene.json',
          'gifscene.json',
        ]
      : [m.file]
  for (const [i, name] of candidates.entries()) {
    if (typeof name !== 'string' || name.toLowerCase() === 'project.json') continue
    const kind = type === 'video' ? 'video' : i < 4 ? 'pkg' : 'loose'
    if (
      !{ video: /\.(mp4|webm|mov|m4v|avi|wmv|mkv|ogv)$/i, pkg: /\.pkg$/i, loose: /\.json$/i }[
        kind
      ].test(name)
    )
      continue
    const entry = await file(name)
    if (entry)
      return { type, kind, entry: name, sizeBytes: (await stat(entry)).size, playbackTested: false }
  }
  throw Error('未找到可识别的壁纸入口，请检查 project.json 和资源文件。')
}
async function invoke({ name, arguments: args }) {
  if (name === 'inspect_wallpaper') return inspect(args?.folder)
  if (name === 'launch_wallpaper') {
    getConfig()
    const launcher = fileURLToPath(new URL('./desktop/launcher.mjs', import.meta.url))
    const child = spawn(process.execPath, [launcher], {
      stdio: 'ignore',
      detached: true,
      windowsHide: true,
    })
    await new Promise((ok, fail) => {
      child.once('error', fail)
      child.once('spawn', ok)
    })
    child.unref()
    return '已请求启动独立窗口。在左侧项目菜单打开「本地项目设置」→「项目壁纸」。如果窗口未出现，可直接运行插件目录中的启动脚本查看报错。'
  }
  if (name !== 'open_preview') throw Error('未知工具')
  const p = fileURLToPath(new URL('preview/index.html', import.meta.url))
  if (process.platform === 'darwin') await promisify(execFile)('/usr/bin/open', [p])
  else if (process.platform === 'win32')
    await promisify(execFile)('rundll32.exe', ['url.dll,FileProtocolHandler', p])
  else throw Error('预览启动入口仅面向 macOS 和 Windows。')
  return '已请求系统打开本地预览页。选择含 project.json 的单张壁纸文件夹即可预览。'
}
for await (const line of createInterface({ input: process.stdin })) {
  let req
  try {
    req = JSON.parse(line)
  } catch {
    console.log(
      JSON.stringify({
        jsonrpc: '2.0',
        id: null,
        error: { code: -32700, message: 'Invalid JSON' },
      }),
    )
    continue
  }
  const { method, id, params } = req || {}
  if (id === undefined) continue
  const response = { jsonrpc: '2.0', id }
  if (method === 'initialize')
    response.result = {
      protocolVersion: params?.protocolVersion || '2025-06-18',
      capabilities: { tools: {} },
      serverInfo: { name: 'project-wallpaper', version },
    }
  else if (method === 'tools/list') response.result = { tools }
  else if (method === 'ping') response.result = {}
  else if (method === 'tools/call') {
    try {
      const value = await invoke(params)
      response.result = {
        content: [
          { type: 'text', text: typeof value === 'string' ? value : JSON.stringify(value) },
        ],
      }
    } catch (e) {
      response.result = { isError: true, content: [{ type: 'text', text: e.message }] }
    }
  } else response.error = { code: -32601, message: 'Method not found' }
  console.log(JSON.stringify(response))
}
