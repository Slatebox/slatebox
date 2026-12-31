// Removing someone from a team never deletes their Slatebox account (1224): an account belongs to its person, also one
// they had long before the invitation. Without another team they end as someone who never had one; the slates they own in
// this team go to its owner. Two exceptions: a school-made student account, and one the team made that nobody ever used and that
// owns nothing (its whole rule: unused-account.test.mjs). The real server methods
// (organizations.removalPreview, organizations.removeMember) run over the database the stubs give (in memory, or a real
// MongoDB for the throwaway-database run), and every collection is counted before and after.
// Run: node --import ./scripts/one-engine.mjs --test scripts/remove-member-keeps.test.mjs
import assert from 'node:assert/strict'
import test, { beforeEach } from 'node:test'
import { meteor } from './meteor-stubs.mjs'

const calls = []
const record = (name) => async (...args) => { calls.push([name, args[0]]) }
// what removal reaches outside the team's own rows (each has tests of its own): recorded, so what ran is known
meteor.mock('server/methods/business', { membersChanged: (orgId) => { calls.push(['membersChanged', orgId]) } })
meteor.mock('server/profile/meteor', { removePersonalData: record('removePersonalData') })
meteor.mock('server/audit/recorder', { audit: { record: async () => {} }, auditContext: () => null })
meteor.mock('server/audit/meteor', { personLabel: () => 'Person' })
meteor.mock('server/integrations/meteor', { removeIntegrationsOfAccount: record('removeIntegrationsOfAccount') })
meteor.mock('server/methods/account-rows', { removeAccountRows: record('removeAccountRows') })
meteor.mock('server/growth/meteor', { forgetGrowthOf: record('forgetGrowthOf') })
meteor.mock('server/upload-removal', { releaseUploadsOfSlates: async () => {}, queuePreviews: async () => {}, releaseUploadsOfGone: async () => {}, removePreviewNow: async () => {}, removeUploadsOfAccount: async (user) => { calls.push(['removeUploadsOfAccount', user?._id]) } })
meteor.mock('server/agents/suggestions-removal', { removeSuggestionsOfSlates: async () => {}, removeSuggestionsOfSlateIds: async () => {} })
meteor.mock('server/projects/meteor', { projectsCore: { personLeftTeam: record('personLeftTeam'), personGone: record('personGone'), teamAskedAgain: async () => {}, adminAskedAgain: async () => {} } })
meteor.mock('server/trash/meteor', { purgeTrashOf: record('purgeTrashOf'), handOverTrash: async (orgId, memberId) => { calls.push(['handOverTrash', memberId]) } })
await import('../web/app/server/methods/team-member-slates.js')
// learn/meteor.js says how in the app (learn-certificate-erase.test.mjs); nobody here has a certificate
;(await import('../web/app/server/learn/student-certificates.mjs')).setCertificateEraser(async () => {})
const { loginRefusal } = await import('../web/app/server/sso/policy.mjs')
const { disabledLoginRefusal } = await import('../web/app/server/scim/deprovision.mjs')
const { countServerSeats } = await import('../web/app/server/selfhost-options/upgrade.mjs')
const { teamsCore } = await import('../web/app/server/teams/store.js')
const { resolveSlateRole } = await import('../web/app/server/methods/slate-role.mjs')

const { db } = meteor
const as = (userId) => (name, ...args) => meteor.call(name, { userId }, ...args)
const team = (orgId, more = {}) => ({ orgId, owner: false, via: 'invite', ...more })
const person = (_id, orgId, teams, more = {}) => ({ _id, orgId, isOrgOwner: false, ...(teams && { teams }), profile: { firstName: _id, lastName: 'Lee' }, emails: [{ address: `${_id}@example.com`, verified: true }], services: { password: { bcrypt: 'a hash' } }, createdAt: new Date('2025-01-01'), ...more })

const made = (madeBy) => ({ madeBy, orgId: 'A', at: new Date() })
// Every kind of member, and whether their account stays now.
const KINDS = {
  only: person('only', 'A', [team('A')]), // one team: the account they had before the invitation stays
  legacy: person('legacy', 'A'), // from before accounts listed their teams
  several: person('several', 'A', [team('A'), team('B')]),
  elsewhere: person('elsewhere', 'B', [team('A'), team('B')]), // their current team is the other one
  offHere: person('offHere', null, [team('A', { disabled: true })]), // this team turned them off
  offThere: person('offThere', 'A', [team('A'), team('B', { disabled: true })]), // the other team turned them off
  student: person('student', 'A', [team('A')], { classroom: { student: true } }), // a school-made student account
  // the same as the three marked ones below, from before accounts carried the mark: nobody can be certain, so they stay
  invitedBefore: person('invitedBefore', 'A', null, { emails: [{ address: 'ib@example.com', verified: false }], services: { password: { enroll: { token: 'x' } } } }),
  directoryBefore: person('directoryBefore', 'A', null, { emails: [{ address: 'db@example.com', verified: true }], services: {}, scim: { orgId: 'A', externalId: 'e0' } }),
  // invited by this team, never accepted: the account the invitation made, nobody ever got into it
  invited: person('invited', 'A', null, { emails: [{ address: 'invited@example.com', verified: false }], services: { password: { enroll: { token: 'x' } } }, teamEnrollmentSentAt: new Date(), neverUsed: made('invitation') }),
  notYet: person('notYet', 'A', null, { emails: [], services: {}, neverUsed: made('invitation') }), // added to the team with no address yet ('not invited yet')
  // made by the company's directory (SCIM), never signed in: its address comes marked confirmed (scim/meteor.js createUser)
  directoryNever: person('directoryNever', 'A', null, { emails: [{ address: 'dn@example.com', verified: true }], services: {}, scim: { orgId: 'A', externalId: 'e1' }, neverUsed: made('directory') }),
  // made by the directory, signed in with the team's SSO, then turned off by it (SCIM, no other team: the whole account)
  directoryOff: person('directoryOff', 'A', null, { emails: [{ address: 'do@example.com', verified: false }], services: { sso: { issuer: 'sso:conn-1', subject: 'sub-1' } }, isDisabled: true, disabledBy: 'scim', disabledAt: new Date(), scim: { orgId: 'A', externalId: 'e2' } }),
}
const NEVER_ACCEPTED = ['invited', 'notYet', 'directoryNever']
const KEPT = ['only', 'legacy', 'several', 'elsewhere', 'offHere', 'offThere', 'directoryOff', 'invitedBefore', 'directoryBefore']
const COLLECTIONS = ['users', 'slates', 'slateApiTokens', 'slateSnapshots', 'permissions', 'rosterIdentities', 'ssoConnections', 'projects', 'projectAccess', 'organizations']
const counts = async () => Object.fromEntries(await Promise.all(COLLECTIONS.map(async (name) => [name, (await db[name].find({}).toArray()).length])))
const said = (a, b) => COLLECTIONS.map((name) => `${name} ${a[name]}${a[name] === b[name] ? '' : `→${b[name]}`}`).join(', ')

const cloud = () => { meteor.Meteor.settings.public.edition = 'cloud' }
beforeEach(async () => {
  calls.length = 0
  delete meteor.Meteor.settings.public.edition // a self-hosted server, unless a test says Cloud
  for (const name of COLLECTIONS) await db[name].deleteMany({})
  await db.users.insertMany([
    person('owner', 'A', [team('A', { owner: true })], { isOrgOwner: true }),
    person('manager', 'A', [team('A')]),
    person('teacher', 'A', [team('A')]),
    ...Object.values(KINDS).map((doc) => structuredClone(doc)),
  ])
  await db.permissions.insertMany([
    { _id: 'p-owner', userId: 'owner', orgId: 'A', claimId: 'admin' },
    { _id: 'p-manager', userId: 'manager', orgId: 'A', claimId: 'canRemoveUsers' },
    { _id: 'p-teacher', userId: 'teacher', orgId: 'A', claimId: 'canRemoveUsers' },
  ])
  // the student's own teacher, on the same roster: who may remove a student is asked for real (roster/staff-reach.mjs)
  await db.rosterIdentities.insertMany([
    { _id: 'r-student', userId: 'student', connectionId: 'school', role: 'student' },
    { _id: 'r-teacher', userId: 'teacher', connectionId: 'school', role: 'teacher' },
  ])
  for (const id of Object.keys(KINDS).filter((kind) => !NEVER_ACCEPTED.includes(kind))) { // (those own nothing)
    await db.slates.insertMany([
      { _id: `${id}-team`, userId: id, orgId: 'A', options: { name: 'In the team' } },
      { _id: `${id}-own`, userId: id, orgId: null, options: { name: 'Their own, from before' } },
      { _id: `${id}-other`, userId: id, orgId: 'B', options: { name: 'In another team' } },
    ])
    await db.slateApiTokens.insertMany([
      { _id: `${id}-tok-A`, userId: id, orgId: 'A', revokedAt: null },
      { _id: `${id}-tok-own`, userId: id, orgId: null, revokedAt: null },
    ])
    await db.slateSnapshots.insertMany([
      { _id: `${id}-snap-team`, userId: id, slateId: `${id}-team` },
      { _id: `${id}-snap-own`, userId: id, slateId: `${id}-own` },
    ])
  }
})

test('removing a member never deletes their account: every kind, the preview and the removal agree, counted before and after', async () => {
  for (const id of KEPT) {
    calls.length = 0
    const preview = await as('manager')('organizations.removalPreview', id, 'A')
    // (this server is self-hosted: the one turned off stays off, and the window says so)
    assert.deepEqual(preview, { slateCount: 1, slatesTo: { id: 'owner', name: 'owner Lee' }, account: 'kept', ...(id === 'directoryOff' && { off: true }) }, id)
    const before = await counts()
    assert.equal(await as('manager')('organizations.removeMember', id, { teamId: 'A', slateCount: 1, account: 'kept' }), 1, id)
    const after = await counts()
    console.log(`COUNTS ${id} | ${said(before, after)}`)
    const left = await db.users.findOne({ _id: id })
    assert.ok(left, `${id}: the account stays`)
    assert.deepEqual([after.users, after.slates, after.slateSnapshots], [before.users, before.slates, before.slateSnapshots], `${id}: nothing is deleted`)
    const [handed, ...theirs] = await Promise.all([`${id}-team`, `${id}-own`, `${id}-other`].map((slate) => db.slates.findOne({ _id: slate })))
    assert.deepEqual([handed.userId, handed.formerOwnerId], ['owner', id], `${id}: their slate in the team is its owner's`)
    for (const slate of theirs) assert.equal(slate.userId, id, `${id}: ${slate._id} stays theirs`)
    // out of this team, in no way still in it
    assert.equal((left.teams || []).some((m) => m.orgId === 'A'), false, `${id}: no membership of the team`)
    assert.notEqual(left.orgId, 'A', `${id}: not their current team`)
    // the team's tokens act no more; their own do
    assert.ok((await db.slateApiTokens.findOne({ _id: `${id}-tok-A` })).revokedAt, `${id}: the team's token is revoked`)
    assert.equal((await db.slateApiTokens.findOne({ _id: `${id}-tok-own` })).revokedAt, null, `${id}: their own token works`)
    // nothing of the account's own goes
    for (const name of ['removeAccountRows', 'removePersonalData', 'removeIntegrationsOfAccount', 'purgeTrashOf', 'personGone', 'forgetGrowthOf', 'removeUploadsOfAccount']) {
      assert.equal(calls.some(([called, who]) => called === name && who === id), false, `${id}: ${name}`)
    }
    for (const name of ['personLeftTeam', 'handOverTrash']) assert.ok(calls.some(([called, who]) => called === name && who === id), `${id}: ${name}`)
    assert.ok(calls.some(([called, orgId]) => called === 'membersChanged' && orgId === 'A'), `${id}: the seat count is told`)
    // and a slate of their own opens for them as before
    const own = await db.slates.findOne({ _id: `${id}-own` })
    assert.equal(resolveSlateRole(own, left, false, [], undefined), 'EDIT', `${id}: their own slate opens for them`)
  }
})

test('with no other team they end as someone who never had one: no current team, not an owner, no memberships', async () => {
  for (const id of ['only', 'legacy', 'offHere']) {
    await as('manager')('organizations.removeMember', id, { teamId: 'A' })
    const left = await db.users.findOne({ _id: id })
    assert.equal(left.orgId, undefined, id)
    assert.equal(left.isOrgOwner, undefined, id)
    assert.deepEqual((left.teams || []).filter((m) => !m.disabled), [], id)
    assert.deepEqual(left.profile, KINDS[id].profile, `${id}: their name stays`)
    assert.deepEqual(left.emails, KINDS[id].emails, `${id}: their address stays, so they sign in as before`)
  }
  // in another team: that one is their current team now
  await as('manager')('organizations.removeMember', 'several', { teamId: 'A' })
  assert.equal((await db.users.findOne({ _id: 'several' })).orgId, 'B')
})

test('a school-made student account is still deleted with its removal, and the preview says so', async () => {
  assert.deepEqual(await as('teacher')('organizations.removalPreview', 'student', 'A'), { slateCount: 1, account: 'deleted', why: 'student' })
  const before = await counts()
  await as('teacher')('organizations.removeMember', 'student', { teamId: 'A', slateCount: 1, account: 'deleted' })
  console.log(`COUNTS student | ${said(before, await counts())}`)
  assert.equal(await db.users.findOne({ _id: 'student' }), null)
  for (const name of ['removeAccountRows', 'removePersonalData', 'personGone', 'purgeTrashOf']) assert.ok(calls.some(([called, who]) => called === name && who === 'student'), name)
})

test('an older open page that still says the account is deleted: the removal goes through, as kept', async () => {
  const before = await counts()
  assert.equal(await as('manager')('organizations.removeMember', 'only', { teamId: 'A', slateCount: 1, account: 'deleted' }), 1)
  assert.ok(await db.users.findOne({ _id: 'only' }), 'kept, not deleted')
  assert.equal((await counts()).users, before.users)
  assert.equal(calls.some(([called]) => called === 'removeAccountRows'), false)
})

test('the rule in the code: only a student account or one the team made that nobody ever used goes; the kept way runs for everyone else', async () => {
  const { readFileSync } = await import('node:fs')
  const code = readFileSync(new URL('../web/app/server/methods/team-member-slates.js', import.meta.url), 'utf8')
  assert.match(code, /async function goesBecause\(person, orgId\) \{\n  if \(!asMemberOf\(person, orgId\)\) return null [^\n]*\n  if \(isStudentAccount\(person\)\) return 'student'\n  const madeBy = await unusedAccountOf\(person, orgId\)\n  if \(!madeBy\) return null\n/)
  assert.match(code, /const why = await goesBecause\(removed, orgId\)\n/)
  assert.match(code, /const going = why && why !== 'student' \? await startRemoving\(memberId, orgId\) : null\n\s+const keepsAccount = !why \|\| \(why !== 'student' && !going\)/)
  assert.match(code, /if \(keepsAccount\) \{\n\s+await outOfTeam\(\{ orgId, memberId, by: this\.userId \}\)\n\s+return ids\.length\n/)
  // the last write asks once more: an account signed in to meanwhile stays
  assert.match(code, /const goes = why === 'student' \? \{ _id: memberId \} : stillUnused\(memberId, orgId\)/)
  assert.doesNotMatch(code, /keepsAccountWithout/)
})

test('an invitation never accepted (the account the team made, nobody ever got into it): deleted, and the preview says so', async () => {
  for (const id of NEVER_ACCEPTED) {
    calls.length = 0
    assert.deepEqual(await as('manager')('organizations.removalPreview', id, 'A'), { slateCount: 0, account: 'deleted', why: id === 'invited' ? 'invitation' : 'unused' }, id)
    const before = await counts()
    await as('manager')('organizations.removeMember', id, { teamId: 'A' })
    console.log(`COUNTS ${id} | ${said(before, await counts())}`)
    assert.equal(await db.users.findOne({ _id: id }), null, id)
    assert.ok(calls.some(([called, who]) => called === 'removeAccountRows' && who === id), id)
  }
})

test('Slatebox Cloud: a directory account turned off by this team, in no other team: kept, out of the team, and turned on again (theirs, as one that never had a team)', async () => {
  cloud()
  assert.deepEqual(await as('manager')('organizations.removalPreview', 'directoryOff', 'A'), { slateCount: 1, slatesTo: { id: 'owner', name: 'owner Lee' }, account: 'kept' }, 'nothing is said of it being off')
  await as('manager')('organizations.removeMember', 'directoryOff', { teamId: 'A' })
  const left = await db.users.findOne({ _id: 'directoryOff' })
  assert.ok(left)
  assert.equal(left.orgId, undefined)
  assert.equal(left.isDisabled, undefined)
  assert.equal(left.disabledBy, undefined)
  assert.deepEqual(left.services.sso, { issuer: 'sso:conn-1', subject: 'sub-1' }, 'a sign-on that is not this team\'s is kept')
  // one turned off by something else stays off
  await db.users.insertOne(person('offOther', 'A', [team('A')], { isDisabled: true, disabledBy: 'someone' }))
  await as('manager')('organizations.removeMember', 'offOther', { teamId: 'A' })
  assert.equal((await db.users.findOne({ _id: 'offOther' })).isDisabled, true)
  // one in another team too is not turned on by this team's removal
  await db.users.insertOne(person('offBoth', 'A', [team('A'), team('B')], { isDisabled: true, disabledBy: 'scim' }))
  await as('manager')('organizations.removeMember', 'offBoth', { teamId: 'A' })
  assert.equal((await db.users.findOne({ _id: 'offBoth' })).isDisabled, true)
})

test('Slatebox Cloud: linked to this team\'s single sign-on and turned off by its directory: out of the team they can sign in again, by a new password or any other way', async () => {
  cloud()
  await db.ssoConnections.insertMany([{ _id: 'conn-A', orgId: 'A' }, { _id: 'conn-B', orgId: 'B' }])
  await db.users.insertMany([
    person('taken', 'A', [team('A')], { services: { sso: { connectionId: 'conn-A', subject: 's' }, resume: { loginTokens: [] } }, isDisabled: true, disabledBy: 'scim', disabledAt: new Date() }),
    person('takenByB', 'A', [team('A'), team('B')], { services: { sso: { connectionId: 'conn-B', subject: 's' } } }),
  ])
  for (const id of ['taken', 'takenByB']) await as('manager')('organizations.removeMember', id, { teamId: 'A' })
  const left = await db.users.findOne({ _id: 'taken' })
  assert.deepEqual([left.services.sso, left.isDisabled, left.disabledBy, left.orgId], [undefined, undefined, undefined, undefined])
  assert.equal(loginRefusal({ type: 'password', methodName: 'resetPassword', user: left }, {}), null)
  assert.equal(left.formerTeams[0].orgId, 'A')
  assert.equal((await db.users.findOne({ _id: 'takenByB' })).services.sso.connectionId, 'conn-B', 'the sign-on of a team they stay in')
})

test('a self-hosted server: an account its directory turned off stays off after the removal, and opens to no sign-in', async () => {
  await db.ssoConnections.insertOne({ _id: 'conn-A', orgId: 'A' })
  await db.users.insertOne(person('taken', 'A', [team('A')], { services: { sso: { connectionId: 'conn-A', subject: 's' }, resume: { loginTokens: [] } }, isDisabled: true, disabledBy: 'scim', disabledAt: new Date() }))
  for (const id of ['directoryOff', 'taken']) {
    assert.equal((await as('manager')('organizations.removalPreview', id, 'A')).off, true, id)
    await as('manager')('organizations.removeMember', id, { teamId: 'A' })
    const left = await db.users.findOne({ _id: id })
    assert.deepEqual([left.orgId, left.teams?.length || 0, left.isDisabled, left.disabledBy], [undefined, 0, true, 'scim'], id)
    assert.ok(left.disabledAt, id)
    assert.equal(typeof disabledLoginRefusal({ user: left }), 'string', `${id}: no sign-in of any kind`)
  }
})

// Whom a paid self-hosted server pays for (selfhost-options/upgrade.mjs), counted before and after the real removal.
const seats = () => countServerSeats({ users: db.users, projectAccess: db.projectAccess, projects: db.projects })
async function aTeamOf(...people) {
  for (const name of ['users', 'projects', 'projectAccess', 'organizations']) await db[name].deleteMany({})
  await db.organizations.insertOne({ _id: 'A', name: 'Printers Guild' })
  await db.users.insertMany([person('owner', 'A', [team('A', { owner: true })], { isOrgOwner: true }), ...people])
}

test('a self-hosted server pays for one person fewer after a removal, and for them again once they accept an invitation', async () => {
  await aTeamOf(person('bo', 'A', [team('A')]), person('cy', 'A', [team('A')]))
  assert.equal(await seats(), 3)
  await as('owner')('organizations.removeMember', 'cy', { teamId: 'A' })
  assert.ok(await db.users.findOne({ _id: 'cy' }), 'the account stays')
  assert.equal(await seats(), 2)
  const { invitationId } = await teamsCore.invite({ orgId: 'A', user: await db.users.findOne({ _id: 'cy' }), invitedBy: 'owner' })
  assert.equal(await seats(), 2, 'invited, not accepted')
  await teamsCore.accept('cy', invitationId)
  assert.equal(await seats(), 3, 'counted from then on')
})

test('someone its directory had turned off is not paid for before the removal, nor after it', async () => {
  await aTeamOf(person('bo', 'A', [team('A')]), person('cy', 'A', [team('A')], { isDisabled: true, disabledBy: 'scim', disabledAt: new Date() }))
  assert.equal(await seats(), 2)
  await as('owner')('organizations.removeMember', 'cy', { teamId: 'A' })
  assert.ok(await db.users.findOne({ _id: 'cy' }), 'the account stays')
  assert.equal(await seats(), 2)
})

test('an account that never had a team is counted as before; one in another team still is too', async () => {
  await aTeamOf(person('single', undefined, undefined), person('both', 'A', [team('A'), team('B')]))
  assert.equal(await seats(), 3)
  await as('owner')('organizations.removeMember', 'both', { teamId: 'A' })
  assert.equal(await seats(), 3)
})

test('while not counted they open nothing of a team by name: a removal ends it all, and a team\'s project shared with them again makes them a seat', async () => {
  await aTeamOf(person('cy', 'A', [team('A')]))
  await db.projects.insertMany([
    { _id: 'team-project', rootId: 'team-project', parentId: null, ownerId: 'owner', orgId: 'A', name: 'Posters' },
    { _id: 'own-project', rootId: 'own-project', parentId: null, ownerId: 'owner', orgId: null, name: 'Private' },
  ])
  await as('owner')('organizations.removeMember', 'cy', { teamId: 'A' })
  const cy = await db.users.findOne({ _id: 'cy' })
  // a slate of the team with their name on it, whatever is left of the row
  const slate = { _id: 'team-slate', userId: 'owner', orgId: 'A', options: {} }
  assert.equal(resolveSlateRole(slate, cy, false, [{ slateId: 'team-slate', type: 'private', userId: 'cy', orgId: 'A', slateAccessPermissionId: 'EDIT' }], undefined), null)
  assert.equal(await seats(), 1)
  await db.projectAccess.insertOne({ _id: 'g-own', projectId: 'own-project', kind: 'user', userId: 'cy', role: 'editor' })
  assert.equal(await seats(), 1, 'a project in no team')
  await db.projectAccess.insertOne({ _id: 'g-team', projectId: 'team-project', kind: 'user', userId: 'cy', role: 'viewer' })
  assert.equal(await seats(), 2, 'a team\'s project')
  await db.projectAccess.deleteOne({ _id: 'g-team' })
  assert.equal(await seats(), 1)
})
