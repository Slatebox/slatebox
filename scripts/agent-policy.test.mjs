// A team's agent policy (gap build W2.3): what a team's admins let agents do for its members, and every
// place the app asks it. Run: node --import ./scripts/enterprise-resolve.mjs --test scripts/agent-policy.test.mjs
import assert from 'node:assert/strict'
import { afterEach, test } from 'node:test'
import { decide, DEFAULT_POLICY, normalizePolicy, PolicyInputError, POLICY_WORDS, readPolicy, serverEntry } from '../enterprise/common/agent-policy.mjs'
import { createAgentPolicyService, PLAN_WORDS } from '../enterprise/server/agent-policy/service.mjs'
import { agentPolicyActions } from '../enterprise/server/agent-policy/actions.mjs'
import { createConnectorService } from '../enterprise/server/service.mjs'
import { agentPolicyRefusal, isOutsideClient, policyFeatureOf, POLICY_UNREADABLE, promptWords, providerOfRoute, setAgentPolicy, workshopRoute } from '../web/app/server/agent-policy/hooks.mjs'
import { imagePolicyRefusal } from '../web/app/server/agent-policy/images.mjs'
import { createVoiceOpen } from '../web/app/server/voice/open.mjs'
import { readFileSync } from 'node:fs'
import { createRegistry, defineAction } from '../web/app/server/actions/registry.mjs'
import { buildEntry, describeEntry } from '../web/app/server/audit/events.mjs'
import { teamSecurityOn } from '../web/app/imports/api/common/team-security.mjs'

afterEach(() => setAgentPolicy(null))

const refusedWith = async (promise, code) => {
  await assert.rejects(promise, (error) => {
    assert.equal(error.code, code, `${error.code}: ${error.message}`)
    return true
  })
}

// ---------- the policy itself ----------

test('a team with no policy refuses nothing', () => {
  for (const ask of [{ feature: 'agent' }, { feature: 'voice' }, { feature: 'outsideClients' }, { server: 'https://mcp.example.com/mcp' }, { provider: 'openai', text: 'anything at all' }])
    assert.equal(decide(null, ask), null)
  assert.deepEqual(readPolicy(undefined), normalizePolicy({}))
  assert.equal(normalizePolicy({}).outsideClients, DEFAULT_POLICY.outsideClients)
})

test('each agent switch refuses its own feature with words that say who can turn it on', () => {
  for (const key of ['agent', 'presentations', 'voice', 'outsideAgents']) {
    const answer = decide({ [key]: false }, { feature: key })
    assert.equal(answer.rule, key)
    assert.equal(answer.reason, POLICY_WORDS[key])
    assert.match(answer.reason, /team admin/)
    // the other switches are untouched
    for (const other of ['agent', 'presentations', 'voice', 'outsideAgents'].filter((k) => k !== key)) assert.equal(decide({ [key]: false }, { feature: other }), null)
  }
})

test('outside agents: off refuses every server; "only" allows listed hosts, addresses and native integrations', () => {
  assert.equal(decide({ outsideAgents: false }, { server: 'https://mcp.linear.app/mcp' }).rule, 'outsideAgents')
  const policy = { servers: { only: true, allowed: ['mcp.linear.app', 'https://api.example.com/team/mcp', 'google'] } }
  assert.equal(decide(policy, { server: 'https://mcp.linear.app/mcp' }), null)
  assert.equal(decide(policy, { server: 'https://api.example.com/team/mcp' }), null)
  assert.equal(decide(policy, { server: 'https://api.example.com/team/mcp/sse' }), null)
  assert.equal(decide(policy, { server: 'google://drive' }), null)
  const refused = decide(policy, { server: 'https://api.example.com/other/mcp' })
  assert.equal(refused.rule, 'server')
  assert.match(refused.reason, /api\.example\.com/)
  assert.equal(decide(policy, { server: 'https://evil.mcp.linear.app.example/mcp' }).rule, 'server', 'a host is matched exactly, never by suffix')
  assert.equal(decide(policy, { server: 'slack://workspace' }).rule, 'server')
  // without "only" the list is kept but anything goes
  assert.equal(decide({ servers: { only: false, allowed: ['mcp.linear.app'] } }, { server: 'https://other.example/mcp' }), null)
})

test('tokens kept to reading; providers; blocked phrases match whole words in any case', () => {
  assert.equal(decide({ outsideClients: 'read' }, { feature: 'outsideClients' }).rule, 'outsideClients')
  assert.equal(decide({ outsideClients: 'write' }, { feature: 'outsideClients' }), null)
  assert.equal(decide({ providers: ['anthropic'] }, { provider: 'openai' }).rule, 'provider')
  assert.equal(decide({ providers: ['anthropic'] }, { provider: 'anthropic' }), null)
  assert.equal(decide({ providers: ['anthropic'] }, { text: 'no provider named' }), null, 'a request with no route is not refused for its provider')
  const phrases = { phrases: ['Project Falcon', 'payroll'] }
  assert.equal(decide(phrases, { text: 'Map out PROJECT   falcon, please!' }).rule, 'phrase')
  assert.equal(decide(phrases, { text: 'Summarize the payroll.' }).rule, 'phrase')
  assert.equal(decide(phrases, { text: 'Project falconry and payrolls are fine' }), null, 'whole words only')
  assert.doesNotMatch(decide(phrases, { text: 'payroll' }).reason, /payroll/i, 'the refusal never repeats the blocked words')
})

test('normalizing: limits, unknown providers, bad addresses and wrong types are refused with plain words', () => {
  const bad = [
    [{ agent: 'no' }, 'agent'],
    [{ outsideClients: 'propose' }, 'outsideClients'],
    [{ providers: ['skynet'] }, 'providers'],
    [{ servers: { only: true, allowed: ['http://insecure.example'] } }, 'servers.allowed'],
    [{ servers: { only: true, allowed: ['https://user:pw@x.example'] } }, 'servers.allowed'],
    [{ phrases: ['a'] }, 'phrases'],
    [{ phrases: Array.from({ length: 51 }, (_, i) => `word${i}`) }, 'phrases'],
    [[], null],
  ]
  for (const [input, field] of bad) assert.throws(() => normalizePolicy(input), (error) => error instanceof PolicyInputError && error.field === field, JSON.stringify(input))
  const kept = normalizePolicy({ servers: { only: true, allowed: ['MCP.Linear.App', 'mcp.linear.app', 'https://API.example.com/mcp/'] }, phrases: ['  Payroll ', 'payroll'], providers: ['meta', 'meta'] })
  assert.deepEqual(kept.servers.allowed, ['mcp.linear.app', 'https://api.example.com/mcp'])
  assert.deepEqual(kept.phrases, ['payroll'])
  assert.deepEqual(kept.providers, ['meta'])
  assert.equal(serverEntry('slack'), 'slack')
  assert.equal(serverEntry('localhost'), null)
  // a stored policy that no longer reads is the default, never a broken team
  assert.deepEqual(readPolicy({ providers: ['gone'] }), normalizePolicy({}))
})

// ---------- the service: who reads, who changes, the Business switch, the activity log ----------

function makeService({ gate = true, cloud = false, now = { t: 1_000_000 } } = {}) {
  const stored = new Map()
  const entries = []
  const people = {
    owner: { _id: 'owner', orgId: 'teamA', isAdmin: true },
    member: { _id: 'member', orgId: 'teamA', isAdmin: false },
    stranger: { _id: 'stranger', orgId: 'teamB', isAdmin: true },
    loner: { _id: 'loner', orgId: null, isAdmin: false },
  }
  const service = createAgentPolicyService({
    store: { policyOf: async (orgId) => stored.get(orgId) ?? null, save: async (orgId, policy, meta) => stored.set(orgId, { ...policy, updatedAt: meta.at, updatedBy: meta.by }) },
    teamPerson: async (userId) => people[userId] || null,
    orgOf: async (userId) => people[userId]?.orgId || null,
    gateOn: async () => (typeof gate === 'function' ? gate() : gate),
    cloud,
    audit: async (entry, meta) => entries.push({ ...entry, by: meta.userId }),
    now: () => now.t,
  })
  const person = (userId) => ({ kind: 'person', userId })
  const token = (userId, extra = {}) => ({ kind: 'agent', userId, tokenId: `tok_${userId}`, tokenName: 'Claude', scopes: ['ai:admin'], ...extra })
  return { service, stored, entries, person, token, now }
}

test('any member reads the policy; only an admin changes it; another team is not found', async () => {
  const { service, person, entries } = makeService()
  const read = await service.get(person('member'), { orgId: 'teamA' })
  assert.deepEqual(read.policy, normalizePolicy({}))
  assert.equal(read.canChange, false)
  assert.equal((await service.get(person('owner'), { orgId: 'teamA' })).canChange, true)
  await refusedWith(service.get(person('stranger'), { orgId: 'teamA' }), 'not_found')
  await refusedWith(service.set(person('member'), { orgId: 'teamA', policy: { agent: false } }), 'forbidden')
  await refusedWith(service.set(person('owner'), { orgId: 'teamA', policy: { providers: ['skynet'] } }), 'invalid_request')
  const saved = await service.set(person('owner'), { orgId: 'teamA', policy: { voice: false } })
  assert.equal(saved.policy.voice, false)
  assert.equal(saved.policy.agent, true, 'fields left out take their defaults')
  assert.deepEqual(entries.map((e) => [e.action, e.orgId, e.by]), [['team.agentPolicyChanged', 'teamA', 'owner']])
})

test('Business on Slatebox Cloud: without it the policy is read but not changed; with it, changed', async () => {
  let business = false
  const { service, person } = makeService({ cloud: true, gate: () => business })
  const read = await service.get(person('owner'), { orgId: 'teamA' })
  assert.equal(read.available, false)
  assert.equal(read.canChange, false)
  assert.equal(read.cloud, true)
  await assert.rejects(service.set(person('owner'), { orgId: 'teamA', policy: { agent: false } }), (error) => error.code === 'plan_required' && error.message === PLAN_WORDS.cloud)
  business = true
  assert.equal((await service.set(person('owner'), { orgId: 'teamA', policy: { agent: false } })).policy.agent, false)
})

test('the Business switch: a self-hosted server has the policy for every team, free; Cloud needs active Business', () => {
  const selfHost = { public: { env: 'selfhost', edition: 'self-host' } }
  const cloud = { public: { edition: 'cloud' } }
  assert.equal(teamSecurityOn({ settings: selfHost, org: null }), true)
  assert.equal(teamSecurityOn({ settings: selfHost, org: { business: { status: 'canceled' } } }), true)
  assert.equal(teamSecurityOn({ settings: cloud, org: null }), false)
  assert.equal(teamSecurityOn({ settings: cloud, org: { business: { status: 'active' } } }), true)
})

test('refusals: only the person\'s own team counts, a change applies at once, each refusal is logged once per window', async () => {
  const { service, person, entries, now } = makeService()
  assert.equal(await service.refusal('member', { feature: 'agent' }), null)
  await service.set(person('owner'), { orgId: 'teamA', policy: { agent: false } })
  const answer = await service.refusal('member', { feature: 'agent', surface: 'chat' })
  assert.equal(answer.rule, 'agent')
  assert.equal(await service.refusal('stranger', { feature: 'agent' }), null, 'another team keeps its own policy')
  assert.equal(await service.refusal('loner', { feature: 'agent' }), null, 'someone in no team has none')
  await service.refusal('member', { feature: 'agent', surface: 'chat' })
  const blocked = entries.filter((e) => e.action === 'agent.blocked')
  assert.equal(blocked.length, 1, 'the same refusal again within ten minutes is not logged twice')
  assert.deepEqual(blocked[0].details, { reason: 'agent', surface: 'chat' })
  assert.equal(blocked[0].orgId, 'teamA')
  now.t += 10 * 60_000
  await service.refusal('member', { feature: 'agent', surface: 'chat' })
  assert.equal(entries.filter((e) => e.action === 'agent.blocked').length, 2)
  // the entry the log keeps, and how its row reads
  const entry = buildEntry({ scope: 'teamA', at: new Date(), action: 'agent.blocked', actor: { kind: 'agent', userId: 'member', tokenId: 't1', tokenName: 'Claude' }, via: 'mcp', orgId: 'teamA', details: { reason: 'outsideClients', actionId: 'slates.applyOperations' } })
  assert.equal(describeEntry(entry), 'was stopped by the team\'s agent policy (outsideClients)')
  assert.equal(describeEntry(buildEntry({ scope: 'teamA', at: new Date(), action: 'team.agentPolicyChanged', actor: { kind: 'person', userId: 'owner' }, via: 'app' })), 'changed the team\'s agent policy')
})

test('a token the policy keeps to reading cannot loosen it; an admin\'s token may change it otherwise', async () => {
  const { service, person, token } = makeService()
  assert.equal((await service.set(token('owner'), { orgId: 'teamA', policy: { phrases: ['payroll'] } })).policy.phrases[0], 'payroll')
  await service.set(person('owner'), { orgId: 'teamA', policy: { outsideClients: 'read' } })
  await refusedWith(service.set(token('owner'), { orgId: 'teamA', policy: { outsideClients: 'write' } }), 'policy_blocked')
  // the viewer app (Slatebox's own) is the person, not an outside client
  assert.equal((await service.set(token('owner', { firstParty: 'viewer' }), { orgId: 'teamA', policy: { outsideClients: 'read', voice: false } })).policy.voice, false)
})

// ---------- the app's hook, and each place it is asked ----------

test('the hook: off where enterprise code does not run; parts map to switches; only the person\'s own words are read', async () => {
  assert.equal(await agentPolicyRefusal('u1', { feature: 'agent' }), null)
  setAgentPolicy({ refusal: async () => { throw new Error('database down') } })
  const quiet = console.error
  const logged = []
  console.error = (...args) => logged.push(args.join(' '))
  try {
    // fail closed (2026-11-30 hardening): a policy that cannot be read stops the request, plainly, and is logged
    assert.deepEqual(await agentPolicyRefusal('u1', { feature: 'agent' }), { rule: 'unreadable', reason: POLICY_UNREADABLE })
    assert.match(POLICY_UNREADABLE, /couldn't be checked/)
    assert.match(logged.join('\n'), /\[agent-policy\] could not be read; the request is stopped: database down/)
  } finally {
    console.error = quiet
  }
  assert.equal(policyFeatureOf('presentation'), 'presentations')
  assert.equal(policyFeatureOf('voice.chat'), 'voice')
  assert.equal(policyFeatureOf('connectors'), 'outsideAgents')
  assert.equal(policyFeatureOf('chat'), 'agent')
  assert.equal(policyFeatureOf('workshop.draft'), 'agent')
  assert.equal(policyFeatureOf('recipes'), null, 'recipes keep their own team switch')
  assert.equal(policyFeatureOf('call.build'), null, 'Slatebox Live keeps its own team switch')
  assert.equal(promptWords([{ role: 'system', content: 'payroll rules' }, { role: 'user', content: 'Hi' }, { role: 'user', content: [{ type: 'text', text: 'there' }, { type: 'image_url' }] }]), 'Hi\nthere')
  assert.equal(providerOfRoute({ connection: { baseUrl: 'https://api.anthropic.com/v1', type: 'x' } }), 'anthropic')
  assert.equal(providerOfRoute({ connection: { baseUrl: 'https://llm.internal.example/v1', type: 'openai-compatible' } }), 'other')
  assert.equal(providerOfRoute({ connection: null }), null)
  assert.equal(isOutsideClient({ kind: 'agent', tokenId: 't' }), true)
  assert.equal(isOutsideClient({ kind: 'agent', tokenId: 't', firstParty: 'viewer' }), false)
  assert.equal(isOutsideClient({ kind: 'person', userId: 'u', runId: 'r' }), false, 'a script the person runs in the app is the person')
})

function registryWith(actions) {
  return createRegistry({ actions, scopes: ['slates:read', 'slates:write'], logFailure: () => {}, audit: { record: async () => null, flush: async () => {}, discard: () => {} } })
}

test('the registry: a token\'s write is refused with policy_blocked; reads, previews, people and scripts are not', async () => {
  const calls = []
  const input = { type: 'object', properties: { shareId: { type: 'string' } }, additionalProperties: false }
  const output = { type: 'object' }
  const registry = registryWith([
    defineAction({ id: 'slates.edit', title: 'Edit', description: 'Edit a slate.', toolset: 'slates', kind: 'write', scope: 'slates:write', principals: ['person', 'agent'], modes: ['save', 'preview'], input, output, handler: async (_p, _i, { mode }) => { calls.push(mode); return { ok: true } } }),
    defineAction({ id: 'slates.read', title: 'Read', description: 'Read a slate.', toolset: 'slates', kind: 'read', scope: 'slates:read', principals: ['person', 'agent'], input, output, handler: async () => ({ ok: true }) }),
    defineAction({ id: 'slates.check', title: 'Check', description: 'Check a move.', toolset: 'slates', kind: 'write', readOnly: true, scope: 'slates:read', principals: ['agent'], mounts: { http: { method: 'POST', path: '/check' } }, input, output, handler: async () => ({ ok: true }) }),
    defineAction({ id: 'exec.go', title: 'Run', description: 'Run a script.', toolset: 'exec', kind: 'write', principals: ['agent'], mounts: { http: { method: 'POST', path: '/go' } }, input, output, handler: async () => ({ ok: true }) }),
  ])
  const asked = []
  setAgentPolicy({ refusal: async (userId, ask) => { asked.push([userId, ask]); return ask.feature === 'outsideClients' ? { rule: 'outsideClients', reason: POLICY_WORDS.outsideClients } : null } })
  const token = { kind: 'agent', userId: 'member', tokenId: 'tok1', tokenName: 'Claude', scopes: ['slates:read', 'slates:write'] }
  await assert.rejects(registry.run(token, 'slates.edit', { shareId: 's1' }), (error) => {
    assert.equal(error.status, 403)
    assert.equal(error.code, 'policy_blocked')
    assert.equal(error.message, POLICY_WORDS.outsideClients)
    assert.deepEqual(error.details, { rule: 'outsideClients' })
    return true
  })
  assert.deepEqual(asked, [['member', { feature: 'outsideClients', actionId: 'slates.edit' }]])
  assert.equal(calls.length, 0, 'nothing ran')
  assert.equal((await registry.run(token, 'slates.edit', { shareId: 's1', mode: 'preview' })).status, 200, 'a preview changes nothing')
  assert.equal((await registry.run(token, 'slates.read', { shareId: 's1' })).status, 200)
  assert.equal((await registry.run(token, 'slates.check', { shareId: 's1' })).status, 201, 'a write that changes nothing')
  assert.equal((await registry.run(token, 'exec.go', {})).status, 201, 'a script\'s own calls are each checked, not exec itself')
  const person = { kind: 'person', userId: 'member', tokenId: null, scopes: ['slates:read', 'slates:write'] }
  assert.equal((await registry.run(person, 'slates.edit', { shareId: 's1' })).status, 201, 'the person in the app')
  assert.equal((await registry.run({ ...token, firstParty: 'viewer' }, 'slates.edit', { shareId: 's1' })).status, 201, 'Slatebox\'s own viewer app')
  setAgentPolicy(null)
  assert.equal((await registry.run(token, 'slates.edit', { shareId: 's1' })).status, 201, 'with no policy, nothing is refused')
})

test('outside agents: discovering, connecting and signing in check the team policy before anything is reached', async () => {
  const reached = []
  const service = createConnectorService({
    connections: { insert: async () => {}, findOne: async () => null, find: async () => [], update: async () => {}, remove: async () => {} },
    suggestions: {},
    fetch: async (...args) => { reached.push(args); throw new Error('no network in this test') },
    session: { discover: async (...args) => { reached.push(args); throw new Error('no network in this test') }, callTool: async () => { throw new Error('unreachable') } },
    access: { forUser: async () => null },
    policy: async (userId, ask) => decide({ servers: { only: true, allowed: ['mcp.linear.app'] } }, ask),
  })
  const person = { kind: 'person', userId: 'member' }
  await assert.rejects(service.discover(person, { address: 'https://mcp.example.com/mcp' }), (error) => error.code === 'policy_blocked' && error.status === 403 && /mcp\.example\.com/.test(error.message))
  await refusedWith(service.integrationConnect(person, { address: 'https://mcp.example.com/mcp', name: 'Example' }), 'policy_blocked')
  await refusedWith(service.useKey(person, { address: 'https://mcp.example.com/mcp', key: 'x'.repeat(24) }), 'policy_blocked')
  assert.equal(reached.length, 0, 'the refused server was never reached')
})

test('teamAgentPolicy.get and .set: REST, MCP tool and exec for agents, idempotency declared, set needs ai:admin', () => {
  const [get, set] = agentPolicyActions(() => null)
  assert.equal(get.id, 'teamAgentPolicy.get')
  assert.deepEqual(get.mounts.http, { method: 'GET', path: '/teams/{orgId}/agent-policy', operationId: 'getTeamAgentPolicy' })
  assert.equal(get.tool.name, 'get_team_agent_policy')
  assert.ok(get.principals.includes('agent'))
  assert.equal(set.id, 'teamAgentPolicy.set')
  assert.equal(set.mounts.http.method, 'PUT')
  assert.equal(set.mounts.http.path, '/teams/{orgId}/agent-policy')
  assert.equal(set.tool.name, 'set_team_agent_policy')
  assert.equal(set.scope, 'ai:admin')
  assert.equal(set.idempotency, 'optional')
  assert.equal(set.idempotent, true)
  assert.equal(set.confirm, true, 'a script holds a policy change for the person\'s agreement')
})

// ---------- hardening (2026-11-30): fail closed, images and the operator's workshop, probes ----------

const silenced = async (fn) => {
  const quiet = console.error
  const logged = []
  console.error = (...args) => logged.push(args.join(' '))
  try {
    return { value: await fn(), logged }
  } finally {
    console.error = quiet
  }
}

test('fail closed: a team policy that cannot be read stops the request, is logged and recorded; no team, no block', async () => {
  const { service, person, entries, stored, now } = makeService()
  let down = false
  // the store the service was made with reads `stored`; make it fail on demand
  const originalGet = stored.get
  stored.get = (orgId) => { if (down) throw new Error('mongo: connection refused'); return originalGet.call(stored, orgId) }

  // never read before, store down: stopped with the plain words, a server log line, an agent.blocked row
  down = true
  const first = await silenced(() => service.refusal('member', { feature: 'agent', surface: 'chat' }))
  assert.deepEqual(first.value, { rule: 'unreadable', reason: POLICY_UNREADABLE })
  assert.match(first.logged.join('\n'), /\[agent-policy\] the policy for team teamA could not be read; the request is stopped: mongo: connection refused/)
  const unreadable = entries.filter((e) => e.action === 'agent.blocked' && e.details.reason === 'unreadable')
  assert.equal(unreadable.length, 1)
  assert.equal(unreadable[0].orgId, 'teamA')
  assert.equal(unreadable[0].by, 'member')

  // someone in no team has no policy to read: never blocked by the store being down
  assert.equal((await silenced(() => service.refusal('loner', { feature: 'agent' }))).value, null)

  // the store back: the team's real policy answers (here: the agent off)
  down = false
  await service.set(person('owner'), { orgId: 'teamA', policy: { agent: false, phrases: ['payroll'] } })
  assert.equal((await service.refusal('member', { feature: 'agent' })).rule, 'agent')
  assert.equal(await service.refusal('member', { feature: 'voice' }), null)

  // down again after the cache ran out: the last policy read still holds (it is the team's policy), never a free pass
  now.t += 60_000
  down = true
  assert.equal((await silenced(() => service.refusal('member', { feature: 'agent' }))).value.rule, 'agent')
  assert.equal((await silenced(() => service.refusal('member', { feature: 'voice', text: 'the payroll file' }))).value.rule, 'phrase')
  assert.equal((await silenced(() => service.refusal('member', { feature: 'voice' }))).value, null, 'what the last policy allowed stays allowed')
})

test('fail closed: the person\'s team unknown (the users store down) stops the request; a log that cannot be written never turns it into a yes', async () => {
  let teamsDown = true
  let auditDown = true
  const service = createAgentPolicyService({
    store: { policyOf: async () => ({ agent: false }), save: async () => {} },
    teamPerson: async () => null,
    orgOf: async () => { if (teamsDown) throw new Error('users: timeout'); return 'teamA' },
    gateOn: async () => true,
    audit: async () => { if (auditDown) throw new Error('audit: write failed') },
  })
  const down = await silenced(() => service.refusal('member', { feature: 'agent' }))
  assert.equal(down.value.rule, 'unreadable')
  assert.match(down.logged.join('\n'), /person member could not be read/)
  assert.match(down.logged.join('\n'), /agent\.blocked could not be recorded: audit: write failed/)
  teamsDown = false
  auditDown = false
  assert.equal((await service.refusal('member', { feature: 'agent' })).rule, 'agent')
  // known team, users store down again within the cache window or after: the known team still answers
  teamsDown = true
  assert.equal((await silenced(() => service.refusal('member', { feature: 'agent' }))).value.rule, 'agent')
})

test('probes: a page asking whether to offer a part is answered, never recorded; a real request is', async () => {
  const { service, person, entries } = makeService()
  await service.set(person('owner'), { orgId: 'teamA', policy: { voice: false } })
  const probe = await service.refusal('member', { feature: 'voice', surface: 'voice.chat', probe: true })
  assert.equal(probe.rule, 'voice')
  assert.equal(entries.filter((e) => e.action === 'agent.blocked').length, 0, 'a probe writes no agent.blocked row')
  // and a probe does not use up the ten-minute window: the first real refusal is still recorded
  await service.refusal('member', { feature: 'voice', surface: 'voice.chat' })
  assert.equal(entries.filter((e) => e.action === 'agent.blocked').length, 1)

  // voice.status is the probe; voice.open is the request
  const asked = []
  const USERS = { ana: { _id: 'ana' } }
  const voice = createVoiceOpen({
    loadUser: async (id) => USERS[id] || null,
    findSlate: async () => null,
    canReadSlate: async () => false,
    personRefusal: async () => null,
    surfaceOff: async (query) => { asked.push(query); return { message: 'Your team turned off talking with the agent.' } },
    resolve: async () => null,
    meterRefusal: async () => null,
    tickets: { mint: async () => ({ ticket: 't', expiresAt: new Date() }) },
  })
  const status = await voice.status('ana', { surface: 'voice.interview' })
  assert.equal(status.available, false)
  assert.equal(asked.at(-1).probe, true, 'voice.status asks as a probe')
  await assert.rejects(voice.open('ana', { surface: 'voice.interview' }))
  assert.equal(asked.at(-1).probe, undefined, 'voice.open is a real request')
  // the app passes the probe through to the policy (ai-settings surfaceOffFor, voice/meteor.js)
  const settings = readFileSync(new URL('../web/app/server/methods/ai/ai-settings.js', import.meta.url), 'utf8')
  assert.match(settings, /export async function surfaceOffFor\(\{ feature, userId = callerId\(\), probe = false \}\)/)
  assert.match(settings, /agentPolicyRefusal\(userId, \{ feature: policyFeature, surface, \.\.\.\(probe && \{ probe: true \}\) \}\)/)
  const voiceMeteor = readFileSync(new URL('../web/app/server/voice/meteor.js', import.meta.url), 'utf8')
  assert.match(voiceMeteor, /surfaceOff: \(\{ feature, userId, probe \}\) => surfaceOffFor\(\{ feature, userId, probe \}\)/)
})

test('generated images answer the team policy: the agent switch, the provider and the prompt\'s words', async () => {
  assert.equal(await imagePolicyRefusal('ana', { prompts: ['a barn'] }), null, 'no enterprise code: nothing refused')
  const asks = []
  setAgentPolicy({ refusal: async (userId, ask) => { asks.push({ userId, ...ask }); return decide({ providers: ['openai'], phrases: ['payroll'] }, ask) } })
  // a connection chosen for images, read by its address
  assert.equal(await imagePolicyRefusal('ana', { surface: 'images', route: { connection: { baseUrl: 'https://api.openai.com/v1', type: 'openai-compatible' } }, prompts: ['a red barn'] }), null)
  assert.deepEqual(asks.at(-1), { userId: 'ana', feature: 'agent', surface: 'images', provider: 'openai', text: 'a red barn' })
  // the built-in image service is 'other': a team that lists providers without it does not allow it
  const builtIn = await imagePolicyRefusal('ana', { surface: 'images', route: null, prompts: ['a red barn'] })
  assert.equal(builtIn.rule, 'provider')
  assert.equal(builtIn.code, 'policy_blocked')
  const words = await imagePolicyRefusal('ana', { surface: 'images', route: { connection: { baseUrl: 'https://api.openai.com/v1' } }, prompts: ['the Payroll chart'] })
  assert.equal(words.rule, 'phrase')
  assert.equal(await imagePolicyRefusal(null, { prompts: ['x'] }), null, 'no person, nothing to ask')
  // the agent switch off stops pictures too
  setAgentPolicy({ refusal: async (userId, ask) => decide({ agent: false }, ask) })
  assert.equal((await imagePolicyRefusal('ana', { surface: 'images', prompts: ['a barn'] })).rule, 'agent')
  // a policy that cannot be read stops a picture as it does any request
  setAgentPolicy({ refusal: async () => { throw new Error('down') } })
  assert.equal((await silenced(() => imagePolicyRefusal('ana', { prompts: ['a barn'] }))).value.rule, 'unreadable')
  // stabilityai.js asks before anything is sent: before the built-in service and before a connection is used
  const images = readFileSync(new URL('../web/app/server/methods/stabilityai.js', import.meta.url), 'utf8')
  const asked = images.indexOf('await imagePolicyRefusal(user._id')
  assert.ok(asked > 0, 'image generation asks the team policy')
  assert.ok(asked < images.indexOf('if (!chosen?.connection) return null'), 'before the built-in service is chosen')
  assert.ok(asked < images.indexOf('const viaConnection = () => imagesFromConnection'), 'before a connection is used')
})

test('the self-hosted operator\'s workshop model answers the team policy like every other request', () => {
  assert.equal(providerOfRoute(workshopRoute({ endpoint: 'https://api.anthropic.com/v1/messages' })), 'anthropic')
  assert.equal(providerOfRoute(workshopRoute({ endpoint: 'http://ollama.internal:11434/v1/chat/completions' })), 'other')
  assert.equal(providerOfRoute(workshopRoute({})), 'other')
  const req = readFileSync(new URL('../web/app/server/methods/ai/req.js', import.meta.url), 'utf8')
  const branch = req.slice(req.indexOf('export default async function req(requested, localWorkshop) {'))
  const checked = branch.indexOf('await policyBlocks(requestUserId({ userId: requested?.userId }), requested, workshopRoute(localWorkshop))')
  assert.ok(checked > 0, 'the operator workshop branch asks the policy')
  assert.ok(checked < branch.indexOf('return requestFromProvider(requested, localWorkshop)'), 'before the workshop model is asked')
  assert.match(branch.slice(checked, branch.indexOf('return requestFromProvider(requested, localWorkshop)')), /if \(blocked\) return blocked/)
})
