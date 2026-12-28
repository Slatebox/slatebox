// An invitation of someone who already has an account, to another team: the link in its mail opens the invitation
// (/team/invitation/<id>): Join and Decline for the account it is for, sign in first (and back) when signed out, and for
// another account only that it is for another address, masked. Core over the in-memory store (scripts/team-export-store.mjs);
// the page's words and the sign-in return are pure. The published method and the mail: team-invitation-methods.test.mjs.
// Run: node --import ./scripts/one-engine.mjs --test scripts/team-invitation-page.test.mjs
import test from 'node:test'
import assert from 'node:assert/strict'
import { memoryCollection } from './team-export-store.mjs'
import { createTeamsCore, INVITATION_DAYS } from '../web/app/server/teams/teams-core.mjs'
import { loginDestination, recalledLoginReturn, rememberLoginReturn } from '../web/app/imports/api/common/login-return.mjs'
import { invitationLogin } from '../web/app/imports/api/common/invitation-link.mjs'
import { invitationWords } from '../web/app/imports/ui/pages/team-invitation-model.mjs'

const NOW = Date.UTC(2026, 11, 23, 12)
const DAY = 24 * 60 * 60 * 1000
const ID = 'Ab3dEf5hJk7mNp9qR' // a Meteor Random.id(): 17 of its unmistakable characters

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
      handOverSlates: async () => 0,
      whileItStands: async (orgId, join) => join(undefined),
      newId: () => (n++ ? `${ID.slice(0, 16)}${n}` : ID),
      now: () => now,
    },
  })
  const typed = { email: 'ben@work.invalid', firstName: 'Ben', lastName: 'Baker' }
  const inviteBen = async () => core.invite({ orgId: 'P', user: await users.findOne({ _id: 'ben' }), invitedBy: 'olga', typed })
  return { core, users, organizations, invitations, inviteBen, typed, later: (ms) => { now += ms } }
}

test('the account it is for: "Olga Ortiz invited you to Printers Guild", Join and Decline', async () => {
  const { core, inviteBen } = world()
  await inviteBen()
  const view = await core.view('ben', ID)
  assert.deepEqual(view, { state: 'yours', who: 'Olga Ortiz', teamName: 'Printers Guild' })
  const words = invitationWords(view)
  assert.equal(words.title, 'Olga Ortiz invited you to Printers Guild.')
  assert.equal(words.state, 'yours')
  assert.deepEqual(await core.accept('ben', ID), { orgId: 'P', current: false }, 'Join: the same accept as the account menu')
})

test('signed out, or a guest: the same sentence, and sign in to come back to it', async () => {
  const { core, inviteBen } = world()
  await inviteBen()
  for (const who of [null, undefined, 'guest', 'nobody']) {
    assert.deepEqual(await core.view(who, ID), { state: 'sign-in', who: 'Olga Ortiz', teamName: 'Printers Guild' }, String(who))
  }
  assert.equal(invitationWords({ state: 'sign-in', who: 'Olga Ortiz', teamName: 'Printers Guild' }).title, 'Olga Ortiz invited you to Printers Guild.')
  assert.equal(invitationLogin(ID), `/login?invitation=${ID}`)
  assert.equal(loginDestination(new URLSearchParams({ invitation: ID })), `/team/invitation/${ID}`)
  // a login link opens a new tab: the place is remembered, and only this shape of it
  const storage = new Map()
  const store = { setItem: (k, v) => storage.set(k, v), getItem: (k) => storage.get(k) ?? null, removeItem: (k) => storage.delete(k) }
  rememberLoginReturn(store, `/team/invitation/${ID}`, NOW)
  assert.equal(recalledLoginReturn(store, NOW + 1000), `/team/invitation/${ID}`)
  for (const bad of ['../../x', 'Ab3dEf5hJk7mNp9q', `${ID}0`, 'Ab3dEf5hJk7mNp9q1', '<script>', 'a b']) {
    assert.equal(loginDestination(new URLSearchParams({ invitation: bad })), '/', bad)
    assert.equal(invitationLogin(bad), '/login', bad)
  }
})

test('signed in as somebody else: it is for another address, shown masked, never in full', async () => {
  const { core, inviteBen } = world()
  await inviteBen()
  const view = await core.view('cleo', ID)
  assert.deepEqual(view, { state: 'other', who: 'Olga Ortiz', teamName: 'Printers Guild', address: 'b•••@work.invalid' })
  const words = invitationWords(view)
  const all = [words.title, ...words.lines, words.fine].join(' ')
  assert.match(all, /for another address \(b•••@work\.invalid\)/)
  assert.ok(!all.includes('ben@work.invalid') && !all.includes('ben.private'))
  await assert.rejects(core.accept('cleo', ID), /no longer open/, 'and Join is never theirs')
  // the inviter is named, never by their address
  assert.ok(!JSON.stringify([view, await core.view(null, ID)]).includes('olga@'))
})

test('the link says plainly when it no longer opens: declined, expired, unknown, or one team per person here', async () => {
  const cases = {
    declined: async ({ core }) => core.decline('ben', ID),
    expired: async ({ later }) => later((INVITATION_DAYS + 1) * DAY),
  }
  for (const [what, happen] of Object.entries(cases)) {
    const w = world()
    await w.inviteBen()
    await happen(w)
    for (const who of ['ben', null, 'cleo']) assert.deepEqual(await w.core.view(who, ID), { state: 'gone' }, `${what}, ${who}`)
  }
  const w = world()
  await w.inviteBen()
  for (const bad of ['nope', '', { $ne: null }, ['x']]) assert.deepEqual(await w.core.view('ben', bad), { state: 'gone' })
  const off = world({ multi: false })
  await off.inviteBen()
  assert.deepEqual(await off.core.view('ben', ID), { state: 'gone' })
  // turned off in that team, as Join says; a team its owner is deleting just now
  const out = world()
  await out.inviteBen()
  await out.users.updateOne({ _id: 'ben' }, { $set: { teams: [{ orgId: 'H', owner: true }, { orgId: 'P', disabled: true }] } })
  assert.deepEqual(await out.core.view('ben', ID), { state: 'gone' })
  const ending = world()
  await ending.inviteBen()
  await ending.organizations.updateOne({ _id: 'P' }, { $set: { deletingAt: new Date(NOW), deletionBegunAt: new Date(NOW) } })
  assert.deepEqual(await ending.core.view('ben', ID), { state: 'gone' })
  assert.equal(invitationWords({ state: 'gone' }).title, 'This invitation is no longer open')
  assert.equal(invitationWords(null).state, 'loading')
})

test('the words for every state: no all-caps placeholders, no address in full', () => {
  for (const state of ['yours', 'sign-in', 'other', 'joined', 'declined', 'gone', 'unread']) {
    const words = invitationWords({ state, who: 'Olga Ortiz', teamName: 'Printers Guild', address: 'b•••@work.invalid' })
    const all = [words.title, ...words.lines, words.fine].join(' ')
    assert.doesNotMatch(all, /[A-Z]{4,}/, state)
    assert.doesNotMatch(all, /[a-z]@/, state)
  }
})

test('joined already: said to the person it is for, and to nobody else', async () => {
  const { core, inviteBen } = world()
  await inviteBen()
  await core.accept('ben', ID)
  assert.deepEqual(await core.view('ben', ID), { state: 'joined', teamName: 'Printers Guild' })
  for (const who of [null, 'guest', 'cleo', 'olga']) assert.deepEqual(await core.view(who, ID), { state: 'gone' }, String(who))
})

test('one team per person: the words name no other teams and no switching', () => {
  const words = (state, several) => invitationWords({ state, who: 'Olga Ortiz', teamName: 'Printers Guild' }, { several })
  assert.match(words('yours', true).lines[0], /Your other teams stay as they are/)
  for (const state of ['yours', 'joined']) assert.doesNotMatch(words(state, false).lines.join(' '), /other teams|Switch/)
})
