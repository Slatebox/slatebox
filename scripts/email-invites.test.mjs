// Invite by email (web/app/server/sharing/email-invites.mjs, actions/slate-invite-email.mjs): a person's click sends;
// a token's call only waits (status pending) and sends nothing; no token can approve; the owner's Send emails the
// slate's invitation link through the same link operation slates.issueInvite uses; the mail rules hold.
import assert from 'node:assert/strict'
import test from 'node:test'
import { createRegistry } from '../web/app/server/actions/registry.mjs'
import emailInviteActions from '../web/app/server/actions/slate-invite-email.mjs'
import { boundActions } from '../web/app/server/actions/exec-binding.mjs'
import { createAppRegistry } from '../web/app/server/actions/index.mjs'
import { ACTION_AUDIT } from '../web/app/server/audit/action-specs.mjs'
import { AUDIT_ACTIONS } from '../web/app/server/audit/events.mjs'
import { createEmailInvites, EMAIL_INVITE_LIMITS, inviteMailBlock, slateInviteMail } from '../web/app/server/sharing/email-invites.mjs'
import { createSlateInviteOperation } from '../web/app/server/slate-invite-api.mjs'
import issueInviteAction from '../web/app/server/actions/slate-invite-issue.mjs'
import { createChatActionRunner } from '../web/app/server/chat-actions/run.mjs'
import { createIdempotencyStore } from '../web/app/server/actions/idempotency.mjs'
import { memoryDriverCollection } from './action-test-stores.mjs'
import { CARD_ACTIONS, openCard, press } from '../web/app/imports/api/common/chat-intents/share-present-cards.mjs'
import { emailInviteRefusal, hasVerifiedEmail, sharingRefusal } from '../web/app/server/sharing/sharing-refusal.mjs'
import { UNVERIFIED_REFUSALS } from '../web/app/imports/ui/components/teams/team-verify.mjs'
import { createTeamTransfer } from '../web/app/server/team-export/transfer.mjs'
import { readFileSync } from 'node:fs'
import { shownName } from '../web/app/imports/api/common/person-name.mjs'

const SCOPES = ['slates:read', 'slates:write', 'slates:share']
const person = (userId) => ({ kind: 'person', userId, tokenId: null, tokenName: null, scopes: SCOPES })
const agent = (userId, scopes = SCOPES) => ({ kind: 'agent', userId, tokenId: 'tok-' + userId, tokenName: 'Claude', scopes })

function world({ block = null, now = 1_000_000, accounts = {}, cloud = false, inviter = 'Olivia Owner', team = '', manageInvite: linkOperation = null, extraActions = [], extraDeps = {} } = {}) {
  let clock = now
  let seq = 0
  const docs = new Map()
  const mail = []
  const links = []
  const slates = { share1: { _id: 's1', name: 'Launch plan', ownerId: 'owner' } }
  const store = {
    insert: async (doc) => { docs.set(doc._id, structuredClone(doc)) },
    update: async (id, set) => { Object.assign(docs.get(id), set) },
    claim: async (id, from, set, { ownerId, notExpiredAt } = {}) => {
      const doc = docs.get(id)
      if (!doc || doc.state !== from || (ownerId && doc.ownerId !== ownerId) || (notExpiredAt && !(doc.expiresAt > notExpiredAt))) return null
      const before = structuredClone(doc)
      Object.assign(doc, set)
      return before
    },
    pendingFor: async (shareId, ownerId, at) => [...docs.values()].filter((d) => d.shareId === shareId && d.ownerId === ownerId && d.state === 'pending' && d.expiresAt > at),
    countPending: async (shareId, at) => [...docs.values()].filter((d) => d.shareId === shareId && d.state === 'pending' && d.expiresAt > at).length,
    countSent: async ({ ownerId, since }) => [...docs.values()].filter((d) => d.ownerId === ownerId && d.state === 'sent' && d.sentAt >= since).length,
    countToAddress: async ({ key, since }) => [...docs.values()].filter((d) => d.addressKey === key && d.state === 'sent' && d.sentAt >= since).length,
    ownedSlate: async (shareId, ownerId) => (slates[shareId]?.ownerId === ownerId ? { _id: slates[shareId]._id, name: slates[shareId].name } : null),
  }
  const manageInvite = async ({ token, shareId, key, body, revoke }) => {
    links.push({ token, shareId, key, body, revoke })
    if (linkOperation) return linkOperation({ token, shareId, key, body, revoke })
    return { status: 201, body: { shareId, inviteId: 'a'.repeat(32), role: body.role, url: `https://app.example/canvas/KEY-${body.role}` } }
  }
  const service = createEmailInvites({
    store, manageInvite,
    sendMail: async (message) => { mail.push(message) },
    mailBlock: () => block,
    userName: async () => inviter,
    teamName: async () => team,
    ...(accounts !== null && { accountOf: async (userId) => accounts[userId] || { _id: userId } }),
    cloud: () => cloud,
    appOrigin: () => 'https://app.example',
    now: () => clock,
    newId: () => `invite${String(++seq).padStart(4, '0')}`,
  })
  const registry = createRegistry({ actions: [...emailInviteActions, ...extraActions], scopes: SCOPES, deps: { emailInvites: service, manageInvite, ...extraDeps }, now: () => clock, logFailure: () => {}, ...(extraActions.length && { idempotency: createIdempotencyStore({ collection: memoryDriverCollection() }) }) })
  return { service, registry, docs, mail, links, tick: (ms) => { clock += ms } }
}

test('a person\'s click sends now: the slate\'s invitation link with the role, by email', async () => {
  const w = world()
  const { body } = await w.registry.run(person('owner'), 'invites.email', { shareId: 'share1', email: 'Ana@Example.com', role: 'edit' })
  assert.equal(body.status, 'sent')
  assert.equal(body.email, 'ana@example.com')
  assert.equal(w.mail.length, 1)
  assert.equal(w.mail[0].to, 'ana@example.com')
  assert.match(w.mail[0].subject, /Olivia Owner invited you to "Launch plan"/)
  assert.match(w.mail[0].text, /KEY-edit/)
  // the link came from the same operation slates.issueInvite runs, as the owner
  assert.deepEqual(w.links.map((l) => [l.token.userId, l.shareId, l.body.role, l.revoke]), [['owner', 'share1', 'edit', false]])
})

test('an agent\'s call waits for the owner: pending, and no email or link before Send', async () => {
  const w = world()
  const { body } = await w.registry.run(agent('owner'), 'invites.email', { shareId: 'share1', email: 'ana@example.com', role: 'comment' })
  assert.equal(body.status, 'pending')
  assert.match(body.url, /\/canvas\/share1\?invites=pending$/)
  assert.equal(w.mail.length, 0)
  assert.equal(w.links.length, 0)
  const pending = await w.registry.run(person('owner'), 'invites.pendingEmail', { shareId: 'share1' })
  assert.deepEqual(pending.body.invites.map((i) => [i.email, i.role, i.agentName]), [['ana@example.com', 'comment', 'Claude']])
})

test('no token approves an invite: the agent cannot send its own', async () => {
  const w = world()
  const { body } = await w.registry.run(agent('owner'), 'invites.email', { shareId: 'share1', email: 'ana@example.com', role: 'read' })
  await assert.rejects(w.registry.run(agent('owner'), 'invites.approveEmail', { inviteId: body.inviteId }), (e) => e.status === 403 && e.code === 'session_required')
  // and the core refuses a non-person too, whatever calls it
  await assert.rejects(w.service.approve(agent('owner'), { inviteId: body.inviteId }), (e) => e.code === 'session_required')
  assert.equal(w.mail.length, 0)
  assert.equal(w.docs.get(body.inviteId).state, 'pending')
})

test('the owner\'s Send emails it once; Don\'t send sends nothing; someone else cannot send it', async () => {
  const w = world()
  const first = (await w.registry.run(agent('owner'), 'invites.email', { shareId: 'share1', email: 'ana@example.com', role: 'edit' })).body
  const second = (await w.registry.run(agent('owner'), 'invites.email', { shareId: 'share1', email: 'ben@example.com', role: 'read' })).body
  await assert.rejects(w.registry.run(person('stranger'), 'invites.approveEmail', { inviteId: first.inviteId }), (e) => e.status === 404)
  const sent = (await w.registry.run(person('owner'), 'invites.approveEmail', { inviteId: first.inviteId })).body
  assert.equal(sent.status, 'sent')
  assert.equal(sent.shareId, 'share1')
  assert.deepEqual(w.mail.map((m) => m.to), ['ana@example.com'])
  await assert.rejects(w.registry.run(person('owner'), 'invites.approveEmail', { inviteId: first.inviteId }), (e) => e.status === 404)
  assert.equal((await w.registry.run(person('owner'), 'invites.declineEmail', { inviteId: second.inviteId })).body.status, 'declined')
  await assert.rejects(w.registry.run(person('owner'), 'invites.approveEmail', { inviteId: second.inviteId }), (e) => e.status === 404)
  assert.equal(w.mail.length, 1)
})

test('a lapsed pending invite cannot be sent', async () => {
  const w = world()
  const { body } = await w.registry.run(agent('owner'), 'invites.email', { shareId: 'share1', email: 'ana@example.com', role: 'read' })
  w.tick(EMAIL_INVITE_LIMITS.pendingDays * 24 * 3_600_000 + 1)
  await assert.rejects(w.registry.run(person('owner'), 'invites.approveEmail', { inviteId: body.inviteId }), (e) => e.status === 404)
  assert.equal(w.mail.length, 0)
})

test('only the slate\'s owner invites; a bad address or role is refused before anything', async () => {
  const w = world()
  await assert.rejects(w.registry.run(person('editor'), 'invites.email', { shareId: 'share1', email: 'ana@example.com', role: 'read' }), (e) => e.status === 403)
  await assert.rejects(w.registry.run(agent('editor'), 'invites.email', { shareId: 'share1', email: 'ana@example.com', role: 'read' }), (e) => e.status === 403)
  await assert.rejects(w.registry.run(person('owner'), 'invites.email', { shareId: 'share1', email: 'not an address', role: 'read' }), (e) => e.status === 400)
  await assert.rejects(w.registry.run(person('owner'), 'invites.email', { shareId: 'share1', email: 'ana@example.com', role: 'owner' }), (e) => e.status === 400)
  await assert.rejects(w.registry.run(agent('owner', ['slates:read', 'slates:write']), 'invites.email', { shareId: 'share1', email: 'ana@example.com', role: 'read' }), (e) => e.code === 'insufficient_scope')
  assert.equal(w.mail.length + w.links.length, 0)
})

test('the mail rules: no mail server, a test server and the limits say not_sent and send nothing', async () => {
  for (const reason of ['off', 'test-inbox']) {
    const w = world({ block: reason })
    const { body } = await w.registry.run(person('owner'), 'invites.email', { shareId: 'share1', email: 'ana@example.com', role: 'read' })
    assert.equal(body.status, 'not_sent')
    assert.equal(body.reason, reason)
    assert.equal(w.mail.length + w.links.length, 0)
  }
  const w = world()
  for (let i = 0; i < EMAIL_INVITE_LIMITS.perAddressDay; i += 1) await w.registry.run(person('owner'), 'invites.email', { shareId: 'share1', email: `ana+${i}@example.com`, role: 'read' })
  const over = (await w.registry.run(person('owner'), 'invites.email', { shareId: 'share1', email: 'ana@example.com', role: 'read' })).body
  assert.equal(over.reason, 'busy-address')
  assert.equal(w.mail.length, EMAIL_INVITE_LIMITS.perAddressDay)
  assert.equal(inviteMailBlock({ settings: { public: { env: 'test' }, sharing: { testInboxes: ['@slatebox.com'] } }, mailAvailable: true, email: 'qa@slatebox.com' }), null)
  assert.equal(inviteMailBlock({ settings: { public: { env: 'test' } }, mailAvailable: true, email: 'ana@example.com' }), 'test-inbox')
  assert.equal(inviteMailBlock({ settings: { public: { env: 'prod' } }, mailAvailable: true, email: 'ana@example.com' }), null)
  assert.equal(inviteMailBlock({ settings: { public: { env: 'prod' }, sharing: { emailInvites: false } }, mailAvailable: true, email: 'ana@example.com' }), 'off')
})

test('the email says who, which slate and what they can do, on one line each', () => {
  const mail = slateInviteMail({ inviterName: 'Ana\nBcc: x@y.z', slateName: 'Plan', role: 'comment', url: 'https://app.example/canvas/K' })
  assert.doesNotMatch(mail.subject, /\n/)
  assert.match(mail.text, /comment on the slate "Plan"/)
})

test('the email of someone without a name says which team they are in, never a part of their address', async () => {
  const from = (more) => slateInviteMail({ slateName: 'Plan', role: 'read', url: 'https://app.example/canvas/K', ...more })
  const mail = from({ inviterName: '', teamName: 'Blue\nDoor' })
  assert.equal(mail.subject, 'Someone in Blue Door invited you to "Plan" on Slatebox')
  assert.match(mail.text, /because someone in Blue Door typed your address/)
  assert.match(from({ inviterName: '' }).subject, /^Someone invited you to/)
  // a name they gave is enough: the team is not told
  assert.match(from({ inviterName: 'Ana', teamName: 'Blue Door' }).subject, /^Ana invited you/)
  assert.doesNotMatch(from({ inviterName: 'Ana', teamName: 'Blue Door' }).text, /Blue Door/)
  const w = world({ inviter: '', team: 'Blue Door' })
  await w.registry.run(person('owner'), 'invites.email', { shareId: 'share1', email: 'ana@example.com', role: 'edit' })
  assert.match(w.mail[0].subject, /^Someone in Blue Door invited you/)
  // the server's own reading of the account: no email address is asked for
  const meteor = readFileSync(new URL('../web/app/server/sharing/email-invites-meteor.js', import.meta.url), 'utf8')
  const userName = meteor.slice(meteor.indexOf('userName: async'), meteor.indexOf('appOrigin,', meteor.indexOf('userName: async')))
  assert.doesNotMatch(userName, /emails|getExternalUserName/)
  assert.match(userName, /shownName\(user\)/)
})

test('surfaces: invite_by_email is an MCP/exec tool (pending), approve and decline are the app\'s only, and the log knows it', () => {
  const registry = createAppRegistry()
  const bound = boundActions(registry).map((a) => a.id)
  assert.ok(bound.includes('invites.email'))
  for (const id of ['invites.approveEmail', 'invites.declineEmail', 'invites.pendingEmail']) assert.ok(!bound.includes(id), id)
  const action = registry.get('invites.email')
  assert.equal(action.tool.name, 'invite_by_email')
  assert.match(action.tool.description, /Nothing is emailed by this call/)
  assert.equal(action.idempotency, 'optional')
  assert.ok(AUDIT_ACTIONS['sharing.emailInvite'])
  assert.equal(ACTION_AUDIT['invites.email'], undefined, 'the action declares its own audit')
  assert.equal(action.audit.action, 'sharing.emailInvite')
})

// Slatebox Classes (parity audit 2026-12-04, item 1): a student account invites nobody, and invites.email was a way
// round the Share dialog's rule. Every door asks the one sharing rule (server/sharing/sharing-refusal.mjs).
const STUDENT = { _id: 'owner', classroom: { student: true, ageBand: '13-17', source: 'roster' } }

// The real invitation link operation (slate-invite-api.mjs) over stores that record every write.
function linkOperation(account) {
  const writes = []
  const board = { _id: 's1', shareId: 'share1', userId: 'owner', options: { isPrivate: true } }
  const run = createSlateInviteOperation({
    users: { findOne: async (query) => (query._id === account._id ? account : null) },
    slates: {
      findOne: async (query) => (query.shareId === 'share1' && query.userId === 'owner' ? board : null),
      updateOne: async () => { writes.push('slates'); return { matchedCount: 1 } },
    },
    grants: new Proxy({}, { get: () => async () => { writes.push('grants'); return null } }),
    runs: { findOne: async () => null, insertOne: async () => { writes.push('runs') } },
    withTransaction: (f) => f(null),
    generateKey: () => 'k',
    appOrigin: () => 'https://app.example',
  })
  return { run, writes }
}

test('a student calling invites.email is refused classroom_blocked: nothing stored, no link opened, no email sent', async () => {
  const w = world({ accounts: { owner: STUDENT } })
  for (const who of [person('owner'), agent('owner')]) {
    await assert.rejects(
      w.registry.run(who, 'invites.email', { shareId: 'share1', email: 'outside@example.com', role: 'edit' }),
      (e) => e.status === 403 && e.code === 'classroom_blocked' && /cannot invite people/.test(e.message),
    )
  }
  assert.equal(w.docs.size, 0)
  assert.equal(w.links.length, 0)
  assert.equal(w.mail.length, 0)
})

test('a student cannot send an invite that waited from before: refused, nothing sent', async () => {
  const accounts = {}
  const w = world({ accounts })
  const { body } = await w.registry.run(agent('owner'), 'invites.email', { shareId: 'share1', email: 'ana@example.com', role: 'read' })
  accounts.owner = STUDENT
  await assert.rejects(w.registry.run(person('owner'), 'invites.approveEmail', { inviteId: body.inviteId }), (e) => e.code === 'classroom_blocked')
  assert.equal(w.docs.get(body.inviteId).state, 'pending')
  assert.equal(w.links.length + w.mail.length, 0)
})

test('the link operation itself refuses a student: invites.email opens no link and sends nothing even without its own check', async () => {
  const link = linkOperation(STUDENT)
  // accounts null: the email core's own check is left out, so only the link operation stands in the way
  const w = world({ accounts: null, manageInvite: link.run })
  await assert.rejects(
    w.registry.run(person('owner'), 'invites.email', { shareId: 'share1', email: 'outside@example.com', role: 'read' }),
    (e) => e.status === 403 && e.code === 'classroom_blocked',
  )
  assert.deepEqual(link.writes, [], 'no grant, no lock, no receipt')
  assert.equal(w.mail.length, 0)
  assert.equal([...w.docs.values()][0].state, 'failed')
})

test('the chat share card path: a student pressing Send invite or Create link gets classroom_blocked, nothing opened or sent', async () => {
  const link = linkOperation(STUDENT)
  const w = world({ accounts: { owner: STUDENT }, manageInvite: link.run, extraActions: [issueInviteAction] })
  const run = createChatActionRunner({ registry: w.registry, allowed: CARD_ACTIONS, scopes: SCOPES, currentInvite: async () => null, newKey: () => 'chat-key' })
  const pressed = []
  const asStudent = async (actionId, input) => {
    try {
      return await run({ user: STUDENT, connectionId: 'c1', actionId, input })
    } catch (error) {
      pressed.push([actionId, error.code])
      throw error
    }
  }
  // the share card's own Send invite button (share-present-cards.mjs), pressed by the student
  const email = openCard({ intent: 'share.email', params: { email: 'outside@example.com', role: 'edit' } }, { shareId: 'share1' })
  const afterSend = await press(email, 'send', { run: asStudent })
  assert.ok(afterSend.error, 'the card shows the refusal')
  assert.notEqual(afterSend.done, true)
  // and the link card's Create link (slates.issueInvite, run as the student's own first-party agent)
  await assert.rejects(asStudent('slates.issueInvite', { shareId: 'share1', role: 'read' }), (e) => e.code === 'classroom_blocked')
  assert.deepEqual(pressed, [['invites.email', 'classroom_blocked'], ['slates.issueInvite', 'classroom_blocked']])
  assert.deepEqual(link.writes, [])
  assert.equal(w.mail.length, 0)
  assert.equal(w.docs.size, 0)
})

// ---- an unconfirmed Slatebox Cloud account: Slatebox emails no invitation for it (edges B3), as team invites ----

const UNVERIFIED = { _id: 'owner', emails: [{ address: 'olivia@example.com', verified: false }] }
const VERIFIED = { _id: 'owner', emails: [{ address: 'olivia@example.com', verified: true }] }

test('on Cloud, an account with no confirmed address gets 403 unverified with the team invites\' words: nothing stored, linked or sent', async () => {
  for (const owner of [UNVERIFIED, { _id: 'owner' }, { _id: 'owner', emails: [] }]) {
    const w = world({ cloud: true, accounts: { owner } })
    for (const who of [person('owner'), agent('owner')]) {
      await assert.rejects(
        w.registry.run(who, 'invites.email', { shareId: 'share1', email: 'outside@example.com', role: 'edit' }),
        (e) => e.status === 403 && e.code === 'unverified' && e.message === UNVERIFIED_REFUSALS.invite,
      )
    }
    assert.equal(w.docs.size + w.links.length + w.mail.length, 0)
  }
  assert.match(UNVERIFIED_REFUSALS.invite, /Confirm your email address/)
})

test('on Cloud, a confirmed account sends as before (any of its addresses confirmed)', async () => {
  for (const owner of [VERIFIED, { _id: 'owner', emails: [{ address: 'a@example.com', verified: false }, { address: 'b@example.com', verified: true }] }]) {
    const w = world({ cloud: true, accounts: { owner } })
    const { body } = await w.registry.run(person('owner'), 'invites.email', { shareId: 'share1', email: 'ana@example.com', role: 'read' })
    assert.equal(body.status, 'sent')
    assert.deepEqual(w.mail.map((m) => m.to), ['ana@example.com'])
  }
})

test('on Cloud, a pending invite waits for a confirmed owner: Send refuses unverified until the address is confirmed', async () => {
  const accounts = { owner: VERIFIED }
  const w = world({ cloud: true, accounts })
  const { body } = await w.registry.run(agent('owner'), 'invites.email', { shareId: 'share1', email: 'ana@example.com', role: 'read' })
  accounts.owner = UNVERIFIED
  await assert.rejects(w.registry.run(person('owner'), 'invites.approveEmail', { inviteId: body.inviteId }), (e) => e.code === 'unverified')
  assert.equal(w.docs.get(body.inviteId).state, 'pending')
  assert.equal(w.mail.length, 0)
  accounts.owner = VERIFIED
  assert.equal((await w.registry.run(person('owner'), 'invites.approveEmail', { inviteId: body.inviteId })).body.status, 'sent')
})

test('a self-hosted server is unaffected: an unconfirmed account sends (its own mail rules decide)', async () => {
  const w = world({ cloud: false, accounts: { owner: UNVERIFIED } })
  const { body } = await w.registry.run(person('owner'), 'invites.email', { shareId: 'share1', email: 'ana@example.com', role: 'edit' })
  assert.equal(body.status, 'sent')
  assert.equal(w.mail.length, 1)
})

test('the chat share card shows the verify words to an unconfirmed Cloud account', async () => {
  // (the idempotency store comes with extraActions: a card's press is a keyed write)
  const w = world({ cloud: true, accounts: { owner: UNVERIFIED }, extraActions: [issueInviteAction] })
  const run = createChatActionRunner({ registry: w.registry, allowed: CARD_ACTIONS, scopes: SCOPES, currentInvite: async () => null, newKey: () => 'chat-key' })
  const email = openCard({ intent: 'share.email', params: { email: 'outside@example.com', role: 'edit' } }, { shareId: 'share1' })
  const after = await press(email, 'send', { run: (actionId, input) => run({ user: UNVERIFIED, connectionId: 'c1', actionId, input }) })
  assert.equal(after.error, UNVERIFIED_REFUSALS.invite)
  assert.notEqual(after.done, true)
  assert.equal(w.mail.length, 0)
})

test('the one rule: sharingRefusal refuses only what Slatebox would email, only on Cloud; a link needs no confirmation', () => {
  assert.equal(hasVerifiedEmail(VERIFIED), true)
  assert.equal(hasVerifiedEmail(UNVERIFIED), false)
  assert.equal(hasVerifiedEmail(null), false)
  assert.deepEqual(emailInviteRefusal({ user: UNVERIFIED, cloud: true }), { status: 403, code: 'unverified', message: UNVERIFIED_REFUSALS.invite })
  assert.equal(emailInviteRefusal({ user: UNVERIFIED, cloud: false }), null)
  assert.equal(emailInviteRefusal({ user: VERIFIED, cloud: true }), null)
  assert.equal(sharingRefusal({ user: UNVERIFIED, kind: 'outsideInvite', cloud: true }), null, 'an invite that sends no email')
  assert.equal(sharingRefusal({ user: UNVERIFIED, kind: 'publicLink', cloud: true }), null, 'a link')
  assert.equal(sharingRefusal({ user: UNVERIFIED, kind: 'outsideInvite', emailed: true, cloud: true }).code, 'unverified')
  // a student is still refused as a student first
  assert.equal(sharingRefusal({ user: { ...UNVERIFIED, classroom: { student: true, ageBand: '13-17', source: 'roster' } }, kind: 'outsideInvite', emailed: true, cloud: true }).code, 'classroom_blocked')
  // the real wiring: the account's emails are read, and Cloud is the payments switch users.invite reads
  const meteor = readFileSync(new URL('../web/app/server/sharing/email-invites-meteor.js', import.meta.url), 'utf8')
  assert.match(meteor, /projection: \{ _id: 1, classroom: 1, emails: 1 \}/)
  assert.match(meteor, /cloud: \(\) => Meteor\.settings\.public\?\.payments\?\.cloud === true/)
  assert.match(readFileSync(new URL('../web/app/server/team-export/meteor.js', import.meta.url), 'utf8'), /cloud: \(\) => Meteor\.settings\.public\?\.payments\?\.cloud === true/)
})

test('a moved team (team-export transfer): on Cloud an unconfirmed mover confirms without invitations but cannot have them emailed', async () => {
  const users = { mover: { _id: 'mover', emails: [{ address: 'm@example.com', verified: false }] } }
  const calls = []
  const importer = {
    get: async (importId) => ({ _id: importId, state: calls.some((c) => c[0] === 'confirm') ? 'confirmed' : 'pending', move: { actorUserId: 'mover', intoOrgId: null } }),
    confirmMove: async (importId, { invite }) => { calls.push(['confirm', invite]); return { teamId: 't1', merged: false, invited: { sent: invite ? 2 : 0 } } },
    inviteRest: async () => { calls.push(['inviteRest']); return { invited: { sent: 2 } } },
    inviteAddress: async (_id, email) => { calls.push(['inviteAddress', email]); return { outcome: 'sent' } },
  }
  const transfer = (cloud) => createTeamTransfer({
    exporter: {}, importer, tickets: {}, loadUser: async (id) => users[id], isTeamAdmin: async () => false, isServerAdmin: async () => false,
    instance: { origin: 'https://app.example', name: 'Test' }, cloud: () => cloud,
  })
  const cloud = transfer(true)
  await assert.rejects(cloud.confirmMove('mover', 'imp1', { invite: true }), (e) => e.status === 403 && e.code === 'unverified' && e.message === UNVERIFIED_REFUSALS.invite)
  assert.deepEqual(calls, [], 'refused before the move is confirmed')
  assert.equal((await cloud.confirmMove('mover', 'imp1', { invite: false })).teamId, 't1')
  await assert.rejects(cloud.inviteMoved('mover', 'imp1'), (e) => e.code === 'unverified')
  await assert.rejects(cloud.inviteMoved('mover', 'imp1', { email: 'x@example.com' }), (e) => e.code === 'unverified')
  assert.deepEqual(calls, [['confirm', false]])
  users.mover.emails[0].verified = true
  assert.equal((await cloud.inviteMoved('mover', 'imp1')).invited.sent, 2)
  // a self-hosted server: unconfirmed movers invite as before
  users.mover.emails[0].verified = false
  assert.equal((await transfer(false).inviteMoved('mover', 'imp1', { email: 'x@example.com' })).outcome, 'sent')
  assert.deepEqual(calls.slice(1), [['inviteRest'], ['inviteAddress', 'x@example.com']])
})

test('the mail says the whole name its sender gave themselves, not the ten letters a menu has room for', () => {
  const real = readFileSync(new URL('../web/app/server/sharing/email-invites-meteor.js', import.meta.url), 'utf8')
  assert.match(real, /user\.isAnonymous !== true \? shownName\(user\) : ''/)
  assert.doesNotMatch(real, /shortName/)
  const name = shownName({ profile: { firstName: 'Ada-Marie', lastName: "O'Neil Jr." } })
  assert.equal(slateInviteMail({ inviterName: name, slateName: 'Q4.2 plan', role: 'read', url: 'https://app.example/s' }).subject, `Ada-Marie O'Neil Jr. invited you to "Q4.2 plan" on Slatebox`)
})
