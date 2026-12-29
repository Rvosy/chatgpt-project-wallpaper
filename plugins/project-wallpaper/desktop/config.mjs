import { isAbsolute, join } from 'node:path'
import { homedir } from 'node:os'
import { existsSync } from 'node:fs'
import { execFileSync } from 'node:child_process'

function storeClient() {
  try {
    const dir = execFileSync(
      'powershell.exe',
      [
        '-NoProfile',
        '-NonInteractive',
        '-Command',
        '[Console]::OutputEncoding=[Text.Encoding]::UTF8; (Get-AppxPackage OpenAI.Codex).InstallLocation',
      ],
      { encoding: 'utf8', windowsHide: true },
    ).trim()
    if (dir) return join(dir, 'app', 'ChatGPT.exe')
  } catch (e) {
    console.warn('无法查询 Microsoft Store 版 ChatGPT', e.message)
  }
}

export function wallpaperRoot(env = process.env, platform = process.platform) {
  const base =
    platform === 'win32' ? env.LOCALAPPDATA : join(homedir(), 'Library', 'Application Support')
  const root = env.PROJECT_WALLPAPER_HOME || (base && join(base, 'ProjectWallpaper'))
  if (!root || !isAbsolute(root))
    throw Error('请将 PROJECT_WALLPAPER_HOME 设为独立数据目录的绝对路径。')
  return root
}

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
  const app =
    [env.CHATGPT_PATH, ...candidates].find((p) => p && isAbsolute(p) && existsSync(p)) ||
    (win && storeClient())
  if (!app || !isAbsolute(app) || !existsSync(app))
    throw Error('找不到桌面程序。请将 CHATGPT_PATH 设为 ChatGPT 可执行文件的绝对路径。')
  return { app, root: wallpaperRoot(env, platform) }
}

// The desktop client owns profile selection. Only test runs override its paths.
export function launchOptions(root, isolated, env = process.env) {
  const args = ['--remote-debugging-pipe']
  if (!isolated) return { args, env }
  const profile = join(root, 'profile')
  const testEnv = Object.fromEntries(
    Object.entries(env).filter(([key]) =>
      /^(?:HOME|SHELL|USER|LOGNAME|LANG|LC_ALL|TMPDIR|PATH|SystemRoot|USERPROFILE|LOCALAPPDATA|APPDATA|ProgramFiles(?:\(x86\))?|ProgramData|TEMP|TMP|ComSpec|WINDIR|SystemDrive|PATHEXT|OS|USERNAME|USERDOMAIN)$/i.test(
        key,
      ),
    ),
  )
  args.push('--user-data-dir=' + profile)
  return {
    args,
    env: {
      ...testEnv,
      CODEX_ELECTRON_START_IN_BACKGROUND: '1',
      CODEX_ELECTRON_USER_DATA_PATH: profile,
      CODEX_HOME: join(root, 'codex'),
    },
  }
}
