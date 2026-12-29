// Removing a team member says first what goes with them (1218): the account stays (1224: always, but for a school-made
// student account), the slates they own in the team go, and a count it could not read never shows as "0 slates".
// The real server methods (organizations.removalPreview, organizations.removeMember) run over the in-memory
// database, and the real dialog runs in jsdom against them, so what the dialog says is compared with what removal does.
// Run: node --import ./scripts/one-engine.mjs --test scripts/remove-member.test.mjs
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import test, { beforeEach } from 'node:test'
import { meteor } from './meteor-stubs.mjs'
import { React } from './jsx-render.mjs'
import { CHANGED, accountLine, callOnce, handOverLines, projectsLine, removalPlan, removalState, scoresLine, slatesLine } from '../web/app/imports/ui/components/teams/remove-member-model.mjs'
import { removalGrew } from '../web/app/server/team-guard.mjs'
import { none } from './dom-assert.mjs'

const noop = async () => {}
const gone = []
const audited = []
const handed = []
const asked = []
// what removal reaches outside the team's own rows; each has tests of its own
meteor.mock('server/methods/business', { membersChanged() {} })
meteor.mock('server/profile/meteor', { removePersonalData: noop })
meteor.mock('server/audit/recorder', { audit: { record: async (row) => { audited.push(row) } } })
meteor.mock('server/audit/meteor', { personLabel: () => 'Person' })
meteor.mock('server/integrations/meteor', { removeIntegrationsOfAccount: noop })
meteor.mock('server/methods/account-rows', { removeAccountRows: async (id) => { gone.push(id) } })
meteor.mock('server/upload-removal', { releaseUploadsOfSlates: noop, removeUploadsOfAccount: noop, queuePreviews: noop, releaseUploadsOfGone: noop, removePreviewNow: noop })
meteor.mock('server/agents/suggestions-removal', { removeSuggestionsOfSlates: noop, removeSuggestionsOfSlateIds: noop })
meteor.mock('server/projects/meteor', { projectsCore: { personLeftTeam: noop, personGone: noop, teamAskedAgain: noop, adminAskedAgain: async (orgId) => { asked.push([orgId, await meteor.db.permissions.countDocuments({ orgId, claimId: 'admin' })]) } } })
meteor.mock('server/trash/meteor', { purgeTrashOf: noop, handOverTrash: async (...args) => { handed.push(args) } })
await import('../web/app/server/methods/team-member-slates.js')
// learn/meteor.js says how in the app (learn-certificate-erase.test.mjs); nobody here has a certificate
;(await import('../web/app/server/learn/student-certificates.mjs')).setCertificateEraser(async () => {})
const { RemoveMemberDialog } = await import('../web/app/imports/ui/components/teams/MemberDialogs.jsx')

const { TEAM_NOT_NAMED } = await import('../web/app/server/teams/named-team.mjs')
const { db, Meteor } = meteor
const as = (userId) => (name, ...args) => meteor.call(name, userId ? { userId } : {}, ...args)
const preview = (userId, memberId, teamId = 'A') => as(userId)('organizations.removalPreview', memberId, teamId)
const removeOne = (userId, memberId, teamId = 'A') => as(userId)('organizations.removeMember', memberId, { teamId })
// who gets the slates of someone removed from A: its owner
const OWNER = { id: 'owner', name: 'owner Lee' }
const team = (orgId, more = {}) => ({ orgId, owner: false, via: 'invite', ...more })
const person = (_id, orgId, teams, more = {}) => ({ _id, orgId, isOrgOwner: false, ...(teams && { teams }), profile: { firstName: _id, lastName: 'Lee' }, emails: [{ address: `${_id}@example.com` }], services: { password: { bcrypt: 'a hash' } }, ...more })

// Every kind of member, and whether their account stays: always (1224); a school-made student account is in
// remove-member-keeps.test.mjs.
const KINDS = {
  only: [person('only', 'A', [team('A')]), 'kept'],
  legacy: [person('legacy', 'A'), 'kept'], // from before accounts listed their teams
  both: [person('both', 'A', [team('A'), team('B')]), 'kept'],
  elsewhere: [person('elsewhere', 'B', [team('A'), team('B')]), 'kept'], // their current team is the other one
  off: [person('off', 'A', [team('A'), team('B', { disabled: true })]), 'kept'], // the other team turned them off
  offHere: [person('offHere', null, [team('A', { disabled: true })]), 'kept'], // this team turned them off
}

beforeEach(async () => {
  gone.length = 0
  handed.length = 0
  asked.length = 0
  meteor.resetDb()
  await db.users.insertMany([
    person('owner', 'A', [team('A', { owner: true })], { isOrgOwner: true }),
    person('manager', 'A', [team('A')]), person('viewer', 'A', [team('A')]), person('admin', 'A', [team('A')]),
    person('outsider', 'B', [team('B', { owner: true })], { isOrgOwner: true }),
    ...Object.values(KINDS).map(([doc]) => structuredClone(doc)),
  ])
  await db.permissions.insertMany([
    { _id: 'p1', userId: 'owner', orgId: 'A', claimId: 'admin' }, { _id: 'p2', userId: 'admin', orgId: 'A', claimId: 'admin' },
    { _id: 'p3', userId: 'manager', orgId: 'A', claimId: 'canRemoveUsers' }, { _id: 'p4', userId: 'viewer', orgId: 'A', claimId: 'canViewUsers' },
    { _id: 'p5', userId: 'outsider', orgId: 'B', claimId: 'admin' },
  ])
  await db.slates.insertMany([
    { _id: 's1', userId: 'both', orgId: 'A', options: {} }, { _id: 's2', userId: 'both', orgId: 'A', options: {} },
    { _id: 's3', userId: 'both', orgId: 'B', options: {} }, { _id: 's4', userId: 'only', orgId: 'A', options: {} },
  ])
})

test('the preview says what removal then does, for every kind of member: account and slate count', async () => {
  for (const [id, [, account]] of Object.entries(KINDS)) {
    const said = await preview('manager', id)
    assert.equal(said.account, account, id)
    const removed = await removeOne('manager', id)
    assert.equal(removed, said.slateCount, `${id}: the slates counted are the slates that go`)
    assert.deepEqual(said.slatesTo, OWNER, id)
    assert.equal(await db.slates.countDocuments({ userId: id, orgId: 'A' }), 0, `${id}: none stays theirs`)
    assert.equal(Boolean(await db.users.findOne({ _id: id })), said.account === 'kept', `${id}: the account`)
    assert.equal(gone.includes(id), said.account === 'deleted', `${id}: what the account held`)
  }
  assert.equal((await db.slates.findOne({ _id: 's3' })).userId, 'both', 'a slate in their other team stays theirs')
  for (const id of ['s1', 's2', 's4']) assert.equal((await db.slates.findOne({ _id: id })).userId, 'owner', `${id} is the owner's`)
  // whoever keeps their account leaves the team's slates in their trash to its owner (before the membership ends, and after)
  assert.deepEqual(handed, Object.keys(KINDS).flatMap((id) => [['A', id, 'owner'], ['A', id, 'owner']]))
})

test('the preview says kept or deleted and the count in this team, nothing else about other teams, and changes nothing', async () => {
  const before = meteor.snapshot()
  assert.deepEqual(await preview('manager', 'both'), { slateCount: 2, slatesTo: OWNER, account: 'kept' })
  assert.deepEqual(await preview('owner', 'only'), { slateCount: 1, slatesTo: { ...OWNER, you: true }, account: 'kept' })
  assert.equal(meteor.snapshot(), before)
})

test('not allowed: whoever may not remove a member learns nothing about them, in the words removal refuses with', async () => {
  const refused = [['viewer', 'only', /permission/], ['manager', 'manager', /yourself/], ['manager', 'owner', /owner/], ['manager', 'admin', /Only an admin/],
    ['manager', 'outsider', /your team/], ['outsider', 'only', /your team/], ['manager', 'nobody', /your team/], [null, 'only', /your team/]]
  for (const [caller, member, words] of refused) {
    const errors = []
    for (const ask of [preview, removeOne]) await assert.rejects(ask(caller, member, caller === 'outsider' ? 'B' : 'A'), (error) => { errors.push([error.error, error.reason]); return true }, `${caller} ${ask.name} ${member}`)
    assert.match(errors[0][1], words, `${caller} on ${member}`)
    assert.deepEqual(errors[0], errors[1], 'the same refusal from both')
  }
  await assert.rejects(preview('manager', { $ne: null }))
})

// ---------------------------------------------------------------- what was shown is what is removed
const leavesB = () => db.users.updateOne({ _id: 'both' }, { $set: { teams: [team('A')] } })
const oneMoreSlate = () => db.slates.insertOne({ _id: 's9', userId: 'both', orgId: 'A', options: {} })
// as the dialog sends it back: the receiver by id
const removeShown = (shown, caller = 'manager', id = 'both') => as(caller)('organizations.removeMember', id, shown?.slatesTo ? { ...shown, slatesTo: shown.slatesTo.id } : shown)

test('more would go than the dialog said: refused before anything is deleted; told again, it is removed', async () => {
  // (leaving their other team changes nothing now: the account stays either way)
  for (const [what, change] of Object.entries({ oneMoreSlate })) {
    const shown = { teamId: 'A', ...await preview('manager', 'both') }
    assert.deepEqual(shown, { teamId: 'A', slateCount: 2, slatesTo: OWNER, account: 'kept' })
    await change()
    const before = meteor.snapshot()
    const logged = audited.length
    await assert.rejects(removeShown(shown), { error: 'removal-changed' }, what)
    assert.equal(meteor.snapshot(), before, `${what}: nothing changed`)
    assert.equal(audited.length, logged, `${what}: the activity log does not say they were removed`)
  }
  await leavesB()
  const again = { teamId: 'A', ...await preview('manager', 'both') }
  assert.deepEqual(again, { teamId: 'A', slateCount: 3, slatesTo: OWNER, account: 'kept' })
  assert.equal(await removeShown(again), 3)
  assert.ok(await db.users.findOne({ _id: 'both' }), 'their account stays')
})

test('the same or less than was shown goes ahead, and with the team alone nothing is compared', async () => {
  assert.equal(removalGrew(undefined, { slateCount: 9, account: 'deleted' }), false)
  for (const [shown, now, grew] of [[[2, 'kept'], [2, 'kept'], false], [[2, 'deleted'], [1, 'kept'], false], [[2, 'kept'], [0, 'deleted'], true], [[0, 'deleted'], [1, 'kept'], true]]) {
    const facts = ([slateCount, account]) => ({ slateCount, account })
    assert.equal(removalGrew(facts(shown), facts(now)), grew, JSON.stringify([shown, now]))
  }
  assert.equal(await removeShown({ teamId: 'A', slateCount: 5, account: 'deleted' }), 2, 'less than shown')
  assert.ok(await db.users.findOne({ _id: 'both' }))
  await leavesB()
  assert.equal(await removeOne('manager', 'off'), 0)
  assert.ok(await db.users.findOne({ _id: 'off' }), 'their account stays')
  for (const bad of [{}, { slateCount: 1 }, { slateCount: '1', account: 'kept' }, { slateCount: { $gt: 0 }, account: 'kept' }, { slateCount: 1, account: 'gone' }, { slateCount: 1, account: 'kept', slatesTo: { $ne: null } }, { slateCount: 1, account: 'kept', fromANewerPage: 1 }, 'kept']) await assert.rejects(as('manager')('organizations.removeMember', 'only', bad), { error: 400 }, JSON.stringify(bad))
  assert.ok(await db.users.findOne({ _id: 'only' }))
})

test('the caller switched teams in another tab: neither the preview nor the removal acts on the other team', async () => {
  // the owner of B is a manager in A too, and `both` is in both teams
  await db.users.updateOne({ _id: 'outsider' }, { $set: { teams: [team('B', { owner: true }), team('A')] } })
  const before = meteor.snapshot()
  const refusal = { error: 'remove-denied', reason: 'You switched to another team. Close this and open the team page again.' }
  await assert.rejects(as('outsider')('organizations.removalPreview', 'both', 'A'), refusal)
  await assert.rejects(removeShown({ teamId: 'A', slateCount: 2, account: 'kept' }, 'outsider'), refusal)
  assert.equal(meteor.snapshot(), before)
  // a page from before the team was sent: refused in words, never done in the team they are in now
  const unnamed = { error: 'remove-denied', reason: TEAM_NOT_NAMED }
  for (const shown of [undefined, { slateCount: 2, account: 'kept' }]) await assert.rejects(as('manager')('organizations.removeMember', 'both', shown), unnamed)
  for (const name of ['organizations.removalPreview', 'organizations.isMember']) await assert.rejects(as('manager')(name, 'both'), unnamed)
  assert.equal(meteor.snapshot(), before)
  assert.deepEqual(await as('outsider')('organizations.removalPreview', 'both', 'B'), { slateCount: 1, slatesTo: { id: 'outsider', name: 'outsider Lee', you: true }, account: 'kept' })
  await assert.rejects(as('outsider')('organizations.removalPreview', 'both', { $ne: null }), { error: 400 })
})

test('an admin of the team is removed: what is open of it is asked again once the role is gone; for anyone else it is not', async () => {
  await db.permissions.insertOne({ _id: 'both-admin', userId: 'both', orgId: 'A', claimId: 'admin' })
  await removeOne('owner', 'both')
  assert.deepEqual(asked, [['A', 2]], 'two other admins stay')
  asked.length = 0
  await removeOne('owner', 'elsewhere')
  assert.deepEqual(asked, [])
})

test('an answer that is missing or incomplete is unread, never 0 slates', () => {
  for (const answer of [null, undefined, {}, { account: 'kept' }, { slateCount: 0 }, { slateCount: '3', account: 'kept' }, { slateCount: 1, account: 'maybe' }]) assert.equal(removalPlan(answer).state, 'failed', JSON.stringify(answer))
  assert.equal(removalPlan({ slateCount: 0, account: 'kept' }).state, 'ready')
  assert.doesNotMatch(removalPlan(null, { reason: 'Mongo exploded', error: 500 }).message, /Mongo/)
  assert.equal(slatesLine(0, 'Design'), 'They own no slates in Design.')
  assert.match(slatesLine(1, 'Design'), /^The 1 slate they own in Design is deleted/)
  // a student's: whoever worked on them
  assert.equal(slatesLine(1, 'Design', 'student'), 'The 1 slate they own in Design is deleted for everyone, also the notes classmates added and the presentations made from it.')
  assert.equal(slatesLine(3, 'Design', 'student'), 'The 3 slates they own in Design are deleted for everyone, also the notes classmates added and the presentations made from them.')
  assert.equal(slatesLine(0, 'Design', 'student'), 'They own no slates in Design.')
  assert.match(accountLine('deleted'), /permanently deleted/)
  assert.equal(accountLine('kept', 'Design'), 'Their Slatebox account stays, and so do the slates they made outside Design.')
  // a self-hosted server: one that is turned off stays off
  assert.equal(accountLine('kept', 'Design', undefined, removalPlan({ slateCount: 0, account: 'kept', off: true }).off), 'Their Slatebox account stays, and so do the slates they made outside Design. It is turned off and stays off.')
  assert.equal(removalPlan({ slateCount: 0, account: 'deleted', why: 'unused', off: true }).off, undefined)
})

// ---------------------------------------------------------------- the dialog, in a page

const { JSDOM } = createRequire(new URL('../web/app/package.json', import.meta.url))('jsdom')

// the words of an element, without the style tags MUI writes between elements
const textOf = (el) => {
  const copy = el.cloneNode(true)
  for (const style of copy.querySelectorAll('style')) style.remove()
  return copy.textContent
}

/**
 * Opens the real dialog on `memberId`; call answers its server calls. Remove and the question after it go through
 * Meteor.applyAsync: apply(name, args, options) stands for that one (default: `call` too).
 */
async function opened(memberId, call, work, { apply = (name, args) => call(name, ...args), waits } = {}) {
  const dom = new JSDOM('<!doctype html><div id="root"></div>', { pretendToBeVisual: true, url: 'http://localhost/' })
  const keys = ['window', 'document', 'navigator', 'HTMLElement', 'Element', 'Node', 'DocumentFragment', 'ShadowRoot', 'getComputedStyle', 'requestAnimationFrame', 'cancelAnimationFrame', 'MouseEvent']
  const before = Object.fromEntries(keys.map((k) => [k, Object.getOwnPropertyDescriptor(globalThis, k)]))
  for (const k of keys) Object.defineProperty(globalThis, k, { value: k === 'window' ? dom.window : dom.window[k], configurable: true, writable: true })
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  const callAsync = Object.getOwnPropertyDescriptor(Meteor, 'callAsync')
  const applyAsync = Object.getOwnPropertyDescriptor(Meteor, 'applyAsync')
  Object.defineProperty(Meteor, 'callAsync', { value: call, configurable: true, writable: true })
  Object.defineProperty(Meteor, 'applyAsync', { value: apply, configurable: true, writable: true })
  const { createRoot } = createRequire(new URL('../web/app/package.json', import.meta.url))('react-dom/client')
  const root = createRoot(dom.window.document.getElementById('root'))
  const log = { closed: 0, said: [] }
  const settle = (fn = () => {}, ms = 20) => React.act(async () => { fn(); await new Promise((r) => { setTimeout(r, ms) }) })
  try {
    const member = await db.users.findOne({ _id: memberId })
    await settle(() => root.render(React.createElement(RemoveMemberDialog, { member, teamId: 'A', teamName: 'Design', onClose: () => { log.closed += 1; root.render(null) }, say: (words) => log.said.push(words), ...(waits && { waits }) })))
    const { document } = dom.window
    const until = async (seen) => { for (let i = 0; i < 100 && !seen(); i += 1) await settle(); assert.ok(seen(), String(seen)) }
    await work({
      log, settle, until, document,
      words: () => textOf(document.querySelector('#team-remove-body')),
      remove: () => document.querySelector('[data-team-remove-confirm]'),
      button: (label) => [...document.querySelectorAll('button')].find((b) => textOf(b) === label),
    })
  } finally {
    await settle(() => root.unmount())
    if (callAsync) Object.defineProperty(Meteor, 'callAsync', callAsync); else delete Meteor.callAsync
    if (applyAsync) Object.defineProperty(Meteor, 'applyAsync', applyAsync); else delete Meteor.applyAsync
    for (const k of keys) if (before[k]) Object.defineProperty(globalThis, k, before[k]); else delete globalThis[k]
    dom.window.close()
  }
}

test('the dialog: what goes is said before Remove can be pressed, and the account stays', async () => {
  let answer
  const held = new Promise((resolve) => { answer = resolve })
  await opened('only', async (name, ...args) => { if (name.endsWith('removalPreview')) await held; return as('manager')(name, ...args) }, async (d) => {
    assert.match(d.words(), /Checking what happens to their slates/)
    assert.equal(d.remove().disabled, true, 'not before the answer')
    await d.settle(answer)
    assert.equal(d.words(), 'only Lee (only@example.com) will be removed from Design.Their 1 slate in Design, private or not, goes to owner Lee.If they come back to Design, it stays with owner Lee.Their Slatebox account stays, and so do the slates they made outside Design.')
    assert.equal(d.remove().disabled, false)
    await d.settle(() => d.remove().click())
    assert.equal(d.log.closed, 1)
    assert.ok(await db.users.findOne({ _id: 'only' }), 'their account stays')
  })
})

test('the dialog: an account that is kept is said to be kept; no slates is said in words', async () => {
  await opened('both', as('manager'), async (d) => {
    assert.match(d.words(), /Their 2 slates in Design, private ones too, go to owner Lee\.If they come back to Design, these stay with owner Lee\.Their Slatebox account stays, and so do the slates they made outside Design\.$/)
    assert.doesNotMatch(d.words(), /deleted|undone/)
  })
  await opened('elsewhere', as('manager'), async (d) => assert.match(d.words(), /They own no slates in Design\.Their Slatebox account stays, and so do the slates they made outside Design\./))
  // it tells nothing about other teams: the same words for someone in none
  await opened('only', as('manager'), async (d) => assert.match(d.words(), /Their Slatebox account stays, and so do the slates they made outside Design\./))
})

test('the dialog: a count that could not be read says so, keeps Remove off, and Try again reads it again', async () => {
  let down = true
  await opened('both', async (name, ...args) => { if (down) throw new Error('database down'); return as('manager')(name, ...args) }, async (d) => {
    assert.match(d.words(), /could not check/)
    assert.doesNotMatch(d.words(), /\d slates?|no slates|database|undone/)
    assert.equal(d.remove().disabled, true)
    await d.settle(() => { d.button('Try again').focus(); d.button('Try again').click() })
    assert.match(d.words(), /could not check/, 'still down')
    assert.equal(textOf(d.document.activeElement), 'Cancel', 'the focus stays in the dialog')
    down = false
    await d.settle(() => d.button('Try again').click())
    assert.match(d.words(), /Their 2 slates in Design/)
    assert.equal(d.remove().disabled, false)
    assert.equal(d.button('Try again'), undefined)
  })
})

test('the dialog: one more slate of theirs while it is open: nothing is removed, it says so and asks again', async () => {
  const sent = []
  await opened('both', async (name, ...args) => { sent.push([name, ...args]); return as('manager')(name, ...args) }, async (d) => {
    assert.match(d.words(), /account stays/)
    none(d.document.querySelector('[data-team-remove-changed]'))
    await oneMoreSlate()
    await d.settle(() => { d.remove().focus(); d.remove().click() })
    assert.ok(await db.users.findOne({ _id: 'both' }), 'the account is still there')
    assert.equal(await db.slates.countDocuments({ userId: 'both', orgId: 'A' }), 3)
    assert.equal(d.log.closed, 0)
    assert.ok(d.words().includes(CHANGED), d.words())
    assert.match(d.words(), /Their 3 slates in Design, private ones too, go to owner Lee\./)
    assert.equal(textOf(d.document.activeElement), 'Cancel', 'a second press of Enter removes nobody')
    assert.equal(d.remove().disabled, false)
    await d.settle(() => d.remove().click())
    assert.equal(d.log.closed, 1)
    assert.ok(await db.users.findOne({ _id: 'both' }), 'their account stays')
  })
  assert.deepEqual(sent, [
    ['organizations.removalPreview', 'both', 'A'], ['organizations.removeMember', 'both', { teamId: 'A', slateCount: 2, account: 'kept', projectCount: 0, slatesTo: 'owner' }],
    ['organizations.removalPreview', 'both', 'A'], ['organizations.removeMember', 'both', { teamId: 'A', slateCount: 3, account: 'kept', projectCount: 0, slatesTo: 'owner' }],
  ])
})

test('the projects of the team that go are named, a long list shortened', () => {
  assert.equal(projectsLine([], 'Design'), '')
  assert.equal(projectsLine(undefined, 'Design'), '')
  assert.equal(projectsLine(['Posters'], 'Design'), 'Their project “Posters” in Design is deleted too. Slates other people put in it stay with those people.')
  assert.equal(projectsLine(['A', 'B', 'C'], 'Design'), 'Their 3 projects in Design are deleted too: “A”, “B” and “C”. Slates other people put in them stay with those people.')
  assert.match(projectsLine(['A', 'B', 'C', 'D', 'E', 'F'], 'Design'), /“E” and “F”\./)
  assert.match(projectsLine(['A', 'B', 'C', 'D', 'E', 'F', 'G'], 'Design'), /“D”, “E” and 2 more\./)
  assert.deepEqual(removalPlan({ slateCount: 0, account: 'kept', scores: 2 }), { state: 'ready', slateCount: 0, account: 'kept', scores: 2 })
  assert.deepEqual([scoresLine(1), scoresLine(2), scoresLine(undefined)], ['1 quiz score from the old server waits for them to accept their invitation. It is deleted.', '2 quiz scores from the old server wait for them to accept their invitation. They are deleted.', ''])
  assert.deepEqual(removalPlan({ slateCount: 0, account: 'kept', projects: ['A', '', 3], why: 'invitation' }), { state: 'ready', slateCount: 0, account: 'kept', projects: ['A'] })
})

test('what goes to someone else is said in one sentence, also to the owner themselves', () => {
  const lines = (slateCount, projects, more = {}) => handOverLines({ slateCount, projects, slatesTo: { id: 'o', name: 'Dana Reed', ...more } }, 'Acme')
  assert.deepEqual(lines(0), ['They own no slates in Acme.'])
  assert.deepEqual(lines(12, ['A', 'B']), ['Their 12 slates and 2 projects in Acme, private ones too, go to Dana Reed.', 'Slates other people put in those projects stay with those people.', 'If they come back to Acme, these stay with Dana Reed.'])
  assert.equal(lines(1)[0], 'Their 1 slate in Acme, private or not, goes to Dana Reed.')
  assert.equal(lines(0, ['A'])[0], 'Their 1 project in Acme goes to Dana Reed.')
  assert.equal(lines(3, [], { you: true })[0], 'Their 3 slates in Acme, private ones too, go to you.')
  assert.deepEqual(removalPlan({ slateCount: 2, slatesTo: { id: 'o', name: 'Dana', you: true, email: 'x' }, account: 'kept' }), { state: 'ready', slateCount: 2, slatesTo: { id: 'o', name: 'Dana', you: true }, account: 'kept' })
  // an answer that does not say to whom promises nothing
  for (const slatesTo of [undefined, null, 'o', { id: 'o' }, { name: 'Dana' }]) assert.equal(removalPlan({ slateCount: 2, slatesTo, account: 'kept' }).slatesTo, undefined)
})

test('the dialog on a server from before: it deletes, so the dialog says deleted, and names nobody', async () => {
  const sent = []
  await opened('only', async (name, ...args) => {
    sent.push([name, ...args])
    return name.endsWith('removalPreview') ? { slateCount: 1, account: 'kept', projects: ['Posters'] } : 1
  }, async (d) => {
    assert.match(d.words(), /The 1 slate they own in Design is deleted too, with the presentations made from it\.Their project “Posters” in Design is deleted too\..*This can't be undone\.$/)
    await d.settle(() => d.remove().click())
  })
  assert.equal('slatesTo' in sent.at(-1)[2], false)
})

test('the dialog counts the projects that go, and sends their number', async () => {
  await db.projects.insertMany([{ _id: 'p1', rootId: 'p1', parentId: null, ownerId: 'only', orgId: 'A', name: 'Posters' }, { _id: 'p2', rootId: 'p2', parentId: null, ownerId: 'only', orgId: null, name: 'My own' }])
  const sent = []
  await opened('only', (name, ...args) => { sent.push([name, ...args]); return as('manager')(name, ...args) }, async (d) => {
    assert.match(d.words(), /Their 1 slate and 1 project in Design, private ones too, go to owner Lee\.Slates other people put in that project stay with those people\./)
    assert.doesNotMatch(d.words(), /My own|deleted/)
    await d.settle(() => d.remove().click())
    assert.equal(d.log.closed, 1)
  })
  assert.equal(sent.at(-1)[2].projectCount, 1)
})

test('the dialog: an invitation nobody accepted says so, and nothing about slates or an account', async () => {
  const neverUsed = (madeBy) => ({ madeBy, orgId: 'A', at: new Date() })
  await db.users.insertMany([
    person('asked', 'A', null, { services: { password: { enroll: { token: 'x' } } }, teamEnrollmentSentAt: new Date(), neverUsed: neverUsed('invitation') }),
    person('listed', 'A', null, { services: {}, neverUsed: neverUsed('directory') }),
  ])
  await opened('asked', as('manager'), async (d) => {
    assert.match(d.words(), /Nobody has accepted this invitation yet\. It stops working, and you can invite them again\./)
    assert.doesNotMatch(d.words(), /account|slate|undone/)
    await d.settle(() => d.remove().click())
    assert.equal(d.log.closed, 1)
  })
  assert.equal(await db.users.findOne({ _id: 'asked' }), null)
  await opened('listed', as('manager'), async (d) => {
    assert.match(d.words(), /Nobody has signed in to this account yet\. It is deleted too\.This can't be undone\./)
  })
})

test('the dialog: someone who may not remove them sees why, and nothing about the account', async () => {
  await opened('only', as('viewer'), async (d) => {
    assert.match(d.words(), /You do not have permission to remove people\./)
    assert.doesNotMatch(d.words(), /account|\d slate/)
    assert.equal(d.remove().disabled, true)
  })
})

// ---------------------------------------------------------------- after Remove is pressed: it always ends with the truth

const WAITS = { answer: 40, check: 40, again: 30, data: 10 }
const REMOVE = 'organizations.removeMember'
const never = () => new Promise(() => {})
// what Meteor's client does with a call: `lose` says what becomes of a method's answer
const wire = (lose = {}) => {
  const sent = []
  const apply = (name, args, options) => {
    sent.push([name, options.noRetry])
    const answer = as('manager')(name, ...args)
    return (lose[name] || ((a) => a))(answer, options, sent.filter(([n]) => n === name).length)
  }
  return { sent, apply, times: (name) => sent.filter(([n]) => n === name).length }
}
const pressRemove = (d) => d.settle(() => d.remove().click(), 1)

test('the dialog: the answer never comes and they are out of the team: it says so and closes, and removes nobody twice', async () => {
  const w = wire({ [REMOVE]: never })
  await opened('only', as('manager'), async (d) => {
    await pressRemove(d)
    assert.match(d.words(), /Removing only Lee…/)
    await d.until(() => d.log.closed === 1)
    assert.deepEqual(d.log.said, ['only Lee was removed from Design.'])
    assert.equal((await db.users.findOne({ _id: 'only' })).orgId, undefined, 'out of the team; the account stays')
  }, { apply: w.apply, waits: WAITS })
  assert.equal(w.times(REMOVE), 1)
  assert.deepEqual([...new Set(w.sent.map(([, noRetry]) => noRetry))], [true], 'Meteor may not send it again either, after a lost connection')
})

test("the dialog: the server has answered but the page's data never catches up: the answer is enough", async () => {
  const w = wire({ [REMOVE]: (answer, { onResultReceived }) => { answer.then((n) => onResultReceived(undefined, n)); return never() } })
  await opened('only', as('manager'), async (d) => {
    await pressRemove(d)
    await d.until(() => d.log.closed === 1)
    assert.deepEqual(d.log.said, ['only Lee was removed from Design.'])
  }, { apply: w.apply, waits: { ...WAITS, answer: 5000 } })
  assert.equal(w.times('organizations.isMember'), 0)
})

test('the dialog: the connection is lost while they are removed: it asks, and says they are gone', async () => {
  const lost = async (answer) => { await answer; throw Object.assign(new Error('dropped'), { error: 'invocation-failed', reason: 'Method invocation might have failed due to dropped connection.' }) }
  const w = wire({ [REMOVE]: lost })
  await opened('both', as('manager'), async (d) => {
    await pressRemove(d)
    await d.until(() => d.log.closed === 1)
    assert.deepEqual(d.log.said, ['both Lee was removed from Design.'])
    assert.deepEqual((await db.users.findOne({ _id: 'both' })).teams.map((t) => t.orgId), ['B'])
  }, { apply: w.apply, waits: { ...WAITS, answer: 5000 } })
  assert.equal(w.times(REMOVE), 1)
})

test('the dialog: still running: it says they are still in the team, keeps asking, and closes when they are out', async () => {
  let finish
  const sent = []
  const apply = async (name, args) => {
    sent.push(name)
    if (name === REMOVE) { await new Promise((r) => { finish = r }); await as('manager')(name, ...args); return never() }
    return as('manager')(name, ...args)
  }
  await opened('only', as('manager'), async (d) => {
    await pressRemove(d)
    await d.until(() => d.document.querySelector('[data-team-remove-open="waiting"]'))
    assert.match(d.words(), /only Lee is still in Design\. The server has not said that the removal is done/)
    assert.match(d.words(), /If nothing changes in a minute, close this and try again\./, 'a removal the server never got is not waited for without end')
    assert.equal(d.remove().disabled, true, 'not pressed twice')
    assert.equal(d.button('Close').disabled, false)
    assert.equal(d.log.closed, 0)
    finish()
    await d.until(() => d.log.closed === 1)
    assert.deepEqual(d.log.said, ['only Lee was removed from Design.'])
  }, { apply, waits: WAITS })
  assert.equal(sent.filter((name) => name === REMOVE).length, 1)
})

test('the dialog: nothing answers at all: it says it could not check, can be closed, and then asks no more', async () => {
  const w = wire({ [REMOVE]: never, 'organizations.isMember': never })
  await opened('only', as('manager'), async (d) => {
    await pressRemove(d)
    await d.until(() => d.document.querySelector('[data-team-remove-open="unknown"]'))
    assert.match(d.words(), /We could not check whether only Lee was removed from Design/)
    await d.settle(() => d.button('Close').click())
    assert.equal(d.log.closed, 1)
    assert.deepEqual(d.log.said, [], 'nothing is claimed')
    const asked = w.sent.length
    await d.settle(() => {}, 150)
    assert.equal(w.sent.length, asked)
  }, { apply: w.apply, waits: WAITS })
})

test('the dialog: a server from before refuses what it does not know: nothing was removed, in words a person can read', async () => {
  const apply = async (name, args) => {
    if (name === REMOVE) throw Object.assign(new Error('Match failed [400]'), { error: 400, reason: 'Match failed' })
    return as('manager')(name, ...args)
  }
  await opened('both', as('manager'), async (d) => {
    await pressRemove(d)
    await d.until(() => /Slatebox is being updated, so both Lee was not removed\. Nothing was changed\. Try again in a minute\./.test(d.words()))
    assert.doesNotMatch(d.words(), /Match failed/)
    assert.equal(d.log.closed, 0)
    assert.equal(d.remove().disabled, false)
  }, { apply, waits: WAITS })
})

test('the dialog: it stops part way: it says they are still in the team, reads again what is left, and can be tried again', async () => {
  let broken = true
  const apply = async (name, args) => {
    if (name === REMOVE && broken) { await db.slates.deleteOne({ _id: 's1' }); throw Object.assign(new Error('Internal server error'), { error: 500, reason: 'Internal server error' }) }
    return as('manager')(name, ...args)
  }
  await opened('both', as('manager'), async (d) => {
    await pressRemove(d)
    await d.until(() => /stopped part way/.test(d.words()) && !d.remove().disabled)
    assert.match(d.words(), /Their 1 slate in Design, private or not, goes to owner Lee.*Removing both Lee from Design stopped part way, so some of their slates may have moved already\. Nothing is lost\. Read what is left, then try again\./)
    assert.equal(d.log.closed, 0)
    broken = false
    await pressRemove(d)
    await d.until(() => d.log.closed === 1)
  }, { apply, waits: WAITS })
})

test('the dialog: the server says no: its words, and nobody is said to be removed', async () => {
  await opened('both', as('manager'), async (d) => {
    await db.permissions.deleteOne({ _id: 'p3' })
    await pressRemove(d)
    await d.until(() => /You do not have permission/.test(d.words()))
    assert.deepEqual([d.log.closed, d.log.said], [0, []])
    assert.ok(await db.users.findOne({ _id: 'both' }))
  }, { waits: WAITS })
  // another admin was first
  await db.permissions.insertOne({ _id: 'p3', userId: 'manager', orgId: 'A', claimId: 'canRemoveUsers' })
  await opened('only', as('manager'), async (d) => {
    await db.users.deleteOne({ _id: 'only' })
    await pressRemove(d)
    await d.until(() => d.log.closed === 1)
    assert.deepEqual(d.log.said, ['only Lee is no longer in Design.'])
  }, { waits: WAITS })
})

test('who may ask whether someone is in the team: only a person who may remove people, about the team they are in', async () => {
  const isMember = (caller, ...args) => as(caller)('organizations.isMember', ...args)
  assert.deepEqual(await isMember('manager', 'both', 'A'), { inTeam: true })
  assert.deepEqual(await isMember('manager', 'offHere', 'A'), { inTeam: true }, 'turned off here is still in the team')
  assert.deepEqual(await isMember('manager', 'outsider', 'A'), { inTeam: false })
  for (const [caller, teamId] of [['viewer', 'A'], [null, 'A'], ['manager', 'B'], ['outsider', 'A']]) await assert.rejects(isMember(caller, 'both', teamId), { error: 'remove-denied' }, `${caller} ${teamId}`)
  await assert.rejects(isMember('manager', { $ne: null }, 'A'), { error: 400 })
})

test('what a removal came to, from its error and whether they are still in the team', () => {
  const error = (code) => ({ error: code })
  for (const [err, inTeam, state] of [
    [null, false, 'gone'], [error(500), false, 'gone'], [error('remove-denied'), false, 'gone'],
    [error('remove-denied'), true, 'refused'], [error('remove-denied'), null, 'refused'], [error('too-many-requests'), true, 'refused'],
    [error(500), true, 'stopped'], [error('invocation-failed'), true, 'waiting'], [null, true, 'waiting'],
    [null, null, 'unknown'], [error(500), null, 'unknown'], [error('invocation-failed'), null, 'unknown'],
  ]) assert.equal(removalState(err, inTeam), state, JSON.stringify([err, inTeam]))
})

test('a call sent once settles on the first word: the answer, the error, or the whole call', async () => {
  const ask = (apply) => callOnce(apply, 'm', [1], { dataMs: 5 })
  assert.equal(await ask(async () => 'whole'), 'whole')
  assert.equal(await ask((n, a, { onResultReceived }) => { onResultReceived(undefined, 'answer'); return never() }), 'answer')
  await assert.rejects(ask((n, a, { onResultReceived }) => { onResultReceived(new Error('no')); return never() }), /no/)
  await assert.rejects(ask(async () => { throw new Error('stub') }), /stub/)
})

test('class slates a removed member only holds for someone who left a school roster are kept, and not counted as theirs', async () => {
  const held = { classId: 'class1', projectId: 'drive1', connectionId: 'conn1', at: new Date(), options: { isPrivate: true } }
  await db.slates.insertOne({ _id: 'held1', userId: 'only', orgId: 'A', heldOwnerId: 'teacher-who-left', held, projectId: 'drive1', options: {} })
  assert.equal((await preview('manager', 'only')).slateCount, 1, 'only s4 is theirs')
  await removeOne('manager', 'only')
  assert.ok(await db.users.findOne({ _id: 'only' }), 'their account stays')
  assert.equal((await db.slates.findOne({ _id: 's4' }))?.userId, 'owner', 'their own slate in the team goes to its owner')
  const kept = await db.slates.findOne({ _id: 'held1' })
  assert.deepEqual([kept?.userId, kept?.heldOwnerId], ['rosterholder-conn1', 'teacher-who-left'])
})

test('quiz scores that wait for someone who never accepted are said before the removal, and go with it; an accepted one stays', async () => {
  const rows = db.learnMovedResults
  await rows.deleteMany({})
  await db.users.insertOne({ _id: 'moved', orgId: 'A', teams: [team('A')], profile: { firstName: 'Bob' }, emails: [], importPlaceholder: { importId: 'i1', email: 'bob@example.com', results: { tokenHash: 'x', address: 'bob@example.com' } }, createdAt: new Date() })
  await db.slates.insertOne({ _id: 'movedSlate', shareId: 'movedShare', userId: 'moved', orgId: 'A', options: { name: 'His' } })
  await rows.insertMany([{ _id: 'r1', userId: 'moved', address: 'bob@example.com', acceptedAt: null }, { _id: 'r2', userId: 'moved', address: 'bob@example.com', acceptedAt: null }, { _id: 'r3', userId: 'only', address: 'o@example.com', acceptedAt: new Date() }])
  assert.equal((await preview('owner', 'only')).scores, undefined)
  assert.equal((await preview('owner', 'moved')).scores, 2)
  await as('owner')('organizations.removeMember', 'moved')
  await as('owner')('organizations.removeMember', 'only')
  assert.deepEqual((await rows.find({}).toArray()).map((row) => row._id), ['r3'])
  assert.equal((await db.users.findOne({ _id: 'moved' }))?.importPlaceholder?.results, undefined)
})
