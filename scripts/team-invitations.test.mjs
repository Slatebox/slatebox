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
async function inviteOne(user, multi) {
  const asked = [], wrote = []
  const io = {
    multi,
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
})
