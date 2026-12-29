// Being in more than one team (web/app/server/teams): the membership rules, the switch, invitations to
// a second team, leaving, the migration that gives every account its list of teams, tokens that act
// for the team they were made in, and that what a team sees of its people (seats, member lists, single
// sign-on, SCIM, exports) follows membership, never whichever team is a person's current one.
// The stores are the in-memory MongoDB stand-in (scripts/team-export-store.mjs); the same selectors and
// updates run against a real MongoDB in scripts/team-memberships-mongo.test.mjs.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { memoryCollection } from './team-export-store.mjs'
import CONSTANTS from '../web/app/imports/api/common/constants.js'
import {
  activeMemberships, asMemberOf, isMemberOf, joinUpdate, leaveUpdate, memberSelector, membershipDisabledUpdate, membershipsOf, multiTeamOn,
  ownerSelector, switchUpdate, tokenTeamRefusal, withMembers, MAX_TEAMS, TEAM_LIMIT_MESSAGE,
} from '../web/app/server/teams/memberships.mjs'
import { createTeamsCore, INVITATION_GONE, ONE_TEAM_ONLY, NOT_IN_TEAM, OWNER_STAYS } from '../web/app/server/teams/teams-core.mjs'
import { addTeamMemberships } from '../web/app/server/migrations/team-memberships-001.mjs'
import { deliverTeamInvitations } from '../web/app/server/methods/team-invitations.mjs'
import { deprovisionPlan, runDeprovision } from '../web/app/server/scim/deprovision.mjs'
import * as accounts from '../web/app/server/sso/accounts.mjs'
import * as policy from '../web/app/server/sso/policy.mjs'
import { createApiTokenService, hashApiToken } from '../web/app/server/api-token-core.mjs'
import { afterSwitchPath, teamsMenuModel } from '../web/app/imports/ui/components/teams/team-switcher-model.mjs'
import { deleteTeamState } from '../web/app/imports/ui/components/teams/team-settings-model.mjs'
import { heldTeam, teamChanged, teamWatch } from '../web/app/imports/ui/common/team-reload.js'
import { teamMembersOf } from '../web/app/imports/api/common/team-people.mjs'

const app = new URL('../web/app/', import.meta.url).pathname
const read = (file) => readFileSync(app + file, 'utf8')
const NOW = Date.UTC(2026, 11, 2, 12)

// ---- the rules ----

test('an account from before memberships has one membership, its current team; a list keeps its order and drops repeats', () => {
  assert.deepEqual(membershipsOf({ _id: 'u', orgId: 'A', isOrgOwner: true }), [{ orgId: 'A', owner: true, via: 'legacy' }])
  assert.deepEqual(membershipsOf({ _id: 'u' }), [])
  assert.deepEqual(membershipsOf(null), [])
  const user = { _id: 'u', orgId: 'B', isOrgOwner: false, teams: [{ orgId: 'A', owner: true, via: 'created' }, { orgId: 'B', via: 'invite' }, { orgId: 'A' }, { orgId: '' }, null] }
  assert.deepEqual(membershipsOf(user).map((m) => [m.orgId, m.owner]), [['A', true], ['B', false]])
  // a current team missing from the list (a path that set only orgId) still counts
  assert.deepEqual(membershipsOf({ _id: 'u', orgId: 'C', teams: [{ orgId: 'A' }] }).map((m) => m.orgId), ['C', 'A'])
})

test('a membership a team turned off is no membership: not a member, never current, but the team still sees it as off', () => {
  const user = { _id: 'u', orgId: 'A', teams: [{ orgId: 'A' }, { orgId: 'B', disabled: true }] }
  assert.equal(isMemberOf(user, 'A'), true)
  assert.equal(isMemberOf(user, 'B'), false)
  assert.deepEqual(activeMemberships(user).map((m) => m.orgId), ['A'])
  assert.equal(switchUpdate(user, 'B'), null)
  assert.deepEqual(asMemberOf(user, 'B'), { ...user, orgId: 'B', isOrgOwner: false, isDisabled: true, membershipDisabled: true })
  assert.equal(asMemberOf(user, 'Z'), null)
  assert.equal(asMemberOf({ _id: 'v', orgId: 'B', isOrgOwner: false, teams: [{ orgId: 'A', owner: true }, { orgId: 'B' }] }, 'A').isOrgOwner, true, 'owner of A while current in B')
})

test('the switch is on where SLATEBOX_MULTI_TEAM or settings.teams.multi says so, off otherwise', () => {
  assert.equal(multiTeamOn({}, {}), false)
  assert.equal(multiTeamOn({ SLATEBOX_MULTI_TEAM: '1' }, {}), true)
  assert.equal(multiTeamOn({ SLATEBOX_MULTI_TEAM: 'ON' }, {}), true)
  assert.equal(multiTeamOn({ SLATEBOX_MULTI_TEAM: '0' }, {}), false)
  assert.equal(multiTeamOn({}, { teams: { multi: true } }), true)
})

function people() {
  const users = memoryCollection('users')
  for (const doc of [
    { _id: 'legacy-a', orgId: 'A', isOrgOwner: true },
    { _id: 'listed-a', orgId: 'A', teams: [{ orgId: 'A' }] },
    { _id: 'both-now-b', orgId: 'B', teams: [{ orgId: 'A' }, { orgId: 'B', owner: true }] },
    { _id: 'off-in-a', orgId: 'B', teams: [{ orgId: 'A', disabled: true }, { orgId: 'B' }] },
    { _id: 'only-b', orgId: 'B', teams: [{ orgId: 'B' }] },
    { _id: 'none' },
  ]) users.rows.set(doc._id, doc)
  return users
}
const ids = (rows) => rows.map((row) => row._id).sort()

test('a team\'s members are everyone in it, whichever team is their current one, never a membership it turned off', async () => {
  const users = people()
  assert.deepEqual(ids(await users.find(memberSelector('A')).toArray()), ['both-now-b', 'legacy-a', 'listed-a'])
  assert.deepEqual(ids(await users.find(memberSelector('B')).toArray()), ['both-now-b', 'off-in-a', 'only-b'])
  assert.deepEqual(ids(await users.find(withMembers('A', { _id: { $ne: 'legacy-a' } })).toArray()), ['both-now-b', 'listed-a'])
  assert.deepEqual(ids(await users.find(ownerSelector('A')).toArray()), ['legacy-a'])
  assert.deepEqual(ids(await users.find(ownerSelector('B')).toArray()), ['both-now-b'], 'the owner of B, current in B')
  assert.deepEqual(withMembers('A'), memberSelector('A'))
})

test('no team named: nobody is in it, and nobody owns it', async () => {
  const users = people()
  for (const orgId of [undefined, null, '', { $ne: null }]) {
    for (const selector of [memberSelector(orgId), withMembers(orgId, { _id: { $ne: 'x' } }), ownerSelector(orgId)]) {
      assert.deepEqual(ids(await users.find(selector).toArray()), [])
      assert.doesNotMatch(JSON.stringify(selector), /orgId/)
    }
  }
})

test('joining a second team keeps the current one and the first; joining a first team makes it current; never twice', async () => {
  const users = people()
  const read = (id) => users.findOne({ _id: id })
  const apply = async (update) => (update ? (await users.updateOne(update.selector, update.modifier)).matchedCount : 0)
  // an account from before memberships: its team comes along on the list
  assert.equal(await apply(joinUpdate(await read('legacy-a'), { orgId: 'C', via: 'invite', now: NOW })), 1)
  let user = await read('legacy-a')
  assert.equal(user.orgId, 'A')
  assert.equal(user.isOrgOwner, true)
  assert.deepEqual(user.teams.map((m) => [m.orgId, m.owner, m.via]), [['A', true, 'migrated'], ['C', false, 'invite']])
  assert.equal(joinUpdate(user, { orgId: 'C' }), null, 'already in it')
  // current: true (a team the person makes)
  assert.equal(await apply(joinUpdate(user, { orgId: 'D', owner: true, via: 'created', current: true, now: NOW })), 1)
  user = await read('legacy-a')
  assert.equal(user.orgId, 'D')
  assert.equal(user.isOrgOwner, true)
  // a person in no team: the team is their current one
  assert.equal(await apply(joinUpdate(await read('none'), { orgId: 'A', now: NOW })), 1)
  assert.deepEqual([(await read('none')).orgId, (await read('none')).isOrgOwner], ['A', false])
  // a stale read (the current team moved meanwhile) matches nothing
  const stale = await read('only-b')
  await users.updateOne({ _id: 'only-b' }, { $set: { orgId: 'A' } })
  assert.equal(await apply(joinUpdate(stale, { orgId: 'C' })), 0)
})

test('leaving moves the current team to another active one, or to none; the list loses only that team', async () => {
  const users = people()
  const apply = async (update) => (await users.updateOne(update.selector, update.modifier)).matchedCount
  const leave = leaveUpdate(await users.findOne({ _id: 'both-now-b' }), 'B')
  assert.deepEqual(leave.next, { orgId: 'A', isOrgOwner: false })
  assert.equal(await apply(leave), 1)
  let user = await users.findOne({ _id: 'both-now-b' })
  assert.deepEqual([user.orgId, user.isOrgOwner, user.teams.map((m) => m.orgId)], ['A', false, ['A']])
  // never onto a membership the team turned off
  assert.equal(leaveUpdate(await users.findOne({ _id: 'off-in-a' }), 'B').next, null)
  assert.equal(await apply(leaveUpdate(await users.findOne({ _id: 'off-in-a' }), 'B')), 1)
  user = await users.findOne({ _id: 'off-in-a' })
  assert.equal(user.orgId, undefined)
  assert.equal(user.isOrgOwner, undefined)
  assert.deepEqual(user.teams.map((m) => [m.orgId, m.disabled]), [['A', true]])
  // leaving a team that is not the current one keeps the current one
  assert.equal(await apply(leaveUpdate(await users.findOne({ _id: 'legacy-a' }), 'Z')), 1)
  assert.equal((await users.findOne({ _id: 'legacy-a' })).orgId, 'A')
})

test('turning a membership off moves the current team away; on again, it is a membership again', async () => {
  const users = people()
  const apply = async (update) => (await users.updateOne(update.selector, update.modifier)).matchedCount
  assert.equal(await apply(membershipDisabledUpdate(await users.findOne({ _id: 'both-now-b' }), 'B', true)), 1)
  let user = await users.findOne({ _id: 'both-now-b' })
  assert.equal(user.orgId, 'A')
  assert.equal(user.isOrgOwner, false)
  assert.equal(isMemberOf(user, 'B'), false)
  assert.equal(await apply(membershipDisabledUpdate(user, 'B', false)), 1)
  user = await users.findOne({ _id: 'both-now-b' })
  assert.equal(isMemberOf(user, 'B'), true)
  assert.equal(user.orgId, 'A', 'turned on again: the current team stays')
  assert.equal(membershipDisabledUpdate(user, 'Z', true), null)
})

test('a token acts for the team it was made in, only while that is the current team, never after leaving it', () => {
  const inBoth = { _id: 'u', orgId: 'A', teams: [{ orgId: 'A' }, { orgId: 'B' }] }
  assert.equal(tokenTeamRefusal({ orgId: 'A' }, inBoth), null)
  assert.match(tokenTeamRefusal({ orgId: 'B' }, inBoth), /Switch to that team/)
  assert.match(tokenTeamRefusal({ orgId: 'C' }, inBoth), /no longer in/)
  assert.equal(tokenTeamRefusal({ orgId: null }, inBoth), null, 'made in no team')
  assert.equal(tokenTeamRefusal({}, inBoth), null, 'from before memberships')
  assert.match(tokenTeamRefusal({ orgId: 'B' }, { ...inBoth, teams: [{ orgId: 'A' }, { orgId: 'B', disabled: true }] }), /no longer in/)
})

// ---- the core: mine, switch, invitations, leave ----

function world({ multi = true, switchRefusal = null, confirms = false } = {}) {
  const users = memoryCollection('users')
  const organizations = memoryCollection('organizations')
  const invitations = memoryCollection('invitations')
  const apiTokens = memoryCollection('apiTokens')
  const permissions = memoryCollection('permissions')
  for (const doc of [
    { _id: 'ann', orgId: 'A', isOrgOwner: true, teams: [{ orgId: 'A', owner: true }], profile: { firstName: 'Ann' }, emails: [{ address: 'ann@a.invalid' }] },
    { _id: 'bea', orgId: 'B', isOrgOwner: true, teams: [{ orgId: 'B', owner: true }], profile: { firstName: 'Bea' }, emails: [{ address: 'bea@b.invalid' }] },
    { _id: 'cal', orgId: 'A', isOrgOwner: false, emails: [{ address: 'cal@a.invalid' }] },
    { _id: 'gus', isAnonymous: true },
  ]) users.rows.set(doc._id, doc)
  for (const doc of [{ _id: 'A', name: 'Alpha' }, { _id: 'B', name: 'Beta' }, { _id: 'H', name: 'Hidden import', hidden: true }]) organizations.rows.set(doc._id, doc)
  for (const doc of [
    { _id: 't-ann', userId: 'ann', revokedAt: null },
    { _id: 't-ann-null', userId: 'ann', orgId: null, revokedAt: null },
    { _id: 't-cal-a', userId: 'cal', orgId: 'A', revokedAt: null },
  ]) apiTokens.rows.set(doc._id, doc)
  const log = { audit: [], seats: [], handed: [], named: [], asked: [] }
  let n = 0
  const core = createTeamsCore({
    stores: { users, organizations, invitations, apiTokens, permissions },
    io: {
      multi: () => multi,
      confirmsAddresses: () => confirms,
      switchRefusal: async (user, orgId, context) => (switchRefusal ? switchRefusal(user, orgId, context) : null),
      audit: async (entry) => { log.audit.push(entry) },
      membersChanged: async (orgId) => { log.seats.push(orgId) },
      adminAskedAgain: async (orgId) => { log.asked.push([orgId, (await users.findOne({ _id: 'cal' })).orgId]) },
      whileItStands: async (orgId, join) => join(),
      membershipStarting: async (userId, orgId) => { log.starting = [...(log.starting || []), [userId, orgId]] },
      handOverSlates: async (orgId, from) => {
        const still = isMemberOf(await users.findOne({ _id: from }), orgId)
        log.handed.push([orgId, from, still ? 'in' : 'out'])
        return still ? 2 : 1
      },
      endNames: async (orgId, userId) => { log.named.push([orgId, userId]) },
      newId: () => `inv-${++n}`,
      now: () => NOW,
    },
  })
  return { core, users, organizations, invitations, apiTokens, permissions, log }
}

test('an existing account is invited, not taken: it joins only when it accepts, and keeps its current team', async () => {
  const { core, users, apiTokens, log } = world()
  const ann = await users.findOne({ _id: 'ann' })
  const first = await core.invite({ orgId: 'B', user: ann, invitedBy: 'bea' })
  assert.deepEqual(first, { invitationId: 'inv-1', state: 'new' })
  assert.deepEqual(await core.invite({ orgId: 'B', user: ann, invitedBy: 'bea' }), { invitationId: 'inv-1', state: 'renewed' }, 'one open invitation per team and person')
  assert.equal(isMemberOf(await users.findOne({ _id: 'ann' }), 'B'), false, 'an invitation alone joins no one')
  assert.deepEqual(log.seats, [], 'and changes no seats')
  const mine = await core.mine('ann')
  assert.deepEqual(mine.teams, [{ orgId: 'A', name: 'Alpha', owner: true, current: true }])
  assert.deepEqual(mine.invitations.map((row) => [row._id, row.teamName, row.invitedBy]), [['inv-1', 'Beta', 'Bea']])
  assert.deepEqual(await core.accept('ann', 'inv-1'), { orgId: 'B', current: false })
  assert.deepEqual(log.starting, [['ann', 'B']], 'what they were named on there before ends first')
  const after = await users.findOne({ _id: 'ann' })
  assert.equal(after.orgId, 'A', 'the current team stays')
  assert.equal(after.isOrgOwner, true)
  assert.deepEqual(activeMemberships(after).map((m) => [m.orgId, m.owner]), [['A', true], ['B', false]])
  assert.deepEqual(log.seats, ['B'], 'B pays for one member more once they accept')
  assert.deepEqual(log.audit.map((e) => [e.action, e.orgId]), [['member.joined', 'B']])
  // tokens made before act for the team they were made in
  assert.deepEqual((await apiTokens.find({ userId: 'ann' }).toArray()).map((t) => t.orgId), ['A', 'A'])
  assert.deepEqual((await core.mine('ann')).invitations, [])
  // replaying the acceptance does nothing more
  await assert.rejects(core.accept('ann', 'inv-1'), { message: INVITATION_GONE })
})

test('an invitation is only its own account\'s, only while open, and never where people are in one team only', async () => {
  const { core, users, invitations } = world()
  await core.invite({ orgId: 'B', user: await users.findOne({ _id: 'ann' }), invitedBy: 'bea' })
  await assert.rejects(core.accept('cal', 'inv-1'), { message: INVITATION_GONE }, 'another account')
  await assert.rejects(core.decline('cal', 'inv-1'), { message: INVITATION_GONE })
  await assert.rejects(core.accept('ann', 'nope'), { message: INVITATION_GONE })
  await assert.rejects(core.accept('ann', { $ne: null }), { message: INVITATION_GONE }, 'an operator instead of an id')
  await invitations.updateOne({ _id: 'inv-1' }, { $set: { expiresAt: new Date(NOW - 1) } })
  await assert.rejects(core.accept('ann', 'inv-1'), { message: INVITATION_GONE }, 'expired')
  assert.equal(isMemberOf(await users.findOne({ _id: 'ann' }), 'B'), false)
  const off = world({ multi: false })
  await off.core.invite({ orgId: 'B', user: await off.users.findOne({ _id: 'ann' }), invitedBy: 'bea' })
  await assert.rejects(off.core.accept('ann', 'inv-1'), { message: ONE_TEAM_ONLY })
  assert.deepEqual(activeMemberships(await off.users.findOne({ _id: 'ann' })).map((m) => m.orgId), ['A'])
  assert.deepEqual((await off.core.mine('ann')).invitations, [])
  // declined: gone from the list, never joined
  const { core: c2, users: u2 } = world()
  await c2.invite({ orgId: 'B', user: await u2.findOne({ _id: 'cal' }), invitedBy: 'bea' })
  assert.deepEqual(await c2.decline('cal', 'inv-1'), { orgId: 'B' })
  assert.deepEqual((await c2.mine('cal')).invitations, [])
  assert.equal(isMemberOf(await u2.findOne({ _id: 'cal' }), 'B'), false)
})

for (const multi of [false, true]) {
  const setting = multi ? 'several teams per person' : 'one team per person'
  test(`${setting}: someone who was removed, or left, is invited again and comes back as a plain member, by accepting`, async () => {
    const { core, users, invitations, permissions, log } = world({ multi })
    // as a removal or leaving leaves it: a list of teams that is empty, or none
    for (const [_id, teams] of [['ex', []], ['old', undefined]]) {
      await users.insertOne({ _id, ...(teams && { teams }), formerTeams: [{ orgId: 'B' }], emails: [{ address: `${_id}@a.invalid` }] })
      const { invitationId } = await core.invite({ orgId: 'B', user: await users.findOne({ _id }), invitedBy: 'bea' })
      assert.equal((await users.findOne({ _id })).orgId, undefined, 'not in the team before accepting')
      assert.deepEqual((await core.mine(_id)).invitations.map((row) => [row._id, row.teamName]), [[invitationId, 'Beta']])
      await assert.rejects(core.accept('gus', invitationId), { message: INVITATION_GONE }, 'nobody else\'s')
      assert.deepEqual(await core.accept(_id, invitationId), { orgId: 'B', current: true })
      const back = await users.findOne({ _id })
      assert.deepEqual([back.orgId, back.isOrgOwner, back.teams.map((m) => [m.orgId, m.owner])], ['B', false, [['B', false]]])
      assert.equal(await permissions.findOne({ userId: _id }), null, 'no role of before')
      assert.ok(log.starting.some(([who, orgId]) => who === _id && orgId === 'B'), 'names of before do not return')
      assert.equal((await invitations.findOne({ _id: invitationId })).status, 'accepted')
      await assert.rejects(core.accept(_id, invitationId), { message: INVITATION_GONE }, 'once')
    }
  })

  test(`${setting}: they joined another team between the invitation and accepting`, async () => {
    const { core, users, invitations } = world({ multi })
    await users.insertOne({ _id: 'ex', teams: [], emails: [{ address: 'ex@a.invalid' }] })
    const { invitationId } = await core.invite({ orgId: 'B', user: await users.findOne({ _id: 'ex' }), invitedBy: 'bea' })
    await users.updateOne({ _id: 'ex' }, { $set: { orgId: 'A', isOrgOwner: false, teams: [{ orgId: 'A', owner: false }] } })
    if (multi) {
      assert.deepEqual(await core.accept('ex', invitationId), { orgId: 'B', current: false })
      return
    }
    const before = JSON.stringify([await users.findOne({ _id: 'ex' }), await invitations.findOne({ _id: invitationId })])
    assert.deepEqual((await core.mine('ex')).invitations, [])
    await assert.rejects(core.accept('ex', invitationId), { code: 'one-team-only', message: ONE_TEAM_ONLY })
    assert.equal(JSON.stringify([await users.findOne({ _id: 'ex' }), await invitations.findOne({ _id: invitationId })]), before, 'nothing changes')
    // turned off in that team: still in it
    await users.updateOne({ _id: 'ex' }, { $set: { orgId: null, teams: [{ orgId: 'A', disabled: true }] } })
    await assert.rejects(core.accept('ex', invitationId), { message: ONE_TEAM_ONLY })
  })

  test(`${setting}: two invitations accepted at the same moment`, async () => {
    const { core, users } = world({ multi })
    for (const teams of [[], undefined]) {
      users.rows.delete('ex')
      await users.insertOne({ _id: 'ex', ...(teams && { teams }), emails: [{ address: 'ex@a.invalid' }] })
      const ex = await users.findOne({ _id: 'ex' })
      const ids = [(await core.invite({ orgId: 'A', user: ex, invitedBy: 'ann' })).invitationId, (await core.invite({ orgId: 'B', user: ex, invitedBy: 'bea' })).invitationId]
      const done = await Promise.allSettled(ids.map((id) => core.accept('ex', id)))
      const joined = activeMemberships(await users.findOne({ _id: 'ex' })).length
      assert.equal(joined, multi ? 2 : 1)
      assert.equal(done.filter((one) => one.status === 'fulfilled').length, joined)
      if (!multi) assert.equal(done.find((one) => one.status === 'rejected').reason.message, ONE_TEAM_ONLY)
    }
  })
}

test('an invitation and the address it was sent to: Join, and the list', async () => {
  const { core, users, invitations } = world({ confirms: true })
  const read = () => users.findOne({ _id: 'ann' })
  const emails = (...rows) => users.updateOne({ _id: 'ann' }, { $set: { emails: rows.map(([address, verified]) => ({ address, verified })) } })
  await core.invite({ orgId: 'B', user: await read(), invitedBy: 'bea', typed: { email: 'Ann@A.invalid' } })
  assert.equal((await core.mine('ann')).invitations[0].confirm, 'ann@a.invalid')
  await assert.rejects(core.accept('ann', 'inv-1'), { code: 'confirm-address', message: 'Confirm ann@a.invalid first. The invitation waits for you meanwhile.' })
  assert.equal(isMemberOf(await read(), 'B'), false)
  assert.equal((await invitations.findOne({ _id: 'inv-1' })).status, 'pending', 'it waits')
  await emails(['new@x.invalid', true])
  await assert.rejects(core.accept('ann', 'inv-1'), { code: 'confirm-address' })
  await emails(['new@x.invalid', true], ['ann@a.invalid', false])
  await assert.rejects(core.accept('ann', 'inv-1'), { code: 'confirm-address' })
  await emails(['new@x.invalid', false], ['ANN@a.invalid', true])
  assert.equal('confirm' in (await core.mine('ann')).invitations[0], false)
  assert.deepEqual(await core.accept('ann', 'inv-1'), { orgId: 'B', current: false })
})

test('an invitation and the address it was sent to: invited again, Decline, no mail, single sign-on, in the team already', async () => {
  const w = world({ confirms: true })
  const ann = () => w.users.findOne({ _id: 'ann' })
  await w.users.updateOne({ _id: 'ann' }, { $set: { emails: [{ address: 'ann@a.invalid', verified: true }, { address: 'ann@old.invalid', verified: false }] } })
  await w.core.invite({ orgId: 'B', user: await ann(), invitedBy: 'bea', typed: { email: 'ann@a.invalid' } })
  await w.core.invite({ orgId: 'B', user: await ann(), invitedBy: 'bea', typed: { email: 'ann@old.invalid' } })
  assert.equal((await w.core.mine('ann')).invitations[0].confirm, 'ann@old.invalid', 'the last one')
  await assert.rejects(w.core.accept('ann', 'inv-1', { vouched: 'ann@a.invalid' }), { code: 'confirm-address' })
  assert.deepEqual(await w.core.accept('ann', 'inv-1', { vouched: 'Ann@old.invalid' }), { orgId: 'B', current: false })
  const declining = world({ confirms: true })
  await declining.core.invite({ orgId: 'B', user: await declining.users.findOne({ _id: 'cal' }), invitedBy: 'bea', typed: { email: 'cal@a.invalid' } })
  assert.deepEqual(await declining.core.decline('cal', 'inv-1'), { orgId: 'B' })
  const quiet = world({ confirms: false })
  await quiet.core.invite({ orgId: 'B', user: await quiet.users.findOne({ _id: 'cal' }), invitedBy: 'bea', typed: { email: 'cal@a.invalid' } })
  assert.equal('confirm' in (await quiet.core.mine('cal')).invitations[0], false)
  assert.deepEqual(await quiet.core.accept('cal', 'inv-1'), { orgId: 'B', current: false })
  // in the team already, joined another way meanwhile
  const inside = world({ confirms: true })
  await inside.core.invite({ orgId: 'B', user: await inside.users.findOne({ _id: 'cal' }), invitedBy: 'bea', typed: { email: 'cal@a.invalid' } })
  await inside.users.updateOne({ _id: 'cal' }, { $set: { teams: [{ orgId: 'A' }, { orgId: 'B' }] } })
  assert.equal((await inside.core.accept('cal', 'inv-1')).orgId, 'B')
})

test('an invitation and the address it was sent to: made before it was kept, and made from a shared slate', async () => {
  const { core, users, invitations } = world({ confirms: true })
  const cal = () => users.findOne({ _id: 'cal' })
  const emails = (...rows) => users.updateOne({ _id: 'cal' }, { $set: { emails: rows.map(([address, verified]) => ({ address, verified })) } })
  await core.invite({ orgId: 'B', user: await cal(), invitedBy: 'bea' })
  assert.equal((await invitations.findOne({ _id: 'inv-1' })).address, undefined)
  await assert.rejects(core.accept('cal', 'inv-1'), { code: 'confirm-address', message: /^Confirm cal@a\.invalid first/ })
  await emails(['cal@a.invalid', true], ['cal@old.invalid', false])
  await assert.rejects(core.accept('cal', 'inv-1'), { code: 'confirm-address', message: /^Confirm cal@old\.invalid first/ })
  await emails(['cal@new.invalid', true])
  await assert.rejects(core.accept('cal', 'inv-1'), { code: 'confirm-address', message: /^Confirm cal@a\.invalid first/ })
  // from a slate they share
  await emails(['cal@a.invalid', false])
  await invitations.updateOne({ _id: 'inv-1' }, { $set: { via: 'together' } })
  assert.equal('confirm' in (await core.mine('cal')).invitations[0], false)
  // ... and by address too
  await core.invite({ orgId: 'B', user: await cal(), invitedBy: 'bea', typed: { email: 'cal@a.invalid' } })
  await assert.rejects(core.accept('cal', 'inv-1'), { code: 'confirm-address' })
  await core.invite({ orgId: 'B', user: await cal(), invitedBy: 'bea' })
  await assert.rejects(core.accept('cal', 'inv-1'), { code: 'confirm-address' })
  await emails(['cal@a.invalid', true])
  assert.deepEqual(await core.accept('cal', 'inv-1'), { orgId: 'B', current: false })
})

test('invitations and addresses: the wiring', () => {
  assert.match(read('server/teams/store.js'), /\n    confirmsAddresses: verificationMailAvailable,\n/)
  assert.match(read('server/teams/store.js'), /return open \? teamsCore\.accept\(userId, open\._id, \{ vouched \}\) : null/)
  assert.match(read('server/methods/users.js'), /teamsCore\.invite\(\{ orgId: teamId, user, invitedBy: actor\._id, typed \}\)/)
  assert.match(read('server/sso/index.js'), /await joinTeam\(bySubject\._id, connection\.orgId, \{ second: decision\.second, vouched: identity\.email \}\)/)
})

test('a person in no team who accepts starts in that team', async () => {
  const { core, users } = world()
  await users.updateOne({ _id: 'cal' }, { $unset: { orgId: '', isOrgOwner: '' } })
  await core.invite({ orgId: 'B', user: await users.findOne({ _id: 'cal' }), invitedBy: 'bea' })
  assert.deepEqual(await core.accept('cal', 'inv-1'), { orgId: 'B', current: true })
  assert.equal((await users.findOne({ _id: 'cal' })).orgId, 'B')
})

test('the switch: only into a team you are an active member of; the owner flag follows; single sign-on may refuse', async () => {
  const { core, users } = world()
  await core.invite({ orgId: 'B', user: await users.findOne({ _id: 'ann' }), invitedBy: 'bea' })
  await core.accept('ann', 'inv-1')
  for (const orgId of ['C', 'H', '', null, { $ne: 'x' }]) {
    await assert.rejects(core.switchTo('ann', orgId), { message: NOT_IN_TEAM }, `into ${JSON.stringify(orgId)}`)
  }
  await assert.rejects(core.switchTo('cal', 'B'), { message: NOT_IN_TEAM }, 'a team you are not in')
  await assert.rejects(core.switchTo('gus', 'A'), { message: NOT_IN_TEAM }, 'a guest')
  assert.deepEqual(await core.switchTo('ann', 'B'), { orgId: 'B', changed: true })
  let ann = await users.findOne({ _id: 'ann' })
  assert.deepEqual([ann.orgId, ann.isOrgOwner], ['B', false])
  assert.deepEqual((await core.mine('ann')).teams.map((t) => [t.orgId, t.current]), [['A', false], ['B', true]])
  assert.deepEqual(await core.switchTo('ann', 'B'), { orgId: 'B', changed: false })
  assert.deepEqual(await core.switchTo('ann', 'A'), { orgId: 'A', changed: true })
  ann = await users.findOne({ _id: 'ann' })
  assert.deepEqual([ann.orgId, ann.isOrgOwner], ['A', true])
  // a turned-off membership is no way in
  await users.updateOne({ _id: 'ann' }, { $set: { teams: [{ orgId: 'A', owner: true }, { orgId: 'B', disabled: true }] } })
  await assert.rejects(core.switchTo('ann', 'B'), { message: NOT_IN_TEAM })
  // a team whose single sign-on covers the person, in a session that is not that sign-on
  const sso = world({ switchRefusal: (user, orgId, context) => (orgId === 'B' && context.connectionId !== 'sso-session' ? policy.REQUIRE_SSO_MESSAGE : null) })
  await sso.core.invite({ orgId: 'B', user: await sso.users.findOne({ _id: 'ann' }), invitedBy: 'bea' })
  await sso.core.accept('ann', 'inv-1')
  await assert.rejects(sso.core.switchTo('ann', 'B', { connectionId: 'password-session' }), { message: policy.REQUIRE_SSO_MESSAGE })
  assert.equal((await sso.users.findOne({ _id: 'ann' })).orgId, 'A')
  assert.deepEqual(await sso.core.switchTo('ann', 'B', { connectionId: 'sso-session' }), { orgId: 'B', changed: true })
})

test('leaving: never the owner; your slates stay with the team; your other team stays; its tokens and roles end', async () => {
  const { core, users, apiTokens, permissions, log } = world()
  await core.invite({ orgId: 'B', user: await users.findOne({ _id: 'cal' }), invitedBy: 'bea' })
  await core.accept('cal', 'inv-1')
  await permissions.insertOne({ _id: 'p1', userId: 'cal', orgId: 'A', claimId: 'canViewUsers' })
  await permissions.insertOne({ _id: 'p2', userId: 'cal', orgId: 'B', claimId: 'canViewUsers' })
  await assert.rejects(core.leave('ann', 'A'), { message: OWNER_STAYS })
  await assert.rejects(core.leave('cal', 'Z'), { message: NOT_IN_TEAM })
  assert.deepEqual(await core.leave('cal', 'A'), { current: 'B' })
  const cal = await users.findOne({ _id: 'cal' })
  assert.deepEqual([cal.orgId, activeMemberships(cal).map((m) => m.orgId)], ['B', ['B']])
  assert.deepEqual(log.handed, [['A', 'cal', 'in'], ['A', 'cal', 'out']], 'before their membership ends, and once more after')
  assert.deepEqual([cal.leavingTeams, log.named], [[], [['A', 'cal'], ['A', 'cal']]], 'nothing left to finish; their names end before too')
  assert.deepEqual((await permissions.find({}).toArray()).map((p) => p._id), ['p2'])
  assert.deepEqual(log.asked, [], 'no admin of it')
  assert.equal((await apiTokens.findOne({ _id: 't-cal-a' })).revokedAt, NOW)
  assert.deepEqual(log.audit.at(-1), { action: 'member.left', orgId: 'A', actor: { kind: 'person', userId: 'cal' }, target: { type: 'person', id: 'cal', name: 'cal@a.invalid' }, details: { count: 3 } })
  assert.equal(log.seats.at(-1), 'A')
  await assert.rejects(world({ multi: false }).core.leave('cal', 'A'), { message: NOT_IN_TEAM }, 'one team only: nobody leaves')
})

test('an admin who leaves: what is open of the team is asked again, once they are out', async () => {
  const { core, users, permissions, log } = world()
  await core.invite({ orgId: 'B', user: await users.findOne({ _id: 'cal' }), invitedBy: 'bea' })
  await core.accept('cal', 'inv-1')
  await permissions.insertOne({ _id: 'p1', userId: 'cal', orgId: 'A', claimId: CONSTANTS.claims.admin._id })
  await core.leave('cal', 'A')
  assert.deepEqual(log.asked, [['A', 'A'], ['A', 'B']], 'when the role ends, and once they are out')
  assert.deepEqual(await permissions.find({}).toArray(), [])
})

test('accepting an invitation holds the same team cap as making a team: never past MAX_TEAMS', async () => {
  const { core, users, organizations } = world()
  const many = Array.from({ length: MAX_TEAMS }, (_, i) => ({ orgId: `T${i}`, owner: i === 0 }))
  for (const { orgId } of many) organizations.rows.set(orgId, { _id: orgId, name: orgId })
  await users.updateOne({ _id: 'cal' }, { $set: { orgId: 'T0', isOrgOwner: true, teams: many } })
  await core.invite({ orgId: 'B', user: await users.findOne({ _id: 'cal' }), invitedBy: 'bea' })
  await assert.rejects(core.accept('cal', 'inv-1'), { message: TEAM_LIMIT_MESSAGE })
  assert.equal(isMemberOf(await users.findOne({ _id: 'cal' }), 'B'), false, 'never joined past the cap')
  // one fewer team: the same invitation (still open) is accepted
  await users.updateOne({ _id: 'cal' }, { $set: { teams: many.slice(0, MAX_TEAMS - 1) } })
  assert.deepEqual(await core.accept('cal', 'inv-1'), { orgId: 'B', current: false })
  // the cap is the one organizations.create uses (and single sign-on joins through accept)
  assert.match(read('server/methods/organizations.js'), /activeMemberships\(person\)\.length >= MAX_TEAMS\) throw new Meteor\.Error\('team-limit', TEAM_LIMIT_MESSAGE\)/)
})

test('a person who leaves a team, is removed from it, or is turned off in it while they stay in other teams keeps none of its drives', () => {
  // a drive's owner reads every slate in it whatever their team (projects/project-role.mjs), so each
  // way out of one team (the account staying) hands the team's drives over or deletes them
  const store = read('server/teams/store.js')
  const handOver = store.slice(store.indexOf('async function handOverSlates'), store.indexOf('let switchRefusal'))
  assert.match(handOver, /handOverWork\(\{ orgId, from: fromUserId, to: owner\._id \}\)/, 'leaving: to the team owner')
  assert.match(read('server/teams/hand-over-work.mjs'), /personLeftTeam\(from, orgId, \{ handOverTo: to, /, 'the projects with the slates')
  // but never a student's in a classes team: a student who leaves their teacher's team keeps their work, as trash/core.mjs
  // handOver does. Staff who leave it (a teacher, an LMS administrator) hand theirs to the owner, as in any team.
  assert.match(handOver, /const student = isStudentAccount\(await Meteor\.users\.rawCollection\(\)\.findOne\(\{ _id: fromUserId \}/)
  assert.match(handOver, /const keeps = student && await isClassesTeam\(/)
  assert.match(handOver, /const owner = keeps \? null : await teamOwner\(orgId\)/)
  assert.match(handOver.slice(handOver.indexOf('if (!owner'), handOver.indexOf('handOverWork(')), /personLeftTeam\(fromUserId, orgId, \{ keepDrives: true \}\)\s*return 0/)
  assert.match(read('server/trash/meteor.js'), /classesTeam: \(orgId\) => isClassesTeam\(/, 'the trash asks the same rule')
  const remove = read('server/methods/team-member-slates.js')
  const kept = remove.slice(remove.indexOf('async function outOfTeam('), remove.indexOf('Meteor.methods({'))
  assert.match(kept, /handOverWork\(\{ orgId, from: memberId, to: to\.id, /, 'removal: to the team owner, with the slates')
  assert.match(read('server/teams/hand-over-work.mjs'), /keepOutside: true/, 'their slates from outside the team stay')
  assert.match(remove, /Meteor\.users\.removeAsync\(\{ \.\.\.goes, \$or: \[\{ orgId \}, \{ 'teams\.orgId': orgId \}\] \}\)/, 'a whole removal matches a member whose current team is not this one')
  const scim = read('server/scim/meteor.js')
  const off = scim.slice(scim.indexOf('async disableMembership(userId, orgId)'), scim.indexOf('removeRoles: (orgId, userId)'))
  assert.match(off, /if \(!owner \|\| await studentAccount\(userId\)\) await projectsCore\.personLeftTeam\(userId, orgId, owner \? \{ handOverTo: owner\._id \} : \{ keepDrives: true \}\)/, 'SCIM: a student\'s to the team owner')
  assert.match(scim.slice(scim.indexOf('async moveSlates(')), /handOverWork\(\{ orgId, from, to, /, 'SCIM: anyone else\'s with their slates')
  const orgs = read('server/methods/organizations.js')
  const only = orgs.slice(orgs.indexOf('async function deleteTeamOnly'), orgs.indexOf('async function admitSlateGuest'))
  assert.match(only, /projectsCore\.personLeftTeam\(user\._id, orgId\)/, 'a deleted team takes its drives with it')
})

test('single sign-on into a second team joins through the invitation before the account is linked', () => {
  const sso = read('server/sso/index.js')
  const team = sso.slice(sso.indexOf('async function teamAccountFor('))
  const link = team.slice(team.indexOf("if (decision.action === 'link') {"), team.indexOf('const set = { \'services.sso\': ssoService(identity, refreshToken) }'))
  const join = link.indexOf('if (decision.join && decision.second) await joinTeam(byEmail._id, connection.orgId, { second: true, vouched: identity.email })')
  assert.ok(join > -1 && join < link.indexOf('linkModifier('), 'an invitation that ended refuses before the password and tokens end')
  assert.ok(link.indexOf('if (decision.join && !decision.second) await joinTeam(byEmail._id, connection.orgId)') > link.indexOf('linkModifier('))
})

// ---- the migration ----

test('team-memberships-001 lists each account\'s one team, pins every token to its team, keeps the current team, and is idempotent', async () => {
  const users = memoryCollection('users')
  const apiTokens = memoryCollection('apiTokens')
  const created = new Date(NOW - 86400000)
  for (const doc of [
    { _id: 'owner', orgId: 'A', isOrgOwner: true, createdAt: created },
    { _id: 'member', orgId: 'A' },
    { _id: 'listed', orgId: 'B', teams: [{ orgId: 'B', owner: false, via: 'invite' }] },
    { _id: 'drifted', orgId: 'C', teams: [{ orgId: 'B' }] },
    { _id: 'alone' },
    { _id: 'blank', orgId: '' },
  ]) users.rows.set(doc._id, doc)
  for (const doc of [
    { _id: 't1', userId: 'owner' }, { _id: 't2', userId: 'member', kind: 'oauth' }, { _id: 't3', userId: 'alone' },
    { _id: 't4', userId: 'owner', orgId: 'kept' }, { _id: 't5', userId: 'gone' },
  ]) apiTokens.rows.set(doc._id, doc)
  const log = { info: () => {}, warn: () => {} }
  const first = await addTeamMemberships({ users, apiTokens, log, now: NOW })
  assert.deepEqual(first, { accounts: 3, tokens: 4, unlisted: 0 })
  const get = async (id) => users.findOne({ _id: id })
  assert.deepEqual((await get('owner')).teams, [{ orgId: 'A', owner: true, joinedAt: created, via: 'migrated' }])
  assert.deepEqual((await get('member')).teams.map((m) => [m.orgId, m.owner, m.via]), [['A', false, 'migrated']])
  assert.deepEqual((await get('listed')).teams, [{ orgId: 'B', owner: false, via: 'invite' }], 'a list already there stays')
  assert.deepEqual((await get('drifted')).teams.map((m) => m.orgId), ['B', 'C'])
  assert.equal((await get('alone')).teams, undefined)
  assert.equal((await get('blank')).teams, undefined)
  for (const id of ['owner', 'member', 'listed', 'drifted']) assert.equal((await get(id)).orgId, users.rows.get(id).orgId, 'the current team does not move')
  assert.equal((await get('owner')).isOrgOwner, true)
  const tokens = Object.fromEntries((await apiTokens.find({}).toArray()).map((t) => [t._id, t.orgId]))
  assert.deepEqual(tokens, { t1: 'A', t2: 'A', t3: null, t4: 'kept', t5: null })
  assert.deepEqual(await addTeamMemberships({ users, apiTokens, log, now: NOW }), { accounts: 0, tokens: 0, unlisted: 0 })
})

// ---- invitations from the team page ----

function invitationIo({ multi }) {
  const accounts = [
    { _id: 'elsewhere', orgId: 'X', emails: [{ address: 'elsewhere@x.invalid', verified: true }], services: { password: { bcrypt: 'b' } } },
    { _id: 'already', orgId: 'X', teams: [{ orgId: 'X' }, { orgId: 'crew' }], emails: [{ address: 'already@x.invalid', verified: true }] },
    { _id: 'teamless', emails: [{ address: 'teamless@x.invalid', verified: true }] },
  ]
  const invited = [], created = []
  return {
    invited, created,
    io: {
      byTeamId: async () => null,
      byEmail: async (email) => accounts.find((a) => a.emails[0].address === email),
      create: async (orgId, { email }) => { created.push(email); return 'new-' + created.length },
      send: async () => {},
      markSent: async () => {},
      mailAvailable: () => true,
      error: (code, message) => Object.assign(new Error(message), { code }),
      ...(multi && { inviteExisting: async (orgId, user) => { invited.push([orgId, user._id]); return true } }),
    },
  }
}
const invite = (email) => ({ email, firstName: 'A', lastName: 'B' })

test('inviting an address that has an account: an invitation it accepts where people may be in several teams; refused as before otherwise', async () => {
  const on = invitationIo({ multi: true })
  const sent = await deliverTeamInvitations({ org: { _id: 'crew' }, invites: [invite('elsewhere@x.invalid'), invite('already@x.invalid'), invite('teamless@x.invalid'), invite('new@x.invalid')], io: on.io })
  assert.equal(sent.sent, 3)
  assert.deepEqual(on.invited, [['crew', 'elsewhere'], ['crew', 'teamless']], 'someone already in the team is skipped')
  assert.deepEqual(on.created, ['new@x.invalid'], 'only a new address gets a new account')
  const off = invitationIo({ multi: false })
  await assert.rejects(deliverTeamInvitations({ org: { _id: 'crew' }, invites: [invite('elsewhere@x.invalid')], io: off.io }), { code: 'invalid-invitation' })
  assert.deepEqual(off.created, [])
})

test('an invitation to an existing account waits in the app, so it needs no email; a new address still does', async () => {
  const on = invitationIo({ multi: true })
  on.io.mailAvailable = () => false
  assert.equal((await deliverTeamInvitations({ org: { _id: 'crew' }, invites: [invite('elsewhere@x.invalid')], io: on.io })).sent, 1)
  await assert.rejects(deliverTeamInvitations({ org: { _id: 'crew' }, invites: [invite('new@x.invalid')], io: on.io }), { code: 'mail-disabled' })
  assert.deepEqual(on.created, [])
})

// ---- single sign-on and SCIM ----

test('single sign-on: an account in another team is refused unless this team invited it; then it joins as a second team', () => {
  const connection = { _id: 'c1', orgId: 'team1', enabled: true, policy: { joinRule: 'invited-only' } }
  const identity = accounts.teamIdentity({ sub: 's1' }, connection, 'ada@acme.com')
  const byEmail = { _id: 'u1', orgId: 'team2', teams: [{ orgId: 'team2' }], emails: [{ address: 'ada@acme.com', verified: true }] }
  const decision = accounts.decideTeamAccount(identity, { connection, byEmail })
  assert.deepEqual(decision, { action: 'refuse', reason: accounts.OTHER_TEAM })
  assert.deepEqual(accounts.admitInvited(decision, { invited: false, byEmail }), decision)
  assert.deepEqual(accounts.admitInvited(decision, { invited: true, byEmail }), { action: 'link', userId: 'u1', join: true, second: true })
  const bySubject = { ...byEmail, services: { sso: { issuer: identity.issuer, subject: identity.subject } } }
  const linked = accounts.decideTeamAccount(identity, { connection, bySubject })
  assert.deepEqual(accounts.admitInvited(linked, { invited: true, bySubject }), { action: 'login', userId: 'u1', join: true, second: true })
  // other refusals stand, invitation or not
  const disabled = accounts.decideTeamAccount(identity, { connection, byEmail: { ...byEmail, isDisabled: true } })
  assert.deepEqual(accounts.admitInvited(disabled, { invited: true, byEmail }), disabled)
  // a member of the team whose current team is another: logs in, joins nothing
  const member = { ...byEmail, teams: [{ orgId: 'team2' }, { orgId: 'team1' }] }
  assert.deepEqual(accounts.decideTeamAccount(identity, { connection, byEmail: member }), { action: 'link', userId: 'u1', join: false })
})

test('"Require single sign-on" and break-glass follow membership, whichever team is current', () => {
  const connection = { _id: 'c1', orgId: 'team1', enabled: true, policy: { requireSso: true, breakGlass: [] } }
  const user = { _id: 'm', orgId: 'team2', teams: [{ orgId: 'team2' }, { orgId: 'team1' }], emails: [{ address: 'bo@acme.com' }] }
  assert.equal(policy.requireSsoCovers(user, connection, { domains: ['acme.com'] }), true, 'covered while current in another team')
  assert.equal(policy.requireSsoCovers({ ...user, teams: [{ orgId: 'team2' }] }, connection, { domains: ['acme.com'] }), false)
  const owner = { _id: 'o', orgId: 'team2', isOrgOwner: false, teams: [{ orgId: 'team1', owner: true }, { orgId: 'team2' }] }
  assert.equal(accounts.isBreakGlass(owner, connection), true, 'the owner of team1, current in team2')
  assert.equal(accounts.isBreakGlass({ _id: 'o', orgId: 'team1', isOrgOwner: true, teams: [{ orgId: 'team1', owner: false }] }, connection), false, 'the list says who owns')
})

test('SCIM: turning off a person who is in other teams too ends only this team\'s membership, never the account', async () => {
  const user = asMemberOf({ _id: 'u', orgId: 'A', teams: [{ orgId: 'A' }, { orgId: 'B' }] }, 'B')
  const plan = deprovisionPlan(user, { orgId: 'B', recipientId: 'owner-b' })
  assert.deepEqual(plan.map((s) => s.step), ['moveSlates', 'removeRoles', 'disableMembership', 'removeRoles', 'moveSlates', 'membersChanged'])
  assert.ok(!plan.some((s) => ['signOut', 'disable'].includes(s.step)), 'their sessions and account stay')
  const calls = []
  const store = new Proxy({}, { get: (_, name) => async (...args) => { calls.push([name, ...args]); return name === 'moveSlates' ? 3 : undefined } })
  assert.deepEqual(await runDeprovision(plan, store), { moved: 6 })
  assert.deepEqual(calls.slice(0, 3), [['moveSlates', 'B', 'u', 'owner-b', { accountOff: false }], ['removeRoles', 'B', 'u'], ['disableMembership', 'u', 'B']], 'their work and their roles first, then the membership')
  // in one team only: as before
  const single = deprovisionPlan({ _id: 'u', orgId: 'B', teams: [{ orgId: 'B' }] }, { orgId: 'B', recipientId: 'owner-b' })
  assert.deepEqual(single.map((s) => s.step), ['signOut', 'disable', 'removeRoles', 'moveSlates', 'membersChanged'])
  // a membership already off: the same steps again (a run that stopped part way is finished), no seat changes
  const off = asMemberOf({ _id: 'u', orgId: 'A', teams: [{ orgId: 'A' }, { orgId: 'B', disabled: true }] }, 'B')
  assert.deepEqual(deprovisionPlan(off, { orgId: 'B', recipientId: 'owner-b' }).map((s) => s.step), ['moveSlates', 'removeRoles', 'disableMembership', 'removeRoles', 'moveSlates'])
})

// ---- tokens ----

function tokenWorld() {
  const docs = { users: new Map(), tokens: new Map() }
  const coll = (map) => ({
    async findOneAsync(selector) {
      return [...map.values()].find((doc) => Object.entries(selector).every(([k, v]) => doc[k] === v)) || null
    },
    async insertAsync(doc) { const _id = 'tok' + map.size; map.set(_id, { ...doc, _id }); return _id },
    async updateAsync() { return 1 },
  })
  docs.users.set('u', { _id: 'u', orgId: 'A', teams: [{ orgId: 'A' }, { orgId: 'B' }] })
  const service = createApiTokenService({ apiTokens: coll(docs.tokens), users: coll(docs.users), slates: coll(new Map()), slateAccess: coll(new Map()) })
  const request = (token) => ({ headers: { authorization: `Bearer ${token}` } })
  return { docs, service, request }
}

test('an API token made in team A keeps acting for A only: after a switch it waits, after leaving A it never acts', async () => {
  const { docs, service, request } = tokenWorld()
  const made = await service.createApiToken({ userId: 'u', name: 'Agent', scopes: ['slates:read'] })
  assert.equal(docs.tokens.get(made.id).orgId, 'A', 'made in A')
  assert.equal(docs.tokens.get(made.id).tokenHash, hashApiToken(made.token))
  assert.equal((await service.authenticateApiRequest(request(made.token))).token.orgId, 'A')
  docs.users.set('u', { ...docs.users.get('u'), orgId: 'B' })
  assert.equal(await service.authenticateApiRequest(request(made.token)), null, 'current team B: the token made in A waits')
  docs.users.set('u', { ...docs.users.get('u'), orgId: 'A' })
  assert.ok(await service.authenticateApiRequest(request(made.token)), 'back in A')
  docs.users.set('u', { _id: 'u', orgId: 'B', teams: [{ orgId: 'B' }] })
  assert.equal(await service.authenticateApiRequest(request(made.token)), null, 'left A')
  // a token made in no team acts wherever the person is, as before
  docs.users.set('v', { _id: 'v' })
  const alone = await service.createApiToken({ userId: 'v', name: 'Mine', scopes: ['slates:read'] })
  assert.equal(docs.tokens.get(alone.id).orgId, null)
  docs.users.set('v', { _id: 'v', orgId: 'A' })
  assert.ok(await service.authenticateApiRequest(request(alone.token)))
})

// ---- the page ----

test('the switcher shows a team list only with two teams, invitations always, and nothing where people are in one team', () => {
  const mine = { multi: true, current: 'A', teams: [{ orgId: 'A', name: 'Alpha', owner: true, current: true }], invitations: [] }
  assert.deepEqual(teamsMenuModel(mine, { multi: false }), { show: false, teams: [], invitations: [], currentName: null, canCreate: false })
  assert.deepEqual(teamsMenuModel(null, { multi: true }).show, false)
  const one = teamsMenuModel(mine, { multi: true })
  assert.deepEqual([one.show, one.teams.length, one.currentName, one.canCreate], [true, 0, 'Alpha', true])
  const two = teamsMenuModel({ ...mine, teams: [...mine.teams, { orgId: 'B', name: 'Beta', current: false }] }, { multi: true })
  assert.deepEqual(two.teams.map((t) => t.orgId), ['A', 'B'])
  const invited = teamsMenuModel({ ...mine, teams: [], invitations: [{ _id: 'i1', orgId: 'B', teamName: 'Beta', invitedBy: 'Bea' }] }, { multi: true })
  assert.deepEqual([invited.show, invited.canCreate, invited.invitations[0].line], [true, false, 'Bea invited you. Your other teams stay as they are.'])
})

test('the card of an invitation: Join, or what comes first', () => {
  const row = { _id: 'i1', orgId: 'B', teamName: 'Beta', invitedBy: 'Bea', confirm: 'cal@a.invalid' }
  for (const multi of [true, false]) {
    const card = (address, one = row) => teamsMenuModel({ multi, current: null, teams: [], invitations: [one] }, { multi, address }).invitations[0]
    assert.deepEqual([card('Cal@A.invalid').confirmHere, card('Cal@A.invalid').waits], [true, 'Confirm cal@a.invalid to join.'])
    assert.deepEqual([card('cal@new.invalid').confirmHere, card('cal@new.invalid').waits],
      [false, 'This invitation is for cal@a.invalid, which your account has not confirmed. Ask for one to the address you use here.'])
    assert.equal(card('cal@a.invalid', { ...row, confirm: undefined }).waits, undefined)
  }
  const page = read('imports/ui/components/teams/TeamSwitcher.jsx')
  assert.match(page, /\{!invitation\.waits && <Button [^\n]*data-team-accept=/, 'no Join while it waits')
  assert.match(page, /\{invitation\.confirmHere && <VerifyEmailPanel lead=\{invitation\.waits\} back=\{INVITATIONS_PATH\}/)
  assert.match(page, /\[when, refresh, orgId, confirmed\]/, 'read again once the address is confirmed')
  assert.match(read('imports/ui/components/teams/VerifyEmailPanel.jsx'), /if \(back && result\?\.sent\) rememberLoginReturn\(globalThis\.localStorage, back, Date\.now\(\), result\.address \|\| address\)/)
})

test('one team per person: the menu shows an invitation to someone in no team, and nothing else', () => {
  const invitations = [{ _id: 'i1', orgId: 'B', teamName: 'Beta', invitedBy: 'Bea' }]
  const shown = teamsMenuModel({ multi: false, current: null, teams: [], invitations }, { multi: false })
  assert.deepEqual([shown.show, shown.canCreate, shown.teams, shown.invitations[0].line], [true, false, [], 'Bea invited you.'])
  assert.equal(teamsMenuModel({ multi: false, current: 'A', teams: [], invitations }, { multi: false }).show, false)
  assert.equal(teamsMenuModel({ multi: false, current: null, teams: [], invitations: [] }, { multi: false }).show, false)
  assert.match(read('imports/ui/components/AccountMenu.jsx'), /\{!guest && mayHaveInvitation\(\) && <TeamsMenuSection /)
  assert.match(read('imports/ui/pages/Team.jsx'), /\{!blocked && <TeamInvitations \/>\}/)
})

test('after a switch the page reloads where it was, except a slate (it may be the other team\'s)', () => {
  assert.equal(afterSwitchPath('/team/settings', ''), '/team/settings')
  assert.equal(afterSwitchPath('/team/slates', '?q=x'), '/team/slates?q=x')
  assert.equal(afterSwitchPath('/team', '?new=1'), '/team')
  assert.equal(afterSwitchPath('/canvas/abc123', '?present=1'), '/')
  assert.equal(afterSwitchPath('/projects/p1/f1', ''), '/')
  assert.equal(afterSwitchPath('javascript:alert(1)', ''), '/')
})

test('the team page lists each member with this team\'s owner and turned-off flags, never another team\'s', () => {
  const users = [{ _id: 'a', emails: [{ address: 'a@x.invalid' }], orgId: 'OTHER', isOrgOwner: true }, { _id: 'b', profile: { firstName: 'B' } }]
  const rows = [{ _id: 'a', orgId: 'T', isOrgOwner: false, isDisabled: false }, { _id: 'b', orgId: 'T', isOrgOwner: true, isDisabled: true }, { _id: 'c', orgId: 'T' }, { _id: 'b', orgId: 'X' }]
  assert.deepEqual(teamMembersOf(users, rows, 'T'), [
    { _id: 'a', emails: [{ address: 'a@x.invalid' }], orgId: 'T', isOrgOwner: false, isDisabled: false },
    { _id: 'b', profile: { firstName: 'B' }, orgId: 'T', isOrgOwner: true, isDisabled: true },
  ])
})

test('the page reloads when the same person\'s current team changes, never for a first team, a sign-out or another person', () => {
  assert.equal(teamChanged({ userId: 'u', orgId: 'A' }, { userId: 'u', orgId: 'B' }), true)
  assert.equal(teamChanged({ userId: 'u', orgId: 'A' }, { userId: 'u', orgId: null }), true, 'left or lost the team')
  assert.equal(teamChanged({ userId: 'u', orgId: 'A' }, { userId: 'u', orgId: 'A' }), false)
  assert.equal(teamChanged({ userId: 'u', orgId: null }, { userId: 'u', orgId: 'A' }), false, 'a first team')
  assert.equal(teamChanged({ userId: 'u', orgId: undefined }, { userId: 'u', orgId: 'A' }), false, 'the team field arriving')
  assert.equal(teamChanged({ userId: 'u', orgId: 'A' }, { userId: null, orgId: null }), false, 'signing out')
  assert.equal(teamChanged({ userId: 'u', orgId: 'A' }, { userId: 'v', orgId: 'B' }), false, 'another person')
})

test('deleting a team: the account stays, with the other teams if any, and the dialog says so and where the account goes', () => {
  const plan = deleteTeamState({ implications: { otherUsers: 0, otherSlates: 0, mySlates: 2, otherTeams: 1, ends: { balance: true, pro: true } }, owner: true, teamName: 'Alpha' })
  assert.equal(plan.state, 'ready')
  assert.deepEqual(plan.removed, ['The team Alpha.', 'Your 2 slates in it, private ones too, with the presentations made from them.'])
  assert.equal(plan.kept, 'Your account and your 1 other team stay as they are.')
  assert.equal(plan.account, 'To delete your account too, leave or delete your other team first, then choose Delete account in Profile.')
  assert.ok(!plan.first.some((line) => /Pro/.test(line)), 'Slatebox Pro is the person\'s, not the team\'s: it stays')
  const alone = deleteTeamState({ implications: { otherUsers: 0, otherSlates: 0, mySlates: 0, ends: {} }, owner: true, teamName: 'Alpha' })
  assert.ok(!alone.removed.some((line) => /account/.test(line)))
  assert.equal(alone.kept, 'Your account stays, and you are in no team afterwards.')
})

// ---- the wiring: every team-scoped read of a team's people follows membership ----

test('what a team sees of its people follows membership: seats, member lists, removal, invitations, SSO, SCIM, export', () => {
  const business = read('server/methods/business.js')
  assert.match(business, /find\(memberSelector\(orgId\), \{ projection: MEMBER_FIELDS \}\)/, 'Business seats count members, not current teams')
  assert.match(read('server/metering/meteor.js'), /find\(memberSelector\(orgId\), \{ projection: MEMBER_FIELDS \}\)/, 'the Business pool too')
  const pubs = read('server/publications.js')
  const orgUsers = pubs.slice(pubs.indexOf('CONSTANTS.publications.orgUsers,'), pubs.indexOf('Meteor.publish(TEAM_PEOPLE'))
  assert.match(orgUsers, /\{ \$and: \[inTeam\(user\.orgId\), \{ _id: \{ \$ne: user\._id \} \}\] \}/)
  assert.doesNotMatch(orgUsers, /\b(orgId|isOrgOwner|teams): 1/, 'never which team is a teammate\'s current one, nor their other teams')
  const people = pubs.slice(pubs.indexOf('Meteor.publish(TEAM_PEOPLE'), pubs.indexOf('CONSTANTS.publications.orgUsersForGuest'))
  assert.match(pubs, /const seesTeamPeople = \(userId, orgId\) => AuthManager\.userHasClaim\(userId, \[CONSTANTS\.claims\.canViewUsers\._id\], undefined, \{ inTeam: orgId \}\)/)
  assert.match(orgUsers, /if \(user\?\.orgId && await seesTeamPeople\(user\._id, user\.orgId\)\) \{/, 'orgUsers: only for whoever sees the team')
  const refused = people.indexOf('if (!(await seesTeamPeople(user._id, user.orgId))) {\n    await keepTeamPeople(this, user.orgId, false)\n    return this.ready()\n  }')
  assert.ok(refused > 0 && refused < people.indexOf('Meteor.users.find('), 'teamPeople: only for whoever sees the team')
  assert.match(people, /const row = \(doc\) => memberRow\(doc, orgId\)\n/, 'each member as this team sees them')
  const rows = read('server/teams/invited-rows.mjs')
  assert.match(rows, /export function memberRow\(user, orgId\) \{\n  const member = asMemberOf\(user, orgId\)\n  return \{ orgId, isOrgOwner: member\?\.isOrgOwner === true, isDisabled: /, 'the row holds this team only')
  const remove = read('server/methods/team-member-slates.js')
  assert.match(remove, /teamPerson\(memberId, self\.orgId\)/)
  assert.match(remove, /const why = await goesBecause\(removed, orgId\)[\s\S]*?const keepsAccount = !why \|\| /)
  assert.ok(/if \(keepsAccount\) \{\n\s+await outOfTeam\([^\n]+\n\s+return ids\.length\n/.test(remove) && remove.indexOf('if (keepsAccount) {') < remove.indexOf('await removePersonalData(memberId)'), 'a removed member keeps their account (a school-made student account excepted)')
  const users = read('server/methods/users.js')
  assert.match(users, /if \(!user \|\| user\.orgId \|\| activeMemberships\(user\)\.length\) return false/, 'users.delete: never while in any team')
  assert.match(users, /teamPerson\(u\.userId, user\.orgId\)/, 'roles: the member as this team sees them')
  assert.match(users, /inviteExisting: async/)
  const orgs = read('server/methods/organizations.js')
  assert.match(orgs, /if \(user\.orgId && !multiTeam\(\)\) return user\.orgId/, 'one team only: organizations.create keeps today\'s rule')
  assert.match(orgs, /return whileDeleting\(Organizations\.rawCollection\(\), user\.orgId, taken, async \(\) => \(\n[^\n]*\n\s+stillInIt\(await cancellationImplications\(user\)\) \|\| deleteTeamOnly\(user, /, 'who is in the team is asked again in its turn, then the team alone goes')
  assert.match(read('server/sso/index.js'), /teamMembers: async \(orgId\) => \(await Meteor\.users\.find\(memberSelector\(orgId\)/)
  assert.match(read('server/sso/index.js'), /admitInvited\(first, \{ invited, bySubject, byEmail \}\)/)
  const scim = read('server/scim/meteor.js')
  assert.match(scim, /userById: async \(orgId, id\) => seenBy\(orgId\)/)
  assert.match(scim, /async disableMembership\(userId, orgId\)/)
  assert.match(read('server/team-export/export-core.mjs'), /withMembers\(orgId, \{ isAnonymous: \{ \$ne: true \} \}\)/)
  assert.match(read('server/api-token-core.mjs'), /if \(tokenTeamRefusal\(token, account\)\) return waiting && isMemberOf\(account, token\.orgId\) \? \{ token, account, waits: true \} : null/)
  for (const file of ['server/oauth/core.mjs', 'server/oauth/device.mjs']) assert.match(read(file), /orgId: /, `${file} pins a new access token to the current team`)
  // the methods are the caller's own and rate limited
  const methods = read('server/teams/meteor.js')
  for (const name of ['mine', 'switch', 'accept', 'decline', 'leave']) assert.match(methods, new RegExp(`\\[names\\.${name}\\]: run\\(`))
  assert.match(methods, /teamsCore\.switchTo\(this\.userId, orgId, \{ connectionId: this\.connection\?\.id \}\)/)
  assert.match(read('server/main.js'), /import '\.\/teams\/meteor'/)
  // a page shows one team: it reloads when the current team changes
  const watch = read('imports/ui/InitSubscriptions.jsx')
  assert.match(watch, /const meReady = useTracker\(\(\) => Meteor\.subscribe\(CONSTANTS\.publications\.users\.me\)\.ready\(\), \[\]\)/)
  assert.match(watch, /teamWatch\(seen\.current, \{ userId, orgId, userLoaded: [^}]*meReady, loggingOut: Meteor\.loggingOut\(\) \}\)/)
  assert.match(watch, /\}, \[userId, orgId, meReady\]\)/, 'the watch looks again once users.me is ready')
  assert.doesNotMatch(watch, /teamChanged\(/, 'the page reads the team only through teamWatch')
})

// What InitSubscriptions saw on test.slatebox.com (2026-12-18, the comment-drawer spec's run 1 of 6 that failed at
// page.goto ERR_ABORTED): a new account made a first team while the sign-in page's users.me subscriptions were being
// swapped for the app's. organizations.create blocked the unsubscribes behind it, so the old subscriptions sent the
// team (orgId S), then their end cleared it ("changed ... cleared: [clientId, createdAt, isOrgOwner, orgId]") and
// the app's new subscription sent it again 9 ms later. The page reloaded in between, as if the team were lost.
const SWAP = [
  { orgId: undefined, meReady: false }, // signed in, the app's users.me sent, not ready yet
  { orgId: 'S', meReady: false }, // the team, from the sign-in page's subscriptions still on the server
  { orgId: undefined, meReady: false }, // their end clears the fields: no users.me live on the server
  { orgId: 'S', meReady: true }, // the app's subscription: the fields again, then ready
]
const replay = (steps) => {
  let seen = { userId: null, orgId: undefined }
  const reloads = []
  for (const [i, step] of steps.entries()) {
    const out = teamWatch(seen, { userId: 'u', userLoaded: true, loggingOut: false, holding: () => false, ...step })
    if (out.reload) reloads.push(i)
    else seen = out.seen
  }
  return { seen, reloads }
}

test('a first team arriving while users.me changes hands never reloads the page: no team counts only once users.me is ready', () => {
  assert.deepEqual(replay(SWAP), { seen: { userId: 'u', orgId: 'S' }, reloads: [] })
  // the old reading (the field whenever the account was loaded) reloaded on that blink
  assert.deepEqual(replay(SWAP.map((step) => ({ ...step, meReady: true }))).reloads, [2])
})

test("the team's data stays subscribed while users.me changes hands: the team page is drawn once, so a dialog just opened on it stays", () => {
  const subscribed = (steps) => {
    let held = null
    return steps.map((step) => { held = heldTeam(held, { userId: 'u', ...step }); return held?.orgId ?? null })
  }
  assert.deepEqual(subscribed(SWAP), [null, 'S', 'S', 'S'], 'the fields go for a moment, the team does not')
  // switched, lost, signed out, another person: followed at once
  assert.deepEqual(subscribed([{ orgId: 'A', meReady: true }, { orgId: 'B', meReady: false }]), ['A', 'B'])
  assert.deepEqual(subscribed([{ orgId: 'A', meReady: true }, { orgId: undefined, meReady: true }]), ['A', null])
  assert.equal(heldTeam({ userId: 'u', orgId: 'A' }, { userId: null }), null)
  assert.equal(heldTeam({ userId: 'u', orgId: 'A' }, { userId: 'v', orgId: undefined, meReady: false }), null)
  const watch = read('imports/ui/InitSubscriptions.jsx')
  assert.match(watch, /team\.current = heldTeam\(team\.current, \{ userId, orgId, meReady \}\)/)
  assert.match(watch, /if \(teamId\) \{[\s\S]*publications\.organizations[\s\S]*\}, \[teamId\]\)/)
})

test('users.me is asked for once where it is asked for: a tracker without [] subscribes again at every drawing', () => {
  for (const file of ['imports/ui/InitSubscriptions.jsx', 'imports/ui/pages/Team.jsx']) {
    const lines = read(file).split('\n').filter((line) => /useTracker\(.*subscribe\(/.test(line))
    assert.ok(lines.length, file)
    for (const line of lines) assert.match(line, /, \[[^\]]*\]\)$/, `${file}: ${line.trim()}`)
  }
})

test('with users.me ready, a team that changes or goes still reloads the page (unless a flow holds it); signing out does not', () => {
  const at = { userId: 'u', orgId: 'A' }
  const look = (now) => teamWatch(at, { userId: 'u', userLoaded: true, meReady: true, holding: () => false, ...now })
  assert.deepEqual(look({ orgId: 'B' }), { seen: at, reload: true }, 'switched team')
  assert.deepEqual(look({ orgId: null }), { seen: at, reload: true }, 'left or lost the team')
  assert.deepEqual(look({ orgId: 'A' }), { seen: at, reload: false })
  assert.deepEqual(look({ orgId: 'B', holding: () => true }), { seen: { userId: 'u', orgId: 'B' }, reload: false }, 'making another team holds the reload')
  assert.deepEqual(look({ orgId: null, loggingOut: true }), { seen: at, reload: false }, 'signing out')
  assert.deepEqual(look({ userId: null, orgId: null }), { seen: at, reload: false }, 'signed out')
  assert.deepEqual(look({ orgId: 'B', userLoaded: false }), { seen: at, reload: false }, 'the account not loaded yet')
  assert.deepEqual(look({ orgId: null, meReady: false }), { seen: at, reload: false }, 'users.me not ready: no team is not read')
})

test('a team changed or lost before users.me is ready still reloads the page: the old team never stays on screen', () => {
  // removed from A while this page waits for users.me, with another team to go to: at once, ready or not
  assert.deepEqual(replay([{ orgId: 'A', meReady: false }, { orgId: 'B', meReady: false }]).reloads, [1])
  // lost, with no other team: as soon as users.me is ready
  assert.deepEqual(replay([{ orgId: 'A', meReady: false }, { orgId: undefined, meReady: false }, { orgId: undefined, meReady: true }]).reloads, [2])
})

test('a classes team: made by the roster for a teacher, or marked when a school LMS was connected, and kept so', async () => {
  const { CLASSES_TEAM, MARK_CLASSES_TEAM, isClassesTeam, isClassesTeamDoc } = await import('../web/app/server/teams/classes-team.mjs')
  const orgs = [{ _id: 'roster', classroom: { teacherId: 't' } }, { _id: 'lms', classroom: { classes: true } }, { _id: 'plain' }, { _id: 'connected' }]
  const organizations = { findOne: async (q) => orgs.find((o) => o._id === q._id && isClassesTeamDoc(o)) || null }
  const ltiPlatforms = { findOne: async (q) => (q.orgId === 'connected' ? { _id: 'p' } : null) }
  const out = {}
  for (const { _id } of orgs) out[_id] = await isClassesTeam({ organizations, ltiPlatforms }, _id)
  assert.deepEqual(out, { roster: true, lms: true, plain: false, connected: true })
  assert.equal(await isClassesTeam({ organizations }, 'connected'), false, 'without the LMS rows, only the mark counts')
  assert.deepEqual(MARK_CLASSES_TEAM, { $set: { 'classroom.classes': true } })
  assert.deepEqual(CLASSES_TEAM.$or.map((one) => Object.keys(one)[0]), ['classroom.teacherId', 'classroom.classes'])
  // (that it is marked when it is connected: class-apps-people.test.mjs) the mark is never removed with the connection
  const lti = read('server/lti/meteor.js')
  assert.doesNotMatch(lti.slice(lti.indexOf('remove: async (id)'), lti.indexOf('keys: {')), /classroom/)
  assert.match(lti, /distinct\('orgId'\)[\s\S]{0,200}MARK_CLASSES_TEAM/, 'teams connected before the mark get it at start-up')
})
