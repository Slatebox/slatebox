// Presenting a slate live, for agents (web/app/server/actions/presentations-live.mjs): start, move, end
// and read a live session through the registry, over the same core as the person's Present to everyone
// here (server/methods/live-presentation.mjs), with the person's rule (only an editor leads) and the
// token's own (its scope, the slates it may reach).
import assert from 'node:assert/strict'
import test from 'node:test'
import { createRegistry } from '../web/app/server/actions/registry.mjs'
import liveActions, { liveDeckFrom } from '../web/app/server/actions/presentations-live.mjs'
import { TOOL_ONLY_TOOLSETS } from '../web/app/server/actions/client-render.mjs'
import { boundActions } from '../web/app/server/actions/exec-binding.mjs'
import { ACTION_AUDIT } from '../web/app/server/audit/action-specs.mjs'

const SCOPES = ['slates:read', 'slates:write']
const agent = (userId, scopes = SCOPES) => ({ kind: 'agent', userId, tokenId: 'token-' + userId, tokenName: 'Presenter', scopes })

// One slate, its owner (who edits it), a viewer (who reads it) and a stranger. The boards collection does
// what the core asks of Mongo: a guarded findOneAndUpdate on the live session.
function world() {
  let clock = 1_000_000
  const now = () => clock
  const slate = { _id: 's1', shareId: 'share1', userId: 'owner', orgId: null, nodes: [{ options: { id: 'a' } }, { options: { id: 'b' } }], options: { isPrivate: true } }
  const readers = new Set(['owner', 'viewer'])
  const editors = new Set(['owner'])
  const at = (doc, path) => path.split('.').reduce((value, key) => value?.[key], doc)
  const boards = {
    async findOneAndUpdate(selector, update) {
      for (const [key, value] of Object.entries(selector)) {
        if (key === '$expr') { if (!(slate.livePresentation?.expiresAt > clock)) return null; continue }
        if (key === 'livePresentation') { if (JSON.stringify(slate.livePresentation ?? null) !== JSON.stringify(value)) return null; continue }
        if ((at(slate, key) ?? null) !== value) return null
      }
      if (update.$unset) delete slate.livePresentation
      for (const [key, value] of Object.entries(update.$set || {})) {
        if (key === 'livePresentation') slate.livePresentation = structuredClone(value)
        else slate.livePresentation[key.split('.')[1]] = value
      }
      for (const [key, value] of Object.entries(update.$max || {})) {
        const field = key.split('.')[1]
        slate.livePresentation[field] = Math.max(slate.livePresentation[field], value)
      }
      return { livePresentation: structuredClone(slate.livePresentation) }
    },
  }
  const resolve = async (shareId, userId) => (shareId === 'share1' && readers.has(userId)
    ? { slateBase: slate, accessLevel: editors.has(userId) ? 'edit' : 'view', canEdit: editors.has(userId) } : null)
  const deck = { _id: 'p1', userId: 'owner', name: 'Plan', viewpoints: [{ nodeIds: ['a'], narrative: 'First', duration: 3000 }, { nodeIds: ['b'], narrative: 'Second' }] }
  const deps = {
    liveSessions: { boards, resolve },
    // the token's slate rule: what its person may read (and, to write, edit)
    authorizeTokenForSlate: async (token, shareId, write) => {
      const access = await resolve(shareId, token.userId)
      const authorized = Boolean(access && (!write || access.canEdit))
      return { slate: shareId === 'share1' ? slate : null, authorized, access: { role: access?.accessLevel || null, canEdit: Boolean(access?.canEdit) } }
    },
    latestPresentation: async (shareId, userId) => (userId === 'owner' ? deck : null),
    publishedPresentation: async () => null,
  }
  const registry = createRegistry({ actions: liveActions, scopes: SCOPES, deps, now, logFailure: () => {} })
  return { registry, slate, tick: (ms) => { clock += ms } }
}

test('the live actions: agent HTTP routes and tools of their own, writes that declare idempotency, honest flags, an activity log spec', () => {
  const byId = Object.fromEntries(liveActions.map((a) => [a.id, a]))
  assert.deepEqual(Object.keys(byId), ['presentations.live.start', 'presentations.live.move', 'presentations.live.end', 'presentations.live.get'])
  for (const action of liveActions) {
    assert.deepEqual(action.principals, ['agent'], action.id)
    assert.ok(action.mounts.http && !action.mounts.ddp, `${action.id}: the person's page keeps its Meteor methods`)
    assert.ok(action.tool?.name, action.id)
    assert.equal(action.toolset, 'presenting')
    assert.equal(action.destructive, false, `${action.id}: presenting removes nothing`)
    if (action.kind === 'write') {
      assert.equal(action.idempotency, 'optional', `${action.id}: a bound write declares idempotency (the server refuses to start otherwise)`)
      assert.equal(action.scope, 'slates:write')
      assert.ok(action.audit || ACTION_AUDIT[action.id], `${action.id}: an activity log spec`)
    } else assert.equal(action.scope, 'slates:read')
  }
  assert.ok(TOOL_ONLY_TOOLSETS.includes('presenting'))
  assert.deepEqual(boundActions({ list: () => liveActions }).map((a) => a.id), Object.keys(byId), 'every one is an exec client method')
})

test('an agent presents its person\'s slate live: start, move, keep, read and end, as the person\'s page does', async () => {
  const { registry, slate, tick } = world()
  const owner = agent('owner')
  const started = (await registry.run(owner, 'presentations.live.start', { shareId: 'share1' })).body
  assert.match(started.controlKey, /^[a-f0-9]{64}$/)
  assert.deepEqual([started.step, started.revision, started.steps], [-1, 0, 2])
  assert.deepEqual(slate.livePresentation.deck.viewpoints.map((v) => v.narrative), ['First', 'Second'], 'followers get the presentation\'s steps')
  assert.ok(!JSON.stringify(slate.livePresentation).includes(started.controlKey), 'the slate never stores the key')
  const lead = { shareId: 'share1', sessionId: started.sessionId, controlKey: started.controlKey }
  const moved = (await registry.run(owner, 'presentations.live.move', { ...lead, revision: 0, step: 1 })).body
  assert.deepEqual([moved.step, moved.revision], [1, 1])
  tick(60_000)
  const kept = (await registry.run(owner, 'presentations.live.move', { ...lead, revision: 1, step: 1 })).body
  assert.equal(kept.revision, 1, 'the same step keeps the session without a new revision')
  assert.ok(kept.expiresAt > moved.expiresAt)
  // a viewer's agent reads where everyone is, never the key
  const read = (await registry.run(agent('viewer'), 'presentations.live.get', { shareId: 'share1' })).body
  assert.deepEqual([read.live.step, read.live.steps, read.live.name], [1, 2, 'Plan'])
  assert.ok(!('controlKey' in read.live))
  await assert.rejects(registry.run(owner, 'presentations.live.move', { ...lead, revision: 1, step: 5 }), { status: 400, code: 'invalid_step' })
  // someone else already presents it
  await assert.rejects(registry.run(owner, 'presentations.live.start', { shareId: 'share1' }), { status: 409, code: 'already_presenting' })
  assert.equal((await registry.run(owner, 'presentations.live.end', { ...lead, revision: 1 })).body.ended, true)
  assert.equal(slate.livePresentation, undefined)
  assert.deepEqual((await registry.run(owner, 'presentations.live.get', { shareId: 'share1' })).body, { live: null })
})

test('refused: a token without slates:write, a viewer\'s agent, a stranger\'s agent, a wrong key, a lapsed session', async () => {
  const { registry, slate, tick } = world()
  await assert.rejects(registry.run(agent('owner', ['slates:read']), 'presentations.live.start', { shareId: 'share1' }), { status: 403, code: 'insufficient_scope' })
  // who may only read the slate may not lead it (the person's rule: only an editor presents)
  await assert.rejects(registry.run(agent('viewer'), 'presentations.live.start', { shareId: 'share1' }), (error) => error.status === 403)
  await assert.rejects(registry.run(agent('stranger'), 'presentations.live.get', { shareId: 'share1' }), (error) => error.status === 403 || error.status === 404)
  assert.equal(slate.livePresentation, undefined, 'nothing started')
  const started = (await registry.run(agent('owner'), 'presentations.live.start', { shareId: 'share1' })).body
  const lead = { shareId: 'share1', sessionId: started.sessionId, revision: 0 }
  // another key (the person's own page, or another agent) cannot move or end the agent's session
  await assert.rejects(registry.run(agent('owner'), 'presentations.live.end', { ...lead, controlKey: 'f'.repeat(64) }), { status: 409, code: 'stale_session' })
  tick(130_000)
  await assert.rejects(registry.run(agent('owner'), 'presentations.live.move', { ...lead, controlKey: started.controlKey, step: 0 }), { status: 409, code: 'stale_session' })
})

test('a slate with no presentation is not presented live; the deck followers get is the presentation\'s steps and look', async () => {
  const registryNoDeck = createRegistry({
    actions: liveActions, scopes: SCOPES, logFailure: () => {},
    deps: { latestPresentation: async () => null, publishedPresentation: async () => null,
      authorizeTokenForSlate: async () => ({ slate: { shareId: 'share1', userId: 'owner' }, authorized: true }), liveSessions: { boards: {}, resolve: async () => null } },
  })
  await assert.rejects(registryNoDeck.run(agent('owner'), 'presentations.live.start', { shareId: 'share1' }), { status: 404, code: 'not_found' })
  const deck = liveDeckFrom({ name: 'N', style: { id: 'calm' }, direction: { steps: [] }, viewpoints: [{ nodeIds: 'a', narrative: 'One', duration: 900 }, { nodeIds: ['b', 7] }] })
  assert.deepEqual(deck, { name: 'N', viewpoints: [{ nodeIds: ['a'], narrative: 'One', duration: 900 }, { nodeIds: ['b'], narrative: '' }], style: { id: 'calm' }, direction: { steps: [] } })
  assert.deepEqual(liveDeckFrom({ viewpoints: [] }), { name: '', viewpoints: [] }, 'no look without both a style and a direction')
})
