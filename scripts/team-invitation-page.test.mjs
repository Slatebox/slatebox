// An invitation of someone who already has an account, to another team: the link in its mail opens the invitation
// (/team/invitation/<key>): Join and Decline for the account it is for, sign in first (and back) when signed out, and for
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
const ID = 'Ab3dEf5hJk7mNp9qR' // a Meteor Random.id()
const KEY = `${'Ab3-Ef5_'.repeat(5)}xyz` // the shape of a mail's key: 43 characters

function world({ multi = true, confirms = false } = {}) {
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
      confirmsAddresses: () => confirms,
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
  // → the key in the mail's link
  const inviteBen = async () => {
    const { invitationId } = await core.invite({ orgId: 'P', user: await users.findOne({ _id: 'ben' }), invitedBy: 'olga', typed })
    return core.mailKey('P', invitationId, typed.email)
  }
  return { core, users, organizations, invitations, inviteBen, typed, later: (ms) => { now += ms } }
}

test('the account it is for: "Olga Ortiz invited you to Printers Guild", Join and Decline', async () => {
  const { core, inviteBen } = world()
  const key = await inviteBen()
  const view = await core.view('ben', key)
  assert.deepEqual(view, { state: 'yours', who: 'Olga Ortiz', teamName: 'Printers Guild', invitationId: ID })
  const words = invitationWords(view)
  assert.equal(words.title, 'Olga Ortiz invited you to Printers Guild.')
  assert.equal(words.state, 'yours')
  assert.deepEqual(await core.accept('ben', ID), { orgId: 'P', current: false }, 'Join: the same accept as the account menu')
})

test('signed out, or a guest: the same sentence, and sign in to come back to it', async () => {
  const { core, inviteBen } = world()
  const key = await inviteBen()
  for (const who of [null, undefined, 'guest', 'nobody']) {
    assert.deepEqual(await core.view(who, key), { state: 'sign-in', who: 'Olga Ortiz', teamName: 'Printers Guild' }, String(who))
  }
  assert.equal(invitationWords({ state: 'sign-in', who: 'Olga Ortiz', teamName: 'Printers Guild' }).title, 'Olga Ortiz invited you to Printers Guild.')
  assert.equal(invitationLogin(KEY), `/login?invitation=${KEY}`)
  assert.equal(loginDestination(new URLSearchParams({ invitation: KEY })), `/team/invitation/${KEY}`)
  // a login link opens a new tab: the place is remembered, and only this shape of it
  const storage = new Map()
  const store = { setItem: (k, v) => storage.set(k, v), getItem: (k) => storage.get(k) ?? null, removeItem: (k) => storage.delete(k) }
  rememberLoginReturn(store, `/team/invitation/${KEY}`, NOW)
  assert.equal(recalledLoginReturn(store, NOW + 1000), `/team/invitation/${KEY}`)
  for (const bad of ['../../x', ID, `${KEY}0`, KEY.slice(1), `${KEY.slice(1)}.`, '<script>', 'a b']) {
    assert.equal(loginDestination(new URLSearchParams({ invitation: bad })), '/', bad)
    assert.equal(invitationLogin(bad), '/login', bad)
  }
})

test('signed in as somebody else: it is for another address, shown masked, never in full', async () => {
  const { core, inviteBen } = world()
  const key = await inviteBen()
  const view = await core.view('cleo', key)
  assert.deepEqual(view, { state: 'other', who: 'Olga Ortiz', teamName: 'Printers Guild', address: 'b•••@work.invalid' })
  const words = invitationWords(view)
  const all = [words.title, ...words.lines, words.fine].join(' ')
  assert.match(all, /for another address \(b•••@work\.invalid\)/)
  assert.ok(!all.includes('ben@work.invalid') && !all.includes('ben.private'))
  await assert.rejects(core.accept('cleo', ID), /no longer open/, 'and Join is never theirs')
  // the inviter is named, never by their address
  assert.ok(!JSON.stringify([view, await core.view(null, key)]).includes('olga@'))
})

test('the link says plainly when it no longer opens: declined, expired, unknown, or one team per person here', async () => {
  const cases = {
    declined: async ({ core }) => core.decline('ben', ID),
    expired: async ({ later }) => later((INVITATION_DAYS + 1) * DAY),
  }
  for (const [what, happen] of Object.entries(cases)) {
    const w = world()
    const key = await w.inviteBen()
    await happen(w)
    for (const who of ['ben', null, 'cleo']) assert.deepEqual(await w.core.view(who, key), { state: 'gone' }, `${what}, ${who}`)
  }
  const w = world()
  await w.inviteBen()
  for (const bad of ['nope', '', { $ne: null }, ['x']]) assert.deepEqual(await w.core.view('ben', bad), { state: 'gone' })
  const off = world({ multi: false })
  const offKey = await off.inviteBen()
  assert.deepEqual(await off.core.view('ben', offKey), { state: 'gone' })
  // turned off in that team, as Join says; a team its owner is deleting just now
  const out = world()
  const outKey = await out.inviteBen()
  await out.users.updateOne({ _id: 'ben' }, { $set: { teams: [{ orgId: 'H', owner: true }, { orgId: 'P', disabled: true }] } })
  assert.deepEqual(await out.core.view('ben', outKey), { state: 'gone' })
  const ending = world()
  const endKey = await ending.inviteBen()
  await ending.organizations.updateOne({ _id: 'P' }, { $set: { deletingAt: new Date(NOW), deletionBegunAt: new Date(NOW) } })
  assert.deepEqual(await ending.core.view('ben', endKey), { state: 'gone' })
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
  const key = await inviteBen()
  await core.accept('ben', ID)
  assert.deepEqual(await core.view('ben', key), { state: 'joined', teamName: 'Printers Guild' })
  for (const who of [null, 'guest', 'cleo', 'olga']) assert.deepEqual(await core.view(who, key), { state: 'gone' }, String(who))
})

test('one team per person: the words name no other teams and no switching', () => {
  const words = (state, several) => invitationWords({ state, who: 'Olga Ortiz', teamName: 'Printers Guild' }, { several })
  assert.match(words('yours', true).lines[0], /Your other teams stay as they are/)
  for (const state of ['yours', 'joined']) assert.doesNotMatch(words(state, false).lines.join(' '), /other teams|Switch/)
})

test('an account turned off on this server: no longer open, whoever asks', async () => {
  const { core, users, inviteBen } = world()
  const key = await inviteBen()
  await users.updateOne({ _id: 'ben' }, { $set: { isDisabled: true } })
  for (const who of [null, 'guest', 'cleo', 'olga', 'ben']) assert.deepEqual(await core.view(who, key), { state: 'gone' }, String(who))
})

test('only the key in a mail opens the page: the team\'s own ids say nothing, and the key is kept nowhere', async () => {
  const { core, invitations, inviteBen } = world()
  const key = await inviteBen()
  assert.match(key, /^[A-Za-z0-9_-]{43}$/)
  const row = await invitations.findOne({ _id: ID })
  assert.ok(!JSON.stringify([row, await core.mine('ben')]).includes(key))
  for (const who of ['olga', 'cleo', null, 'ben']) {
    for (const id of [ID, 'cleo', row.mailKeys[0].hash, KEY]) assert.deepEqual(await core.view(who, id), { state: 'gone' }, `${who}, ${id}`)
  }
  // sent again: the newest five mails work, for this invitation only while it is open
  const keys = [key]
  for (let i = 0; i < 5; i += 1) keys.push(await core.mailKey('P', ID, 'ben@work.invalid'))
  assert.equal(new Set(keys).size, 6)
  assert.deepEqual(await Promise.all(keys.map(async (one) => (await core.view('ben', one)).state)), ['gone', ...Array(5).fill('yours')])
  await assert.rejects(core.mailKey('H', ID, 'ben@work.invalid'), /no longer open/, 'never through another team')
  await core.decline('ben', ID)
  await assert.rejects(core.mailKey('P', ID, 'ben@work.invalid'), /no longer open/)
})

test('Join on the page with the mail\'s key, and in the account menu without it', async () => {
  const { core, users, inviteBen } = world({ confirms: true })
  const key = await inviteBen()
  await users.updateOne({ _id: 'ben' }, { $set: { emails: [{ address: 'ben.private@home.invalid', verified: true }, { address: 'ben@work.invalid', verified: false }] } })
  for (const wrong of [undefined, null, '', KEY, ID, { $ne: '' }]) await assert.rejects(core.accept('ben', ID, { key: wrong }), (error) => error.code === 'confirm-address', String(wrong))
  await assert.rejects(core.accept('cleo', ID, { key }), (error) => error.code === 'invitation-gone')
  assert.deepEqual(await core.accept('ben', ID, { key }), { orgId: 'P', current: false })
  assert.equal((await users.findOne({ _id: 'ben' })).emails[1].verified, false, 'the account\'s addresses stay as they are')
})
