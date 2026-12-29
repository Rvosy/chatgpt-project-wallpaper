<div align="center">
  <img src="plugins/project-wallpaper/assets/icon.png" width="76" alt="">
  <h1>Project Wallpaper</h1>
  <p>让 ChatGPT 桌面端的本地项目各自拥有动态背景。</p>
  <p>Per-project video and Wallpaper Engine scene backgrounds for ChatGPT Desktop.</p>
  <a href="https://github.com/Rvosy/chatgpt-project-wallpaper/releases">下载预发布版</a> ·
  <a href="#插件安装">插件安装</a> ·
  <a href="PRIVACY.md">隐私与权限</a> ·
  <a href="https://github.com/Rvosy/chatgpt-project-wallpaper/issues">反馈问题</a>
</div>

## 项目设置

Windows 和 macOS 共用页面内的背景和设置。普通插件安装只提供工具。显示壁纸需要在客户端启动时连接私有调试管道。已有窗口未连接时保留原生背景，壁纸设置仍会保存。

1. 从左侧本地项目的「…」打开「本地项目设置」。在「编辑项目」的「源文件夹」下找到「项目壁纸」。
2. 在系统文件夹选择器里选中直接包含 `project.json` 的单张壁纸目录。壁纸留在本机，无需上传。仓库的 `samples/Lake-Scene` 和 `samples/Lake-Video` 可用于试用。
3. 调整参数时可在当前项目预览。点底部「保存」一起提交项目和壁纸设置。点「取消」或关闭编辑框会放弃本次更改。

也可通过对话查询和保存项目绑定。网页版和云项目不支持绑定。

## 插件安装

安装 Node.js 22.14 或更新版本，并安装支持插件市场的 Codex CLI。在仓库根目录执行以下命令。

```sh
codex plugin marketplace add .
codex plugin add project-wallpaper@rvosy-wallpapers
```

## 桌面接入

桌面组件通过[私有调试管道](PRIVACY.md)加载页面背景，沿用当前账号和项目。请先保存工作并完全退出 ChatGPT。

### Windows

在仓库或发布包根目录用 Windows PowerShell 执行以下命令。

```powershell
powershell.exe -NoProfile -File .\plugins\project-wallpaper\windows\Install.ps1
```

安装程序把桌面组件放在 `%LOCALAPPDATA%\ProjectWallpaper\app`，生成名为 **ChatGPT** 的桌面快捷方式。商店版使用天蓝色图标。已有同名的其他快捷方式会保留，安装会停止。

双击桌面图标即可启动。若原客户端还在后台运行，从系统托盘退出后点「重试」。完全退出后，请继续使用天蓝色图标启动。开始菜单中的官方入口保持原样。更新桌面组件时，退出后重新运行上面的命令。安装程序识别到商店缓存里的旧入口时，会保留现有选择和参数，补回缺失的项目和壁纸副本。

### macOS

双击 [Start.command](plugins/project-wallpaper/Start.command)。也可在仓库根目录运行 `node plugins/project-wallpaper/desktop/launcher.mjs`。

<p align="center"><img src="docs/settings.png" width="640" alt="macOS 的项目壁纸设置和场景属性"></p>

## 壁纸与设置

- **视频**　读取 `project.json` 中的 `file`，静音循环播放。格式兼容性取决于客户端解码器，建议先试 H.264 MP4 或 WebM。
- **场景**　支持 `scene.pkg` 和散装场景 JSON，使用 [WebWallGL](https://github.com/oneincase/webwallgl) 渲染。桌面端和离线预览共用高分屏采样和 FXAA 抗锯齿，可调开关、滑块、颜色、选项和文本。未执行 SceneScript，部分脚本、着色器和交互效果可能缺失。无法加载时会尝试预览图。Web 和 Application 类型不受支持。
- **画面**　不透明度、暗化、模糊、填充方式和暂停对每个项目独立保存。
- **场景属性**　首次选择时读取工程声明，并从壁纸目录的单张 `config.json` 或 Steam 库的 `steamapps/common/wallpaper_engine/config.json` 匹配 `wproperties`。多屏优先正在显示该壁纸的屏幕，其次 Monitor0。未找到的参数使用工程预设或作者默认值。自定义 Steam 位置可设置 `STEAM_PATH` 指向含 `steamapps` 的目录。
- **本地副本**　保存后按项目 ID 和源目录保留副本。以后修改副本，不写回 Steam。重置参数回到初始导入值和默认画面设置，移除壁纸会解除绑定并保留副本。原壁纸文件需要留在原处。

## 更新与卸载

完全退出 ChatGPT 后可换用新版插件。要卸载插件和插件源，请运行以下命令。

```sh
codex plugin remove project-wallpaper@rvosy-wallpapers
codex plugin marketplace remove rvosy-wallpapers
```

Windows 桌面入口单独安装。完全退出客户端后，删除天蓝色桌面快捷方式和数据目录下的 `app` 子目录即可移除它。卸载插件会保留壁纸配置，具体位置和清理方法见[隐私说明](PRIVACY.md)。

## 开发与反馈

两端共用 `desktop/editor.js` 的设置控件、`desktop/player.js` 的播放器、`desktop/properties.js` 的参数处理和 `desktop/library.mjs` 的配置读写。共用 `desktop/native-layer.js` 将背景限制在聊天区，将设置插入项目编辑表单。

仅在本机测试时运行 `npm run test:desktop`。这会打开一个临时桌面实例，在独立配置里检查示例视频与场景播放，完成后关闭测试实例并清理数据。需要手动隔离测试时，在仓库根目录运行 `npm run test:isolated`，测试账号、项目和壁纸配置保存在壁纸数据目录的 `test` 子目录。

使用 Node.js 24 和 Chrome，在仓库根目录运行以下命令。

```sh
npm ci --ignore-scripts
npm run check
```

`npm test` 检查插件、资源边界和保存逻辑。`npm run test:ui` 使用本地 Chrome 测试离线预览、模拟项目编辑、前景像素、场景缩放与保存恢复。

原创代码和湖景示例采用 [MIT](LICENSE)。播放器、取色器和渲染依赖见[第三方许可](plugins/project-wallpaper/THIRD-PARTY.txt)。本项目与 OpenAI、Steam、Wallpaper Engine 无官方关联。
