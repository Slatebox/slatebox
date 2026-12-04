// The huddle's link (web/app/server/huddle/link.mjs, actions/huddle-link.mjs): one call per slate is reused (the link
// reports the open call and never makes one: no Daily room is asked for, so an agent cannot spend calls), asking again
// and again is held to a per-slate hourly quota, nobody is joined, and only someone who can open the slate gets it.
import assert from 'node:assert/strict'
import test from 'node:test'
import { createRegistry } from '../web/app/server/actions/registry.mjs'
import huddleLinkActions from '../web/app/server/actions/huddle-link.mjs'
import { boundActions } from '../web/app/server/actions/exec-binding.mjs'
import { createAppRegistry } from '../web/app/server/actions/index.mjs'
import { createHuddleLinks, HUDDLE_LINK_LIMITS } from '../web/app/server/huddle/link.mjs'

const SCOPES = ['slates:read', 'slates:write']
const agent = (userId, scopes = SCOPES) => ({ kind: 'agent', userId, tokenId: 'tok-' + userId, tokenName: 'Claude', scopes })
const person = (userId) => ({ kind: 'person', userId, tokenId: null, tokenName: null, scopes: SCOPES })

function world({ calls = [], configured = null } = {}) {
  const clock = 5_000_000
  const counts = new Map()
  const reads = []
  const quota = {
    async take(key, windows) {
      const n = (counts.get(key) || 0) + 1
      counts.set(key, n)
      return n > windows[0].count ? { allowed: false, retryAfter: 60 } : { allowed: true }
    },
  }
  const slate = { _id: 's1', shareId: 'share1', userId: 'owner' }
  const readers = new Set(['owner', 'viewer'])
  // the only thing the link may ask of calls is to read the open one: there is no create here to call
  const links = createHuddleLinks({
    openCall: async (shareId, at) => { reads.push(shareId); return calls.find((c) => c.shareId === shareId && c.state === 'open') || null },
    configured: () => configured,
    quota,
    appOrigin: () => 'https://app.example',
    now: () => clock,
  })
  const deps = {
    huddleLinks: links,
    authorizeTokenForSlate: async (token, shareId) => ({ slate: shareId === 'share1' ? slate : null, authorized: shareId === 'share1' && readers.has(token.userId), access: {} }),
  }
  const registry = createRegistry({ actions: huddleLinkActions, scopes: SCOPES, deps, now: () => clock, logFailure: () => {} })
  return { registry, reads, calls }
}

test('no call yet: the slate\'s Join call link, and nothing is started', async () => {
  const w = world()
  const { body } = await w.registry.run(agent('owner'), 'huddle.link', { shareId: 'share1' })
  assert.deepEqual(body, { available: true, shareId: 'share1', url: 'https://app.example/canvas/share1?huddle=join', open: false, mode: null, people: 0, joinsOnClick: true })
  assert.equal(w.calls.length, 0)
})

test('one call per slate: an open call is reported and the same link joins it, asked as often as you like', async () => {
  const call = { shareId: 'share1', state: 'open', mode: 'video', participants: ['a', 'b'], provider: 'slatebox', roomExpAt: 9_000_000 }
  const w = world({ calls: [call] })
  const first = (await w.registry.run(agent('owner'), 'huddle.link', { shareId: 'share1' })).body
  const again = (await w.registry.run(person('viewer'), 'huddle.link', { shareId: 'share1' })).body
  assert.equal(first.url, again.url)
  assert.deepEqual([first.open, first.mode, first.people], [true, 'video', 2])
  assert.equal(w.calls.length, 1, 'no second call')
  // a room past its window is not offered as on
  call.roomExpAt = 1
  assert.equal((await w.registry.run(agent('owner'), 'huddle.link', { shareId: 'share1' })).body.open, false)
})

test('rate limit: past the hourly quota on a slate it refuses with 429 and a retry', async () => {
  const w = world()
  for (let i = 0; i < HUDDLE_LINK_LIMITS.perSlateHour; i += 1) await w.registry.run(agent('owner'), 'huddle.link', { shareId: 'share1' })
  await assert.rejects(w.registry.run(agent('owner'), 'huddle.link', { shareId: 'share1' }), (e) => e.status === 429 && e.code === 'rate_limited' && e.retryAfter === 60)
  // the quota is per person and slate: someone else still gets it
  assert.equal((await w.registry.run(agent('viewer'), 'huddle.link', { shareId: 'share1' })).body.available, true)
})

test('a server with no calls says so; someone who cannot open the slate learns nothing', async () => {
  const off = world({ configured: 'selfhost' })
  const { body } = await off.registry.run(agent('owner'), 'huddle.link', { shareId: 'share1' })
  assert.deepEqual([body.available, body.url], [false, null])
  assert.match(body.message, /administrator/)
  const w = world()
  await assert.rejects(w.registry.run(agent('stranger'), 'huddle.link', { shareId: 'share1' }), (e) => e.status === 403)
  await assert.rejects(w.registry.run(agent('owner'), 'huddle.link', { shareId: 'nope' }), (e) => e.status === 404)
  await assert.rejects(w.registry.run(agent('owner', []), 'huddle.link', { shareId: 'share1' }), (e) => e.code === 'insufficient_scope')
  assert.deepEqual(w.reads, [])
})

test('exec binding: huddle.link is a client method and the typed MCP tool get_huddle_link, a read', () => {
  const registry = createAppRegistry()
  const action = boundActions(registry).find((a) => a.id === 'huddle.link')
  assert.ok(action)
  assert.deepEqual([action.kind, action.tool.name, action.mounts.http.method, action.mounts.http.path], ['read', 'get_huddle_link', 'GET', '/slates/{shareId}/huddle'])
  assert.match(action.tool.description, /It starts nothing/)
})
