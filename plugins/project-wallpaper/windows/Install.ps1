[CmdletBinding()]
param([switch]$CheckOnly)
$ErrorActionPreference = 'Stop'
$plugin = Split-Path -Parent $PSScriptRoot
$root = if ($env:PROJECT_WALLPAPER_HOME) { $env:PROJECT_WALLPAPER_HOME } else { Join-Path $env:LOCALAPPDATA 'ProjectWallpaper' }
$destination = Join-Path $root 'app'
$exe = Join-Path $destination 'ProjectWallpaper.exe'
$shortcut = Join-Path ([Environment]::GetFolderPath('DesktopDirectory')) 'ChatGPT.lnk'
$node = (Get-Command node.exe -CommandType Application | Select-Object -First 1).Source
$compiler = Join-Path ([Runtime.InteropServices.RuntimeEnvironment]::GetRuntimeDirectory()) 'csc.exe'
if (!(Test-Path -LiteralPath $compiler)) {
    $compiler = Join-Path $env:WINDIR 'Microsoft.NET\Framework64\v4.0.30319\csc.exe'
}
if (!(Test-Path -LiteralPath $compiler)) { throw '请安装 .NET Framework 4.8。' }

# Use the installed app's individual Windows glyph masks for sharp edges at every DPI.
function Write-WallpaperIcon([string]$path) {
    Add-Type -AssemblyName System.Drawing
    $package = Get-AppxPackage OpenAI.Codex | Select-Object -First 1
    $frames = @()
    foreach ($size in 16,20,24,30,32,36,40,44,48,60,64,72,80,96,256) {
        if (!$package) { break }
        $source = Join-Path $package.InstallLocation "assets\Square44x44Logo.targetsize-${size}_altform-unplated.png"
        if (!(Test-Path -LiteralPath $source)) { continue }
        $mask = [Drawing.Bitmap]::FromFile($source)
        $frame = New-Object Drawing.Bitmap($size,$size)
        $stream = New-Object IO.MemoryStream
        try {
            for ($y = 0; $y -lt $size; $y++) {
                for ($x = 0; $x -lt $size; $x++) {
                    $alpha = $mask.GetPixel($x,$y).A
                    if ($alpha -eq 0) { continue }
                    $frame.SetPixel($x,$y,[Drawing.Color]::FromArgb($alpha,41,174,242))
                }
            }
            $frame.Save($stream, [Drawing.Imaging.ImageFormat]::Png)
            $frames += [pscustomobject]@{ Size=$size; Bytes=$stream.ToArray() }
        } finally { $mask.Dispose(); $frame.Dispose(); $stream.Dispose() }
    }
    if (!$frames.Count) {
        $fallback = Join-Path $plugin 'assets\icon.png'
        $image = [Drawing.Bitmap]::FromFile($fallback)
        try {
            $frames += [pscustomobject]@{ Size=$image.Width; Bytes=[IO.File]::ReadAllBytes($fallback) }
        } finally { $image.Dispose() }
    }
    $out = New-Object IO.BinaryWriter([IO.File]::Create($path))
    try {
        $out.Write([uint16]0)
        $out.Write([uint16]1)
        $out.Write([uint16]$frames.Count)
        $offset = 6 + 16 * $frames.Count
        foreach ($frame in $frames) {
            $out.Write([byte]($frame.Size % 256))
            $out.Write([byte]($frame.Size % 256))
            $out.Write([uint16]0)
            $out.Write([uint16]1)
            $out.Write([uint16]32)
            $out.Write([uint32]$frame.Bytes.Length)
            $out.Write([uint32]$offset)
            $offset += $frame.Bytes.Length
        }
        foreach ($frame in $frames) { $out.Write([byte[]]$frame.Bytes) }
    } finally { $out.Dispose() }
}

$legacy = $null
if (!$CheckOnly) {
    $shell = New-Object -ComObject WScript.Shell
    $link = $shell.CreateShortcut($shortcut)
    if ((Test-Path -LiteralPath $shortcut) -and $link.TargetPath -ne $exe) {
        # A previous install run from the Store app can be redirected into its package cache.
        $package = Get-AppxPackage OpenAI.Codex | Select-Object -First 1
        if ($package -and !$env:PROJECT_WALLPAPER_HOME) {
            $legacy = Join-Path $env:LOCALAPPDATA ("Packages\" + $package.PackageFamilyName + "\LocalCache\Local\ProjectWallpaper")
        }
        if (!$legacy -or $link.TargetPath -ne (Join-Path $legacy 'app\ProjectWallpaper.exe') -or
            !(Test-Path -LiteralPath (Join-Path $legacy 'app\plugin.json')) -or
            (Get-Content -Encoding UTF8 -Raw -LiteralPath (Join-Path $legacy 'app\plugin.json') | ConvertFrom-Json).name -ne 'project-wallpaper') {
            throw "桌面已有同名快捷方式，已保留原文件：$shortcut"
        }
    }
}
[void][IO.Directory]::CreateDirectory($destination)
$icon = Join-Path $destination 'ChatGPT-Sky.ico'
Write-WallpaperIcon $icon
& $compiler /nologo /target:winexe /optimize+ /codepage:65001 /reference:System.Management.dll /reference:System.Windows.Forms.dll "/win32icon:$icon" "/out:$exe" (Join-Path $PSScriptRoot 'Entry.cs') (Join-Path $plugin 'desktop\FolderPicker.cs')
if ($LASTEXITCODE -ne 0) { throw '无法编译桌面入口。' }
foreach ($part in 'desktop','vendor','LICENSE','THIRD-PARTY.txt','plugin.json') {
    Copy-Item -LiteralPath (Join-Path $plugin $part) -Destination $destination -Recurse -Force
}
[IO.File]::WriteAllText((Join-Path $destination 'node-path.txt'),$node)
$check = Start-Process -FilePath $exe -ArgumentList '--check' -Wait -PassThru -WindowStyle Hidden
if ($check.ExitCode -ne 0) { throw '未通过桌面入口检查，请确认已安装 ChatGPT 和 Node.js。' }
if ($CheckOnly) { Write-Output $exe; return }
if ($legacy) {
    & $node (Join-Path $PSScriptRoot 'migrate.mjs') $legacy $root
    if ($LASTEXITCODE -ne 0) { throw '原壁纸配置未能合并，已保留原快捷方式。' }
}
$link.TargetPath = $exe
$link.WorkingDirectory = $destination
$link.IconLocation = "$icon,0"
$link.Arguments = ''
$link.Description = '使用 Project Wallpaper 和本机私有管道打开 ChatGPT'
$link.Save()
Write-Output $shortcut
