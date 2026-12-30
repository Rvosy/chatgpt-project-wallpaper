<div align="center">
  <img src="assets/icon.png" width="72" alt="">
  <h1>Project Wallpaper</h1>
  <p>在 ChatGPT 的本地项目设置中，给每个项目选一张视频或动态场景壁纸。</p>
  <p>
    <a href="https://github.com/Rvosy/chatgpt-project-wallpaper/releases/latest/download/Project-Wallpaper-Setup.exe"><strong>下载 Windows 安装程序</strong></a>
    &nbsp; · &nbsp;
    <a href="https://github.com/Rvosy/chatgpt-project-wallpaper/releases/latest/download/Project-Wallpaper-macOS.dmg"><strong>下载 macOS 磁盘映像</strong></a>
  </p>
  <a href="https://github.com/Rvosy/chatgpt-project-wallpaper/releases/latest">版本说明与校验值</a> ·
  <a href="PRIVACY.md">隐私与权限</a> ·
  <a href="https://github.com/Rvosy/chatgpt-project-wallpaper/issues">反馈问题</a>
</div>

## 安装

先安装支持本地项目的 ChatGPT 桌面客户端，保存工作并完全退出。安装包带有运行环境和两张湖景壁纸。整个过程无需终端和开发工具。

| 系统 | 首次安装 | 以后打开 |
| --- | --- | --- |
| Windows x64 | 从系统托盘退出 ChatGPT，双击下载的 `.exe`，点「安装」。 | 用桌面上的 **ChatGPT** 打开。商店版使用天蓝色图标。如果桌面有其他同名快捷方式，新入口在开始菜单的 Project Wallpaper 文件夹。 |
| macOS | 按 ⌘Q 退出 ChatGPT，打开 `.dmg`，把 **Project Wallpaper.app** 拖到「应用程序」，保留官方 ChatGPT.app。 | 从「应用程序」打开 **Project Wallpaper.app**，也可以把它放进程序坞。 |

扩展会打开原来的 ChatGPT，沿用账号和聊天记录。完全退出后请继续使用上面的入口，直接从官方图标冷启动不会加载壁纸。

这是社区扩展。加载背景所用的本机私有调试管道具有访问客户端页面内容的权限。Windows 安装程序没有发布者签名，macOS 应用没有 Apple 开发者签名或公证，系统可能提示或阻止打开。请核对[发布来源和校验值](https://github.com/Rvosy/chatgpt-project-wallpaper/releases/latest)，按系统安全提示操作。

## 选一张壁纸

1. 打开左侧本地项目的「…」→「项目设置」，在「本地文件夹」下找到 **项目壁纸**。旧版客户端显示「编辑项目」→「源文件夹」。也可以新建项目时选择「本地项目」，在同一个表单中设置。
2. 点「试用湖景视频」或「试用湖景场景」直接预览。用自己的壁纸时，点「选择壁纸文件夹」或「更换」，选中直接包含 `project.json` 的单张 Wallpaper Engine 壁纸目录。文件留在本机。
3. 调整不透明度、暗化、模糊、画面适配或场景属性，点「保存」。只改壁纸且底部按钮置灰时，点壁纸区的「保存壁纸」。新项目点「创建项目」即可。取消或关闭会放弃尚未保存的修改。

切换项目时背景会跟着切换，重新打开会恢复上次保存的选择。当前项目直接在聊天背景中预览，创建或编辑其他项目时在表单里预览。没有设置壁纸的项目保持原来的背景。

<p align="center"><img src="docs/settings.png" width="580" alt="编辑项目中的项目壁纸、画面参数与星光颜色选择"></p>

## 常见问题

**看不到「项目壁纸」？** 确认当前是本地项目。网页版和仅有云端来源的项目不支持。若客户端仍在后台，请完全退出，再从扩展安装的入口打开。

**壁纸无法播放？** 先试内置湖景。自己的壁纸需保留原目录，移动后请重新选择。视频以静音循环播放，解码取决于客户端，推荐 H.264 MP4 或 WebM。场景支持 `scene.pkg` 和散装场景 JSON。部分特效和交互可能缺失，不能渲染时会尝试显示预览图。扩展不执行 SceneScript，不支持 Web 和 Application 壁纸。

**修改参数会影响原壁纸吗？** 首次选择场景时会尝试读取作者预设和本机 Wallpaper Engine 属性。设置按项目和壁纸目录单独保存。重置会恢复初始参数，移除只解除当前绑定，源文件不变。

## 更新与卸载

完全退出 ChatGPT 后，下载最新版覆盖安装。卸载时在 Windows「已安装的应用」中移除 Project Wallpaper，或在 macOS 把 Project Wallpaper.app 移到废纸篓。扩展会保留设置，清理方法见[隐私与权限](PRIVACY.md)。

## 开发

Windows 和 macOS 共用 [desktop](desktop) 中的表单、播放器、场景渲染和本地配置。平台相关的打包与启动代码在 [packaging](packaging)。使用 Node.js 24 和本机 Chrome 运行测试。

```sh
npm ci --ignore-scripts
npm run check
```

`npm run package` 在 Windows 或 macOS 生成当前平台安装包。构建方法和验收范围见[打包说明](packaging/README.md)。

原创代码和湖景示例使用 [MIT 许可](LICENSE)。[WebWallGL](https://github.com/oneincase/webwallgl)、取色器等依赖见[第三方许可](THIRD-PARTY.txt)。本项目与 OpenAI、Steam、Wallpaper Engine 无官方关联。
