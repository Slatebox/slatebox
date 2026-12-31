// The one account a team's removal deletes beside a school-made student's: made by the team's invitation or directory, never
// signed in to, owning nothing (web/app/server/teams/unused-account.mjs). Any doubt keeps it. The real mark, the real
// removal (organizations.removeMember) and its preview run over the database the stubs give.
// Run: node --import ./scripts/one-engine.mjs --import ./scripts/enterprise-resolve.mjs --test scripts/unused-account.test.mjs
import assert from 'node:assert/strict'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import test, { beforeEach } from 'node:test'
import { meteor } from './meteor-stubs.mjs'

const nothing = async () => {}
meteor.mock('server/methods/business', { membersChanged() {} })
meteor.mock('server/profile/meteor', { removePersonalData: nothing })
meteor.mock('server/audit/recorder', { audit: { record: nothing }, auditContext: () => null })
meteor.mock('server/audit/meteor', { personLabel: () => 'Person' })
meteor.mock('server/integrations/meteor', { removeIntegrationsOfAccount: nothing })
let meanwhile = nothing // what happens elsewhere between the check and the account's own delete
meteor.mock('server/methods/account-rows', { removeAccountRows: async (id) => meanwhile(id) })
meteor.mock('server/growth/meteor', { forgetGrowthOf: nothing })
meteor.mock('server/upload-removal', { releaseUploadsOfSlates: nothing, removeUploadsOfAccount: nothing, queuePreviews: nothing, releaseUploadsOfGone: nothing, removePreviewNow: nothing })
meteor.mock('server/agents/suggestions-removal', { removeSuggestionsOfSlates: nothing, removeSuggestionsOfSlateIds: nothing })
meteor.mock('server/projects/meteor', { projectsCore: { personLeftTeam: nothing, personGone: nothing, teamAskedAgain: nothing, adminAskedAgain: nothing } })
meteor.mock('server/trash/meteor', { purgeTrashOf: nothing, handOverTrash: nothing })
await import('../web/app/server/methods/team-member-slates.js')
// learn/meteor.js says how in the app (learn-certificate-erase.test.mjs); nobody here has a certificate
;(await import('../web/app/server/learn/student-certificates.mjs')).setCertificateEraser(async () => {})
const { GOING_MS, MADE_BY, OWNED, beingRemoved, neverUsedIn, unusedMark } = await import('../web/app/server/teams/unused-account.mjs')
const { ACCOUNT_DATA } = await import('../web/app/server/account-data/register.mjs')
const { onCreateUser } = await import('../web/app/server/common/accounts.js')
const { clearedServices } = await import('../web/app/server/confirm-address/core.mjs')
const { disableModifier } = await import('../web/app/server/scim/deprovision.mjs')

const { db, Accounts } = meteor
const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')
const call = (name, ...args) => meteor.call(name, { userId: 'manager' }, ...args)
const preview = (id) => call('organizations.removalPreview', id, 'A')
const remove = (id) => call('organizations.removeMember', id, { teamId: 'A' })
const there = async (id) => Boolean(await db.users.findOne({ _id: id }))
const mark = (madeBy, orgId = 'A') => unusedMark({ madeBy, orgId })
const invited = (more = {}) => ({ _id: 'new', orgId: 'A', emails: [{ address: 'new@example.com', verified: false }], services: { password: { enroll: { token: 'x' } } }, teamEnrollmentSentAt: new Date(), neverUsed: mark('invitation'), ...more })
const fromDirectory = (more = {}) => ({ _id: 'new', orgId: 'A', emails: [{ address: 'new@example.com', verified: true }], services: {}, scim: { orgId: 'A', externalId: 'e' }, neverUsed: mark('directory'), ...more })
const signIn = (id) => Accounts._insertLoginToken(id, Accounts._generateStampedLoginToken())
const DELETED = { invitation: { slateCount: 0, account: 'deleted', why: 'invitation' }, directory: { slateCount: 0, account: 'deleted', why: 'unused' } }

beforeEach(async () => {
  meteor.resetDb()
  meanwhile = nothing
  await db.organizations.insertOne({ _id: 'A', name: 'Printers Guild' })
  await db.users.insertMany([
    { _id: 'owner', orgId: 'A', isOrgOwner: true, emails: [{ address: 'o@example.com', verified: true }], services: { password: { bcrypt: 'x' } } },
    { _id: 'manager', orgId: 'A', emails: [{ address: 'm@example.com', verified: true }], services: { password: { bcrypt: 'x' } } },
  ])
  await db.permissions.insertOne({ _id: 'p', userId: 'manager', orgId: 'A', claimId: 'canRemoveUsers' })
})

const keeps = async (id = 'new') => {
  assert.equal((await preview(id)).account, 'kept')
  await remove(id)
  assert.equal(await there(id), true, 'the account stays')
}

// ---------------------------------------------------------------- the mark is written when the account is made

test('only an account a team makes for someone is marked, in the insert that makes it', () => {
  assert.deepEqual(MADE_BY, ['invitation', 'directory'])
  const at = new Date(5)
  assert.deepEqual(unusedMark({ madeBy: 'invitation', orgId: 'A' }, 5), { madeBy: 'invitation', orgId: 'A', at })
  assert.deepEqual(unusedMark({ madeBy: 'directory', orgId: 'A' }, 5), { madeBy: 'directory', orgId: 'A', at })
  for (const fields of [undefined, {}, { orgId: 'A' }, { madeBy: 'invitation' }, { madeBy: 'import', orgId: 'A' }]) assert.equal(unusedMark(fields), null)
})

test('nobody marks their own account: what a page sends is not read', () => {
  const made = onCreateUser({ email: 'a@example.com', madeBy: 'invitation', orgId: 'A', neverUsed: { madeBy: 'invitation' }, profile: { neverUsed: true } }, { _id: 'a', services: {} })
  assert.equal('neverUsed' in made, false)
})

test('every place that makes an account: the invitation and the directory mark it, no other does', () => {
  const makers = {
    'methods/users.js': 1, // the invitation (inviteTeam)
    'scim/meteor.js': 1, // the directory
    // signed in to as they are made, or kept for good reason: no mark
    'sso/index.js': 0, 'lti/meteor.js': 0, 'roster/meteor.js': 0, 'self-host-setup/meteor.js': 0, 'passkeys/meteor.js': 0, 'social-signin/meteor.js': 0,
  }
  for (const [file, times] of Object.entries(makers)) assert.equal((read(`web/app/server/${file}`).match(/madeBy: '(invitation|directory)'/g) || []).length, times, file)
  assert.match(read('web/app/server/methods/users.js'), /createTrustedUser\(\{ email, profile: \{ firstName, lastName \} \}, \{ orgId: teamId, madeBy: 'invitation' \}\)/)
  assert.match(read('web/app/server/scim/meteor.js'), /\{ orgId, madeBy: 'directory' \}\)/)
})

// ---------------------------------------------------------------- all three certain: deleted

test('an invitation nobody accepted: the account it made is deleted, and the preview says why', async () => {
  await db.users.insertOne(invited())
  assert.deepEqual(await preview('new'), DELETED.invitation)
  await remove('new')
  assert.equal(await there('new'), false)
})

test('made by the directory and never signed in to: deleted, also once the directory turned it off', async () => {
  await db.users.insertOne(fromDirectory())
  assert.deepEqual(await preview('new'), DELETED.directory)
  await db.users.updateOne({ _id: 'new' }, disableModifier())
  assert.deepEqual(await preview('new'), DELETED.directory)
  await remove('new')
  assert.equal(await there('new'), false)
})

test('added with no invitation sent: deleted too, and nothing is said of an invitation', async () => {
  await db.users.insertOne(invited({ teamEnrollmentSentAt: undefined, emails: [] }))
  assert.deepEqual(await preview('new'), DELETED.directory)
})

test('two admins at the same moment: both removals end, the account is gone once', async () => {
  await db.users.insertOne(invited())
  const both = await Promise.allSettled([remove('new'), remove('new')])
  assert.ok(both.some((one) => one.status === 'fulfilled'))
  assert.equal(await there('new'), false)
})

// ---------------------------------------------------------------- any doubt: kept

test('an account from before the mark is kept, whatever it looks like', async () => {
  for (const doc of [invited(), fromDirectory()]) {
    await db.users.deleteOne({ _id: 'new' })
    const { neverUsed, ...before } = doc
    await db.users.insertOne(before)
    await keeps()
  }
})

test('an own account with an address not confirmed, linked by the directory (its password and sessions ended): kept', async () => {
  await db.users.insertOne({ _id: 'new', orgId: 'A', emails: [{ address: 'new@example.com', verified: false }], services: clearedServices(), scim: { orgId: 'A', active: true } })
  await keeps()
})

test('a mark of another team, a second team, an owner, a guest, Pro: kept', async () => {
  const doubts = [{ neverUsed: mark('invitation', 'B') }, { teams: [{ orgId: 'A' }, { orgId: 'B', disabled: true }] }, { isOrgOwner: true }, { isAnonymous: true }, { pro: { until: 1 } }, { checkoutClaim: { kind: 'existing' } }, { education: { status: 'active' } }, { emails: [{ address: 'new@example.com', verified: true }] }, { neverUsed: true }, { neverUsed: { madeBy: 'import', orgId: 'A' } }]
  for (const more of doubts) assert.equal(neverUsedIn(invited(more), 'A'), null, JSON.stringify(more))
  assert.equal(neverUsedIn(invited(), 'A'), 'invitation')
  assert.equal(neverUsedIn(null, 'A'), null)
  assert.equal(neverUsedIn(fromDirectory(), 'A'), 'directory', 'the directory confirms the address itself')
})

test('it owns something: kept, for every kind of thing an account can own', async () => {
  for (const [name, field] of Object.entries(OWNED)) {
    await db.users.deleteOne({ _id: 'new' })
    await db.users.insertOne(invited())
    const row = field.includes('.') ? { [field.split('.')[0]]: { [field.split('.')[1]]: 'new' } } : { [field]: name === 'wallets' ? 'user:new' : 'new' }
    await db[name].insertOne({ _id: `one-${name}`, ...row })
    assert.equal((await preview('new')).account, 'kept', name)
    await db[name].deleteMany({})
    assert.equal((await preview('new')).account, 'deleted', `${name}: gone again`)
  }
})

test('a guest whose work was handed over to it: kept', async () => {
  await db.users.insertMany([invited(), { _id: 'guest', isAnonymous: true, handedOverTo: 'new' }])
  await keeps()
})

test('what an account can own names real collections and the field the register of account data names', () => {
  for (const [name, field] of Object.entries(OWNED)) {
    assert.ok(ACCOUNT_DATA[name], `${name} is in account-data/register.mjs`)
    assert.ok(ACCOUNT_DATA[name].by.includes(field), `${name}: ${field}, the register says ${ACCOUNT_DATA[name].by}`)
  }
})

// ---------------------------------------------------------------- the first sign-in, by any method

// what each way of signing in leaves on the account beside the session, as the code that signs in writes it
const METHODS = {
  password: { services: { password: { bcrypt: 'h' } } },
  'a password chosen from the emailed link': { services: { password: { bcrypt: 'h' } } },
  Google: { services: { google: { id: 'g' } } },
  GitHub: { services: { github: { id: 'g' } } },
  Microsoft: { services: { microsoft: { id: 'm' } } },
  'the company\'s SSO': { services: { sso: { connectionId: 'c', issuer: 'i', subject: 's' } } },
  'a passkey': { row: ['passkeys', { userId: 'new' }] },
  'an emailed sign-in link': {},
  'an LMS launch (LTI)': { services: { lti: { subject: 's' } } },
  'a class code or a school sign-in': {},
  'the address confirmed from an email': {},
  Zoom: {},
  'a session for an app': {},
  'an API token or a connected agent': { row: ['slateApiTokens', { userId: 'new', orgId: 'A', revokedAt: null }], noSession: true },
}
for (const [method, { services = {}, row, noSession }] of Object.entries(METHODS)) {
  test(`signed in once with ${method}: kept for good, signed out and turned off by the directory later too`, async () => {
    for (const doc of [invited(), fromDirectory()]) {
      await db.users.deleteOne({ _id: 'new' })
      await db.users.insertOne(doc)
      if (row) await db[row[0]].insertOne({ _id: 'way-in', ...row[1] })
      if (!noSession) {
        await signIn('new')
        assert.equal((await db.users.findOne({ _id: 'new' })).neverUsed, undefined, 'the mark is gone')
      }
      for (const [name, value] of Object.entries(services)) await db.users.updateOne({ _id: 'new' }, { $set: { [`services.${name}`]: value } })
      // everything a directory can end: the sessions, the password, the link
      await db.users.updateOne({ _id: 'new' }, { $set: { services: { resume: { loginTokens: [] } } } })
      await db.users.updateOne({ _id: 'new' }, disableModifier())
      await keeps()
      if (row) await db[row[0]].deleteMany({})
    }
  })
  if (Object.keys(services).length) {
    test(`${method}: what it leaves on the account keeps it, even were the mark still there`, async () => {
      await db.users.insertOne(invited({ services }))
      await keeps()
    })
  }
}

test('the mark goes before the session is stored: a sign-in that stops between the two keeps the account', async () => {
  await db.users.insertOne(invited())
  const raw = meteor.Meteor.users.updateAsync
  meteor.Meteor.users.updateAsync = async () => { throw new Error('the database stopped') }
  try { await assert.rejects(signIn('new'), /stopped/) } finally { meteor.Meteor.users.updateAsync = raw }
  const user = await db.users.findOne({ _id: 'new' })
  assert.equal(user.neverUsed, undefined)
  assert.equal(user.services.resume, undefined)
  await keeps()
})

test('every session is stored through the one step that takes the mark off', () => {
  const files = (dir) => readdirSync(new URL(`../${dir}`, import.meta.url)).flatMap((name) => {
    const path = `${dir}/${name}`
    if (statSync(new URL(`../${path}`, import.meta.url)).isDirectory()) return files(path)
    return /\.m?js$/.test(name) ? [path] : []
  })
  const handlers = []
  for (const path of [...files('web/app/server'), ...files('enterprise/server')]) {
    const code = read(path)
    // (a line that is a comment registers nothing)
    const lines = code.split('\n').filter((line) => !/^\s*(\/\/|\/?\*)/.test(line)).join('\n')
    // every handler is found by its name: one registered in another way fails here
    const names = [...lines.matchAll(/registerLoginHandler\('([^']+)'/g)].map(([, name]) => name)
    assert.equal(names.length, lines.split('registerLoginHandler(').length - 1, `${path}: a login handler without its name written there`)
    handlers.push(...names)
    assert.doesNotMatch(code, /\$(push|addToSet): \{ '?services\.resume/, `${path}: a session is stored by Accounts._insertLoginToken only`)
    // written elsewhere only to end them: all ([]), or some ($pull); $elemMatch and 1 read
    for (const [, value] of code.matchAll(/(.{0,9}'services\.resume\.loginTokens': .{0,12})/g)) assert.match(value, /': \[\]|\$pull: \{ '|': \{ \$elemMatch|': 1 /, path)
  }
  // a new way of signing in: give it a line in METHODS above
  assert.deepEqual(handlers.sort(), ['lti', 'native-slate-contribution', 'passkey', 'slateboxClass', 'sso', 'zoomPanel'])
  assert.match(read('web/app/server/main.js'), /import '\.\/teams\/unused-account-meteor'/)
  // the wrapper adds to the one the class rosters put there, and keeps it
  assert.match(read('web/app/server/teams/unused-account-meteor.js'), /const insertLoginToken = Accounts\._insertLoginToken\.bind\(Accounts\)/)
})

test('someone signs in while the account goes: told to try again, so nothing they start is lost; a removal that stopped holds nobody up', async () => {
  await db.users.insertOne(invited())
  const tried = []
  meanwhile = async (id) => { await signIn(id).catch((error) => tried.push(error.reason)) }
  await remove('new')
  assert.deepEqual(tried, ['This account is just being removed from its team. If you can\'t sign in a minute from now, ask the team for a new invitation.'])
  assert.equal(await there('new'), false)
  // a removal that stopped part way, a minute ago
  await db.users.insertOne(invited())
  meanwhile = async () => { throw new Error('the server stopped') }
  await assert.rejects(remove('new'))
  await db.users.updateOne({ _id: 'new' }, { $set: { 'neverUsed.goingAt': new Date(Date.now() - GOING_MS - 1) } })
  await signIn('new')
  meanwhile = nothing
  await keeps()
})

test('once its removal runs the emailed link chooses no password: it is gone before anything of the account is', async () => {
  await db.users.insertOne(invited())
  let seen
  meanwhile = async (id) => { seen = await db.users.findOne({ _id: id }) }
  await remove('new')
  assert.equal(seen.services.password.enroll, undefined)
  assert.ok(seen.neverUsed.goingAt)
  assert.equal(beingRemoved(seen), true)
  assert.equal(beingRemoved(seen, Date.now() + GOING_MS + 1), false, 'a removal that stopped is over by itself')
})

test('a password chosen, or a sign-in linked, while the account goes: the delete itself leaves it, out of the team', async () => {
  for (const service of ['password.bcrypt', 'google', 'sso', 'passkey', 'lti']) {
    await db.users.deleteOne({ _id: 'new' })
    await db.users.insertOne(invited())
    meanwhile = (id) => db.users.updateOne({ _id: id }, { $set: { [`services.${service}`]: 'theirs' } })
    await remove('new')
    const user = await db.users.findOne({ _id: 'new' })
    assert.ok(user, service)
    assert.equal(user.orgId, undefined)
  }
})

// ---------------------------------------------------------------- students, and the projects that go

test('a school-made student account goes as before; someone it is not for is told why, and that nothing changed', async () => {
  await db.users.insertOne({ _id: 'student', orgId: 'A', classroom: { student: true }, emails: [], services: { resume: { loginTokens: [{ hashedToken: 'h' }] } } })
  await db.slates.insertOne({ _id: 's', userId: 'student', orgId: 'A', options: {} })
  await db.rosterIdentities.insertOne({ _id: 'r-student', userId: 'student', connectionId: 'school', role: 'student' })
  const refusal = { error: 'remove-denied', reason: 'Only teachers and staff on this student\'s school roster can remove them. Nothing was changed.' }
  await assert.rejects(preview('student'), refusal)
  await assert.rejects(remove('student'), refusal)
  assert.ok(await there('student'))
  assert.ok(await db.slates.findOne({ _id: 's' }))
  // the same person, now a teacher on the student's roster (asked for real: roster/staff-reach.mjs)
  await db.rosterIdentities.insertOne({ _id: 'r-teacher', userId: 'manager', connectionId: 'school', role: 'teacher' })
  assert.deepEqual(await preview('student'), { slateCount: 1, account: 'deleted', why: 'student' })
  await remove('student')
  assert.equal(await there('student'), false)
})

test('the preview names the projects of the team that go, and a project more than was shown stops the removal', async () => {
  await db.users.insertOne({ _id: 'lee', orgId: 'A', emails: [{ address: 'l@example.com', verified: true }], services: { password: { bcrypt: 'h' } } })
  await db.projects.insertMany([
    { _id: 'p1', rootId: 'p1', parentId: null, ownerId: 'lee', orgId: 'A', name: 'Posters' },
    { _id: 'f1', rootId: 'p1', parentId: 'p1', ownerId: 'lee', orgId: 'A', name: 'A folder' },
    { _id: 'p2', rootId: 'p2', parentId: null, ownerId: 'lee', orgId: 'A', name: 'Leaflets' },
    { _id: 'p3', rootId: 'p3', parentId: null, ownerId: 'lee', orgId: 'B', name: 'Elsewhere' },
    { _id: 'p4', rootId: 'p4', parentId: null, ownerId: 'manager', orgId: 'A', name: 'Not theirs' },
  ])
  assert.deepEqual(await preview('lee'), { slateCount: 0, slatesTo: { id: 'owner', name: 'o@example.com' }, account: 'kept', projects: ['Leaflets', 'Posters'] })
  await assert.rejects(call('organizations.removeMember', 'lee', { teamId: 'A', slateCount: 0, account: 'kept', projectCount: 1 }), { error: 'removal-changed' })
  await call('organizations.removeMember', 'lee', { teamId: 'A', slateCount: 0, account: 'kept', projectCount: 2 })
  assert.equal((await db.users.findOne({ _id: 'lee' })).orgId, undefined)
})
