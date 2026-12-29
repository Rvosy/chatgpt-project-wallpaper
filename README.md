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

## 先看效果

在项目原有的编辑窗口里选择一张壁纸。拖动滑块或取色时，聊天区域会实时预览，文字和侧栏保持原有样式。保存后，切回这个项目时会恢复壁纸和参数。

<p align="center"><img src="docs/settings.png" width="640" alt="macOS 实测。湖畔星空壁纸，项目编辑框内有不透明度、暗化、模糊、星光亮度、开关和取色面板"></p>

**社区预发布版。** 插件提供目录检查、离线预览和启动入口。聊天背景由随包的本地辅助程序在独立窗口中绘制。辅助程序使用私有调试管道访问该窗口的界面，不修改 ChatGPT 安装文件。首次打开可能需要单独登录、配置供应商和添加本地项目。请仅使用可信版本和壁纸。

| 环境 | 状态 |
| --- | --- |
| macOS Apple Silicon | 在 macOS 26.5.2、ChatGPT 26.1218.51550 的本地项目界面验证 |
| Windows | 提供实验性启动脚本。尚未验证真实客户端、Microsoft Store 版和 Wallpaper Engine 双屏环境 |
| 浏览器 | 用 Chrome 或 Edge 在本地预览示例。模拟项目，刷新后清空 |
| 云项目、网页版 ChatGPT | 暂不支持绑定背景 |

## 快速开始

1. 安装 [Node.js 24](https://nodejs.org/) 和 ChatGPT 桌面端。从 [Releases](https://github.com/Rvosy/chatgpt-project-wallpaper/releases) 下载并解压 **project-wallpaper-0.3.0.zip**。要体验湖景，再下载并解压 **wallpaper-samples.zip**。
2. 在解压目录中打开终端，运行 `node desktop/launcher.mjs`。也可以在 macOS 双击 `Start.command`，Windows 双击 `Start.cmd`。无需 npm 安装依赖。保留启动终端，等待独立窗口打开。
3. 在左侧打开一个本地项目的新聊天，点击项目 **… → 本地项目设置 → 项目壁纸**。选中直接含有 `project.json` 的文件夹，例如 `Lake-Scene`。
4. 在「场景属性」里尝试关闭星光或更换颜色。按 Esc 收起取色面板。点击「保存」保留修改，点击「取消」恢复原值。

只想试播时，打开压缩包里的 `preview/index.html` 即可。仓库源码中的启动脚本、预览和插件清单位于 [plugins/project-wallpaper](plugins/project-wallpaper)。从源码根目录也可以直接运行 `npm start`。

### Windows 找不到客户端时

在解压目录使用 PowerShell，把第一行替换为你的实际可执行文件路径。

```powershell
$env:CHATGPT_PATH = 'C:\Program Files\ChatGPT\ChatGPT.exe'
node .\desktop\launcher.mjs
```

客户端需要支持 Electron 私有调试管道和对应的本地项目页面。如果没有出现「项目壁纸」，请检查版本、启动终端输出和项目类型。无需开启网络调试端口。

## 插件安装

希望从对话中启动时，使用支持插件市场的 [Codex CLI](https://developers.openai.com/plugins/build/plugins) 添加这个 GitHub 源。桌面端需要能在 PATH 中找到 Node.js。

```sh
codex plugin marketplace add Rvosy/chatgpt-project-wallpaper --ref v0.3.0
codex plugin add project-wallpaper@rvosy-wallpapers
```

重启使用相同 Codex 配置的客户端，打开新对话，选择 Project Wallpaper。可以说「打开本地壁纸预览器」或「启动独立的项目壁纸窗口」。安装本身不会启动辅助程序。没有插件入口时可以直接使用上面的启动脚本。

| 本地 MCP 工具 | 用途 |
| --- | --- |
| `inspect_wallpaper` | 检查指定目录中的清单、入口和资源大小。不会解码媒体 |
| `open_preview` | 在默认浏览器打开本地预览 |
| `launch_wallpaper` | 请求启动独立的 ChatGPT 壁纸窗口 |

本项目通过 GitHub 插件源分发，未在 OpenAI 公共插件目录上架。参见[桌面插件发布要求](https://developers.openai.com/plugins/deploy/desktop-only)。

## 壁纸与设置

- **视频**　读取 `project.json` 中的 `file`，静音循环播放。格式兼容性取决于客户端解码器，建议先试 H.264 MP4 或 WebM。
- **场景**　支持 `scene.pkg` 和散装场景 JSON，使用 [WebWallGL](https://github.com/oneincase/webwallgl) 渲染。可调开关、滑块、颜色、选项和文本。未执行 SceneScript，部分脚本、着色器和交互效果可能缺失。无法加载时会尝试预览图。Web 和 Application 类型不受支持。
- **画面**　不透明度、暗化、模糊、填充方式和暂停对每个项目独立保存。项目编辑框保持背景原亮度。
- **场景属性**　首次选择时读取工程声明，并从壁纸目录的单张 `config.json` 或 Steam 库的 `steamapps/common/wallpaper_engine/config.json` 匹配 `wproperties`。多屏优先正在显示该壁纸的屏幕，其次 Monitor0。未找到的参数使用工程预设或作者默认值。自定义 Steam 位置可设置 `STEAM_PATH` 指向含 `steamapps` 的目录。
- **本地副本**　保存后按项目 ID 和源目录保留副本。以后修改副本，不写回 Steam。重置参数回到初始导入值和默认画面设置，移除壁纸会解除绑定并保留副本。原壁纸文件需要留在原处。

## 更新与卸载

直接下载用户可退出独立窗口后换用新版文件夹。使用插件源的用户可先卸载旧版，再按新版说明重新添加对应标签。

```sh
codex plugin remove project-wallpaper@rvosy-wallpapers
codex plugin marketplace remove rvosy-wallpapers
```

退出独立窗口即可停止加载背景。卸载插件不会清空独立窗口的本地数据，具体位置和清理方法见[隐私说明](PRIVACY.md)。

## 开发与反馈

使用 Node.js 24 和 Chrome，在仓库根目录运行以下命令。

```sh
npm ci --ignore-scripts
npm run check
```

`npm test` 检查插件、资源边界和保存逻辑。`npm run test:ui` 使用本地 Chrome 测试离线预览、模拟项目、真实场景渲染与保存恢复。CI 中的 Windows 检查不覆盖桌面客户端。提交问题时请注明系统、客户端版本、壁纸类型、重现步骤和已脱敏的报错。

原创代码和湖景示例采用 [MIT](LICENSE)。播放器、取色器和渲染依赖见[第三方许可](plugins/project-wallpaper/THIRD-PARTY.txt)。本项目与 OpenAI、Steam、Wallpaper Engine 无官方关联。
