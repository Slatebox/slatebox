// Deleting a team from its own page (1225): the page hears the server's answer. The account's team goes from the page
// while the server is still deleting, and a change of team reloads the page at once: on the deleting page that reload
// waits for the answer, with an end. A connection that drops before the answer claims neither way; signed in again, a
// load says what is true. (The server's side, on a real server: team-delete-sign-on.live.test.mjs 0, 0c, 0d.)
// Run: node --test scripts/team-delete-answer.test.mjs
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { holdTeamReload, teamReloadHeld, teamWatch } from '../web/app/imports/ui/common/team-reload.js'
import { DELETE_HOLD_MS, deleteTeam } from '../web/app/imports/ui/components/teams/delete-team.mjs'
import { DROPPED_WORDS, deletingTeam, markDeleting, takeDeleteOutcome } from '../web/app/imports/ui/components/teams/delete-outcome.mjs'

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

async function deleting({ answer = ANSWER, refused = null, hold = holdTeamReload, never = false, dropped = false } = {}) {
  const page = watchedPage('printers'), steps = [], time = clock()
  let release = null
  const run = deleteTeam({
    remove: async () => {
      // the team goes from the page while the server still deletes
      page.teamIs(null)
      if (never) return new Promise(() => {})
      await new Promise(setImmediate)
      if (dropped) throw Object.assign(new Error('Method invocation might have failed due to dropped connection'), { error: 'invocation-failed' })
      if (refused) throw refused
      return answer
    },
    hold: () => { release = hold(); return release },
    say: (words) => { steps.push(`said: ${words}`) },
    signOut: async () => { steps.push('signed out') },
    go: () => { steps.push('gone') },
    lost: async () => { steps.push(`lost, held: ${teamReloadHeld()}`) },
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
  assert.match(page, /await deleteTeam\(\{\n.*\n\s+remove: \(\) => Meteor\.applyAsync\(CONSTANTS\.methods\.organizations\.delete, \[\], \{ noRetry: true \}\),\n\s+hold: holdTeamReload,\n\s+say: \(words\) => sayAfterReload\(window\.sessionStorage, words\),/)
  assert.match(page, /markDeleting\(window\.sessionStorage, \{ orgId: org\?\._id, name: teamName \}\)\n\s+setError\(DROPPED_WORDS\)/)
  assert.match(read('imports/ui/Main.jsx'), /takeDeleteOutcome\(\{\n\s+storage: window\.sessionStorage,\n\s+signedIn: \(\) => Boolean\(Meteor\.userId\(\)\),\n\s+mine: \(\) => Meteor\.callAsync\(CONSTANTS\.methods\.teams\.mine\),/)
  assert.doesNotMatch(page, /const out = await Meteor\.callAsync\(CONSTANTS\.methods\.organizations\.delete\)/, 'no second way around the hold')
})

const memory = () => { const rows = new Map(); return { setItem: (k, v) => rows.set(k, String(v)), getItem: (k) => (rows.has(k) ? rows.get(k) : null), removeItem: (k) => rows.delete(k) } }

test('the connection drops before the answer: the hold is let go, nothing is claimed, the page is told it is not known', async () => {
  const { steps, out, held, time } = await deleting({ dropped: true })
  assert.deepEqual(out, { unknown: true })
  assert.deepEqual(steps, ['lost, held: false'], 'no answer said, no sign-out, no claim')
  assert.deepEqual([held, time.pending()], [false, []])
  assert.doesNotMatch(DROPPED_WORDS, /was deleted|still|is gone/)
  assert.match(DROPPED_WORDS, /not known/)
})

test('signed in again after a drop: the team still there says so, a team that is gone says so, once', async () => {
  const mine = (teams) => async () => ({ teams })
  const asked = async (teams, { signedIn = () => true } = {}) => {
    const storage = memory()
    markDeleting(storage, { orgId: 'O1', name: 'Printers Guild' })
    const words = await takeDeleteOutcome({ storage, signedIn, mine: mine(teams) })
    return { words, again: await takeDeleteOutcome({ storage, signedIn, mine: mine(teams) }), kept: deletingTeam(storage) }
  }
  assert.deepEqual(await asked([{ orgId: 'O1', name: 'Printers Guild' }, { orgId: 'O2' }]), { words: 'Printers Guild was not deleted. You can delete it from Team settings.', again: '', kept: null })
  assert.deepEqual(await asked([{ orgId: 'O2' }]), { words: 'Printers Guild was deleted.', again: '', kept: null })
  assert.deepEqual(await asked([]), { words: 'Printers Guild was deleted.', again: '', kept: null })
})

test('not signed in, or no answer about their teams: nothing is said and it waits for a later load', async () => {
  const storage = memory()
  markDeleting(storage, { orgId: 'O1', name: 'Printers Guild' })
  assert.equal(await takeDeleteOutcome({ storage, signedIn: () => false, mine: async () => { throw new Error('not asked') } }), '')
  assert.equal(await takeDeleteOutcome({ storage, signedIn: () => true, mine: async () => { throw new Error('offline') } }), '')
  // the session that asked ended meanwhile (a refused resume): the answer is about nobody
  let signed = true
  assert.equal(await takeDeleteOutcome({ storage, signedIn: () => signed, mine: async () => { signed = false; return { teams: [] } } }), '')
  assert.deepEqual(deletingTeam(storage), { orgId: 'O1', name: 'Printers Guild' }, 'still waiting')
  assert.equal(await takeDeleteOutcome({ storage: memory(), signedIn: () => true, mine: async () => ({ teams: [] }) }), '', 'nothing waiting')
  markDeleting(storage, { orgId: '' })
  assert.deepEqual(deletingTeam(storage), { orgId: 'O1', name: 'Printers Guild' }, 'no team, nothing kept')
})
