# Use only a disposable GitHub-hosted runner. Never replace a developer's shortcuts or profile.
$ErrorActionPreference = 'Stop'
if ($env:GITHUB_ACTIONS -ne 'true' -or $env:RUNNER_ENVIRONMENT -ne 'github-hosted') {
    throw 'This installation test needs a fresh hosted runner.'
}
$root = Join-Path $env:LOCALAPPDATA 'ProjectWallpaper'
$dir = Join-Path $env:LOCALAPPDATA 'Programs\Project Wallpaper'
$shortcut = Join-Path ([Environment]::GetFolderPath('DesktopDirectory')) 'ChatGPT.lnk'
$menu = Join-Path ([Environment]::GetFolderPath('Programs')) 'Project Wallpaper\ChatGPT.lnk'
$reg = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\Rvosy.ProjectWallpaper'
$installer = (Resolve-Path 'dist/Project-Wallpaper-Setup.exe').Path
$exe = Join-Path $dir 'ProjectWallpaper.exe'
foreach ($path in $root,$dir,$shortcut,$menu,$reg) {
    if (Test-Path -LiteralPath $path) { throw "Not a fresh machine: $path" }
}
# --check tests client discovery and the bridge modules without opening any GUI.
$env:CHATGPT_PATH = (Get-Command notepad.exe).Source
function Invoke-PackageCheck([string]$file,[string]$argument) {
    $test = Start-Process -FilePath $file -ArgumentList $argument -WindowStyle Hidden -Wait -PassThru
    if ($test.ExitCode -ne 0) { throw "$file exited with $($test.ExitCode)" }
}
$shell = New-Object -ComObject WScript.Shell
function Test-WallpaperEntry([string]$path) {
    if (!(Test-Path -LiteralPath $path) -or $shell.CreateShortcut($path).TargetPath -ne $exe) {
        Get-Content (Join-Path $root 'setup.log') -ErrorAction SilentlyContinue
        throw "Missing entry $path"
    }
    Invoke-PackageCheck $exe '--check'
    if ((Get-ItemProperty $reg).DisplayVersion -ne (Get-Content -Raw 'package.json' | ConvertFrom-Json).version) { throw 'Wrong installer version' }
}
Invoke-PackageCheck $installer '/S'
Test-WallpaperEntry $shortcut
if (Test-Path $menu) { throw 'Duplicate entry' }
& (Join-Path $dir 'node.exe') tests/payload.mjs $dir
if ($LASTEXITCODE -ne 0) { throw 'Packaged runtime failed' }
$config = Join-Path $root 'wallpapers.json'
[IO.File]::WriteAllText($config,'{"version":1,"projects":[{"id":"mine","current":null,"items":[]}]}')
$hash = (Get-FileHash $config).Hash
Invoke-PackageCheck $installer '/S'
Test-WallpaperEntry $shortcut
if ($hash -ne (Get-FileHash $config).Hash) { throw 'Upgrade changed user settings' }
Invoke-PackageCheck (Join-Path $dir 'Uninstall.exe') '/S'
foreach ($path in $shortcut,$reg,$exe,(Join-Path $dir 'node.exe')) {
    if (Test-Path -LiteralPath $path) { throw "Did not remove $path" }
}
if ($hash -ne (Get-FileHash $config).Hash) { throw 'Uninstall changed user settings' }
$other = $shell.CreateShortcut($shortcut)
$other.TargetPath = $env:CHATGPT_PATH
$other.Save()
Invoke-PackageCheck $installer '/S'
Test-WallpaperEntry $menu
Invoke-PackageCheck (Join-Path $dir 'Uninstall.exe') '/S'
if ((Test-Path -LiteralPath $menu) -or $shell.CreateShortcut($shortcut).TargetPath -ne $env:CHATGPT_PATH) { throw 'Shortcut ownership failed' }
# A 0.6.x shortcut may point to the old manual installation in the data directory.
$legacy = (New-Item -ItemType Directory -Path (Join-Path $root 'app')).FullName
[IO.File]::WriteAllText((Join-Path $legacy 'plugin.json'),'{"name":"project-wallpaper","version":"0.6.1"}')
$old = $shell.CreateShortcut($shortcut)
$old.TargetPath = Join-Path $legacy 'ProjectWallpaper.exe'
$old.Save()
Invoke-PackageCheck $installer '/S'
Test-WallpaperEntry $shortcut
if ((Test-Path -LiteralPath $menu) -or $hash -ne (Get-FileHash $config).Hash) { throw 'Legacy upgrade failed' }
Invoke-PackageCheck (Join-Path $dir 'Uninstall.exe') '/S'
Write-Output 'Windows install, single entry, upgrade, uninstall, name conflict, legacy migration, preserved settings OK'
