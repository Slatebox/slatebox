// The invitation calls the way the page makes them: through the published Meteor methods and the teams store as the app
// wires it (server/teams/store.js teamsCore, server/methods/users.js), over the in-memory database. A core function the store
// does not pass on fails here.
// Run: node --import ./scripts/one-engine.mjs --test scripts/team-invitation-methods.test.mjs
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { AsyncLocalStorage } from 'node:async_hooks'
import { beforeEach, test } from 'node:test'
import { meteor, packages } from './meteor-stubs.mjs'

process.env.SLATEBOX_MULTI_TEAM = '1'
// what Meteor's accounts-password does for a new address: the enrollment mail (the stubs have none of their own)
const enrollments = []
packages['accounts-base'].Accounts.sendEnrollmentEmail = async (userId, email) => { enrollments.push([userId, email]) }
// Meteor's method invocation, over the stubs' own: work run as somebody sees them as Meteor.userId(), as in a method of theirs
const invocations = new AsyncLocalStorage()
packages['ddp-client'] = { DDP: { _CurrentMethodInvocation: {
  get: () => { if (invocations.getStore()) return invocations.getStore(); const userId = packages.meteor.Meteor.userId(); return userId ? { userId, connection: null } : undefined },
  withValue: (invocation, work) => { packages.meteor.Meteor.methods({ 'test.as': () => work() }); return invocations.run(invocation, () => meteor.call('test.as', { userId: invocation.userId })) },
} } }
// and how it makes the account of a new address (createTrustedUser): the app's own onCreateUser over Meteor's bare row
packages['accounts-base'].Accounts.createUserAsync = async ({ email, ...options }) => {
  const { onCreateUser } = await import('../web/app/server/common/accounts.js')
  const user = await onCreateUser({ email, ...options }, { _id: `made${email.replace(/[^a-z]/g, '')}`, createdAt: new Date(), services: {}, emails: [{ address: email, verified: false }] })
  await meteor.db.users.insertOne(user)
  return user._id
}
const instance = await import('../web/app/server/instance/meteor.js')
meteor.mock('server/instance/meteor', { ...instance, enrollmentMailAvailable: () => true })
;(await import('../web/app/server/learn/student-certificates.mjs')).setCertificateEraser(async () => {})
const { teamsCore } = await import('../web/app/server/teams/store.js')
const { createTeamsCore } = await import('../web/app/server/teams/teams-core.mjs')
await import('../web/app/server/teams/meteor.js')
// Take back on a new address's row removes it the team's ordinary way (organizations.removeMember), as the app has it loaded
await import('../web/app/server/methods/team-member-slates.js')
const { teamInvitationService } = await import('../web/app/server/methods/users.js')
const { default: actions } = await import('../web/app/server/actions/team-invitations.mjs')
const { createRegistry, holdsScope } = await import('../web/app/server/actions/registry.mjs')
const { ddpMethodsFor } = await import('../web/app/server/actions/ddp.mjs')
const { API_TOKEN_SCOPES } = await import('../web/app/server/api-token-core.mjs')
const { ACTION_AUDIT } = await import('../web/app/server/audit/action-specs.mjs')
// users.js reaches that method as the app does, through Meteor.server.method_handlers (an object in Meteor; the stubs
// keep a Map, so the one entry is shown there as Meteor has it)
const handlers = packages.meteor.Meteor.server.method_handlers
handlers['organizations.removeMember'] = handlers.get('organizations.removeMember')
const { db } = meteor
// the three as the app mounts them (actions/mount.js): the page's methods, and an agent's calls through the same registry
const registry = createRegistry({ actions, scopes: API_TOKEN_SCOPES, deps: { teamInvitations: teamInvitationService }, auditSpecs: ACTION_AUDIT })
packages.meteor.Meteor.methods(ddpMethodsFor(registry, registry.list(), {
  makeError: (code, reason, details) => new packages.meteor.Meteor.Error(code, reason, details),
  loadUser: (userId) => db.users.findOne({ _id: userId }),
  scopes: API_TOKEN_SCOPES,
}))
const listed = async (who) => (await meteor.call('teamInvitations.list', as(who), {})).invitations
// (made in P, unless a test says otherwise)
const agentOf = (userId, scopes = ['team:invites'], teamId = 'P') => ({ kind: 'agent', userId, tokenId: 't', tokenName: 'Agent', scopes, teamId })
const byAgent = (id, input = {}, principal = agentOf('olga')) => registry.run(principal, id, input).then(({ body }) => ({ value: body }), (error) => ({ error: [error.code, error.message] }))

const ID = 'Ab3dEf5hJk7mNp9qR'
const DORA = 'Dd3dEf5hJk7mNp9qS'
const as = (userId) => ({ userId, connection: { id: `c-${userId}`, clientAddress: '127.0.0.1', httpHeaders: {} } })
const answer = (promise) => promise.then((value) => ({ value }), (error) => ({ error: [error.error, error.reason] }))

beforeEach(async () => {
  meteor.resetDb()
  enrollments.length = 0
  const day = 24 * 60 * 60 * 1000
  await db.users.insertMany([
    { _id: 'olga', orgId: 'P', isOrgOwner: true, teams: [{ orgId: 'P', owner: true }], profile: { firstName: 'Olga', lastName: 'Ortiz' }, emails: [{ address: 'olga@example.com', verified: true }], services: { password: { bcrypt: 'x' } } },
    { _id: 'ben', orgId: 'H', isOrgOwner: true, teams: [{ orgId: 'H', owner: true }], profile: { firstName: 'Benjamin', lastName: 'Secret' }, emails: [{ address: 'ben@home.invalid', verified: true }], services: { password: { bcrypt: 'x' } } },
    { _id: DORA, orgId: 'P', teams: [{ orgId: 'P', owner: false }], profile: { firstName: 'Dora', lastName: 'Diaz' }, emails: [{ address: 'dora@new.invalid', verified: false }], services: { password: { enroll: { token: 't' } } }, teamEnrollmentSentAt: new Date(), neverUsed: { madeBy: 'invitation', orgId: 'P', at: new Date() } },
  ])
  await db.organizations.insertMany([{ _id: 'P', name: 'Printers Guild', ownerId: 'olga' }, { _id: 'H', name: 'Home', ownerId: 'ben' }])
  await db.permissions.insertOne({ _id: 'p', userId: 'olga', orgId: 'P', claimId: 'admin' })
  await db.teamInvitations.insertOne({ _id: ID, orgId: 'P', userId: 'ben', email: 'ben@work.invalid', typedName: { firstName: 'Ben', lastName: 'Baker' }, invitedBy: 'olga', status: 'pending', createdAt: new Date(), expiresAt: new Date(Date.now() + 14 * day) })
})

test('the store passes on every function the teams core has', () => {
  const core = createTeamsCore({ stores: {}, io: {} })
  const missing = Object.keys(core).filter((name) => typeof core[name] === 'function' && typeof teamsCore[name] !== 'function')
  assert.deepEqual(missing, [])
})

test('teams.invitation, as its page calls it: with the mail\'s key, and with either row\'s id', async () => {
  const invitation = (who, id) => meteor.call('teams.invitation', who ? as(who) : {}, id)
  const key = `${'Ab3-Ef5_'.repeat(5)}xyz`
  await db.teamInvitations.updateOne({ _id: ID }, { $set: { mailKeys: [{ hash: createHash('sha256').update(key).digest('hex'), to: 'ben@work.invalid' }] } })
  assert.deepEqual(await invitation('ben', key), { state: 'yours', who: 'Olga Ortiz', teamName: 'Printers Guild', invitationId: ID })
  assert.equal((await invitation(null, key)).state, 'sign-in')
  assert.deepEqual(await invitation('olga', key), { state: 'other', who: 'Olga Ortiz', teamName: 'Printers Guild', address: 'b•••@work.invalid' })
  // the ids the team page knows: an invitation's, a new address's, nobody's
  for (const who of ['olga', 'pat', null]) for (const id of [ID, DORA, 'Zz3dEf5hJk7mNp9qR', 'nope']) assert.deepEqual(await invitation(who, id), { state: 'gone' }, `${who}, ${id}`)
})

test('the mail leads to that invitation\'s page, sent the first time and sent again, to the typed address', async (t) => {
  const mails = []
  t.mock.method(packages['meteor/email']?.Email || packages.email.Email, 'sendAsync', async (mail) => { mails.push(mail) })
  await db.teamInvitations.deleteMany({})
  const out = await answer(meteor.call('users.invite', as('olga'), { orgId: 'P', invites: [{ email: 'ben@home.invalid', firstName: 'Ben', lastName: 'Baker' }] }))
  assert.equal(out.value?.sent, 1, JSON.stringify(out))
  const row = await db.teamInvitations.findOne({ userId: 'ben' })
  await meteor.call('teamInvitations.resend', as('olga'), { invitationId: row._id })
  assert.deepEqual(mails.map((mail) => mail.to), ['ben@home.invalid', 'ben@home.invalid'])
  const keys = mails.map((mail) => /\/team\/invitation\/([A-Za-z0-9_-]{43})\n/.exec(mail.text)?.[1])
  for (const key of keys) assert.equal((await meteor.call('teams.invitation', as('ben'), key)).invitationId, row._id)
  assert.notEqual(keys[0], keys[1])
  assert.ok(!mails.some((mail) => mail.text.includes(row._id)))
  assert.ok(!JSON.stringify([await listed('olga'), await db.teamInvitations.find({}).toArray()]).includes(keys[1]), 'in the mail only')
})

test('an account with two addresses: the mail goes to the typed one, its key joins, and anybody else sees that address covered', async (t) => {
  const mails = []
  t.mock.method(packages['meteor/email']?.Email || packages.email.Email, 'sendAsync', async (mail) => { mails.push(mail) })
  await db.teamInvitations.deleteMany({})
  await db.users.updateOne({ _id: 'ben' }, { $set: { emails: [{ address: 'ben@home.invalid', verified: true }, { address: 'zoe@work.invalid', verified: false }] } })
  assert.equal((await meteor.call('users.invite', as('olga'), { orgId: 'P', invites: [{ email: 'Zoe@work.invalid', firstName: 'Ben', lastName: 'Baker' }] })).sent, 1)
  const row = await db.teamInvitations.findOne({ userId: 'ben' })
  await meteor.call('teamInvitations.resend', as('olga'), { invitationId: row._id })
  assert.deepEqual(mails.map((mail) => mail.to.toLowerCase()), ['zoe@work.invalid', 'zoe@work.invalid'])
  const key = /\/team\/invitation\/([A-Za-z0-9_-]{43})\n/.exec(mails[0].text)[1]
  assert.equal((await meteor.call('teams.invitation', as('olga'), key)).address, 'z•••@work.invalid')
  // Join as the page sends it (team-invitation-press.test.mjs): with the key; the invitation's id alone asks for the address
  assert.equal((await answer(meteor.call('teams.accept', as('ben'), row._id))).error[0], 'confirm-address')
  const joined = await answer(meteor.call('teams.accept', as('ben'), row._id, key))
  assert.equal(joined.error, undefined, JSON.stringify(joined))
  assert.ok((await db.users.findOne({ _id: 'ben' })).teams.some((one) => one.orgId === 'P'))
})

test('no mail to somebody who blocked the inviter, the first time or sent again; the inviter is answered the same', async (t) => {
  const was = globalThis.Meteor
  t.after(() => { globalThis.Meteor = was })
  globalThis.Meteor = { settings: { public: { slateReports: { on: true } } } }
  const mails = []
  t.mock.method(packages['meteor/email']?.Email || packages.email.Email, 'sendAsync', async (mail) => { mails.push(mail.to) })
  const both = async () => {
    await db.teamInvitations.deleteMany({})
    const first = await answer(meteor.call('users.invite', as('olga'), { orgId: 'P', invites: [{ email: 'ben@home.invalid', firstName: 'Ben', lastName: 'Baker' }] }))
    const row = await db.teamInvitations.findOne({ userId: 'ben' })
    const again = await answer(meteor.call('teamInvitations.resend', as('olga'), { invitationId: row._id }))
    return [first.value?.sent, again.value?.sent, row.status, first.error, again.error]
  }
  const usual = await both()
  assert.deepEqual(mails.splice(0), ['ben@home.invalid', 'ben@home.invalid'])
  await db.personBlocks.insertOne({ _id: 'ben:olga', by: 'ben', who: 'olga', at: new Date() })
  assert.deepEqual(await both(), usual)
  assert.deepEqual(mails, [])
})

test('teamInvitations.list, as the team page calls it: both kinds of row, the same shape', async () => {
  const rows = await listed('olga')
  assert.deepEqual(rows, [
    { invitationId: ID, email: 'ben@work.invalid', firstName: 'Ben', lastName: 'Baker' },
    { invitationId: DORA, email: 'dora@new.invalid', firstName: 'Dora', lastName: 'Diaz' },
  ])
})

test('Resend invite and Take back, as the team page calls them: the same answers for both kinds, then gone', async () => {
  for (const id of [ID, DORA]) {
    const resent = await answer(meteor.call('teamInvitations.resend', as('olga'), { invitationId: id }))
    assert.deepEqual(resent, { value: { invitationId: id, sent: true, mode: 'save' } }, id)
  }
  assert.deepEqual(enrollments, [[DORA, 'dora@new.invalid']], 'the new address got its enrollment mail again')
  for (const id of [ID, DORA]) {
    const back = await answer(meteor.call('teamInvitations.takeBack', as('olga'), { invitationId: id }))
    assert.deepEqual(back, { value: { invitationId: id, takenBack: true, mode: 'save' } }, id)
  }
  assert.deepEqual(await listed('olga'), [])
  assert.equal((await db.teamInvitations.findOne({ _id: ID })).status, 'withdrawn')
  assert.equal(await db.users.findOne({ _id: DORA }), null, 'the account the new address got, nobody got into it')
  const again = [await answer(meteor.call('teamInvitations.takeBack', as('olga'), { invitationId: ID })), await answer(meteor.call('teamInvitations.takeBack', as('olga'), { invitationId: DORA }))]
  assert.deepEqual(again[0], again[1])
  assert.equal(again[0].error[0], 'invitation_gone')
  // and Ben can't join with it
  assert.equal((await answer(meteor.call('teams.accept', as('ben'), ID))).error[0], 'invitation-gone')
})

test('one team per person: an invited account in no team gets the same row as a new address, with Resend and Take back; one in another team by now, none', async () => {
  process.env.SLATEBOX_MULTI_TEAM = ''
  try {
    await db.users.updateOne({ _id: 'ben' }, { $set: { teams: [], orgId: null, isOrgOwner: false } })
    assert.deepEqual(await listed('olga'), [
      { invitationId: ID, email: 'ben@work.invalid', firstName: 'Ben', lastName: 'Baker' },
      { invitationId: DORA, email: 'dora@new.invalid', firstName: 'Dora', lastName: 'Diaz' },
    ], 'only what the inviter typed, for both')
    assert.deepEqual(await answer(meteor.call('teamInvitations.resend', as('olga'), { invitationId: ID })), { value: { invitationId: ID, sent: true, mode: 'save' } })
    // in another team by now: it can't be taken up, so it shows no row and answers as one taken back
    await db.users.updateOne({ _id: 'ben' }, { $set: { teams: [{ orgId: 'H', owner: true }], orgId: 'H' } })
    assert.deepEqual((await listed('olga')).map((row) => row.invitationId), [DORA])
    const gone = await answer(meteor.call('teamInvitations.resend', as('olga'), { invitationId: ID }))
    assert.equal(gone.error[0], 'invitation_gone')
    await db.users.updateOne({ _id: 'ben' }, { $set: { teams: [], orgId: null } })
    assert.deepEqual(await answer(meteor.call('teamInvitations.takeBack', as('olga'), { invitationId: ID })), { value: { invitationId: ID, takenBack: true, mode: 'save' } })
  } finally {
    process.env.SLATEBOX_MULTI_TEAM = '1'
  }
})

test('Take back on a new address\'s account from before accounts were marked as unused: out of the team, and the account stays', async () => {
  await db.users.updateOne({ _id: DORA }, { $unset: { neverUsed: '' } })
  assert.deepEqual(await answer(meteor.call('teamInvitations.takeBack', as('olga'), { invitationId: DORA })), { value: { invitationId: DORA, takenBack: true, mode: 'save' } })
  const dora = await db.users.findOne({ _id: DORA })
  assert.ok(dora, 'a doubt keeps the account')
  assert.deepEqual([dora.orgId || null, dora.teams || []], [null, []])
  assert.deepEqual((await listed('olga')).map((row) => row.invitationId), [ID])
})

test('only for whoever may: the rows need the right to see the team\'s people, Resend to invite, Take back to remove', async () => {
  await db.users.insertOne({ _id: 'pat', orgId: 'P', teams: [{ orgId: 'P', owner: false }], profile: { firstName: 'Pat' }, emails: [{ address: 'pat@example.com', verified: true }] })
  assert.equal((await answer(listed('pat'))).error[0], 'team_people_denied')
  assert.equal((await answer(meteor.call('teamInvitations.resend', as('pat'), { invitationId: ID }))).error[0], 'invite_denied')
  assert.equal((await answer(meteor.call('teamInvitations.takeBack', as('pat'), { invitationId: ID }))).error[0], 'invite_denied')
  assert.equal((await answer(listed(null))).error[1], 'Sign in to do this.')
  assert.equal((await db.teamInvitations.findOne({ _id: ID })).status, 'pending')
  assert.deepEqual(enrollments, [])
})

test('an agent has the three with its person\'s rights: the same rows, answers and errors, where no method runs', async () => {
  assert.deepEqual(await byAgent('teamInvitations.list'), { value: { invitations: await listed('olga') } })
  for (const id of [ID, DORA]) {
    assert.deepEqual(await byAgent('teamInvitations.resend', { invitationId: id }), { value: { invitationId: id, sent: true, mode: 'save' } })
    assert.deepEqual(await byAgent('teamInvitations.takeBack', { invitationId: id }), { value: { invitationId: id, takenBack: true, mode: 'save' } })
  }
  assert.deepEqual(enrollments, [[DORA, 'dora@new.invalid']])
  assert.equal(await db.users.findOne({ _id: DORA }), null)
  // gone, never there and another team's: one answer
  const never = await byAgent('teamInvitations.takeBack', { invitationId: 'Zz3dEf5hJk7mNp9qZ' })
  assert.equal(never.error[0], 'invitation_gone')
  for (const [who, id] of [['olga', ID], ['olga', DORA], ['olga', 'ben']]) assert.deepEqual(await byAgent('teamInvitations.takeBack', { invitationId: id }, agentOf(who)), never, id)
})

test('an agent whose person may not, or whose access does not name team invitations, gets nothing', async () => {
  await db.users.insertOne({ _id: 'pat', orgId: 'P', teams: [{ orgId: 'P', owner: false }], profile: { firstName: 'Pat' }, emails: [{ address: 'pat@example.com', verified: true }] })
  assert.equal((await byAgent('teamInvitations.list', {}, agentOf('pat'))).error[0], 'team_people_denied')
  assert.equal((await byAgent('teamInvitations.resend', { invitationId: ID }, agentOf('pat'))).error[0], 'invite_denied')
  assert.equal((await byAgent('teamInvitations.takeBack', { invitationId: ID }, agentOf('pat'))).error[0], 'invite_denied')
  // an app connected before this keeps what it was given: every other scope together does not open it
  const others = API_TOKEN_SCOPES.filter((scope) => scope !== 'team:invites')
  for (const action of actions) assert.equal((await byAgent(action.id, action.id.endsWith('list') ? {} : { invitationId: ID }, agentOf('olga', others))).error[0], 'insufficient_scope', action.id)
  assert.equal((await db.teamInvitations.findOne({ _id: ID })).status, 'pending')
  assert.deepEqual(enrollments, [])
  // sending and taking back wait for the person's yes
  assert.deepEqual(actions.map(({ id, kind, confirm, destructive, heldTool }) => [id, kind, confirm || destructive, heldTool]), [
    ['teamInvitations.list', 'read', false, true], ['teamInvitations.resend', 'write', true, true], ['teamInvitations.takeBack', 'write', true, true]])
})

test('the access team:invites opens these three and nothing else: no app invites anybody new by it', async () => {
  const { createAppRegistry } = await import('../web/app/server/actions/index.mjs')
  const { enterpriseActions } = await import('./advertised-surface.mjs')
  const all = createAppRegistry({ extraActions: enterpriseActions('cloud'), infographics: true, rooms: true, microsoftImport: true, design: true, photoLinks: true })
  const only = agentOf('olga')
  const open = all.list().filter((action) => action.principals.includes('agent') && (!action.scope || holdsScope(only, action.scope)) && (action.alsoScopes || []).every((scope) => holdsScope(only, scope)))
  assert.deepEqual(open.filter(({ scope }) => scope).map(({ id }) => id).sort(), ['teamInvitations.list', 'teamInvitations.resend', 'teamInvitations.takeBack'])
  // none of them takes an address or a name, only an invitation the team has already
  for (const { id, input } of actions) assert.deepEqual([Object.keys(input.properties), input.additionalProperties], [id === 'teamInvitations.list' ? [] : ['invitationId'], false], id)
  for (const id of ['team.fromSlate', 'invites.email', 'slates.issueInvite', 'teamImports.invite', 'teamMove.invite', 'projects.access.grant'].filter((one) => all.get(one))) {
    await assert.rejects(all.run(only, id, {}), (error) => error.code === 'insufficient_scope' || error.status === 400, id)
    assert.notEqual(all.get(id).scope, 'team:invites', id)
  }
  // what the person reads before they allow it
  const { tokenPermissions } = await import('../web/app/imports/api/common/token-permissions.mjs')
  const { label, explain } = tokenPermissions.find(({ scope }) => scope === 'team:invites')
  assert.equal(label, 'See who was invited to my team, send an invitation again, or take one back')
  for (const words of ['names and email addresses of people invited to your team', 'Send an invitation again', 'take one back', 'cannot invite anyone new']) assert.ok(explain.includes(words), words)
})

test('an app acts in the team its access was made in and in no other: its person since in another team, it sees and changes nothing there', async () => {
  // made in another team of the person, in no team, and before tokens kept their team
  for (const teamId of ['H', null, undefined]) {
    const elsewhere = { ...agentOf('olga'), teamId }
    for (const id of [ID, DORA]) for (const action of ['teamInvitations.resend', 'teamInvitations.takeBack']) {
      const { error } = await byAgent(action, { invitationId: id }, elsewhere)
      assert.deepEqual([error[0], error[1]], ['other_team', 'This access was given in another team. Connect the app again while you are in this one.'], `${teamId} ${action}`)
    }
    const { error, value } = await byAgent('teamInvitations.list', {}, elsewhere)
    assert.deepEqual([value, error[0]], [undefined, 'other_team'], String(teamId))
  }
  assert.deepEqual(enrollments, [])
  assert.deepEqual((await listed('olga')).map(({ invitationId }) => invitationId), [ID, DORA], 'and the page goes on')
  // what Slatebox itself runs for the person has no team of its own: the person's current one
  const { value } = await byAgent('teamInvitations.list', {}, { ...agentOf('olga'), teamId: undefined, tokenId: 'chat:1' })
  assert.equal(value.invitations.length, 2)
})

test('the same address invited again, with another name: one answer for both kinds, no second mail, and the name typed first', async () => {
  const { default: CONSTANTS } = await import('../web/app/imports/api/common/constants.js')
  const { Email } = packages['meteor/email'] ?? packages.email
  const mails = []
  const { sendAsync } = Email
  Email.sendAsync = async (mail) => { mails.push(mail.to) }
  try {
    await db.teamInvitations.deleteMany({})
    await db.users.deleteOne({ _id: DORA })
    await db.permissions.insertOne({ _id: 'q', userId: 'olga', orgId: 'P', claimId: CONSTANTS.claims.canAddUsers._id })
    const invite = (email, firstName) => answer(meteor.call(CONSTANTS.methods.users.invite, as('olga'), { orgId: 'P', invites: [{ email, firstName, lastName: 'Typed' }] }))
    const told = {}
    for (const [kind, email] of [['account', 'ben@home.invalid'], ['new', 'nora@new.invalid']]) {
      const first = await invite(email, 'First'), again = await invite(email, 'Second')
      const row = (await listed('olga')).filter((one) => one.email === email).map(({ firstName, lastName }) => [firstName, lastName])
      told[kind] = { first, again, row, mails: mails.filter((to) => to === email).length + enrollments.filter(([, to]) => to === email).length }
    }
    assert.deepEqual(told.account, told.new)
    assert.deepEqual(told.new, { first: { value: { success: true, sent: 1 } }, again: { value: { success: true, sent: 0 } }, row: [['First', 'Typed']], mails: 1 })
  } finally { Email.sendAsync = sendAsync }
})

test('work runs as the person it is for, whoever\'s method runs: with a connection only in a method of their own', async () => {
  const { asPerson } = await import('../web/app/server/common/as-person.js')
  const { Meteor } = packages.meteor
  // a method of who's, and in it the work for olga
  Meteor.methods({ 'test.of': function inMethod(work) { return invocations.run(this, work) } })
  const inMethodOf = (who) => meteor.call('test.of', as(who), () => asPerson('olga', (invocation) => [Meteor.userId(), invocation.userId, invocation.connection?.id ?? null]))
  assert.deepEqual(await inMethodOf('ben'), ['olga', 'olga', null], "in a method of Ben's: as Olga, and nothing of Ben's connection")
  assert.deepEqual(await inMethodOf('olga'), ['olga', 'olga', 'c-olga'], 'in one of her own: that one')
  assert.deepEqual(await asPerson('olga', (invocation) => [Meteor.userId(), invocation.userId, invocation.connection]), ['olga', 'olga', null], 'where no method runs')
})
