// The team page's rows for everyone invited and not in yet: a new address (the account its invitation made) and somebody who
// already has an account, one kind of row, only what the inviter typed, with one Resend invite and one Take back for both.
// Core over the in-memory store (scripts/team-export-store.mjs); the page's words and list are pure; the Meteor wiring runs in
// scripts/team-invitation-methods.test.mjs. Run: node --import ./scripts/one-engine.mjs --test scripts/team-invited-rows.test.mjs
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { memoryCollection } from './team-export-store.mjs'
import { createTeamsCore, INVITATION_DAYS, TAKEN_BACK } from '../web/app/server/teams/teams-core.mjs'
import { EVEN_MS, GOT_IN_FIELDS, ROW_GONE, createInvitedRows, gotIn, invitedSelector } from '../web/app/server/teams/invited-rows.mjs'
import { teamMembersOf } from '../web/app/imports/api/common/team-people.mjs'
import { matches } from './fakes/mongo-memory.mjs'
import { deliverTeamInvitations } from '../web/app/server/methods/team-invitations.mjs'
import { displayName, invitationMember, memberStatus, teamCounts, withInvited } from '../web/app/imports/ui/components/teams/team-roles.mjs'
import { TAKE_BACK_WORDS } from '../web/app/imports/ui/components/teams/remove-member-model.mjs'

const app = new URL('../web/app/', import.meta.url).pathname
const read = (file) => readFileSync(app + file, 'utf8')
/** What a read of these fields gives of a document. */
function pick(doc, fields) {
  const out = {}
  for (const path of Object.keys(fields)) take(doc, out, path.split('.'))
  return out
}
function take(from, to, [key, ...rest]) {
  if (from?.[key] === undefined) return
  if (!rest.length) to[key] = from[key]
  else if (Array.isArray(from[key])) to[key] = from[key].map((one, i) => { const kept = to[key]?.[i] ?? {}; take(one, kept, rest); return kept })
  else if (from[key] && typeof from[key] === 'object') { to[key] ??= {}; take(from[key], to[key], rest) }
}
const NOW = Date.UTC(2026, 11, 23, 12)
const DAY = 24 * 60 * 60 * 1000
const ID = 'Ab3dEf5hJk7mNp9qR' // a Meteor Random.id(): 17 of its unmistakable characters
const DORA = 'Dd3dEf5hJk7mNp9qS'

function world({ multi = true } = {}) {
  const users = memoryCollection('users')
  const organizations = memoryCollection('organizations')
  const invitations = memoryCollection('invitations')
  const apiTokens = memoryCollection('apiTokens')
  for (const doc of [
    { _id: 'olga', orgId: 'P', isOrgOwner: true, teams: [{ orgId: 'P', owner: true }], profile: { firstName: 'Olga', lastName: 'Ortiz' }, emails: [{ address: 'olga@guild.invalid', verified: true }] },
    // Ben's account: his own name and two addresses; Olga types the second and a name of her own for him
    { _id: 'ben', orgId: 'H', teams: [{ orgId: 'H', owner: true }], profile: { firstName: 'Benjamin', lastName: 'Secret' }, emails: [{ address: 'ben.private@home.invalid', verified: true }, { address: 'ben@work.invalid', verified: true }] },
    { _id: 'cleo', profile: { firstName: 'Cleo' }, emails: [{ address: 'cleo@else.invalid', verified: true }] },
    { _id: 'guest', isAnonymous: true },
    // a new address Olga invited: the account the invitation made, nobody got into it (an id of the same kind as an invitation's)
    { _id: DORA, orgId: 'P', teams: [{ orgId: 'P', owner: false }], profile: { firstName: 'Dora', lastName: 'Diaz' }, emails: [{ address: 'dora@new.invalid', verified: false }], services: { password: { enroll: { token: 't' } } }, teamEnrollmentSentAt: new Date(NOW) },
  ]) users.rows.set(doc._id, doc)
  for (const doc of [{ _id: 'P', name: 'Printers Guild' }, { _id: 'H', name: 'Home' }]) organizations.rows.set(doc._id, doc)
  let n = 0
  let now = NOW
  const core = createTeamsCore({
    stores: { users, organizations, invitations, apiTokens },
    io: {
      multi: () => multi,
      switchRefusal: async () => null,
      audit: async () => {},
      membersChanged: async () => {},
      adminAskedAgain: async () => {},
      membershipStarting: async () => {},
      whileItStands: async (orgId, join) => join(),
      handOverSlates: async () => 0,
      newId: () => (n++ ? `${ID.slice(0, 16)}${n}` : ID),
      now: () => now,
    },
  })
  const typed = { email: 'ben@work.invalid', firstName: 'Ben', lastName: 'Baker' }
  const inviteBen = async () => core.invite({ orgId: 'P', user: await users.findOne({ _id: 'ben' }), invitedBy: 'olga', typed })
  const did = []
  const haveSlates = new Set()
  const rows = createInvitedRows({
    stores: { users, invitations },
    io: {
      multi: () => multi,
      renewInvitation: (orgId, id, actorId) => core.renew(orgId, id, actorId),
      mailInvitation: async ({ to }) => { did.push(['mail', to]) },
      withdrawInvitation: (orgId, id) => core.withdraw(orgId, id),
      resendEnrollment: async (orgId, id) => { did.push(['enrollment mail', id]) },
      removeEnrollment: async (orgId, id) => { did.push(['removed', id]); await users.deleteMany({ _id: id }) },
      haveSlates: async (orgId, ids) => ids.filter((id) => haveSlates.has(id)),
      now: () => now,
      wait: async (ms) => { now += ms },
    },
  })
  return { core, rows, did, haveSlates, users, invitations, inviteBen, typed, later: (ms) => { now += ms }, clock: () => now }
}

// ---------- T3: what the team sees ----------

const BEN = async (w) => (await w.rows.rows('P')).find((row) => row.email === 'ben@work.invalid')
// a row as teamInvitations.list says it to the page
const said = ({ _id, ...row }) => ({ invitationId: _id, ...row })
const DORA_ROW = async (w) => (await w.rows.rows('P')).find((row) => row.email === 'dora@new.invalid')

test('a name is cut by the one rule in both kinds of row, so it tells neither of them apart', async () => {
  const profile = { firstName: `  Ann \n Lee ${'x'.repeat(300)}`, lastName: 7, other: 'kept to itself' }
  const stores = {
    users: { find: (q) => ({ toArray: async () => (q.$and ? [{ _id: 'new', emails: [{ address: 'a@new.invalid' }], profile }] : [{ _id: 'has', orgId: null, teams: [] }]) }) },
    invitations: { find: () => ({ toArray: async () => [{ _id: 'inv', orgId: 'P', userId: 'has', email: 'b@work.invalid', typedName: profile }] }) },
  }
  const [one, two] = await createInvitedRows({ stores, io: { multi: () => true, haveSlates: async () => [] } }).rows('P')
  assert.deepEqual([one._id, two._id], ['new', 'inv'])
  for (const row of [one, two]) {
    assert.deepEqual(Object.keys(row), ['_id', 'email', 'firstName', 'lastName'])
    assert.equal(row.firstName, `Ann Lee ${'x'.repeat(92)}`); assert.equal(row.lastName, '')
  }
})

test('the two invited rows, field by field: the same fields, of the same kinds, only what was typed', async () => {
  const w = world()
  await w.inviteBen()
  const [ben, dora] = [await BEN(w), await DORA_ROW(w)]
  assert.deepEqual(ben, { _id: ID, email: 'ben@work.invalid', firstName: 'Ben', lastName: 'Baker' })
  assert.deepEqual(dora, { _id: DORA, email: 'dora@new.invalid', firstName: 'Dora', lastName: 'Diaz' })
  assert.deepEqual(Object.keys(ben), Object.keys(dora), 'the same fields, in the same order')
  for (const key of Object.keys(ben)) assert.equal(typeof ben[key], typeof dora[key], key)
  for (const row of [ben, dora]) assert.match(row._id, /^[23456789ABCDEFGHJKLMNPQRSTWXYZabcdefghijkmnopqrstuvwxyz]{17}$/, 'ids of one kind')
  const shown = JSON.stringify(await w.rows.rows('P'))
  for (const secret of ['Benjamin', 'Secret', 'ben.private', '"ben"', '"H"', 'Home']) assert.ok(!shown.includes(secret), `never ${secret}`)
  // on the page each is the same row: Invited, not accepted yet, the typed name
  for (const row of [ben, dora]) {
    const member = invitationMember(said(row))
    assert.deepEqual(memberStatus(member), { id: 'invited', label: 'Invited · not accepted yet' })
    assert.equal(member.invitationId, row._id)
  }
  // the heading: Ana is in the team, the two invited are not; somebody in it without a confirmed address still is
  const ana = { _id: 'ana', emails: [{ address: 'ana@work.invalid', verified: true }] }, eve = { _id: 'eve', isIn: true, emails: [{ address: 'eve@work.invalid', verified: false }] }
  assert.deepEqual(teamCounts(withInvited([ana], [ben, dora].map(said))), { inTeam: 1, invited: 2 })
  assert.equal(teamCounts(withInvited([ana, eve], [])).inTeam, 2)
  assert.deepEqual([displayName(invitationMember(said(ben))), displayName(invitationMember(said(dora)))], ['Ben Baker', 'Dora Diaz'])
})

test('a new address is such a row until somebody gets in to it', async () => {
  const w = world()
  const dora = await w.users.findOne({ _id: DORA })
  assert.equal(matches(dora, invitedSelector('P')), true)
  assert.deepEqual([gotIn(dora), gotIn(pick(dora, GOT_IN_FIELDS))], [false, false])
  const olga = await w.users.findOne({ _id: 'olga' })
  assert.equal(matches(olga, invitedSelector('P')), false)
  // once in (a password set, a session, a sign-in service, an address they confirmed), a member as any other
  // every way in the server writes (passkeys/meteor.js services.passkey, lti/accounts.mjs services.lti, sso, the social ones)
  for (const got of [{ 'services.password.bcrypt': 'x' }, { 'services.password.argon2': 'x' }, { 'services.resume.loginTokens': [{ hashedToken: 'h' }] }, { 'services.sso': { subject: 's' } }, { 'services.passkey': { id: 'k' } }, { 'services.lti': { sub: 'l' } },
    { 'services.google': { id: 'g' } }, { 'services.github': { id: 'g' } }, { 'services.microsoft': { id: 'm' } }, { 'services.passkey': { userHandle: 'u' } }, { 'services.lti': { ids: ['p|s'] } }, { 'emails.0.verified': true }]) {
    const signed = structuredClone(dora)
    for (const [path, value] of Object.entries(got)) {
      const keys = path.split('.')
      let at = signed
      for (const key of keys.slice(0, -1)) at = at[key] ?? (at[key] = {})
      at[keys.at(-1)] = value
    }
    assert.equal(matches(signed, invitedSelector('P')), false, JSON.stringify(got))
    assert.equal(gotIn(signed), true, `the page's yes/no: ${JSON.stringify(got)}`)
    assert.equal(gotIn(pick(signed, GOT_IN_FIELDS)), true, `from the fields it reads: ${JSON.stringify(got)}`)
  }
  // a directory account or a student is never an invited row
  for (const more of [{ scim: { orgId: 'P' } }, { classroom: { student: true } }]) assert.equal(matches({ ...dora, ...more }, invitedSelector('P')), false)
  // but nobody got in to those either: the page doesn't call them active
  for (const more of [{ scim: { orgId: 'P' } }, { createdByRoster: true }, { classroom: { student: true } }]) assert.equal(gotIn({ ...dora, ...more }), false)
})

test('Resend invite and Take back: the same answers, the same errors, the same time for both kinds', async () => {
  const w = world()
  await w.inviteBen()
  const timed = async (run) => {
    const start = w.clock()
    let answer
    try { answer = await run() } catch (error) { answer = { error: [error.code, error.message] } }
    return { answer, ms: w.clock() - start }
  }
  const resent = [await timed(() => w.rows.resend('P', ID, 'olga')), await timed(() => w.rows.resend('P', DORA, 'olga'))]
  assert.deepEqual(resent[0], resent[1])
  assert.deepEqual(resent[0], { answer: { sent: 1 }, ms: EVEN_MS })
  assert.deepEqual(w.did, [['mail', 'ben@work.invalid'], ['enrollment mail', DORA]], 'each sent the way of its kind')
  const back = [await timed(() => w.rows.withdraw('P', ID)), await timed(() => w.rows.withdraw('P', DORA))]
  assert.deepEqual(back[0], back[1])
  assert.deepEqual(back[0], { answer: { withdrawn: true }, ms: EVEN_MS })
  assert.deepEqual(await w.rows.rows('P'), [], 'both rows gone')
  // again, on rows already taken back, and on ids that never were: one error, one pace
  const gone = []
  for (const id of [ID, DORA, 'nope', 'Zz3dEf5hJk7mNp9qR']) {
    gone.push(await timed(() => w.rows.resend('P', id, 'olga')), await timed(() => w.rows.withdraw('P', id)))
  }
  for (const each of gone) assert.deepEqual(each, { answer: { error: ['invitation-gone', ROW_GONE] }, ms: EVEN_MS })
  // a step that fails says the same for both, never its own words
  const failing = world()
  await failing.inviteBen()
  const broken = createInvitedRows({ stores: { users: failing.users, invitations: failing.invitations }, io: { multi: () => true, haveSlates: async () => [], now: () => 0, wait: async () => {}, renewInvitation: async () => { throw new Error('mongo: E11000 secret') }, resendEnrollment: async () => { throw new Error('smtp: 550 secret') } } })
  const errors = [await broken.resend('P', ID, 'olga').catch((e) => [e.code, e.message]), await broken.resend('P', DORA, 'olga').catch((e) => [e.code, e.message])]
  assert.deepEqual(errors[0], errors[1])
  assert.doesNotMatch(errors[0][1], /secret|mongo|smtp/)
})

test('a slow step is waited for, never cut short: the time evens out only the fast ones', async () => {
  const w = world()
  let t = 0
  const slow = createInvitedRows({ stores: { users: w.users, invitations: w.invitations }, io: { multi: () => true, haveSlates: async () => [], now: () => t, wait: async (ms) => { t += ms }, resendEnrollment: async () => { t += 3000 } } })
  await slow.resend('P', DORA, 'olga')
  assert.equal(t, 3000)
})

test('taken back, then invited again at once with the same address: a fresh row, for both kinds', async () => {
  const w = world()
  await w.inviteBen()
  await w.rows.withdraw('P', ID)
  await w.rows.withdraw('P', DORA)
  assert.equal((await w.inviteBen()).state, 'new')
  // the new address again: deliverTeamInvitations makes its account again (team-invitations.test.mjs), as the first time
  assert.equal(await w.users.findOne({ _id: DORA }), null)
  assert.deepEqual((await w.rows.rows('P')).map((row) => row.email), ['ben@work.invalid'])
})

test('until they answer: listed (expired too, Send again renews it), then gone once accepted, declined or taken back', async () => {
  const w = world()
  await w.inviteBen()
  w.later((INVITATION_DAYS + 1) * DAY)
  assert.ok(await BEN(w), 'expired: still invited, as a new address that never signed in stays listed')
  await assert.rejects(w.core.accept('ben', ID), /no longer open/, 'but it can no longer be accepted')
  await w.rows.resend('P', ID, 'olga')
  await w.core.accept('ben', ID)
  assert.equal(await BEN(w), undefined, 'accepted: their own row shows instead')
  await assert.rejects(w.core.renew('P', ID, 'olga'), { message: TAKEN_BACK })
  const declined = world()
  await declined.inviteBen()
  await declined.core.decline('ben', ID)
  assert.equal(await BEN(declined), undefined)
  await assert.rejects(declined.core.accept('ben', ID), /no longer open/, 'Join on an older open page does nothing')
})

test('another team never reaches this team\'s rows', async () => {
  const w = world()
  await w.inviteBen()
  assert.deepEqual(await w.rows.rows('H'), [])
  for (const id of [ID, DORA]) {
    await assert.rejects(w.rows.resend('H', id, 'ben'), { message: ROW_GONE })
    await assert.rejects(w.rows.withdraw('H', id), { message: ROW_GONE })
  }
  assert.equal((await w.rows.rows('P')).length, 2)
  for (const bad of [{ $ne: null }, '', null]) await assert.rejects(w.rows.withdraw('P', bad), { message: ROW_GONE })
})

test('in the team another way meanwhile (single sign-on): only their own row, not the invitation too', async () => {
  const w = world()
  await w.inviteBen()
  await w.users.updateOne({ _id: 'ben' }, { $set: { teams: [{ orgId: 'H', owner: true }, { orgId: 'P', owner: false }] } })
  assert.equal(await BEN(w), undefined)
})

test('inviting again changes nothing the team can tell apart: one row, with what was typed first, extended (both kinds as the page invites: team-invitation-methods)', async () => {
  const w = world()
  const ben = await w.users.findOne({ _id: 'ben' })
  const invite = (firstName, lastName) => w.core.invite({ orgId: 'P', user: ben, invitedBy: 'olga', typed: { email: 'ben@work.invalid', firstName, lastName } })
  assert.equal((await invite('Ben', 'Baker')).state, 'new')
  assert.equal((await invite('B', 'B')).state, 'again')
  assert.deepEqual((await w.rows.rows('P')).filter((row) => row._id === ID).map((row) => [row.firstName, row.lastName]), [['Ben', 'Baker']])
})

test('a teacher the school\'s roster made, who never signed in, is no such row: no invitation made that account', async () => {
  const w = world()
  await w.users.updateOne({ _id: DORA }, { $set: { createdByRoster: true } })
  assert.deepEqual(await w.rows.rows('P'), [])
  await assert.rejects(w.rows.resend('P', DORA, 'olga'), { message: ROW_GONE })
  await assert.rejects(w.rows.withdraw('P', DORA), { message: ROW_GONE })
  assert.ok(await w.users.findOne({ _id: DORA }))
})

test('one team per person here: an invited account in no team has its row; one in another team by now has none', async () => {
  const off = world({ multi: false })
  await off.inviteBen()
  assert.deepEqual((await off.rows.rows('P')).map((row) => row._id), [DORA])
  await assert.rejects(off.rows.resend('P', ID, 'olga'), { message: ROW_GONE })
  await off.users.updateOne({ _id: 'ben' }, { $set: { teams: [], orgId: null } })
  assert.deepEqual((await off.rows.rows('P')).map((row) => row._id), [ID, DORA])
})

test('an invitation nobody typed an address for (from a shared slate, or an older one) has no row: it would show the account\'s own', async () => {
  const w = world()
  await w.core.invite({ orgId: 'P', user: await w.users.findOne({ _id: 'ben' }), invitedBy: 'olga' })
  assert.deepEqual((await w.rows.rows('P')).map((row) => row._id), [DORA])
  await assert.rejects(w.rows.withdraw('P', ID), { message: ROW_GONE })
  // invited by address later: the row is there, and an invitation from a slate after that leaves the typed words alone
  await w.inviteBen()
  await w.core.invite({ orgId: 'P', user: await w.users.findOne({ _id: 'ben' }), invitedBy: 'olga' })
  assert.deepEqual(await BEN(w), { _id: ID, email: 'ben@work.invalid', firstName: 'Ben', lastName: 'Baker' })
})

test('somebody a team import brought with slates is no such row: the ordinary Remove says who gets them', async () => {
  const w = world()
  w.haveSlates.add(DORA)
  assert.deepEqual(await w.rows.rows('P'), [])
  await assert.rejects(w.rows.withdraw('P', DORA), { message: ROW_GONE })
  assert.ok(await w.users.findOne({ _id: DORA }))
})

test('the page lists each person once, and who got in meanwhile as they are', async () => {
  const w = world()
  await w.inviteBen()
  const rows = (await w.rows.rows('P')).map(said)
  const dora = { _id: DORA, emails: [{ address: 'dora@new.invalid', verified: false }], profile: { firstName: 'Dora' } }
  const olga = { _id: 'olga', isOrgOwner: true, emails: [{ address: 'olga@guild.invalid', verified: true }] }
  assert.deepEqual(withInvited([olga, dora], rows).map((one) => [one._id, one.invitationId]), [['olga', undefined], [`invitation:${ID}`, ID], [`invitation:${DORA}`, DORA]])
  const inNow = { ...dora, emails: [{ address: 'dora@new.invalid', verified: true }] }
  assert.deepEqual(withInvited([olga, inNow], rows).map((one) => one._id), ['olga', DORA, `invitation:${ID}`])
  assert.deepEqual(withInvited([olga, dora], []).map((one) => one._id), ['olga', DORA], 'before the rows arrive')
})

// what the page holds of somebody: their account's row and the team's (teamPeople)
const onPage = (account, row) => teamMembersOf([account], [{ _id: account._id, orgId: 'P', isOrgOwner: false, isDisabled: false, ...row }], 'P')[0]
const unconfirmed = (id) => ({ _id: id, emails: [{ address: `${id}@work.invalid`, verified: false }], profile: { firstName: id } })

test('somebody who is in is active and counted, whether or not their address is confirmed', () => {
  const eve = onPage(unconfirmed('eve'), { isIn: true })
  assert.equal(memberStatus(eve).id, 'active')
  assert.deepEqual(teamCounts(withInvited([eve], [])), { inTeam: 1, invited: 0 })
  // turned off, and without an address, as before
  assert.equal(memberStatus(onPage(unconfirmed('eve'), { isIn: true, isDisabled: true })).id, 'off')
  assert.equal(memberStatus(onPage({ _id: 'x', emails: [] }, { isIn: false })).id, 'not-invited')
})

test('nobody is shown as in who never got in: before the invited rows arrive, when they never come, and people no such row is made for', () => {
  // a new address; somebody a team import brought with slates, or a roster or a directory made: rows() names none of the last three
  for (const id of ['newcomer', 'imported', 'pupil', 'listed']) {
    const one = onPage(unconfirmed(id), { isIn: false })
    assert.deepEqual(memberStatus(one), { id: 'invited', label: 'Invited · not accepted yet' }, id)
    assert.deepEqual(teamCounts(withInvited([one], [])), { inTeam: 0, invited: 1 }, id)
  }
  // a server of the release before says nothing of it: as that release showed it
  assert.equal(memberStatus(onPage(unconfirmed('eve'), {})).id, 'invited')
})

test('once in, no invited row stands beside the person, an older answer read before they joined included', () => {
  const eve = onPage(unconfirmed('eve'), { isIn: true })
  // the invitation of an account that existed has an id of its own; the address is what the two have in common
  const rows = [{ invitationId: ID, email: 'Eve@Work.invalid', firstName: 'Eve', lastName: '' }, { invitationId: DORA, email: 'dora@new.invalid', firstName: 'Dora', lastName: '' }]
  assert.deepEqual(withInvited([eve], rows).map((one) => one._id), ['eve', `invitation:${DORA}`])
  // not in: the row stands in for the account, once
  const dora = onPage({ ...unconfirmed('dora'), _id: DORA }, { isIn: false })
  assert.deepEqual(withInvited([dora], [rows[1]]).map((one) => one._id), [`invitation:${DORA}`])
})

test('the invitation goes out with what was typed: to the typed address, with the typed name', async () => {
  const seen = []
  const ben = { _id: 'ben', orgId: 'H', emails: [{ address: 'ben.private@home.invalid', verified: true }, { address: 'ben@work.invalid', verified: true }] }
  await deliverTeamInvitations({
    org: { _id: 'P' },
    invites: [{ email: ' Ben@Work.invalid ', firstName: 'Ben', lastName: 'Baker' }],
    io: {
      error: (code, message) => Object.assign(new Error(message), { code }),
      mailAvailable: () => true,
      byEmail: async (email) => (email === 'ben@work.invalid' ? ben : null),
      inviteExisting: async (orgId, user, typed) => { seen.push([orgId, user._id, typed]); return true },
    },
  })
  assert.deepEqual(seen, [['P', 'ben', { email: 'ben@work.invalid', firstName: 'Ben', lastName: 'Baker' }]])
})

test('Take back: the same words, and one call, whoever it was sent to', () => {
  assert.equal(TAKE_BACK_WORDS.title('Ben Baker'), 'Take back the invitation to Ben Baker?')
  assert.equal(TAKE_BACK_WORDS.body('Printers Guild'), "The invitation in their email no longer counts, and they don't join Printers Guild. You can invite them again later.")
  const dialogs = read('imports/ui/components/teams/MemberDialogs.jsx')
  const takeBack = dialogs.slice(dialogs.indexOf('export function TakeBackDialog'), dialogs.indexOf('export function AdvancedPermissionsDialog'))
  assert.deepEqual(takeBack.match(/Meteor\.(callAsync|applyAsync)\([^,)]+/g), ['Meteor.callAsync(CONSTANTS.methods.teams.withdrawInvitation'])
  const page = read('imports/ui/components/teams/ManageOrganization.jsx')
  assert.match(page, /if \(member\.invitationId\) await Meteor\.callAsync\(CONSTANTS\.methods\.teams\.resendInvitation, \{ invitationId: member\.invitationId \}\)\n/, 'Resend invite: one call for both kinds')
  assert.match(page, /const mayEdit = !fixed && !invited && viewer\.canEdit/, 'nothing set before they accept, for either kind')
})
