import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  writeFileSync,
  readdirSync,
  statSync,
} from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const repo = dirname(dirname(fileURLToPath(import.meta.url)))
process.chdir(repo)
const dist = resolve('dist'),
  tools = join(dist, 'tools')
mkdirSync(tools, { recursive: true })
const build = mkdtempSync(join(dist, 'build-'))
const stage = join(build, 'payload')
const version = JSON.parse(readFileSync('package.json', 'utf8')).version
function run(exe, ...args) {
  execFileSync(exe, args, { stdio: 'inherit' })
}
function fetchTool(url, sha) {
  const file = join(tools, url.split('/').at(-1))
  if (!existsSync(file))
    run(
      process.platform === 'win32' ? 'curl.exe' : 'curl',
      '--fail',
      '--silent',
      '--show-error',
      '--location',
      '--retry',
      '3',
      '--output',
      file,
      url,
    )
  if (createHash('sha256').update(readFileSync(file)).digest('hex') !== sha)
    throw Error('SHA-256 校验失败 ' + file)
  return file
}

const node = '24.24.0'
const checksums = {
  'win-x64': '97cde0e6f2bfc44422cdb37ea507ca06f257b8bd70852ee532d44684e46561fc',
  'darwin-arm64': 'a729e07b7a04780eaf657544ab0a6d6c25a64a06f835cbc4caf50d9fe4126e14',
  'darwin-x64': '584e8ea7a28ae61bd74d550c23883026b6febf7c0def35588a0ff62128875272',
}
function runtime(platform) {
  const dir = 'node-v' + node + '-' + platform
  const win = platform === 'win-x64'
  const archive = fetchTool(
    'https://nodejs.org/dist/v' + node + '/' + dir + (win ? '.zip' : '.tar.gz'),
    checksums[platform],
  )
  const exe = dir + (win ? '/node.exe' : '/bin/node')
  run(win ? 'tar.exe' : 'tar', '-xf', archive, '-C', build, exe, dir + '/LICENSE')
  cpSync(join(build, dir, 'LICENSE'), join(stage, 'NODE-LICENSE.txt'))
  return join(build, exe)
}

// Only ship runtime files. Never copy user state or the checkout.
for (const path of [
  'PRIVACY.md',
  'LICENSE',
  'THIRD-PARTY.txt',
  'desktop',
  'vendor',
  'samples/Lake-Scene',
  'samples/Lake-Video',
]) {
  cpSync(path, join(stage, path), { recursive: true })
}
writeFileSync(join(stage, 'version.txt'), version + '\n')
console.log('Payload: ' + stage)
if (process.platform === 'win32') {
  cpSync('packaging/windows/setup.mjs', join(stage, 'setup.mjs'))
  cpSync(runtime('win-x64'), join(stage, 'node.exe'))
  const compiler = join(process.env.WINDIR, 'Microsoft.NET/Framework64/v4.0.30319/csc.exe')
  const png = readFileSync('assets/icon.png')
  const ico = Buffer.from('00000100010000000000010020000000000016000000', 'hex')
  ico[6] = png.readUInt32BE(16) % 256
  ico[7] = png.readUInt32BE(20) % 256
  ico.writeUInt32LE(png.length, 14)
  const icon = join(build, 'icon.ico')
  writeFileSync(icon, Buffer.concat([ico, png]))
  run(
    compiler,
    '/nologo',
    '/target:winexe',
    '/optimize+',
    '/codepage:65001',
    '/reference:System.Management.dll',
    '/reference:System.Drawing.dll',
    '/reference:System.Windows.Forms.dll',
    '/reference:Microsoft.CSharp.dll',
    '/win32icon:' + icon,
    '/out:' + join(stage, 'ProjectWallpaper.exe'),
    resolve('packaging/windows/Entry.cs'),
    resolve('desktop/FolderPicker.cs'),
    resolve('packaging/windows/Links.cs'),
  )
  const files = readdirSync(stage, { recursive: true }).sort((a, b) => b.length - a.length)
  writeFileSync(
    join(build, 'uninstall-files.nsh'),
    files
      .map(
        (f) =>
          (statSync(join(stage, f)).isDirectory() ? 'RMDir' : 'Delete') + ' "$INSTDIR\\' + f + '"',
      )
      .join('\n') + '\n',
  )
  const nsis = fetchTool(
    'https://downloads.sourceforge.net/project/nsis/NSIS%203/3.13/nsis-3.13.zip',
    'ba63dffc4410ee89193e1cb5a41989991bd77c61068da17e3156d136b7b0b3d8',
  )
  run('tar.exe', '-xf', nsis, '-C', build)
  run(
    join(build, 'nsis-3.13/makensis.exe'),
    '/V3',
    '/INPUTCHARSET',
    'UTF8',
    '/DBUILD=' + build,
    '/DVERSION=' + version,
    '/DOUTPUT=' + join(dist, 'Project-Wallpaper-Setup.exe'),
    resolve('packaging/windows/setup.nsi'),
  )
} else if (process.platform === 'darwin') {
  const arm = runtime('darwin-arm64'),
    intel = runtime('darwin-x64')
  run(
    '/bin/bash',
    'packaging/macos/build.sh',
    build,
    version,
    arm,
    intel,
    join(dist, 'Project-Wallpaper-macOS.dmg'),
  )
} else throw Error('请在 Windows 或 macOS 构建安装包。')
