// The account's fields on the page while the pages' own subscriptions change hands (web/app/imports/api/common/account-feed.mjs),
// on a stand-in for what the server does with them: a field is on the page while one subscription that is ready sends it.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { holdAccount } from '../web/app/imports/api/common/account-feed.mjs'

const PEOPLE = { ben: { _id: 'ben', orgId: 'red', createdAt: 1 }, ada: { _id: 'ada', orgId: 'blue', createdAt: 1 } }

function page() {
  let now = 0, me = null, signingIn = false, runs = []
  const subs = new Set(), later = [], seen = []
  const user = () => { if (!me) return null; const sent = [...subs].some((one) => one.for === me && one.ready); return sent ? { ...PEOPLE[me] } : { _id: me } }
  const look = () => { const team = user()?.orgId ?? null, last = seen.at(-1); if (!last || last[1] !== team || last[2] !== me) seen.push([now, team, me]) }
  // (an answer takes 120 ms, as measured; one asked for while signing in is answered for the person signed in)
  const answer = (sub) => later.push([now + 120, () => { sub.for = me; sub.ready = true }])
  const subscribe = () => { const sub = { for: null, ready: false }; subs.add(sub); answer(sub); return { stop: () => subs.delete(sub) } }
  const Tracker = { autorun(fn) { const run = { fn, held: null }; run.go = () => { const was = run.held; run.asked = false; fn(); if (!run.asked) { was?.stop(); run.held = null } }; runs.push(run); Tracker.now = run; run.go(); return run } }
  const change = (fn) => { fn(); for (const run of runs) { Tracker.now = run; run.go() } look() }
  return {
    seen, subs, user, subscribe,
    hold: () => holdAccount({ Tracker, wanted: () => Boolean(me || signingIn), ask: () => { const run = Tracker.now; run.asked = true; run.held ??= subscribe() } }),
    begin: () => change(() => { signingIn = true }),
    // (the server sends every subscription's fields anew for whoever is signed in now)
    signedIn: (who) => change(() => { me = who; signingIn = false; for (const sub of subs) { sub.ready = false; answer(sub) } }),
    signOut: () => change(() => { me = null; for (const sub of subs) sub.ready = false }),
    wait(ms) { for (const until = now + ms; ;) { later.sort((a, b) => a[0] - b[0]); if (!later.length || later[0][0] > until) { now = until; look(); return } const [at, fn] = later.shift(); now = at; fn(); look() } },
  }
}

/** A sign-in by the form: the sign-in page asks for the account, ends as the app takes over, and the app asks again. */
function signIn(at, who = 'ben') {
  const form = at.subscribe()
  at.wait(200); at.begin(); at.wait(60); at.signedIn(who); at.wait(121)
  form.stop(); at.wait(4)
  const app = at.subscribe(); at.wait(500)
  return app
}
const teams = (at) => at.seen.map(([, team]) => team)

test('a team that is there stays while the sign-in page makes way for the app', () => {
  const before = page(); signIn(before)
  assert.deepEqual(teams(before), [null, null, 'red', null, 'red'], 'the case is there: without it the team goes and comes back')
  const now = page(); now.hold(); signIn(now)
  assert.deepEqual(teams(now), [null, null, 'red'])
})

test('nothing of the account outlasts it: signed out, somebody else, a team left', () => {
  const at = page(); at.hold(); const app = signIn(at)
  assert.equal(at.user().orgId, 'red')
  at.signOut(); assert.equal(at.user(), null); assert.deepEqual([...at.subs].length, 1, 'only the app\'s own is left'); app.stop()
  at.begin(); at.signedIn('ada'); assert.equal(at.user().orgId, undefined, 'never the team of whoever was here before')
  at.wait(500); assert.equal(at.user().orgId, 'blue')
  const { orgId } = PEOPLE.ada; delete PEOPLE.ada.orgId
  assert.equal(at.user().orgId, undefined, 'a team that was left is gone at once'); PEOPLE.ada.orgId = orgId
})

test('nobody signed in: nothing is asked for', () => { const at = page(); at.hold(); at.wait(500); assert.equal(at.subs.size, 0) })
