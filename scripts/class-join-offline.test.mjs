// A sign-in card opened with no connection says so, instead of sitting on "Signing you in…" with no word, and signs
// the student in by itself when the connection returns, within two minutes of the scan (card-reconnect.spec.mjs). A slow FIRST connect must NOT read as offline; a RECONNECT attempt (after a loss) must stay
// "offline" so the message does not flicker; 'failed' (Meteor gave up) asks to close the page and scan again: a reload has no card in it. The page stores the derived
// WORD, not Meteor.status() (which hands back the same object mutated in place, so storing it would never re-render).
// (card "small four", item 3, 2026-12-24) — the decision is a pure helper (card-connect.mjs); the wiring is read from
// the source.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { registerHooks } from 'node:module'
import { cardConnectState } from '../web/app/imports/ui/classes/card-connect.mjs'
import { RETRY } from '../web/app/imports/api/common/connection-notice.mjs'

// the page's connection, as the test below sets it
const METEOR = `data:text/javascript,${encodeURIComponent('export const Meteor = new Proxy({}, { get: (_, key) => globalThis.__joinMeteor[key] })')}`
registerHooks({ resolve: (specifier, context, next) => (specifier === 'meteor/meteor' ? { url: METEOR, shortCircuit: true } : next(specifier, context)) })

const src = readFileSync(new URL('../web/app/imports/ui/pages/ClassJoin.jsx', import.meta.url), 'utf8')

test('cardConnectState maps status + online + lostOnce to the word', () => {
  assert.equal(cardConnectState('connecting', true, false), 'working', 'slow first connect still says "Signing you in…"')
  assert.equal(cardConnectState('connected', true, false), 'working')
  assert.equal(cardConnectState('connecting', true, true), 'waiting', 'a reconnect after a loss does not flash back')
  assert.equal(cardConnectState('waiting', true, false), 'waiting')
  assert.equal(cardConnectState('offline', true, false), 'waiting')
  assert.equal(cardConnectState('connecting', false, false), 'waiting', 'the browser itself offline => offline, even on first connect')
  assert.equal(cardConnectState('failed', true, false), 'failed')
})

test('deriving the WORD reflects an in-place status change (storing the mutated object would not)', () => {
  // Meteor.status() returns ONE object it mutates in place; React would never re-render on it. Deriving a primitive
  // word each time means the kept value actually changes as the fields change — and a reconnect retry holds "waiting".
  const s = { status: 'connecting', retryCount: 0 }
  let lost = false
  const derive = () => { if (s.status === 'connected') lost = false; else if (s.status === 'waiting' || s.status === 'offline' || s.status === 'failed') lost = true; return cardConnectState(s.status, true, lost) }
  assert.equal(derive(), 'working', 'first connect')
  s.status = 'waiting'
  assert.equal(derive(), 'waiting', 'connection lost')
  s.status = 'connecting'
  assert.equal(derive(), 'waiting', 'reconnect attempt holds steady — no flash to "Signing you in…"')
  s.status = 'connected'
  assert.equal(derive(), 'working', 'back to working once connected')
})

test('"failed" is its own state — Meteor gave up, so ask for a new scan (a reload has no card in it) rather than promise a retry', () => {
  assert.match(src, /connState === 'failed'[\s\S]*?data-class-join-failed=""[^>]*>We couldn&rsquo;t reach Slatebox\. Close this page and scan your card again\./, 'failed → close and scan again')
})

test('the page stores the derived WORD (not the mutable status object) and updates it reactively', () => {
  assert.match(src, /import \{ cardConnectState \} from '\.\.\/classes\/card-connect\.mjs'/)
  assert.match(src, /const \[connState, setConnState\] = useState\('working'\)/, 'stores the derived word, a primitive')
  assert.doesNotMatch(src, /useState\(\(\) => Meteor\.status\(\)\)/, 'must NOT store the status object (same ref, no re-render)')
  assert.match(src, /let lost = /, 'remembers a loss, rather than trusting retryCount which dips to 0 on reconnect')
  assert.match(src, /Tracker\.autorun\([\s\S]*?setConnState\(cardConnectState\(/, 'derives and sets the word inside the autorun')
  assert.match(src, /connState === 'working'[\s\S]*?Signing you in…[\s\S]*?data-class-join-offline=""[^>]*>You&rsquo;re offline\./, 'working → "Signing you in…"; otherwise the offline message')
})

test('a class code asked for with no connection says so with the card page\'s own first words, and waits for the connection by itself', () => {
  assert.match(src, /looking && !found && !problem && connState !== 'working'[\s\S]*?data-class-join-offline="">You&rsquo;re offline\. We&rsquo;ll find your class as soon as you&rsquo;re back online\./)
  assert.match(src, /if \(Meteor\.status\(\)\.connected\) \{ c\.stop\(\); resolve\(\) \}[\s\S]*?callAsync\('classes\.lookupCode', value\)/, 'asked once the connection is there, never queued press by press')
})

test('the word shown never decides the sign-in: the scan and the connection itself do', () => {
  assert.doesNotMatch(src, /if \(!?(online|offline|connState)\)/, 'the sign-in is not short-circuited by connection state')
  assert.doesNotMatch(src, /(connState)\s*&&\s*(cardSignIn|signInAs)/, 'the sign-in call is not conditioned on connection state')
})

test('a page outside the app tries again at the same pace as the app itself, and at once when the browser is online again', async () => {
  const own = Object.freeze({ minCount: 10, _timeout: () => 300000 }), retry = { ...own }, heard = new Map(), reconnects = []
  let status = { status: 'waiting', connected: false }
  const before = { window: globalThis.window, __joinMeteor: globalThis.__joinMeteor }
  globalThis.window = { addEventListener: (name, fn) => heard.set(name, fn), removeEventListener: (name, fn) => { if (heard.get(name) === fn) heard.delete(name) } }
  globalThis.__joinMeteor = { isClient: true, connection: { _stream: { _retry: retry } }, status: () => status, reconnect: () => reconnects.push(status.status) }
  try {
    const { startQuickReconnect, fullWatchTookOver } = await import('../web/app/imports/api/client/quick-reconnect.mjs')
    const stop = startQuickReconnect()
    // what the connection waits by now is the app's: twice after half a second, then about every second, never past half a minute
    assert.deepEqual({ ...retry }, { ...RETRY })
    assert.deepEqual([retry._timeout(0), retry._timeout(1)], [500, 500])
    for (let n = 0; n < 50; n += 1) {
      const soon = retry._timeout(2), late = retry._timeout(60)
      assert.ok(soon >= 900 && soon <= 1100, `${soon} ms`)
      assert.ok(late <= 37500, `${late} ms`)
    }
    heard.get('online')()
    status = { status: 'connected', connected: true }
    heard.get('online')()
    assert.deepEqual(reconnects, ['waiting'], 'one try, and none while it is connected')
    stop()
    assert.equal(heard.size, 0)
    // the app's own watch takes over: this one does nothing more
    startQuickReconnect()
    fullWatchTookOver()
    assert.equal(heard.size, 0)
    Object.assign(retry, own)
    startQuickReconnect()
    assert.deepEqual([retry._timeout, heard.size], [own._timeout, 0])
  } finally { Object.assign(globalThis, before) }
})
