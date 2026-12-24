// Deleting a team from its own page (1225): the page hears the server's answer. The account's team goes from the page
// while the server is still deleting, and a change of team reloads the page at once: on the deleting page that reload
// waits for the answer, with an end. On the server, the asking session, when the team's own sign-on made it, ends once
// that answer is out (and within a few seconds anyway); every other session ends at once, as before.
// Run: node --test scripts/team-delete-answer.test.mjs
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { holdTeamReload, teamReloadHeld, teamWatch } from '../web/app/imports/ui/common/team-reload.js'
import { DELETE_HOLD_MS, deleteTeam } from '../web/app/imports/ui/components/teams/delete-team.mjs'
import { ANSWER_WITHIN_MS, endAfterAnswer } from '../web/app/server/common/after-answer.mjs'

const read = (file) => readFileSync(new URL(`../web/app/${file}`, import.meta.url), 'utf8')

// the page's own watch of the account (InitSubscriptions.jsx): a change of team reloads the page unless that is held
function watchedPage(orgId) {
  const page = { reloads: 0, seen: { userId: 'mia', orgId } }
  page.teamIs = (next) => {
    const step = teamWatch(page.seen, { userId: 'mia', orgId: next, userLoaded: true, meReady: true })
    page.seen = step.seen
    if (step.reload) page.reloads += 1
  }
  return page
}
// timers the test moves by hand
function clock() {
  const timers = new Map()
  let next = 1
  return {
    set: (fn, ms) => { const id = next++; timers.set(id, { fn, ms }); return id },
    clear: (id) => { timers.delete(id) },
    pending: () => [...timers.values()].map((one) => one.ms),
    fire: () => { for (const [id, { fn }] of [...timers]) { timers.delete(id); fn() } },
  }
}

const ANSWER = { success: true, reason: 'The team and your slates in it are removed. Your account stays.', teamOnly: true, signedOut: true }

async function deleting({ answer = ANSWER, refused = null, hold = holdTeamReload, never = false } = {}) {
  const page = watchedPage('printers'), steps = [], time = clock()
  let release = null
  const run = deleteTeam({
    remove: async () => {
      // the team goes from the page while the server still deletes
      page.teamIs(null)
      if (never) return new Promise(() => {})
      await new Promise(setImmediate)
      if (refused) throw refused
      return answer
    },
    hold: () => { release = hold(); return release },
    say: (words) => { steps.push(`said: ${words}`) },
    signOut: async () => { steps.push('signed out') },
    go: () => { steps.push('gone') },
    timer: time.set,
    clear: time.clear,
  }).then((out) => ({ out }), (error) => ({ error }))
  if (never) { await new Promise(setImmediate); return { page, steps, time, held: teamReloadHeld(), release: () => release() } }
  const done = await run
  const held = teamReloadHeld()
  release() // (the full load does this in a browser)
  return { page, steps, time, held, ...done }
}

test('the deleting page waits for the answer: no reload in the middle, then the answer, the sign-out, the next page', async () => {
  const { page, steps, held, out } = await deleting()
  assert.deepEqual([page.reloads, held, out], [0, true, ANSWER])
  assert.deepEqual(steps, [`said: ${ANSWER.reason}`, 'signed out', 'gone'])
  // without the hold the page loads again by itself in the middle, before the answer
  assert.equal((await deleting({ hold: () => () => {} })).page.reloads, 1)
})

test('signed in another way: the answer and the next page, no sign-out', async () => {
  const answer = { ...ANSWER, signedOut: undefined }
  assert.deepEqual((await deleting({ answer })).steps, [`said: ${ANSWER.reason}`, 'gone'])
})

test('the wait has an end: an answer that never comes lets the page follow the team after DELETE_HOLD_MS', async () => {
  assert.ok(DELETE_HOLD_MS >= 5000 && DELETE_HOLD_MS <= 30000, String(DELETE_HOLD_MS))
  const { time, held, release } = await deleting({ never: true })
  assert.equal(held, true)
  assert.deepEqual(time.pending(), [DELETE_HOLD_MS])
  time.fire()
  assert.equal(teamReloadHeld(), false, 'let go at the end of the wait')
  release() // once only: a second call changes nothing
  assert.equal(teamReloadHeld(), false)
})

test('refused or failed: the hold is let go at once, nothing is said, the window shows why', async () => {
  const refusedAnswer = { success: false, reason: 'You still have 2 team members.' }
  const refused = await deleting({ answer: refusedAnswer })
  assert.deepEqual([refused.out, refused.steps, refused.held, refused.time.pending()], [refusedAnswer, [], false, []])
  const error = new Error('Internal server error')
  const failed = await deleting({ refused: error })
  assert.deepEqual([failed.error, failed.steps, failed.held, failed.time.pending()], [error, [], false, []])
})

test('the delete window uses it, with the page\'s hold and the after-load message', () => {
  const page = read('imports/ui/pages/TeamSettings.jsx')
  assert.match(page, /await deleteTeam\(\{\n\s+remove: \(\) => Meteor\.callAsync\(CONSTANTS\.methods\.organizations\.delete\),\n\s+hold: holdTeamReload,\n\s+say: \(words\) => sayAfterReload\(window\.sessionStorage, words\),/)
  assert.doesNotMatch(page, /const out = await Meteor\.callAsync\(CONSTANTS\.methods\.organizations\.delete\)/, 'no second way around the hold')
})

// the server's connection as ddp-server keeps it: send(msg) writes a frame
function session() {
  const sent = []
  return { sent, send(msg) { sent.push(msg) } }
}

test('the asking session ends once the answer is out, not before, and only once', async () => {
  const time = clock(), ends = [], s = session(), closes = []
  const original = s.send
  endAfterAnswer({ session: s, onClose: (fn) => closes.push(fn), end: async () => { ends.push(s.sent.map((m) => m.msg).join(',')) }, timer: time.set, clear: time.clear })
  s.send({ msg: 'changed', collection: 'users' })
  s.send({ msg: 'updated', methods: ['9'] })
  await new Promise(setImmediate)
  assert.deepEqual(ends, [], 'not before the answer')
  s.send({ msg: 'result', id: '9', result: ANSWER })
  await new Promise(setImmediate)
  assert.deepEqual(ends, ['changed,updated,result'], 'right after the answer was written')
  s.send({ msg: 'result', id: '10' })
  closes.forEach((fn) => fn())
  time.fire()
  await new Promise(setImmediate)
  assert.equal(ends.length, 1, 'once')
  assert.deepEqual(time.pending(), [], 'its end timer is cleared')
  assert.equal(s.send, original, 'send is itself again')
})

test('an answer that is not out within a few seconds: the session ends anyway; a closed connection ends it at once', async () => {
  assert.ok(ANSWER_WITHIN_MS >= 1000 && ANSWER_WITHIN_MS <= 5000, String(ANSWER_WITHIN_MS))
  const time = clock(), ends = []
  endAfterAnswer({ session: session(), onClose: () => {}, end: async () => { ends.push('timer') }, timer: time.set, clear: time.clear })
  assert.deepEqual(time.pending(), [ANSWER_WITHIN_MS])
  time.fire()
  await new Promise(setImmediate)
  assert.deepEqual(ends, ['timer'])
  const closes = [], closed = []
  endAfterAnswer({ session: session(), onClose: (fn) => closes.push(fn), end: async () => { closed.push('closed') }, timer: time.set, clear: time.clear })
  closes.forEach((fn) => fn())
  await new Promise(setImmediate)
  assert.deepEqual(closed, ['closed'])
  // no connection to watch (a call from the server itself): it ends at once
  const bare = []
  endAfterAnswer({ session: null, onClose: null, end: async () => { bare.push('now') }, timer: time.set, clear: time.clear })
  await new Promise(setImmediate)
  assert.deepEqual(bare, ['now'])
})

test('the deletion keeps only the asking session for its answer: every other one of the team\'s sign-on ends at once', () => {
  const sso = read('server/sso/index.js')
  assert.match(sso, /export async function endTeamSignIn\(orgId, \{ now = Date\.now\(\), endedWords = null, keep = null \} = \{\}\)/)
  assert.match(sso, /await unlinkAccountsOf\(_id, \{ keep \}\)/)
  const organizations = read('server/methods/organizations.js')
  assert.match(organizations, /await endTeamSignIn\(orgId, \{ endedWords, keep: release \? token : null \}\)/)
  assert.match(organizations, /endAfterAnswer\(\{/)
})
