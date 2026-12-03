#!/bin/bash
# Mac side of the scoreboard. launchd runs it at 06:45 AST (and on wake if
# that was missed). It:
#  1. pulls the scorer code from roscoe,
#  2. collects the Mac-only signals (prod sign-ups/visits through the
#     roscoe-k8s kube context, read-only; Web Analytics referrers through the
#     wrangler login) into visibility-data/mac-owned,
#  3. pushes those to roscoe's inbox and re-scores there,
#  4. copies roscoe's data and report back to visibility-data/ (git-ignored).
set -u
export PATH=/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin
MAC=${VIS_MAC_DATA:-$HOME/Projects/node/slatebox/visibility-data}
REMOTE=${VIS_REMOTE:-roscoe}
RDATA=${VIS_REMOTE_DATA:-slatebox-visibility}
ENVF=${VIS_ENV_FILE:-$HOME/Projects/node/slatebox/.env}
mkdir -p "$MAC/mac-owned" "$MAC/logs"
[ -f "$MAC/.gitignore" ] || printf '*\n' >"$MAC/.gitignore"
LOG="$MAC/logs/mac-sync-$(date -u +%F).log"
{
  echo "== $(date -u +%FT%TZ) mac-sync start"
  rsync -a --delete "$REMOTE:$RDATA/code/" "$MAC/code/" || { echo "code pull failed"; exit 1; }
  # Refresh the wrangler login token if it has expired (whoami refreshes it).
  command -v npx >/dev/null && npx --no-install wrangler whoami >/dev/null 2>&1 || true
  VIS_ENV_FILE="$ENVF" node "$MAC/code/scripts/visibility/run.mjs" --data "$MAC/mac-owned" --steps rum,prod --backfill "${VIS_BACKFILL:-8}"
  ssh "$REMOTE" "mkdir -p $RDATA/inbox" && \
    scp -q "$MAC/mac-owned/owned.jsonl" "$MAC/mac-owned/rum.jsonl" "$REMOTE:$RDATA/inbox/" 2>/dev/null
  ssh "$REMOTE" "export PATH=/opt/homebrew/bin:\$PATH; node $RDATA/code/scripts/visibility/run.mjs --data $RDATA --steps inbox,score,report"
  rsync -a --exclude .env --exclude code --exclude code.new --exclude inbox --exclude '.daily.lock.d' --exclude '.run.lock' "$REMOTE:$RDATA/" "$MAC/" && echo "pulled data + report"
  echo "== $(date -u +%FT%TZ) mac-sync end"
} >>"$LOG" 2>&1
