#!/bin/bash
set -eu
cd "$(dirname "$0")/.."
test "$(dpkg --print-architecture)" = amd64
npm run build
mkdir -p release
root="$(mktemp -d "$PWD/release/package.XXXXXX")"
app="$root/opt/agentopia"
source="$app/resources/app"
pty="$source/node_modules/node-pty"
mkdir -p "$root/DEBIAN" "$root/usr/bin" "$root/usr/share/applications" "$root/usr/share/icons/hicolor/scalable/apps" "$pty/build/Release"
cp -a node_modules/electron/dist/. "$app/"
mv "$app/electron" "$app/agentopia"
cp -r dist package.json "$source/"
cp -r node_modules/node-pty/{lib,package.json,LICENSE} "$pty/"
cp node_modules/node-pty/build/Release/pty.node "$pty/build/Release/"
node linux/notices.mjs > "$app/THIRD_PARTY.txt"
install -m755 linux/agentopia "$root/usr/bin/"
install -m644 linux/agentopia.desktop "$root/usr/share/applications/"
install -m644 linux/agentopia.svg "$root/usr/share/icons/hicolor/scalable/apps/"
version=$(node -p "require('./package.json').version")
cat > "$root/DEBIAN/control" <<CONTROL
Package: agentopia
Version: $version
Architecture: amd64
Maintainer: Agentopia Developers <agentopia@localhost>
Depends: git, libgtk-3-0, libnss3, libxss1, libxtst6, libgbm1, libasound2 | libasound2t64, libatk-bridge2.0-0, libdrm2
Description: Local-first office for Codex projects and agents
 Requires a separately installed and authenticated Codex CLI.
CONTROL
chmod 755 "$root"
dpkg-deb --root-owner-group -Zzstd -z4 --build "$root" "release/agentopia_${version}_amd64.deb"
echo "Test binary: $app/agentopia"
