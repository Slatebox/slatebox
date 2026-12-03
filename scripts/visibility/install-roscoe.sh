#!/bin/bash
# Run ON roscoe from a checkout: installs the daily launchd job.
set -eu
DATA=${VIS_DATA:-$HOME/slatebox-visibility}
HERE=$(cd "$(dirname "$0")" && pwd)
mkdir -p "$DATA/bin" "$HOME/Library/LaunchAgents"
cp "$HERE/daily.sh" "$DATA/bin/daily.sh" && chmod 755 "$DATA/bin/daily.sh"
[ -f "$DATA/.env" ] && chmod 600 "$DATA/.env"
P="$HOME/Library/LaunchAgents/com.slatebox.visibility.daily.plist"
sed -e "s#__DAILY__#$DATA/bin/daily.sh#" -e "s#__LOG__#$DATA/logs/launchd.log#" "$HERE/com.slatebox.visibility.daily.plist" >"$P"
launchctl bootout "gui/$(id -u)" "$P" 2>/dev/null || true
launchctl bootstrap "gui/$(id -u)" "$P"
launchctl print "gui/$(id -u)/com.slatebox.visibility.daily" | grep -E 'state|path' | head -3
