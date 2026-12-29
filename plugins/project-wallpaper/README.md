# Project Wallpaper

普通插件提供本地壁纸检查和预览。支持按项目保存壁纸绑定。未连接页面的客户端使用原生背景。

桌面背景组件需要在客户端启动时连接私有调试管道。管道具有访问页面内容的权限。请先阅读仓库中的 PRIVACY.md。连接后，从「本地项目设置」进入「编辑项目」，在「源文件夹」下方选择壁纸。保存时写入当前项目，取消时恢复原值。

Windows 用户可在本目录运行 `powershell.exe -NoProfile -File .\windows\Install.ps1`。完全退出 ChatGPT 后，双击桌面名为 ChatGPT 的天蓝色图标。原有入口与登录设置保持不变。macOS 用户可在完全退出后双击 `Start.command`。

仅需离线预览时，打开 preview/index.html。
