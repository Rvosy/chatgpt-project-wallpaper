#!/bin/bash
set -euo pipefail
build=$1
version=$2
arm=$3
intel=$4
output=$5
volume="$build/volume"
app="$volume/Project Wallpaper.app"
bin="$app/Contents/MacOS"
resources="$app/Contents/Resources"
mkdir -p "$bin" "$resources"
cp -R "$build/payload" "$resources/Wallpaper"
ln -s /Applications "$volume/Applications"
cat > "$app/Contents/Info.plist" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
<key>CFBundleName</key><string>ChatGPT</string>
<key>CFBundleDisplayName</key><string>ChatGPT</string>
<key>CFBundleExecutable</key><string>ProjectWallpaper</string>
<key>CFBundleIdentifier</key><string>com.rvosy.project-wallpaper</string>
<key>CFBundleIconFile</key><string>Wallpaper.icns</string>
<key>CFBundlePackageType</key><string>APPL</string>
<key>CFBundleShortVersionString</key><string>$version</string>
<key>CFBundleVersion</key><string>$version</string>
<key>LSMinimumSystemVersion</key><string>13.5</string>
<key>LSUIElement</key><true/>
<key>NSHighResolutionCapable</key><true/>
</dict>
</plist>
PLIST
plutil -lint "$app/Contents/Info.plist"
icons="$build/Wallpaper.iconset"
mkdir "$icons"
for size in 16 32 128 256 512; do
  sips -z "$size" "$size" assets/icon.png --out "$icons/icon_${size}x${size}.png" >/dev/null
  sips -z $((size*2)) $((size*2)) assets/icon.png --out "$icons/icon_${size}x${size}@2x.png" >/dev/null
done
iconutil -c icns "$icons" -o "$resources/Wallpaper.icns"
for arch in arm64 x86_64; do
  xcrun swiftc -O -target "$arch-apple-macosx13.5" packaging/macos/Launcher.swift -o "$build/launcher-$arch"
done
lipo -create "$build/launcher-arm64" "$build/launcher-x86_64" -output "$bin/ProjectWallpaper"
lipo -create "$arm" "$intel" -output "$bin/node"
chmod +x "$bin/node" "$bin/ProjectWallpaper"
codesign --force --sign - "$bin/node"
codesign --force --sign - "$app"
codesign --verify --deep --strict "$app"
hdiutil create -ov -volname "Project Wallpaper" -srcfolder "$volume" -format UDZO "$output"
hdiutil verify "$output"
mount="$build/mount"
mkdir "$mount"
hdiutil attach -nobrowse -readonly -mountpoint "$mount" "$output"
trap 'hdiutil detach "$mount"' EXIT
installed="$mount/Project Wallpaper.app"
test "$(readlink "$mount/Applications")" = /Applications
codesign --verify --deep --strict "$installed"
for file in node ProjectWallpaper; do
  lipo -verify_arch arm64 x86_64 "$installed/Contents/MacOS/$file"
done
export PROJECT_WALLPAPER_HOME="$build/test user 测试"
export CHATGPT_PATH=/usr/bin/true
"$installed/Contents/MacOS/ProjectWallpaper" --check
"$installed/Contents/MacOS/node" tests/payload.mjs "$installed/Contents/Resources/Wallpaper"
