// Deleting a team from its own page (1225): the page hears the server's answer. The account's team goes from the page
// while the server is still deleting, and a change of team reloads the page at once: on the deleting page that reload
// waits for the answer, with an end. Whenever the page cannot hear the answer it claims nothing; a load signed in as the
// same person finds out, and asks again while the server may still be deleting. (The server's side, on a real server:
// team-delete-sign-on.live.test.mjs 0, 0c, 0d.)
// Run: node --test scripts/team-delete-answer.test.mjs
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { holdTeamReload, teamReloadHeld, teamWatch } from '../web/app/imports/ui/common/team-reload.js'
import { DELETE_HOLD_MS, DROPPED_WORDS, deleteTeam, failedWords, whenDropped } from '../web/app/imports/ui/components/teams/delete-team.mjs'
import { ASK_EVERY_MS, ASK_WITHIN_MS, deletingTeam, forgetDeleting, markDeleting, takeDeleteOutcome } from '../web/app/imports/ui/components/teams/delete-outcome.mjs'

const read = (file) => readFileSync(new URL(`../web/app/${file}`, import.meta.url), 'utf8')
const memory = () => { const rows = new Map(); return { setItem: (k, v) => rows.set(k, String(v)), getItem: (k) => (rows.has(k) ? rows.get(k) : null), removeItem: (k) => rows.delete(k) } }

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
const dropped = () => Object.assign(new Error('Method invocation might have failed due to dropped connection'), { error: 'invocation-failed' })
const tick = () => new Promise(setImmediate)

/**
 * The delete window's steps on a watched page. server(page, call): what the server does; it may change the page's team, and
 * answer (call.answer(value)) or fail (call.fail(error)) at once or later (run.call).
 */
function deleting(server, { hold = holdTeamReload, dropped } = {}) {
  const run = { page: watchedPage('printers'), steps: [], time: clock(), call: null, release: null }
  run.done = deleteTeam({
    remove: () => new Promise((answer, fail) => { run.call = { answer, fail }; Promise.resolve().then(() => server(run.page, run.call)) }),
    hold: () => { run.release = hold(); return run.release },
    say: (words) => { run.steps.push(`said: ${words}`) },
    signOut: async () => { run.steps.push('signed out') },
    go: () => { run.steps.push('gone') },
    mark: () => { run.steps.push('marked') },
    forget: () => { run.steps.push('forgot') },
    show: (words) => { run.steps.push(`shown: ${words}`) },
    reload: () => { run.steps.push('reload') },
    connected: async () => { run.steps.push('connected') },
    ...(dropped && { dropped }),
    timer: run.time.set,
    clear: run.time.clear,
  }).then((out) => ({ out }), (error) => ({ error }))
  run.held = () => teamReloadHeld()
  return run
}

test('the deleting page waits for the answer: no reload in the middle, then the answer, the sign-out, the next page', async () => {
  const run = deleting((page, call) => { page.teamIs(null); call.answer(ANSWER) })
  const { out } = await run.done
  assert.deepEqual([run.page.reloads, out, run.time.pending()], [0, ANSWER, []])
  // (noted before the call went out, and the note goes with the answer)
  assert.deepEqual(run.steps, ['marked', 'forgot', `said: ${ANSWER.reason}`, 'signed out', 'gone'])
  run.release() // (the full load does this in a browser)
  // without the hold the page loads again by itself in the middle, before the answer
  const bare = deleting((page, call) => { page.teamIs(null); call.answer(ANSWER) }, { hold: () => () => false })
  await bare.done
  assert.equal(bare.page.reloads, 1)
})

test('signed in another way: the answer and the next page, no sign-out', async () => {
  const run = deleting((page, call) => { page.teamIs('their-other-team'); call.answer({ ...ANSWER, signedOut: undefined }) })
  await run.done
  assert.deepEqual(run.steps, ['marked', 'forgot', `said: ${ANSWER.reason}`, 'gone'])
  run.release()
})

test('no answer within DELETE_HOLD_MS, the team gone meanwhile: the page notes it and follows the team', async () => {
  assert.ok(DELETE_HOLD_MS >= 5000 && DELETE_HOLD_MS <= 30000, String(DELETE_HOLD_MS))
  const run = deleting((page) => { page.teamIs(null) })
  await tick()
  assert.deepEqual([run.held(), run.page.reloads, run.time.pending()], [true, 0, [DELETE_HOLD_MS]])
  run.time.fire()
  assert.equal(run.held(), false, 'let go at the end of the wait')
  assert.deepEqual(run.steps, ['marked', 'reload'], 'the change it held back is followed')
})

test('no answer within DELETE_HOLD_MS, the team not changed yet: noted, no reload; the answer after all forgets the note', async () => {
  const run = deleting(() => {})
  await tick()
  run.time.fire()
  assert.deepEqual([run.steps, run.held()], [['marked'], false])
  run.call.answer(ANSWER)
  await run.done
  assert.deepEqual(run.steps, ['marked', 'forgot', `said: ${ANSWER.reason}`, 'signed out', 'gone'])
})

test('refused: the hold is let go at once, nothing is said, the note goes, the window shows why', async () => {
  const refusal = { success: false, reason: 'You still have 2 team members.' }
  const run = deleting((page, call) => call.answer(refusal))
  const { out } = await run.done
  assert.deepEqual([out, run.steps, run.held(), run.time.pending()], [refusal, ['marked', 'forgot'], false, []])
})

test('failed before the team changed: the error is the window\'s, as ever', async () => {
  const error = new Error('Internal server error')
  const run = deleting((page, call) => call.fail(error))
  assert.deepEqual([(await run.done).error, run.steps, run.held()], [error, ['marked', 'forgot'], false])
})

// account-builder-b, 2026-12-24: a deletion that failed after the wait lost its reason ("the refund did not go through"):
// the page noted the team and loaded again, and a minute later said only "still there".
test('failed after the wait, the team as it was: the reason is the window\'s too, the note goes, no reload', async () => {
  const error = Object.assign(new Error('The refund did not go through.'), { error: 'refund-failed', reason: 'The refund did not go through.' })
  const run = deleting(() => {})
  await tick()
  run.time.fire()
  assert.deepEqual(run.steps, ['marked'])
  run.call.fail(error)
  const done = await run.done
  assert.deepEqual([done.error, run.steps, run.page.reloads, run.held()], [error, ['marked', 'forgot'], 0, false])
})

// account-builder-b, 2026-12-24: a note from an earlier try (the connection dropped) outlived a deletion that then got
// its answer, so the next load said "<team> was deleted." on top of the answer, which also says how to sign in.
test('an answer that comes in time still forgets the note of an earlier try', async () => {
  const rows = new Map()
  const note = { mark: () => rows.set('note', 'printers'), forget: () => rows.delete('note') }
  note.mark() // the earlier try
  const run = deleteTeam({
    remove: async () => ANSWER, hold: () => () => false, say: () => {}, signOut: async () => {}, go: () => {},
    mark: note.mark, forget: note.forget, show: () => {}, reload: () => {}, connected: async () => {},
    timer: () => 1, clear: () => {},
  })
  await run
  assert.equal(rows.has('note'), false)
})

test('failed after the team had changed: noted, and the page follows the team (the watch had moved on while held)', async () => {
  const run = deleting((page, call) => { page.teamIs(null); call.fail(new Error('Internal server error')) })
  const { out } = await run.done
  assert.deepEqual([out, run.steps, run.page.reloads, run.held()], [{ unknown: true }, ['marked', 'reload'], 0, false])
})

test('the connection drops before the answer: nothing is claimed, the page says it is not known, then loads again once connected', async () => {
  const run = deleting((page, call) => { page.teamIs(null); call.fail(dropped()) })
  const { out } = await run.done
  assert.deepEqual(out, { unknown: true })
  assert.deepEqual(run.steps, ['marked', `shown: ${DROPPED_WORDS}`, 'connected', 'reload'])
  assert.equal(run.held(), false)
  // (only "whether the team was deleted": never that it was, or that it is still there)
  assert.doesNotMatch(DROPPED_WORDS, /(?<!whether the team )was deleted|still there|is gone|not deleted/)
  assert.match(DROPPED_WORDS, /not known/)
})

// the page's connection, as Tracker shows it: every watch runs at once, and again at each change
function line(up = true) {
  const watches = new Set()
  return {
    connected: () => up,
    watch: (look) => { const one = { stop() { watches.delete(look) } }; watches.add(look); look(); return one },
    is(next) { up = next; for (const look of [...watches]) look() },
    watched: () => watches.size,
  }
}

test('the connection goes and nothing more is heard of the call: noted and said at once, the page loads again when it is back', async () => {
  // (Meteor fails such a call only once the page has everything new again: behind a deletion that still runs, that is long)
  const wire = line()
  const run = deleting(() => {}, { dropped: () => whenDropped(wire) })
  await tick()
  assert.deepEqual([run.steps, wire.watched()], [['marked'], 1], 'connected: it waits for the answer')
  wire.is(false)
  assert.deepEqual((await run.done).out, { unknown: true })
  assert.deepEqual(run.steps, ['marked', `shown: ${DROPPED_WORDS}`, 'connected', 'reload'])
  assert.deepEqual([run.held(), run.time.pending(), wire.watched()], [false, [], 0], 'nothing is left waiting')
  // an answer that still comes says nothing more
  run.call.fail(dropped())
  await tick()
  assert.equal(run.steps.length, 4)
})

test('pressed without a connection: sent with the next one, so that wait is no drop; one that goes after it is', async () => {
  const wire = line(false)
  const run = deleting(() => {}, { dropped: () => whenDropped(wire) })
  await tick()
  wire.is(true)
  await tick()
  assert.deepEqual(run.steps, ['marked'])
  wire.is(false)
  await run.done
  assert.equal(run.steps[0], 'marked')
})

test('answered, and the connection goes afterwards: the answer stands, and nobody watches any more', async () => {
  const wire = line()
  const run = deleting((page, call) => call.answer(ANSWER), { dropped: () => whenDropped(wire) })
  assert.deepEqual((await run.done).out, ANSWER)
  assert.equal(wire.watched(), 0)
  const before = [...run.steps]
  wire.is(false)
  await tick()
  assert.deepEqual(run.steps, before)
  run.release()
})

test("the page's own watch: Meteor's connection, followed by Tracker", async () => {
  const [, source] = /\n\s+dropped: (\(\) => whenDropped\(.*\)),\n/.exec(read('imports/ui/pages/TeamSettings.jsx'))
  const wire = line()
  const dropped = new Function('Meteor', 'Tracker', 'whenDropped', `return ${source}`)({ status: () => ({ connected: wire.connected() }) }, { autorun: wire.watch }, whenDropped) // eslint-disable-line no-new-func
  let gone = false
  dropped().gone.then(() => { gone = true })
  await tick()
  assert.equal(gone, false)
  wire.is(false)
  await tick()
  assert.equal(gone, true)
})

test('the hold says, once, whether the team changed while it held: a flow that let go can follow it', () => {
  const page = watchedPage('printers')
  const letGo = holdTeamReload()
  page.teamIs(null)
  assert.equal(page.reloads, 0)
  assert.equal(letGo(), true)
  assert.equal(letGo(), false, 'once')
  const quiet = holdTeamReload()
  assert.equal(quiet(), false, 'nothing changed')
  const outer = holdTeamReload(), inner = holdTeamReload()
  watchedPage('a').teamIs('b')
  assert.equal(inner(), false, 'still held by another flow')
  assert.equal(outer(), true)
})

// a load signed in again, asking teams.mine (only teams that still exist) as the server's deletion goes on
async function asking({ answers, as = () => 'mia', storage = memory(), note = { orgId: 'O1', name: 'Printers Guild', userId: 'mia' } }) {
  if (note) markDeleting(storage, note)
  let at = 0, asked = 0
  const meanwhile = []
  const words = await takeDeleteOutcome({
    storage,
    signedInAs: as,
    mine: async () => { const answer = answers[Math.min(asked, answers.length - 1)]; asked += 1; if (answer instanceof Error) throw answer; return { teams: answer } },
    deleting: (said) => { meanwhile.push(said) },
    pause: async (ms) => { at += ms },
    now: () => at,
  })
  return { words, asked, kept: deletingTeam(storage), storage, meanwhile }
}
const STILL = [{ orgId: 'O1', name: 'Printers Guild' }, { orgId: 'O2' }]

test('signed in again while the server is still deleting: the team listed first, then not: "was deleted", never "not deleted"', async () => {
  const { words, asked, kept, meanwhile } = await asking({ answers: [STILL, STILL, [{ orgId: 'O2' }]] })
  assert.deepEqual([words, asked, kept], ['Printers Guild was deleted.', 3, null])
  assert.deepEqual(meanwhile, ['Deleting Printers Guild…'], 'until then, once, that it is being deleted')
  assert.deepEqual((await asking({ answers: [[]] })).meanwhile, [], 'already gone: nothing in between')
})

test('a load that another takes the place of before the words are on the page: the next one says them', async () => {
  const storage = memory()
  markDeleting(storage, { orgId: 'O1', name: 'Printers Guild', userId: 'mia' })
  const load = (show) => takeDeleteOutcome({ storage, signedInAs: () => 'mia', mine: async () => ({ teams: [] }), show })
  const said = []
  load(() => new Promise(() => {})) // replaced: its page never drew them
  await tick()
  assert.equal(deletingTeam(storage)?.name, 'Printers Guild', 'still kept')
  assert.equal(await load(async (words) => { said.push(words) }), 'Printers Guild was deleted.')
  assert.deepEqual([said, deletingTeam(storage)], [['Printers Guild was deleted.'], null])
})

test('no answer the first time (asked before the server knew who it is, or the connection went): asked again, not given up', async () => {
  const refused = Object.assign(new Error('Sign in first. [not-signed-in]'), { error: 'not-signed-in' })
  const { words, asked, kept, meanwhile } = await asking({ answers: [refused, refused, [{ orgId: 'O2' }]] })
  assert.deepEqual([words, asked, kept, meanwhile], ['Printers Guild was deleted.', 3, null, []])
  // signed out while it waits: nothing is said, and the note stays for the person who deleted it
  let who = 'mia'
  const storage = memory()
  markDeleting(storage, { orgId: 'O1', name: 'Printers Guild', userId: 'mia' })
  assert.equal(await takeDeleteOutcome({ storage, signedInAs: () => who, mine: async () => { throw refused }, pause: async () => { who = null } }), '')
  assert.ok(deletingTeam(storage))
})

test('the page asks once the server knows who it is, not while it is still signing in', () => {
  const [, source] = /const signedInId = useTracker\((.*)\)\n/.exec(read('imports/ui/Main.jsx'))
  const signedIn = (loggingIn) => new Function('Meteor', `return ${source}`)({ loggingIn: () => loggingIn, userId: () => 'mia' })() // eslint-disable-line no-new-func
  assert.deepEqual([signedIn(true), signedIn(false)], [null, 'mia'])
})

test('the team still listed after a minute: only what is known, and once', async () => {
  assert.ok(ASK_EVERY_MS >= 1000 && ASK_EVERY_MS <= 5000 && ASK_WITHIN_MS >= 30000, `${ASK_EVERY_MS} ${ASK_WITHIN_MS}`)
  const { words, asked, kept, storage } = await asking({ answers: [STILL] })
  assert.equal(words, 'Printers Guild is still there. If it does not go in a few minutes, delete it again from Team settings.')
  assert.equal(asked, Math.floor(ASK_WITHIN_MS / ASK_EVERY_MS) + 1)
  assert.equal(kept, null)
  assert.equal(await takeDeleteOutcome({ storage, signedInAs: () => 'mia', mine: async () => ({ teams: STILL }) }), '', 'once')
  assert.doesNotMatch(words, /not deleted/)
})

test('a new try on the page while an earlier one is still followed: refused, its note goes, and the earlier one says no more', async () => {
  const storage = memory()
  markDeleting(storage, { orgId: 'O1', name: 'Printers Guild', userId: 'mia' })
  const meanwhile = [], shown = []
  let at = 0, asked = 0
  const words = await takeDeleteOutcome({
    storage, signedInAs: () => 'mia', mine: async () => { asked += 1; return { teams: STILL } }, now: () => at,
    show: async (said) => { shown.push(said) }, deleting: (said) => { meanwhile.push(said) },
    pause: async (ms) => { at += ms; if (asked === 2) forgetDeleting(storage) }, // the second try was refused (deleteTeam forget)
  })
  assert.deepEqual([words, asked, shown, meanwhile], ['', 3, [], ['Deleting Printers Guild…']])
})

test('gone at the first look: "was deleted" (also in no team now)', async () => {
  assert.equal((await asking({ answers: [[{ orgId: 'O2' }]] })).words, 'Printers Guild was deleted.')
  assert.equal((await asking({ answers: [[]] })).words, 'Printers Guild was deleted.')
})

test('somebody else signed in in that tab: nothing is said to them, and the note waits for the person who deleted it', async () => {
  const other = await asking({ answers: [[]], as: () => 'noah' })
  assert.deepEqual([other.words, other.asked, other.kept?.userId], ['', 0, 'mia'])
  // the session changed while it asked: the answer is about somebody else
  let who = 'mia'
  const storage = memory()
  markDeleting(storage, { orgId: 'O1', name: 'Printers Guild', userId: 'mia' })
  const words = await takeDeleteOutcome({ storage, signedInAs: () => who, mine: async () => { who = 'noah'; return { teams: [] } }, pause: async () => {} })
  assert.deepEqual([words, deletingTeam(storage)?.userId], ['', 'mia'])
})

test('not signed in, or no answer about their teams: nothing is said and it waits for a later load', async () => {
  const nobody = await asking({ answers: [[]], as: () => null })
  assert.deepEqual([nobody.words, nobody.asked, Boolean(nobody.kept)], ['', 0, true])
  const offline = await asking({ answers: [new Error('offline')] })
  assert.deepEqual([offline.words, Boolean(offline.kept)], ['', true])
  assert.equal((await asking({ answers: [[]], note: null })).words, '', 'nothing waiting')
  const storage = memory()
  markDeleting(storage, { orgId: 'O1', name: 'x' })
  markDeleting(storage, { orgId: '', userId: 'mia' })
  assert.equal(deletingTeam(storage), null, 'a note needs the team and the person')
})

test('the page\'s own call gives back the server\'s answer, not the nothing Meteor answers at once', async () => {
  const [, source] = /\n\s+remove: (\(\) => Meteor\..*),\n/.exec(read('imports/ui/pages/TeamSettings.jsx'))
  const answer = { success: true, reason: 'The team and your slates in it are removed.' }
  const sent = []
  // ddp-client livedata_connection.js applyAsync: with no returnServerResultPromise it resolves at once, with undefined
  const Meteor = { applyAsync: async (name, args, options) => { sent.push([name, args, options.noRetry]); return options.returnServerResultPromise ? answer : undefined } }
  const remove = new Function('Meteor', 'CONSTANTS', 'org', `return ${source}`)(Meteor, { methods: { organizations: { deleteTeam: 'organizations.deleteTeam' } } }, { _id: 'O1' })
  const said = []
  const out = await deleteTeam({
    remove, hold: () => () => false, say: (words) => said.push(words), go: () => said.push('go'), signOut: async () => {},
    mark: () => said.push('mark'), forget: () => {}, show: (words) => said.push(words), reload: () => said.push('reload'), connected: async () => {},
  })
  assert.deepEqual([out, said, sent], [answer, ['mark', answer.reason, 'go'], [['organizations.deleteTeam', ['O1'], true]]])
})

test('the delete window and the app use them: the page\'s hold, one way to the server, the note with the person', () => {
  const page = read('imports/ui/pages/TeamSettings.jsx')
  assert.match(page, /await deleteTeam\(\{\n(?:\s+\/\/.*\n)+\s+remove: .*\n\s+hold: holdTeamReload,\n\s+say: \(words\) => sayAfterReload\(window\.sessionStorage, words\),/)
  assert.match(page, /mark: \(\) => markDeleting\(window\.sessionStorage, \{ orgId: org\?\._id, name: teamName, userId: Meteor\.userId\(\) \}\),/)
  assert.doesNotMatch(page, /methods\.organizations\.delete\b/, 'never the name a server from before knows, which ends the account too')
  assert.doesNotMatch(page, /Meteor\.callAsync\(CONSTANTS\.methods\.organizations\.deleteTeam\)/, 'no second way around the hold')
  assert.match(read('imports/ui/Main.jsx'), /takeDeleteOutcome\(\{\n\s+storage: window\.sessionStorage,\n\s+signedInAs: \(\) => Meteor\.userId\(\),\n\s+mine: \(\) => Meteor\.callAsync\(CONSTANTS\.methods\.teams\.mine\),/)
})

test('the page is loaded again in the middle: the note is there already, whatever becomes of that page', async () => {
  const run = deleting(() => {}) // (the server is at it; this page is gone before anything else happens)
  assert.deepEqual(run.steps, ['marked'], 'noted before the call goes out')
  run.release()
})

test('a server from before this page: it does not know the call and changes nothing, and the window says so', async () => {
  // ddp-server livedata_server.js: what Meteor answers to a name it does not have
  const unknown = Object.assign(new Error("Method 'organizations.deleteTeam' not found [404]"), { error: 404, reason: "Method 'organizations.deleteTeam' not found" })
  const run = deleting((page, call) => call.fail(unknown))
  const { error } = await run.done
  assert.deepEqual([error, run.steps, run.page.reloads, run.held()], [unknown, ['marked', 'forgot'], 0, false])
  assert.equal(failedWords(error, 'Printers Guild'), 'Slatebox is being updated, so Printers Guild was not deleted. Nothing was changed. Try again in a minute.')
  assert.equal(failedWords(Object.assign(new Error('x'), { error: 'refund-failed', reason: 'The refund did not go through.' }), 'Printers Guild'), 'The refund did not go through.')
  assert.equal(failedWords(undefined), 'The team was not deleted. Try again.')
  assert.match(read('imports/ui/pages/TeamSettings.jsx'), /setError\(failedWords\(err, teamName\)\)/)
})

test('for as long as the server says that it is deleting, so does the page, however long that is; a minute after the last time it says what is known', async () => {
  const at = (deleting) => [{ orgId: 'O1', ...(deleting && { deleting: true }) }]
  const long = await asking({ answers: [...Array(100).fill(at(true)), []] })
  assert.deepEqual([long.words, long.asked, long.meanwhile, long.kept], ['Printers Guild was deleted.', 101, ['Deleting Printers Guild…'], null])
  assert.ok(100 * ASK_EVERY_MS > 4 * ASK_WITHIN_MS, 'far longer than the minute')
  const stopped = await asking({ answers: [...Array(100).fill(at(true)), at(false)] })
  assert.match(stopped.words, /^Printers Guild is still there\./)
  assert.equal(stopped.asked, 100 + ASK_WITHIN_MS / ASK_EVERY_MS, 'a minute after it last said so')
})

test('a page loads what follows a deletion only when its tab has a note of one, or the team\'s was begun; the note stays when it does not load', async () => {
  const main = read('imports/ui/Main.jsx')
  assert.doesNotMatch(main, /^import .*delete-outcome/m)
  const line = (start) => main.split('\n').find((one) => one.startsWith(start)) ?? assert.fail(start)
  // the page's own lines, with its effects and its imports in the test's hands
  const page = (storage, { signedInId = 'mia', begunTeam = null, team, fails = false } = {}) => {
    const done = [], effects = []
    const outcome = { followBegun: (kept, about) => { done.push(['begun', about]); return about.team === team }, takeDeleteOutcome: async () => { done.push('followed') } }
    new Function('window', 'useEffect', 'load', 'Meteor', 'Organizations', 'signedInId', 'begunTeam', 'followed', [ // eslint-disable-line no-new-func
      line('const teamDeletion = ').replace(/import\('[^']*'\)/, 'load()'), line('const deletionNoted = '),
      'const followDeletion = async () => { const { takeDeleteOutcome } = await teamDeletion(); return takeDeleteOutcome() }',
      line('  useEffect(() => { if (signedInId && deletionNoted())'), `useEffect(() => { ${line('    if (begunTeam) teamDeletion()')} }, [])`].join('\n'))(
      { sessionStorage: storage }, (effect) => effects.push(effect), async () => { done.push('loaded'); if (fails) throw new Error('offline'); return outcome },
      { user: () => 'the person' }, { findOne: () => team }, signedInId, begunTeam)
    effects.forEach((effect) => effect())
    return new Promise((go) => { setTimeout(() => go(done), 5) })
  }
  const noted = memory(), team = { _id: 'O1' }
  markDeleting(noted, { orgId: 'O1', name: 'Printers Guild', userId: 'mia' })
  assert.deepEqual(await page(memory()), [], 'nothing to follow: nothing is loaded')
  assert.deepEqual(await page(noted), ['loaded', 'followed'])
  assert.deepEqual(await page(noted, { signedInId: null }), [], 'nobody is signed in yet')
  assert.deepEqual(await page(memory(), { begunTeam: 'O1', team }), ['loaded', ['begun', { user: 'the person', team }], 'loaded', 'followed'])
  assert.deepEqual(await page({ getItem: () => { throw new Error('private mode') } }), [])
  assert.deepEqual(await page(noted, { fails: true }), ['loaded'])
  assert.ok(deletingTeam(noted), 'the next page says how it went')
  forgetDeleting(noted)
  assert.deepEqual(await page(noted), [])
})

test('"Deleting" stays on the page until other words take its place, and goes when there are none', () => {
  const main = read('imports/ui/Main.jsx')
  assert.match(main, /deleting: \(words\) => \{ deletingWords = words; setGlobalMessage\(\{ visible: true, isSnackBar: true, text: words, severity: 'info', stay: true \}\) \},/)
  assert.match(main, /if \(!said && deletingWords\) setGlobalMessage\(\(now\) => \(now\?\.text === deletingWords \? \{ \.\.\.now, visible: false \} : now\)\)/)
  assert.match(read('imports/ui/pages/TeamSettings.jsx'), /\{busy && !error && <Typography[^>]*role="status"[^>]*>Deleting \{teamName\}…<\/Typography>\}/)
})
