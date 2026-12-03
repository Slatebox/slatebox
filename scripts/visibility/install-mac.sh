#!/bin/bash
# Run ON the Mac: installs the 06:45 AST pull job.
set -eu
MAC=${VIS_MAC_DATA:-$HOME/Projects/node/slatebox/visibility-data}
HERE=$(cd "$(dirname "$0")" && pwd)
mkdir -p "$MAC/bin" "$MAC/logs" "$HOME/Library/LaunchAgents"
[ -f "$MAC/.gitignore" ] || printf '*\n' >"$MAC/.gitignore"
cp "$HERE/mac-sync.sh" "$MAC/bin/mac-sync.sh" && chmod 755 "$MAC/bin/mac-sync.sh"
P="$HOME/Library/LaunchAgents/com.slatebox.visibility.macsync.plist"
sed -e "s#__SYNC__#$MAC/bin/mac-sync.sh#" -e "s#__LOG__#$MAC/logs/launchd.log#" "$HERE/com.slatebox.visibility.macsync.plist" >"$P"
launchctl bootout "gui/$(id -u)" "$P" 2>/dev/null || true
launchctl bootstrap "gui/$(id -u)" "$P"
launchctl print "gui/$(id -u)/com.slatebox.visibility.macsync" | grep -E 'state|path' | head -3
