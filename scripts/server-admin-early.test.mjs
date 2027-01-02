// An administrator who opens an admin address meets the page, never the 404 (2026-12-22: in Chromium more than half of
// the openings showed "This page isn't here"). While a page loads, the question admin.status can reach the server
// before the sign-in has; the server then answered for nobody, and that "no" was kept for the account. Here the app's
// own hook runs in React with the admin route's rule: nothing is drawn while the answer is unknown, an early or failed
// answer is never kept, and people who are not administrators still get the 404.
// Run: node --import ./scripts/one-engine.mjs --test scripts/server-admin-early.test.mjs
import './pay-sheet-render-hooks.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { pathToFileURL } from 'node:url'
import { ASK_AGAIN_MS, adminAnswerFor, createAdminAsker } from '../web/app/imports/api/common/server-admin-asked.mjs'
import { adminLinksFor, adminRouteState } from '../web/app/imports/api/common/server-admin.mjs'

const appRequire = createRequire(new URL('../web/app/package.json', import.meta.url))
const { JSDOM } = await import(pathToFileURL(appRequire.resolve('jsdom')).href)
const win = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://localhost/admin', pretendToBeVisual: true }).window
for (const k of ['window', 'document', 'navigator', 'HTMLElement', 'Element', 'Node']) Object.defineProperty(globalThis, k, { value: win[k], configurable: true, writable: true })
globalThis.IS_REACT_ACT_ENVIRONMENT = true

// The server as this browser meets it: `through` is whether the sign-in has reached it; ADMINS hold the claim.
const ADMINS = new Set(['tim', 'tess', 'tara', 'toni'])
let me, signingIn, through, refuse, calls, watchers
globalThis.__paySheetTest = {
  settings: { public: {} }, userId: () => me, user: () => (me && through ? { _id: me, isAnonymous: me === 'guest' } : undefined), loggingIn: () => signingIn,
  watch: (bump) => { watchers.add(bump); return () => watchers.delete(bump) },
  call: async (name) => {
    assert.equal(name, 'admin.status')
    calls += 1
    if (refuse > 0) { refuse -= 1; throw new Error('no connection') }
    const as = through ? me : null
    return { admin: ADMINS.has(as), userId: as }
  },
}
const React = (await import('app:react')).default
const { act } = await import('app:react')
const { createRoot } = await import('app:react-dom/client')
const { default: useServerAdmin } = await import('../web/app/imports/ui/common/useServerAdmin.js')

// what the route and the menu draw, at every render
let drawn
function Route() {
  const admin = useServerAdmin()
  drawn.push([adminRouteState({ loggingIn: signingIn, userId: me, admin }), adminLinksFor(admin).length > 0])
  return null
}
const beat = (ms = 0) => act(async () => { await new Promise((r) => { setTimeout(r, ms) }) })
const change = (now) => act(async () => { now(); for (const bump of [...watchers]) bump() })
const last = () => drawn.at(-1)
async function open(t, who, given = {}) {
  me = who; signingIn = true; through = false; refuse = 0; calls = 0; watchers = new Set(); drawn = []
  given.set?.()
  const root = createRoot(document.body.appendChild(document.createElement('div')))
  t.after(() => act(async () => root.unmount()))
  await act(async () => { root.render(React.createElement(Route)) })
}

test('while the sign-in is under way nothing is asked, and neither the 404 nor an admin control is drawn', async (t) => {
  await open(t, 'tim')
  await beat(20)
  assert.equal(calls, 0)
  assert.deepEqual([...new Set(drawn.map(String))], ['wait,false'])
  await change(() => { signingIn = false; through = true })
  await beat()
  assert.deepEqual(last(), ['allow', true])
  assert.equal(calls, 1)
  assert.ok(!drawn.some(([state]) => state === 'notfound'), 'never the 404 on the way')
})

test('an answer given before the sign-in reached the server is not kept: asked again, then the page', async (t) => {
  await open(t, 'tess', { set: () => { signingIn = false } }) // a reconnect: signed in here, not there yet
  await beat(20)
  assert.equal(calls, 1)
  assert.deepEqual(last(), ['wait', false], 'an answer for nobody is no answer')
  await change(() => { through = true })
  await beat(ASK_AGAIN_MS[0] + 60)
  assert.deepEqual(last(), ['allow', true])
  assert.ok(!drawn.some(([state]) => state === 'notfound'))
})

test('a failed answer is not kept either', async (t) => {
  await open(t, 'tara', { set: () => { signingIn = false; through = true; refuse = 1 } })
  await beat(20)
  assert.deepEqual(last(), ['wait', false])
  await beat(ASK_AGAIN_MS[0] + 60)
  assert.deepEqual(last(), ['allow', true])
  assert.equal(calls, 2)
})

test('someone who is not an administrator gets the 404, asked once', async (t) => {
  await open(t, 'ann')
  await change(() => { signingIn = false; through = true })
  await beat(20)
  assert.deepEqual(last(), ['notfound', false])
  await beat(ASK_AGAIN_MS[0] + 60)
  assert.equal(calls, 1, 'a real answer is kept')
  assert.ok(!drawn.some(([, links]) => links), 'no admin control on the way')
})

test('a guest and nobody get the 404 with nothing asked', async (t) => {
  await open(t, 'guest', { set: () => { signingIn = false; through = true } })
  await beat(20)
  assert.deepEqual([last(), calls], [['notfound', false], 0])
  await change(() => { me = null })
  assert.deepEqual([last(), calls], [['notfound', false], 0])
})

test('signing in as someone else on the same page asks for that account, and an answer for the one before does not count', async (t) => {
  await open(t, 'bea', { set: () => { signingIn = false; through = true } })
  await beat(20)
  assert.deepEqual(last(), ['notfound', false])
  await change(() => { me = 'toni' })
  await beat(20)
  assert.deepEqual(last(), ['allow', true])
  assert.equal(adminAnswerFor({ admin: true, userId: 'toni' }, 'bea'), null)
  assert.equal(adminAnswerFor({ admin: false }, 'bea'), null)
  assert.equal(adminAnswerFor({ admin: true, userId: null }, null), null)
})

test('it asks again later and later, never in a hurry, and stops when nobody looks', async () => {
  const waits = []
  let asked = 0
  let next = null
  const asker = createAdminAsker({ ask: async () => { asked += 1; return { admin: false, userId: null } }, setTimer: (run, ms) => { waits.push(ms); next = run; return 1 }, clearTimer: () => { next = null } })
  const flush = () => new Promise((r) => { setImmediate(r) })
  const stop = asker.follow('tim', () => assert.fail('no real answer was given'))
  await flush()
  for (let i = 0; i < 6; i += 1) { next(); await flush() }
  assert.deepEqual(waits, [250, 1000, 3000, 10_000, 30_000, 30_000, 30_000])
  assert.equal(asked, 7)
  stop()
  assert.equal(next, null)
})

test('the claim check asks the same way: an early or failed answer is asked again, and an account that left gets no', async () => {
  const said = [{ admin: false, userId: null }, new Error('no connection'), { admin: true, userId: 'tim' }]
  let asked = 0
  const waits = []
  const asker = createAdminAsker({ ask: async () => { const next = said[asked]; asked += 1; if (next instanceof Error) throw next; return next }, setTimer: (run, ms) => { waits.push(ms); setImmediate(run) } })
  assert.equal(await asker.settle('tim', () => true), true)
  assert.deepEqual([asked, waits], [3, ASK_AGAIN_MS.slice(0, 2)])
  assert.equal(await asker.settle('tim', () => true), true)
  assert.equal(asked, 3, 'a real answer is kept')

  assert.equal(await asker.settle('ann', () => false), false, 'nobody else is asked about')
  assert.equal(asked, 3)

  let here = true
  const left = createAdminAsker({ ask: async () => ({ admin: false, userId: null }), setTimer: (run) => { here = false; setImmediate(run) } })
  assert.equal(await left.settle('tim', () => here), false)
  let signedIn = 'tim'
  const switched = createAdminAsker({ ask: async () => { signedIn = 'ann'; return { admin: true, userId: 'tim' } } })
  assert.equal(await switched.settle('tim', () => signedIn === 'tim'), false, 'the account changed while it was asked')

  const auth = readFileSync(new URL('../web/app/imports/api/common/AuthManager.js', import.meta.url), 'utf8')
  assert.match(auth, /return asker\.settle\(userId, \(\) => Meteor\.userId\(\) === userId\)/)
})
