#!/bin/bash
set -eu
cd "$(dirname "$0")/.."
package=${1:-release/agentopia_$(node -p "require('./package.json').version")_amd64.deb}
test -f "$package"
share="${XDG_DATA_HOME:-$HOME/.local/share}"
mkdir -p "$share/agentopia" "$share/applications" "$share/icons/hicolor/scalable/apps" "$HOME/.local/bin"
target="$(mktemp -d "$share/agentopia/install.XXXXXX")"
dpkg-deb -x "$package" "$target"
for path in "$HOME/.local/bin/agentopia" "$share/applications/agentopia.desktop" "$share/icons/hicolor/scalable/apps/agentopia.svg"; do
 if [ -e "$path" ] && [ ! -f "$share/agentopia/installed-by-agentopia" ]; then
  echo "Existing file $path is not managed by Agentopia." >&2; exit 1
 fi
done
install -m644 "$target/usr/share/icons/hicolor/scalable/apps/agentopia.svg" "$share/icons/hicolor/scalable/apps/"
python3 - "$target" "$HOME/.local/bin/agentopia" "$share/applications/agentopia.desktop" <<'PY'
import sys, shlex
from pathlib import Path
root,bin,desktop=map(Path,sys.argv[1:])
exe=root/'opt/agentopia/agentopia'
launcher=(root/'usr/bin/agentopia').read_text().replace('/opt/agentopia/agentopia',shlex.quote(str(exe)))
bin.write_text(launcher)
bin.chmod(0o755)
entry=(root/'usr/share/applications/agentopia.desktop').read_text()
desktop.write_text(entry.replace('Exec=agentopia ', 'Exec="'+str(bin).replace('%','%%')+'" '))
PY
touch "$share/agentopia/installed-by-agentopia"
if command -v update-desktop-database >/dev/null; then update-desktop-database "$share/applications"; fi
echo "$target/opt/agentopia/agentopia"
