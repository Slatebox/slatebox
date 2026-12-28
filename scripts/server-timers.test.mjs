// Server timers say whether they run on every server (2026-12-11 posture audit, speed P2-1; generalized
// 2026-12-13, posture-1213 "Server load"). Periodic work one server does for all of them goes through
// singleton() (web/app/server/singleton.js: every server keeps a timer, one run per period). A timer that
// belongs on every server (a flush of this server's counters, a subscriber's own recheck, a connection's
// heartbeat, a timer whose job takes a lease first) carries "// per-pod: <why>" on its line or the line
// above. Every setInterval form counts: Meteor.setInterval, timers.setInterval, a bare setInterval.
import assert from 'node:assert/strict'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import { test } from 'node:test'

const root = fileURLToPath(new URL('..', import.meta.url))

/** Server-side source files under the given folders (repo-relative, / separated): no client code, tests or builds. */
function sources(folders) {
  const out = []
  const walk = (dir) => {
    for (const name of readdirSync(dir)) {
      if (name === 'node_modules' || name === '.meteor' || name === 'client' || name === 'test' || name === 'tests' || name.startsWith('.')) continue
      const path = join(dir, name)
      if (statSync(path).isDirectory()) walk(path)
      else if (/\.(m?js|jsx|ts|tsx)$/.test(name) && !/\.(test|spec)\./.test(name)) out.push(relative(root, path).split('\\').join('/'))
    }
  }
  for (const folder of folders) walk(join(root, folder))
  return out.sort()
}

const FOLDERS = ['web/app/server', 'enterprise']

// Files that write a script the BROWSER runs (a page's own countdown or player), with how many setInterval
// calls that script holds: those run in the visitor's tab, not on a server.
const BROWSER_SCRIPTS = {
  'web/app/server/launch/busy.mjs': 1, // the busy page's reload countdown
  'web/app/server/mcp/course-viewer-html.mjs': 1, // the course viewer's play button
  'web/app/server/shared-links/page-script.mjs': 1, // the shared page's two seconds in front of a person
}

const INTERVAL_CALL = /(?:^|[^\w$])(?:[\w$]+\.)?setInterval\(/
const PER_POD = /\/\/ per-pod: \S/

/** The setInterval calls of a source that say neither singleton nor per-pod. */
export function unexplainedTimers(text) {
  const lines = text.split('\n')
  let out = 0
  lines.forEach((line, i) => {
    if (!INTERVAL_CALL.test(line) || /^\s*(\/\/|\*|\/\*)/.test(line)) return
    if (PER_POD.test(line) || /^\s*\/\/ per-pod: \S/.test(lines[i - 1] || '')) return
    out += 1
  })
  return out
}

test('every server-side setInterval goes through singleton or says why it is per server', () => {
  const unexplained = []
  for (const file of sources(FOLDERS)) {
    const have = unexplainedTimers(readFileSync(join(root, file), 'utf8'))
    const browser = BROWSER_SCRIPTS[file] ?? 0
    if (have > browser) unexplained.push(`${file}: ${have - browser} setInterval without singleton() or "// per-pod: <why>"`)
    else if (have < browser) unexplained.push(`${file}: its browser script has ${have} setInterval now, ${browser} listed: lower BROWSER_SCRIPTS`)
  }
  assert.deepEqual(unexplained, [])
})

test('the rule catches every interval form, and a reason on the line or the line above', () => {
  assert.equal(unexplainedTimers('Meteor.setInterval(sweep, 60_000)'), 1)
  assert.equal(unexplainedTimers('  const t = setInterval(run, 1000)'), 1)
  assert.equal(unexplainedTimers('    beat = timers.setInterval(async () => {'), 1)
  assert.equal(unexplainedTimers('x = globalThis.setInterval(f, 5)'), 1)
  assert.equal(unexplainedTimers('Meteor.setInterval(sweep, 60_000) // per-pod: this server\'s queue'), 0)
  assert.equal(unexplainedTimers('  // per-pod: this server\'s event loop\n  Meteor.setInterval(() => {'), 0)
  assert.equal(unexplainedTimers('Meteor.setInterval(sweep, 60_000) // per-pod:'), 1, 'a reason, not just the tag')
  assert.equal(unexplainedTimers('Meteor.clearInterval(t)\nsingleton(\'rooms.sweep\', 60_000, sweep)\nconst setIntervalMs = 5'), 0)
  assert.equal(unexplainedTimers('// Meteor.setInterval(old) is gone'), 0)
})

// The periodic jobs that ran on every one of 24-36 servers (speed P2-1), each now one run per period.
const ONE_SERVER = {
  'enterprise/server/meteor.js': ["singleton('connectors.installSweep', 5 * 60000, sweepInstalls)", "singleton('connectors.sweep', 3600000, sweep,", "singleton('miro.sweep',", "singleton('cloudConnect.revokeRetry', 10 * 60_000,"],
  'enterprise/server/connect-hub/meteor.js': ["singleton('connectHub.expireStale', 24 * 60 * 60_000,"],
  'enterprise/server/learn/meteor.js': ["singleton('teamLearning.sweep', SWEEP_MS,"],
  'enterprise/server/live/meteor.js': ["singleton('live.retentionSweep', SWEEP_EVERY_MS,", "singleton('live.stranded', STRANDED_EVERY_MS,"],
  'enterprise/server/recipes/meteor.js': ["once(600000, 'credits',", "once(3600000, 'sweep',", 'singleton(`recipes.${name}`, ms,'],
  'web/app/server/walkthroughs/meteor.js': ["singleton('walkthroughs.sweep', 15 * 60 * 1000, sweep,"],
  'web/app/server/learn/public-courses-meteor.js': ["singleton('courses.indexRule', 3600_000,", "singleton('courses.sourceCheck', 30 * 60_000,"],
  'web/app/server/roster/meteor.js': ["singleton('roster.daily', 60 * 60 * 1000,"],
  'web/app/server/installs/registrations-meteor.js': ["singleton('installRegistrations.prune', DAY_MS, sweep,"],
  'web/app/server/installs/telemetry-meteor.js': ["singleton('telemetry.heartbeat', HOUR_MS, tick,"],
  'web/app/server/installs/meteor.js': ["singleton('installStats.refresh', TICK_MS, tick,"],
  'web/app/server/methods/business.js': ["singleton('business.memberCheck', 60 * 60_000,"],
  'web/app/server/rooms/meteor.js': ["singleton('rooms.sweep', 60 * 1000,"],
  'web/app/server/updates/meteor.js': ["singleton('updates.tick', TICK_MS, run,"],
  'web/app/server/agent-reach/sov-meteor.js': ["singleton('shareOfVoice.tick', TICK_MS, tick,"],
}

test('the jobs that ran on every server run on one per period, through the shared singleton', () => {
  const names = new Map()
  for (const [file, calls] of Object.entries(ONE_SERVER)) {
    const text = readFileSync(join(root, file), 'utf8')
    for (const call of calls) assert.ok(text.includes(call), `${file}: ${call}`)
    const from = file.startsWith('enterprise/') ? "import { singleton } from '/server/singleton'" : "import { singleton } from '../singleton'"
    assert.ok(text.includes(from), `${file}: ${from}`)
    for (const [, name] of text.matchAll(/singleton\('([\w.]+)'/g)) {
      assert.ok(!names.has(name), `${name} is named in ${names.get(name)} and ${file}: one name per job`)
      names.set(name, file)
    }
  }
})
