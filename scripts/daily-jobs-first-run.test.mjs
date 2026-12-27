// Jobs of 6 hours or more run soon after a start (firstAfterMs), or a server updated more often than that never
// reaches its first run. singleton (server/startup-lease.mjs createSingleton) keeps each job's last run in the
// database, so the early run is one run for all servers, and a day of several starts is still one run a day.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { createSingleton } from '../web/app/server/startup-lease.mjs'
import { libraryCollection } from './library-test-stores.mjs'

const ROOT = new URL('..', import.meta.url).pathname
const read = (path) => readFileSync(join(ROOT, path), 'utf8')
const HOUR = 3_600_000, DAY = 24 * HOUR, LONG = 6 * HOUR

/** Timers by hand: the first-run timers made, for the test to fire. */
function timers() {
  const once = []
  return { once, setTimeout: (fn, ms) => { once.push({ fn, ms }); return once.length }, setInterval: () => 0, clearTimeout() {}, clearInterval() {} }
}

test('the early run is one run for 24 servers, and five starts in a day still run the job once that day', async () => {
  const locks = libraryCollection()
  let clock = 1_000_000, runs = 0
  const start = async () => {
    const made = Array.from({ length: 24 }, (_, i) => {
      const t = timers()
      createSingleton({ locks, holder: `pod-${i}`, now: () => clock, ...t }).singleton('connectHub.expireStale', DAY, async () => { runs += 1 }, { firstAfterMs: 10 * 60_000 })
      return t.once[0]
    })
    assert.ok(made.every((timer) => timer.ms === 10 * 60_000))
    clock += 10 * 60_000
    await Promise.all(made.map((timer) => timer.fn()))
  }
  await start()
  assert.equal(runs, 1, 'the first start: one server runs it')
  for (let release = 0; release < 4; release += 1) { clock += 4 * HOUR; await start() }
  assert.equal(runs, 1, 'four more starts that day: no second run')
  clock += 6 * HOUR
  await start()
  assert.equal(runs, 2, 'a start the next day runs it again, once')
})

/** Every singleton(...) call in the server code: its file, its text, and its period in ms where it can be read. */
function calls() {
  const files = []
  const walk = (dir) => { for (const name of readdirSync(join(ROOT, dir))) { const path = `${dir}/${name}`; if (statSync(join(ROOT, path)).isDirectory()) { if (name !== 'node_modules') walk(path) } else if (/\.(m?js)$/.test(name) && !/\.test\./.test(name)) files.push(path) } }
  walk('web/app/server'); walk('enterprise/server')
  const found = []
  for (const file of files) {
    const text = read(file)
    if (/startup-lease\.mjs$|server\/singleton\.js$/.test(file)) continue
    for (const at of text.matchAll(/\bsingleton\(/g)) {
      let depth = 0, end = at.index + 'singleton'.length
      for (; end < text.length; end += 1) { if (text[end] === '(') depth += 1; else if (text[end] === ')' && (depth -= 1) === 0) break }
      const call = text.slice(at.index, end + 1)
      const period = call.match(/^singleton\([^,]+,\s*([^,]+),/)?.[1].trim()
      found.push({ file, call, period: periodOf(period, text) })
    }
  }
  return found
}
function periodOf(expression, text) {
  const constant = expression && /^[A-Z_]+$/.test(expression) ? text.match(new RegExp(`const ${expression} = ([\\d_ *]+)\\n`))?.[1] : null
  const plain = constant ?? expression
  return plain && /^[\d_ *]+$/.test(plain) ? plain.replaceAll('_', '').split('*').reduce((a, b) => a * Number(b.trim()), 1) : null
}
// calls whose period is not written beside them, and why each is under 6 hours or has its early run
const ELSEWHERE = {
  'enterprise/server/recipes/meteor.js': (text) => /once\(600000, 'credits'/.test(text) && /once\(3600000, 'sweep'/.test(text) && (text.match(/\bonce\(\d/g) || []).length === 2,
  'enterprise/server/live/meteor.js': () => /export const STRANDED_EVERY_MS = 2 \* 60_000\n/.test(read('enterprise/server/live/retention.mjs')),
}

test('every job of 6 hours or more has an early run, and every other job is shorter', () => {
  const found = calls()
  assert.ok(found.length >= 25, `found ${found.length}`)
  for (const { file, call, period } of found) {
    if (/firstAfterMs/.test(call)) continue
    if (period === null) { assert.ok(ELSEWHERE[file]?.(read(file)), `${file}: ${call.slice(0, 90)}: its period could not be read`); continue }
    assert.ok(period < LONG, `${file}: ${call.slice(0, 90)}: every ${period / HOUR} h with no early run`)
  }
})

test('the daily license refresh and the hub\'s daily expiry run ten minutes after a start', () => {
  assert.match(read('web/app/server/selfhost-options/meteor.js'), /singleton\('selfhostUpgrade\.refresh', 24 \* 60 \* 60_000, async \(\) => \{[\s\S]*?\n    \}, \{ firstAfterMs: 10 \* 60_000 \}\)/)
  assert.match(read('enterprise/server/connect-hub/meteor.js'), /singleton\('connectHub\.expireStale', 24 \* 60 \* 60_000, async \(\) => \{[\s\S]*?\n  \}, \{ firstAfterMs: 10 \* 60_000 \}\)/)
})
