// Removing a team member says first what goes with them (1218): the account is permanently deleted when they are in
// no other active team, which the Remove dialog never said, and a count it could not read showed as "0 slates".
// The real server methods (organizations.removalPreview, organizations.removeMember) run over the in-memory
// database, and the real dialog runs in jsdom against them, so what the dialog says is compared with what removal does.
// Run: node --import ./scripts/one-engine.mjs --test scripts/remove-member.test.mjs
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import test, { beforeEach } from 'node:test'
import { meteor } from './meteor-stubs.mjs'
import { React } from './jsx-render.mjs'
import { CHANGED, accountLine, removalPlan, slatesLine } from '../web/app/imports/ui/components/teams/remove-member-model.mjs'
import { removalGrew } from '../web/app/server/team-guard.mjs'
import { keepsAccountWithout } from '../web/app/server/teams/memberships.mjs'

const noop = async () => {}
const gone = []
const audited = []
// what removal reaches outside the team's own rows; each has tests of its own
meteor.mock('server/methods/business', { membersChanged() {} })
meteor.mock('server/profile/meteor', { removePersonalData: noop })
meteor.mock('server/audit/recorder', { audit: { record: async (row) => { audited.push(row) } } })
meteor.mock('server/audit/meteor', { personLabel: () => 'Person' })
meteor.mock('server/integrations/meteor', { removeIntegrationsOfAccount: noop })
meteor.mock('server/methods/account-rows', { removeAccountRows: async (id) => { gone.push(id) } })
meteor.mock('server/upload-removal', { releaseUploadsOfSlates: noop, removeUploadsOfAccount: noop })
meteor.mock('server/agents/suggestions-removal', { removeSuggestionsOfSlates: noop })
meteor.mock('server/projects/meteor', { projectsCore: { personLeftTeam: noop, personGone: noop } })
meteor.mock('server/trash/meteor', { purgeTrashOf: noop })
await import('../web/app/server/methods/team-member-slates.js')
const { RemoveMemberDialog } = await import('../web/app/imports/ui/components/teams/MemberDialogs.jsx')

const { db, Meteor } = meteor
const as = (userId) => (name, ...args) => meteor.call(name, userId ? { userId } : {}, ...args)
const preview = (userId, memberId) => as(userId)('organizations.removalPreview', memberId)
const team = (orgId, more = {}) => ({ orgId, owner: false, via: 'invite', ...more })
const person = (_id, orgId, teams, more = {}) => ({ _id, orgId, isOrgOwner: false, ...(teams && { teams }), profile: { firstName: _id, lastName: 'Lee' }, emails: [{ address: `${_id}@example.com` }], ...more })

// Every kind of member the rule tells apart, and whether their account stays.
const KINDS = {
  only: [person('only', 'A', [team('A')]), 'deleted'],
  legacy: [person('legacy', 'A'), 'deleted'], // from before accounts listed their teams
  both: [person('both', 'A', [team('A'), team('B')]), 'kept'],
  elsewhere: [person('elsewhere', 'B', [team('A'), team('B')]), 'kept'], // their current team is the other one
  off: [person('off', 'A', [team('A'), team('B', { disabled: true })]), 'deleted'], // the other team turned them off
  offHere: [person('offHere', null, [team('A', { disabled: true })]), 'deleted'], // this team turned them off
}

beforeEach(async () => {
  gone.length = 0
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
    const removed = await as('manager')('organizations.removeMember', id)
    assert.equal(removed, said.slateCount, `${id}: the slates counted are the slates removed`)
    assert.equal(Boolean(await db.users.findOne({ _id: id })), said.account === 'kept', `${id}: the account`)
    assert.equal(gone.includes(id), said.account === 'deleted', `${id}: what the account held`)
  }
  assert.ok(await db.slates.findOne({ _id: 's3' }), 'a slate in their other team stays')
})

test('the preview says kept or deleted and the count in this team, nothing else about other teams, and changes nothing', async () => {
  const before = meteor.snapshot()
  assert.deepEqual(await preview('manager', 'both'), { slateCount: 2, account: 'kept' })
  assert.deepEqual(await preview('owner', 'only'), { slateCount: 1, account: 'deleted' })
  assert.equal(meteor.snapshot(), before)
})

test('not allowed: whoever may not remove a member learns nothing about them, in the words removal refuses with', async () => {
  const refused = [['viewer', 'only', /permission/], ['manager', 'manager', /yourself/], ['manager', 'owner', /owner/], ['manager', 'admin', /Only an admin/],
    ['manager', 'outsider', /your team/], ['outsider', 'only', /your team/], ['manager', 'nobody', /your team/], [null, 'only', /your team/]]
  for (const [caller, member, words] of refused) {
    const errors = []
    for (const name of ['organizations.removalPreview', 'organizations.removeMember']) await assert.rejects(as(caller)(name, member), (error) => { errors.push([error.error, error.reason]); return true }, `${caller} ${name} ${member}`)
    assert.match(errors[0][1], words, `${caller} on ${member}`)
    assert.deepEqual(errors[0], errors[1], 'the same refusal from both')
  }
  await assert.rejects(preview('manager', { $ne: null }))
})

// ---------------------------------------------------------------- what was shown is what is removed
const leavesB = () => db.users.updateOne({ _id: 'both' }, { $set: { teams: [team('A')] } })
const oneMoreSlate = () => db.slates.insertOne({ _id: 's9', userId: 'both', orgId: 'A', options: {} })
const removeShown = (shown, caller = 'manager', id = 'both') => as(caller)('organizations.removeMember', id, shown)

test('more would go than the dialog said: refused before anything is deleted; told again, it is removed', async () => {
  for (const [what, change] of Object.entries({ leavesB, oneMoreSlate })) {
    const shown = { teamId: 'A', ...await preview('manager', 'both') }
    assert.deepEqual(shown, { teamId: 'A', slateCount: 2, account: 'kept' })
    await change()
    const before = meteor.snapshot()
    const logged = audited.length
    await assert.rejects(removeShown(shown), { error: 'removal-changed' }, what)
    assert.equal(meteor.snapshot(), before, `${what}: nothing changed`)
    assert.equal(audited.length, logged, `${what}: the activity log does not say they were removed`)
    if (change === leavesB) await db.users.updateOne({ _id: 'both' }, { $set: { teams: [team('A'), team('B')] } })
  }
  await leavesB()
  const again = { teamId: 'A', ...await preview('manager', 'both') }
  assert.deepEqual(again, { teamId: 'A', slateCount: 3, account: 'deleted' })
  assert.equal(await removeShown(again), 3)
  assert.equal(await db.users.findOne({ _id: 'both' }), null)
})

test('the same or less than was shown goes ahead, and a call that says nothing is compared with nothing', async () => {
  assert.equal(removalGrew(undefined, { slateCount: 9, account: 'deleted' }), false)
  for (const [shown, now, grew] of [[[2, 'kept'], [2, 'kept'], false], [[2, 'deleted'], [1, 'kept'], false], [[2, 'kept'], [0, 'deleted'], true], [[0, 'deleted'], [1, 'kept'], true]]) {
    const facts = ([slateCount, account]) => ({ slateCount, account })
    assert.equal(removalGrew(facts(shown), facts(now)), grew, JSON.stringify([shown, now]))
  }
  assert.equal(await removeShown({ teamId: 'A', slateCount: 5, account: 'deleted' }), 2, 'less than shown')
  assert.ok(await db.users.findOne({ _id: 'both' }))
  await leavesB()
  assert.equal(await removeShown(undefined, 'manager', 'off'), 0)
  assert.equal(await db.users.findOne({ _id: 'off' }), null, 'as before')
  for (const bad of [{}, { slateCount: 1 }, { slateCount: '1', account: 'kept' }, { slateCount: { $gt: 0 }, account: 'kept' }, { slateCount: 1, account: 'gone' }, 'kept']) await assert.rejects(removeShown(bad, 'manager', 'only'), { error: 400 }, JSON.stringify(bad))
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
  assert.deepEqual(await as('outsider')('organizations.removalPreview', 'both', 'B'), { slateCount: 1, account: 'kept' })
  await assert.rejects(as('outsider')('organizations.removalPreview', 'both', { $ne: null }), { error: 400 })
})

test('the rule: only another active team keeps the account', () => {
  for (const [id, [doc, account]] of Object.entries(KINDS)) assert.equal(keepsAccountWithout(doc, 'A'), account === 'kept', id)
  assert.equal(keepsAccountWithout(null, 'A'), false)
})

test('an answer that is missing or incomplete is unread, never 0 slates', () => {
  for (const answer of [null, undefined, {}, { account: 'kept' }, { slateCount: 0 }, { slateCount: '3', account: 'kept' }, { slateCount: 1, account: 'maybe' }]) assert.equal(removalPlan(answer).state, 'failed', JSON.stringify(answer))
  assert.equal(removalPlan({ slateCount: 0, account: 'kept' }).state, 'ready')
  assert.doesNotMatch(removalPlan(null, { reason: 'Mongo exploded', error: 500 }).message, /Mongo/)
  assert.equal(slatesLine(0, 'Design'), 'They own no slates in Design.')
  assert.match(slatesLine(1, 'Design'), /^The 1 slate they own in Design is deleted/)
  assert.match(accountLine('deleted'), /permanently deleted/)
})

// ---------------------------------------------------------------- the dialog, in a page

const { JSDOM } = createRequire(new URL('../web/app/package.json', import.meta.url))('jsdom')

// the words of an element, without the style tags MUI writes between elements
const textOf = (el) => {
  const copy = el.cloneNode(true)
  for (const style of copy.querySelectorAll('style')) style.remove()
  return copy.textContent
}

/** Opens the real dialog on `memberId`; call answers its server calls. */
async function opened(memberId, call, work) {
  const dom = new JSDOM('<!doctype html><div id="root"></div>', { pretendToBeVisual: true, url: 'http://localhost/' })
  const keys = ['window', 'document', 'navigator', 'HTMLElement', 'Element', 'Node', 'DocumentFragment', 'ShadowRoot', 'getComputedStyle', 'requestAnimationFrame', 'cancelAnimationFrame', 'MouseEvent']
  const before = Object.fromEntries(keys.map((k) => [k, Object.getOwnPropertyDescriptor(globalThis, k)]))
  for (const k of keys) Object.defineProperty(globalThis, k, { value: k === 'window' ? dom.window : dom.window[k], configurable: true, writable: true })
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  const callAsync = Object.getOwnPropertyDescriptor(Meteor, 'callAsync')
  Object.defineProperty(Meteor, 'callAsync', { value: call, configurable: true, writable: true })
  const { createRoot } = createRequire(new URL('../web/app/package.json', import.meta.url))('react-dom/client')
  const root = createRoot(dom.window.document.getElementById('root'))
  const log = { closed: 0, said: [] }
  const settle = (fn = () => {}) => React.act(async () => { fn(); await new Promise((r) => { setTimeout(r, 20) }) })
  try {
    const member = await db.users.findOne({ _id: memberId })
    await settle(() => root.render(React.createElement(RemoveMemberDialog, { member, teamId: 'A', teamName: 'Design', onClose: () => { log.closed += 1 }, say: (words) => log.said.push(words) })))
    const { document } = dom.window
    await work({
      log, settle, document,
      words: () => textOf(document.querySelector('#team-remove-body')),
      remove: () => document.querySelector('[data-team-remove-confirm]'),
      button: (label) => [...document.querySelectorAll('button')].find((b) => textOf(b) === label),
    })
  } finally {
    await settle(() => root.unmount())
    if (callAsync) Object.defineProperty(Meteor, 'callAsync', callAsync); else delete Meteor.callAsync
    for (const k of keys) if (before[k]) Object.defineProperty(globalThis, k, before[k]); else delete globalThis[k]
    dom.window.close()
  }
}

test('the dialog: an account that is deleted is said to be, before Remove can be pressed', async () => {
  let answer
  const held = new Promise((resolve) => { answer = resolve })
  await opened('only', async (name, ...args) => { if (name.endsWith('removalPreview')) await held; return as('manager')(name, ...args) }, async (d) => {
    assert.match(d.words(), /Checking what is deleted/)
    assert.equal(d.remove().disabled, true, 'not before the answer')
    await d.settle(answer)
    assert.equal(d.words(), 'only Lee (only@example.com) will be removed from Design.The 1 slate they own in Design is deleted too.Their Slatebox account is permanently deleted too. They can\'t sign in with it again.This can\'t be undone.')
    assert.equal(d.remove().disabled, false)
    await d.settle(() => d.remove().click())
    assert.equal(d.log.closed, 1)
    assert.equal(await db.users.findOne({ _id: 'only' }), null)
  })
})

test('the dialog: an account that is kept is said to be kept; no slates is said in words', async () => {
  await opened('both', as('manager'), async (d) => {
    assert.match(d.words(), /The 2 slates they own in Design are deleted too\.Their Slatebox account is kept\./)
    assert.doesNotMatch(d.words(), /account is permanently deleted/)
  })
  await opened('elsewhere', as('manager'), async (d) => assert.match(d.words(), /They own no slates in Design\.Their Slatebox account is kept\./))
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
    assert.match(d.words(), /The 2 slates they own/)
    assert.equal(d.remove().disabled, false)
    assert.equal(d.button('Try again'), undefined)
  })
})

test('the dialog: they leave their other team while it is open: nothing is removed, it says so and asks again', async () => {
  const sent = []
  await opened('both', async (name, ...args) => { sent.push([name, ...args]); return as('manager')(name, ...args) }, async (d) => {
    assert.match(d.words(), /account is kept/)
    assert.equal(d.document.querySelector('[data-team-remove-changed]'), null)
    await leavesB()
    await d.settle(() => { d.remove().focus(); d.remove().click() })
    assert.ok(await db.users.findOne({ _id: 'both' }), 'the account is still there')
    assert.equal(await db.slates.countDocuments({ userId: 'both', orgId: 'A' }), 2)
    assert.equal(d.log.closed, 0)
    assert.ok(d.words().includes(CHANGED), d.words())
    assert.match(d.words(), /The 2 slates they own in Design are deleted too\.Their Slatebox account is permanently deleted too/)
    assert.equal(textOf(d.document.activeElement), 'Cancel', 'a second press of Enter removes nobody')
    assert.equal(d.remove().disabled, false)
    await d.settle(() => d.remove().click())
    assert.equal(d.log.closed, 1)
    assert.equal(await db.users.findOne({ _id: 'both' }), null)
  })
  assert.deepEqual(sent, [
    ['organizations.removalPreview', 'both', 'A'], ['organizations.removeMember', 'both', { teamId: 'A', slateCount: 2, account: 'kept' }],
    ['organizations.removalPreview', 'both', 'A'], ['organizations.removeMember', 'both', { teamId: 'A', slateCount: 2, account: 'deleted' }],
  ])
})

test('the dialog: someone who may not remove them sees why, and nothing about the account', async () => {
  await opened('only', as('viewer'), async (d) => {
    assert.match(d.words(), /You do not have permission to remove people\./)
    assert.doesNotMatch(d.words(), /account|\d slate/)
    assert.equal(d.remove().disabled, true)
  })
})
