// The provider buttons of /login and /signup stay from the first page to the app's own (2026-12-20). Meteor can say its
// login configuration is here ("ready") before the documents are: on a server just started the three buttons went, then
// came back. This runs the browser's own module (imports/api/client/social-signin.js) with a small reactive Meteor.
// Run: node --import ./scripts/one-engine.mjs --test scripts/sign-in-buttons-steady.test.mjs
import assert from 'node:assert/strict'
import test, { mock } from 'node:test'
import { meteor } from './meteor-stubs.mjs'
import { SERVED_WAIT_MS, shownProviders } from '../web/app/imports/api/common/social-signin.mjs'
import { signInHintHtml } from '../web/app/imports/api/common/sign-in-hint.mjs'

// Tracker, as small as this needs: a computation runs again when something it read has changed.
let current = null
class Dependency {
  readers = new Set()
  depend() { if (current) this.readers.add(current) }
  changed() { const again = [...this.readers]; this.readers.clear(); for (const c of again) c.run() }
}
const autorun = (fn) => {
  const c = { stopped: false, stop() { c.stopped = true }, run() { if (c.stopped) return; const before = current; current = c; try { fn(c) } finally { current = before } } }
  c.run()
  return c
}
const dep = new Dependency()
let ready = false
let docs = []
const arrive = (change) => { change(); dep.changed() }
const config = (service) => ({ service, clientId: `client-${service}`, loginStyle: 'popup' })

meteor.mock('meteor/tracker', { Tracker: { Dependency, autorun } })
meteor.mock('meteor/accounts-base', { Accounts: { loginServicesConfigured: () => { dep.depend(); return ready }, onLogin() {}, onLoginFailure() {} } })
meteor.mock('meteor/service-configuration', { ServiceConfiguration: { configurations: { findOne: ({ service }) => { dep.depend(); return docs.find((d) => d.service === service) } } } })
meteor.mock('meteor/meteor', { Meteor: { loginWithGoogle() {}, loginWithGithub() {}, loginWithMicrosoft() {} } })
meteor.mock('imports/api/client/microsoft-signin', {})
meteor.mock('imports/api/client/guest-handover', { bringOwed() {}, guestHere: () => null, handOverGuest() {}, owedTokens: () => [], sessionToHandOver() {} })

let copies = 0
/** The page as served with these providers, and what it shows from then on. */
async function open(social) {
  ready = false
  docs = []
  const text = />(.*)<\/script>/.exec(signInHintHtml({ social }))[1]
  globalThis.document = { getElementById: (id) => (id === 'sb-sign-in' ? { textContent: text } : null) }
  const page = await import(`../web/app/imports/api/client/social-signin.js?page=${copies += 1}`)
  const seen = []
  autorun(() => seen.push(page.signInButtons().map((p) => p.service + (p.waiting ? ' waiting' : '')).join(', ')))
  return { page, seen }
}
const ALL = ['google', 'github', 'microsoft']
const HELD = 'google waiting, github waiting, microsoft waiting'
const LIVE = 'google, github, microsoft'

test('"ready" before its documents: no button goes, and each works once its own configuration is here', async () => {
  const { page, seen } = await open(ALL)
  assert.deepEqual(seen, [HELD])
  arrive(() => { ready = true })
  assert.equal(seen.at(-1), HELD)
  assert.equal(page.providersKnown(), false, 'the first page is not taken over yet')
  arrive(() => { docs = [config('github')] })
  assert.equal(seen.at(-1), 'google waiting, github, microsoft waiting')
  arrive(() => { docs = ALL.map(config) })
  assert.equal(seen.at(-1), LIVE)
  assert.equal(page.providersKnown(), true)
  assert.ok(seen.every((line) => line.split(', ').length === 3), seen.join(' | '))
  // known: a provider an administrator turns off now goes at once
  arrive(() => { docs = ['google', 'microsoft'].map(config) })
  assert.equal(seen.at(-1), 'google, microsoft')
})

test('a provider turned off since the page was served goes after a while, and never before the list is here', async () => {
  mock.timers.enable({ apis: ['setTimeout'] })
  try {
    const { page, seen } = await open(ALL)
    mock.timers.tick(SERVED_WAIT_MS * 3)
    assert.equal(seen.at(-1), HELD, 'a slow connection holds them')
    arrive(() => { ready = true; docs = ['google', 'github'].map(config) })
    assert.equal(seen.at(-1), 'google, github, microsoft waiting')
    mock.timers.tick(SERVED_WAIT_MS)
    assert.equal(seen.at(-1), 'google, github')
    assert.equal(page.providersKnown(), true)
  } finally { mock.timers.reset() }
})

test('a page served with none shows what the live list has, as before', async () => {
  const { page, seen } = await open([])
  arrive(() => { ready = true })
  assert.equal(page.providersKnown(), true)
  arrive(() => { docs = [config('microsoft')] })
  assert.deepEqual([seen[0], seen.at(-1)], ['', 'microsoft'])
})

test('one order on both pages, and a live provider is never shown as waiting', () => {
  const live = [{ service: 'microsoft', loginStyle: 'auto' }]
  assert.deepEqual(shownProviders({ live, served: [{ service: 'google' }, { service: 'microsoft' }], settled: false }).map((p) => [p.service, p.waiting === true]), [['google', true], ['microsoft', false]])
})
