#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
stage=$(mktemp -d)
mkdir -p "$stage/studio/clip" "$stage/studio/assets/fonts" "$stage/studio/assets/vendor"
cp clip/*.{js,css,html,svg,jpg,mp4,m4a} "$stage/studio/clip/"
cp -R clip/letter "$stage/studio/clip/"
cp assets/fonts.css "$stage/studio/assets/"
cp assets/fonts/{dm-sans,ibm-plex-mono,space-grotesk}.* "$stage/studio/assets/fonts/"
cp assets/vendor/{media.js,aac.js,media.LICENSE.txt} "$stage/studio/assets/vendor/"
cp -R assets/vendor/pdf "$stage/studio/assets/vendor/"
(cd "$stage/studio" && zip -Xqr ../studio.zip .)
mv "$stage/studio.zip" engine/desktop/
if [ "${1:-}" = bundle ]; then exit; fi
out="${1:-$PWD/dist/clip}"
mkdir -p "$out"
out=$(cd "$out" && pwd)
cd engine/desktop
export CGO_ENABLED=0
go test ./...
cp "$(go env GOROOT)/LICENSE" "$out/Go-LICENSE.txt"
for pair in windows/amd64 linux/amd64 linux/arm64 darwin/arm64 darwin/amd64; do
  export GOOS="${pair%/*}" GOARCH="${pair#*/}"
  label="${GOOS/darwin/mac}-${GOARCH/amd64/x64}"
  base="$stage/$label"
  mkdir -p "$base"
  cp "$out/Go-LICENSE.txt" "$base/"
  app="$base/ClipStudio"
  opts="-s -w"
  case "$GOOS" in
    darwin)
      app="$base/Clip Studio.app/Contents/MacOS/ClipStudio"
      mkdir -p "$(dirname "$app")"
      cat >"$base/Clip Studio.app/Contents/Info.plist" <<'PLIST'
<?xml version="1.0" encoding="UTF-8"?>
<plist version="1.0"><dict>
<key>CFBundleExecutable</key><string>ClipStudio</string>
<key>CFBundleIdentifier</key><string>io.github.hova88.clip</string>
<key>CFBundleName</key><string>Clip Studio</string>
<key>CFBundlePackageType</key><string>APPL</string>
<key>CFBundleVersion</key><string>2.7.1</string>
<key>LSUIElement</key><true/>
</dict></plist>
PLIST
      ;;
    windows) app="$out/ClipStudio-$label.exe"; opts="$opts -H=windowsgui";;
  esac
  go build -buildvcs=false -trimpath -ldflags="$opts" -o "$app" .
  if [ "$GOOS" != windows ];then
    (cd "$base" && zip -Xqr "$out/ClipStudio-$label.zip" .)
  fi
done
(cd "$out" && sha256sum ClipStudio-* > SHA256SUMS.txt)
