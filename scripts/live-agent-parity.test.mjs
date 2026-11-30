// Slatebox Live for agents (agent parity, 2026-11-30): a person's agent, with a token they gave live:read, sees what
// they see of call listening (whether it may start, the month's minutes, the calls it listened to and their kept
// transcripts, their recent Zoom meetings); with live:write and slates:write it turns a past Zoom meeting into a slate,
// recorded in the activity log as the agent. Starting to listen, steering, undoing and opting someone out stay the
// person's own in the app. Run: node --import ./scripts/enterprise-resolve.mjs --test scripts/live-agent-parity.test.mjs
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createAppRegistry } from '../web/app/server/actions/index.mjs'
import { liveActions } from '../enterprise/server/live/actions.mjs'
import { createTranscriptService } from '../enterprise/server/live/transcripts.mjs'
import { createZoomImport } from '../enterprise/server/live/zoom/import.mjs'
import { API_TOKEN_SCOPES, ENTERPRISE_ONLY_SCOPES } from '../web/app/server/api-token-core.mjs'
import { tokenPermissions } from '../web/app/imports/api/common/token-permissions.mjs'
import { serve } from './action-test-stores.mjs'
import { memoryCollection } from './exec-test-world.mjs'

const ROUTES = {
  'live.status': ['GET', '/live/status', 'live:read'],
  'live.usage': ['GET', '/live/usage', 'live:read'],
  'live.sessions.list': ['GET', '/live/sessions', 'live:read'],
  'live.transcript.get': ['GET', '/live/sessions/{sessionId}/transcript', 'live:read'],
  'live.zoom.importReady': ['GET', '/live/zoom/import-ready', 'live:read'],
  'live.zoom.meetings': ['GET', '/live/zoom/meetings', 'live:read'],
  'live.zoom.import': ['POST', '/live/zoom/import', 'live:write'],
}
const agent = (scopes) => ({ kind: 'agent', userId: 'ana', tokenId: 't1', tokenName: 'Claude', scopes })

test('live:read and live:write are token scopes with words; each Live action an agent may call has a route and the scope', () => {
  for (const scope of ['live:read', 'live:write']) {
    assert.ok(API_TOKEN_SCOPES.includes(scope) && ENTERPRISE_ONLY_SCOPES.includes(scope), scope)
    assert.ok(tokenPermissions.find((item) => item.scope === scope)?.explain, scope)
  }
  const registry = createAppRegistry({ extraActions: liveActions(() => ({})) })
  for (const [id, [method, path, scope]] of Object.entries(ROUTES)) {
    const action = registry.get(id)
    assert.ok(action.principals.includes('agent'), id)
    assert.deepEqual([action.mounts.http.method, action.mounts.http.path, action.scope], [method, path, scope], id)
    assert.equal(action.mounts.ddp, true, `${id}: the app's own calls are unchanged`)
  }
  const importing = registry.get('live.zoom.import')
  assert.deepEqual([importing.alsoScopes, importing.idempotency, importing.openWorld, importing.destructive], [['slates:write'], 'optional', true, false])
  // the person's own, in the app: starting to listen, steering it, undoing, opting someone out, settings, deleting a transcript
  for (const id of ['live.open', 'live.instruct', 'live.undo', 'live.undoAll', 'live.catchUp', 'live.optOut', 'live.me.set', 'live.team.set', 'live.admin.set', 'live.transcript.delete', 'live.zoom.prepare', 'live.zoom.stop'])
    assert.equal(registry.get(id).principals.includes('agent'), false, id)
})

test('over HTTP: an agent with live:read reads as its person; without the scope, or importing without slates:write, refused before anything runs', async (t) => {
  const calls = []
  const service = {
    status: async (p) => { calls.push(['status', p.kind, p.userId]); return { available: true, plan: 'pro', minutesLeft: 100, minutesPerMonth: 600, zoom: { rtms: false, panel: true, import: true } } },
    usage: async (p) => { calls.push(['usage', p.kind]); return { month: '2026-11', plan: 'pro', metered: true, minutesUsed: 500, minutesLeft: 100 } },
    transcripts: { list: async (p) => { calls.push(['sessions', p.kind]); return { sessions: [] } } },
    zoom: { importMeeting: async (p, i) => { calls.push(['import', p.kind, i.shareId]); return { ok: true, sessionId: 's1', updates: 3, recap: true, topic: 'Standup', minutes: 15, shareId: i.shareId, from: 'transcript' } } },
  }
  const registry = createAppRegistry({ extraActions: liveActions(() => service) })
  let who = agent(['live:read'])
  const call = await serve(t, registry, async () => who)
  assert.equal((await call('/api/v1/live/status', { token: 'x' })).body.minutesLeft, 100)
  assert.equal((await call('/api/v1/live/usage', { token: 'x' })).body.minutesUsed, 500)
  assert.deepEqual((await call('/api/v1/live/sessions', { token: 'x' })).body.sessions, [])
  assert.deepEqual(calls, [['status', 'agent', 'ana'], ['usage', 'agent'], ['sessions', 'agent']])
  who = agent(['slates:read', 'slates:write'])
  const noScope = await call('/api/v1/live/status', { token: 'x' })
  assert.deepEqual([noScope.status, noScope.body.error.code, noScope.body.error.details.requiredScope], [403, 'insufficient_scope', 'live:read'])
  who = agent(['live:read', 'live:write'])
  const noSlates = await call('/api/v1/live/zoom/import', { token: 'x', method: 'POST', body: { shareId: 'board1' } })
  assert.equal(noSlates.status, 403)
  assert.equal(calls.some(([name]) => name === 'import'), false, 'nothing read from Zoom')
  who = agent(['live:write', 'slates:write'])
  const made = await call('/api/v1/live/zoom/import', { token: 'x', method: 'POST', body: { shareId: 'board1' } })
  assert.deepEqual([made.status, made.body.updates], [200, 3])
  // the app's socket ticket is never a token's
  assert.equal((await call('/api/v1/live/open', { token: 'x', method: 'POST', body: {} })).status, 404)
})

test('the transcripts service: an agent sees its person\'s calls and transcripts, never another\'s; a guest nothing', async () => {
  const sessions = memoryCollection()
  const transcripts = Object.assign(memoryCollection(), { async countDocuments(query) { return (await this.find(query).toArray()).length } })
  await sessions.insertOne({ _id: 's1', userId: 'ana', slateId: 'sl1', startedAt: new Date(0), source: 'zoom.after' })
  await sessions.insertOne({ _id: 's2', userId: 'bo', slateId: 'sl2', startedAt: new Date(0), source: 'device' })
  await transcripts.insertOne({ _id: 't1', sessionId: 's1', text: 'We ship Friday', speakerLabel: 'Speaker 1', t0: 0, t1: 900, expiresAt: new Date(86400000) })
  const people = { ana: { _id: 'ana' }, bo: { _id: 'bo' } }
  const service = createTranscriptService({ transcripts, sessions, person: async (id) => (people[id] ? { user: people[id] } : null), isTeamAdmin: async () => false })
  assert.deepEqual((await service.list(agent(['live:read']))).sessions.map((row) => row.sessionId ?? row.id), ['s1'])
  assert.deepEqual((await service.get(agent(['live:read']), { sessionId: 's1' })).lines.map((line) => line.text), ['We ship Friday'])
  await assert.rejects(service.get(agent(['live:read']), { sessionId: 's2' }), { code: 'not_found' })
  await assert.rejects(service.list({ kind: 'guest', userId: 'gus' }), { code: 'needs-account' })
})

test('a Zoom meeting brought in by an agent: its person\'s own Zoom and checks, and the activity log names the agent', async () => {
  const audited = []
  const vetted = []
  const zoom = createZoomImport({
    config: () => ({ zoom: { import: true }, allowances: { afterCallWeight: 0.25 } }),
    vet: async (principal, input) => { vetted.push([principal.kind, input.shareId]); return { slate: { _id: 'sl1', shareId: 'board1', name: 'Standup' }, plan: 'pro', allowance: { metered: false }, user: { _id: 'ana' }, org: null } },
    readOwnTools: async (principal) => ({ result: { meeting: { topic: 'Standup', duration: 15 }, lines: [{ speaker: 'Speaker 1', text: 'We ship Friday', t0: 0, t1: 900 }], from: 'transcript' }, account: null }),
    pipeline: { importCall: async () => ({ ok: true, updates: 2, recap: true, windows: 1 }) },
    sessions: { start: async () => {}, end: async () => {} },
    io: {}, links: { link: async () => {} },
    audit: { sessionStarted: (entry) => audited.push(['started', entry.actor]), sessionEnded: (entry) => audited.push(['ended', entry.actor]) },
    newId: (() => { let n = 0; return () => `id${++n}` })(),
  })
  const out = await zoom.importMeeting(agent(['live:write', 'slates:write']), { shareId: 'board1' })
  assert.equal(out.ok, true)
  assert.deepEqual(vetted, [['agent', 'board1']], 'the same plan, switch and edit checks as the person\'s')
  const actor = { kind: 'agent', userId: 'ana', tokenId: 't1', tokenName: 'Claude' }
  assert.deepEqual(audited, [['started', actor], ['ended', actor]])
  await assert.rejects(zoom.meetings({ kind: 'guest', userId: 'gus' }), { code: 'sign-in' })
})

test('an app connected to Slatebox (OAuth) is refused calls, transcripts and Zoom even with live:read and live:write; nothing is read', async (t) => {
  const calls = []
  const service = {
    status: async () => ({ available: true, plan: 'pro', minutesLeft: 100, minutesPerMonth: 600 }),
    transcripts: { list: async () => { calls.push('sessions'); return { sessions: [] } }, get: async () => { calls.push('transcript'); return { sessionId: 's1', lines: [] } } },
    zoom: {
      importReady: async () => { calls.push('importReady'); return { on: true, connected: true } },
      meetings: async () => { calls.push('meetings'); return { meetings: [] } },
      importMeeting: async () => { calls.push('import'); return { ok: true } },
    },
  }
  const registry = createAppRegistry({ extraActions: liveActions(() => service) })
  const app = { ...agent(['live:read', 'live:write', 'slates:write']), oauth: { clientId: 'c1' } }
  const call = await serve(t, registry, async () => app)
  for (const [method, path, body] of [
    ['GET', '/api/v1/live/sessions'], ['GET', '/api/v1/live/sessions/s1/transcript'], ['GET', '/api/v1/live/zoom/import-ready'],
    ['GET', '/api/v1/live/zoom/meetings'], ['POST', '/api/v1/live/zoom/import', { shareId: 'board1' }],
  ]) {
    const refused = await call(path, { token: 'x', method, body })
    assert.deepEqual([refused.status, refused.body.error.code], [403, 'connected_app_refused'], path)
  }
  assert.deepEqual(calls, [], 'nothing read from transcripts or Zoom')
  // whether listening may start says nothing that was said, so an app may ask it
  assert.equal((await call('/api/v1/live/status', { token: 'x' })).status, 200)
})
