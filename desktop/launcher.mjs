import { appendFileSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { getConfig } from './config.mjs'
import { connectDesktop } from './connection.mjs'

const config = getConfig()
const isolated = process.argv.includes('--isolated')
const root = isolated ? join(config.root, 'test') : config.root
mkdirSync(root, { recursive: true, mode: 0o700 })
function log(message) {
  try {
    appendFileSync(join(root, 'desktop.log'), new Date().toISOString() + ' ' + message + '\n')
  } catch (e) {
    console.error('日志写入失败', e.message)
  }
}
let ready = false
function report(message, error = false) {
  log(message)
  if (error) console.error(message)
  else console.log(message)
}
if (process.argv.includes('--check')) {
  console.log('已找到 ChatGPT。启动模块可用。')
} else {
  const { child } = connectDesktop({
    ...config,
    root,
    isolated,
    onReady() {
      if (ready) return
      ready = true
      report('项目壁纸已连接。可在创建本地项目或打开「项目设置」时选择壁纸。')
    },
    onError(error) {
      log('壁纸组件 ' + error.message)
      console.error(error.message)
    },
  })
  child.once('error', (e) => {
    report('ChatGPT 启动失败，' + e.message, true)
    process.exitCode = 1
  })
  child.once('exit', (code, signal) => {
    if (!ready) {
      report(
        '项目壁纸未连接，客户端已退出（' +
          (signal ?? code) +
          '）。请先完全退出当前 ChatGPT 再打开。',
        true,
      )
      process.exitCode = 1
    } else log('客户端已退出。')
  })
  log(isolated ? '正在进行隔离测试。' : '正在打开 ChatGPT。')
}
