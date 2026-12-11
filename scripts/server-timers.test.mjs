// Server timers say whether they run on every server (2026-12-11 posture audit, speed P2-1). Six hourly sweeps ran
// on all 24 Cloud servers; they now go through singleton() (web/app/server/singleton.js), which runs a period's work
// on one server. A new server-side Meteor.setInterval either goes through singleton() or carries
// "// per-pod: <why>" on its line or the line above (a per-server cache refresh, a connection count). The timers that
// were there on 2026-12-11 are counted below, file by file, until each is reviewed: a count may only go down.
import assert from 'node:assert/strict'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import { test } from 'node:test'

const root = fileURLToPath(new URL('..', import.meta.url))

/** Source files under the given folders (repo-relative, / separated), node_modules and builds left out. */
function sources(folders) {
  const out = []
  const walk = (dir) => {
    for (const name of readdirSync(dir)) {
      if (name === 'node_modules' || name === '.meteor' || name.startsWith('.')) continue
      const path = join(dir, name)
      if (statSync(path).isDirectory()) walk(path)
      else if (/\.(m?js|jsx|ts|tsx)$/.test(name)) out.push(relative(root, path).split('\\').join('/'))
    }
  }
  for (const folder of folders) walk(join(root, folder))
  return out.sort()
}

const FOLDERS = ['web/app/server', 'enterprise']

// Meteor.setInterval( calls with no per-pod reason yet, 2026-12-11. Lower a count when one is reviewed.
const UNREVIEWED = {
  'enterprise/server/connect-hub/meteor.js': 1,
  'enterprise/server/learn/meteor.js': 1,
  'enterprise/server/live/meteor.js': 4,
  'enterprise/server/meteor.js': 5,
  'enterprise/server/recipes/meteor.js': 2,
  'enterprise/team-addresses/meteor.js': 1,
  'web/app/server/agent-reach/sov-meteor.js': 1,
  'web/app/server/agents/meteor.js': 1,
  'web/app/server/ai-control/index.mjs': 1,
  'web/app/server/audit/meteor.js': 1,
  'web/app/server/installs/meteor.js': 1,
  'web/app/server/installs/registrations-meteor.js': 1,
  'web/app/server/installs/telemetry-meteor.js': 1,
  'web/app/server/launch/meteor.js': 1,
  'web/app/server/learn/public-courses-meteor.js': 2,
  'web/app/server/metering/meteor.js': 1,
  'web/app/server/methods/business.js': 1,
  'web/app/server/metrics/connection.js': 1,
  'web/app/server/rooms/meteor.js': 1,
  'web/app/server/roster/meteor.js': 1,
  'web/app/server/sso/index.js': 1,
  'web/app/server/updates/meteor.js': 1,
  'web/app/server/walkthroughs/meteor.js': 1,
}

/** The Meteor.setInterval calls of a source that say neither singleton nor per-pod. */
function unexplainedTimers(text) {
  const lines = text.split('\n')
  let out = 0
  lines.forEach((line, i) => {
    if (!/Meteor\.setInterval\(/.test(line) || /^\s*\/\//.test(line)) return
    if (/\/\/ per-pod: \S/.test(line) || /^\s*\/\/ per-pod: \S/.test(lines[i - 1] || '')) return
    out += 1
  })
  return out
}

test('every server-side Meteor.setInterval goes through singleton or says why it is per server', () => {
  const grew = []
  const stale = []
  for (const file of sources(FOLDERS)) {
    const have = unexplainedTimers(readFileSync(join(root, file), 'utf8'))
    const allowed = UNREVIEWED[file] ?? 0
    if (have > allowed) grew.push(`${file}: ${have} Meteor.setInterval without singleton() or "// per-pod: <why>" (at most ${allowed})`)
    else if (have < allowed) stale.push(`${file}: ${have} now, ${allowed} listed: lower its count in this test`)
  }
  assert.deepEqual(grew, [])
  assert.deepEqual(stale, [])
})

test('the check is not vacuous', () => {
  assert.equal(unexplainedTimers('Meteor.setInterval(sweep, 1000)'), 1)
  assert.equal(unexplainedTimers('Meteor.setInterval(refresh, 1000) // per-pod: this server\'s cache'), 0)
  assert.equal(unexplainedTimers('  // per-pod: this server\'s connection count\n  Meteor.setInterval(count, 1000)'), 0)
  assert.equal(unexplainedTimers('  // per-pod:\n  Meteor.setInterval(count, 1000)'), 1)
  assert.equal(unexplainedTimers("singleton('trash.sweep', 3600000, sweepSoon)"), 0)
  assert.ok(Object.values(UNREVIEWED).reduce((a, b) => a + b, 0) >= 20)
})
