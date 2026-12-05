// The sign-in popup's outcome comes from the server and same-origin channels, never from the window handle
// (enterprise/client/signin-watch.mjs). Owner 2026-12-02 on test: Gamma's popup said "Signed in" while
// the Connect dialog said "Sign-in was canceled": auth.gamma.app's Cross-Origin-Opener-Policy cut the
// popup off, `win.closed` read true at once, the server still said pending, and the old watcher called
// that a cancel.
// Run: node --import ./scripts/enterprise-resolve.mjs --test scripts/signin-watch.test.mjs
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { CLOSED_FOCUSED_GRACE_MS, CLOSED_GRACE_MS, FAILURES, FOCUSED_GRACE_MS, watchSignIn } from '../enterprise/client/signin-watch.mjs'
import { resultPage } from '../enterprise/server/routes.mjs'

const FLOW = 'f' + 'A'.repeat(32)

// A fake clock: intervals fire as time moves, each tick awaited so async checks settle.
function clock() {
  let at = 1_000_000
  let next = 1
  const timers = new Map()
  return {
    now: () => at,
    setInterval: (fn, ms) => { const id = next++; timers.set(id, { fn, ms, due: at + ms }); return id },
    clearInterval: (id) => { timers.delete(id) },
    async advance(ms) {
      const end = at + ms
      for (;;) {
        const due = [...timers.entries()].filter(([, t]) => t.due <= end).sort((a, b) => a[1].due - b[1].due)[0]
        if (!due) break
        const [, t] = due
        at = t.due
        t.due += t.ms
        t.fn()
        for (let i = 0; i < 5; i++) await Promise.resolve()
      }
      at = end
      for (let i = 0; i < 5; i++) await Promise.resolve()
    },
    get live() { return timers.size },
  }
}

// The server's flow, as connectors.signInStatus answers it.
function server(initial = 'pending') {
  const s = { status: initial, asked: 0 }
  s.check = async () => { s.asked++; return s.status === 'failed' ? { status: 'failed', code: 'token_failed', message: 'The server didn\'t finish the sign-in. Try again.' } : { status: s.status } }
  return s
}

function channel() {
  let deliver = null
  let open = false
  return {
    listen: (fn) => { deliver = fn; open = true; return () => { open = false } },
    send: (m) => deliver?.(m),
    get open() { return open },
  }
}

const settled = async (promise) => {
  let value = 'unsettled'
  promise.then((v) => { value = v })
  for (let i = 0; i < 10; i++) await Promise.resolve()
  return value
}

test('a window cut off by its sign-in page (closed reads true at once) is not a cancel; the callback\'s message and the server finish it', async () => {
  const c = clock()
  const s = server()
  const ch = channel()
  let gone = 0
  const watch = watchSignIn({ flowId: FLOW, check: s.check, isClosed: () => true, listen: ch.listen, onWindowClosed: () => gone++, ...c })
  // The person is still signing in on the provider's page for a minute: the window reads closed.
  await c.advance(60_000)
  assert.equal(await settled(watch.promise), 'unsettled', 'still waiting, not "Sign-in was canceled"')
  assert.equal(gone, 1, 'the page is told once that the window reads closed')
  // The callback finishes the flow on the server, then posts its message: the dialog asks and is done.
  s.status = 'done'
  const asked = s.asked
  ch.send({ type: 'agent-sign-in', ok: true, flowId: FLOW, code: null })
  await c.advance(0)
  assert.deepEqual(await settled(watch.promise), { ok: true })
  assert.equal(s.asked, asked + 1, 'the message made it ask the server at once')
  assert.equal(ch.open, false, 'the channel is closed after')
  assert.equal(c.live, 0, 'every timer stopped')
})

test('with no message at all (channel blocked), the server poll alone reaches done', async () => {
  const c = clock()
  const s = server()
  const watch = watchSignIn({ flowId: FLOW, check: s.check, isClosed: () => true, ...c })
  await c.advance(90_000)
  s.status = 'done'
  await c.advance(1500)
  assert.deepEqual(await settled(watch.promise), { ok: true })
})

test('a message never decides by itself: ok from the channel while the server says pending keeps waiting', async () => {
  const c = clock()
  const s = server()
  const ch = channel()
  const watch = watchSignIn({ flowId: FLOW, check: s.check, listen: ch.listen, ...c })
  ch.send({ type: 'agent-sign-in', ok: true, flowId: FLOW })
  await c.advance(0)
  assert.equal(await settled(watch.promise), 'unsettled')
})

test('another flow\'s message, or one with no flow id, does not even prompt a question', async () => {
  const c = clock()
  const s = server('done')
  const ch = channel()
  const watch = watchSignIn({ flowId: FLOW, check: s.check, listen: ch.listen, ...c })
  ch.send({ type: 'agent-sign-in', ok: true, flowId: 'f' + 'B'.repeat(32) })
  ch.send({ type: 'agent-sign-in', ok: true })
  ch.send({ type: 'other', ok: true, flowId: FLOW })
  await c.advance(0)
  assert.equal(s.asked, 0)
  assert.equal(await settled(watch.promise), 'unsettled')
  await c.advance(1500)
  assert.deepEqual(await settled(watch.promise), { ok: true }, 'the poll still finds it')
})

test('a window really closed: canceled only after the grace period, with the server still pending', async () => {
  const c = clock()
  const s = server()
  const watch = watchSignIn({ flowId: FLOW, check: s.check, isClosed: () => true, ...c })
  await c.advance(CLOSED_GRACE_MS - 2000)
  assert.equal(await settled(watch.promise), 'unsettled')
  await c.advance(3000)
  assert.deepEqual(await settled(watch.promise), { ok: false, code: 'closed', message: FAILURES.closed })
})

test('a real close is a cancel soon: focus came back to this page and stayed, server still pending', async () => {
  const c = clock()
  const s = server()
  const watch = watchSignIn({ flowId: FLOW, check: s.check, isClosed: () => true, isFocused: () => true, ...c })
  await c.advance(FOCUSED_GRACE_MS - 1000)
  assert.equal(await settled(watch.promise), 'unsettled')
  await c.advance(2000)
  assert.deepEqual(await settled(watch.promise), { ok: false, code: 'closed', message: FAILURES.closed })
  assert.ok(FOCUSED_GRACE_MS <= 15000, 'a real close is said within seconds, not minutes')
})

test('a cut-off popup the person is still in keeps focus away from this page: no early cancel', async () => {
  const c = clock()
  const s = server()
  let focused = false
  const watch = watchSignIn({ flowId: FLOW, check: s.check, isClosed: () => true, isFocused: () => focused, ...c })
  await c.advance(90_000)
  assert.equal(await settled(watch.promise), 'unsettled')
  // A glance back at this page shorter than the grace, then back to the popup: still waiting.
  focused = true
  await c.advance(FOCUSED_GRACE_MS - 3000)
  focused = false
  await c.advance(30_000)
  focused = true
  await c.advance(FOCUSED_GRACE_MS - 3000)
  assert.equal(await settled(watch.promise), 'unsettled', 'focus has to be held, not added up')
  s.status = 'done'
  await c.advance(1500)
  assert.deepEqual(await settled(watch.promise), { ok: true })
})

test('focus back here but the server already says done: Connected, never canceled', async () => {
  const c = clock()
  const s = server()
  const watch = watchSignIn({ flowId: FLOW, check: s.check, isClosed: () => true, isFocused: () => true, ...c })
  await c.advance(5000)
  s.status = 'done'
  await c.advance(FOCUSED_GRACE_MS)
  assert.deepEqual(await settled(watch.promise), { ok: true })
})

test('a closed window does not ask the server every window tick', async () => {
  const c = clock()
  const s = server()
  watchSignIn({ flowId: FLOW, check: s.check, isClosed: () => true, ...c })
  await c.advance(60_000)
  // The 1.5 s poll (40) plus the one question when it first read closed; not the 600 ms tick (100).
  assert.ok(s.asked <= 42, `asked ${s.asked} times in a minute`)
})

test('spoofed channel messages cannot finish it: a matching ok message while the server says failed ends failed', async () => {
  const c = clock()
  const s = server('failed')
  const ch = channel()
  const watch = watchSignIn({ flowId: FLOW, check: s.check, listen: ch.listen, ...c })
  ch.send({ type: 'agent-sign-in', ok: true, flowId: FLOW })
  await c.advance(0)
  assert.equal((await settled(watch.promise)).ok, false)
})

test('an open window is never canceled by the window watch; the overall timeout ends it', async () => {
  const c = clock()
  const s = server()
  const watch = watchSignIn({ flowId: FLOW, check: s.check, isClosed: () => false, timeoutMs: 600_000, ...c })
  await c.advance(599_000)
  assert.equal(await settled(watch.promise), 'unsettled')
  await c.advance(6000)
  assert.deepEqual(await settled(watch.promise), { ok: false, code: 'timeout', message: FAILURES.timeout })
})

test('the server\'s failure is said in its own words; unknown (not this person\'s flow) ends it too', async () => {
  const c = clock()
  const s = server('failed')
  const watch = watchSignIn({ flowId: FLOW, check: s.check, ...c })
  await c.advance(1500)
  assert.deepEqual(await settled(watch.promise), { ok: false, code: 'token_failed', message: 'The server didn\'t finish the sign-in. Try again.' })
  const c2 = clock()
  const other = watchSignIn({ flowId: FLOW, check: async () => ({ status: 'unknown', message: 'Start the sign-in again.' }), ...c2 })
  await c2.advance(1500)
  assert.deepEqual(await settled(other.promise), { ok: false, code: 'failed', message: 'Start the sign-in again.' })
})

test('a check that throws (offline for a moment) is asked again, not taken as an answer', async () => {
  const c = clock()
  let n = 0
  const watch = watchSignIn({ flowId: FLOW, check: async () => { n++; if (n < 3) throw new Error('offline'); return { status: 'done' } }, ...c })
  await c.advance(1500)
  await c.advance(1500)
  assert.equal(await settled(watch.promise), 'unsettled')
  await c.advance(1500)
  assert.deepEqual(await settled(watch.promise), { ok: true })
})

test('Cancel, poke and fail', async () => {
  const c = clock()
  const s = server()
  const watch = watchSignIn({ flowId: FLOW, check: s.check, ...c })
  s.status = 'done'
  watch.poke()
  assert.deepEqual(await settled(watch.promise), { ok: true }, 'poke asks now (focus back on the page)')
  const c2 = clock()
  const w2 = watchSignIn({ flowId: FLOW, check: server().check, ...c2 })
  w2.cancel()
  assert.deepEqual(await settled(w2.promise), { ok: false, code: 'cancelled', message: FAILURES.closed })
  assert.equal(c2.live, 0)
  const c3 = clock()
  const w3 = watchSignIn({ flowId: FLOW, check: server().check, ...c3 })
  w3.fail('blocked', FAILURES.blocked)
  assert.deepEqual(await settled(w3.promise), { ok: false, code: 'blocked', message: FAILURES.blocked })
})

test('the callback page names its flow in both channels and closes itself when it worked', () => {
  const { html } = resultPage({ ok: true, title: 'Signed in', message: 'You\'re signed in to mcp.gamma.app.', flowId: FLOW })
  assert.match(html, new RegExp(`"flowId":"${FLOW}"`))
  assert.match(html, /new BroadcastChannel\("slatebox-agent-sign-in"\)/)
  assert.match(html, /localStorage\.setItem\("slatebox-agent-sign-in"/)
  assert.match(html, /setTimeout\(function\(\)\{window\.close\(\)\}/)
  assert.doesNotMatch(html, /window\.opener/, 'the page never relies on its opener')
})

test('signin.js decides by the watcher, not by win.closed', () => {
  const source = readFileSync(new URL('../enterprise/client/signin.js', import.meta.url), 'utf8')
  assert.match(source, /watchSignIn\(\{/)
  assert.match(source, /Meteor\.callAsync\('connectors\.signInStatus', \{ flowId \}\)/)
  assert.match(source, /isClosed: \(\) => win\.closed/)
  assert.match(source, /isFocused: onWindowClosed \? null : \(\) => document\.visibilityState !== 'hidden' && document\.hasFocus\(\)/, 'a real close ends soon where the page shows no hint of its own')
  assert.doesNotMatch(source, /if \(!win\.closed\) return/, 'no closed poll of its own that cancels')
  assert.doesNotMatch(source, /window\.opener|postMessage/)
})

// TEST (2026-12-05): closing Microsoft's sign-in window left Import a diagram on "Connecting…" for 12 s (the focus grace).
test('closedFocusedGraceMs: a window first read closed with focus already here ends in seconds, server still pending', async () => {
  const c = clock()
  const s = server()
  const watch = watchSignIn({ flowId: FLOW, check: s.check, isClosed: () => true, isFocused: () => true, closedFocusedGraceMs: CLOSED_FOCUSED_GRACE_MS, ...c })
  await c.advance(CLOSED_FOCUSED_GRACE_MS + 1000)
  assert.deepEqual(await settled(watch.promise), { ok: false, code: 'closed', message: FAILURES.closed })
  assert.ok(CLOSED_FOCUSED_GRACE_MS + 1000 < FOCUSED_GRACE_MS)
})

test('closedFocusedGraceMs: a window that read closed while the person was in it (cut off) keeps the long rules', async () => {
  const c = clock()
  const s = server()
  let focused = false
  const watch = watchSignIn({ flowId: FLOW, check: s.check, isClosed: () => true, isFocused: () => focused, closedFocusedGraceMs: CLOSED_FOCUSED_GRACE_MS, ...c })
  await c.advance(30_000)
  focused = true
  await c.advance(FOCUSED_GRACE_MS - 3000)
  assert.equal(await settled(watch.promise), 'unsettled', 'focus back later: the 12 s focus grace, not the short one')
  await c.advance(4000)
  assert.deepEqual(await settled(watch.promise), { ok: false, code: 'closed', message: FAILURES.closed })
})

test('closedFocusedGraceMs: closed with focus here but the server says done: Connected, never canceled', async () => {
  const c = clock()
  const s = server('done')
  const watch = watchSignIn({ flowId: FLOW, check: s.check, isClosed: () => true, isFocused: () => true, closedFocusedGraceMs: CLOSED_FOCUSED_GRACE_MS, ...c })
  await c.advance(CLOSED_FOCUSED_GRACE_MS + 1000)
  assert.deepEqual(await settled(watch.promise), { ok: true })
})

test('Import a diagram\'s Microsoft connect passes the short grace; signin.js hands it to the watcher', () => {
  const dialog = readFileSync(new URL('../enterprise/client/MicrosoftImport.jsx', import.meta.url), 'utf8')
  assert.match(dialog, /followSignIn\(win, started, \{ closedFocusedGraceMs: CLOSED_FOCUSED_GRACE_MS \}\)/)
  const signin = readFileSync(new URL('../enterprise/client/signin.js', import.meta.url), 'utf8')
  assert.match(signin, /\.\.\.\(closedFocusedGraceMs && \{ closedFocusedGraceMs \}\)/)
})
