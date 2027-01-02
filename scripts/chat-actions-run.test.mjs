// Ask Slatebox's card runner (web/app/server/chat-actions/run.mjs): a card's button runs the registry's own action as
// the person who pressed it, as their session where a person may call it, else as their own first-party agent for
// that click holding only that action's scope; only the actions the cards name; guests only what guests may.
import assert from 'node:assert/strict'
import test from 'node:test'
import { chatPrincipal, createChatActionRunner } from '../web/app/server/chat-actions/run.mjs'
import { createAppRegistry } from '../web/app/server/actions/index.mjs'
import { CARD_ACTIONS } from '../web/app/imports/api/common/chat-intents/share-present-cards.mjs'
import { isToken, keptTeam } from '../web/app/server/teams/own-team.mjs'
import { isOutsideClient } from '../web/app/server/agent-policy/hooks.mjs'

const SCOPES = ['slates:read', 'slates:write', 'slates:share', 'live:read']
const ana = { _id: 'ana' }

function fakeRegistry() {
  const real = createAppRegistry()
  const runs = []
  return {
    runs,
    get: (id) => real.get(id),
    run: async (principal, id, input, options) => { runs.push({ principal, id, input, options }); return { status: 200, body: { ok: true, id } } },
  }
}

test('a person may call it: it runs as their session; only a token may: their own agent with that one scope', () => {
  const registry = createAppRegistry()
  const asPerson = chatPrincipal(registry.get('rooms.open'), { user: ana, connectionId: 'c1', scopes: SCOPES })
  assert.equal(asPerson.kind, 'person')
  const asAgent = chatPrincipal(registry.get('slates.issueInvite'), { user: ana, connectionId: 'c1', scopes: SCOPES })
  assert.deepEqual([asAgent.kind, asAgent.userId, asAgent.tokenId, asAgent.scopes], ['agent', 'ana', 'chat:c1', ['slates:share']])
  // the app's own conversation: a team's outside-clients policy is not about it
  assert.equal(isOutsideClient(asAgent), false)
  assert.deepEqual(chatPrincipal(registry.get('presentations.live.start'), { user: ana, connectionId: 'c1', scopes: SCOPES }).scopes, ['slates:write'])
})

test('guests: only what a guest may; never a token\'s action', () => {
  const registry = createAppRegistry()
  const guest = { _id: 'g', isAnonymous: true }
  assert.equal(chatPrincipal(registry.get('invites.protect'), { user: guest, scopes: SCOPES }).kind, 'guest')
  assert.throws(() => chatPrincipal(registry.get('slates.issueInvite'), { user: guest, scopes: SCOPES }), (e) => e.code === 'registration_required')
  assert.throws(() => chatPrincipal(registry.get('rooms.open'), { user: null, scopes: SCOPES }), (e) => e.status === 401)
})

test('a guest may have a presentation of a slate that is there, as the Present button makes; of a topic, and every other action, as before', async () => {
  const registry = fakeRegistry(), guest = { _id: 'g', isAnonymous: true }
  const run = createChatActionRunner({ registry, allowed: CARD_ACTIONS, scopes: SCOPES, currentInvite: async () => null, newKey: () => 'chat-new' })
  await run({ user: guest, connectionId: 'c1', actionId: 'presentations.create', input: { shareId: 's', brief: 'volcanoes' } })
  const [{ principal, id, input }] = registry.runs
  assert.deepEqual([id, input.shareId, principal.kind, principal.userId, principal.tokenId, principal.scopes], ['presentations.create', 's', 'agent', 'g', 'chat:c1', ['slates:write']])
  // a click, never a token: a token of a guest's account may not act at all (teams/own-team.mjs accountActs)
  assert.deepEqual([isToken(principal), keptTeam(principal)], [false, undefined])
  for (const given of [{ topic: 'volcanoes' }, { outline: 'a\n- b\n- c' }, { shareId: 's', topic: 'volcanoes' }, { shareId: 7 }, {}])
    await assert.rejects(run({ user: guest, actionId: 'presentations.create', input: given }), (e) => e.code === 'registration_required', JSON.stringify(given))
  for (const actionId of ['slates.issueInvite', 'presentations.live.start', 'presentations.coach.keep', 'presentations.setLift'])
    await assert.rejects(run({ user: guest, actionId, input: { shareId: 's' } }), (e) => e.code === 'registration_required', actionId)
  assert.equal(registry.runs.length, 1)
})

test('only the cards\' actions run here, with a key per press for a write', async () => {
  const registry = fakeRegistry()
  const run = createChatActionRunner({ registry, allowed: CARD_ACTIONS, scopes: SCOPES, currentInvite: async () => null, newKey: () => 'chat-new' })
  await assert.rejects(run({ user: ana, actionId: 'slates.delete', input: { shareId: 's' } }), (e) => e.status === 403)
  await assert.rejects(run({ user: ana, actionId: 'apiTokens.create', input: {} }), (e) => e.status === 403)
  await run({ user: ana, connectionId: 'c1', actionId: 'slates.issueInvite', input: { shareId: 's', role: 'read' }, idempotencyKey: 'chat-abc' })
  await run({ user: ana, connectionId: 'c1', actionId: 'huddle.link', input: { shareId: 's' } })
  assert.deepEqual(registry.runs.map((r) => [r.id, r.options.idempotencyKey ?? null]), [['slates.issueInvite', 'chat-abc'], ['huddle.link', null]])
})

test('"withdraw the link" names no invitation: the slate\'s current one is filled in, or it says why not', async () => {
  const registry = fakeRegistry()
  const links = { s1: { inviteId: 'a'.repeat(32) }, pub: { public: true } }
  const run = createChatActionRunner({ registry, allowed: CARD_ACTIONS, scopes: SCOPES, currentInvite: async (shareId) => links[shareId] || null, newKey: () => 'chat-new' })
  await run({ user: ana, actionId: 'slates.revokeInvite', input: { shareId: 's1' } })
  assert.deepEqual(registry.runs[0].input, { shareId: 's1', inviteId: 'a'.repeat(32) })
  assert.equal(registry.runs[0].options.idempotencyKey, 'chat-new')
  await assert.rejects(run({ user: ana, actionId: 'slates.revokeInvite', input: { shareId: 'pub' } }), (e) => e.code === 'public_slate')
  await assert.rejects(run({ user: ana, actionId: 'slates.revokeInvite', input: { shareId: 'none' } }), (e) => e.code === 'no_link')
})

// fun P2-6 (2026-12-13): the Withdraw link button names its invitation; the public check runs for it too, and the
// result says the slate is still public so the card can say so.
test('Withdraw link with its invitation on a public slate: the link goes and the result says the slate is still public', async () => {
  const registry = fakeRegistry()
  const links = { pub: { public: true }, s1: { inviteId: 'a'.repeat(32) } }
  const asked = []
  const run = createChatActionRunner({ registry, allowed: CARD_ACTIONS, scopes: SCOPES, currentInvite: async (shareId, userId) => { asked.push([shareId, userId]); return links[shareId] || null }, newKey: () => 'chat-new' })
  const out = await run({ user: ana, actionId: 'slates.revokeInvite', input: { shareId: 'pub', inviteId: 'b'.repeat(32) } })
  assert.deepEqual(registry.runs[0].input, { shareId: 'pub', inviteId: 'b'.repeat(32) })
  assert.equal(out.public, true)
  assert.deepEqual(asked, [['pub', 'ana']])
  // a slate that is not public: no flag
  const closed = await run({ user: ana, actionId: 'slates.revokeInvite', input: { shareId: 's1', inviteId: 'a'.repeat(32) } })
  assert.equal(closed.public, undefined)
  // other actions never look
  await run({ user: ana, connectionId: 'c1', actionId: 'slates.issueInvite', input: { shareId: 'pub', role: 'read' } })
  assert.equal(asked.length, 2)
})
