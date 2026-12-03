// What the page says about its connection (web/app/imports/api/common/connection-notice.mjs).
// Owner report 2026-12-02: "You are offline. Keep working…" showed "quite often" on a good network, every
// time a deploy restarted the app's server. These tests hold the rules: "offline" only when the browser
// has no network, "Can't reach Slatebox" only when nothing answers at all, and a server coming back shows
// nothing for 5 s and then only a calm "Reconnecting…".
import { strict as assert } from 'node:assert'
import test from 'node:test'
import {
  connectionNotice, probeReach, afterReconnect, disconnectCause, RETRY, WORDS,
  QUIET_MS, TRY_NOW_MS, OFFLINE_AFTER_MS,
} from '../web/app/imports/api/common/connection-notice.mjs'

const at = (ms, extra = {}) => connectionNotice({ connected: false, onLine: true, downSince: 0, now: ms, ...extra })

test('connected: nothing to say', () => {
  assert.deepEqual(connectionNotice({ connected: true, onLine: false, downSince: 0, now: 99999 }), { kind: 'none', tryNow: false, recheckIn: null })
})

test('the network is there and the server is coming back: nothing for 5 s, then "Reconnecting…", never "offline"', () => {
  for (const ms of [0, 100, 2500, 4999]) assert.equal(at(ms).kind, 'none', `${ms} ms`)
  assert.equal(at(0).recheckIn, QUIET_MS)
  assert.equal(at(QUIET_MS).kind, 'reconnecting')
  assert.equal(at(QUIET_MS).tryNow, false)
  assert.equal(at(QUIET_MS).recheckIn, TRY_NOW_MS - QUIET_MS)
  assert.equal(at(TRY_NOW_MS).tryNow, true, '"Try now" after 15 s')
  // An hour of a server that does not come back, with the network there: still not "offline".
  for (const ms of [6000, 60_000, 3_600_000]) {
    for (const probe of [null, 'reachable', 'unknown']) assert.equal(at(ms, { probe }).kind, 'reconnecting', `${ms} ms, probe ${probe}`)
  }
  // The browser does not say (undefined): the same.
  assert.equal(at(60_000, { onLine: undefined }).kind, 'reconnecting')
})

test('"You are offline" only when the browser has no network', () => {
  assert.equal(at(0, { onLine: false }).kind, 'none', 'not at the very moment (a network switch)')
  assert.equal(at(OFFLINE_AFTER_MS, { onLine: false }).kind, 'offline')
  assert.equal(at(OFFLINE_AFTER_MS, { onLine: false }).tryNow, true)
  assert.match(WORDS.offline, /^You are offline\. Keep working: your changes are saved when you are back online\.$/)
})

test('nothing answers at all (a network error, not an HTTP answer): "Can\'t reach Slatebox", which is true either way', () => {
  assert.equal(at(QUIET_MS - 1, { probe: 'unreachable' }).kind, 'none', 'still quiet first')
  assert.equal(at(QUIET_MS, { probe: 'unreachable' }).kind, 'unreachable')
  assert.doesNotMatch(WORDS.unreachable, /offline/i)
  assert.doesNotMatch(WORDS.reconnecting, /offline/i)
})

test('only the offline words say "offline"', () => {
  for (const [kind, words] of Object.entries(WORDS)) {
    if (kind === 'offline') continue
    assert.doesNotMatch(words, /offline/i, kind)
  }
})

test('the reachability probe: any HTTP answer (a 502 while the server restarts) is reachable; only a network error is not', async () => {
  const answer = fn => probeReach({ fetch: fn, timeoutMs: 50 })
  assert.equal(await answer(async () => ({ status: 200 })), 'reachable')
  assert.equal(await answer(async () => ({ status: 502 })), 'reachable')
  assert.equal(await answer(async () => ({ status: 503 })), 'reachable')
  assert.equal(await answer(async () => { throw new TypeError('Failed to fetch') }), 'unreachable')
  assert.equal(await answer(() => new Promise(() => {})), 'unknown', 'slow is not offline')
  let asked = null
  await probeReach({ fetch: async (url, init) => { asked = { url, init }; return {} } })
  assert.equal(asked.url, '/readyz')
  assert.equal(asked.init.cache, 'no-store')
  assert.equal(asked.init.credentials, 'omit', 'no cookies: it asks only whether something answers')
})

test('after a notice: "All changes saved" only once every save that waited is answered; a failed save says so', () => {
  assert.equal(afterReconnect({ shown: false, edited: true }), 'none', 'nothing was shown: nothing to take back')
  assert.equal(afterReconnect({ shown: true, edited: false }), 'none', 'nothing waited: nothing to confirm')
  assert.equal(afterReconnect({ shown: true, edited: true, pendingSaves: 2 }), 'saving')
  assert.equal(afterReconnect({ shown: true, edited: true, pendingSaves: 0, waiting: true }), 'saving')
  assert.equal(afterReconnect({ shown: true, edited: true, pendingSaves: 0 }), 'saved')
  assert.equal(afterReconnect({ shown: true, edited: true, pendingSaves: 0, failed: true }), 'failed')
  assert.equal(afterReconnect({ shown: false, edited: false, failed: true }), 'failed')
  assert.equal(WORDS.saved, 'All changes saved')
  assert.match(WORDS.failed, /couldn't be saved/)
})

test('the disconnect report names a cause, never a person', () => {
  assert.equal(disconnectCause({ sawOffline: true, hidden: true, slept: true }), 'offline')
  assert.equal(disconnectCause({ slept: true, hidden: true }), 'hidden', 'a background tab\'s timers stall too')
  assert.equal(disconnectCause({ slept: true }), 'asleep')
  assert.equal(disconnectCause({ hidden: true }), 'hidden')
  assert.equal(disconnectCause({}), 'server')
})

// Meteor's Retry._timeout (packages/retry), with its fuzz at the low and high ends.
function retryTimes(options, fuzzFraction) {
  const { minCount = 2, minTimeout = 10, baseTimeout = 1000, exponent = 2.2, maxTimeout = 300000, fuzz = 0.5 } = options
  return [0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map(count => (count < minCount ? minTimeout
    : Math.min(maxTimeout, baseTimeout * exponent ** count) * (fuzzFraction * fuzz + (1 - fuzz / 2))))
}
const cumulative = list => list.reduce((out, ms) => [...out, (out.at(-1) ?? 0) + ms], [])

test('reconnect timing: the quick tries wait for the replacement server, and the third try comes before the notice', () => {
  // Before: two tries 10 ms apart (still the stopping server in the proxy's list), then 2.4 to 7.3 s.
  const before = cumulative(retryTimes({}, 1))
  assert.ok(before[1] < 100 && before[2] > QUIET_MS, 'the old timing: the third try could land after the 5 s quiet time')
  for (const fuzz of [0, 0.5, 1]) {
    const times = cumulative(retryTimes({ ...RETRY, fuzz: 0.5 }, fuzz))
    assert.equal(times[0], 500)
    assert.equal(times[1], 1000)
    assert.ok(times[2] < QUIET_MS, `three tries inside the quiet time (fuzz ${fuzz}: ${Math.round(times[2])} ms)`)
    assert.ok(retryTimes({ ...RETRY }, fuzz).every(ms => ms <= RETRY.maxTimeout * 1.25), 'never past 30 s (+25%)')
  }
})
