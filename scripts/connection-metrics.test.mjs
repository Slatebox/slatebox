// How often browsers lose the app's server, and what they were shown (server/metrics/connection-metrics.mjs):
// one [connections] line per window, counts and durations only, so the rate of "Reconnecting" and
// "offline" on prod can be read from the logs (owner report 2026-12-02).
import { strict as assert } from 'node:assert'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { cleanReport, createConnectionMetrics } from '../web/app/server/metrics/connection-metrics.mjs'

const read = path => readFileSync(new URL('../web/app/' + path, import.meta.url), 'utf8')

test('a report is the five fields and nothing else; anything else is dropped', () => {
  assert.deepEqual(cleanReport({ downMs: 812.4, retries: 2, cause: 'server', notice: 'none', unreachable: false, userId: 'u1', slate: 'abc' }),
    { downMs: 812, retries: 2, cause: 'server', notice: 'none', unreachable: false })
  for (const bad of [null, [], 'x', { downMs: -1, retries: 0, cause: 'server', notice: 'none' },
    { downMs: 5, retries: 1.5, cause: 'server', notice: 'none' }, { downMs: 5, retries: 0, cause: 'me', notice: 'none' },
    { downMs: 5, retries: 0, cause: 'server', notice: '<b>' }, { downMs: Infinity, retries: 0, cause: 'server', notice: 'none' }]) {
    assert.equal(cleanReport(bad), null, JSON.stringify(bad))
  }
  assert.equal(cleanReport({ downMs: 1e12, retries: 1e9, cause: 'offline', notice: 'offline' }).downMs, 86_400_000)
})

test('one line per window: closes by cause, reports by cause and notice, p50/p95 of time and tries; none when quiet', () => {
  const lines = []
  let clock = Date.parse('2026-12-02T01:00:00Z')
  const metrics = createConnectionMetrics({ now: () => clock, log: line => lines.push(line) })
  assert.equal(metrics.flush(), null)
  for (let i = 0; i < 10; i++) metrics.opened()
  for (let i = 0; i < 8; i++) metrics.closed(true)
  metrics.closed(false)
  for (let i = 1; i <= 20; i++) assert.ok(metrics.report({ downMs: i * 100, retries: i % 3, cause: i === 20 ? 'offline' : 'server', notice: i === 20 ? 'offline' : 'none' }))
  assert.equal(metrics.report({ downMs: 'x' }), false)
  clock += 300_000
  const line = metrics.flush()
  assert.deepEqual(line, {
    at: '2026-12-02T01:00:00.000Z', s: 300, open: 10, closed: { shutdown: 8, other: 1 },
    reports: { n: 20, cause: { server: 19, offline: 1 }, notice: { none: 19, offline: 1 }, unreachable: 0, downMs: [1000, 1900], retries: [1, 2] },
  })
  assert.equal(lines.length, 1)
  assert.match(lines[0], /^\[connections\] \{"at":"2026-12-02T01:00:00\.000Z"/)
  assert.doesNotMatch(lines[0], /user|slate|ip|address/i)
  assert.equal(metrics.flush(), null, 'the next window starts empty')
})

test('a slate\'s stalled start: which step and what was unanswered, names of this server\'s methods only', () => {
  let clock = Date.parse('2026-12-18T08:10:00Z')
  const metrics = createConnectionMetrics({ now: () => clock, log: () => {}, isMethod: name => ['login', 'slates.open'].includes(name) })
  const start = { step: 'login', how: 'recovered', waitedMs: 15210.4, connected: true, state: 'queued', behind: ['slates.open', 'someone@example.com'], userId: 'u1', token: 't' }
  assert.equal(metrics.report({ start }), true)
  for (const bad of [{ step: 'me' }, { how: 'x' }, { waitedMs: -1 }, { state: '<b>' }, { behind: 'slates.open' }, { behind: Array(6).fill('login') }]) {
    assert.equal(metrics.report({ start: { ...start, ...bad } }), false, JSON.stringify(bad))
  }
  clock += 300_000
  const line = metrics.flush()
  assert.deepEqual(line.starts, { n: 1, rows: [{ step: 'login', how: 'recovered', waitedMs: 15210, connected: true, state: 'queued', behind: ['slates.open', 'other'] }] })
  for (let i = 0; i < 50; i++) metrics.report({ start })
  const many = metrics.flush()
  assert.equal(many.starts.n, 50)
  assert.equal(many.starts.rows.length, 20)
  metrics.opened()
  assert.equal('starts' in metrics.flush(), false, 'nothing said when nothing stalled')
})

test('a saved drawing the page had to fetch itself: how, how it ended and how long, in numbers; nothing else is taken, none written when there were none', () => {
  const metrics = createConnectionMetrics()
  assert.equal(metrics.report({ landing: { how: 'refused', end: 'drawn', waitedMs: 210.4, notes: 31, here: 31, words: 'Ana' } }), true)
  assert.equal(metrics.report({ landing: { how: 'missing', end: 'failed', waitedMs: 7000, notes: 29, here: 0 } }), true)
  for (const landing of ['x', { how: 'Ana', end: 'drawn', waitedMs: 1, notes: 1, here: 1 }, { how: 'late', end: 'drawn', waitedMs: 'long', notes: 1, here: 1 }, { how: 'late', end: 'drawn', waitedMs: -1, notes: 1, here: 1 }]) assert.equal(metrics.report({ landing }), false)
  const line = metrics.flush()
  assert.deepEqual([line.landings.n, line.landings.how, line.landings.end, line.landings.lacked], [2, { refused: 1, missing: 1 }, { drawn: 1, failed: 1 }, 29])
  assert.doesNotMatch(JSON.stringify(line), /Ana/)
  metrics.closed?.('other')
  assert.equal(metrics.flush()?.landings, undefined)
})

test('wired: every connection counted, closes while stopping are "shutdown", reports rate-limited, the last window written as it stops', () => {
  const wiring = read('server/metrics/connection.js')
  assert.match(wiring, /Meteor\.onConnection\(\(connection\) => \{\n\s+metrics\.opened\(\)\n\s+connection\.onClose\(\(\) => metrics\.closed\(isStopping\(\)\)\)/)
  assert.match(wiring, /DDPRateLimiter\.addRule\(\{ type: 'method', name: CONSTANTS\.methods\.connection\.report, connectionId: \(\) => true \}, 6, 60000\)/)
  assert.match(wiring, /onTerminate\(/)
  assert.match(read('server/main.js'), /import '\.\/metrics\/connection'/)
  assert.match(read('imports/api/common/constants.js'), /connection: \{\n\s+report: 'connection\.report',/)
})
