import { createInterface } from 'node:readline'
import { fileURLToPath } from 'node:url'
import { readFile } from 'node:fs/promises'
import { inspect } from './desktop/inspect.mjs'
import { execFile, fork } from 'node:child_process'
import { promisify } from 'node:util'
import { getConfig } from './desktop/config.mjs'
const { version } = JSON.parse(await readFile(new URL('./plugin.json', import.meta.url)))
const mac = process.platform === 'darwin'
const tools = [
  {
    name: 'project_wallpaper',
    title: '项目壁纸',
    description:
      '查看或修改当前 ChatGPT 本地项目的壁纸。仅在用户要求修改时传入文件夹、播放设置或移除选项。省略这些选项可查状态。',
    inputSchema: {
      type: 'object',
      properties: {
        project: { type: 'string', description: '本地项目名称或 ID，默认使用当前项目' },
        folder: { type: 'string', description: '直接包含 project.json 的壁纸文件夹绝对路径' },
        alpha: { type: 'integer', minimum: 0, maximum: 100, description: '不透明度百分比' },
        fit: { type: 'string', enum: ['cover', 'contain', 'stretch'] },
        paused: { type: 'boolean' },
        remove: { type: 'boolean', description: '解除本项目的壁纸绑定，保留源文件' },
      },
      additionalProperties: false,
    },
    annotations: { destructiveHint: false, openWorldHint: false },
  },
  ...(mac
    ? [
        {
          name: 'launch_wallpaper',
          title: '在 ChatGPT 主窗口启用项目壁纸',
          description:
            '仅在用户明确要求时，用私有调试管道启动使用原账号和项目的 ChatGPT。普通窗口已运行时需先完全退出，再从壁纸启动器打开。',
          inputSchema: { type: 'object', properties: {}, additionalProperties: false },
          annotations: { destructiveHint: false, openWorldHint: false },
        },
      ]
    : []),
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
async function invoke({ name, arguments: args }) {
  if (name === 'inspect_wallpaper') return inspect(args?.folder)
  if (name === 'project_wallpaper') {
    const { configure } = await import('./desktop/projects.mjs')
    return configure(args ?? {})
  }
  if (mac && name === 'launch_wallpaper') {
    getConfig()
    const launcher = fileURLToPath(new URL('./desktop/launcher.mjs', import.meta.url))
    const start = fileURLToPath(new URL('Start.command', import.meta.url))
    const child = fork(launcher, [], {
      stdio: ['ignore', 'ignore', 'inherit', 'ipc'],
      detached: true,
      windowsHide: true,
    })
    try {
      return await new Promise((ok, fail) => {
        child.once('error', fail)
        child.once('exit', (code) => fail(Error('启动器提前退出，退出码 ' + code)))
        child.once('message', ({ message, error }) => (error ? fail(Error(message)) : ok(message)))
      })
    } catch (e) {
      throw Error(e.message + ' 启动入口：' + start)
    } finally {
      child.unref()
    }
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
