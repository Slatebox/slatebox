import test from 'node:test'
import assert from 'node:assert/strict'
import { deliverTeamInvitations } from '../web/app/server/methods/team-invitations.mjs'

const org = { _id: 'crew' }
const first = { email: ' First@local.invalid ', firstName: 'First', lastName: 'Member' }
const second = { email: 'second@local.invalid', firstName: 'Second', lastName: 'Member' }
function fixture() {
  const members = [], envelopes = [], quantities = []
  const io = {
    async byTeamId(orgId, id) { return members.find(m => m._id === id && m.orgId === orgId) },
    async byEmail(email) { return members.find(m => m.emails[0].address === email) },
    async create(orgId, {email}) {
      assert.equal(await this.byEmail(email), undefined)
      const id = 'member-' + members.length
      members.push({ _id: id, orgId, emails: [{address: email, verified: false}] })
      return id
    },
    async send(id, email) {
      assert.equal(typeof id, 'string')
      assert.equal((await this.byTeamId(org._id, id)).emails[0].address, email)
      envelopes.push(email)
    },
    async markSent(orgId, id) { (await this.byTeamId(orgId, id)).teamEnrollmentSentAt = new Date() },
    // There are no seats: the delivery never asks for a seat count.
    async syncSeats() { quantities.push(members.length) },
    mailAvailable: () => true,
    error(code, message) { return Object.assign(new Error(message), {code}) },
  }
  const run = (args = {}) => deliverTeamInvitations({org, invites: [first, second], io, ...args})
  return {run, io, members, envelopes, quantities}
}

test('normalized batch creates distinct members and sends to their stored addresses only once', async () => {
  const {run, members, envelopes, quantities} = fixture()
  assert.equal((await run({invites: [first, first, second]})).sent, 2)
  members[0].services = {password: {bcrypt: 'enrolled'}}
  assert.equal((await run()).sent, 0)
  assert.equal(members.length, 2)
  assert.deepEqual(envelopes, ['first@local.invalid', 'second@local.invalid'])
  assert.deepEqual(quantities, [])
})

test('mail failure leaves one retryable member and preserves invitations already delivered', async () => {
  const {run, io, members, envelopes} = fixture()
  const send = io.send
  io.send = async function(id,email) { if (email === second.email) throw Error('test transport offline'); await send.call(this,id,email) }
  await assert.rejects(run(), {code:'enrollment-delivery'})
  assert.equal(members.length, 2)
  assert.deepEqual(envelopes, ['first@local.invalid'])
  io.send = send
  assert.equal((await run()).sent, 1)
  assert.deepEqual(envelopes, ['first@local.invalid','second@local.invalid'])
  assert.equal(members.length, 2)
  assert.equal((await run({memberIds:[members[1]._id]})).sent, 1)
  assert.equal(members.length, 2)
})

test('there are no seats: inviting any number of people never touches billing', async () => {
  const {run, quantities, members, envelopes} = fixture()
  const formerlyPaid = {...org, subscriptionId:'fixture', isEducationInstitution:false}
  await run({org:formerlyPaid})
  await run({org:formerlyPaid, memberIds:['member-0']})
  assert.equal(members.length, 2)
  assert.equal(envelopes.length, 3)
  assert.deepEqual(quantities, [])
})

test('resend accepts only an existing pending recipient in this team', async () => {
  const {run, members, envelopes} = fixture()
  await run()
  members[0].services = {password:{bcrypt:'enrolled'}}
  await assert.rejects(run({memberIds:['member-0']}), {code:'invalid-invitation'})
  members[1].orgId = 'different-team'
  await assert.rejects(run({memberIds:['member-1']}), {code:'invalid-invitation'})
  await assert.rejects(run({memberIds:['missing']}), {code:'invalid-invitation'})
  assert.equal(envelopes.length, 2)
})

test('disabled mail and invalid input make no accounts or provider calls', async () => {
  const {run, io, members, quantities} = fixture()
  await assert.rejects(run({invites:[first,{...second,email:'bad'}]}), {code:'invalid-invitation'})
  io.mailAvailable = () => false
  await assert.rejects(run(), {code:'mail-disabled'})
  assert.equal(members.length, 0)
  assert.deepEqual(quantities, [])
})

// ---- an account that exists already, outside this team ----

const REFUSED = 'This address is unavailable for a new enrollment invitation.'
const IN_A_TEAM = 'first@local.invalid: This person is already in another team on this server, and people here are in one team at a time.'
const TURNED_OFF = 'first@local.invalid: This account is turned off on this server. The company directory can turn it on again by adding the person.'
async function inviteOne(user, multi, selfHosted) {
  const asked = [], wrote = []
  const io = {
    multi,
    selfHosted,
    error: (code, message) => Object.assign(new Error(message), { code }),
    mailAvailable: () => true,
    byTeamId: async () => null,
    byEmail: async () => user,
    create: async () => { wrote.push('create') },
    send: async () => { wrote.push('send') },
    markSent: async () => { wrote.push('markSent') },
    inviteExisting: async (orgId, account) => { asked.push([orgId, account._id]); return true },
  }
  const before = JSON.stringify(user)
  try {
    const { sent } = await deliverTeamInvitations({ org, invites: [first], io })
    return { sent, asked, wrote }
  } catch (error) {
    return { refused: error.message, asked, wrote }
  } finally {
    assert.equal(JSON.stringify(user), before, 'the account itself is not touched')
  }
}
const account = (more = {}) => ({ _id: 'cleo', emails: [{ address: 'first@local.invalid', verified: true }], services: { password: { bcrypt: 'x' } }, ...more })

test('someone in no team is invited again, whether people may be in several teams or in one: asked in the app, no enrollment, no password', async () => {
  const never = { emails: [{ address: 'first@local.invalid', verified: false }], services: {}, teamEnrollmentSentAt: new Date() }
  for (const multi of [false, true]) {
    for (const more of [{}, { teams: [] }, { orgId: null, teams: [], formerTeams: [{ orgId: 'crew' }] }, never, { services: { google: { id: 'g' } } }]) {
      assert.deepEqual(await inviteOne(account(more), multi), { sent: 1, asked: [['crew', 'cleo']], wrote: [] }, JSON.stringify([multi, more]))
    }
  }
})

test('one team per person: an account in a team, a guest, a student\'s or one turned off stays refused, in the words of before', async () => {
  const others = [{ orgId: 'other' }, { teams: [{ orgId: 'other' }] }, { orgId: null, teams: [{ orgId: 'other', disabled: true }] }, { orgId: null, teams: [{ orgId: 'crew', disabled: true }] },
    { orgId: 'crew' }, { isAnonymous: true }, { isDisabled: true, disabledBy: 'scim' }, { classroom: { student: true } }, { rosterHolder: true }, { handedOverTo: 'x' }]
  for (const more of others) assert.deepEqual(await inviteOne(account(more), false), { refused: REFUSED, asked: [], wrote: [] }, JSON.stringify(more))
  // a self-hosted server says more of two of them: in no team and turned off by its directory; in another team, turned off or not
  const off = (more) => more.isDisabled && more.disabledBy === 'scim'
  const elsewhere = (more) => !more.classroom && (more.orgId === 'other' || (!more.orgId && (more.teams || []).some((m) => m.orgId === 'other')))
  const said = (more) => {
    if (elsewhere(more)) return IN_A_TEAM
    return off(more) && !more.orgId && !more.classroom ? TURNED_OFF : REFUSED
  }
  for (const more of [...others, { isDisabled: true }, { isDisabled: true, disabledBy: 'someone' }, { orgId: 'other', isDisabled: true, disabledBy: 'scim' }, { orgId: 'crew', isDisabled: true, disabledBy: 'scim' }, { classroom: { student: true }, isDisabled: true, disabledBy: 'scim' }])
    assert.equal((await inviteOne(account(more), false, true)).refused, said(more), `self-hosted: ${JSON.stringify(more)}`)
})

test('several teams per person: a self-hosted server refuses an account its directory turned off, in a team or not; Slatebox Cloud invites it as before', async () => {
  const off = { isDisabled: true, disabledBy: 'scim' }
  for (const more of [off, { ...off, orgId: 'other' }, { ...off, orgId: 'crew' }, { ...off, orgId: 'crew', teamEnrollmentSentAt: new Date() }, { ...off, orgId: null, teams: [{ orgId: 'other', disabled: true }] }])
    assert.deepEqual(await inviteOne(account(more), true, true), { refused: TURNED_OFF, asked: [], wrote: [] }, JSON.stringify(more))
  for (const more of [off, { ...off, orgId: 'other' }]) assert.deepEqual(await inviteOne(account(more), true, false), { sent: 1, asked: [['crew', 'cleo']], wrote: [] }, `Cloud: ${JSON.stringify(more)}`)
  // turned off by one of their teams only: the account is on, and can accept
  assert.deepEqual(await inviteOne(account({ orgId: 'other', teams: [{ orgId: 'other' }, { orgId: 'third', disabled: true }] }), true, true), { sent: 1, asked: [['crew', 'cleo']], wrote: [] })
})

test('an invitation to an existing account carries the address that was typed', async () => {
  const asked = []
  const user = account({ emails: [{ address: 'first@local.invalid', verified: true }, { address: 'second@local.invalid', verified: false }] })
  const io = { multi: true, error: (code, message) => Object.assign(new Error(message), { code }), mailAvailable: () => true, byEmail: async () => user, inviteExisting: async (...args) => { asked.push([args[0], args[1]._id, args[2].email]); return true } }
  await deliverTeamInvitations({ org, invites: [{ ...first, email: 'Second@Local.invalid' }], io })
  assert.deepEqual(asked, [['crew', 'cleo', 'second@local.invalid']])
})

test('the method itself: Slatebox Cloud answers a turned-off address exactly as any other refused one; a self-hosted server says why', async () => {
  const { meteor } = await import('./meteor-stubs.mjs')
  const instance = await import('../web/app/server/instance/meteor.js')
  meteor.mock('server/instance/meteor', { ...instance, enrollmentMailAvailable: () => true })
  await import('../web/app/server/methods/users.js')
  const { default: CONSTANTS } = await import('../web/app/imports/api/common/constants.js')
  const { db } = meteor
  const member = (_id, more = {}) => ({ _id, emails: [{ address: `${_id}@local.invalid`, verified: true }], services: { password: { bcrypt: 'x' } }, ...more })
  meteor.resetDb()
  await db.organizations.insertMany([{ _id: 'crew', name: 'Crew' }, { _id: 'other', name: 'Other' }])
  await db.users.insertMany([member('boss', { orgId: 'crew', isOrgOwner: true }), member('off', { isDisabled: true, disabledBy: 'scim', disabledAt: new Date() }), member('busy', { orgId: 'other' })])
  await db.permissions.insertOne({ _id: 'p', userId: 'boss', orgId: 'crew', claimId: 'admin' })
  const answer = async (id) => {
    try {
      return await meteor.call(CONSTANTS.methods.users.invite, { userId: 'boss' }, { orgId: 'crew', invites: [{ email: `${id}@local.invalid`, firstName: 'A', lastName: 'B' }] })
    } catch (error) {
      return JSON.stringify({ error: error.error, reason: error.reason, details: error.details, message: error.message })
    }
  }
  try {
    meteor.Meteor.settings.public.edition = 'cloud'
    assert.match(await answer('busy'), new RegExp(REFUSED))
    assert.equal(await answer('off'), await answer('busy'), 'Cloud: byte for byte the same')
    delete meteor.Meteor.settings.public.edition
    assert.equal(JSON.parse(await answer('busy')).reason, IN_A_TEAM.replace('first@', 'busy@'), 'in another team')
    assert.equal(JSON.parse(await answer('off')).reason, TURNED_OFF.replace('first@', 'off@'), 'and which address')
    assert.equal(await db.teamInvitations.countDocuments({}), 0, 'nobody was invited')
    assert.equal((await db.users.findOne({ _id: 'off' })).isDisabled, true)
  } finally {
    delete meteor.Meteor.settings.public.edition
  }
})

test('one refused address no longer stops the list: the others go out, and each refused one is named', async () => {
  const { run, members, envelopes } = fixture()
  // the second address is an account's that has a password already: refused, in the words of any refused one
  const taken = { _id: 'taken', orgId: 'elsewhere', emails: [{ address: 'second@local.invalid', verified: true }], services: { password: { bcrypt: 'x' } } }
  members.push(taken)
  const out = await run()
  assert.equal(out.sent, 1)
  assert.deepEqual(envelopes, ['first@local.invalid'])
  assert.deepEqual(out.refused, [`second@local.invalid: ${REFUSED}`])
  // nothing else left to send: the list is refused as a whole, one address alone in the words of before
  members.push({ ...taken, _id: 'too', emails: [{ address: 'first@local.invalid', verified: true }] })
  members.splice(0, members.length, ...members.filter((m) => m.services?.password?.bcrypt))
  await assert.rejects(run(), (error) => error.code === 'invalid-invitation' && error.message === `first@local.invalid: ${REFUSED} second@local.invalid: ${REFUSED}`)
  await assert.rejects(run({ invites: [first] }), (error) => error.message === REFUSED)
})

test('a name is never asked for: a new address without one gets its invitation, and an account that exists keeps its own', async () => {
  const {run, io, members, envelopes} = fixture()
  const made = []
  const create = io.create
  io.create = async function (orgId, profile) { made.push(profile); return create.call(this, orgId, profile) }
  members.push({_id: 'eva', orgId: 'elsewhere', emails: [{address: 'eva@local.invalid', verified: true}], profile: {firstName: 'Eva', lastName: 'Lind'}})
  const invited = []
  io.inviteExisting = async (teamId, user) => { invited.push(user._id); return true }
  const answer = await run({invites: [{email: 'eva@local.invalid'}, {email: 'new@local.invalid', firstName: ' ', lastName: ''}]})
  // the same answer for both: it says nothing about which address has an account
  assert.deepEqual(answer, {success: true, sent: 2})
  assert.deepEqual(invited, ['eva'])
  assert.deepEqual(members.find(m => m._id === 'eva').profile, {firstName: 'Eva', lastName: 'Lind'})
  assert.deepEqual(made, [{email: 'new@local.invalid', firstName: '', lastName: ''}])
  assert.deepEqual(envelopes, ['new@local.invalid'])
  await assert.rejects(run({invites: [{firstName: 'No', lastName: 'Address'}]}), {code: 'invalid-invitation'})
})
