// The guest a project's link makes at a slate's own address (/canvas/<id>?p=<key>): when the page makes one, and how long the
// slate waits for it (imports/api/client/guest-by-link.mjs, Canvas.jsx).
// Run: node --test scripts/guest-by-link.test.mjs
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { GUEST_WAIT_MS, guestByLink, openWithGuest } from '../web/app/imports/api/client/guest-by-link.mjs'

test('a guest is made for a project link\'s key and nothing else', () => {
  const yes = { embed: undefined, userId: null, projectKey: 'k'.repeat(24), mayStartGuest: true }
  assert.equal(guestByLink(yes), true)
  assert.equal(guestByLink({ ...yes, projectKey: null }), false, 'any other shared slate: a visitor, no account')
  assert.equal(guestByLink({ ...yes, mayStartGuest: false }), false, 'someone who signed out here')
  assert.equal(guestByLink({ ...yes, embed: '1' }), false, 'an embed')
  assert.equal(guestByLink({ ...yes, userId: 'ana' }), false, 'someone signed in')
})

/** The server answers when the test says so; the clock is the test's too. */
function world() {
  const said = []
  let answer = null, fail = null, timer = null
  const run = openWithGuest({
    make: () => new Promise((resolve, reject) => { answer = resolve; fail = reject }),
    open: async () => { said.push('open') },
    late: async () => { said.push('late') },
    setTimer: (fn, ms) => { timer = { fn, ms }; return 1 }, clearTimer: () => { timer = null },
  })
  const settle = () => new Promise((resolve) => { setImmediate(resolve) })
  return { said, run, settle, answer: () => answer(), fail: () => fail(new Error('refused')), timer: () => timer, pass: () => timer.fn() }
}

test('the guest in time: the slate opens with their rights, once', async () => {
  const w = world()
  await w.settle()
  assert.deepEqual(w.said, [], 'it waits')
  assert.equal(w.timer().ms, GUEST_WAIT_MS)
  assert.ok(GUEST_WAIT_MS <= 3000)
  w.answer()
  await w.run
  await w.settle()
  assert.deepEqual(w.said, ['open'])
  assert.equal(w.timer(), null)
})

test('a server that answers late: the slate opens meanwhile, and the rights come after', async () => {
  const w = world()
  await w.settle()
  w.pass()
  await w.run
  await w.settle()
  assert.deepEqual(w.said, ['open'])
  w.answer()
  await w.settle()
  assert.deepEqual(w.said, ['open', 'late'])
})

test('a guest who comes while the slate is still opening: the rights wait until it is open', async () => {
  const said = []
  let opened
  let answer
  let pass
  const run = openWithGuest({ make: () => new Promise((r) => { answer = r }), open: () => new Promise((r) => { opened = () => { said.push('open'); r() } }), late: () => said.push('late'), setTimer: (fn) => { pass = fn }, clearTimer() {} })
  const settle = () => new Promise((resolve) => { setImmediate(resolve) })
  await settle(); pass(); await settle(); answer(); await settle()
  assert.deepEqual(said, [])
  opened()
  await run
  await settle()
  assert.deepEqual(said, ['open', 'late'])
})

test('a server that never answers, or refuses, early or late: the slate opens for viewing', async () => {
  const never = world()
  await never.settle(); never.pass(); await never.run; await never.settle()
  assert.deepEqual(never.said, ['open'])
  const refused = world()
  await refused.settle(); refused.fail(); await refused.run
  assert.deepEqual(refused.said, ['open'])
  const later = world()
  await later.settle(); later.pass(); await later.run; later.fail(); await later.settle()
  assert.deepEqual(later.said, ['open'])
})

test('an opening that fails is still said, as on any slate', async () => {
  await assert.rejects(openWithGuest({ make: async () => {}, open: async () => { throw new Error('no such slate') }, late() {} }), /no such slate/)
})

test('with no guest the slate stays open for viewing: a project link\'s visitor is not turned away for having no visit', () => {
  const canvas = readFileSync(new URL('../web/app/imports/ui/pages/Canvas.jsx', import.meta.url), 'utf8')
  assert.match(canvas, /const viewsByProject = Boolean\(projectKeyRef\.current\) && accessLevel\.current\.isReadOnly\n\s*if \(isGuest && !trackGuest\.allow && !viewsByProject\) \{/)
})

test('late rights reach the open page as it is: no reload, nothing cleared', () => {
  const canvas = readFileSync(new URL('../web/app/imports/ui/pages/Canvas.jsx', import.meta.url), 'utf8')
  const body = canvas.slice(canvas.indexOf('async function rightsArrived()'), canvas.indexOf('// No connection: the slate opens from the copy'))
  assert.match(body, /Object\.assign\(accessLevel\.current, \{ isEditable, isCommentOnly,/)
  assert.match(body, /canConverse: mayConverse\(board\)/)
  // (rights are no state of the page, and a pointer that moves no longer draws it again: it is told)
  assert.match(body, /setBarTick\(\(t\) => t \+ 1\)\n\s*\}/)
  assert.match(canvas.slice(canvas.indexOf('commentsStopped.current = async'), canvas.indexOf('function openComments(')), /setBarTick\(\(t\) => t \+ 1\)/)
  assert.match(canvas, /teamNames: collaboratorDetails\.teamNames,\n\s*\}\n\s*setBarTick\(\(t\) => t \+ 1\)/)
  assert.doesNotMatch(body, /loadSlate|clearSelection|location|history\(/)
})
