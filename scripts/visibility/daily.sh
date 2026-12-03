#!/bin/bash
# Daily scoreboard job on the build box (roscoe). launchd fires it at 04:00 and
# 05:00 local (Central); it runs once per UTC date, at or after 06:00 AST
# (Puerto Rico, UTC-4, no DST), so DST on the box never moves the run.
#   daily.sh          scheduled mode (time gate + once per date)
#   daily.sh --now    run now regardless (still locked, still idempotent)
set -u
export PATH=/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin
DATA=${VIS_DATA:-$HOME/slatebox-visibility}
REPO=${VIS_REPO:-$HOME/Projects/node/app.slatebox.com}
BRANCH=${VIS_BRANCH:-feat/visibility-scoreboard}
MAX_USD=${VIS_MAX_USD:-1}
NOW=${1:-}
mkdir -p "$DATA/logs" "$DATA/done"
DAY=$(date -u +%F)
LOG="$DATA/logs/$DAY.log"

if [ "$NOW" != "--now" ]; then
  [ "$(TZ=America/Puerto_Rico date +%H)" -lt 6 ] && exit 0
  [ -f "$DATA/done/$DAY" ] && exit 0
fi

# Lock: mkdir is atomic; a lock older than 3 hours is stale.
LOCK="$DATA/.daily.lock.d"
if ! mkdir "$LOCK" 2>/dev/null; then
  if [ -n "$(find "$LOCK" -maxdepth 0 -mmin +180 2>/dev/null)" ]; then rm -rf "$LOCK"; mkdir "$LOCK" || exit 0; else echo "$(date -u +%FT%TZ) locked, skipping" >>"$LOG"; exit 0; fi
fi
trap 'rm -rf "$LOCK"' EXIT

{
  echo "== $(date -u +%FT%TZ) daily start"
  # Code: main once the scoreboard lands there, else the branch. Exported with
  # git archive, so no worktree or checkout is needed.
  git -C "$REPO" fetch -q community 2>/dev/null || true
  REF=community/main
  git -C "$REPO" cat-file -e "$REF:scripts/visibility/run.mjs" 2>/dev/null || REF=$BRANCH
  rm -rf "$DATA/code.new" && mkdir -p "$DATA/code.new"
  if git -C "$REPO" archive "$REF" scripts/visibility | tar -x -C "$DATA/code.new"; then
    rm -rf "$DATA/code" && mv "$DATA/code.new" "$DATA/code"
    echo "code from $REF $(git -C "$REPO" rev-parse --short "$REF")"
  else
    echo "code export failed; using previous copy"
  fi
  node "$DATA/code/scripts/visibility/run.mjs" --data "$DATA" --max-usd "$MAX_USD"
  RC=$?
  echo "run exit $RC"
  [ $RC -eq 0 ] && touch "$DATA/done/$DAY"
  # Copy to the Mac when a destination is set (the Mac also pulls on its own).
  if [ -n "${VIS_MAC_DEST:-}" ]; then
    rsync -a --exclude .env --exclude code --exclude code.new --exclude '.daily.lock.d' "$DATA/" "$VIS_MAC_DEST/" && echo "copied to $VIS_MAC_DEST"
  fi
  echo "== $(date -u +%FT%TZ) daily end"
} >>"$LOG" 2>&1
