import { homedir } from 'node:os'
import { existsSync } from 'node:fs'
import { isAbsolute, join } from 'node:path'

export function getConfig(env = process.env, platform = process.platform) {
  if (!['darwin', 'win32'].includes(platform))
    throw Error('目前仅支持 macOS 和 Windows 桌面客户端。')
  const win = platform === 'win32'
  const candidates = win
    ? [
        env.LOCALAPPDATA && join(env.LOCALAPPDATA, 'Programs', 'ChatGPT', 'ChatGPT.exe'),
        env.ProgramFiles && join(env.ProgramFiles, 'ChatGPT', 'ChatGPT.exe'),
      ]
    : [
        '/Applications/ChatGPT.app/Contents/MacOS/ChatGPT',
        join(homedir(), 'Applications', 'ChatGPT.app/Contents/MacOS/ChatGPT'),
      ]
  const app = env.CHATGPT_PATH || candidates.find((p) => p && existsSync(p))
  if (!app || !isAbsolute(app) || !existsSync(app))
    throw Error('找不到桌面程序。请将 CHATGPT_PATH 设为 ChatGPT 可执行文件的绝对路径。')
  const base = win ? env.LOCALAPPDATA : join(homedir(), 'Library', 'Application Support')
  const root = env.PROJECT_WALLPAPER_HOME || (base && join(base, 'ProjectWallpaper'))
  if (!root || !isAbsolute(root))
    throw Error('请将 PROJECT_WALLPAPER_HOME 设为独立数据目录的绝对路径。')
  return { app, root }
}
