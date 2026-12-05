#!/usr/bin/env bash
# Stage the build context of the one Slatebox image from committed trees only: the app (web/app,
# enterprise/, the installer), SlateboxJS and the relay, each by commit. build-image.sh (a local or
# manual build) and .github/workflows/selfhost-image.yml (a release) both use this, so a release
# image and a local one are staged the same way.
#
#   ./stage-image.sh <stage dir> <app checkout> <app commit> <engine checkout> <engine commit> <relay checkout> <relay commit>
#
# The image's own files (Dockerfile, build, licenses, rootfs) come from this directory as it stands:
# identical to the app commit unless build-image.sh was told ALLOW_DIRTY=1.
set -euo pipefail

if [[ $# != 7 ]]; then
  echo 'Usage: ./stage-image.sh <stage dir> <app checkout> <app commit> <engine checkout> <engine commit> <relay checkout> <relay commit>' >&2
  exit 2
fi
stage=$1 app=$2 app_sha=$3 engine=$4 engine_sha=$5 relay=$6 relay_sha=$7
here=$(cd "$(dirname "$0")" && pwd -P)

mkdir -p "$stage/app" "$stage/engine" "$stage/relay" "$stage/self-host" "$stage/app-license" "$stage/installer"
git -C "$app" archive "$app_sha:web/app" | tar -x -C "$stage/app"
git -C "$engine" archive "$engine_sha" | tar -x -C "$stage/engine"
git -C "$relay" archive "$relay_sha" | tar -x -C "$stage/relay"
git -C "$app" show "$app_sha:LICENSE" > "$stage/app-license/LICENSE.md"
git -C "$app" show "$app_sha:LICENSING.md" > "$stage/app-license/LICENSING.md"
# The installer (MIT): the host updater runs its own tested upgrade path from the image. Its code
# only; it needs no npm dependency for that path (slatebox exec and mcp are not in the image).
git -C "$app" archive "$app_sha:packages/slatebox" bin src package.json LICENSE.md | tar -x -C "$stage/installer"

# The app tree carries settings files for the hosted service. None of them may
# enter an image: each installation generates its own on first start.
find "$stage/app" -name 'settings*.json' -delete
# The committed enterprise/ code (enterprise/LICENSE, not MIT) goes in at the app's '/enterprise'
# path. It runs on every self-hosted install free, with no key (integrations are free
# everywhere: web/app/server/enterprise-license.mjs); payments and metering are never part of a
# self-hosted Slatebox.
mkdir -p "$stage/app/enterprise"
git -C "$app" archive "$app_sha:enterprise" | tar -x -C "$stage/app/enterprise"
node "$app/scripts/enterprise-stage.mjs" check-present "$stage/app"
rm -rf "$stage/app/.vscode" "$stage/app/.circleci"
printf '%s\n' '**/settings*.json' '**/.env' '**/.env.*' '**/node_modules' '**/.meteor/local' > "$stage/.dockerignore"

for item in Dockerfile build licenses rootfs; do cp -R "$here/$item" "$stage/self-host/$item"; done
# The Slatebox library snapshot the image carries (/opt/slatebox/library-snapshot: what "Get more from the Slatebox
# library" lists when getting more is off or Slatebox Cloud can't be reached), refreshed for this image: every built-in
# item from this checkout, and Slatebox Cloud's published community items when it can be reached. A build with no
# network, or LIBRARY_SNAPSHOT_OFFLINE=1, keeps the community items of the committed snapshot.
if ! node "$app/scripts/library-snapshot-build.mjs" --out "$stage/self-host/rootfs/opt/slatebox/library-snapshot" ${LIBRARY_SNAPSHOT_OFFLINE:+--offline}; then
  echo 'The library snapshot could not be refreshed: the image carries the committed one.' >&2
  rm -rf "$stage/self-host/rootfs/opt/slatebox/library-snapshot"
  cp -R "$here/rootfs/opt/slatebox/library-snapshot" "$stage/self-host/rootfs/opt/slatebox/library-snapshot"
fi
# A release image never carries test release keys (they exist only in test builds).
rm -rf "$stage/self-host/rootfs/opt/slatebox/release-keys.d"

# Files in the image are owned by root and read by an unprivileged user, so
# their modes must not depend on the umask this script or the checkout ran under.
chmod -R u+rwX,go+rX,go-w "$stage"
