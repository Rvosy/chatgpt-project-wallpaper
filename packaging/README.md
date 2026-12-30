# 构建项目壁纸扩展

使用 Node.js 24、Chrome 和系统构建工具。在仓库根目录执行以下命令。

```sh
npm ci --ignore-scripts
npm run check
npm run package
```

- Windows x64 需要 .NET Framework 4.8 的 C# 编译器。构建脚本下载并校验 NSIS，在 `dist/Project-Wallpaper-Setup.exe` 生成当前用户安装包。安装目录是 `%LOCALAPPDATA%\Programs\Project Wallpaper`。卸载清单由打包文件逐项生成，保留个人配置和其他程序的快捷方式。
- macOS 需要 Xcode 命令行工具。在 `dist/Project-Wallpaper-macOS.dmg` 生成通用应用。脚本合并 arm64 与 x86_64 的启动程序和运行环境，本地签名后校验应用、创建并只读挂载磁盘映像，再从中运行启动检查。
- [build.mjs](build.mjs) 固定运行环境版本和各平台下载包的 SHA-256。更换版本时须对照 Node.js 官方发行清单更新全部校验值。运行环境的许可证随包分发。

## 验收

[发布前检查](../.github/workflows/test.yml) 先运行单元测试和 Chrome 界面测试。通过后，两个平台各自运行单元测试、打包并读取成品。Windows 安装测试仅在全新 GitHub 托管环境执行，覆盖安装、升级、卸载、已有同名入口和旧快捷方式迁移。检查流程使用替代路径进行客户端发现测试，不会登录 ChatGPT。

| 测试 | 覆盖行为 |
| --- | --- |
| [dialogs.mjs](../tests/dialogs.mjs) | 项目设置、来源上传区隔离、折叠的本地文件夹、进入高级设置后返回、原生保存置灰、创建与取消、同名项目 |
| [layer.cjs](../tests/layer.cjs) | 编辑项目、确认弹窗隔离、背景边界、不透明度 100% 时的前景像素 |
| [scene.mjs](../tests/scene.mjs) | 本地选取、素材范围、缩放与高分屏、场景参数、跨项目切换、重新加载 |
| [payload.mjs](../tests/payload.mjs) | 包内运行环境、版本、两张示例、配置恢复和分发内容 |

在已安装官方客户端的开发机运行 `npm run test:desktop`，会以临时用户目录打开隔离测试实例，验证页面连接、视频、动态场景和模拟表单，退出后清理。需要交互检查时运行 `npm run test:isolated`，测试数据保留在壁纸数据目录的 `test` 下。

## 发布

从通过检查的主分支提交取回两个构建产物，核对 `package.json`、安装包和标签版本。保留固定的下载文件名，生成 `SHA256SUMS.txt`。将这三个文件上传到同一版本的 GitHub Release，发布后重新下载并比对校验值。
