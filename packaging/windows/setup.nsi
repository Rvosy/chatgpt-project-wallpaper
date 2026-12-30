Unicode true
RequestExecutionLevel user
SetCompressor /SOLID lzma
ManifestDPIAware true
!include "MUI2.nsh"
!include "LogicLib.nsh"
!include "x64.nsh"
!define PRODUCT "Project Wallpaper"
!define UNINSTALL "Software\Microsoft\Windows\CurrentVersion\Uninstall\Rvosy.ProjectWallpaper"
!define HOME "$LOCALAPPDATA\Programs\Project Wallpaper"
Name "${PRODUCT} ${VERSION}"
OutFile "${OUTPUT}"
InstallDir "${HOME}"
VIProductVersion "${VERSION}.0"
VIAddVersionKey "ProductName" "${PRODUCT}"
VIAddVersionKey "CompanyName" "Rvosy"
VIAddVersionKey "FileDescription" "Project Wallpaper 安装程序"
VIAddVersionKey "FileVersion" "${VERSION}"
VIAddVersionKey "LegalCopyright" "Rvosy · MIT"
BrandingText "Project Wallpaper · ${VERSION}"

!define MUI_ABORTWARNING
!define MUI_WELCOMEPAGE_TITLE "给 ChatGPT 本地项目添加壁纸"
!define MUI_WELCOMEPAGE_TEXT "请先安装 ChatGPT 桌面客户端，保存工作并从系统托盘完全退出。$\r$\n$\r$\n安装后，用天蓝色的 ChatGPT 图标打开原账号。创建本地项目或打开项目设置，即可试用湖景视频和场景。$\r$\n$\r$\n该社区工具通过本机私有调试管道访问客户端页面，具有读取页面内容的权限。它不会修改官方程序、开放网络调试端口或上传壁纸。请确认信任来源后继续。"
!define MUI_WELCOMEPAGE_BUTTON "安装"
!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_INSTFILES
!define MUI_FINISHPAGE_TITLE "项目壁纸已安装"
!define MUI_FINISHPAGE_TEXT "以后请从桌面天蓝色的 ChatGPT 打开。如果桌面已有同名入口，会保留它并改放在开始菜单的 Project Wallpaper 文件夹。$\r$\n$\r$\n在「新建项目」选择本地项目，或打开已有项目的「项目设置」，选择「试用湖景视频」并保存。"
!define MUI_FINISHPAGE_RUN "$INSTDIR\ProjectWallpaper.exe"
!define MUI_FINISHPAGE_RUN_TEXT "打开 ChatGPT"
!insertmacro MUI_PAGE_FINISH
!define MUI_UNCONFIRMPAGE_TEXT_TOP "卸载桌面组件和它创建的入口。已保存的壁纸设置和原始素材会保留。"
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "SimpChinese"

!macro CheckRunning
  check:
  System::Call 'kernel32::OpenMutexW(i 0x100000, i 0, w "Local\Rvosy.ProjectWallpaper.Desktop") p.r0'
  ${If} $0 != 0
    System::Call 'kernel32::CloseHandle(p r0)'
    MessageBox MB_RETRYCANCEL|MB_ICONINFORMATION "项目壁纸仍在运行。请保存工作，从托盘完全退出 ChatGPT，再点「重试」。" /SD IDCANCEL IDRETRY check
    SetErrorLevel 2
    Abort
  ${EndIf}
!macroend

Function .onInit
  StrCpy $INSTDIR "${HOME}"
  ${IfNot} ${RunningX64}
    MessageBox MB_OK|MB_ICONSTOP "需要 64 位 Windows。" /SD IDOK
    Abort
  ${EndIf}
  ${If} ${FileExists} "$INSTDIR\ProjectWallpaper.exe"
    !insertmacro CheckRunning
  ${EndIf}
FunctionEnd

Function un.onInit
  StrCpy $INSTDIR "${HOME}"
  !insertmacro CheckRunning
FunctionEnd

Section "项目壁纸与 ChatGPT 入口" Desktop
  InitPluginsDir
  SetOutPath "$PLUGINSDIR\payload"
  File /r "${BUILD}\payload\*"
  checkClient:
    DetailPrint "检查本机 ChatGPT 和内置运行环境"
    ExecWait '"$PLUGINSDIR\payload\ProjectWallpaper.exe" --check' $0
    ${If} $0 != 0
      MessageBox MB_RETRYCANCEL|MB_ICONEXCLAMATION "无法找到或启动本机 ChatGPT 组件。请确认已安装 Windows 桌面客户端，再点「重试」。" /SD IDCANCEL IDRETRY checkClient
      Abort
    ${EndIf}
  SetOutPath "$INSTDIR"
  ClearErrors
  CopyFiles /SILENT "$PLUGINSDIR\payload\*.*" "$INSTDIR"
  IfErrors copyFailed
  IfFileExists "$INSTDIR\desktop\launcher.mjs" +1 copyFailed
  WriteUninstaller "$INSTDIR\Uninstall.exe"
  WriteRegStr HKCU "${UNINSTALL}" "DisplayName" "${PRODUCT}"
  WriteRegStr HKCU "${UNINSTALL}" "Publisher" "Rvosy"
  WriteRegStr HKCU "${UNINSTALL}" "DisplayVersion" "${VERSION}"
  WriteRegStr HKCU "${UNINSTALL}" "DisplayIcon" "$INSTDIR\ProjectWallpaper.exe"
  WriteRegStr HKCU "${UNINSTALL}" "InstallLocation" "$INSTDIR"
  WriteRegStr HKCU "${UNINSTALL}" "UninstallString" '"$INSTDIR\Uninstall.exe"'
  WriteRegStr HKCU "${UNINSTALL}" "URLInfoAbout" "https://github.com/Rvosy/chatgpt-project-wallpaper"
  WriteRegDWORD HKCU "${UNINSTALL}" "NoModify" 1
  WriteRegDWORD HKCU "${UNINSTALL}" "NoRepair" 1
  nsExec::ExecToLog '"$INSTDIR\node.exe" "$INSTDIR\setup.mjs"'
  Pop $0
  ${If} $0 != 0
    MessageBox MB_OK|MB_ICONEXCLAMATION "未能创建启动入口。可直接打开 $INSTDIR\ProjectWallpaper.exe。请查看 $LOCALAPPDATA\ProjectWallpaper\setup.log。" /SD IDOK
  ${EndIf}
  Goto finished
  copyFailed:
    MessageBox MB_OK|MB_ICONSTOP "安装文件复制失败。请完全退出 ChatGPT，检查磁盘空间并重新安装。" /SD IDOK
    Abort
  finished:
SectionEnd

Section "Uninstall"
  SetOutPath "$TEMP"
  nsExec::ExecToLog '"$INSTDIR\ProjectWallpaper.exe" --unlink'
  Pop $0
  ${If} $0 != 0
    MessageBox MB_OK|MB_ICONINFORMATION "无法自动清理快捷方式，请检查桌面上的 ChatGPT 入口。" /SD IDOK
  ${EndIf}
  RMDir "$SMPROGRAMS\Project Wallpaper"
  !include "${BUILD}\uninstall-files.nsh"
  Delete "$INSTDIR\ChatGPT-Sky.ico"
  Delete "$INSTDIR\Uninstall.exe"
  RMDir "$INSTDIR"
  DeleteRegKey HKCU "${UNINSTALL}"
SectionEnd
