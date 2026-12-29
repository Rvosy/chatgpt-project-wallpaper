import { execFile } from 'node:child_process'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { fileURLToPath } from 'node:url'

const run = promisify(execFile)
const windows = `
  $ErrorActionPreference = 'Stop'
  [Console]::OutputEncoding = [Text.UTF8Encoding]::new($false)
  Add-Type -TypeDefinition (Get-Content -LiteralPath $env:WP_PICKER -Encoding UTF8 -Raw)
  [Console]::Write([WallpaperFolderPicker]::Choose([int]$env:WP_CLIENT, $env:WP_INITIAL))
`
const mac = `
  on run argv
    try
      set promptText to "选择壁纸文件夹"
      if (count of argv) > 0 then
        try
          set startFolder to (POSIX file (item 1 of argv)) as alias
        on error
          set startFolder to missing value
        end try
      else
        set startFolder to missing value
      end if
      if startFolder is missing value then
        set picked to choose folder with prompt promptText
      else
        set picked to choose folder with prompt promptText default location startFolder
      end if
      return POSIX path of picked
    on error number -128
      return ""
    end try
  end run
`

// Paths are data, never shell/AppleScript source. The renderer cannot supply a path.
export async function chooseFolder({ client, initial, signal }) {
  if (process.platform === 'win32') {
    const launcher = fileURLToPath(new URL('../ProjectWallpaper.exe', import.meta.url))
    const options = {
      windowsHide: true,
      signal,
      env: {
        ...process.env,
        WP_CLIENT: String(client || 0),
        WP_INITIAL: initial || '',
      },
    }
    // Installed builds have the picker compiled in. Running directly from
    // source uses the same C# class via Windows PowerShell.
    const { stdout } = existsSync(launcher)
      ? await run(launcher, ['--pick-folder'], options)
      : await run(
          join(process.env.SystemRoot, 'System32/WindowsPowerShell/v1.0/powershell.exe'),
          ['-NoProfile', '-NonInteractive', '-STA', '-Command', windows],
          {
            ...options,
            env: {
              ...options.env,
              WP_PICKER: fileURLToPath(new URL('./FolderPicker.cs', import.meta.url)),
            },
          },
        )
    return stdout || null
  }
  if (process.platform === 'darwin') {
    const { stdout } = await run('/usr/bin/osascript', ['-e', mac, ...(initial ? [initial] : [])], {
      signal,
    })
    return stdout.replace(/\r?\n$/, '') || null
  }
  throw Error('请选择 Windows 或 macOS 桌面客户端。')
}
