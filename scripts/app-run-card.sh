#!/bin/bash
# app-run-card.sh <build name> <shots dir> [browser] [specs]: starts ONE app process on ONE mongod (replSet rs0)
# with NO relay (wsUrl points at a dead port, relay.legacy=true, exactly like scripts/run-live.mjs), then runs the
# card sign-in reconnect/offline proofs (scripts/card-reconnect.spec.mjs by default) against it with
# SLATEBOX_ORIGIN=the app and SLATEBOX_SHOTS=the shots dir, and stops everything. The shots dir is an absolute
# path; pass it to far2.py as --back <shots dir> so the PNGs come back to this machine.
set -u
N=$1; SHOTS=$2; K=${3:-chromium}; SPECS=${4:-"card-reconnect.spec.mjs name-pick.spec.mjs"}
B=$HOME/.cache/slatebox-far/builds/$N/bundle
M=$HOME/.meteor/packages/meteor-tool/3.6.1/mt-os.osx.arm64/dev_bundle/mongodb/bin/mongod
W=$(mktemp -d "$(R=$(bash $HOME/.cache/slatebox-far/fast-on.sh 2>/dev/null); echo "${R:+$R/tmp}" | grep . || echo "$HOME/.cache/slatebox-far")/apprunc.XXXXXX")
for _ in $(seq 1 50); do PA=$((41000 + RANDOM % 5000)); PM=$((PA + 2)); lsof -nP -iTCP:$PA -iTCP:$PM >/dev/null 2>&1 || break; done
PUB=$(openssl rand -hex 16); SEC=$(openssl rand -hex 32)
mkdir -p "$W/db" "$SHOTS"
cleanup() { for v in APP MON; do p=${!v:-}; [ -n "$p" ] && kill "$p" 2>/dev/null; done; for _ in $(seq 1 60); do kill -0 "${MON:-0}" 2>/dev/null || break; sleep 0.5; done; sleep 1; rm -rf "${W:?}"; }
trap cleanup EXIT
"$M" --dbpath "$W/db" --port $PM --bind_ip 127.0.0.1 --replSet rs0 --wiredTigerCacheSizeGB 1 --quiet > "$W/mongo.log" 2>&1 & MON=$!
DRV=$(dirname "$(find "$B/programs/server/npm" -path "*node_modules/mongodb/package.json" | head -1)")
for i in $(seq 1 30); do sleep 1; node -e "
const { MongoClient } = require('$DRV'); (async () => { const c = await MongoClient.connect('mongodb://127.0.0.1:$PM/?directConnection=true'); const a = c.db('admin')
try { await a.command({ replSetGetStatus: 1 }) } catch { await a.command({ replSetInitiate: { _id: 'rs0', members: [{ _id: 0, host: '127.0.0.1:$PM' }] } }) }
for (let k = 0; k < 30; k += 1) { const s = await a.command({ hello: 1 }); if (s.isWritablePrimary) { await c.close(); return } await new Promise(r => setTimeout(r, 500)) } process.exit(1) })().catch(() => process.exit(1))" && break; done
# one settings file: no relay (wsUrl dead, legacy true) — the walk only drives DDP + the page, like run-live.mjs
PORT=$PA PUB=$PUB SEC=$SEC OUT="$W/settings.json" node -e "
const s=require('./web/app/settings.example.json'); const strip=o=>{if(o&&typeof o==='object'){for(const k of Object.keys(o)){if(k.startsWith('//'))delete o[k];else strip(o[k])}}return o}; strip(s)
s.slateboxAPI={publicKey:process.env.PUB,secretKey:process.env.SEC}; s.public.baseUrl='http://127.0.0.1:'+process.env.PORT; s.public.wsUrl='ws://127.0.0.1:1'; s.relay={...s.relay,legacy:true}
require('fs').writeFileSync(process.env.OUT, JSON.stringify(s))"
( cd "$B" && PORT=$PA ROOT_URL=http://127.0.0.1:$PA MONGO_URL="mongodb://127.0.0.1:$PM/meteor?replicaSet=rs0" METEOR_SETTINGS="$(cat $W/settings.json)" exec node main.js > "$W/app.log" 2>&1 ) & APP=$!
for i in $(seq 1 120); do curl -fs -o /dev/null "http://127.0.0.1:$PA/" && break; sleep 1; done
echo "app on $PA ($(curl -s -o /dev/null -w '%{http_code}' http://127.0.0.1:$PA/)), mongo $PM, shots $SHOTS"
rc=0
OUT=$(cd scripts && SLATEBOX_ORIGIN=http://127.0.0.1:$PA SLATEBOX_SHOTS="$SHOTS" npx --no-install playwright test -c playwright.config.mjs --browser=$K $SPECS ${PW_EXTRA:-} --reporter=line 2>&1); prc=$?
echo "$OUT" | grep -vE '^\s*$' | tail -80
[ "$prc" -ne 0 ] && rc=1
echo "$OUT" | grep -qE "No tests found|Cannot find package" && { echo "FAIL: no tests ran (spec did not load)"; rc=1; }
echo "$OUT" | grep -qE "[1-9][0-9]* passed" || { echo "FAIL: no passing tests in the output"; rc=1; }
echo "shots written:"; ls -1 "$SHOTS" 2>/dev/null | sed 's/^/  /'
echo "== app log errors"; grep -iE "error|exception" "$W/app.log" | grep -viE "deprecat|ExperimentalWarning" | head -8
exit $rc
