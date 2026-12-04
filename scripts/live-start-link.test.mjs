// Slatebox Live's start link (enterprise/server/live/actions.mjs live.startLink): an agent hands the person a link
// that opens Listen to a call on the slate, with whether they may start (live.status's answer). It starts nothing:
// live.open stays the person's own. Run: node --import ./scripts/enterprise-resolve.mjs --test scripts/live-start-link.test.mjs
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createRegistry } from '../web/app/server/actions/registry.mjs'
import { createAppRegistry } from '../web/app/server/actions/index.mjs'
import { boundActions } from '../web/app/server/actions/exec-binding.mjs'
import { liveActions } from '../enterprise/server/live/actions.mjs'
import { API_TOKEN_SCOPES } from '../web/app/server/api-token-core.mjs'

const SCOPES = ['live:read', 'live:write', 'slates:read', 'slates:write']
const agent = (scopes = SCOPES) => ({ kind: 'agent', userId: 'ana', tokenId: 't1', tokenName: 'Claude', scopes })

function world(status) {
  const calls = []
  const service = {
    status: async (p, input) => { calls.push(['status', p.kind, input.shareId]); return status },
    open: async () => { calls.push(['open']); throw new Error('never opened by a link') },
  }
  const registry = createRegistry({ actions: liveActions(() => service), scopes: API_TOKEN_SCOPES, deps: { appOrigin: () => 'https://app.example' }, logFailure: () => {} })
  return { registry, calls }
}

test('entitled: the link to Listen to a call on the slate, and nothing starts', async () => {
  const w = world({ available: true, plan: 'pro', minutesLeft: 240 })
  const { body } = await w.registry.run(agent(), 'live.startLink', { shareId: 'share1' })
  assert.deepEqual(body, { url: 'https://app.example/canvas/share1?live=start', entitled: true, plan: 'pro', minutesLeft: 240, startsOnClick: true })
  assert.deepEqual(w.calls, [['status', 'agent', 'share1']])
  const zoom = (await w.registry.run(agent(), 'live.startLink', { shareId: 'share1', source: 'zoom' })).body
  assert.equal(zoom.url, 'https://app.example/canvas/share1?live=zoom')
})

test('not entitled: the link still opens Live (its upgrade words), with live.status\'s code and sentence unchanged', async () => {
  const w = world({ available: false, plan: null, code: 'needs-plan', message: 'Listening to calls comes with Slatebox Pro.' })
  const { body } = await w.registry.run(agent(), 'live.startLink', { shareId: 'share1' })
  assert.equal(body.entitled, false)
  assert.equal(body.code, 'needs-plan')
  assert.equal(body.message, 'Listening to calls comes with Slatebox Pro.')
  assert.equal(body.url, 'https://app.example/canvas/share1?live=start')
})

test('a token needs live:read; live.open stays the person\'s own', async () => {
  const w = world({ available: true })
  await assert.rejects(w.registry.run(agent(['slates:read']), 'live.startLink', { shareId: 'share1' }), (e) => e.code === 'insufficient_scope')
  await assert.rejects(w.registry.run(agent(), 'live.open', { shareId: 'share1', source: 'tab', toldAt: new Date().toISOString() }), (e) => e.status === 403)
  assert.deepEqual(w.calls, [])
})

test('exec binding: live.startLink is a client method and the MCP tool live_start_link', () => {
  const registry = createAppRegistry({ extraActions: liveActions(() => ({})) })
  const action = boundActions(registry).find((a) => a.id === 'live.startLink')
  assert.ok(action)
  assert.deepEqual([action.tool.name, action.mounts.http.path, action.scope, action.kind], ['live_start_link', '/live/start-link', 'live:read', 'read'])
  assert.ok(!boundActions(registry).some((a) => a.id === 'live.open'))
})
