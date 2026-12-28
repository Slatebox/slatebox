// What the page says about its connection (web/app/imports/api/common/connection-notice.mjs).
// Owner report 2026-12-02: "You are offline. Keep working…" showed "quite often" on a good network, every
// time a deploy restarted the app's server. These tests hold the rules: "offline" only when the browser
// has no network, "Can't reach Slatebox" only when nothing answers at all, and a server coming back shows
// nothing for 5 s and then only a calm "Reconnecting…".
import { strict as assert } from 'node:assert'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import {
  connectionNotice, probeReach, afterReconnect, disconnectCause, liveNow, RETRY, retryDelay, WORDS,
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

// The tries a page makes, in ms after the disconnect, with each try's spread drawn by `random`.
const triesAt = (random, upTo = 60000) => {
  const out = []
  for (let count = 0, t = 0; t <= upTo; count++) { t += retryDelay(count, random); out.push(t) }
  return out
}
const firstTryFrom = (tries, back) => tries.find(t => t >= back)

test('reconnect timing: a server back within 3.5 s is reached before the 5 s quiet time ends; then it backs off', () => {
  // Before (TEST 2026-12-02, a 3 s cut through Cloudflare): 1 s x 1.6^n from the third try. Its third try
  // could come just before the server was back, and the fourth 3 to 5 s later: "Reconnecting…" at 7.3 s.
  const before = cumulative(retryTimes({ minCount: 2, minTimeout: 500, baseTimeout: 1000, exponent: 1.6, maxTimeout: 30000 }, 0))
  assert.ok(before[2] < 3000 && before[3] > QUIET_MS, `the old timing: back at 3 s, next try at ${Math.round(before[3])} ms`)
  assert.equal(RETRY.minTimeout, 500)
  assert.equal(RETRY._timeout(0), 500)
  assert.equal(RETRY._timeout(1), 500)
  const spreads = [() => 0, () => 1, () => 0.5, (() => { let i = 0; return () => (i++ % 2 ? 1 : 0) })()]
  for (const random of spreads) {
    const tries = triesAt(random)
    assert.deepEqual(tries.slice(0, 2), [500, 1000], 'two tries half a second apart')
    // a server back at any moment in the first 10 s is tried within 1.1 s
    for (let back = 1000; back <= 10000; back += 50) {
      assert.ok(firstTryFrom(tries, back) - back <= 1100, `back at ${back} ms, tried at ${Math.round(firstTryFrom(tries, back))} ms`)
    }
    for (let back = 0; back <= 3500; back += 50) {
      // + a few hundred ms for the handshake through the edge (TEST: 150 to 300 ms)
      assert.ok(firstTryFrom(tries, back) <= QUIET_MS - 400, `back at ${back} ms, tried at ${Math.round(firstTryFrom(tries, back))} ms`)
    }
    assert.ok(tries.filter(t => t <= 11000).length <= 12, 'at most 12 tries in the first 11 s')
    const later = tries.slice(1).map((t, i) => t - tries[i]).slice(11)
    assert.ok(later[0] >= 1200, 'backing off after the steady tries')
    assert.ok(later.every(ms => ms <= 30000 * 1.25), 'never past 30 s (+25%)')
  }
  assert.ok(retryDelay(40, () => 1) <= 37500)
})

test('a slate is called live, or not, only where the server gave the page a live room', () => {
  const room = (up, synced) => ({ isCollabConnected: () => up, synced })
  assert.equal(liveNow(room(false), false), null, 'a server set up without live editing')
  assert.equal(liveNow(null, true), null, 'nothing drawn yet')
  assert.equal(liveNow(room(false), true), false)
  assert.equal(liveNow(room(true, false), true), false)
  assert.equal(liveNow(room(true, true), true), true)
  const canvas = readFileSync(new URL('../web/app/imports/ui/pages/Canvas.jsx', import.meta.url), 'utf8')
  assert.match(canvas, /setLiveCheck\(\(\) => liveNow\(slate\.current\?\.v2\?\.collab, liveRoom\.current === id\)\)/)
  assert.match(canvas, /liveRoom\.current = collaboratorDetails\.wsParams\?\.token \? id : null/)
})
