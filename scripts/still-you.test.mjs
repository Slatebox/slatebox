// "Are you still Maya?" on a student's page (imports/api/common/still-you.mjs, components/StillYou.jsx): when it asks, what is
// drawn meanwhile, and that every way out of an account forgets what the question goes by. The account's side, which sync or
// answer sets the mark and takes it off, is in roster-same-student.test.mjs; the page itself is walked in a browser.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { SESSION_USER_FIELDS } from '../web/app/imports/api/common/account-kind.mjs'
import { forgetAtSessionEnd, forgetWordsHere } from '../web/app/imports/api/common/clear-browser-storage.mjs'
import { PAUSE_MS, STILL_KEY, asksHere, keep, keptOf, paused, stillYou } from '../web/app/imports/api/common/still-you.mjs'

const read = (path) => readFileSync(new URL(`../web/app/${path}`, import.meta.url), 'utf8')
const NOW = 1_800_000_000_000
const asked = { _id: 'maya', isAnonymous: false, classroom: { student: true, askSince: new Date(NOW) } }
const plain = { _id: 'maya', isAnonymous: false, classroom: { student: true } }
const of = (more) => stillYou({ userId: 'maya', path: '/slates', now: NOW, ...more })
function memory(rows = {}) {
  const map = new Map(Object.entries(rows))
  return { get length() { return map.size }, key: (i) => [...map.keys()][i] ?? null, getItem: (key) => map.get(key) ?? null, setItem: (key, value) => map.set(key, String(value)), removeItem: (key) => map.delete(key) }
}

test('a page that is opened asks first, whenever somebody was last at work', () => {
  for (const at of [0, NOW - 1000, NOW]) assert.equal(of({ user: asked, at }), 'ask')
  assert.equal(of({ user: plain }), 'open')
  assert.equal(of({ user: { _id: 'maya', isAnonymous: false } }), 'open')
})

test('whoever is at work goes on; after a pause the page asks again', () => {
  const on = (ago) => of({ user: asked, answered: true, at: NOW - ago })
  assert.equal(on(0), 'open')
  assert.equal(on(PAUSE_MS - 1), 'open')
  assert.equal(on(PAUSE_MS), 'ask')
  assert.equal(on(12 * 60 * 60 * 1000), 'ask')
  // never seen at work, and a clock that went back
  assert.equal(paused(0, NOW), true)
  assert.equal(paused(NOW + PAUSE_MS, NOW), true)
  assert.equal(paused(NOW + 1000, NOW), false)
})

test('before the account has come, the page goes by what this browser kept', () => {
  const kept = (more) => ({ id: 'maya', name: 'Maya', asks: false, at: NOW, ...more })
  assert.equal(of({ kept: kept({ asks: true }) }), 'ask')
  assert.equal(of({ kept: kept() }), 'hold', 'a student: nothing is drawn until it is known')
  assert.equal(of({ kept: kept(), late: true }), 'open')
  assert.equal(of({ kept: kept({ asks: true }), late: true }), 'ask', 'without a connection too')
  // somebody else's, or nobody's: as on any page
  assert.equal(of({ kept: kept({ id: 'eli', asks: true }) }), 'open')
  assert.equal(of({}), 'open')
  // an account that came only in part is not known yet
  assert.equal(of({ user: { _id: 'maya' }, kept: kept() }), 'hold')
  // Yes counts without a connection, until the next pause
  assert.equal(of({ kept: kept({ asks: true }), answered: true, at: NOW }), 'open')
  assert.equal(of({ kept: kept({ asks: true }), answered: true, at: NOW - PAUSE_MS }), 'ask')
  // and what the server says stands over what was kept
  assert.equal(of({ user: plain, kept: kept({ asks: true }) }), 'open')
})

test('nobody signed in, and the pages that sign somebody in, are not asked', () => {
  assert.equal(stillYou({ user: null, kept: { id: 'maya', asks: true } }), 'open')
  for (const path of ['/login', '/login/a@b.example', '/c', '/c/card/x', '/lti/done', '/sso/done', '/classes/signed-in', '/schools/sign-in', '/device']) assert.equal(asksHere(path), false, path)
  for (const path of ['/', '/classes', '/canvas/ab', '/courses/x', '/present/x', '/classes/signed-inside', '/community', '/loginx']) assert.equal(asksHere(path), true, path)
})

test('what the browser keeps: read as written, nothing from a broken row, and gone with the session', () => {
  const local = memory({ other: '1' })
  const row = { id: 'maya', name: 'Maya', asks: true, at: NOW }
  keep(local, row)
  assert.deepEqual(keptOf(local), row)
  for (const broken of ['', '{', 'null', '[]', '{"id":7}', '{"id":""}']) assert.equal(keptOf(memory({ [STILL_KEY]: broken })), null, broken)
  assert.equal(keptOf(null), null)
  assert.doesNotThrow(() => keep(null, row))
  forgetAtSessionEnd({ local })
  assert.equal(keptOf(local), null)
  keep(local, row)
  forgetWordsHere({ local, session: memory(), userId: 'maya', everyone: true })
  assert.equal(keptOf(local), null)
  assert.equal(local.getItem('other'), '1')
})

test('the mark comes with the login itself, and the question stands around every page', () => {
  assert.equal(SESSION_USER_FIELDS['classroom.askSince'], 1)
  const main = read('client/main.jsx')
  assert.ok(main.indexOf('<StillYou>') > 0 && main.indexOf('<StillYou>') < main.indexOf('<Routes>') && main.indexOf('</Routes>') < main.indexOf('</StillYou>'))
  // (the page is drawn at once where no student is known here; else when the part that asks says so)
  const gate = read('imports/ui/components/StillYou.jsx')
  assert.match(gate, /\{open && children\}/)
  assert.ok(gate.includes(`getItem('${STILL_KEY}')`))
  assert.match(gate, /const Asks = lazy\(\(\) => import\('\.\/StillYouAsks'\)\)/)
  const part = read('imports/ui/components/StillYouAsks.jsx')
  assert.match(part, /if \(state === 'open'\) onDraw\(true\)/)
  assert.match(part, /showModal\(\)/)
  assert.match(read('imports/api/client/signOut.js'), /export async function handOn\(\) \{[^}]*sendAllKept\(\)\)\n  await signOutHere\(\{ forget: true, asked: true \}\)\n  leave\(SIGN_IN_PATH\)/)
})
